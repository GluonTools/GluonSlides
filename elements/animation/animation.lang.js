// ============================================================
// elements/animation/animation.lang.js — An animation (variables moved
// over time) in the language: its timing as parameters, its tracks as
// the indented body. No state, no DOM (core/liveEngine.js plays it).
//
//   .animation x:100 y:900 width:420 height:110 duration:2 easing:inout repeat:once
//   	t: 0 -> 1
// ============================================================

import { registerElementLang, BOX } from '../../core/gl/elements.js';

export const AnimationLang = registerElementLang({
    type: 'animation',
    params: {
        ...BOX,
        duration: { kind: 'number', label: 'Duration (s)', min: 0 },
        easing: { kind: 'text', label: 'Easing', doc: 'linear, in, out, inout… (core/liveEngine.js EASINGS)', default: 'linear' },
        repeat: { kind: 'choice', label: 'Repeat', values: ['once', 'loop', 'bounce'], labels: ['once', 'loop', 'back and forth'], default: 'once' },
        afterwards: { kind: 'choice', label: 'Afterwards', values: ['keep', 'reset'], default: 'keep' },
    },
    body: 'tracks',

    // the open project's first variable is added by animation.js
    defaults: ({ scale }) => ({
        x: 0, y: 0, width: Math.round(420 * scale), height: Math.round(110 * scale),
        duration: 2, easing: 'inout', repeat: 'once', tracks: 'v: 0 -> 1',
        bg: 'transparent', borderCol: 'transparent', borderWidth: 0, borderStyle: 'solid',
    }),
});
