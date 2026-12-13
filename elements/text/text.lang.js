// ============================================================
// elements/text/text.lang.js — The text element in the language:
// Markdown and LaTeX written as its indented body. No state, no DOM.
//
//   .text x:100 y:100 width:600 height:150 fontSize:32
//   	Type **markdown** or math like $x^2$
// ============================================================

import { registerElementLang, BOX, BOX_STYLE, TEXT_STYLE, TEXT_MARKS, ALIGN } from '../../core/gl/elements.js';

export const TextLang = registerElementLang({
    type: 'text',
    params: { ...BOX, ...TEXT_STYLE, ...TEXT_MARKS, ...ALIGN, ...BOX_STYLE },
    body: 'content',
    texts: (el) => [el.content || ''],

    defaults: ({ scale, dark }) => ({
        x: 0, y: 0,
        width: Math.round(600 * scale),
        height: Math.round(150 * scale),
        content: 'Type **markdown** or math like $x^2 + y^2 = r^2$',
        fontSize: Math.round(32 * scale),
        fontFamily: 'sans-serif',
        fontColor: dark ? '#f8fafc' : '#0f172a',
        textAlign: 'center',
        verticalAlign: 'center',
        bg: 'transparent',
        borderCol: 'transparent',
        borderWidth: 0,
        borderStyle: 'solid',
    }),
});
