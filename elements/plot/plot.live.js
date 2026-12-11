// ============================================================
// elements/plot/plot.live.js — Plots, the same in the editor and in an
// exported HTML file: layers read from their text, evaluated for the
// variables' values, drawn as SVG, kept for the same inputs, and drawn
// again when a slider moves. Imports from core/liveEngine.js only: the
// export (export/html.js) inlines it after the engine, imports removed.
//
//   plotSvg(spec, vars)            the <svg> of a plot (axes, ticks, curves)
//   plotLayout(spec)               where its drawing area is (labels around it)
//   autoRanges(spec, vars)         ranges found once, kept while sliders move
//   plotErrors(spec, vars)         each layer's error, for the layer cards
// ============================================================

import {
    CONSTANTS, FormulaError, LAYER_KINDS, PALETTE, colormap, compileFormula,
    cssColor, esc, hintFor, isSet, keptResults, num,
    registerLive, resultKey, same, seeded, themeColors, within,
} from '../../core/liveEngine.js';

// ---------- plots ----------
//
// A plot is a frame (axes, ranges, labels) holding layers, one per
// ".kind key:value …" line of its body, followed by that layer's formula
// or data rows:
//   curve       y = f(x)
//   fill        the area between y = f(x) and y0 (default 0), from:a to:b
//   parametric  x = f(t), y = g(t), from:… to:… (default 0 to 2π)
//   vline hline point text   markers at values (x:mu, y:…, label:…)
//   points line             data: a CSV's columns (data:{data/run.csv} x:step y:loss yerr:std)
//                           or rows written in the body ("1, 0.5")
//   hist        a column of data, or samples of a formula (samples:2000 seed:1),
//               in bins:30 (density:yes: area 1)
//   bar         categories (or numbers) and values, from data or rows
//   heatmap contour quiver  z = f(x, y) as colours / level lines; u, v as arrows

//
// A plot is a frame (axes, ranges, labels) holding layers, one per
// ".kind key:value …" line of its body, followed by that layer's formula
// or data rows:
//   curve       y = f(x)
//   fill        the area between y = f(x) and y0 (default 0), from:a to:b
//   parametric  x = f(t), y = g(t), from:… to:… (default 0 to 2π)
//   vline hline point text   markers at values (x:mu, y:…, label:…)
//   points line             data: a CSV's columns (data:{data/run.csv} x:step y:loss yerr:std)
//                           or rows written in the body ("1, 0.5")
//   hist        a column of data, or samples of a formula (samples:2000 seed:1),
//               in bins:30 (density:yes: area 1)
//   bar         categories (or numbers) and values, from data or rows
//   heatmap contour quiver  z = f(x, y) as colours / level lines; u, v as arrows

