// ============================================================
// elements/glue/glue.lang.js — Glue and flow containers (objects hanging
// from them, placed in order) in the language. No state, no DOM
// (core/gl/glue.js reads a layout's glue; core/layouts.js places the
// objects; docs/flow.md).
//
//   .column gap:24 padding:40          a container: as big as its content,
//   	.text                           its children nested under it
//   		# Results
//   	.row
//   		.figure filePath:a.png
//   		.figure filePath:b.png
//   .column id:20 name:body x:100 y:200 width:800 height:600 size:fixed   a fixed box
//
// A .glue line (older files) is read as a fixed box; written again as
// .column / .row / .grid … size:fixed. In the model, children keep on:
// (core/gl/glformat.js nests them when writing, flattens them when reading).
// ============================================================

import { registerElementLang, BOX, BOX_STYLE } from '../../core/gl/elements.js';
import { GLUE_DEFAULTS, containerDirective, ownSize, setOwnSize } from '../../core/gl/glue.js';
import { parseGlElements } from '../../core/gl/glformat.js';

const SIDES = ['start', 'center', 'end'];

export const GlueLang = registerElementLang({
    type: 'glue',
    params: {
        ...BOX,
        size: { kind: 'choice', label: 'Size', values: ['content', 'fixed'], labels: ['Its content', 'Fixed'], default: 'fixed' },
        dir: { kind: 'choice', label: 'Direction', values: ['down', 'right'], default: GLUE_DEFAULTS.dir },
        align: { kind: 'choice', label: 'Align across', values: SIDES, default: GLUE_DEFAULTS.align },
        pack: { kind: 'choice', label: 'Along it', values: [...SIDES, 'spread'], default: GLUE_DEFAULTS.pack },
        gap: { kind: 'number', label: 'Gap', min: 0, default: GLUE_DEFAULTS.gap },
        padding: { kind: 'text', label: 'Padding', doc: 'pixels, or "top right bottom left"' },
        cols: { kind: 'number', label: 'Columns', min: 1, doc: 'a grid: its columns (default: the square root of the number of objects, or what its rows leave)' },
        rows: { kind: 'number', label: 'Rows', min: 1, doc: 'a grid: its rows (default: what its columns leave)' },
        minHeight: { kind: 'number', label: 'Min height', min: 0, doc: 'a container: at least this tall (as drawn), taller when its content needs it' },
        widths: { kind: 'text', label: 'Column widths', doc: 'a grid: its columns\' shares, comma separated (60,40: 60% and 40%); drag the handles between them' },
        share: { kind: 'number', label: 'Share', min: 0, doc: 'a container in a row: its part of the row (shares of 60 and 40: 60% and 40%)' },
        fit: { kind: 'choice', label: "Objects' size", values: ['fill', 'none'], labels: ['Constrained to the glue', 'Their own'], default: GLUE_DEFAULTS.fit },
        wrap: { kind: 'yesno', label: 'Wrap', default: GLUE_DEFAULTS.wrap },
        accepts: { kind: 'text', label: 'Takes first', doc: 'text, media, input, any, or element types' },
        ...BOX_STYLE,
        radius: { kind: 'number', label: 'Corner radius', min: 0 },
        narrow: { kind: 'choice', label: 'On a phone', values: ['column', 'row'], labels: ['A column', 'As it is'], default: 'column', doc: 'a page on a phone (core/reflow.js): its objects one under the other, or the glue as it is, scaled down' },
    },
    body: null,

    // .column / .row / .grid: the direction and wrapping are the directive's
    directive: (el) => containerDirective(el),
    omit: (el) => {
        const out = new Set(['wrap']);
        if (el.wrap !== 'yes' || el.dir === 'right') out.add('dir');
        if (el.size === 'content') {
            // as big as its content: its size is worked out (one given in the file: kept)
            out.add('size').add('fit');
            ['width', 'height'].forEach(k => { if (!ownSize(el, k)) out.add(k); });
        }
        return out;
    },
    // its children (nested): read here, flattened into the slide by the reader (core/gl/glformat.js)
    parseBody(text, el, { lineOffset = 0 } = {}) {
        if (String(text).trim()) el._children = parseGlElements(text, lineOffset);
    },

    // made a container in the panel: it keeps the width it has (its height follows its content)
    propChanged(el, prop) {
        if (prop === 'size' && el.size === 'content') setOwnSize(el, 'width');
    },

    defaults: ({ scale }) => ({ x: 0, y: 0, width: Math.round(800 * scale), height: Math.round(600 * scale), dir: 'down', size: 'fixed' }),
});
