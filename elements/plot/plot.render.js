// ============================================================
// elements/plot/plot.render.js — Drawing a plot: what the engine draws
// (core/liveEngine.js; matplotlib scripts: core/mplEngine.js) with its
// data attached, and the axis labels and legend as Markdown on top.
// Only the render context (core/draw.js).
// ============================================================

import { escapeHtml } from '../../core/draw.js';
import { LANGUAGES, PALETTE } from '../../core/liveEngine.js';
import { parseLayers, plotSvg, plotLayout, autoRanges, legendStyle, expandPlot, shownLayers } from './plot.live.js';
import './plot.mpl.js'; // lang:matplotlib (registers itself)

const DATA_KINDS = new Set(['points', 'line', 'hist', 'bar']);
const MAX_EMBEDDED_ROWS = 20000; // histograms and bars (their own columns only); lines and points are thinned per pixel

/** A column's index in a table (a header name or a number from 1), or -1. */
function colIndex(table, which, fallback) {
    if (which === undefined || which === '') return fallback;
    const s = String(which).trim();
    if (/^\d+$/.test(s)) return Number(s) - 1;
    return (table.header || []).findIndex(h => String(h).trim() === s);
}

/**
 * The rows a plot keeps of a data file: as few as draw the same picture.
 * A line: in each pixel column (across `pixels`), its first, lowest,
 * highest and last point, in order. Points: one per pixel cell. Every
 * layer: only the columns it uses (all of them when one is picked by a
 * variable). Long-format files (group:) keep their groups apart.
 */
export function thinTable(layer, t, pixels) {
    let rows = t.rows || [];
    let header = t.header;
    const picked = ['x', 'y', 'yerr', 'column'].some(k => String(layer[k] ?? '').trim().startsWith('='));
    const used = [layer.x, layer.y, layer.yerr, layer.column, layer.group].filter(v => v !== undefined && v !== '' && !String(v).trim().startsWith('='));
    // only the columns used (named ones; with defaults, the first few): smaller files, same drawing
    // (only when every column it uses is named in the header: numbers, or defaults, would shift)
    const named = (v) => v !== undefined && v !== '' && !/^\d+$/.test(String(v).trim()) && colIndex(t, v, -1) >= 0;
    const given = layer.kind === 'hist' ? named(layer.column) : named(layer.x) && named(layer.y);
    if (!picked && header && given && used.every(named)) {
        const keep = [...new Set(used.map(u => colIndex(t, u, -1)))].sort((a, b) => a - b);
        rows = rows.map(r => keep.map(k => r[k]));
        header = keep.map(k => header[k]);
    }
    const table = { header, rows };
    if ((layer.kind === 'line' || layer.kind === 'points') && rows.length > 4 * pixels && !picked) {
        const xi = colIndex(table, layer.x, 0);
        const yi = colIndex(table, layer.y, rows[0] && rows[0].length > 1 ? 1 : 0);
        const gi = layer.group ? colIndex(table, layer.group, -1) : -1;
        const nums = (k) => rows.map(r => Number(r[k]));
        const xs = rows[0] && rows[0].length > 1 ? nums(xi) : rows.map((_, i) => i + 1);
        const ys = nums(yi);
        const range = (v) => { let lo = Infinity, hi = -Infinity; v.forEach(a => { if (Number.isFinite(a)) { if (a < lo) lo = a; if (a > hi) hi = a; } }); return [lo, hi === lo ? lo + 1 : hi]; };
        const [x0, x1] = range(xs);
        const [y0, y1] = range(ys);
        const keep = new Set();
        const buckets = new Map();
        rows.forEach((r, i) => {
            if (!Number.isFinite(xs[i]) || !Number.isFinite(ys[i])) return;
            const cell = (v, lo, hi) => Math.min(pixels - 1, Math.floor((v - lo) / (hi - lo) * pixels));
            const bx = cell(xs[i], x0, x1);
            const g = gi >= 0 ? String(r[gi]) : '';
            if (layer.kind === 'points') {
                const key = `${g}|${bx}|${cell(ys[i], y0, y1)}`;
                if (!buckets.has(key)) { buckets.set(key, i); keep.add(i); }
                return;
            }
            const key = `${g}|${bx}`;
            const b = buckets.get(key);
            if (!b) buckets.set(key, { first: i, last: i, lo: i, hi: i });
            else {
                b.last = i;
                if (ys[i] < ys[b.lo]) b.lo = i;
                if (ys[i] > ys[b.hi]) b.hi = i;
            }
        });
        if (layer.kind === 'line') buckets.forEach(b => { keep.add(b.first); keep.add(b.lo); keep.add(b.hi); keep.add(b.last); });
        table.rows = rows.filter((_, i) => keep.has(i));
        table.thinned = rows.length;
    } else if (rows.length > MAX_EMBEDDED_ROWS) {
        const step = rows.length / MAX_EMBEDDED_ROWS;
        table.rows = Array.from({ length: MAX_EMBEDDED_ROWS }, (_, k) => rows[Math.floor(k * step)]);
    }
    return table;
}

