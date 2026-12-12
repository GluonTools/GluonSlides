// ============================================================
// elements/shape/shape.lang.js — The shape element in the language:
// what `.shape` holds and the rules of its model. No state, no
// DOM: the format (core/gl/) reads and writes it anywhere, in Node too.
//
// One type for rectangles, rounded rectangles, ellipses and circles:
//   kind        rect (default) | ellipse | circle
//   radius      corner radius (rect only; 0 / absent: sharp)
//   lockAspect  yes | no (default): keep proportions when resizing
//   cx, cy, r   a circle's centre and radius: written instead of its box
// Default values are not written, so a plain rectangle stays short.
// ============================================================

import { registerElementLang, BOX, BOX_STYLE } from '../../core/gl/elements.js';

// ---------- circles: centre and radius ----------

const CIRCLE_BOX = new Set(['x', 'y', 'width', 'height', 'lockAspect', 'radius']);
const NOT_CIRCLE = new Set(['cx', 'cy', 'r']);
const r2 = (v) => Math.round(v * 100) / 100;

/** The box from the centre and radius. */
function deriveBox(el) {
    const r = Math.max(0, Number(el.r) || 0);
    el.x = r2(Number(el.cx) - r);
    el.y = r2(Number(el.cy) - r);
    el.width = el.height = r2(2 * r);
    el._derived = { x: el.x, y: el.y, width: el.width, height: el.height };
}

/** The centre and radius from the box (moved or resized), then the box squared. */
function fromBox(el) {
    const w = Number(el.width) || 0;
    const h = Number(el.height) || 0;
    el.cx = r2(Number(el.x) + w / 2);
    el.cy = r2(Number(el.y) + h / 2);
    el.r = r2(Math.min(w, h) / 2);
    deriveBox(el);
}

/**
 * A circle's two descriptions in step: a box moved or resized since it was
 * last set moves the centre and radius; otherwise (the radius or the
 * centre typed, or given by a formula) the box follows them.
 */
function syncCircle(el) {
    if (el.kind !== 'circle') return;
    const known = [el.cx, el.cy, el.r].every(v => v !== undefined && v !== '' && Number.isFinite(Number(v)));
    const d = el._derived;
    const boxMoved = d && (Math.abs(el.x - d.x) > 0.005 || Math.abs(el.y - d.y) > 0.005 || Math.abs(el.width - d.width) > 0.005 || Math.abs(el.height - d.height) > 0.005);
    if (!known || boxMoved) fromBox(el);
    else deriveBox(el);
}

export const ShapeLang = registerElementLang({
    type: 'shape',
    // In the order they are written.
    params: {
        ...BOX,
        kind: { kind: 'choice', label: 'Shape', values: ['rect', 'ellipse', 'circle'], labels: ['Rectangle', 'Ellipse', 'Circle'], default: 'rect' },
        cx: { kind: 'number', label: 'Centre x' },
        cy: { kind: 'number', label: 'Centre y' },
        r: { kind: 'number', label: 'Radius', min: 0 },
        radius: { kind: 'number', label: 'Corner Radius', min: 0, default: 0 },
        lockAspect: { kind: 'yesno', label: 'Keep proportions when resizing', default: 'no' },
        ...BOX_STYLE,
    },
    body: null,

    // A circle is written by its centre and radius; its box comes from them.
    omit: (el) => (el.kind === 'circle' ? CIRCLE_BOX : NOT_CIRCLE),
    afterParse(el) {
        if (el.kind !== 'circle') return;
        el.lockAspect = 'yes';
        if ([el.cx, el.cy, el.r].every(v => Number.isFinite(Number(v)))) deriveBox(el);
    },

    defaults: ({ scale, dark }) => ({
        x: 0, y: 0,
        width: Math.round(400 * scale),
        height: Math.round(300 * scale),
        bg: dark ? '#334155' : '#cbd5e1',
        borderCol: dark ? '#64748b' : '#475569',
        borderWidth: 2,
        borderStyle: 'solid',
    }),

    /** Keeps a circle's centre and radius and its box in step (core/bindings.js). */
    syncGeometry: syncCircle,

    /** Switching to or from a circle. */
    propChanged(el, prop, before) {
        if (prop !== 'kind' || el.kind === before) return;
        if (el.kind === 'circle') {
            const d = Math.min(Number(el.width) || 0, Number(el.height) || 0);
            el.x += (el.width - d) / 2;
            el.y += (el.height - d) / 2;
            el.width = el.height = d;
            el.lockAspect = 'yes';
            delete el.cx; delete el.cy; delete el.r; delete el._derived;
            syncCircle(el);
        } else if (before === 'circle') {
            delete el.cx; delete el.cy; delete el.r; delete el._derived;
            if (el.formulas) ['cx', 'cy', 'r'].forEach(k => delete el.formulas[k]);
        }
    },
});
