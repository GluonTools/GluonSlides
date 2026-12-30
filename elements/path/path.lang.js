// ============================================================
// elements/path/path.lang.js — Lines, arrows, curves, polygons and
// freehand strokes in the language. No state, no DOM.
//
//   .path id:9 x:200 y:200 width:500 height:300 curve:smooth end:arrow stroke:#0f172a strokeWidth:4
//   	0 0.8
//   	0.3 0.1
//   	1 0.2
//
// Body lines are the points, as fractions (0..1) of the element box.
// from / to attach the ends to other elements (core/connectors.js); data
// takes the points from a CSV file's columns instead.
// ============================================================

import { registerElementLang, BOX } from '../../core/gl/elements.js';

const MIN_BOX = 1; // a horizontal line still gets a 1px-tall box
const round = (v, d = 4) => Math.round(v * 10 ** d) / 10 ** d;
const MARKERS = { kind: 'choice', values: ['none', 'arrow', 'dot'], labels: ['None', 'Arrow', 'Dot'], default: 'none' };

export const PathLang = registerElementLang({
    type: 'path',
    params: {
        ...BOX,
        curve: { kind: 'choice', label: 'Curve', values: ['straight', 'smooth', 'bezier'], default: 'straight' },
        closed: { kind: 'yesno', label: 'Closed', default: 'no' },
        fill: { kind: 'color', label: 'Fill' },
        stroke: { kind: 'color', label: 'Colour' },
        strokeWidth: { kind: 'number', label: 'Thickness', min: 0 },
        dash: { kind: 'choice', label: 'Dash', values: ['solid', 'dashed', 'dotted'], default: 'solid' },
        start: { ...MARKERS, label: 'Start' },
        end: { ...MARKERS, label: 'End' },
        // attached ends (core/connectors.js): <id>@<side> or {<name>}@<side>
        from: { kind: 'text', label: 'From' },
        to: { kind: 'text', label: 'To' },
        route: { kind: 'choice', label: 'Route', values: ['straight', 'curved', 'elbow'], labels: ['Straight', 'Curved', 'Elbow'], default: 'straight' },
        // points from a CSV file
        data: { kind: 'file', label: 'Data file' },
        xcol: { kind: 'text', label: 'x column' },
        ycol: { kind: 'text', label: 'y column' },
        yup: { kind: 'yesno', label: 'y upwards' },
        original: { kind: 'file', label: 'Original file' },
    },
    body: 'points',
    serializeBody(el) {
        if (el.data) return null; // its points are its file's
        const pts = el.points || [];
        return pts.length ? pts.map(([x, y]) => `\t${round(x)} ${round(y)}`).join('\n') : null;
    },
    parseBody(text, el) {
        el.points = text.split('\n')
            .map(l => l.trim().split(/[\s,]+/).map(Number))
            .filter(p => p.length >= 2 && p.every(Number.isFinite))
            .map(([x, y]) => [x, y]);
    },
    files: (el) => (el.data ? [el.data] : []),
    links: (el) => (el.data ? [{ copy: el.data, original: el.original || '', kind: 'data', follow: true }] : []),

    defaults: ({ scale, dark }) => ({
        x: 0, y: 0, width: Math.round(300 * scale), height: MIN_BOX,
        stroke: dark ? '#f8fafc' : '#0f172a',
        strokeWidth: Math.max(1, Math.round(4 * scale)),
        points: [[0, 0.5], [1, 0.5]],
    }),
});
