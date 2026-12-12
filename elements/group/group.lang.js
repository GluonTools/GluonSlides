// ============================================================
// elements/group/group.lang.js — The group element in the language: a
// box holding child elements in its own frameWidth x frameHeight space,
// written as its indented body. No state, no DOM.
//
//   .group id:10 x:200 y:100 width:800 height:400 frameWidth:400 frameHeight:200
//   	.shape id:12 x:0 y:120 width:400 height:80 ...
// ============================================================

import { registerElementLang, BOX, BOX_STYLE } from '../../core/gl/elements.js';
import { serializeGlElements, parseGlElements, indentGlBlock } from '../../core/gl/glformat.js';

export const GroupLang = registerElementLang({
    type: 'group',
    params: {
        ...BOX,
        frameWidth: { kind: 'number', label: 'Frame width', min: 0 },
        frameHeight: { kind: 'number', label: 'Frame height', min: 0 },
        ...BOX_STYLE,
    },
    body: 'children',
    serializeBody(el) {
        const lines = serializeGlElements(el.children || []);
        return lines.length ? indentGlBlock(lines) : null;
    },
    parseBody(text, el, { lineOffset = 0 } = {}) {
        el.children = parseGlElements(text, lineOffset);
    },

    defaults: () => ({
        x: 0, y: 0, width: 100, height: 100,
        frameWidth: 100, frameHeight: 100,
        bg: 'transparent',
        borderCol: 'transparent',
        borderWidth: 0,
        borderStyle: 'solid',
        children: [],
    }),
});
