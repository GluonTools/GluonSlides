// ============================================================
// elements/button/button.lang.js — The button in the language: what
// `.button` holds. No state, no DOM.
//
//   .button id:8 x:100 y:600 width:420 height:110 link:method.gl
//   	Read the method
//
// Its body is its label (Markdown and math, as a text's); `shape` is
// rounded (the default), pill, rect or ellipse. What a click does is its
// `link:` (any object's: another file, a place, an address); a button
// is the element for actions, so setting a variable or running something
// will be added here too.
// ============================================================

import { registerElementLang, BOX, BOX_STYLE, TEXT_STYLE } from '../../core/gl/elements.js';

export const ButtonLang = registerElementLang({
    type: 'button',
    params: {
        ...BOX,
        shape: { kind: 'choice', label: 'Shape', values: ['rounded', 'pill', 'rect', 'ellipse'], labels: ['Rounded', 'Pill', 'Rectangle', 'Ellipse'], default: 'rounded' },
        ...TEXT_STYLE,
        ...BOX_STYLE,
    },
    body: 'content',
    texts: (el) => [el.content || ''],

    defaults: ({ scale }) => ({
        x: 0, y: 0,
        width: Math.round(420 * scale),
        height: Math.round(110 * scale),
        content: 'Button',
        fontSize: Math.round(36 * scale),
        fontFamily: 'sans-serif',
        fontColor: '#ffffff',
        bg: '@primary',
        borderCol: 'transparent',
        borderWidth: 0,
        borderStyle: 'solid',
    }),
});
