// ============================================================
// editor-core/liveText.js — Typing in a text on the canvas with its look
// shown (a live preview): the box holds the text's source, but the marks
// of its parts (editor-core/liveTokens.js: styles on words, **bold**, *italic*,
// \textcolor{…}{…}, # headings) are not shown, only their look: they are
// seen in the .gl. Only while typing in a **bold** or *italic* part are its
// stars shown (a half-typed one may pair with another's); an equation is
// shown typeset, and as its LaTeX while the caret is in it. What is saved is always the source. The box keeps its own
// undo (Ctrl+Z, Ctrl+Shift+Z).
//
//   liveEdit(box, source, onChange)   the box made editable, its source shown so
//   liveSource(box)                   its source (box.innerText for a box that isn't one)
//   liveSelection(box)                [a, b] in the source
//   liveReplace(box, a, b, text, select)  an edit, as typed (select: [a, b] after it)
//   liveSelect(box, a, b)
//   liveSet(box, source)              its source changed elsewhere
//   liveParts(box)                    its parts (liveTokens)
// ============================================================

import { state } from '../core/state.js';
import { escapeHtml, inlineContext, textStyleCss, katexTrust } from '../core/render.js';
import { markdownStyle, BROWSER_HEADINGS } from '../core/markdownStyle.js';
import { liveTokens } from './liveTokens.js';

const boxes = new WeakMap(); // box -> { src, parts, undo, redo, onChange, lastEdit, composing }
const COALESCE_MS = 1000;
const UNDO_LIMIT = 300;

const CSS = `
[data-live] { white-space: pre-wrap; }
[data-live] > .lt-root { align-self: stretch; min-height: 1em; }
[data-live] .lt-mk:not(.lt-keep) { display: none; }
[data-live] .lt-bold.lt-open > .lt-mk, [data-live] .lt-italic.lt-open > .lt-mk { display: inline; }
[data-live] .lt-mk { opacity: 0.45; font-weight: normal; font-style: normal; text-decoration: none; }
[data-live] .lt-math:not(.lt-open) > .lt-src, [data-live] .lt-math.lt-open > .lt-render { display: none; }
[data-live] .lt-math.lt-open > .lt-src { opacity: 0.8; }
[data-live] .lt-render { cursor: text; }
[data-live] .lt-render .katex-display { display: inline-block; margin: 0; }
`;

function installCss() {
    if (document.getElementById('gl-live-text-css')) return;
    const style = document.createElement('style');
    style.id = 'gl-live-text-css';
    style.textContent = CSS;
    document.head.appendChild(style);
}

/** What liveTokens needs of the open project: its calls, styles, colours, fonts, headings. */
function context() {
    const md = markdownStyle(state);
    return {
        ...inlineContext(state),
        heading: (level) => {
            const k = `h${level}`;
            return `font-size:${md[k] > 0 ? md[k] : BROWSER_HEADINGS[k]}em;font-weight:bold;${textStyleCss(k, state)}`;
        },
    };
}

// ---------- drawing ----------

const typeset = new Map(); // "d|tex" -> markup, for the project's macros as they were
let typesetMacros = null;
function mathMarkup(tex, display) {
    if (typesetMacros !== state.projectMacros) { typeset.clear(); typesetMacros = state.projectMacros; } // (macros.tex changed, another tab)
    const key = `${display ? 'd' : 'i'}|${tex}`;
    if (!typeset.has(key)) {
        let markup;
        try {
            markup = window.katex.renderToString(tex, { displayMode: display, throwOnError: false, trust: katexTrust, macros: { ...(state.projectMacros || {}) } });
        } catch {
            markup = escapeHtml(tex);
        }
        if (typeset.size > 500) typeset.clear();
        typeset.set(key, markup);
    }
    return typeset.get(key);
}

function partsMarkup(src, parts, from, to) {
    let out = '';
    let i = from;
    for (const p of parts) {
        out += escapeHtml(src.slice(i, p.s));
        out += partMarkup(src, p);
        i = p.e;
    }
    return out + escapeHtml(src.slice(i, to));
}

