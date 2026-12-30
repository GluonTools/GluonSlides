// ============================================================
// elements/inputs/inputs.lang.js — Inputs that set a variable, in the
// language: a checkbox, a number box, a text box and a choice. No state,
// no DOM.
//
//   .checkbox  id:3 var:show_fit value:yes label:"Show the fit"
//   .numberbox id:4 var:n min:1 max:1000 increment:1 value:100 label:"Samples"
//   .textbox   id:5 var:method value:"Adam" label:"Optimiser"
//   .choice    id:6 var:opts options:"Adam, SGD, NGD" value:"Adam" multiple:no label:"Methods"
//   .choice    id:7 var:run source:data/runs.csv use:header original:"/home/me/exp/runs.csv"
//
// `value` is where they start. A choice may take its options from a file
// (source, use:header | column:<name> | keys[:path], skip).
// ============================================================

import { registerElementLang, BOX, BOX_STYLE, TEXT_STYLE } from '../../core/gl/elements.js';

const COMMON = {
    ...BOX,
    var: { kind: 'text', label: 'Variable' },
    label: { kind: 'text', label: 'Label' },
    value: { kind: 'text', label: 'Starts with' },
    accent: { kind: 'color', label: 'Colour', allowNone: false },
    ...TEXT_STYLE,
    ...BOX_STYLE,
};

/** A new variable name: `base`, base2, base3… not set by an element yet. */
function freshName(base, used) {
    if (!used.has(base)) return base;
    let i = 2;
    while (used.has(`${base}${i}`)) i++;
    return `${base}${i}`;
}

/** A new input: size [w, h] at slide scale; extra(fresh) its own values. */
const defaultsOf = (size, extra) => ({ scale, dark, usedVars }) => ({
    x: 0, y: 0, width: Math.round(size[0] * scale), height: Math.round(size[1] * scale),
    fontSize: Math.round(30 * scale), fontFamily: 'sans-serif', fontColor: dark ? '#f8fafc' : '#0f172a',
    bg: 'transparent', borderCol: 'transparent', borderWidth: 0, borderStyle: 'solid',
    ...extra((base) => freshName(base, usedVars())),
});

export const CheckboxLang = registerElementLang({
    type: 'checkbox',
    params: { ...COMMON, value: { kind: 'yesno', label: 'Starts ticked' } },
    body: null,
    defaults: defaultsOf([420, 60], (fresh) => ({ var: fresh('show'), value: 'yes', label: 'Show it' })),
});

export const NumberboxLang = registerElementLang({
    type: 'numberbox',
    params: {
        ...COMMON,
        value: { kind: 'number', label: 'Starts at' },
        min: { kind: 'number', label: 'From' },
        max: { kind: 'number', label: 'To' },
        increment: { kind: 'number', label: 'Increment' },
    },
    body: null,
    defaults: defaultsOf([380, 70], (fresh) => ({ var: fresh('n'), value: 10, min: 0, max: 100, increment: 1, label: '$n$' })),
});

export const TextboxLang = registerElementLang({
    type: 'textbox',
    params: COMMON,
    body: null,
    defaults: defaultsOf([520, 70], (fresh) => ({ var: fresh('name'), value: '', label: 'Name' })),
});

export const ChoiceLang = registerElementLang({
    type: 'choice',
    params: {
        ...COMMON,
        options: { kind: 'text', label: 'Options' },
        multiple: { kind: 'yesno', label: 'Several at once', default: 'no' },
        source: { kind: 'file', label: 'Options from a file' },
        use: { kind: 'text', label: 'Use' },
        skip: { kind: 'text', label: 'Leave out' },
        original: { kind: 'file', label: 'Original file' },
    },
    body: null,
    files: (el) => (el.source ? [el.source] : []),
    links: (el) => (el.source ? [{ copy: el.source, original: el.original || '', kind: 'data', follow: true }] : []),
    defaults: defaultsOf([460, 70], (fresh) => ({ var: fresh('choice'), options: 'A, B, C', value: 'A', multiple: 'no', label: 'Choose' })),
});
