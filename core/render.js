// ============================================================
// core/render.js — Shared rendering helpers.
//  - citation resolution is guarded so a bibliography problem can
//    never take down element painting or editing handlers.
// ============================================================

import { parseLink, exportHref } from './links.js';
import { builtinImage } from './builtinMacros.js';
import { state } from './state.js';
import { resolveCitations } from './citations.js';
import { resolveFields } from './fields.js';
import { resolveVars } from './variables.js';
import { ElementRegistry } from './registry.js';
import { fontStack } from './fonts.js';
import { forDrawing, styleNames, getStyle, functionNames, getFunction } from './defaults.js';
import { applyTextCommands, textColor } from './textCommands.js';
import { expandInlineCalls, inlineCss } from './inlineCalls.js';
import { protectCode } from './codeSpans.js';
import { escapeHtml, getHAlign, getVJustify, textElementClass, applyAlignmentStyles, textMarksCss } from './draw.js';
import { renderContext } from './renderContext.js';
import { bgCss, setBg } from './background.js';
import { cachesOn } from './caches.js';
import { EVENT, emit, on } from './events.js';

export { escapeHtml, getHAlign, getVJustify, textElementClass, applyAlignmentStyles };

// ---------- Markdown + KaTeX ----------

/**
 * Strips scripts/event handlers from user-authored HTML. Text content
 * comes from .gl files that may be shared, and the page can call the
 * Python API (file writes), so raw HTML must never execute.
 * Without DOMPurify loaded we fall back to escaping everything.
 */
function sanitizeHtml(html) {
    if (window.DOMPurify && typeof window.DOMPurify.sanitize === 'function') {
        return window.DOMPurify.sanitize(html);
    }
    console.warn('DOMPurify not loaded; rendering text as plain text.');
    return escapeHtml(html);
}

// Math is set aside while Markdown runs, then put back untouched for KaTeX:
// otherwise Markdown eats the \\ row breaks of aligned equations and
// turns *...* inside formulas into italics. Same delimiters as below.
const MATH_RE = /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|(?<![\\$])\$(?![\s$])(?:\\.|[^$\\\n])+?\$/g;
const MATH_TOKEN_RE = /GLMATH(\d+)X/g;
// \$ is a literal dollar: kept apart (its own element) so KaTeX never pairs it.
const DOLLAR_TOKEN = 'GLDOLLARX';

/** Text with math replaced by GLMATH<n>X tokens, and the math pieces. */
export function protectMath(text) {
    const pieces = [];
    const out = String(text ?? '').replace(/\\\$/g, DOLLAR_TOKEN).replace(MATH_RE, (m) => {
        pieces.push(m);
        return `GLMATH${pieces.length - 1}X`;
    });
    return { text: out, pieces };
}

/** HTML from Markdown with the math tokens put back (escaped, as text). */
function restoreMath(html, pieces) {
    return html.split(DOLLAR_TOKEN).join('<span class="gl-dollar">$</span>').replace(MATH_TOKEN_RE, (t, i) => (pieces[Number(i)] !== undefined ? escapeHtml(pieces[Number(i)].split(DOLLAR_TOKEN).join('\\$')) : t));
}

// Markdown images (![](figures/plot.png)): project-relative paths are
// resolved by the figure module (elements/figure/figure.js registers it),
// which returns a data URI, or null while it loads the file (it redraws then).
let imageResolver = null;

export function setImageResolver(fn) {
    imageResolver = fn;
}

// What is loaded of the project's images (path -> URL; '' not yet): the figure module's cache.
let imageSource = () => '';
export function setImageSource(fn) {
    imageSource = fn;
}

/**
 * A project image for drawing (the render context's image()): its URL, '' while not loaded.
 * The open project's come from the figure module; another project's are given with it
 * (p.images: path -> URL, core/project.js).
 */
export function projectImage(path, p = state) {
    const own = builtinImage(path); // gluon:… (core/builtinMacros.js)
    if (own) return own;
    if (p !== state) return (p.images && p.images.get(path)) || '';
    return imageSource(path) || '';
}