function partMarkup(src, p) {
    const at = `data-s="${p.s}" data-e="${p.e}"`;
    if (p.kind === 'math') {
        return `<span class="lt-c lt-math" ${at}><span class="lt-src">${escapeHtml(src.slice(p.s, p.e))}</span>`
            + `<span class="lt-render" contenteditable="false">${mathMarkup(p.tex, p.display)}</span></span>`;
    }
    if (!p.marks.length) return `<span class="lt-c lt-fn" ${at}>${escapeHtml(src.slice(p.s, p.e))}</span>`; // a function with several {…}: as written
    const keep = p.fn ? ' lt-keep' : ''; // a function's name stays: its words are not all it shows
    const [[s0, a], [b, e1]] = p.marks;
    return `<span class="lt-c lt-${p.kind}" ${at}><span class="lt-mk${keep}">${escapeHtml(src.slice(s0, a))}</span>`
        + `<span class="lt-in" style="${escapeHtml(p.css || '')}">${partsMarkup(src, p.children, p.inner[0], p.inner[1])}</span>`
        + `<span class="lt-mk${keep}">${escapeHtml(src.slice(b, e1))}</span></span>`;
}

/** The parts the caret is in (an equation shows its LaTeX there; a selection: none, so what is selected stays where it is). */
function showOpen(box, a, b) {
    box.querySelectorAll('.lt-c').forEach(node => {
        const s = Number(node.dataset.s);
        const e = Number(node.dataset.e);
        node.classList.toggle('lt-open', a === b && s <= a && a <= e);
    });
}

function draw(box, st, a = null, b = a) {
    st.parts = liveTokens(st.src, context());
    // one block holding the lines: the box lays its children out as a column (vertical alignment)
    box.innerHTML = '<div class="lt-root">' + partsMarkup(st.src, st.parts, 0, st.src.length) + (st.src.endsWith('\n') ? '\n' : '') + '</div>'; // a last empty line shows
    if (a !== null) liveSelect(box, a, b);
}

// ---------- source <-> the box's points ----------

const inRender = (node) => Boolean((node.nodeType === 1 ? node : node.parentElement)?.closest('.lt-render'));

/** The source text of the box's nodes (typeset equations skipped: their source is beside them). */
function textOf(root) {
    let out = '';
    const walk = (node) => {
        if (node.nodeType === 3) { out += node.data; return; }
        if (node.nodeType !== 1 && node.nodeType !== 11) return;
        if (node.nodeType === 1 && node.classList.contains('lt-render')) return;
        if (node.nodeName === 'BR') { out += '\n'; return; }
        node.childNodes.forEach(walk);
    };
    walk(root);
    return out;
}

function sourceOf(box) {
    const text = textOf(box);
    const st = boxes.get(box);
    // the extra line drawn after a last newline
    return st && st.src.endsWith('\n') && text.endsWith('\n\n') ? text.slice(0, -1) : text;
}

/** Where in the source a point of the box is. */
function offsetOf(box, node, off) {
    const render = (node.nodeType === 1 ? node : node.parentElement)?.closest('.lt-render');
    if (render && box.contains(render)) return Number(render.parentElement.dataset.e);
    const r = document.createRange();
    r.setStart(box, 0);
    try { r.setEnd(node, off); } catch { return 0; }
    return textOf(r.cloneContents()).length;
}

const visible = (node) => node.parentElement && node.parentElement.getClientRects().length > 0;

/** The box's point at source offset n: in a text shown, the first one it can be in. */
function pointAt(box, n) {
    const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    let at = 0;
    let fallback = null;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (inRender(node)) continue;
        const len = node.data.length;
        if (n >= at && n <= at + len) {
            if (visible(node)) return [node, n - at];
            if (!fallback) fallback = [node, n - at];
        }
        at += len;
    }
    const root = box.querySelector(':scope > .lt-root') || box;
    return fallback || [root, root.childNodes.length];
}

// ---------- the API ----------

export function liveSource(box) {
    return boxes.has(box) ? boxes.get(box).src : (box.innerText || '');
}

export function liveParts(box) {
    return boxes.has(box) ? boxes.get(box).parts : [];
}

export function liveSelection(box) {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || !box.contains(sel.anchorNode)) {
        const n = liveSource(box).length;
        return [n, n];
    }
    const r = sel.getRangeAt(0);
    const a = offsetOf(box, r.startContainer, r.startOffset);
    const b = r.collapsed ? a : offsetOf(box, r.endContainer, r.endOffset);
    return [Math.min(a, b), Math.max(a, b)];
}

export function liveSelect(box, a, b = a) {
    showOpen(box, a, b);
    const range = document.createRange();
    range.setStart(...pointAt(box, a));
    range.setEnd(...pointAt(box, b));
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
}

function remember(st, kind) {
    const now = Date.now();
    const typing = kind === 'typing' && st.lastEdit === 'typing' && now - st.lastAt < COALESCE_MS;
    if (!typing) {
        st.undo.push({ src: st.src, sel: st.sel });
        if (st.undo.length > UNDO_LIMIT) st.undo.shift();
    }
    st.redo = [];
    st.lastEdit = kind;
    st.lastAt = now;
}