/** What the engine draws: the element's settings, colours resolved, data attached, ranges found once. */
export function plotSpec(el, rx) {
    const script = el.lang === 'matplotlib';
    const lang = script ? 'matplotlib' : LANGUAGES.includes(el.lang) ? el.lang : 'python';
    const layers = script ? [] : parseLayers(el.code || '', lang).map((l, i) => {
        const layer = { ...l, lang: LANGUAGES.includes(l.lang) ? l.lang : lang };
        if (l.color) layer.color = rx.color(l.color) || l.color;
        else if (!['heatmap'].includes(l.kind) && !l.group) layer.color = PALETTE[i % PALETTE.length]; // groups: a colour each
        if (DATA_KINDS.has(l.kind) && l.data) {
            const t = rx.data(l.data);
            if (t && t.error) layer.tableError = t.error;
            else if (t) {
                const thin = thinTable(layer, t, Math.max(200, Math.round(Number(el.width) || 1000)));
                layer.table = { header: thin.header, rows: thin.rows };
            }
        }
        return layer;
    });
    const spec = {
        width: el.width, height: el.height, xmin: el.xmin, xmax: el.xmax, ymin: el.ymin, ymax: el.ymax,
        xscale: el.xscale === 'log' ? 'log' : '', yscale: el.yscale === 'log' ? 'log' : '',
        xticks: el.xticks === 'pi' ? 'pi' : '', yticks: el.yticks === 'pi' ? 'pi' : '', aspect: el.aspect === 'equal' ? 'equal' : '',
        axes: ['none', 'zero'].includes(el.axes) ? el.axes : '',
        grid: el.grid === 'no' ? 'no' : 'yes', samples: el.samples, lang, layers,
        fontSize: Number(el.fontSize) || 24, fontFamily: rx.font(el.fontFamily), color: rx.color(el.fontColor) || el.fontColor || '#0f172a',
        xlabel: el.xlabel || '', ylabel: el.ylabel || '',
    };
    // a matplotlib script: read again with the values at every drawing (core/mplEngine.js)
    if (script) spec.script = String(el.code || '');
    // ranges from the layers at the starting values: they stay put while sliders move;
    // not when a column is picked by a variable (another column: the axes fit it)
    const pickedColumn = layers.some(l => DATA_KINDS.has(l.kind) && ['x', 'y', 'yerr', 'column'].some(k => String(l[k] ?? '').trim().startsWith('=')));
    if (!pickedColumn) spec.auto = autoRanges(spec, rx.startVars());
    return spec;
}