// ---------- Pictures shown in the editor: by a short address ----------
// A picture is kept as a data URI (the whole file written out, what
// exports embed). Drawn in the editor, that string of megabytes would be
// copied into the page at every drawing: there it is turned once into a
// blob (the bytes, held by the browser) and drawn by its blob: address.

const shownImages = new Map(); // path -> { data, url }

/** The data URI's bytes as a blob: address (null: not a data URI it can read). */
function blobUrl(dataUri) {
    const m = /^data:([^;,]*)(;base64)?,/.exec(dataUri);
    if (!m || typeof URL === 'undefined' || !URL.createObjectURL) return null;
    try {
        const body = dataUri.slice(m[0].length);
        let bytes;
        if (m[2]) {
            const bin = atob(body);
            bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        } else {
            bytes = new TextEncoder().encode(decodeURIComponent(body));
        }
        return URL.createObjectURL(new Blob([bytes], { type: m[1] || 'application/octet-stream' }));
    } catch (e) {
        return null;
    }
}

/** A project image as the editor draws it (canvas, thumbnails): its blob: address; exports use projectImage. */
export function shownImage(path, p = state) {
    if (builtinImage(path)) return builtinImage(path); // the app's own (small): as they are
    const src = projectImage(path, p);
    if (p !== state || !src.startsWith('data:') || !cachesOn()) return src;
    const got = shownImages.get(path);
    if (got && got.data === src) return got.url;
    if (got) URL.revokeObjectURL(got.url); // the picture changed
    const url = blobUrl(src);
    if (!url) return src;
    shownImages.set(path, { data: src, url });
    return url;
}

// Pictures are read in the background after opening: an export reads the
// missing ones first (the figure module gives the reader).
let picturesReader = async () => {};
export function setPicturesReader(fn) {
    picturesReader = fn;
}
/** Every picture of the open project read (before an export embeds them). */
export function allPicturesRead() {
    return Promise.resolve(picturesReader()).catch(() => {});
}

/** The blob: addresses given up (another project opened). */
export function forgetShownImages() {
    shownImages.forEach(({ url }) => URL.revokeObjectURL(url));
    shownImages.clear();
}
if (typeof document !== 'undefined') on(EVENT.projectShown, forgetShownImages);

function resolveImages(root, p) {
    const resolver = p === state ? imageResolver : (path) => (p.images && p.images.get(path)) || null;
    if (!resolver) return;
    root.querySelectorAll('img[src]').forEach(img => {
        const src = img.getAttribute('src');
        if (/^(data:|https?:|blob:|\/)/i.test(src)) return;
        const resolved = resolver(decodeURIComponent(src));
        if (resolved) img.setAttribute('src', resolved);
        else img.removeAttribute('src');
        img.classList.add('md-image');
    });
}

// ---------- Texts drawn, kept ----------
// Markdown, sanitizing and KaTeX are the cost of drawing a text: the HTML
// of a text is kept, keyed by the text once its fields, variables and
// citations are filled in (two identical texts share it: the same HTML,
// each box its own copy) and by what else changes it (macros, colours).
// A text with an image not loaded yet is not kept.

// Lines indented by four spaces are words as any other, not a block of code (as when typing in
// the box, editor-core/liveText.js; an imported paragraph often starts with spaces): code is ``` … ```.
let indentedCodeOff = false;
function noIndentedCode() {
    if (indentedCodeOff || typeof window.marked.use !== 'function') return;
    window.marked.use({ tokenizer: { code: () => undefined } });
    indentedCodeOff = true;
}

const TEXTS_KEPT = 4000;
const keptTexts = new WeakMap(); // project -> Map(key -> html)
const settingsSeen = new WeakMap(); // project -> { parts, key }