const GRID_KINDS = new Set(['heatmap', 'contour', 'quiver']);
const LINE_KINDS = new Set(['curve', 'parametric', 'line', 'contour', 'vline', 'hline']);
function parseLayerParams(text) {
    const out = {};
    for (const [, k, v] of String(text || '').matchAll(/([A-Za-z]+):("(?:[^"\\]|\\.)*"|\{[^}]*\}|\S+)/g)) {
        // inside quotes only \" and \\ are escapes (as in .gl): "$\mu$" keeps its backslash
        let value = v.startsWith('"') ? v.slice(1, -1).replace(/\\(["\\])/g, '$1') : v;
        if (value.startsWith('{') && value.endsWith('}')) value = value.slice(1, -1);
        out[k] = value;
    }
    return out;
}

/** A plot's body as layers: [{ kind, code, lang, line, ...params }]. */
export function parseLayers(text, lang = 'python') {
    const layers = [];
    let current = null;
    String(text || '').split('\n').forEach((raw, i) => {
        const m = raw.match(/^\s*\.([a-z]+)\b(.*)$/);
        if (m && LAYER_KINDS.includes(m[1])) {
            current = { lang, ...parseLayerParams(m[2]), kind: m[1], code: '', line: i + 1 };
            layers.push(current);
            return;
        }
        if (!current) {
            if (!raw.trim() || raw.trim().startsWith('#')) return; // comments before the first layer
            current = { kind: 'curve', code: '', lang, line: i + 1 };
            layers.push(current);
        }
        current.code += (current.code ? '\n' : '') + raw;
    });
    const needsCode = (l) => ['curve', 'fill', 'parametric', 'heatmap', 'contour', 'quiver'].includes(l.kind);
    return layers.filter(l => !needsCode(l) || l.code.trim());
}

/** The curves only (older callers). */
export function parseCurves(text, lang = 'python') {
    return parseLayers(text, lang).filter(l => l.kind === 'curve');
}

/** Margins around a plot's drawing area (labels, ticks, colour bar), in pixels. */
export function plotLayout(spec) {
    const fs = num(spec.fontSize, 24);
    const bar = (spec.layers || []).some(l => l.kind === 'heatmap' && l.colorbar !== 'no');
    // axes:none — only the drawing; axes:zero — axes through the origin, numbers next to them
    const bare = spec.axes === 'none' || spec.axes === 'zero';
    const left = (bare ? fs * 0.5 : fs * 3.4) + (spec.ylabel ? fs * 1.6 : 0);
    const bottom = (bare ? fs * 0.5 : fs * 2) + (spec.xlabel ? fs * 1.6 : 0);
    const top = fs * (bare ? 0.5 : 0.8) + (spec.title ? fs * 1.8 : 0);
    const right = fs * (bare ? 0.5 : 1.2) + (bar ? fs * 4.4 : 0);
    const w = Math.max(10, num(spec.width, 800) - left - right);
    const h = Math.max(10, num(spec.height, 500) - top - bottom);
    return { left, top, right, bottom, w, h, fs, bar };
}

// ---------- evaluating layers ----------

class LayerError extends Error {}

/** A formula of a layer, checked: its compiled form, or a LayerError naming what's wrong. */
function formulaOf(layer, coords, vars) {
    const f = compileFormula(layer.code || '', layer.lang || 'python');
    if (f.error) throw new LayerError(f.error);
    const missing = f.names.filter(n => !coords.includes(n) && !(n in vars) && !(n in CONSTANTS));
    if (missing.length) throw new LayerError(`unknown name${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}${hintFor(missing[0], vars) || ' (a slider sets one; or Project settings → Variables)'}`);
    return f;
}

/** A parameter that may be a formula (x:mu, from:a-1, or with an "=": "=a-1"): its number, else `fallback`. */
function paramValue(layer, key, vars, fallback) {
    const v = typeof layer[key] === 'string' ? layer[key].replace(/^\s*=\s*/, '') : layer[key];
    if (v === undefined || v === '') return fallback;
    if (isSet(v)) return Number(v);
    const f = compileFormula(String(v), layer.lang || 'python');
    if (f.error) throw new LayerError(`${key}: ${f.error}`);
    const missing = f.names.filter(n => !(n in vars) && !(n in CONSTANTS));
    if (missing.length) throw new LayerError(`${key}: unknown name ${missing.join(', ')}`);
    return Number(f.exec(Object.assign(Object.create(null), vars)));
}

// Settings of a layer that are numbers: each may be a formula of the
// variables ("=10*n"); the whole-number ones are rounded to the nearest
// (floor(…), ceil(…) for something else).
const WHOLE_LAYER_KEYS = new Set(['samples', 'seed', 'bins', 'grid', 'resolution', 'levels']);
export const NUMERIC_LAYER_KEYS = new Set([...WHOLE_LAYER_KEYS, 'width', 'opacity', 'size', 'barwidth', 'offset', 'scale', 'zmin', 'zmax']);

/**
 * Whether a layer is shown for these values: not hidden:yes, its `visible`
 * condition (if any) holds, and a group's value is among those `show`
 * picks (show:"=pick" a choice, or show:"adam, sgd"; `allGroups`: ignored).
 * Throws LayerError on a bad condition.
 */
function layerShown(layer, vars, allGroups = false) {
    if (layer.hidden === 'yes') return false;
    const show = layer.show === undefined || layer.show === null ? '' : String(layer.show).trim();
    if (show && layer.groupValue !== undefined && !allGroups) {
        let picked;
        if (show.startsWith('=')) {
            const f = compileFormula(show.slice(1), 'python');
            if (f.error) throw new LayerError(`show: ${f.error}`);
            const missing = f.names.filter(n => !(n in vars) && !(n in CONSTANTS));
            if (missing.length) throw new LayerError(`show: unknown name ${missing.join(', ')}`);
            picked = f.exec(Object.assign(Object.create(null), vars));
        } else picked = show.split(',');
        if (!(Array.isArray(picked) ? picked : [picked]).some(p => String(p).trim() === layer.groupValue)) return false;
    }
    const cond = typeof layer.visible === 'string' ? layer.visible.replace(/^\s*=\s*/, '').trim() : '';
    if (!cond) return true;
    const f = compileFormula(cond, 'python'); // a condition is Python (texts, ==, in) whatever the layer's language
    if (f.error) throw new LayerError(`visible: ${f.error}`);
    const missing = f.names.filter(n => !(n in vars) && !(n in CONSTANTS));
    if (missing.length) throw new LayerError(`visible: unknown name ${missing.join(', ')}`);
    return Boolean(f.exec(Object.assign(Object.create(null), vars)));
}

/** Which layers of a plot are shown for these values (the legend follows it). */
export function shownLayers(spec, vars) {
    return (expandPlot(spec, vars).layers || []).map(l => { try { return layerShown(l, vars || {}); } catch (e) { return true; } });
}

// the columns of a data layer: a name, a number, or "=" and a formula giving one (y:"=opt", a choice of the header)
const COLUMN_KEYS = { points: ['x', 'y', 'yerr'], line: ['x', 'y'], bar: ['x', 'y'], hist: ['column'] };

/** A layer with its number settings worked out for these values (formulas evaluated, whole numbers rounded). */
function resolveLayer(layer, vars) {
    let out = layer;
    // a colour given by a formula (color:"=runcol['adam']", color:"=cmap(err, 0, 1)")
    if (typeof layer.color === 'string' && layer.color.trim().startsWith('=')) {
        const f = compileFormula(layer.color.trim().slice(1), 'python');
        if (f.error) throw new LayerError(`color: ${f.error}`);
        const missing = f.names.filter(n => !(n in vars) && !(n in CONSTANTS));
        if (missing.length) throw new LayerError(`color: unknown name ${missing.join(', ')}`);
        out = { ...layer, color: cssColor(f.exec(Object.assign(Object.create(null), vars))) };
    }
    for (const key of COLUMN_KEYS[layer.kind] || []) {
        const v = layer[key];
        if (typeof v !== 'string' || !v.trim().startsWith('=')) continue;
        const f = compileFormula(v.trim().slice(1), 'python');
        if (f.error) throw new LayerError(`${key}: ${f.error}`);
        const missing = f.names.filter(n => !(n in vars) && !(n in CONSTANTS));
        if (missing.length) throw new LayerError(`${key}: unknown name ${missing.join(', ')}`);
        const got = f.exec(Object.assign(Object.create(null), vars));
        if (out === layer) out = { ...layer };
        out[key] = Array.isArray(got) ? String(got[0] ?? '') : String(got);
    }
    for (const key of NUMERIC_LAYER_KEYS) {
        const v = layer[key];
        if (v === undefined || v === '' || (isSet(v) && !WHOLE_LAYER_KEYS.has(key))) continue;
        let n = paramValue(layer, key, vars, NaN);
        if (!Number.isFinite(n)) throw new LayerError(`${key}: not a number`);
        if (WHOLE_LAYER_KEYS.has(key)) n = Math.round(n);
        if (out === layer) out = { ...layer };
        out[key] = n;
    }
    return out;
}

/** Rows of a data layer: its file's (layer.table, given by the page) or the rows in its body. */
function tableOf(layer) {
    if (layer.tableError) throw new LayerError(layer.tableError);
    if (layer.table && Array.isArray(layer.table.rows)) return layer.table;
    if (layer.data) throw new LayerError(`${layer.data}: not read yet`);
    const lines = String(layer.code || '').split('\n').map(l => l.replace(/#.*$/, '').trim()).filter(Boolean);
    const split = (l) => (/[,;\t]/.test(l) ? l.split(/\s*[,;\t]\s*/) : l.split(/\s+/));
    const rows = lines.map(split);
    if (!rows.length) return { header: null, rows: [] };
    const numeric = (c) => c !== '' && Number.isFinite(Number(c));
    // a header: a first row of names only (a row like "Adam, 3" is data)
    const header = rows.length > 1 && rows[0].every(c => !numeric(c)) && rows[1].some(numeric) ? rows.shift() : null;
    return { header, rows };
}

/** A column of a table by name (the header) or number (from 1). */
function columnOf(table, which, fallback) {
    let i = fallback;
    if (which !== undefined && which !== '') {
        if (isSet(which)) i = Number(which) - 1;
        else {
            i = (table.header || []).findIndex(h => String(h).trim() === String(which).trim());
            if (i < 0) throw new LayerError(`no column “${which}”${table.header ? ` (columns: ${table.header.join(', ')})` : ''}`);
        }
    }
    return table.rows.map(r => r[i]);
}

const numbers = (col) => col.map(v => (v === undefined || v === '' ? NaN : Number(v)));

/** Grows an extent { x: [lo, hi], y: [lo, hi] } with a point. */
function grow(ext, axis, v) {
    if (!Number.isFinite(v)) return;
    const e = ext[axis];
    if (v < e[0]) e[0] = v;
    if (v > e[1]) e[1] = v;
}

function sampleXs(xr, n, log) {
    const out = [];
    for (let i = 0; i <= n; i++) {
        const t = i / n;
        out.push(log ? Math.pow(10, Math.log10(xr[0]) + (Math.log10(xr[1]) - Math.log10(xr[0])) * t) : xr[0] + (xr[1] - xr[0]) * t);
    }
    return out;
}

function evalPointsLayer(layer, vars, ext) {
    const table = tableOf(layer);
    const ys = numbers(columnOf(table, layer.y, table.rows[0] && table.rows[0].length > 1 ? 1 : 0));
    const xs = table.rows[0] && table.rows[0].length > 1 ? numbers(columnOf(table, layer.x, 0)) : ys.map((_, i) => i + 1);
    const err = layer.yerr ? numbers(columnOf(table, layer.yerr, 2)) : null;
    xs.forEach((x, i) => {
        grow(ext, 'x', x);
        grow(ext, 'y', ys[i] - (err ? err[i] || 0 : 0));
        grow(ext, 'y', ys[i] + (err ? err[i] || 0 : 0));
    });
    return { xs, ys, err };
}

/** First pass: layers that don't need the x range (data, markers, samples). */
function evalFirst(layer, vars, ext, spec) {
    switch (layer.kind) {
        case 'points':
        case 'line':
            return evalPointsLayer(layer, vars, ext);
        case 'vline': {
            const x = paramValue(layer, 'x', vars, NaN);
            grow(ext, 'x', x);
            return { x };
        }
        case 'hline': {
            const y = paramValue(layer, 'y', vars, NaN);
            grow(ext, 'y', y);
            return { y };
        }
        case 'point':
        case 'text': {
            const x = paramValue(layer, 'x', vars, NaN);
            const y = paramValue(layer, 'y', vars, NaN);
            grow(ext, 'x', x);
            grow(ext, 'y', y);
            return { x, y };
        }
        case 'parametric': {
            const f = formulaOf(layer, ['t'], vars);
            const t0 = paramValue(layer, 'from', vars, 0);
            const t1 = paramValue(layer, 'to', vars, 2 * Math.PI);
            const n = Math.max(20, Math.min(5000, num(layer.samples, num(spec.samples, 400))));
            const pts = [];
            for (let i = 0; i <= n; i++) {
                const env = Object.assign(Object.create(null), vars, { t: t0 + (t1 - t0) * i / n });
                f.exec(env);
                if (!('x' in env) || !('y' in env)) throw new LayerError('a parametric curve sets x = … and y = … (in t)');
                pts.push([Number(env.x), Number(env.y)]);
                grow(ext, 'x', Number(env.x));
                grow(ext, 'y', Number(env.y));
            }
            return { pts };
        }
        case 'hist': {
            let values;
            // rows of numbers (a file, or written in the body), else samples of a formula
            const inline = !layer.data && !layer.table ? tableOf(layer) : null;
            const allNumbers = inline && inline.rows.length && inline.rows.every(r => r.every(c => isSet(c)));
            if (layer.samples !== undefined || (inline && !allNumbers)) {
                const f = formulaOf(layer, ['i'], vars);
                const n = Math.max(1, Math.min(200000, Math.round(num(layer.samples, 1000))));
                values = seeded(num(layer.seed, 1), () => {
                    const out = new Array(n);
                    for (let i = 0; i < n; i++) out[i] = Number(f.exec(Object.assign(Object.create(null), vars, { i })));
                    return out;
                });
            } else {
                const table = tableOf(layer);
                values = numbers(columnOf(table, layer.column, 0));
            }
            values = values.filter(Number.isFinite);
            if (!values.length) throw new LayerError('no values to count');
            let lo = Infinity;
            let hi = -Infinity;
            values.forEach(v => { if (v < lo) lo = v; if (v > hi) hi = v; });
            return { values, lo, hi };
        }
        case 'heatmap':
        case 'contour':
        case 'quiver':
            // computed by a script: their extent counts for the ranges
            if (layer.gridData && layer.gridData.extent) {
                const [x0, x1, y0, y1] = layer.gridData.extent;
                grow(ext, 'x', x0); grow(ext, 'x', x1); grow(ext, 'y', y0); grow(ext, 'y', y1);
            }
            if (layer.arrowsData) layer.arrowsData.forEach(([x, y]) => { grow(ext, 'x', x); grow(ext, 'y', y); });
            return {};
        case 'bar': {
            const table = tableOf(layer);
            const two = table.rows[0] && table.rows[0].length > 1;
            const ys = numbers(columnOf(table, layer.y, two ? 1 : 0));
            const keys = two ? columnOf(table, layer.x, 0).map(k => String(k ?? '').trim()) : ys.map((_, i) => String(i + 1));
            const categorical = keys.some(k => !isSet(k));
            ys.forEach(y => { grow(ext, 'y', y); grow(ext, 'y', 0); });
            if (!categorical) keys.forEach(k => grow(ext, 'x', Number(k)));
            return { keys, ys, categorical };
        }
        default:
            return null;
    }
}

/** Second pass: layers sampled over the x range (curves, fills, histogram bins). */
function evalSecond(layer, first, vars, ext, xr, spec, frozen) {
    const n = Math.max(20, Math.min(4000, num(layer.samples, num(spec.samples, 400))));
    if (layer.kind === 'fill' && layer.table) {
        // computed by a script: rows of x, top, bottom
        const top = [];
        const bottom = [];
        layer.table.rows.forEach(([x, y1, y2]) => {
            top.push([Number(x), Number(y1)]);
            bottom.push([Number(x), Number(y2 ?? 0)]);
            grow(ext, 'y', Number(y1));
            grow(ext, 'y', Number(y2 ?? 0));
        });
        return { pts: top, bottom };
    }
    if (layer.kind === 'curve' || layer.kind === 'fill') {
        const f = formulaOf(layer, ['x'], vars);
        const a = layer.kind === 'fill' ? paramValue(layer, 'from', vars, xr[0]) : xr[0];
        const b = layer.kind === 'fill' ? paramValue(layer, 'to', vars, xr[1]) : xr[1];
        const lo = Math.max(Math.min(a, b), xr[0]);
        const hi = Math.min(Math.max(a, b), xr[1]);
        const top = [];
        const bottom = [];
        if (hi > lo) {
            sampleXs([lo, hi], n, spec.xscale === 'log' && lo > 0).forEach(x => {
                const env = Object.assign(Object.create(null), vars, { x });
                const last = f.exec(env);
                const y = Number('y' in env ? env.y : last);
                top.push([x, y]);
                grow(ext, 'y', y);
                if (layer.kind === 'fill') {
                    const y0 = Number('y0' in env ? env.y0 : 0);
                    bottom.push([x, y0]);
                    grow(ext, 'y', y0);
                }
            });
        }
        return { pts: top, bottom };
    }
    if (layer.kind === 'hist') {
        const bins = Math.max(1, Math.min(500, Math.round(num(layer.bins, 30))));
        const fixedRange = isSet(spec.xmin) && isSet(spec.xmax);
        const from = paramValue(layer, 'from', vars, fixedRange || frozen ? xr[0] : first.lo);
        const to = paramValue(layer, 'to', vars, fixedRange || frozen ? xr[1] : (first.hi > first.lo ? first.hi : first.lo + 1));
        const width = (to - from) / bins;
        const counts = new Array(bins).fill(0);
        first.values.forEach(v => {
            if (v < from || v > to) return;
            counts[Math.min(bins - 1, Math.floor((v - from) / width))] += 1;
        });
        const density = layer.density === 'yes';
        const total = counts.reduce((a, c) => a + c, 0) || 1; // the samples in the range (area 1, as numpy)
        const heights = counts.map(c => (density ? c / (total * width) : c));
        heights.forEach(hh => grow(ext, 'y', hh));
        grow(ext, 'y', 0);
        return { from, width, heights };
    }
    return first;
}

/** Third pass: layers over the x × y area (heatmap, contour, quiver). */
// (the ranges, then the plot; the canvas and its thumbnail; the slide
// shown again): a script run or a grid computed again only when its
// inputs changed. Both are pure: a script's draws are seeded.

// ---------- results kept: a drawing asks for the same ones several times ----------
// (the ranges, then the plot; the canvas and its thumbnail; the slide
// shown again): a script run or a grid computed again only when its
// inputs changed. Both are pure: a script's draws are seeded.

const keptGrids = keptResults(48);
const keptScripts = keptResults(48);
const keptDrawings = keptResults(64);
const keptRanges = keptResults(64);
const keptErrors = keptResults(64);

/**
 * A drawing's key: its settings and values, and what it reads besides them
 * (the theme's colours, the script languages loaded). Anything else a
 * drawing comes to read must be added here, or it would be shown stale.
 */
function drawingKey(kind, spec, vars) {
    return resultKey([kind, spec, vars || {}, themeColors(), Object.keys(SCRIPT_LANGUAGES)]);
}

function evalGrid(layer, vars, xr, yr, L) {
    if (layer.arrowsData || layer.gridData) return computeGrid(layer, vars, xr, yr, L); // given: nothing to compute
    const key = resultKey([layer, vars, xr, yr, L.w, L.h]);
    return key === null ? computeGrid(layer, vars, xr, yr, L) : keptGrids(key, () => computeGrid(layer, vars, xr, yr, L));
}

function computeGrid(layer, vars, xr, yr, L) {
    // computed by a script: the values on a grid over `extent`, or the arrows
    if (layer.arrowsData) {
        const n = layer.arrowsData.length;
        const nx = Math.max(2, Math.round(Math.sqrt(n * L.w / L.h)));
        return { arrows: layer.arrowsData, nx, ny: Math.max(2, Math.round(n / nx)) };
    }
    if (layer.gridData) {
        const g = layer.gridData;
        let lo = Infinity;
        let hi = -Infinity;
        g.z.forEach(v => { if (Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; } });
        // a heatmap's values are cells; contour lines go through the points
        return { z: g.z, cols: g.cols, rows: g.rows, nx: layer.kind === 'contour' ? g.cols - 1 : g.cols, ny: layer.kind === 'contour' ? g.rows - 1 : g.rows, lo, hi, extent: g.extent };
    }
    const f = formulaOf(layer, ['x', 'y'], vars);
    const aspect = L.h / L.w;
    if (layer.kind === 'quiver') {
        const nx = Math.max(2, Math.min(60, Math.round(num(layer.grid, 16))));
        const ny = Math.max(2, Math.round(nx * aspect));
        const arrows = [];
        for (let j = 0; j < ny; j++) {
            for (let i = 0; i < nx; i++) {
                const x = xr[0] + (xr[1] - xr[0]) * (i + 0.5) / nx;
                const y = yr[0] + (yr[1] - yr[0]) * (j + 0.5) / ny;
                const env = Object.assign(Object.create(null), vars, { x, y });
                f.exec(env);
                if (!('u' in env) || !('v' in env)) throw new LayerError('arrows set u = … and v = … (in x and y)');
                arrows.push([x, y, Number(env.u), Number(env.v)]);
            }
        }
        return { arrows, nx, ny };
    }
    const nx = Math.max(4, Math.min(400, Math.round(num(layer.resolution, layer.kind === 'contour' ? 100 : 120))));
    const ny = Math.max(4, Math.round(nx * aspect));
    // heatmap: cell centres; contour: the corners of the cells
    const corners = layer.kind === 'contour';
    const cols = corners ? nx + 1 : nx;
    const rows = corners ? ny + 1 : ny;
    const z = new Float64Array(cols * rows);
    let lo = Infinity;
    let hi = -Infinity;
    for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
            const x = xr[0] + (xr[1] - xr[0]) * (corners ? i / nx : (i + 0.5) / nx);
            const y = yr[0] + (yr[1] - yr[0]) * (corners ? j / ny : (j + 0.5) / ny);
            const env = Object.assign(Object.create(null), vars, { x, y });
            const last = f.exec(env);
            const v = Number('z' in env ? env.z : last);
            z[j * cols + i] = v;
            if (Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; }
        }
    }
    return { z, cols, rows, nx, ny, lo, hi };
}

/** The range of an axis: what the plot sets, else frozen (found once), else from the layers. */
function axisRange(min, max, frozen, ext, log, fallback) {
    let lo = isSet(min) ? Number(min) : null;
    let hi = isSet(max) ? Number(max) : null;
    if (lo !== null && hi !== null && hi > lo) return [lo, hi];
    let a = frozen ? frozen[0] : ext[0];
    let b = frozen ? frozen[1] : ext[1];
    if (!Number.isFinite(a) || !Number.isFinite(b)) [a, b] = fallback;
    if (log) {
        a = Math.max(a, 1e-12);
        b = Math.max(b, a * 10);
    }
    if (!frozen) {
        if (b - a < 1e-12) { a -= 1; b += 1; }
        if (log) { a /= 1.3; b *= 1.3; } else { const pad = (b - a) * 0.06; a -= pad; b += pad; }
    }
    return [lo !== null ? lo : a, hi !== null ? hi : b];
}

/**
 * Everything a plot shows, computed for these variables: { xr, yr, results,
 * categories, z }. `frozen` ({ x, y, z }) keeps ranges found once (at the
 * starting values) so the axes don't jump while a slider moves.
 */
function evaluatePlot(spec0, vars, frozen = null, { allGroups = false } = {}) {
    // axis ranges that are formulas of the variables (xmin:"=mu-3")
    const notes = [];
    const spec = { ...spec0 };
    ['xmin', 'xmax', 'ymin', 'ymax'].forEach(key => {
        const v = spec[key];
        if (v === undefined || v === null || v === '' || isSet(v)) return;
        try { spec[key] = paramValue({ [key]: String(v), lang: 'python' }, key, vars, ''); } catch (e) { spec[key] = ''; notes.push(e.message); }
    });
    // limits given the wrong way round (ylim(800, 240)): drawn the right way, and said so
    ['x', 'y'].forEach(a => {
        const lo = spec[`${a}min`];
        const hi = spec[`${a}max`];
        if (!isSet(lo) || !isSet(hi) || !(Number(lo) > Number(hi))) return;
        spec[`${a}min`] = hi;
        spec[`${a}max`] = lo;
        notes.push(`${a}min > ${a}max: swapped (give the lower value first)`);
    });
    const L = plotLayout(spec);
    const ext = { x: [Infinity, -Infinity], y: [Infinity, -Infinity] };
    const results = (spec.layers || []).map(() => ({}));
    const fail = (i, e) => { results[i] = { error: e instanceof LayerError || e instanceof FormulaError ? (e.line ? `line ${e.line}: ${e.message}` : e.message) : String(e.message || e) }; };
    // number settings that are formulas, and visibility conditions, for these values
    const layers = (spec.layers || []).map((layer, i) => {
        try {
            if (!layerShown(layer, vars, allGroups)) { results[i] = { hidden: true }; return layer; }
            return resolveLayer(layer, vars);
        } catch (e) { fail(i, e); return layer; }
    });
    layers.forEach((layer, i) => {
        if (results[i].hidden || results[i].error) return;
        try {
            results[i] = evalFirst(layer, vars, ext, spec) || {};
        } catch (e) { fail(i, e); }
    });
    // a categorical axis: the bars' keys
    let categories = null;
    layers.forEach((layer, i) => {
        const r = results[i];
        if (layer.kind === 'bar' && r.categorical && !categories) categories = r.keys;
    });
    if (categories) { grow(ext, 'x', -0.5); grow(ext, 'x', categories.length - 0.5); }
    layers.forEach((layer, i) => {
        if (layer.kind === 'hist' && results[i].values) { grow(ext, 'x', results[i].lo); grow(ext, 'x', results[i].hi); }
    });
    const xlog = spec.xscale === 'log';
    const ylog = spec.yscale === 'log';
    let xr = axisRange(spec.xmin, spec.xmax, frozen && frozen.x, ext.x, xlog, xlog ? [0.1, 10] : [-5, 5]);
    const xBelowZero = xlog && !(xr[0] > 0);
    if (xBelowZero) xr = xr[1] > 0 ? [xr[1] / 1000, xr[1]] : [0.1, 10];
    layers.forEach((layer, i) => {
        if (results[i].error || results[i].hidden || GRID_KINDS.has(layer.kind)) return;
        try {
            results[i] = evalSecond(layer, results[i], vars, ext, xr, spec, frozen) || results[i];
        } catch (e) { fail(i, e); }
    });
    let yr = axisRange(spec.ymin, spec.ymax, frozen && frozen.y, ext.y, ylog, ylog ? [0.1, 10] : [-1, 1]);
    // a log axis over 0 or negatives: from a thousandth of its end (or 0.1 to 10)
    const positive = (r) => (r[0] > 0 ? r : r[1] > 0 ? [r[1] / 1000, r[1]] : [0.1, 10]);
    if (xBelowZero) notes.push('log x axis: values above 0 only');
    if (ylog && !(yr[0] > 0)) notes.push('log y axis: values above 0 only');
    if (ylog) yr = positive(yr);
    // bars and histograms stand on 0
    const fromZero = layers.some((l, i) => (l.kind === 'bar' || l.kind === 'hist') && !results[i].error);
    if (fromZero && !frozen && !isSet(spec.ymin) && !ylog && ext.y[0] >= 0) yr = [0, yr[1]];
    if (spec.aspect === 'equal' && !xlog && !ylog) {
        const ux = (xr[1] - xr[0]) / L.w;
        const uy = (yr[1] - yr[0]) / L.h;
        if (ux > uy) { const c = (yr[0] + yr[1]) / 2; const half = ux * L.h / 2; yr = [c - half, c + half]; }
        else { const c = (xr[0] + xr[1]) / 2; const half = uy * L.w / 2; xr = [c - half, c + half]; }
    }
    const z = {};
    layers.forEach((layer, i) => {
        if (!GRID_KINDS.has(layer.kind) || results[i].hidden || results[i].error) return;
        try {
            const r = { ...evalGrid(layer, vars, xr, yr, L) }; // kept: its own zr below
            results[i] = r;
            if (layer.kind !== 'quiver') {
                const zr = [isSet(layer.zmin) ? Number(layer.zmin) : (frozen && frozen.z && frozen.z[i] ? frozen.z[i][0] : r.lo),
                    isSet(layer.zmax) ? Number(layer.zmax) : (frozen && frozen.z && frozen.z[i] ? frozen.z[i][1] : r.hi)];
                if (!(zr[1] > zr[0])) zr[1] = zr[0] + 1;
                r.zr = zr;
                z[i] = zr;
            }
        } catch (e) { fail(i, e); }
    });
    return { xr, yr, results, categories, z, L, notes, layers };
}

/** Each layer's error for these variables ('' when it draws): what the layer cards show. */
export function plotErrors(spec, vars, frozen = null) {
    // the layer cards ask each time the panel is drawn (a click): kept, a copy given
    const key = drawingKey('errors', [spec, frozen], vars);
    return (key === null ? plotErrorsNow(spec, vars, frozen) : keptErrors(key, () => plotErrorsNow(spec, vars, frozen))).slice();
}

function plotErrorsNow(spec, vars, frozen) {
    const ex = expandPlot(spec, vars);
    const results = evaluatePlot(ex, vars || {}, frozen).results;
    if (spec.script !== undefined || !(ex.layers || []).some(l => l.groupOf !== undefined)) return results.map(r => (r && r.error) || '');
    // a layer split by group: its first error
    const out = (spec.layers || []).map(() => '');
    ex.layers.forEach((l, k) => { const e = results[k] && results[k].error; if (e && !out[l.groupOf]) out[l.groupOf] = e; });
    return out;
}

// ---------- plots written as scripts (lang:matplotlib, elements/plot/plot.mpl.js) ----------

const SCRIPT_LANGUAGES = {};

/** A language whose plots are a script: `run(code, vars)` -> { layers, settings }. */
export function registerScriptLanguage(name, run) {
    SCRIPT_LANGUAGES[name] = run;
}

export function isScriptLanguage(name) {
    return Boolean(SCRIPT_LANGUAGES[name]);
}

/** A plot written as a script, as layers and settings for these values (its error in scriptError). */
export function expandPlot(spec, vars) {
    if (!spec || spec.script === undefined || !SCRIPT_LANGUAGES[spec.lang]) return expandGroups(spec, vars);
    try {
        const run = () => SCRIPT_LANGUAGES[spec.lang](spec.script, vars || {});
        const key = resultKey([spec.lang, spec.script, vars || {}]);
        const { layers, settings } = key === null ? run() : keptScripts(key, run);
        const set = Object.fromEntries(Object.entries(settings || {}).filter(([, v]) => v !== undefined && v !== null));
        return expandGroups({ ...spec, ...set, layers }, vars);
    } catch (e) {
        return { ...spec, layers: [], scriptError: e.line ? `line ${e.line}: ${e.message}` : e.message };
    }
}

// ---------- long-format data: a layer per value of a column (group:run) ----------

function columnIndex(table, which) {
    if (isSet(which)) return Number(which) - 1;
    const i = (table.header || []).findIndex(h => String(h).trim() === String(which).trim());
    if (i < 0) throw new LayerError(`group: no column “${which}”${table.header ? ` (columns: ${table.header.join(', ')})` : ''}`);
    return i;
}

/**
 * A data layer with group:<column> (a CSV in long format: run, step, loss)
 * becomes one layer per value of that column, in order: its rows, a colour
 * of its own, the value as its label (after the layer's label, if any);
 * x and y (a histogram's column) default to the other columns; colors:<a
 * colour key> gives each group its colour there. Each keeps
 * groupOf (the layer it came from) and groupValue (for show:).
 */
function expandGroups(spec, vars = {}) {
    if (!spec || !(spec.layers || []).some(l => l.group)) return spec;
    const layers = [];
    spec.layers.forEach((layer, i) => {
        if (!layer.group || !COLUMN_KEYS[layer.kind]) { layers.push({ ...layer, groupOf: i }); return; }
        let table;
        let gi;
        try {
            table = tableOf(layer);
            gi = columnIndex(table, layer.group);
        } catch (e) {
            layers.push({ ...layer, groupOf: i, ...(e instanceof LayerError && table ? { tableError: e.message } : {}) });
            return;
        }
        const key = (r) => String(r[gi] ?? '').trim();
        const values = [...new Set(table.rows.map(key))].filter(v => v !== '');
        const others = (table.rows[0] || []).map((_, k) => k).filter(k => k !== gi).map(k => String(k + 1));
        const defaults = layer.kind === 'hist' ? { column: others[0] } : { x: others[0], y: others[1] };
        values.forEach((v, k) => {
            const sub = { ...layer, groupOf: i, groupValue: v, table: { header: table.header, rows: table.rows.filter(r => key(r) === v) } };
            delete sub.data;
            delete sub.group;
            Object.entries(defaults).forEach(([name, col]) => { if ((sub[name] === undefined || sub[name] === '') && col !== undefined) sub[name] = col; });
            // colors:runcol (a colour key): each group its colour there, the same in every plot
            const keyed = layer.colors && vars ? vars[`${String(layer.colors).trim()}.${v}`] : undefined;
            sub.color = typeof keyed === 'string' ? cssColor(keyed) : layer.color && values.length === 1 ? layer.color : PALETTE[(i + k) % PALETTE.length];
            sub.label = layer.label ? `${layer.label} ${v}` : v;
            layers.push(sub);
        });
    });
    return { ...spec, layers };
}

/** Ranges found at these values, to keep while sliders move: { x, y, z }. */
export function autoRanges(spec, vars) {
    const compute = () => {
        // every group counted (show: picks some): the axes fit them all and don't jump
        const r = evaluatePlot(expandPlot(spec, vars), vars, null, { allGroups: true });
        return deepFreeze({ x: r.xr, y: r.yr, z: r.z }); // kept: shared, not to be changed
    };
    const key = drawingKey('ranges', spec, vars);
    return key === null ? compute() : keptRanges(key, compute);
}

function deepFreeze(o) {
    if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(deepFreeze); }
    return o;
}

// ---------- drawing ----------

function niceStep(range, count) {
    const raw = range / Math.max(1, count);
    const p = Math.pow(10, Math.floor(Math.log10(raw)));
    const f = raw / p;
    return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p;
}

const SUPERSCRIPT = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };

function piLabel(v) {
    const r = v / Math.PI;
    for (const d of [1, 2, 3, 4, 6]) {
        const n = Math.round(r * d);
        if (Math.abs(r * d - n) < 1e-6) {
            if (n === 0) return '0';
            const sign = n < 0 ? '−' : '';
            const a = Math.abs(n);
            return d === 1 ? `${sign}${a === 1 ? '' : a}π` : `${sign}${a === 1 ? '' : a}π/${d}`;
        }
    }
    return v.toFixed(2).replace(/^-/, '−');
}

/** Ticks of an axis: [{ v, text }]. */
function axisTicks(range, count, kind) {
    const [min, max] = range;
    if (!(max > min)) return [];
    if (kind === 'log') {
        const out = [];
        for (let k = Math.ceil(Math.log10(min) - 1e-9); k <= Math.floor(Math.log10(max) + 1e-9); k++) {
            out.push({ v: Math.pow(10, k), text: k >= 0 && k <= 3 ? String(Math.pow(10, k)) : `10${String(k).split('').map(c => SUPERSCRIPT[c]).join('')}` });
        }
        if (out.length >= 2) return out;
    }
    if (kind === 'pi') {
        const step = Math.PI * niceStep((max - min) / Math.PI, count);
        const candidates = [0.25, 0.5, 1, 2, 5, 10].map(k => k * Math.PI).filter(s => s >= step * 0.7);
        const s = candidates[0] || step;
        const out = [];
        for (let v = Math.ceil(min / s - 1e-9) * s; v <= max + s * 1e-9; v += s) out.push({ v, text: piLabel(v) });
        return out;
    }
    const step = niceStep(max - min, count);
    const digits = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
    const out = [];
    for (let v = Math.ceil(min / step - 1e-9) * step; v <= max + step * 1e-9; v += step) {
        const val = Math.abs(v) < step * 1e-9 ? 0 : v;
        const a = Math.abs(val);
        const text = a !== 0 && (a >= 1e5 || a < 1e-3) ? val.toExponential(1) : val.toFixed(digits);
        out.push({ v: val, text: text.replace(/^-/, '−') });
    }
    return out;
}

/** A heatmap's colours as a PNG (needs a page: none in a plain script). */
function heatmapImage(r, cmap) {
    if (typeof document === 'undefined') return '';
    const canvas = document.createElement('canvas');
    canvas.width = r.cols;
    canvas.height = r.rows;
    const g = canvas.getContext('2d');
    if (!g) return '';
    const img = g.createImageData(r.cols, r.rows);
    for (let j = 0; j < r.rows; j++) {
        for (let i = 0; i < r.cols; i++) {
            const v = r.z[j * r.cols + i];
            const at = ((r.rows - 1 - j) * r.cols + i) * 4; // y goes up
            if (!Number.isFinite(v)) { img.data[at + 3] = 0; continue; }
            const [cr, cg, cb] = colormap(cmap, (v - r.zr[0]) / (r.zr[1] - r.zr[0]));
            img.data[at] = cr; img.data[at + 1] = cg; img.data[at + 2] = cb; img.data[at + 3] = 255;
        }
    }
    g.putImageData(img, 0, 0);
    return canvas.toDataURL('image/png');
}

// marching squares: corner bits (v0 bottom-left, v1 bottom-right, v2 top-right, v3 top-left) -> edge pairs
const MS = [[], [[3, 0]], [[0, 1]], [[3, 1]], [[1, 2]], [[3, 0], [1, 2]], [[0, 2]], [[3, 2]], [[2, 3]], [[0, 2]], [[0, 1], [2, 3]], [[1, 2]], [[1, 3]], [[0, 1]], [[3, 0]], []];

/** Level lines of a grid at `levels`: [[level, [[x1, y1, x2, y2], ...]], ...] in data units. */
function contourSegments(r, xr, yr, levels) {
    const dx = (xr[1] - xr[0]) / r.nx;
    const dy = (yr[1] - yr[0]) / r.ny;
    const at = (i, j) => r.z[j * r.cols + i];
    return levels.map(L => {
        const segs = [];
        for (let j = 0; j < r.ny; j++) {
            for (let i = 0; i < r.nx; i++) {
                const v = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
                if (v.some(c => !Number.isFinite(c))) continue;
                const idx = (v[0] > L ? 1 : 0) | (v[1] > L ? 2 : 0) | (v[2] > L ? 4 : 0) | (v[3] > L ? 8 : 0);
                if (!MS[idx].length) continue;
                const x0 = xr[0] + i * dx;
                const y0 = yr[0] + j * dy;
                const corner = [[x0, y0], [x0 + dx, y0], [x0 + dx, y0 + dy], [x0, y0 + dy]];
                const edge = (e) => {
                    const a = e;
                    const b = (e + 1) % 4;
                    const t = (L - v[a]) / ((v[b] - v[a]) || 1e-12);
                    return [corner[a][0] + (corner[b][0] - corner[a][0]) * t, corner[a][1] + (corner[b][1] - corner[a][1]) * t];
                };
                MS[idx].forEach(([e1, e2]) => { const p = edge(e1); const q = edge(e2); segs.push([p[0], p[1], q[0], q[1]]); });
            }
        }
        return [L, segs];
    });
}

/** Pieces of level lines chained into lines: [[x, y], ...] each (continuous strokes, smaller files). */
function chainSegments(segs) {
    const key = (x, y) => `${Math.round(x * 1e6)},${Math.round(y * 1e6)}`;
    const ends = new Map();
    segs.forEach((s, i) => {
        [key(s[0], s[1]), key(s[2], s[3])].forEach(k => { if (!ends.has(k)) ends.set(k, []); ends.get(k).push(i); });
    });
    const used = new Uint8Array(segs.length);
    const lines = [];
    const extend = (line, atEnd) => {
        for (;;) {
            const [x, y] = atEnd ? line[line.length - 1] : line[0];
            const next = (ends.get(key(x, y)) || []).find(i => !used[i]);
            if (next === undefined) return;
            used[next] = 1;
            const s = segs[next];
            const p = key(s[0], s[1]) === key(x, y) ? [s[2], s[3]] : [s[0], s[1]];
            if (atEnd) line.push(p); else line.unshift(p);
        }
    };
    segs.forEach((s, i) => {
        if (used[i]) return;
        used[i] = 1;
        const line = [[s[0], s[1]], [s[2], s[3]]];
        extend(line, true);
        extend(line, false);
        lines.push(line);
    });
    return lines;
}

const DASH = { dashed: (w) => `${w * 3} ${w * 2}`, dotted: (w) => `${w} ${w * 1.6}` };

/**
 * The plot as SVG for these variables. spec: { width, height, xmin, xmax,
 * ymin, ymax (empty: from the layers), xscale, yscale (log), xticks, yticks
 * (pi), aspect (equal), grid, fontSize, fontFamily, color, samples,
 * layers: [{ kind, code, lang, color, width, dash, opacity, …, table }],
 * auto: { x, y, z } (ranges found once, kept while sliders move) }.
 */
export function plotSvg(spec0, vars) {
    // the same drawing asked again (a click, the thumbnail, the slide shown again): its SVG kept
    const key = drawingKey('svg', spec0, vars);
    return key === null ? plotSvgNow(spec0, vars) : keptDrawings(key, () => plotSvgNow(spec0, vars));
}

function plotSvgNow(spec0, vars) {
    const spec = expandPlot(spec0, vars);
    const W = num(spec.width, 800);
    const H = num(spec.height, 500);
    const ev = evaluatePlot(spec, vars || {}, spec.auto || null);
    const { xr, yr, results, categories, L } = ev;
    const xlog = spec.xscale === 'log';
    const ylog = spec.yscale === 'log';
    const tx = (v) => (xlog ? Math.log10(v) : v);
    const ty = (v) => (ylog ? Math.log10(v) : v);
    const X = (x) => L.left + (tx(x) - tx(xr[0])) / (tx(xr[1]) - tx(xr[0])) * L.w;
    const Y = (y) => L.top + (1 - (ty(y) - ty(yr[0])) / (ty(yr[1]) - ty(yr[0]))) * L.h;
    const ok = (x, y) => Number.isFinite(x) && Number.isFinite(y) && (!xlog || x > 0) && (!ylog || y > 0);
    const colour = spec.color || '#0f172a';
    const font = esc(spec.fontFamily || 'sans-serif');
    const fs = L.fs * 0.8;
    const layers = ev.layers; // number settings worked out
    const colourOf = (layer, i) => layer.color || PALETTE[i % PALETTE.length];
    const parts = [];
    const xt = categories ? categories.map((c, i) => ({ v: i, text: c })) : axisTicks(xr, Math.max(2, Math.round(L.w / (L.fs * 5))), xlog ? 'log' : spec.xticks === 'pi' ? 'pi' : '');
    const yt = axisTicks(yr, Math.max(2, Math.round(L.h / (L.fs * 3))), ylog ? 'log' : spec.yticks === 'pi' ? 'pi' : '');
    if (spec.grid !== 'no' && spec.axes !== 'none') {
        const g = [];
        xt.forEach(t => { if (t.v >= xr[0] && t.v <= xr[1]) g.push(`M${X(t.v).toFixed(1)} ${L.top}V${L.top + L.h}`); });
        yt.forEach(t => g.push(`M${L.left} ${Y(t.v).toFixed(1)}H${L.left + L.w}`));
        parts.push(`<path d="${g.join('')}" stroke="${esc(colour)}" stroke-opacity="0.12" stroke-width="1" fill="none"/>`);
    }
    const body = [];        // drawn inside the clip
    const over = [];        // markers' labels: outside the clip
    const errors = [];
    const order = ['heatmap', 'fill', 'hist', 'bar', 'contour', 'curve', 'parametric', 'line', 'quiver', 'points', 'vline', 'hline', 'point', 'text'];
    const indices = layers.map((_, i) => i).sort((a, b) => order.indexOf(layers[a].kind) - order.indexOf(layers[b].kind));
    const polyline = (pts) => {
        let d = '';
        let pen = false;
        const far = (yr[1] - yr[0]) * 50;
        pts.forEach(([x, y]) => {
            if (!ok(x, y) || (!ylog && (y > yr[1] + far || y < yr[0] - far))) { pen = false; return; }
            d += `${pen ? 'L' : 'M'}${X(x).toFixed(1)} ${Y(y).toFixed(1)}`;
            pen = true;
        });
        return d;
    };
    const stroke = (layer, c, defaultWidth = 3) => {
        const w = num(layer.width, defaultWidth);
        const dash = DASH[layer.dash] ? ` stroke-dasharray="${DASH[layer.dash](w)}"` : '';
        return `fill="none" stroke="${esc(c)}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"${dash}`;
    };
    indices.forEach(i => {
        const layer = layers[i];
        const r = results[i] || {};
        const c = colourOf(layer, i);
        if (r.hidden) return;
        if (r.error) { errors.push(`${layers.length > 1 ? `${layer.kind} ${i + 1}: ` : ''}${r.error}`); return; }
        switch (layer.kind) {
            case 'curve':
            case 'parametric':
                body.push(`<path d="${polyline(r.pts || [])}" ${stroke(layer, c)}/>`);
                break;
            case 'fill': {
                // one region per run of points where both edges are defined
                // (fill_between(where=…) leaves gaps as NaN rows)
                const top = r.pts || [];
                const bottom = r.bottom || [];
                const clampY = (y) => Math.max(Math.min(y, yr[1] + (yr[1] - yr[0])), yr[0] - (yr[1] - yr[0]));
                const regions = [];
                let run = [];
                top.forEach((p, k) => {
                    const q = bottom[k];
                    if (q && ok(p[0], p[1]) && ok(q[0], q[1])) run.push(k);
                    else { if (run.length > 1) regions.push(run); run = []; }
                });
                if (run.length > 1) regions.push(run);
                const d = regions.map(ks => [...ks.map(k => top[k]), ...ks.slice().reverse().map(k => bottom[k])]
                    .map(([x, y], k) => `${k ? 'L' : 'M'}${X(x).toFixed(1)} ${Y(clampY(y)).toFixed(1)}`).join('') + 'Z').join('');
                if (d) body.push(`<path d="${d}" fill="${esc(c)}" fill-opacity="${num(layer.opacity, 0.3)}" stroke="none"/>`);
                break;
            }
            case 'hist': {
                const rects = (r.heights || []).map((h, k) => {
                    const x0 = X(r.from + k * r.width);
                    const x1 = X(r.from + (k + 1) * r.width);
                    const y0 = Y(ylog ? Math.max(yr[0], 1e-12) : 0);
                    const y1 = Y(ylog ? Math.max(h, 1e-12) : h);
                    return h > 0 ? `<rect x="${Math.min(x0, x1).toFixed(1)}" y="${Math.min(y0, y1).toFixed(1)}" width="${Math.abs(x1 - x0).toFixed(1)}" height="${Math.abs(y0 - y1).toFixed(1)}"/>` : '';
                }).join('');
                body.push(`<g fill="${esc(c)}" fill-opacity="${num(layer.opacity, 0.55)}" stroke="${esc(c)}" stroke-opacity="0.9" stroke-width="1">${rects}</g>`);
                break;
            }
            case 'bar': {
                const width = num(layer.barwidth, 0.8);
                const offset = num(layer.offset, 0);
                const rects = (r.ys || []).map((y, k) => {
                    const at = r.categorical ? (categories ? categories.indexOf(r.keys[k]) : k) : Number(r.keys[k]);
                    if (!Number.isFinite(at) || at < 0 || !Number.isFinite(y)) return '';
                    const x0 = X(at + offset - width / 2);
                    const x1 = X(at + offset + width / 2);
                    const y0 = Y(0);
                    const y1 = Y(y);
                    return `<rect x="${Math.min(x0, x1).toFixed(1)}" y="${Math.min(y0, y1).toFixed(1)}" width="${Math.abs(x1 - x0).toFixed(1)}" height="${Math.abs(y0 - y1).toFixed(1)}"/>`;
                }).join('');
                body.push(`<g fill="${esc(c)}" fill-opacity="${num(layer.opacity, 0.85)}">${rects}</g>`);
                break;
            }
            case 'line':
                body.push(`<path d="${polyline((r.xs || []).map((x, k) => [x, r.ys[k]]))}" ${stroke(layer, c, 2.5)}/>`);
                if (layer.markers === 'yes') body.push(`<g fill="${esc(c)}">${(r.xs || []).map((x, k) => (ok(x, r.ys[k]) ? `<circle cx="${X(x).toFixed(1)}" cy="${Y(r.ys[k]).toFixed(1)}" r="${num(layer.size, 4)}"/>` : '')).join('')}</g>`);
                break;
            case 'points': {
                const size = num(layer.size, 5);
                const bars = r.err ? (r.xs || []).map((x, k) => {
                    const e = r.err[k];
                    if (!ok(x, r.ys[k]) || !Number.isFinite(e)) return '';
                    return `M${X(x).toFixed(1)} ${Y(r.ys[k] - e).toFixed(1)}V${Y(r.ys[k] + e).toFixed(1)}M${(X(x) - size).toFixed(1)} ${Y(r.ys[k] - e).toFixed(1)}h${size * 2}M${(X(x) - size).toFixed(1)} ${Y(r.ys[k] + e).toFixed(1)}h${size * 2}`;
                }).join('') : '';
                if (bars) body.push(`<path d="${bars}" stroke="${esc(c)}" stroke-width="1.5" fill="none"/>`);
                body.push(`<g fill="${esc(c)}">${(r.xs || []).map((x, k) => (ok(x, r.ys[k]) ? `<circle cx="${X(x).toFixed(1)}" cy="${Y(r.ys[k]).toFixed(1)}" r="${size}"/>` : '')).join('')}</g>`);
                break;
            }
            case 'heatmap': {
                const href = heatmapImage(r, layer.colormap);
                const [ix0, ix1, iy0, iy1] = r.extent || [xr[0], xr[1], yr[0], yr[1]];
                const px0 = X(ix0);
                const px1 = X(ix1);
                const py0 = Y(iy1);
                const py1 = Y(iy0);
                if (href) body.push(`<image href="${href}" x="${Math.min(px0, px1).toFixed(1)}" y="${Math.min(py0, py1).toFixed(1)}" width="${Math.abs(px1 - px0).toFixed(1)}" height="${Math.abs(py1 - py0).toFixed(1)}" preserveAspectRatio="none" opacity="${num(layer.opacity, 1)}"/>`);
                if (layer.colorbar !== 'no' && L.bar) {
                    const bx = L.left + L.w + L.fs * 0.9;
                    const bw = L.fs * 0.8;
                    // bands, not a gradient: a gradient is found by an id, and the same id twice on a
                    // page (a plot and its thumbnail) shows the first one's, hidden or not
                    const n = 48;
                    const bands = Array.from({ length: n }, (_, k) => `<rect x="${bx}" y="${(L.top + k * L.h / n).toFixed(2)}" width="${bw}" height="${(L.h / n + 0.5).toFixed(2)}" fill="rgb(${colormap(layer.colormap, 1 - (k + 0.5) / n).join(',')})"/>`).join('');
                    over.push(`<g>${bands}</g><rect x="${bx}" y="${L.top}" width="${bw}" height="${L.h}" fill="none" stroke="${esc(colour)}" stroke-opacity="0.4"/>`);
                    axisTicks(r.zr, 5, '').forEach(t => {
                        if (t.v < r.zr[0] || t.v > r.zr[1]) return;
                        const yy = L.top + (1 - (t.v - r.zr[0]) / (r.zr[1] - r.zr[0])) * L.h;
                        over.push(`<text x="${bx + bw + fs * 0.4}" y="${(yy + fs * 0.35).toFixed(1)}" font-size="${fs.toFixed(1)}" font-family="${font}" fill="${esc(colour)}">${t.text}</text>`);
                    });
                }
                break;
            }
            case 'contour': {
                // at:"0.5, 1, 2": those values; levels:N: N levels across the range
                const levels = layer.at !== undefined && layer.at !== '' ? String(layer.at).split(/[,;\s]+/).map(v => paramValue({ v, lang: layer.lang }, 'v', vars, NaN)).filter(Number.isFinite)
                    : (() => { const n = Math.max(1, Math.round(Number(layer.levels) || 10)); return Array.from({ length: n }, (_, k) => r.zr[0] + (r.zr[1] - r.zr[0]) * (k + 0.5) / n); })();
                contourSegments(r, r.extent ? [r.extent[0], r.extent[1]] : xr, r.extent ? [r.extent[2], r.extent[3]] : yr, levels).forEach(([level, segs]) => {
                    if (!segs.length) return;
                    const lc = layer.colormap ? `rgb(${colormap(layer.colormap, (level - r.zr[0]) / (r.zr[1] - r.zr[0])).join(',')})` : c;
                    const d = chainSegments(segs).map(line => line.map(([x, y], k) => `${k ? 'L' : 'M'}${X(x).toFixed(1)} ${Y(y).toFixed(1)}`).join('')).join('');
                    body.push(`<path d="${d}" ${stroke(layer, lc, 2)}/>`);
                });
                break;
            }
            case 'quiver': {
                const cell = Math.min(L.w / r.nx, L.h / r.ny);
                const px = (a) => [a[2] * L.w / (xr[1] - xr[0]), -a[3] * L.h / (yr[1] - yr[0])];
                let longest = 0;
                r.arrows.forEach(a => { const [u, v] = px(a); const m = Math.hypot(u, v); if (Number.isFinite(m) && m > longest) longest = m; });
                const k = isSet(layer.scale) ? Number(layer.scale) : (longest ? cell * 0.85 / longest : 0);
                const d = r.arrows.map(a => {
                    const [u, v] = px(a).map(q => q * k);
                    const m = Math.hypot(u, v);
                    if (!Number.isFinite(m) || m < 0.5) return '';
                    const x1 = X(a[0]) - u / 2;
                    const y1 = Y(a[1]) - v / 2;
                    const x2 = x1 + u;
                    const y2 = y1 + v;
                    const hl = Math.min(m * 0.35, cell * 0.3);
                    const ang = Math.atan2(v, u);
                    const h1 = [x2 - hl * Math.cos(ang - 0.45), y2 - hl * Math.sin(ang - 0.45)];
                    const h2 = [x2 - hl * Math.cos(ang + 0.45), y2 - hl * Math.sin(ang + 0.45)];
                    return `M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}M${h1[0].toFixed(1)} ${h1[1].toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}L${h2[0].toFixed(1)} ${h2[1].toFixed(1)}`;
                }).join('');
                body.push(`<path d="${d}" ${stroke(layer, c, 2)}/>`);
                break;
            }
            case 'vline':
                if (ok(r.x, yr[0]) && r.x >= xr[0] && r.x <= xr[1]) {
                    body.push(`<path d="M${X(r.x).toFixed(1)} ${L.top}V${L.top + L.h}" ${stroke({ dash: 'dashed', ...layer }, c, 2)}/>`);
                    if (layer.label) over.push(`<text x="${(X(r.x) + fs * 0.3).toFixed(1)}" y="${(L.top + fs * 1.1).toFixed(1)}" font-size="${fs.toFixed(1)}" font-family="${font}" fill="${esc(c)}">${esc(layer.label)}</text>`);
                }
                break;
            case 'hline':
                if (ok(xr[0], r.y) && r.y >= yr[0] && r.y <= yr[1]) {
                    body.push(`<path d="M${L.left} ${Y(r.y).toFixed(1)}H${L.left + L.w}" ${stroke({ dash: 'dashed', ...layer }, c, 2)}/>`);
                    if (layer.label) over.push(`<text x="${(L.left + L.w - fs * 0.3).toFixed(1)}" y="${(Y(r.y) - fs * 0.4).toFixed(1)}" text-anchor="end" font-size="${fs.toFixed(1)}" font-family="${font}" fill="${esc(c)}">${esc(layer.label)}</text>`);
                }
                break;
            case 'point':
                if (ok(r.x, r.y)) {
                    body.push(`<circle cx="${X(r.x).toFixed(1)}" cy="${Y(r.y).toFixed(1)}" r="${num(layer.size, 7)}" fill="${esc(c)}"/>`);
                    if (layer.label) over.push(`<text x="${(X(r.x) + fs * 0.6).toFixed(1)}" y="${(Y(r.y) - fs * 0.5).toFixed(1)}" font-size="${fs.toFixed(1)}" font-family="${font}" fill="${esc(c)}">${esc(layer.label)}</text>`);
                }
                break;
            case 'text':
                if (ok(r.x, r.y)) over.push(`<text x="${X(r.x).toFixed(1)}" y="${Y(r.y).toFixed(1)}" text-anchor="${{ left: 'start', center: 'middle', right: 'end' }[layer.align] || 'start'}" font-size="${(num(layer.size, fs)).toFixed(1)}" font-family="${font}" fill="${esc(layer.color || colour)}">${esc(layer.label || layer.code || '')}</text>`);
                break;
            default:
                errors.push(`unknown layer: .${layer.kind}`);
        }
    });
    // kept inside the rectangle by an <svg> of its own, not a clip-path: a clip-path is found
    // by an id, and a plot's thumbnail (or any copy) on the same page has the same ids; the
    // browser takes the first, which in a hidden copy clips nothing
    parts.push(`<svg class="gl-plot-area" x="${L.left}" y="${L.top}" width="${L.w}" height="${L.h}" viewBox="${L.left} ${L.top} ${L.w} ${L.h}" overflow="hidden">${body.join('')}</svg>`);
    // axes (zero lines when inside), ticks
    const labels = [];
    if (spec.axes === 'zero') {
        // through the origin (or the nearest edge), with arrows; numbers next to them
        const ax = categories || xlog ? yr[0] : Math.min(Math.max(0, yr[0]), yr[1]);
        const ay = xlog ? xr[0] : Math.min(Math.max(0, xr[0]), xr[1]);
        const Y0 = Y(ylog ? yr[0] : ax);
        const X0 = X(xlog ? xr[0] : ay);
        const a = L.fs * 0.35;
        parts.push(`<path d="M${L.left} ${Y0.toFixed(1)}H${L.left + L.w}M${(L.left + L.w - a).toFixed(1)} ${(Y0 - a / 2).toFixed(1)}L${L.left + L.w} ${Y0.toFixed(1)}L${(L.left + L.w - a).toFixed(1)} ${(Y0 + a / 2).toFixed(1)}M${X0.toFixed(1)} ${L.top + L.h}V${L.top}M${(X0 - a / 2).toFixed(1)} ${(L.top + a).toFixed(1)}L${X0.toFixed(1)} ${L.top}L${(X0 + a / 2).toFixed(1)} ${(L.top + a).toFixed(1)}" stroke="${esc(colour)}" stroke-opacity="0.8" stroke-width="1.5" fill="none"/>`);
        const tick = L.fs * 0.2;
        xt.forEach(t => {
            if (t.v <= xr[0] || t.v >= xr[1] || (!xlog && Math.abs(t.v - ay) < 1e-12)) return;
            labels.push(`<text x="${X(t.v).toFixed(1)}" y="${(Y0 + fs * 1.3).toFixed(1)}" text-anchor="middle">${esc(t.text)}</text>`);
            parts.push(`<path d="M${X(t.v).toFixed(1)} ${(Y0 - tick).toFixed(1)}V${(Y0 + tick).toFixed(1)}" stroke="${esc(colour)}" stroke-opacity="0.8"/>`);
        });
        yt.forEach(t => {
            if (t.v <= yr[0] || t.v >= yr[1] || (!ylog && Math.abs(t.v - ax) < 1e-12)) return;
            labels.push(`<text x="${(X0 - fs * 0.4).toFixed(1)}" y="${(Y(t.v) + fs * 0.35).toFixed(1)}" text-anchor="end">${esc(t.text)}</text>`);
            parts.push(`<path d="M${(X0 - tick).toFixed(1)} ${Y(t.v).toFixed(1)}H${(X0 + tick).toFixed(1)}" stroke="${esc(colour)}" stroke-opacity="0.8"/>`);
        });
    } else if (spec.axes !== 'none') {
        parts.push(`<path d="M${L.left} ${L.top}V${L.top + L.h}H${L.left + L.w}" stroke="${esc(colour)}" stroke-opacity="0.7" stroke-width="1.5" fill="none"/>`);
        if (!ylog && yr[0] < 0 && yr[1] > 0) parts.push(`<path d="M${L.left} ${Y(0).toFixed(1)}H${L.left + L.w}" stroke="${esc(colour)}" stroke-opacity="0.35" stroke-width="1" fill="none"/>`);
        if (!xlog && !categories && xr[0] < 0 && xr[1] > 0) parts.push(`<path d="M${X(0).toFixed(1)} ${L.top}V${L.top + L.h}" stroke="${esc(colour)}" stroke-opacity="0.35" stroke-width="1" fill="none"/>`);
        xt.forEach(t => { if (t.v >= xr[0] - 1e-9 && t.v <= xr[1] + 1e-9) labels.push(`<text x="${X(t.v).toFixed(1)}" y="${(L.top + L.h + fs * 1.4).toFixed(1)}" text-anchor="middle">${esc(t.text)}</text>`); });
        yt.forEach(t => labels.push(`<text x="${(L.left - fs * 0.5).toFixed(1)}" y="${(Y(t.v) + fs * 0.35).toFixed(1)}" text-anchor="end">${esc(t.text)}</text>`));
    }
    parts.push(`<g fill="${esc(colour)}" font-size="${fs.toFixed(1)}" font-family="${font}">${labels.join('')}</g>`);
    parts.push(over.join(''));
    if (spec.scriptError) errors.unshift(spec.scriptError);
    if (ev.notes && ev.notes.length) {
        parts.push(`<g class="gl-plot-notes" font-size="${(fs * 0.85).toFixed(1)}" font-family="${font}" fill="${esc(colour)}" fill-opacity="0.6">${ev.notes.map((n, k) => `<text x="${L.left + L.w - fs * 0.5}" y="${L.top + L.h - fs * (0.6 + k * 1.2)}" text-anchor="end">${esc(n)}</text>`).join('')}</g>`);
    }
    if (errors.length) {
        parts.push(`<g font-size="${fs.toFixed(1)}" font-family="${font}" fill="#dc2626">${errors.slice(0, 4).map((e, k) => `<text x="${L.left + fs}" y="${L.top + fs * (1.5 + k * 1.3)}">${esc(e)}</text>`).join('')}</g>`);
    }
    // the title it was drawn with: a script's title can follow the variables (liveTitle)
    const titled = spec.title !== undefined ? ` data-gltitle="${esc(String(spec.title))}"` : '';
    return `<svg class="gl-plot-svg"${titled} xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="position:absolute;left:0;top:0;overflow:visible">${parts.join('')}</svg>`;
}

/** How a layer shows in a legend: 'line', 'area' or 'dot'. */
export function legendStyle(kind) {
    if (LINE_KINDS.has(kind)) return 'line';
    if (kind === 'points' || kind === 'point') return 'dot';
    return 'area';
}

// ---------- plots following the variables ----------

/** The variables a plot's settings may read: those whose name (its first part, for
 * `res.adam`) is written somewhere in them. More than it reads, never fewer. */
function plotInputs(text, vars) {
    const words = new Set(text.match(/[A-Za-z_]\w*/g) || []);
    return Object.keys(vars).filter(n => words.has(n.split('.')[0])).sort();
}

/** What a plot's drawing depends on: its settings and the values of the variables in them. */
function plotKey(text, vars) {
    const value = (v) => (v && typeof v === 'object' ? JSON.stringify(v) : String(v));
    return text + '\u0000' + plotInputs(text, vars).map(n => `${n}=${value(vars[n])}`).join('\u0000');
}

/** One plot (a [data-gl-plot] box) drawn again for `vars`, unless what it shows is unchanged. */
function livePlot(box, vars) {
    const text = box.getAttribute('data-gl-plot');
    const key = plotKey(text, vars);
    if (box._glPlotKey === key) return; // a slider the plot doesn't use
    box._glPlotKey = key;
    let spec;
    try {
        spec = JSON.parse(text);
    } catch (e) {
        return;
    }
    if (box._glPlotLoading) { box._glPlotNext = { ...vars }; return; } // drawn when the one loading is shown
    drawPlot(box, spec, vars);
    // the legend's rows: only the layers shown (a "visible when" condition)
    const rows = box.querySelectorAll('[data-gl-legend-layer]');
    if (rows.length) {
        const shown = shownLayers(spec, vars);
        rows.forEach(row => { row.style.display = shown[Number(row.getAttribute('data-gl-legend-layer'))] === false ? 'none' : 'flex'; });
        const legend = box.querySelector('.gl-plot-legend');
        if (legend) legend.style.display = [...rows].some(r => r.style.display !== 'none') ? '' : 'none';
    }
}

/** A script plot's title written with the values (plt.title(f'n = {n}')): the title above
 * the drawing (HTML, drawn once with the starting values) follows. Plain text only: a title
 * with math or Markdown keeps its first rendering (no KaTeX in an exported page). */
function liveTitle(box, fresh) {
    const node = box.querySelector('.gl-plot-title');
    const title = fresh && fresh.getAttribute && fresh.getAttribute('data-gltitle');
    if (!node || title === null || node.textContent.trim() === title || /[$\\*_`]/.test(title)) return;
    const p = node.firstElementChild && node.firstElementChild.tagName === 'P' ? node.firstElementChild : node; // the Markdown paragraph
    p.textContent = title;
}

/** Puts the plot's new drawing in place of the old one. A heatmap is a picture, shown
 * only once the browser has loaded it: the old drawing stays until then (else a frame
 * shows the plot without it, a blink), and while it loads, newer values wait, the
 * last ones drawn next. */
function drawPlot(box, spec, vars) {
    const holder = document.createElement('div');
    holder.innerHTML = plotSvg(spec, vars);
    const fresh = holder.firstChild;
    liveTitle(box, fresh);
    const old = box.querySelector('svg.gl-plot-svg');
    const pictures = [...fresh.querySelectorAll('image')];
    if (!old) { box.prepend(fresh); return; }
    if (!pictures.length) { old.replaceWith(fresh); return; }
    box._glPlotLoading = true;
    fresh.style.opacity = '0';
    old.after(fresh);
    let waiting = pictures.length;
    const loaded = () => {
        if (--waiting) return;
        fresh.style.opacity = '';
        old.remove();
        box._glPlotLoading = false;
        const next = box._glPlotNext;
        box._glPlotNext = null;
        if (next) { box._glPlotKey = null; livePlot(box, next); }
    };
    pictures.forEach(p => {
        p.addEventListener('load', loaded, { once: true });
        p.addEventListener('error', loaded, { once: true });
    });
}

// drawn again with liveUpdate (core/liveEngine.js), after the values shown
registerLive((root, vars) => within(root, '[data-gl-plot]').forEach(box => livePlot(box, vars)));
