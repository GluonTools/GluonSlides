// ============================================================
// elements/slider/slider.lang.js — A slider that sets a variable, in the
// language. No state, no DOM.
//
//   .slider id:41 x:100 y:850 width:600 height:80 var:mu min:-3 max:3 increment:0.1 value:0 label:"$\mu$"
//
// `value` is where it starts (saved); moving it changes the value shown,
// not the file.
// ============================================================

import { registerElementLang, BOX, BOX_STYLE, TEXT_STYLE } from '../../core/gl/elements.js';

export const SliderLang = registerElementLang({
    type: 'slider',
    params: {
        ...BOX,
        var: { kind: 'text', label: 'Variable' },
        min: { kind: 'number', label: 'From' },
        max: { kind: 'number', label: 'To' },
        increment: { kind: 'number', label: 'Increment' }, // step: is the click it appears at (old files: the increment, core/gl/glformat.js)
        value: { kind: 'number', label: 'Starts at' },
        label: { kind: 'text', label: 'Label' },
        format: { kind: 'text', label: 'Format' },
        showValue: { kind: 'yesno', label: 'Show the value' },
        accent: { kind: 'color', label: 'Colour', allowNone: false },
        ...TEXT_STYLE,
        ...BOX_STYLE,
    },
    body: null,

    defaults({ scale, dark, usedVars }) {
        // a new variable name: mu, sigma, a, b… not set by another slider
        const used = usedVars(e => e.type === 'slider');
        const name = ['mu', 'sigma', 'a', 'b', 'c', 'k', 'n', 't'].find(n => !used.has(n)) || `v${used.size + 1}`;
        return {
            x: 0, y: 0,
            width: Math.round(600 * scale),
            height: Math.round(70 * scale),
            var: name, min: name === 'sigma' ? 0.2 : -3, max: 3, increment: 0.1, value: name === 'sigma' ? 1 : 0,
            label: ['mu', 'sigma'].includes(name) ? `$\\${name}$` : `$${name}$`,
            fontSize: Math.round(30 * scale),
            fontFamily: 'sans-serif',
            fontColor: dark ? '#f8fafc' : '#0f172a',
            bg: 'transparent',
            borderCol: 'transparent',
            borderWidth: 0,
            borderStyle: 'solid',
        };
    },
});
