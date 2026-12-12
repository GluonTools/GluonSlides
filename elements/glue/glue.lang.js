// ============================================================
// elements/glue/glue.lang.js — Glue (objects hanging from it, placed
// in order) in the language. No state, no DOM (core/gl/glue.js reads a
// layout's glue; core/layouts.js places the objects).
//
//   .glue name:body x:100 y:200 width:800 height:600 dir:down pack:start gap:24
// ============================================================

import { registerElementLang, BOX } from '../../core/gl/elements.js';
import { GLUE_DEFAULTS } from '../../core/gl/glue.js';

const SIDES = ['start', 'center', 'end'];

export const GlueLang = registerElementLang({
    type: 'glue',
    params: {
        ...BOX,
        dir: { kind: 'choice', label: 'Direction', values: ['down', 'right'], default: GLUE_DEFAULTS.dir },
        align: { kind: 'choice', label: 'Align across', values: SIDES, default: GLUE_DEFAULTS.align },
        pack: { kind: 'choice', label: 'Along it', values: [...SIDES, 'spread'], default: GLUE_DEFAULTS.pack },
        gap: { kind: 'number', label: 'Gap', min: 0, default: GLUE_DEFAULTS.gap },
        fit: { kind: 'choice', label: "Objects' size", values: ['fill', 'none'], labels: ['Constrained to the glue', 'Their own'], default: GLUE_DEFAULTS.fit },
        wrap: { kind: 'yesno', label: 'Wrap', default: GLUE_DEFAULTS.wrap },
        accepts: { kind: 'text', label: 'Takes first', doc: 'text, media, input, any, or element types' },
        narrow: { kind: 'choice', label: 'On a phone', values: ['column', 'row'], labels: ['A column', 'As it is'], default: 'column', doc: 'a page on a phone (core/reflow.js): its objects one under the other, or the glue as it is, scaled down' },
    },
    body: null,

    defaults: ({ scale }) => ({ x: 0, y: 0, width: Math.round(800 * scale), height: Math.round(600 * scale), dir: 'down' }),
});
