// ============================================================
// elements/path/path.js — Lines, arrows, curves, polygons and
// freehand strokes: one element type drawn as SVG.
//
//   .element.path id:9 x:200 y:200 width:500 height:300 curve:smooth end:arrow stroke:#0f172a strokeWidth:4
//   	0 0.8
//   	0.3 0.1
//   	1 0.2
//
// Body lines are the points, as fractions (0..1) of the element box,
// so resizing the box reshapes the path. Parameters:
//   curve     straight (polyline, default) | smooth (Catmull-Rom spline
//             through every point)
//   closed    yes | no (default)
//   fill      none (default) | color — for closed paths
//   stroke, strokeWidth, dash (solid | dashed | dotted)
//   start, end   none (default) | arrow | dot — markers on open paths
//   from, to  attached ends: <id>@<side> or {<name>}@<side>, with
//             route straight | curved | elbow (core/connectors.js); the
//             points then follow the shapes (curve:bezier for curved)
//
// Editing: drag point handles; drag corner handles to scale (Shift
// keeps proportions); double-click the stroke to add a point and a
// point handle to remove it. Toolbar variants are drawn with
// editor/tools.js (create: 'drag' | 'points' | 'freehand').
// ============================================================

import { state, pyApi } from '../../core/state.js';
import { dataTable, linkDataFile } from '../../core/plotData.js';
import { ElementRegistry } from '../../core/registry.js';
import { PathLang } from './path.lang.js';
import { PathRender, pathData, filePoints as filePointsIn, pointsOf as pointsOfIn } from './path.render.js';

import { escapeHtml } from '../../core/render.js';
import { colorField } from '../host.js';
import { parseEnd } from '../../core/connectors.js';
import { flashSaveIndicator } from '../../editor-core/saving.js';
import { commit } from '../../editor-core/edits.js';
import { session } from '../../editor-core/session.js';
import { EVENT, emit, on } from '../../core/events.js';

export { pathData };
/** The numbers of a path's data file as points (path.render.js), from the project's files. */
export const filePoints = (el) => filePointsIn(el, dataTable);
/** A path's points as fractions of its box (path.render.js), from the project's files. */
export const pointsOf = (el) => pointsOfIn(el, dataTable);

const MIN_BOX = 1;              // a horizontal line still gets a 1px-tall box
const round = (v, d = 4) => Math.round(v * 10 ** d) / 10 ** d;


// ---------- Geometry helpers (exported for the drawing tools) ----------

/**
 * Box + fractional points from absolute points (parent coordinates).
 * Degenerate dimensions are padded to MIN_BOX around the points.
 */
export function normalizePoints(absPoints) {
    const xs = absPoints.map(p => p[0]);
    const ys = absPoints.map(p => p[1]);
    let x = Math.min(...xs);
    let y = Math.min(...ys);
    let width = Math.max(...xs) - x;
    let height = Math.max(...ys) - y;
    if (width < MIN_BOX) { x -= (MIN_BOX - width) / 2; width = MIN_BOX; }
    if (height < MIN_BOX) { y -= (MIN_BOX - height) / 2; height = MIN_BOX; }
    return {
        x: round(x, 2), y: round(y, 2), width: round(width, 2), height: round(height, 2),
        points: absPoints.map(([px, py]) => [round((px - x) / width), round((py - y) / height)]),
    };
}

/** Absolute points (parent coordinates) of a path element. */
function absolutePoints(el) {
    return pointsOf(el).map(([fx, fy]) => [el.x + fx * el.width, el.y + fy * el.height]);
}