/** What, besides its text, a text's HTML depends on (cheap: compared by identity first). */
function textSettingsKey(p) {
    const parts = [p.rawTexMacros, p.projectMacros, p.palette, p.theme, p.isDarkMode];
    const seen = settingsSeen.get(p);
    if (seen && seen.parts.every((v, i) => v === parts[i])) return seen.key;
    let key;
    try { key = JSON.stringify(parts); } catch (e) { key = String(Math.random()); }
    settingsSeen.set(p, { parts, key });
    return key;
}

/** Forgets the texts kept (images or data arrived: their HTML may change). */
export function forgetDrawnTexts(p = state) {
    keptTexts.delete(p);
}
if (typeof document !== 'undefined') {
    on(EVENT.filesRead, () => forgetDrawnTexts()); // an image in a text may have come
    on(EVENT.projectShown, () => forgetDrawnTexts());
}

/**
 * Styles on words (.style fontColor:red {…}, .important {…}) as <span>s and functions
 * (.highlight {…}) as their bodies (core/inlineCalls.js), before the fields and variables
 * (which would read .style as one); math left as it is.
 */
export function applyInlineCalls(text, p = state) {
    const src = String(text ?? '');
    if (!src.includes('{') || !src.includes('.')) return src;
    const ctx = inlineContext(p);
    const { text: withoutMath, pieces } = protectMath(src);
    return expandInlineCalls(withoutMath, ctx)
        .replace(MATH_TOKEN_RE, (t, i) => (pieces[Number(i)] !== undefined ? pieces[Number(i)] : t))
        .split(DOLLAR_TOKEN).join('\\$');
}

/** What core/inlineCalls.js needs of project p: its calls, functions, text styles, colours and fonts. */
export function inlineContext(p) {
    const names = new Set([...styleNames('text', p), ...functionNames(p)]);
    return {
        isCall: (name) => name === 'style' || names.has(name),
        fn: (name) => getFunction(name, p),
        style: (name) => getStyle('text', name, p),
        color: (v) => textColor(v, p),
        family: (f) => fontStack(f),
    };
}

/** A text style's settings on words, as CSS ('' when there is no such style): headings, table cells, plot labels. */
export function textStyleCss(name, p = state) {
    const st = name ? getStyle('text', name, p) : null;
    return st ? inlineCss(st, inlineContext(p)) : '';
}

/**
 * What KaTeX may write as HTML: \htmlData (the markers of \var{…} values, core/variables.js),
 * and \htmlStyle with an opacity and nothing else (rows dimmed until their click, as Slidev's
 * $${1|all} highlights them).
 */
export const katexTrust = (ctx) => ctx.command === '\\htmlData'
    || (ctx.command === '\\htmlStyle' && /^\s*opacity\s*:\s*(0|1|0?\.\d+)\s*;?\s*$/.test(String(ctx.style || '')));

export function renderMarkdownAndKatex(element, rawText, p = state) {
    // Citations are resolved at render time only — the stored content
    // keeps the raw \cite{...} markers for round-trip fidelity.
    // Code (`…`, ```…```) is shown as written: nothing is replaced inside it (core/codeSpans.js).
    const code = protectCode(rawText);
    let processed;
    try {
        // Fields first (\slidenumber ...), variables (\var{x}), then citations.
        processed = resolveCitations(resolveVars(resolveFields(applyInlineCalls(code.text, p), p), p), p);
    } catch (e) {
        console.error('Citation resolution error:', e);
        processed = code.text;
    }
    if (!cachesOn()) { drawText(element, code, processed, p); return; } // the caches switched off (core/caches.js)
    let kept = keptTexts.get(p);
    if (!kept) keptTexts.set(p, kept = new Map());
    const key = `${textSettingsKey(p)}\u0000${processed}\u0000${code.text === rawText ? '' : rawText}`;
    const got = kept.get(key);
    if (got !== undefined) { element.innerHTML = got; return; }
    drawText(element, code, processed, p);
    // the libraries not loaded yet, or an image still loading: drawn again later, not kept as it is
    if (!window.renderMathInElement || !window.marked || element.querySelector('img.md-image:not([src])')) return;
    kept.set(key, element.innerHTML);
    if (kept.size > TEXTS_KEPT) kept.delete(kept.keys().next().value);
}

