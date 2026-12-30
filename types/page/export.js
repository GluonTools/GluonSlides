// ============================================================
// types/page/export.js — A page exported (export/doctypes.js): one HTML file, the
// page as wide as the reader's window (scaled down when narrower than
// it, never up), its objects as in the editor; narrower than a phone's
// limit (core/reflow.js NARROW.below), laid out again for it (its rows
// one under the other, glues as columns: core/reflow.js narrowLayout),
// unless the page says reflow:no. Those with a step
// (step:2) appear when they are scrolled into view (and their
// animations start then); in a scroll stepper (core/stepper.js) at its
// steps, as the reader scrolls through it (hidden again going back), its
// variables following the scrolling, what it holds pinned if it says so.
// What every type shares (math, fonts, the versions' menu, the live
// script) comes from export/html.js; a site's menu (nav) from the site.
// ============================================================

import { escapeHtml, exportElementMarkup } from '../../core/render.js';
import { elementStep, elementUntil } from '../../core/steps.js';
import { stepperOf } from '../../core/stepper.js';
import { withSlideContext, invalidateNumbering } from '../../core/fields.js';
import { applyFormulas, syncThemeColors } from '../../core/bindings.js';
import { startingVariables } from '../../core/variables.js';
import { state, applyDocumentSize } from '../../core/state.js';
import { linksScript } from '../../export/links.js';
import { narrowLayout, NARROW } from '../../core/reflow.js';
import { withEachCombo, mergeVariants, comboKey } from '../../export/versions.js';
import { registerDocExport } from '../../export/doctypes.js';
import { langTitles } from '../../core/gl/versions.js';
import { poweredByFooter, POWERED_BY_CSS } from '../../core/builtinMacros.js';
import { a4Height, sheetStarts, sheetShift } from './sheets.js';
import { resolveQuery } from '../../core/macros.js';

/** The page's markup: its objects, those that appear on scrolling marked data-step. */
export function pageMarkup(p) {
    return pageOpen(p) + pageParts(p).join('') + '</div>';
}

/** The page's opening tag. */
function pageOpen(p) {
    const bg = p.isDarkMode ? '#1e293b' : '#ffffff';
    return `<div class="slide gl-page" id="slide-0" data-source="0" style="width: ${p.slideWidth}px; height: ${p.slideHeight}px; background: ${bg};">`;
}

/** Its objects' markup, one each. */
function pageParts(p) {
    const page = (p.slides || [])[0] || { elements: [] };
    const parts = [];
    (page.elements || []).forEach(el => {
        const html = exportElementMarkup(el, p);
        // in a scroll stepper: data-glin its id, data-gls / data-glu the steps it is shown at
        const st = stepperOf(el, page);
        if (st) {
            const until = elementUntil(el);
            const attrs = `data-glin="${escapeHtml(String(st.id))}" ${elementStep(el) > 1 ? `data-gls="${elementStep(el)}" ` : ''}${until !== null ? `data-glu="${until}" ` : ''}`;
            parts.push(html.replace(/^<div /, `<div ${attrs}`));
            return;
        }
        parts.push(elementStep(el) > 1 ? html.replace(/^<div /, '<div data-step="2" ') : html);
    });
    return parts;
}

/**
 * The narrow layout as CSS: each object's place when the page is narrow
 * (.gl-narrow, set by the script). A scaled object is drawn at its own
 * size and shown smaller (scale, about its centre: placed so its top
 * left is the box's). `scope`: the version it is for (several in the
 * file: export/versions.js), or none.
 */
/**
 * Printed (the PDF), on A4 sheets as wide as the page: its objects moved
 * down so that none is cut by a sheet's end (types/page/sheets.js), the
 * page as tall as its sheets.
 */
