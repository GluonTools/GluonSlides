// ============================================================
// core/connectors.js — Lines attached to shapes: a path element whose
// ends name an element and a side follows it when it moves or resizes.
//
//   .element.path id:30 from:12@right to:{Model}@left route:elbow end:arrow
//
// An end is `<id>@<side>` or `{<name>}@<side>` (a name when the target has
// a unique one: it reads better and survives copying); the side is top,
// right, bottom, left, center or auto (the side facing the other end).
// Routes: straight, curved (an S leaving each side square), elbow
// (horizontal / vertical segments). The points stay in the file too, so
// it draws as last laid out anywhere. Targets are looked for in the
// connector's own container (slide, group, master, macro), groups
// included; one that is gone leaves the line where it was.
// ============================================================

import { state } from './state.js';
import { connectorAnchor as anchor, connectorFacing as facingSide, connectorRoute as route } from './connectors.live.js';

export const SIDES = ['auto', 'top', 'right', 'bottom', 'left', 'center'];
export const ROUTES = ['straight', 'curved', 'elbow'];

/** "12@right" / "{Model}@left" / "12" -> { id | name, side } or null. */
export function parseEnd(spec) {
    if (spec === undefined || spec === null || spec === '') return null;
    const m = String(spec).trim().match(/^(?:\{([^}]+)\}|(\d+))(?:@([a-z]+))?$/);
    if (!m) return null;
    const side = SIDES.includes(m[3]) ? m[3] : 'auto';
    return m[1] !== undefined ? { name: m[1], side } : { id: Number(m[2]), side };
}

/** How to write an end attached to `target` among `elements`: by name if unique. */
export function formatEnd(target, side, elements) {
    let count = 0;
    if (target.name) forEachDeep(elements, el => { if (el.name === target.name) count += 1; });
    const ref = target.name && count === 1 && !/[{}@]/.test(target.name) ? `{${target.name}}` : String(target.id);
    return `${ref}@${SIDES.includes(side) ? side : 'auto'}`;
}

function forEachDeep(elements, fn) {
    (elements || []).forEach(el => {
        fn(el);
        if (Array.isArray(el.children)) forEachDeep(el.children, fn);
    });
}

/** The box of the element `end` names, in the coordinates of `elements` (groups' children transformed). */
export function findTarget(elements, end, self = null) {
    if (!end) return null;
    const walk = (list, ox, oy, sx, sy) => {
        for (const el of list || []) {
            if (el === self) continue;
            const hit = end.id !== undefined ? el.id === end.id : el.name === end.name;
            const box = { x: ox + el.x * sx, y: oy + el.y * sy, width: el.width * sx, height: el.height * sy, rotate: Number(el.rotate) || 0, el };
            if (hit) return box;
            if (Array.isArray(el.children) && el.type !== 'macro') {
                const gsx = el.width / (el.frameWidth || el.width || 1);
                const gsy = el.height / (el.frameHeight || el.height || 1);
                const found = walk(el.children, box.x, box.y, sx * gsx, sy * gsy);
                if (found) return found;
            }
        }
        return null;
    };
    return walk(elements, 0, 0, 1, 1);
}

// where a side is, the side facing a point, the route: shared with the export (core/connectors.live.js)
export { anchor, facingSide, route };

/** Whether a path element is attached at either end. */
export function isConnector(el) {
    return Boolean(el && el.type === 'path' && (parseEnd(el.from) || parseEnd(el.to)));
}

const MIN_BOX = 1;
const r2 = (v) => Math.round(v * 100) / 100;
const r4 = (v) => Math.round(v * 10000) / 10000;

/** Box + fractional points for absolute points (as path.js stores them). */
function storePoints(el, pts) {
    const xs = pts.map(p => p[0]);
    const ys = pts.map(p => p[1]);
    let x = Math.min(...xs);
    let y = Math.min(...ys);
    let w = Math.max(...xs) - x;
    let h = Math.max(...ys) - y;
    if (w < MIN_BOX) { x -= (MIN_BOX - w) / 2; w = MIN_BOX; }
    if (h < MIN_BOX) { y -= (MIN_BOX - h) / 2; h = MIN_BOX; }
    el.x = r2(x);
    el.y = r2(y);
    el.width = r2(w);
    el.height = r2(h);
    el.points = pts.map(([px, py]) => [r4((px - x) / w), r4((py - y) / h)]);
}

