// ============================================================
// core/gl/elements.js — Element types in the language: what each type
// is in a .gl file, without drawing or editing it. Each type's
// elements/<type>/<type>.lang.js registers one (elements/lang.js imports
// them all), so the format can be read and written anywhere, in Node
// too. No state, no DOM.
//
// ELEMENT LANGUAGE CONTRACT — registerElementLang({
//   type        'shape': written .shape
//   params      { name: field, … } in the order they are written; a
//               field is { kind, label, doc, values, labels, min, max,
//               step, default }:
//                 kind  'number' | 'text' | 'color' | 'choice' (values;
//                       labels: what the panel shows) | 'yesno' | 'file'
//                 default  the value when it isn't written (the panel's)
//                 allowNone  a colour that may be 'none' (default yes)
//               Colour parameters join COLOR_PARAMS: the palette, colour
//               formulas and the picker then know them.
//               numbers are read back as numbers. BOX, BOX_STYLE and
//               TEXT_STYLE below are the usual ones.
//   body        the property written as the indented body (or null);
//               serializeBody(el) / parseBody(text, el, ctx) for a body
//               of its own (rows, points, children)
//   directive(el)  optional: a directive other than element.<type>
//   omit(el)    optional: a Set of params not written for this element
//   afterParse(el)  optional: completes an element just read
//   defaults({ scale, dark, usedVars })  a new element's values (scale:
//               slide width / 1920; dark: dark mode; usedVars(keep?): the
//               variables the slides' elements set, for a fresh name)
//   syncGeometry(el), propChanged(el, prop, before)  optional: model
//               rules (a circle's centre and radius kept with its box)
//   files(el)   optional: the project files it uses (paths)
//   links(el)   optional: its copies of files from elsewhere, with the
//               original each follows: [{ copy, original, kind, follow }]
//               (kind 'figure' | 'table' | 'data': read as plot data;
//               follow: refreshed from the original now). Every list of
//               linked files reads it (core/projectLinks.js)
//   texts(el)   optional: the texts it shows (Markdown)
// })
// ============================================================

const LANGS = new Map();

const num = (label, extra = {}) => ({ kind: 'number', label, ...extra });

/** Position and size: every element's first parameters. */
export const BOX = { x: num('X'), y: num('Y'), width: num('Width', { min: 0 }), height: num('Height', { min: 0 }) };
/** The box's look. */
export const BOX_STYLE = {
    bg: { kind: 'color', label: 'Background' },
    borderCol: { kind: 'color', label: 'Border colour' },
    borderWidth: num('Border width', { min: 0 }),
    borderStyle: { kind: 'choice', label: 'Border style', values: ['solid', 'dashed', 'dotted', 'none'] },
};
/** Where a text sits in its box. */
export const ALIGN = {
    textAlign: { kind: 'choice', label: 'Align', values: ['left', 'center', 'right'] },
    verticalAlign: { kind: 'choice', label: 'Vertical align', values: ['top', 'center', 'bottom'] },
};
/** A text's font. */
export const TEXT_STYLE = {
    fontSize: num('Font size', { min: 1 }),
    fontFamily: { kind: 'text', label: 'Font' },
    fontColor: { kind: 'color', label: 'Text colour' },
};

/** A whole text bold, italic or underlined (also a text style's: on a box and on words). */
export const TEXT_MARKS = {
    bold: { kind: 'yesno', label: 'Bold' },
    italic: { kind: 'yesno', label: 'Italic' },
    underline: { kind: 'yesno', label: 'Underlined' },
};

// ---------- colour parameters ----------
// Every element parameter that is a colour (#hex, @palette/40, a formula):
// the palette follows them, colour formulas paint them, the colour picker
// edits them. One live list: the types still without a language are
// written here; each language adds its kind:'color' parameters.
export const COLOR_PARAMS = ['bg', 'borderCol', 'fontColor', 'stroke', 'fill', 'accent'];
const colorListeners = [];

/** fn(list) now and again whenever a language adds colour parameters. */
export function onColorParams(fn) {
    colorListeners.push(fn);
    fn(COLOR_PARAMS);
}

function addColorParams(lang) {
    const fresh = Object.entries(lang.params || {}).filter(([k, f]) => f.kind === 'color' && !COLOR_PARAMS.includes(k)).map(([k]) => k);
    if (!fresh.length) return;
    COLOR_PARAMS.push(...fresh);
    colorListeners.forEach(fn => fn(COLOR_PARAMS));
}

const KINDS = new Set(['number', 'text', 'color', 'choice', 'yesno', 'file']);

export function registerElementLang(def) {
    if (!def || !def.type) throw new Error('An element language needs a type');
    if (LANGS.has(def.type)) throw new Error(`Element language '${def.type}' is registered twice`);
    for (const [name, field] of Object.entries(def.params || {})) {
        if (!KINDS.has(field.kind)) throw new Error(`Element '${def.type}': parameter ${name} has an unknown kind '${field.kind}'`);
        if (field.kind === 'choice' && !Array.isArray(field.values)) throw new Error(`Element '${def.type}': choice ${name} needs values`);
    }
    if (typeof def.defaults !== 'function') throw new Error(`Element '${def.type}' needs defaults({ scale, dark })`);
    LANGS.set(def.type, def);
    addColorParams(def);
    return def;
}

/** The language of element type `type`, else null. */
export function elementLang(type) {
    return LANGS.get(type) || null;
}

export function elementLangs() {
    return [...LANGS.values()];
}

/** The format's view of a language: what core/gl/glformat.js reads and writes. */
export function glSpecOf(lang) {
    const params = Object.entries(lang.params || {});
    return {
        props: params.map(([k]) => k),
        numericProps: params.filter(([, f]) => f.kind === 'number').map(([k]) => k),
        body: lang.body ?? null,
        serializeBody: lang.serializeBody,
        parseBody: lang.parseBody,
        // a version's words for a body the type reads itself (columns, tables: core/gl/versions.js)
        versionBody: lang.versionBody,
        readVersionBody: lang.readVersionBody,
        shareFromVersion: lang.shareFromVersion,
        directive: lang.directive,
        // its other settings kept in this property (a component's arguments: { title: 'Results' })
        args: lang.args,
        omit: lang.omit,
        afterParse: lang.afterParse,
    };
}
