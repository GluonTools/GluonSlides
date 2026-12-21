// ============================================================
// core/draw.js — What drawing an element may use: small pure helpers,
// and the render context every element's drawing is given. Elements'
// *.render.js import this (and other pure modules), never the app's
// state: what depends on the open project comes through the context,
// so another host (a command-line compiler, another app on the format)
// draws them by giving its own (core/renderContext.js is the app's).
//
// RENDER CONTEXT CONTRACT — renderDom(domEl, el, ctx) and
// exportInner(el, ctx), exportStyle(el, ctx) get ctx = { context, rx, … }:
//   context      'canvas' | 'thumb' | 'export'
//   rx.vars()    the variables' values (what inputs set now; in an
//                export, where they start)
//   rx.startVars()  where they start (what a plot's ranges are found at)
//   rx.inputStart(el)  where an input (slider, checkbox, box, choice) starts
//   rx.choiceOptions(el)  a choice's options (its own, or from its file)
//   rx.colorKeyEntries(el)  a colour key's [{ key, color }]
//   rx.color(v)  a colour value as CSS (#hex, @palette/40, …)
//   rx.font(family)  the CSS font stack of a font family
//   rx.wordStyle(name)  a text style's settings on words as CSS ('': none) — headings, cells, labels
//   rx.markdown(node, text)  fills node with the text drawn (Markdown,
//                maths, citations, fields, variables, text commands)
//   rx.markdownHtml(text)  the same as an HTML string
//   rx.pagedText(el)  { content, more }: a text's first page and how many
//                more it continues on (an automatic reference list)
//   rx.image(path)  a project image (figures/…) as a URL ('' until loaded)
//   rx.tone(el)  'light' | 'dark': the background behind el (its tone
//                said, else what lies under it on the slide being drawn)
//   rx.data(path)  a project data file as a table (null while it loads)
//   rx.element(child, className)  a child element drawn (a group's, a
//                macro's), not interactive; rx.elementHtml(child) exported
//   rx.instance(el)  a macro instance's elements: { macro, children,
//                missingTargets, error }; rx.insideMacro(ref, fn) draws
//                fn() as inside macro ref (a macro using itself: an error)
//   rx.query(el)  what a .query shows (core/query.js), laid out at its
//                width: { macro, children, error, loading, count }
//   rx.connector(el)  for an export: a connector's ends when the shapes it
//                joins follow the variables (it is redrawn as they move), else null
// The element is already completed (styles, defaults, colours resolved).
// ============================================================

/** A Markdown image, ![alt](path "title"): its path in group 1. */
export const MD_IMAGE_RE = /!\[[^\]]*\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g;

/** The texts of an element that may hold Markdown (text, columns, table cells). */
export function markdownTexts(el) {
    const out = [];
    if (typeof el.content === 'string') out.push(el.content);
    (el.columns || []).forEach(c => out.push(c.content || ''));
    (el.rows || []).forEach(r => (Array.isArray(r) ? r : []).forEach(c => out.push(c || '')));
    return out;
}

export function escapeHtml(s) {
    return String(s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

// ---------- Alignment: single source of truth ----------

export function getHAlign(el) {
    return el.textAlign || 'center';
}

export function getVJustify(el) {
    switch (el.verticalAlign || 'center') {
        case 'top': return 'flex-start';
        case 'bottom': return 'flex-end';
        default: return 'center';
    }
}

export function textElementClass(el) {
    return `element-text align-${getHAlign(el)}`;
}

/** A text's bold / italic / underline as CSS properties ({ fontWeight, fontStyle, textDecoration }: '' when not set). */
export function textMarks(el) {
    const v = (k) => String(el[k] ?? '').toLowerCase();
    const on = (k) => (v(k) === 'yes' ? true : v(k) === 'no' ? false : null);
    const pick = (k, yes, no) => (on(k) === true ? yes : on(k) === false ? no : '');
    return {
        fontWeight: pick('bold', 'bold', 'normal'),
        fontStyle: pick('italic', 'italic', 'normal'),
        textDecoration: pick('underline', 'underline', 'none'),
    };
}

/** textMarks as a style attribute's text ("font-weight:bold;"…). */
export function textMarksCss(el) {
    const m = textMarks(el);
    return (m.fontWeight ? `font-weight:${m.fontWeight};` : '') + (m.fontStyle ? `font-style:${m.fontStyle};` : '') + (m.textDecoration ? `text-decoration:${m.textDecoration};` : '');
}

export function applyAlignmentStyles(domEl, el) {
    domEl.style.textAlign = getHAlign(el);

    domEl.classList.remove('align-left', 'align-center', 'align-right');
    domEl.classList.add('align-' + getHAlign(el));

    domEl.style.display = 'flex';
    domEl.style.flexDirection = 'column';
    domEl.style.justifyContent = getVJustify(el);
}