/** Recomputes one connector from its targets in `elements` (its container). Returns true if it changed. */
export function updateConnector(el, elements) {
    const fromEnd = parseEnd(el.from);
    const toEnd = parseEnd(el.to);
    if (!fromEnd && !toEnd) return false;
    const pts = (el.points || []).map(([fx, fy]) => [el.x + fx * el.width, el.y + fy * el.height]);
    const freeA = pts[0] || [el.x, el.y];
    const freeB = pts[pts.length - 1] || [el.x + el.width, el.y + el.height];
    const boxA = fromEnd && findTarget(elements, fromEnd, el);
    const boxB = toEnd && findTarget(elements, toEnd, el);
    if (!boxA && !boxB) return false;
    const centre = (b) => [b.x + b.width / 2, b.y + b.height / 2];
    const otherA = boxB ? centre(boxB) : freeB;
    const otherB = boxA ? centre(boxA) : freeA;
    const end = (box, spec, other, free) => {
        if (!box) return { point: free, normal: [0, 0] };
        const side = spec.side === 'auto' ? facingSide(box, other) : spec.side;
        return anchor(box, side);
    };
    const A = end(boxA, fromEnd, otherA, freeA);
    const B = end(boxB, toEnd, otherB, freeB);
    const { points, curve } = route(A.point, A.normal, B.point, B.normal, el.route || 'straight');
    const before = JSON.stringify([el.x, el.y, el.width, el.height, el.points, el.curve]);
    storePoints(el, points);
    if (curve === 'bezier') el.curve = 'bezier';
    else if (el.curve === 'bezier') delete el.curve;
    return before !== JSON.stringify([el.x, el.y, el.width, el.height, el.points, el.curve]);
}

/** All connectors of a container (and inside its groups, each in its own frame). */
export function updateConnectors(elements) {
    let changed = [];
    (elements || []).forEach(el => {
        if (isConnector(el) && updateConnector(el, elements)) changed.push(el);
        if (Array.isArray(el.children) && el.type === 'group') changed = changed.concat(updateConnectors(el.children));
    });
    return changed;
}

/** Every connector of the project (slides, masters, macro definitions). */
export function updateAllConnectors(p = state) {
    (p.slides || []).forEach(s => updateConnectors(s.elements));
    (p.masters || []).forEach(m => updateConnectors(m.elements));
    Object.values(p.macros || {}).forEach(m => updateConnectors(m.children));
}

/**
 * After pasting / duplicating `pasted` (elements whose ids were renumbered:
 * `idMap` old -> new): connectors among them attach to the pasted copies;
 * ends whose target wasn't pasted stay attached only if it is still in
 * `container` (pasted on the same slide), else they come loose.
 */
export function remapConnectors(pasted, idMap, container) {
    const pastedByName = new Map();
    forEachDeep(pasted, el => { if (el.name) pastedByName.set(el.name, el); });
    forEachDeep(pasted, el => {
        if (el.type !== 'path') return;
        for (const key of ['from', 'to']) {
            const end = parseEnd(el[key]);
            if (!end) continue;
            if (end.name !== undefined) {
                // the name is now on the copy too: point at the copy
                if (pastedByName.has(end.name)) el[key] = `${pastedByName.get(end.name).id}@${end.side}`;
                else if (!findTarget(container, end)) delete el[key];
            } else if (idMap.has(end.id)) el[key] = `${idMap.get(end.id)}@${end.side}`;
            else if (!findTarget(container, end)) delete el[key];
        }
    });
}

/**
 * For the exported HTML: a connector whose shapes follow the variables
 * (formulas) is redrawn there as they move (core/liveEngine.js
 * liveConnectors). Its ends as ids and sides, its route and its free ends
 * (absolute points); null when nothing it is attached to moves.
 */
export function connectorExportSpec(el, p = state) {
    if (!isConnector(el)) return null;
    let container = null;
    const lists = [...(p.slides || []).map(s => s.elements), ...(p.masters || []).map(m => m.elements)];
    for (const list of lists) if ((list || []).includes(el)) { container = list; break; }
    if (!container) return null;
    const moves = (t) => Boolean(t && t.el && t.el.formulas && Object.keys(t.el.formulas).length);
    const ends = {};
    let any = false;
    for (const key of ['from', 'to']) {
        const end = parseEnd(el[key]);
        const t = end && findTarget(container, end, el);
        // only top-level shapes (a group's children are in its frame)
        if (t && container.includes(t.el)) { ends[key] = { id: t.el.id, side: end.side }; any = any || moves(t); }
    }
    if (!any) return null;
    const pts = (el.points || []).map(([fx, fy]) => [el.x + fx * el.width, el.y + fy * el.height]);
    return { ...ends, route: el.route || 'straight', free: [pts[0], pts[pts.length - 1]] };
}