function sheetsLayout(p) {
    const page = (p.slides || [])[0] || { elements: [] };
    const W = Number(p.slideWidth) || 1200;
    const S = a4Height(W);
    const els = (page.elements || []).filter(el => el.id !== undefined);
    // a query's entries are broken between, not the query (a group's heading kept with its first entry)
    const boxes = [];
    const parts = []; // { el, k, y: inside the query, abs: on the page }
    els.forEach(el => {
        const top = Number(el.y) || 0;
        const found = el.type === 'query' ? resolveQuery(el, p) : null;
        if (!found || found.error || !found.children.length) {
            boxes.push({ top, bottom: top + (Number(el.height) || 0) });
            return;
        }
        let heading = null;
        found.children.forEach((c, k) => {
            const b = { top: top + (Number(c.y) || 0), bottom: top + (Number(c.y) || 0) + (Number(c.height) || 0) };
            parts.push({ el, k, y: Number(c.y) || 0, abs: b.top });
            if (heading) { b.top = heading.top; heading = null; }
            if (c.type === 'text' && /^#{1,6}\s/.test(String(c.content || '')) && k < found.children.length - 1) { heading = b; return; }
            boxes.push(b);
        });
    });
    const starts = sheetStarts(boxes, S, Number(p.slideHeight) || S);
    const shiftOf = (y) => sheetShift(y, starts, S);
    const moves = new Map(els.map(el => [el.id, { top: Number(el.y) || 0, shift: shiftOf(Number(el.y) || 0) }]).filter(([, m]) => m.shift));
    // an entry moved further than its query: its place inside the query
    const partMoves = parts.map(pt => ({ id: pt.el.id, k: pt.k, top: pt.y, shift: shiftOf(pt.abs) - shiftOf(Number(pt.el.y) || 0) })).filter(m => m.shift);
    return { width: W, sheet: S, count: starts.length, moves, partMoves };
}

function sheetsCss(layout, scope = '') {
    const within = scope ? `html[data-glversion="${scope.replace(/["\\]/g, '')}"] ` : '';
    const rules = [`${within}.gl-page { height: ${layout.sheet * layout.count}px !important; }`];
    layout.moves.forEach((m, id) => rules.push(`${within}.gl-page > [data-glid="${String(id).replace(/["\\]/g, '')}"] { top: ${Math.round((m.top + m.shift) * 10) / 10}px !important; }`));
    (layout.partMoves || []).forEach(m => rules.push(`${within}.gl-page > [data-glid="${String(m.id).replace(/["\\]/g, '')}"] .gl-query-parts > :nth-child(${m.k + 1}) { top: ${Math.round((m.top + m.shift) * 10) / 10}px !important; }`));
    return rules.join('\n');
}

function narrowCss(narrow, scope = '') {
    if (!narrow) return '';
    const within = scope ? `html[data-glversion="${scope.replace(/["\\]/g, '')}"] ` : '';
    const px = (v) => `${Math.round(v * 10) / 10}px`;
    const rules = [];
    narrow.boxes.forEach((b, id) => {
        const k = b.scale || 1;
        const left = b.x + (k - 1) * b.width / 2;
        const top = b.y + (k - 1) * b.height / 2;
        rules.push(`${within}.gl-page.gl-narrow > [data-glid="${String(id).replace(/["\\]/g, '')}"] { left: ${px(left)} !important; top: ${px(top)} !important; width: ${px(b.width)} !important; height: ${px(b.height)} !important;${k !== 1 ? ` scale: ${Math.round(k * 10000) / 10000};` : ''} }`);
    });
    return rules.join('\n');
}

/**
 * Scroll steppers (core/stepper.js): as the window scrolls, each one's
 * progress (p: 0 with the middle of the window at its top, 1 at its
 * bottom) and step; its objects shown at their steps (gl-step-off
 * otherwise), what it holds kept on screen if pinned, and its variables
 * (its lines) given to the live engine (export/html.js: gluon-stepper).
 */
const steppersScript = `(function () {
var page = document.getElementById('slide-0');
var steppers = [].slice.call(page.querySelectorAll('[data-glstepper]')).map(function (node) {
    var spec = {};
    try { spec = JSON.parse(node.getAttribute('data-glstepper')); } catch (e) { /* none */ }
    return { node: node, spec: spec, members: [].slice.call(page.querySelectorAll('[data-glin="' + spec.id + '"]')), p: -1, step: 0 };
});
if (!steppers.length) return;
function update() {
    steppers.forEach(function (s) {
        var r = s.node.getBoundingClientRect();
        if (!r.height) return;
        var p = Math.min(1, Math.max(0, (window.innerHeight / 2 - r.top) / r.height));
        var step = Math.min(s.spec.steps, Math.floor(p * s.spec.steps) + 1);
        if (step !== s.step) {
            s.step = step;
            s.members.forEach(function (m) {
                var from = Number(m.getAttribute('data-gls')) || 1;
                var until = m.hasAttribute('data-glu') ? Number(m.getAttribute('data-glu')) : Infinity;
                m.classList.toggle('gl-step-off', step < from || step > until);
            });
        }
        if (s.spec.pin) {
            // in page units: the page is scaled (fit), the stepper's box is its own height there
            var k = r.height / (s.node.offsetHeight || 1);
            var held = 0;
            s.members.forEach(function (m) { held = Math.max(held, m.offsetTop + m.getBoundingClientRect().height / k - s.node.offsetTop); });
            var shift = Math.min(Math.max(0, -r.top / k), Math.max(0, s.node.offsetHeight - held));
            s.members.forEach(function (m) { m.style.translate = shift ? '0 ' + shift + 'px' : ''; });
        }
        if (p !== s.p) {
            s.p = p;
            if (s.spec.tracks) window.dispatchEvent(new CustomEvent('gluon-stepper', { detail: { spec: s.spec, p: p } }));
        }
    });
}
var queued = false;
function soon() { if (!queued) { queued = true; requestAnimationFrame(function () { queued = false; update(); }); } }
window.addEventListener('scroll', soon, { passive: true });
window.addEventListener('resize', soon);
window.addEventListener('gluon-rendered', soon);
update();
// the live engine (export/html.js) may start after this script: once more when the page has loaded
window.addEventListener('load', function () { steppers.forEach(function (s) { s.p = -1; }); update(); });
})();`;

/** The script that fits the page to the window and reveals what is scrolled into view. `layouts`: per version, { H, NW, NH }. */
function pageScript(p, narrow, layouts = {}) {
    return `<script>(function () {
// the animations (export/html.js liveScript) play on "slide 0, every step": those of an object not yet revealed wait
window.GluonViewer = { position: function () { return { slide: 0, step: Infinity }; } };
var W = ${Number(p.slideWidth) || 1200}, H = ${Number(p.slideHeight) || 600};
// narrower than BELOW: the page laid out for a phone (core/reflow.js), NW wide, filling the window
var NW = ${narrow ? narrow.width : 0}, NH = ${narrow ? narrow.height : 0}, BELOW = ${NARROW.below};
var frame = document.getElementById('gl-page-frame'), page = document.getElementById('slide-0');
// in each version its own height and phone layout (export/versions.js)
var LAYOUTS = ${JSON.stringify(layouts)};
function fit() {
    var L = LAYOUTS[document.documentElement.getAttribute('data-glversion')];
    if (L) { H = L.H; NW = L.NW; NH = L.NH; }
    var room = frame.parentNode.clientWidth || document.documentElement.clientWidth;
    var narrow = NW > 0 && room < BELOW;
    var w = narrow ? NW : W, h = narrow ? NH : H;
    var s = narrow ? room / NW : Math.min(1, room / W);
    if (page.classList.contains('gl-narrow') !== narrow) {
        page.classList.toggle('gl-narrow', narrow);
        window.dispatchEvent(new CustomEvent('gluon-rendered'));
    }
    page.style.width = w + 'px';
    page.style.height = h + 'px';
    page.style.transform = 'scale(' + s + ')';
    frame.style.width = (w * s) + 'px';
    frame.style.height = (h * s) + 'px';
}
// hidden before anything is drawn (fit() lays the page out): no flash of them, then a fade out
var later = page.querySelectorAll('[data-step]');
if ('IntersectionObserver' in window) later.forEach(function (node) { node.classList.add('gl-unrevealed'); });
window.addEventListener('resize', fit);
window.addEventListener('gluon-version', function () { fit(); window.dispatchEvent(new CustomEvent('gluon-rendered')); });
fit();
function reveal(node) {
    node.classList.remove('gl-unrevealed');
    window.dispatchEvent(new CustomEvent('gluon-rendered'));
}
if (!('IntersectionObserver' in window)) return;
var seen = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) { if (e.isIntersecting) { seen.unobserve(e.target); reveal(e.target); } });
}, { threshold: 0.15 });
later.forEach(function (node) { seen.observe(node); });
})();
${steppersScript}<\/script>`;
}

/**
 * The page as one HTML file. `styles`: the stylesheets (KaTeX, text
 * styles, fonts) as <style> elements; `liveScript(needed, needsMatplotlib)`:
 * the sliders' and animations' engine (export/html.js).
 */
/**
 * A site's menu (types/site/site.js siteNav) around the page: { top, side,
 * bottom } markup.
 *   top    tabs, a group's pages in a dropdown (opened on hover or when
 *          focused: no script); ☰ on a narrow screen
 *   side   a list down the left, groups as headings; previous / next
 *          under the page
 *   none   nothing
 */
function siteMarkup(nav) {
    const none = { top: '', side: '', bottom: '' };
    if (!nav || nav.place === 'none') return none;
    // a title with translations: shown in the reader's language (export/versions.js swaps data-gl-tr)
    const label = (text, titles) => (titles && Object.keys(titles).length
        ? `<span data-gl-tr="${escapeHtml(JSON.stringify(titles))}">${escapeHtml(text)}</span>`
        : escapeHtml(text));
    const a = (href, html, cls = '', current = false, hint = '') => {
        const classes = [cls, current ? 'current' : ''].filter(Boolean).join(' ');
        return `<a${classes ? ` class="${classes}"` : ''} href="${escapeHtml(href)}"${current ? ' aria-current="page"' : ''}${hint ? ` title="${escapeHtml(hint)}"` : ''}>${html}</a>`;
    };
    const title = nav.home ? a(nav.home.href, escapeHtml(nav.title), 'gl-site-title', nav.home.current) : `<span class="gl-site-title">${escapeHtml(nav.title)}</span>`;
    if (nav.place === 'side') {
        const groups = nav.sections.map(s => `<div class="gl-site-group">${s.name ? `<div class="gl-site-section">${label(s.name, s.names)}</div>` : ''}${s.entries.map(e => a(e.href, label(e.title, e.titles), '', e.current)).join('')}</div>`).join('');
        const side = `<input type="checkbox" id="gl-site-toggle" class="gl-site-toggle" hidden><aside class="gl-site-side">${title}<label for="gl-site-toggle" class="gl-site-burger" title="Menu">☰</label><nav>${groups}</nav></aside>`;
        const bottom = nav.prev || nav.next
            ? `<footer class="gl-site-pager">${nav.prev ? a(nav.prev.href, `← ${label(nav.prev.title, nav.prev.titles)}`, 'prev') : '<span></span>'}${nav.next ? a(nav.next.href, `${label(nav.next.title, nav.next.titles)} →`, 'next') : '<span></span>'}</footer>`
            : '';
        return { top: '', side, bottom };
    }
    const tabs = nav.tabs.map(t => {
        if (!t.entries) return a(t.href, label(t.title, t.titles), 'gl-site-tab', t.current, t.page && t.page !== t.title ? t.page : '');
        return `<div class="gl-site-drop${t.current ? ' current' : ''}"><button type="button" class="gl-site-tab" aria-haspopup="true">${label(t.title, t.titles)} <span aria-hidden="true">▾</span></button><div class="gl-site-menu">${t.entries.map(e => a(e.href, label(e.title, e.titles), '', e.current)).join('')}</div></div>`;
    }).join('');
    const top = `<header class="gl-site-nav"><input type="checkbox" id="gl-site-toggle" class="gl-site-toggle" hidden>${title}<label for="gl-site-toggle" class="gl-site-burger" title="Menu">☰</label><nav>${tabs}</nav></header>`;
    return { top, side: '', bottom: '' };
}

export async function pageHtml(p, { styles, liveScript, site = null, versions = null }) {
    const list = versions ? versions.list : [{}];
    const menu = versions ? versions.menu : { markup: '', script: '', lang: '' };
    invalidateNumbering(p);
    // in each version: as tall as its content, its objects, its layout for a phone (with the same values: sliders at their start)
    const drawn = withEachCombo(p, list, () => {
        applyDocumentSize(p);
        applyFormulas(startingVariables(p), p);
        const parts = withSlideContext({ source: 0, number: 1, total: 1 }, () => pageParts(p));
        return { parts, height: p.slideHeight, narrow: narrowLayout((p.slides || [])[0], p), sheets: sheetsLayout(p) };
    });
    applyDocumentSize(p); // back to the version the editor shows
    if (p === state) applyFormulas(); else syncThemeColors();
    const several = list.length > 1;
    const layouts = several ? Object.fromEntries(drawn.map((d, i) => [comboKey(list[i]), { H: d.height, NW: d.narrow ? d.narrow.width : 0, NH: d.narrow ? d.narrow.height : 0 }])) : {};
    const firstHeight = drawn[0].height;
    const markup = `${pageOpen({ ...p, slideHeight: firstHeight })}${mergeVariants(drawn.map(d => d.parts), list).join('')}</div>`;
    const narrow = drawn[0].narrow;
    const narrowRules = several ? drawn.map((d, i) => narrowCss(d.narrow, comboKey(list[i]))).join('\n') : narrowCss(narrow);
    const sheetRules = several ? drawn.map((d, i) => sheetsCss(d.sheets, comboKey(list[i]))).join('\n') : sheetsCss(drawn[0].sheets);
    const liveJs = await liveScript(/data-glslider|data-glinput|data-gl-plot|data-glbind|data-glanim|data-glstepper/.test(markup), /&quot;lang&quot;:&quot;matplotlib&quot;/.test(markup));
    const bg = p.isDarkMode ? '#0f172a' : '#f1f5f9';
    const nav = siteMarkup(site);
    // Powered by under the page, small (Project settings): exported with a site, the site's setting decides
    const footnote = (site ? site.poweredBy : p.poweredBy) ? poweredByFooter({ dark: p.isDarkMode }) : '';
    const ink = p.isDarkMode ? '#e2e8f0' : '#0f172a', bar = p.isDarkMode ? '#1e293b' : '#ffffff', muted = p.isDarkMode ? '#94a3b8' : '#64748b';
    return `<!DOCTYPE html><html lang="${escapeHtml(menu.lang || 'en')}" data-equations="${p.equations === 'text' ? 'text' : 'center'}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(p.projectName || 'Page')}</title>
        ${styles}
        <style>
            html, body { margin: 0; padding: 0; }
            body { background: ${bg}; font-family: sans-serif; overflow-x: hidden; }
            .gl-page-frame { margin: 0 auto; position: relative; }
            .gl-page { position: absolute; left: 0; top: 0; transform-origin: top left; overflow: hidden; }
            .gl-page [data-gl-name] { scroll-margin-top: 80px; } /* under a site's menu */
            .gl-page [data-step] { transition: opacity 0.6s ease, translate 0.6s ease; }
            .gl-page .gl-unrevealed { opacity: 0; translate: 0 32px; }
            .gl-page [data-gls], .gl-page [data-glu] { transition: opacity 0.4s ease; }
            .gl-page .gl-step-off { opacity: 0; pointer-events: none; } /* a scroll stepper's object, not at its step */
            [data-gl-link] { cursor: pointer; }
            .gl-off { display: none !important; } /* hidden by its condition (visible:"=…") */
            .gl-colorkey .gl-key.off { opacity: 0.35; text-decoration: line-through; }
            .gl-colorkey .gl-key.off .gl-key-swatch { filter: grayscale(1); }
            /* a site's menu (types/site/site.js siteNav): tabs on top, or a list on the side */
            .gl-site-nav { position: sticky; top: 0; z-index: 10; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 20px; padding: 8px 20px; background: ${bar}; color: ${ink}; font: 15px/1.4 system-ui, sans-serif; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.12); }
            .gl-site-nav a, .gl-site-side a { color: inherit; text-decoration: none; padding: 4px 8px; border-radius: 4px; }
            .gl-site-nav a:hover, .gl-site-side a:hover, .gl-site-tab:hover { background: rgba(127, 127, 127, 0.15); }
            .gl-site-title { font-weight: 700; }
            .gl-site-nav nav { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 6px; }
            .gl-site-tab { font: inherit; color: inherit; background: none; border: 0; cursor: pointer; padding: 4px 8px; border-radius: 4px; }
            .gl-site-nav a.current, .gl-site-drop.current > .gl-site-tab { font-weight: 600; box-shadow: inset 0 -2px 0 currentColor; border-radius: 0; }
            .gl-site-drop { position: relative; }
            .gl-site-menu { display: none; position: absolute; left: 0; top: 100%; min-width: 200px; padding: 6px; background: ${bar}; border-radius: 8px; box-shadow: 0 6px 20px rgba(0, 0, 0, 0.18); z-index: 11; }
            .gl-site-drop:hover .gl-site-menu, .gl-site-drop:focus-within .gl-site-menu { display: flex; flex-direction: column; }
            .gl-site-menu a { white-space: nowrap; }
            .gl-site-menu a.current { font-weight: 600; box-shadow: inset 2px 0 0 currentColor; border-radius: 0; }
            .gl-site-burger { display: none; cursor: pointer; font-size: 20px; padding: 0 6px; margin-left: auto; }
            body.gl-has-side { display: flex; align-items: flex-start; }
            .gl-site-side { position: sticky; top: 0; flex: 0 0 240px; box-sizing: border-box; height: 100vh; overflow-y: auto; padding: 18px 12px; background: ${bar}; color: ${ink}; font: 15px/1.4 system-ui, sans-serif; box-shadow: 1px 0 4px rgba(0, 0, 0, 0.12); }
            .gl-site-side .gl-site-title { display: block; margin-bottom: 12px; }
            .gl-site-side nav { display: flex; flex-direction: column; gap: 10px; }
            .gl-site-side .gl-site-group { display: flex; flex-direction: column; gap: 1px; }
            .gl-site-side a.current { font-weight: 600; box-shadow: inset 3px 0 0 currentColor; border-radius: 0 4px 4px 0; }
            .gl-site-section { color: ${muted}; font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; padding: 2px 8px; }
            .gl-site-main { flex: 1; min-width: 0; }
            .gl-site-pager { display: flex; justify-content: space-between; gap: 20px; padding: 24px 20px 40px; font: 15px/1.4 system-ui, sans-serif; }
            .gl-site-pager a { color: ${ink}; text-decoration: none; padding: 10px 14px; border-radius: 8px; background: ${bar}; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.12); }
            @media (max-width: 720px) {
                .gl-site-burger { display: inline-block; }
                .gl-site-nav nav { display: none; flex-basis: 100%; flex-direction: column; align-items: stretch; }
                .gl-site-toggle:checked ~ nav { display: flex; }
                .gl-site-menu { position: static; display: flex; flex-direction: column; box-shadow: none; padding: 0 0 0 12px; }
                body.gl-has-side { display: block; }
                .gl-site-side { position: sticky; z-index: 10; height: auto; display: flex; flex-wrap: wrap; align-items: center; padding: 8px 20px; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.12); }
                .gl-site-side .gl-site-title { margin: 0; }
                .gl-site-side nav { display: none; flex-basis: 100%; margin-top: 8px; }
                .gl-site-toggle:checked ~ .gl-site-side nav { display: flex; }
            }
            ${footnote ? POWERED_BY_CSS : ''}
            ${narrowRules}
            @page { size: ${drawn[0].sheets.width}px ${drawn[0].sheets.sheet}px; margin: 0; }
            @media print {
                ${sheetRules}
                body { background: #ffffff; }
                .gl-site-nav, .gl-site-side, .gl-site-pager { display: none; }
                body.gl-has-side { display: block; }
                .gl-page-frame { width: auto !important; height: auto !important; }
                .gl-page { position: relative; transform: none !important; }
                .gl-page .gl-unrevealed { opacity: 1; translate: none; }
            }
        </style></head><body class="gluon-page${nav.side ? ' gl-has-side' : ''}">${nav.top}${nav.side}<main class="gl-site-main"><div class="gl-page-frame" id="gl-page-frame">${markup}</div>${nav.bottom}${footnote}</main>
        ${menu.markup}${menu.script}${pageScript({ ...p, slideHeight: firstHeight }, narrow, layouts)}${linksScript()}${liveJs}</body></html>`;
}

registerDocExport('page', {
    html: (p, shared, opts) => pageHtml(p, {
        styles: shared.styles,
        versions: { list: shared.list, menu: shared.menu },
        liveScript: shared.liveScript,
        site: opts.site, // part of a site: its menu
    }),
    // in a site's menu: the page's own title (in each language)
    menuTitle: (p) => (p.slides[0] && p.slides[0].title) || null,
    menuTitles: (p) => (p.slides[0] ? langTitles(p.slides[0]) : {}),
});