function drawText(element, code, processed, p) {
    const { text: withoutMath, pieces } = protectMath(processed || '');
    // \textcolor{red}{...}, \textbf{...}, your text macros (core/textCommands.js)
    let source = withoutMath;
    try {
        source = applyTextCommands(withoutMath, 0, p);
    } catch (e) {
        console.error('Text command error:', e);
    }
    source = code.restore(source);
    let html = source;
    if (window.marked && typeof window.marked.parse === 'function') {
        try {
            noIndentedCode();
            html = window.marked.parse(source, { breaks: true, gfm: true });
        } catch (e) {
            console.error('Markdown parsing error:', e);
        }
    }
    html = restoreMath(html, pieces);
    element.innerHTML = sanitizeHtml(html);
    resolveImages(element, p);
    resolveLinks(element);
    if (window.renderMathInElement) {
        try {
            renderMathInElement(element, {
                delimiters: [
                    { left: '$$', right: '$$', display: true },
                    { left: '$', right: '$', display: false },
                    { left: '\\(', right: '\\)', display: false },
                    { left: '\\[', right: '\\]', display: true },
                ],
                macros: { ...(p.projectMacros || {}) }, // a copy: KaTeX writes into it (align keeps its own state there)
                ignoredClasses: ['gl-dollar'],
                trust: katexTrust,
                throwOnError: false,
            });
        } catch (e) {
            console.error('KaTeX rendering error:', e);
        }
    }
}

export function renderMarkdownAndKatexToString(el, p = state) {
    const tempDiv = document.createElement('div');
    renderMarkdownAndKatex(tempDiv, el.content, p);
    return tempDiv.innerHTML;
}

// ---------- Alignment: single source of truth ----------

export function textElementSharedStyle(el) {
    return `font-size:${el.fontSize}px; font-family:${fontStack(el.fontFamily).replace(/"/g, "'")}; color:${el.fontColor};${textMarksCss(el)}`
        + `display:flex; flex-direction:column;`
        + `justify-content:${getVJustify(el)};`
        + `text-align:${getHAlign(el)};`;
}

// ---------- Common element box styles ----------

export function commonGeometryStyle(el) {
    return `position: absolute; left:${el.x}px; top:${el.y}px; width:${el.width}px; height:${el.height}px;`
        + bgCss(el.bg)
        + `border: ${el.borderWidth}px ${el.borderStyle} ${el.borderCol};`
        + `box-sizing: border-box;`;
}

export function applyCommonBoxStyles(domEl, el) {
    domEl.style.left = `${el.x}px`;
    domEl.style.top = `${el.y}px`;
    domEl.style.width = `${el.width}px`;
    domEl.style.height = `${el.height}px`;
    setBg(domEl, el.bg);
    domEl.style.borderColor = el.borderCol;
    domEl.style.borderWidth = `${el.borderWidth}px`;
    domEl.style.borderStyle = el.borderStyle;
    // Turned about its centre (rotate:30).
    domEl.style.transform = Number(el.rotate) ? `rotate(${Number(el.rotate)}deg)` : '';
    domEl.style.opacity = el.opacity !== undefined && Number(el.opacity) < 1 ? String(Math.max(0, Number(el.opacity))) : '';
    // hidden by its condition (visible:"=…"): faint and dashed in the editor, so it can still be edited
    domEl.classList.toggle('formula-hidden', Boolean(el._hidden));
}

/** The formulas an exported object carries, so sliders move it (core/liveEngine.js liveUpdate). */
function bindAttr(el) {
    if (!el.formulas || !Object.keys(el.formulas).length) return '';
    // a circle: its centre and radius, for those not given by a formula
    const data = el.kind === 'circle' ? { ...el.formulas, __circle: { cx: el.cx, cy: el.cy, r: el.r } } : el.formulas;
    return ` data-glbind="${escapeHtml(JSON.stringify(data))}"`;
}