/** Axis labels and the legend: HTML on top of the drawing (Markdown and math, like any text). */
function overlays(el, spec0, rx) {
    const spec = expandPlot(spec0, rx.startVars());
    const L = plotLayout(spec);
    const fs = L.fs;
    const font = `font-size:${fs}px; font-family:${escapeHtml(spec.fontFamily)}; color:${escapeHtml(spec.color)};`;
    // the labels' and title's text style (labelStyle:name), over the plot's font
    const look = el.labelStyle && rx.wordStyle ? escapeHtml(rx.wordStyle(el.labelStyle)) + ';' : '';
    const md = (text) => rx.markdownHtml(text);
    let html = '';
    if (spec.xlabel) {
        html += `<div class="gl-plot-label" style="position:absolute; left:${L.left}px; width:${L.w}px; bottom:${fs * 0.15}px; text-align:center; ${font}${look}">${md(spec.xlabel)}</div>`;
    }
    if (spec.ylabel) {
        html += `<div class="gl-plot-label" style="position:absolute; left:${fs * 0.2}px; top:${L.top + L.h / 2}px; width:${L.h}px; transform:translate(-50%, -50%) rotate(-90deg) translateY(${fs * 0.7}px); transform-origin:center; text-align:center; ${font}${look}">${md(spec.ylabel)}</div>`;
    }
    // every labelled layer has a row; the ones not shown now (a "visible when") are hidden, and follow the values (liveUpdate)
    const shown = shownLayers(spec, rx.startVars());
    const labelled = spec.layers.map((l, i) => ({ ...l, index: i })).filter(l => l.label && l.hidden !== 'yes' && !['vline', 'hline', 'point', 'text'].includes(l.kind));
    if (spec.title) {
        html += `<div class="gl-plot-title" style="position:absolute; left:${L.left}px; width:${L.w}px; top:${fs * 0.2}px; text-align:center; ${font} font-size:${fs * 1.1}px;${look}">${md(spec.title)}</div>`;
    }
    // a script shows a legend when it calls legend(); layers unless the panel says no
    if (labelled.length && (spec0.script !== undefined ? spec.legend === 'yes' : el.legend !== 'no')) {
        const rows = labelled.map(l => {
            const w = Number(l.width) || 3;
            const c = escapeHtml(l.color || spec.color);
            const style = legendStyle(l.kind);
            const dash = l.dash === 'dashed' ? `${w * 3} ${w * 2}` : l.dash === 'dotted' ? `${w} ${w * 1.6}` : '';
            const swatch = style === 'line'
                ? `<line x1="0" y1="${fs * 0.3}" x2="${fs * 1.6}" y2="${fs * 0.3}" stroke="${c}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`
                : style === 'dot' ? `<circle cx="${fs * 0.8}" cy="${fs * 0.3}" r="${fs * 0.22}" fill="${c}"/>`
                    : `<rect x="${fs * 0.2}" y="0" width="${fs * 1.2}" height="${fs * 0.6}" fill="${c}" fill-opacity="${Number(l.opacity) || (l.kind === 'fill' ? 0.3 : 0.6)}"/>`;
            return `<div data-gl-legend-layer="${l.index}" style="display:${shown[l.index] === false ? 'none' : 'flex'}; align-items:center; gap:${fs * 0.4}px;"><svg width="${fs * 1.6}" height="${fs * 0.6}">${swatch}</svg><span>${md(l.label).replace(/^\s*<p>([\s\S]*)<\/p>\s*$/, '$1')}</span></div>`;
        }).join('');
        const none = labelled.every(l => shown[l.index] === false);
        html += `<div class="gl-plot-legend" style="${none ? 'display:none; ' : ''}position:absolute; right:${L.right + fs * 0.5}px; top:${L.top + fs * 0.4}px; padding:${fs * 0.2}px ${fs * 0.4}px; background:rgba(255,255,255,0.75); border-radius:${fs * 0.2}px; ${font} font-size:${fs * 0.8}px;">${rows}</div>`;
    }
    return html;
}

/**
 * The spec an exported file carries: no path of the computer it was made
 * on. A layer's rows are in it (table), so its file's original is dropped
 * and its file named only (a file not read still says which).
 */
function withoutPaths(spec) {
    return {
        ...spec,
        layers: (spec.layers || []).map(l => {
            const { original, ...rest } = l;
            return rest.data ? { ...rest, data: String(rest.data).replace(/^.*[\\/]/, '') } : rest;
        }),
    };
}

function markup(el, spec, vars, rx) {
    return `${plotSvg(spec, vars)}${overlays(el, spec, rx)}`;
}

export const PlotRender = {
    className: 'element-plot', // the box's class (text-styles.css)
    renderDom(domEl, el, { rx }) {
        domEl.style.overflow = 'visible';
        const inner = document.createElement('div');
        inner.className = 'gl-plot';
        inner.style.cssText = 'position:absolute; inset:0; pointer-events:none;';
        const spec = plotSpec(el, rx);
        inner.setAttribute('data-gl-plot', JSON.stringify(spec));
        inner.innerHTML = markup(el, spec, rx.vars(), rx);
        domEl.appendChild(inner);
    },

    exportInner(el, { rx }) {
        const spec = plotSpec(el, rx);
        return `<div class="gl-plot" data-gl-plot="${escapeHtml(JSON.stringify(withoutPaths(spec)))}" style="position:absolute; inset:0;">${markup(el, spec, rx.vars(), rx)}</div>`;
    },
};