function changed(box, st, src, a, b, kind) {
    if (src === st.src) return;
    remember(st, kind);
    st.src = src;
    draw(box, st, a, b);
    st.sel = [a, b];
    st.onChange(src);
}

export function liveReplace(box, a, b, text, select = null) {
    const st = boxes.get(box);
    if (!st) return;
    const src = st.src.slice(0, a) + text + st.src.slice(b);
    const [sa, sb] = select || [a + text.length, a + text.length];
    st.lastEdit = null;
    changed(box, st, src, sa, sb, 'edit');
}

export function liveSet(box, source) {
    const st = boxes.get(box);
    if (!st || st.src === source) return;
    st.src = source;
    const [a, b] = st.sel || [source.length, source.length];
    draw(box, st, Math.min(a, source.length), Math.min(b, source.length));
}

function undo(box, st, back) {
    const from = back ? st.undo : st.redo;
    const to = back ? st.redo : st.undo;
    const step = from.pop();
    if (!step) return;
    to.push({ src: st.src, sel: st.sel });
    st.src = step.src;
    st.lastEdit = null;
    const [a, b] = step.sel || [step.src.length, step.src.length];
    draw(box, st, a, b);
    st.sel = [a, b];
    st.onChange(st.src);
}

/** Makes `box` an editable live preview of `source`; onChange(source) after each change. */
export function liveEdit(box, source, onChange) {
    installCss();
    const st = { src: String(source ?? ''), parts: [], undo: [], redo: [], onChange, sel: null, lastEdit: null, lastAt: 0, composing: false };
    boxes.set(box, st);
    box.dataset.live = '1';
    box.contentEditable = 'true';
    draw(box, st);
    if (box.dataset.liveBound) return;
    box.dataset.liveBound = '1';
    box.addEventListener('input', (e) => {
        const s = boxes.get(box);
        if (!s || s.composing) return;
        const src = sourceOf(box);
        const [a, b] = liveSelection(box);
        changed(box, s, src, a, b, e.inputType === 'insertText' ? 'typing' : 'edit');
    });
    box.addEventListener('compositionstart', () => { const s = boxes.get(box); if (s) s.composing = true; });
    box.addEventListener('compositionend', () => {
        const s = boxes.get(box);
        if (!s) return;
        s.composing = false;
        const [a, b] = liveSelection(box);
        changed(box, s, sourceOf(box), a, b, 'typing');
    });
    box.addEventListener('beforeinput', (e) => {
        const s = boxes.get(box);
        if (!s) return;
        if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') {
            e.preventDefault();
            undo(box, s, e.inputType === 'historyUndo');
        } else if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') {
            e.preventDefault();
            const [a, b] = liveSelection(box);
            liveReplace(box, a, b, '\n');
        }
    });
    box.addEventListener('keydown', (e) => {
        const s = boxes.get(box);
        if (!s || s.composing) return;
        const mod = e.ctrlKey || e.metaKey;
        const key = e.key.toLowerCase();
        if (mod && !e.altKey && (key === 'z' || key === 'y')) {
            e.preventDefault();
            e.stopPropagation();
            undo(box, s, key === 'z' && !e.shiftKey);
        } else if (e.key === 'Enter' && !mod && !e.altKey && !e.defaultPrevented) {
            e.preventDefault();
            const [a, b] = liveSelection(box);
            liveReplace(box, a, b, '\n');
        }
    });
    box.addEventListener('paste', (e) => {
        if (e.defaultPrevented || !boxes.has(box)) return;
        e.preventDefault();
        const text = ((e.clipboardData && e.clipboardData.getData('text/plain')) || '').replace(/\r\n?/g, '\n');
        const [a, b] = liveSelection(box);
        liveReplace(box, a, b, text);
    });
    box.addEventListener('drop', (e) => { if (boxes.has(box)) e.preventDefault(); });
}

/** The box is no longer edited: drawn as before by its element. */
export function liveStop(box) {
    boxes.delete(box);
    delete box.dataset.live;
}

// The caret moving: the parts it is in show their marks; remembered for undo.
document.addEventListener('selectionchange', () => {
    const sel = window.getSelection();
    const node = sel && sel.anchorNode;
    const box = node && (node.nodeType === 1 ? node : node.parentElement)?.closest('[data-live]');
    const st = box && boxes.get(box);
    if (!st || st.composing) return;
    const [a, b] = liveSelection(box);
    st.sel = [a, b];
    showOpen(box, a, b);
});