// ---------- Element DOM / export markup (shared) ----------

/**
 * Non-interactive DOM for an element: used for thumbnails, for the
 * contents of groups that are not being edited, and for elements
 * outside the group being edited.
 */
export function buildStaticElement(raw, className = 'thumb-element', p = state) {
    const el = forDrawing(raw, p); // defaults/style fill unset properties; colors resolved
    const def = ElementRegistry.get(el.type);
    const domEl = document.createElement('div');
    domEl.className = `${className} ${def ? def.className : 'element-shape'}`;
    domEl.style.position = 'absolute';
    applyCommonBoxStyles(domEl, el);
    if (def) def.renderDom(domEl, el, { context: 'thumb', elIndex: -1, rx: renderContext('thumb', p) });
    return domEl;
}

/** Positioned HTML for one element in HTML/PDF exports. */
/**
 * Links in text ([words](target)): a .gl file's points to its .html (the
 * target kept in data-gl-target, which the editor follows); an address
 * outside opens in a new tab.
 */
function resolveLinks(element) {
    element.querySelectorAll('a[href]').forEach(a => {
        const target = a.getAttribute('href');
        const link = parseLink(target);
        if (!link) return;
        a.dataset.glTarget = target;
        if (link.kind === 'file') a.setAttribute('href', exportHref(target));
        if (link.kind === 'url') { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener'); }
    });
}

export function exportElementMarkup(raw, p = state) {
    const el = forDrawing(raw, p);
    if (el._versionHidden) return ''; // hidden in the version drawn (hidden:yes)
    const ctx = { context: 'export', rx: renderContext('export', p) };
    const def = ElementRegistry.get(el.type);
    const geo = `position: absolute; left:${el.x}px; top:${el.y}px;`
        + `width:${el.width}px; height:${el.height}px;`
        + bgCss(el.bg)
        + `border: ${el.borderWidth}px ${el.borderStyle} ${el.borderCol};`
        + `box-sizing: border-box;`
        + (Number(el.rotate) ? `transform:rotate(${Number(el.rotate)}deg);` : '')
        + (raw.opacity !== undefined && Number(raw.opacity) < 1 ? `opacity:${Math.max(0, Number(raw.opacity))};` : '')
        + (def && typeof def.exportStyle === 'function' ? def.exportStyle(el, ctx) : '');
    // its id (connectors find their shapes by it), formulas, a connector's ends (redrawn as they move)
    const connect = def && typeof def.exportAttrs === 'function' ? def.exportAttrs(raw, ctx) : '';
    // a link (core/links.js; export/links.js follows it), and its name: a place links go to
    const linkAttrs = (raw.link ? ` data-gl-link="${escapeHtml(exportHref(raw.link))}" data-gl-target="${escapeHtml(raw.link)}"` : '')
        + (raw.name ? ` data-gl-name="${escapeHtml(String(raw.name))}"` : '');
    const bind = `${raw.id !== undefined ? ` data-glid="${escapeHtml(String(raw.id))}"` : ''}${bindAttr(raw)}${connect}${linkAttrs}`;
    // hidden by its condition (a class: the element's own display stays for when it shows)
    const off = raw._hidden ? ' gl-off' : '';
    const hide = '';

    if (!def) return `<div class="el${off}"${bind} style="${geo}${hide}"></div>`;
    if (el.type === 'text') {
        return `<div class="el ${def.className} align-${el.textAlign || 'center'}${off}"${bind} style="${geo} ${textElementSharedStyle(el)}${hide}">${def.exportInner(el, ctx)}</div>`;
    }
    // Columns, tables...: their text takes the element's font, size and
    // colour (on the canvas renderDom sets these on the box).
    const font = el.fontSize ? `font-size:${el.fontSize}px;font-family:${fontStack(el.fontFamily).replace(/"/g, "'")};color:${el.fontColor || 'inherit'};` : '';
    return `<div class="el ${def.className}${off}"${bind} style="${geo}${font}${hide}">${def.exportInner(el, ctx)}</div>`;
}
