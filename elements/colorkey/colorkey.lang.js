// ============================================================
// elements/colorkey/colorkey.lang.js — A colour key (a colour per key,
// e.g. per option of a choice, as a variable) in the language: the keys
// as parameters or from a file, the colours as the indented body. No
// state, no DOM.
//
//   .colorkey x:100 y:100 width:320 height:200 var:colors keys:"Adam, SGD" legend:yes
//   	Adam: @primary
//   	SGD: #f59e0b
// ============================================================

import { registerElementLang, BOX, TEXT_STYLE } from '../../core/gl/elements.js';

export const ColorkeyLang = registerElementLang({
    type: 'colorkey',
    params: {
        ...BOX,
        var: { kind: 'text', label: 'Variable' },
        label: { kind: 'text', label: 'Label' },
        keys: { kind: 'text', label: 'Keys' },
        source: { kind: 'file', label: 'Keys from a file' },
        use: { kind: 'text', label: 'Use' },
        skip: { kind: 'text', label: 'Leave out' },
        original: { kind: 'file', label: 'Original file' },
        legend: { kind: 'yesno', label: 'Legend', default: 'yes' },
        clickable: { kind: 'yesno', label: 'Click to show or hide', default: 'yes' },
        only: { kind: 'text', label: 'Only (a formula)' },
        ...TEXT_STYLE,
    },
    body: 'entries',
    files: (el) => (el.source ? [el.source] : []),
    links: (el) => (el.source ? [{ copy: el.source, original: el.original || '', kind: 'data', follow: true }] : []),

    // the open slide's choice (its options as the keys) is added by colorkey.js
    defaults: ({ scale, dark }) => ({
        x: 0, y: 0, width: Math.round(320 * scale), height: Math.round(200 * scale),
        var: 'colors', keys: 'A, B, C',
        entries: '', legend: 'yes', clickable: 'yes', label: '',
        fontSize: Math.round(26 * scale), fontFamily: 'sans-serif', fontColor: dark ? '#f8fafc' : '#0f172a',
        bg: 'transparent', borderCol: 'transparent', borderWidth: 0, borderStyle: 'solid',
    }),
});