/** Ramer–Douglas–Peucker simplification (for freehand strokes). */
export function simplifyPoints(pts, epsilon) {
    if (pts.length < 3) return pts.slice();
    const [ax, ay] = pts[0];
    const [bx, by] = pts[pts.length - 1];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    let maxDist = -1;
    let index = 0;
    for (let i = 1; i < pts.length - 1; i++) {
        const [px, py] = pts[i];
        const dist = Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / len;
        if (dist > maxDist) { maxDist = dist; index = i; }
    }
    if (maxDist <= epsilon) return [pts[0], pts[pts.length - 1]];
    const left = simplifyPoints(pts.slice(0, index + 1), epsilon);
    const right = simplifyPoints(pts.slice(index), epsilon);
    return left.slice(0, -1).concat(right);
}

function distanceToSegment([px, py], [ax, ay], [bx, by]) {
    const dx = bx - ax;
    const dy = by - ay;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function applyNormalized(el, absPoints) {
    Object.assign(el, normalizePoints(absPoints));
}

// ---------- Element ----------

const solid = () => (state.isDarkMode ? '#f8fafc' : '#0f172a');

const PathElement = {
    lang: PathLang, // what it is in a .gl file: path.lang.js
    label: 'Add Line',
    icon: '╱',
    className: PathRender.className,
    category: 'lines',
    boxResize: false,   // resized with corner handles instead of box edges
    boxStyle: false,    // no background/border section in the properties panel

    // `create` tells editor/tools.js how the variant is drawn. Closed
    // variants are listed under Shapes (variant-level `category`); they
    // differ from the open ones only by their closed/fill defaults.
    variants: [
        { id: 'line', label: 'Line', icon: '╱', create: 'drag', preset: () => ({}) },
        { id: 'arrow', label: 'Arrow', icon: '→', create: 'drag', preset: () => ({ end: 'arrow' }) },
        { id: 'double-arrow', label: 'Double arrow', icon: '↔', create: 'drag', preset: () => ({ start: 'arrow', end: 'arrow' }) },
        { id: 'curve', label: 'Curve', icon: '∿', create: 'points', preset: () => ({ curve: 'smooth' }) },
        { id: 'curved-arrow', label: 'Curved arrow', icon: '⤳', create: 'points', preset: () => ({ curve: 'smooth', end: 'arrow' }) },
        { id: 'freehand', label: 'Freehand', icon: '✎', create: 'freehand', preset: () => ({ curve: 'smooth' }) },
        { id: 'polygon', label: 'Polygon', icon: '⬠', category: 'shapes', create: 'points', preset: () => ({ closed: 'yes', fill: '#93c5fd' }) },
        { id: 'blob', label: 'Closed curve', icon: '⬯', category: 'shapes', create: 'points', preset: () => ({ curve: 'smooth', closed: 'yes', fill: '#f9a8d4' }) },
        { id: 'freehand-shape', label: 'Freehand shape', icon: '✍', category: 'shapes', create: 'freehand', preset: () => ({ curve: 'smooth', closed: 'yes', fill: '#bbf7d0' }) },
    ],

    /** Name shown as "Object Type" in the properties panel. */
    typeLabel(el) {
        const smooth = el.curve === 'smooth';
        if (el.closed === 'yes') return smooth ? 'Closed curve' : 'Polygon';
        if (smooth) return el.end === 'arrow' || el.start === 'arrow' ? 'Curved arrow' : 'Curve';
        if ((el.points || []).length > 2) return 'Polyline';
        return el.end === 'arrow' || el.start === 'arrow' ? 'Arrow' : 'Line';
    },

    /** Builds the element from points drawn by a tool (parent coordinates). */
    fromPoints(absPoints) {
        return normalizePoints(absPoints);
    },

    // Drawing: path.render.js; on the canvas, double-click the stroke to add a point.
    renderDom(domEl, el, ctx) {
        PathRender.renderDom(domEl, el, ctx);
        if (ctx.context !== 'canvas') return;
        domEl.ondblclick = (e) => {
            if (e.target.closest('.el-handle')) return;
            e.stopPropagation();
            const r = domEl.getBoundingClientRect();
            const px = el.x + (e.clientX - r.left) / (r.width / (el.width || 1));
            const py = el.y + (e.clientY - r.top) / (r.height / (el.height || 1));
            PathElement.insertPoint(el, px, py);
            commit({ redraw: 'panel' });
        };
    },

    exportStyle: PathRender.exportStyle,
    exportInner: PathRender.exportInner,

    exportAttrs: PathRender.exportAttrs,

    // ---------- Handles (drawn by the editor when selected) ----------

    /** Handle positions in box-local units. */
    handles(el) {
        const corners0 = [['nw', 0, 0], ['ne', 1, 0], ['sw', 0, 1], ['se', 1, 1]]
            .map(([id, fx, fy]) => ({ id, kind: 'corner', x: fx * el.width, y: fy * el.height }));
        if (el.data) return corners0; // points from a file: the box only
        const pts = (el.points || []).map(([fx, fy], i) => ({ id: `p${i}`, kind: 'point', x: fx * el.width, y: fy * el.height }));
        if (pts.length <= 2 && el.closed !== 'yes') return pts; // a line: just its ends
        const corners = [['nw', 0, 0], ['ne', 1, 0], ['sw', 0, 1], ['se', 1, 1]]
            .map(([id, fx, fy]) => ({ id, kind: 'corner', x: fx * el.width, y: fy * el.height }));
        return [...corners, ...pts];
    },

    /** Moves handle `id` to (px, py) in parent coordinates. */
    dragHandle(el, id, px, py, { shiftKey = false, start = null } = {}) {
        if (id.startsWith('p')) {
            const abs = absolutePoints(el);
            const i = Number(id.slice(1));
            let [nx, ny] = [px, py];
            // Shift on a line end: snap the angle to 45° steps.
            if (shiftKey && abs.length === 2) {
                const [ox, oy] = abs[1 - i];
                const angle = Math.round(Math.atan2(py - oy, px - ox) / (Math.PI / 4)) * (Math.PI / 4);
                const len = Math.hypot(px - ox, py - oy);
                [nx, ny] = [ox + Math.cos(angle) * len, oy + Math.sin(angle) * len];
            }
            abs[i] = [nx, ny];
            applyNormalized(el, abs);
            return;
        }
        // Corner: scale the box; fractional points follow. `start` is the
        // box when the drag began, so the opposite corner stays put.
        const b = start || { x: el.x, y: el.y, width: el.width, height: el.height };
        const fixedX = id.includes('w') ? b.x + b.width : b.x;
        const fixedY = id.includes('n') ? b.y + b.height : b.y;
        let w = Math.max(MIN_BOX, Math.abs(px - fixedX));
        let h = Math.max(MIN_BOX, Math.abs(py - fixedY));
        if (shiftKey && b.width > 0 && b.height > 0) {
            const k = Math.max(w / b.width, h / b.height);
            w = b.width * k;
            h = b.height * k;
        }
        el.width = round(w, 2);
        el.height = round(h, 2);
        el.x = round(id.includes('w') ? fixedX - w : fixedX, 2);
        el.y = round(id.includes('n') ? fixedY - h : fixedY, 2);
    },

    /** Adds a point on the segment nearest to (px, py). */
    insertPoint(el, px, py) {
        if (el.data) return; // its points are its file's
        const abs = absolutePoints(el);
        const closed = el.closed === 'yes';
        const segments = closed ? abs.length : abs.length - 1;
        let best = 0;
        let bestDist = Infinity;
        for (let i = 0; i < segments; i++) {
            const dist = distanceToSegment([px, py], abs[i], abs[(i + 1) % abs.length]);
            if (dist < bestDist) { bestDist = dist; best = i; }
        }
        abs.splice(best + 1, 0, [px, py]);
        applyNormalized(el, abs);
    },

    /** Removes point `index` (paths keep at least two points). */
    removePoint(el, index) {
        const abs = absolutePoints(el);
        if (abs.length <= 2) return false;
        abs.splice(index, 1);
        applyNormalized(el, abs);
        return true;
    },

    properties(el) {
        const closed = el.closed === 'yes';
        const opt = (value, current, label) => `<option value="${value}" ${current === value ? 'selected' : ''}>${label}</option>`;
        const markerSelect = (prop) => `
            <select class="prop-control" data-prop="${prop}">
                ${opt('none', el[prop] || 'none', 'None')}${opt('arrow', el[prop], 'Arrow')}${opt('dot', el[prop], 'Dot')}
            </select>`;
        return `
            <div class="prop-divider"></div>
            <div class="prop-row">
                <div class="prop-group">
                    <label>Stroke</label>
                    ${colorField({ 'data-prop': 'stroke' }, el.stroke, { allowNone: false })}
                </div>
                <div class="prop-group">
                    <label>Width (px)</label>
                    <input type="number" class="prop-control" min="0.5" step="0.5" value="${Number(el.strokeWidth) || 1}" data-prop="strokeWidth">
                </div>
            </div>
            <div class="prop-row">
                <div class="prop-group">
                    <label>Line Style</label>
                    <select class="prop-control" data-prop="dash">
                        ${opt('solid', el.dash || 'solid', 'Solid')}${opt('dashed', el.dash, 'Dashed')}${opt('dotted', el.dash, 'Dotted')}
                    </select>
                </div>
                <div class="prop-group">
                    <label>Curve</label>
                    <select class="prop-control" data-prop="curve">
                        ${opt('straight', el.curve || 'straight', 'Straight')}${opt('smooth', el.curve, 'Smooth')}
                    </select>
                </div>
            </div>
            ${closed ? `
            <div class="prop-group">
                <label>Fill</label>
                ${colorField({ 'data-prop': 'fill' }, el.fill || 'none')}
            </div>` : `
            <div class="prop-row">
                <div class="prop-group"><label>Start</label>${markerSelect('start')}</div>
                <div class="prop-group"><label>End</label>${markerSelect('end')}</div>
            </div>`}
            <label class="prop-check">
                <input type="checkbox" data-prop="closed" ${closed ? 'checked' : ''}>
                Closed shape
            </label>
            ${closed ? '' : connectorSection(el)}
            ${fileSection(el)}
            <p class="prop-hint">${el.data ? 'Its points come from the file: drag the corners to resize.' : 'Drag the points to reshape. Double-click the line to add a point, double-click a point to remove it. Shift: 45° angles / keep proportions.'}</p>
        `;
    },

    actions: {
        detach(elIndex, which, el) {
            if (which === 'from' || which === 'both') delete el.from;
            if (which === 'to' || which === 'both') delete el.to;
            if (!el.from && !el.to) delete el.route;
        },
    },
};

/** Panel: what the line's ends are attached to, the route, and detaching. */
/** "Points from a file": a CSV's two columns drawn, followed when the file changes. */
function fileSection(el) {
    initPathPanel();
    if (!el.data) {
        return `<div class="prop-group"><button type="button" class="btn btn-secondary" data-path-op="link" title="Its points from two columns of a CSV (an outline, a trajectory your script writes), followed when the file changes">📄 Points from a CSV file…</button></div>`;
    }
    const t = dataTable(el.data);
    const pts = filePoints(el);
    const cols = t && t.header ? t.header : (t && t.rows && t.rows[0] ? t.rows[0].map((_, k) => String(k + 1)) : []);
    const sel = (prop, label) => `<div class="prop-group"><label>${label}</label><select class="prop-control" data-prop="${prop}"><option value="">${prop === 'xcol' ? 'first' : 'second'} numeric</option>${cols.map(c => `<option value="${escapeHtml(c)}" ${String(el[prop] ?? '') === String(c) ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}</select></div>`;
    const info = !t ? 'reading…' : t.error ? escapeHtml(t.error) : `${pts ? pts.length : 0} points`;
    return `
        <div class="prop-divider"></div>
        <div class="prop-group"><label>Points from</label><div class="layer-file"><code>${escapeHtml(el.data)}</code><span class="prop-hint">${info}</span>
            <button type="button" class="btn btn-secondary" data-path-op="link">Choose…</button>
            <button type="button" class="prop-reset" data-path-op="unlink" title="Keep its points as they are now, without the file">✕</button></div></div>
        <div class="prop-row">${sel('xcol', 'x column')}${sel('ycol', 'y column')}</div>
        <label class="prop-check"><input type="checkbox" data-prop="yup" ${el.yup === 'no' ? '' : 'checked'}> y up (as in a plot)</label>`;
}

let pathPanel = false;
function initPathPanel() {
    const panel = document.getElementById('properties-body');
    if (!panel || pathPanel) return;
    pathPanel = true;
    panel.addEventListener('click', async (e) => {
        const op = e.target.closest('[data-path-op]');
        if (!op) return;
        const { activeElements } = await import('../../editor-core/session.js');
        const el = activeElements()[session.selectedElementIndex];
        if (!el || el.type !== 'path') return;
        if (op.dataset.pathOp === 'unlink') {
            el.points = pointsOf(el);
            delete el.data; delete el.xcol; delete el.ycol; delete el.yup; delete el.original;
        } else {
            const api = pyApi();
            if (!api || typeof api.select_table_file !== 'function') { flashSaveIndicator('Files need the app'); return; }
            const picked = await api.select_table_file();
            if (!picked || !picked.success || !picked.path) return;
            const res = await linkDataFile(picked.path);
            if (!res || !res.success) { flashSaveIndicator((res && res.error) || 'The file could not be read'); return; }
            el.data = res.relative_path;
            el.original = res.original;
            delete el.xcol; delete el.ycol;
            // its box in the file's proportions (y up, as in a plot)
            const pts = filePoints(el);
            if (pts && pts.length > 1) {
                const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
                const ratio = (Math.max(...ys) - Math.min(...ys)) / ((Math.max(...xs) - Math.min(...xs)) || 1);
                if (ratio > 0 && Number.isFinite(ratio)) el.height = Math.max(1, Math.round(el.width * Math.min(4, ratio)));
            }
        }
        commit({ redraw: 'panel' });
    });
}

function connectorSection(el) {
    const describe = (spec) => {
        const end = parseEnd(spec);
        if (!end) return '<span class="prop-hint">not attached</span>';
        const who = end.name !== undefined ? `“${escapeHtml(end.name)}”` : `#${end.id}`;
        return `${who} · ${end.side}`;
    };
    const attached = parseEnd(el.from) || parseEnd(el.to);
    const opt = (v, label) => `<option value="${v}" ${(el.route || 'straight') === v ? 'selected' : ''}>${label}</option>`;
    return `
        <div class="prop-divider"></div>
        <div class="prop-group">
            <label title="Drag an end of the line onto a shape to attach it: the line then follows the shape">Attached ends</label>
            <div class="prop-hint">Start: ${describe(el.from)}${parseEnd(el.from) ? ` <button type="button" class="link-btn" data-element-action="detach" data-arg="from">detach</button>` : ''}</div>
            <div class="prop-hint">End: ${describe(el.to)}${parseEnd(el.to) ? ` <button type="button" class="link-btn" data-element-action="detach" data-arg="to">detach</button>` : ''}</div>
        </div>
        ${attached ? `
        <div class="prop-group">
            <label>Route</label>
            <select class="prop-control" data-prop="route">${opt('straight', 'Straight')}${opt('curved', 'Curved')}${opt('elbow', 'Elbow')}</select>
        </div>` : '<p class="prop-hint">Drag an end onto a shape to attach the line to it.</p>'}`;
}

ElementRegistry.register(PathElement);
