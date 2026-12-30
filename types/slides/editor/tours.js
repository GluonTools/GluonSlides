// ============================================================
// types/slides/editor/tours.js — "Show me how" tours about slides (builds, masters, presenting)
// (ui/tours.js: the contract): its editor's `tours` part
// (editor/docEditor.js), offered first in a file of this type.
// ============================================================

import { keysFor, display } from '../../../core/shortcuts.js';

const key = (id) => (keysFor(id)[0] ? display(keysFor(id)[0]) : 'no shortcut');

export const tours = [
    {
        id: 'builds', title: 'Builds: showing things one click at a time', keywords: ['build', 'step', 'animation', 'appear', 'reveal', 'click', 'disappear', 'fragment'], needs: '*',
        steps: () => [
            { target: '.properties-sidebar [data-prop="step"]', around: '.prop-group', title: 'Appears at step', text: 'The click at which the selected object appears when presenting: 2 is the first click, 3 the second…' },
            { target: ['.properties-sidebar [data-prop="until"]', '.properties-sidebar [data-prop="step"]'], around: '.prop-group', title: 'Disappears after step', text: 'And when it goes away again: an object shown only at step 2, say.' },
            { target: ['#step-bar:not([hidden])', '#editor-toolbar'], title: 'Seeing a step', text: 'The step bar shows the slide at one step (← → with nothing selected), or several (Shift+click, Ctrl+← →): the other steps\' objects are faint and clicked through, and what you add appears at that step. All shows everything.' },
            { target: '.present-btn', title: 'Trying it', text: `▶ Present (${key('presentStart')}) and click through: Esc comes back.` },
        ],
    },
    {
        id: 'masters', title: 'Master slides and fields', keywords: ['master', 'footer', 'slide number', 'page number', 'header', 'background', 'field', 'logo', 'date'],
        steps: () => [
            { do: 'deselect', target: '.properties-sidebar [data-action="edit-master"]', title: 'The master slide', text: 'What every slide shows (a footer, a logo, the slide number) is on a master slide: with nothing selected, Master slide → ✎ Edit in the slide\'s panel.' },
            { do: 'menu:fields', target: '.toolbar-dropdown[data-category="fields"].open .toolbar-menu', title: 'Fields', text: 'Fields are commands replaced by their value: the slide number, the total, the title, the section, the date, a table of contents. Fields ▾ adds them where they usually go; typing \\ in a text lists them.' },
            { do: 'menu:close', target: '#slides-thumb-list', title: 'One master per kind of slide', text: 'A project can have several masters (a title slide, a section slide): each slide picks its own in its panel, or none.' },
        ],
    },
    {
        id: 'presenting', title: 'Presenting and the presenter view', keywords: ['present', 'presenter', 'notes', 'speaker', 'slideshow', 'fullscreen', 'timer', 'show'],
        steps: () => [
            { target: '.present-btn', title: '▶ Present', text: `Full screen from the slide shown (${key('presentHere')}) or from the start (${key('presentStart')}). → or Space next, ← back, Esc stops.` },
            { target: '[data-action="present-presenter"]', title: 'The presenter view', text: 'Your notes, the next slide and a timer on your screen, the slides on the projector.' },
            { do: 'deselect', target: '#slide-notes', title: 'Speaker notes', text: 'With nothing selected, the slide\'s panel has its notes: only you see them, in the presenter view.' },
        ],
    },
];
