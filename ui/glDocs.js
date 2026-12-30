// ============================================================
// ui/glDocs.js — Finding a line's documentation in docs/gluon-format.md
// (the source view's right-click → Help, ui/glHelp.js): the section of a
// directive (.query, .slide, .style.text…), of the element type a layer
// or a part belongs to (.line in a .plot, .data in a .table), or of
// component instances; and the address of that section online. No page,
// no project: tests/unit can run it.
// ============================================================

export const DOCS = 'https://github.com/GluonTools/GluonSlides/blob/main/docs/';

// directives documented under another name
const ALIASES = {
    var: 'Variables', vars: 'Variables',
    site: 'Site',
    glue: 'column, row, grid (flow containers; glue)',
    macro: 'component instance',
};

/** The headings of a Markdown text: [{ level, text, line }] (outside fenced code). */
export function headings(md) {
    const out = [];
    let fenced = false;
    String(md || '').split('\n').forEach((l, i) => {
        if (/^```/.test(l)) fenced = !fenced;
        const m = !fenced && l.match(/^(#{1,6})\s+(.*)$/);
        if (m) out.push({ level: m[1].length, text: m[2].trim(), line: i });
    });
    return out;
}

/** GitHub's anchor for a heading: lower case, punctuation dropped, spaces as dashes. */
export function slug(heading) {
    return String(heading).trim().toLowerCase()
        .replace(/[^\p{L}\p{N}\s_-]/gu, '')
        .replace(/\s/g, '-');
}

/** The names a heading documents: `.query` → query; "checkbox, numberbox, textbox, choice" → each. */
function namesOf(text) {
    const t = text.replace(/\(.*?\)/g, '').replace(/`/g, '');
    return t.split(/,|\s+and\s+/).map(s => s.trim().replace(/^\./, '')).filter(Boolean);
}

/** The heading documenting directive `name` (without its dot), or null. */
function headingFor(hs, name) {
    if (!name) return null;
    const alias = ALIASES[name];
    if (alias) return hs.find(h => h.text === alias) || null;
    // `.style.text`, `.defaults.figure`: their family's section
    const family = name.match(/^(style|defaults)\./);
    if (family) return hs.find(h => h.text === `\`.${family[1]}.<type>\``) || null;
    return hs.find(h => h.text === `\`.${name}\``)
        || hs.find(h => h.level >= 3 && namesOf(h.text).includes(name))
        || null;
}

/**
 * The documentation of directive `name` (no dot): { heading, slug, markdown } (its section,
 * up to the next heading of its level or above), or null. `parent`: the directive the line
 * is under (a plot's layer, a table's .data, a component's part): its section when `name`
 * has none of its own. `instance`: `name` is a component's (its instances' section).
 */
export function docSection(md, name, { parent = '', instance = false } = {}) {
    const hs = headings(md);
    const h = (instance ? headingFor(hs, 'macro') : null)
        || headingFor(hs, name)
        || headingFor(hs, parent);
    if (!h) return null;
    const next = hs.find(x => x.line > h.line && x.level <= h.level);
    const lines = String(md).split('\n').slice(h.line, next ? next.line : undefined);
    return { heading: h.text.replace(/`/g, ''), slug: slug(h.text), markdown: lines.join('\n') };
}

/** The section whose anchor is `anchor` (a link inside the docs: #include), as docSection gives it. */
export function sectionByAnchor(md, anchor) {
    const hs = headings(md);
    const h = hs.find(x => slug(x.text) === anchor);
    if (!h) return null;
    const next = hs.find(x => x.line > h.line && x.level <= h.level);
    return { heading: h.text.replace(/`/g, ''), slug: anchor, markdown: String(md).split('\n').slice(h.line, next ? next.line : undefined).join('\n') };
}

/** What a right-click at column `ch` of a .gl line is on: { name, param } (the directive without its dot, the key:value under the cursor). */
export function directiveAt(line, ch) {
    const m = String(line || '').match(/^\s*(::)?\.?([A-Za-z][\w.-]*)/);
    if (!m || !/^\s*\./.test(line)) return null;
    let param = '';
    for (const p of String(line).matchAll(/(^|\s)([A-Za-z][\w-]*):/g)) {
        const start = p.index + p[1].length;
        if (start > ch) break;
        param = p[2];
    }
    return { name: m[2], param };
}
