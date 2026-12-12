// ============================================================
// elements/stepper/stepper.lang.js — A scroll stepper (pages only) in
// the language: its stretch of the page (the box), how many steps, pin;
// what moves as the reader scrolls through it as the indented body (as
// an animation's lines). No state, no DOM (core/stepper.js).
//
//   .stepper id:30 x:60 y:1200 width:1080 height:1800 steps:3 pin:yes
//   	k: 0.5 -> 4
//   	n = step
// ============================================================

import { registerElementLang, BOX } from '../../core/gl/elements.js';

export const StepperLang = registerElementLang({
    type: 'stepper',
    params: {
        ...BOX,
        steps: { kind: 'number', label: 'Steps', min: 1, default: 3 },
        pin: { kind: 'yesno', label: 'What it holds stays on screen', default: 'no' },
    },
    body: 'tracks',

    defaults: ({ scale }) => ({
        x: 0, y: 0, width: Math.round(1080 * scale), height: Math.round(1500 * scale),
        steps: 3, tracks: '',
        bg: 'transparent', borderCol: 'transparent', borderWidth: 0, borderStyle: 'solid',
    }),
});
