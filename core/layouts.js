// ============================================================
// core/layouts.js — Glue and layouts (docs/layouts.md).
//
// A GLUE is a box that arranges the objects hanging from it, in order,
// one after the other in its direction:
//
//   .glue id:20 name:body x:96 y:220 width:1728 height:780 dir:right gap:40
//   .text id:21 on:body          ← hangs from it: no x / y written
//   .figure id:22 on:body
//
//   dir    down | right            the order's direction
//   align  start | center | end    across it (left / center / right going down,
//                                  top / center / bottom going right)
//   pack   start | center | end | spread   along it
//   gap    pixels between objects
//   fit    none | fill             none: they keep their own size (written in the
//                                  file); fill: sized by the glue (its width going
//                                  down, its height going right; shrunk together
//                                  when too long) — their size isn't written
//   wrap   yes: rows / columns (a grid)
//   accepts what new objects it takes first (text, media, input, any…)
//
// A glue can hang from another glue (on:), so rows of columns are glues
// in a glue. A LAYOUT is a named set of glues, in percent of the slide
// (formulas of the layout's parameters allowed), used by a slide by
// reference (layout:text-figure split:40): its glues are on every slide
// using it, not copied. A slide's objects hang from its own glues, its
// layout's or its master's, by name (or id).
//
// Positions are computed when slides are drawn (applyLayouts, before
// formulas: a formula on x still wins) and are not saved.
// ============================================================

import { state } from './state.js';
import { compileFormula } from './liveEngine.js';
import { ElementRegistry } from './registry.js';
import { renderMarkdownAndKatex } from './render.js';
import { inheritedValue } from './defaults.js';
import { fontStack } from './fonts.js';
import { GLUE_DEFAULTS, sizesMembers, parseLayouts, serializeLayout, findGlue, glueRef, sizedByGlue as sizedByGlueIn, FLOW_ROOT, FLOW_DEFAULTS, isFlow, paddingOf, ownSize } from './gl/glue.js';
import { parseGlParamLine, setLayoutLookup } from './gl/glformat.js';
import { getDocType } from './gl/doctypes.js';

// reading and writing layouts and glue (pure): core/gl/glue.js
export { GLUE_DEFAULTS, sizesMembers, parseLayouts, serializeLayout, findGlue, glueRef, FLOW_ROOT, isFlow };

// what a glue's `accepts` names: element types, or groups of them
const KIND_GROUPS = {
    text: ['text', 'columns'],
    media: ['figure', 'plot', 'table', 'macro', 'group', 'shape', 'path'],
    figure: ['figure'], plot: ['plot'], table: ['table'],
    input: ['slider', 'checkbox', 'numberbox', 'textbox', 'choice', 'colorkey'],
    any: null,
};

/** The app's own layouts: a file shipped with it, read at start (loadDefaultLayouts). */
export const DEFAULT_LAYOUTS_FILE = 'layouts/default.gl';
/** The user's layouts, for every project: layouts.gl in their settings folder (backend/user_settings.py). */
export const USER_LAYOUTS = '~/layouts.gl';

// ---------- the layouts known ----------

const parser = parseGlParamLine;
let builtins = [];     // layouts/default.gl
let defaultText = '';  // its text (to copy from)
let userLayouts = [];  // ~/layouts.gl: the user's, for every project


/** Reads the app's layouts (layouts/default.gl) and the user's (their settings folder). */
export async function loadLayoutLibraries(api = null) {
    try {
        const res = await fetch(DEFAULT_LAYOUTS_FILE, { cache: 'no-store' });
        if (res.ok) {
            defaultText = await res.text();
            builtins = parseLayouts(defaultText, 'builtin', parser);
        }
    } catch (e) {
        console.error(`Could not read ${DEFAULT_LAYOUTS_FILE}:`, e);
    }
    if (api && api.get_user_layouts) {
        try {
            const r = await api.get_user_layouts();
            if (r && r.success) userLayouts = parseLayouts(r.text || '', 'user', parser);
        } catch (e) {
            console.error('Could not read your layouts:', e);
        }
    }
}

/** The text of layouts/default.gl (as shipped). */
export const defaultLayoutsText = () => defaultText;

/** The user's layouts (for every project). */
export const getUserLayouts = () => userLayouts;
export function setUserLayouts(list) {
    userLayouts = (list || []).map(l => ({ ...l, source: 'user' }));
}

/** Every layout: the app's, then the user's, then the project's (layouts.gl, the project file); later ones win by name. */
export function allLayouts(p = state) {
    const byName = new Map(builtins.map(l => [l.name, l]));
    userLayouts.forEach(l => byName.set(l.name, l));
    (p.layouts || []).forEach(l => byName.set(l.name, l));
    return [...byName.values()];
}

/** Where a layout comes from: 'builtin' (the app), 'user' (all my projects), or the project's file. */
export const layoutOrigin = (l) => (!l ? null : l.source === 'builtin' ? 'builtin' : l.source === 'user' ? 'user' : 'project');

export function getLayout(name, p = state) {
    return allLayouts(p).find(l => l.name === name) || null;
}
// writing a slide asks which layout it names: every layout known here
setLayoutLookup((name) => getLayout(name));

/** Does `el` take its size from its glue (core/gl/glue.js), with every layout known here? */
export function sizedByGlue(el, slide, masters = [], p = state) {
    return sizedByGlueIn(el, slide, masters, (name) => getLayout(name, p));
}

/** The layouts a master offers first (its layouts:a,b,c), then the others. */
export function layoutsFor(masterName) {
    const all = allLayouts();
    const master = (state.masters || []).find(m => m.name === masterName) || (state.masters || [])[0];
    const offered = master && master.layouts ? String(master.layouts).split(',').map(s => s.trim()).filter(Boolean) : null;
    if (!offered) return { offered: all, others: [] };
    return { offered: offered.map(n => all.find(l => l.name === n)).filter(Boolean), others: all.filter(l => !offered.includes(l.name)) };
}

/** The layout's parameters for a slide: its defaults, then the slide's own (split:40). */
export function paramsFor(slide, layout) {
    const out = { ...(layout.params || {}) };
    Object.entries(slide.layoutParams || {}).forEach(([k, v]) => { if (Number.isFinite(Number(v))) out[k] = Number(v); });
    return out;
}

/** A layout glue's box in slide pixels (percent of the slide, formulas of the parameters). */
export function layoutBox(spec, params, W = state.slideWidth, H = state.slideHeight) {
    const value = (v) => {
        if (typeof v === 'number') return v;
        const src = String(v).trim().replace(/^=\s*/, '');
        const f = compileFormula(src, 'python');
        if (f.error) return 0;
        try { return Number(f.exec(Object.assign(Object.create(null), params))) || 0; } catch (e) { return 0; }
    };
    return { x: value(spec.x) / 100 * W, y: value(spec.y) / 100 * H, width: value(spec.width) / 100 * W, height: value(spec.height) / 100 * H };
}

// ---------- the glues of a slide ----------

const layoutGlueCache = new WeakMap(); // slide → its layout's glues (the same objects from draw to draw)

/** The master a slide shows (null for a master, or master:none). */
export function masterOf(slide, p = state) {
    if (!slide || !(p.slides || []).includes(slide) || slide.master === 'none') return null;
    const list = p.masters || [];
    return (slide.master && list.find(m => m.name === slide.master)) || list[0] || null;
}

/** The glues of a slide's layout (virtual: { type:'glue', name, …, layout: true }), boxes worked out. */
export function layoutGlues(slide, p = state) {
    const layout = slide && slide.layout ? getLayout(slide.layout, p) : null;
    if (!layout) return [];
    const params = paramsFor(slide, layout);
    const kept = layoutGlueCache.get(slide) || [];
    const scale = p.slideWidth / 1920;
    const glues = layout.glues.map(spec => {
        const box = spec.on ? { x: 0, y: 0, width: 0, height: 0 } : layoutBox(spec, params, p.slideWidth, p.slideHeight);
        const prev = kept.find(g => g.name === spec.name && g.layoutName === layout.name);
        return Object.assign(prev || {}, { ...GLUE_DEFAULTS, ...spec, ...box, gap: Number(spec.gap ?? GLUE_DEFAULTS.gap) * scale, type: 'glue', layout: true, layoutName: layout.name });
    });
    layoutGlueCache.set(slide, glues);
    return glues;
}

/** The glue elements of a slide's master. */
export function masterGlues(slide, p = state) {
    const m = masterOf(slide, p);
    return m ? (m.elements || []).filter(el => el.type === 'glue') : [];
}

const flowCache = new WeakMap(); // slide → its flow (the same object from draw to draw)

/** The slide's flow settings: the project's .flow, else its theme's, else the document type's (scaled to the slide). */
export function flowSettings(p = state) {
    const own = (p.defaults && p.defaults.flow) || (p.theme && p.theme.defaults && p.theme.defaults.flow) || null;
    if (own) return { ...own };
    // the document type's (a slide's leaves room for the master's title), in 1920-wide slide pixels
    const type = getDocType(p.docType);
    const d = (type && type.flow) || FLOW_DEFAULTS;
    const k = d.scaled ? (p.slideWidth || 1920) / 1920 : 1;
    const pad = paddingOf(d.padding, k);
    return { align: d.align || 'start', padding: `${pad.t} ${pad.r} ${pad.b} ${pad.l}`, gap: (Number(d.gap) || 0) * k };
}

/**
 * The slide's flow (docs/flow.md): what objects with no position hang
 * from (on:@flow), a column filling the slide less the theme's padding.
 * Virtual (not one of the slide's objects); a container named body
 * takes its place (findGlue).
 */
export function flowRootOf(slide, p = state) {
    const g = flowCache.get(slide) || { type: 'glue', name: FLOW_ROOT, flowRoot: true, size: 'content', dir: 'down' };
    flowCache.set(slide, g);
    if (slide._flow) {
        // a flowing component's parts (layoutComponent): its own gap and padding, as wide as it is, as tall as they are
        Object.keys(g).forEach(k => { if (!['type', 'name', 'flowRoot', 'size', 'dir'].includes(k)) delete g[k]; });
        return Object.assign(g, { align: 'start', ...slide._flow, dir: 'down', x: 0, y: 0, height: 0, grows: true });
    }
    const set = flowSettings(p);
    Object.keys(g).forEach(k => { if (!['type', 'name', 'flowRoot', 'size', 'dir'].includes(k)) delete g[k]; });
    Object.assign(g, { align: 'start', ...set, dir: 'down', x: 0, y: 0, width: p.slideWidth || 1920, height: p.slideHeight || 1080 });
    const type = getDocType(p.docType);
    if (type && type.flow && type.flow.grows) g.grows = true; // a page: as tall as its content
    return g;
}

/** The glues a slide's objects can hang from: its own glue elements, its layout's, its master's (and its flow). */
export function gluesOf(slide, p = state) {
    if (!slide) return [];
    if (slide._flow) return [...(slide.elements || []).filter(el => el.type === 'glue'), flowRootOf(slide, p)]; // a component's parts
    const list = [...(slide.elements || []).filter(el => el.type === 'glue'), ...layoutGlues(slide, p), ...masterGlues(slide, p)];
    if (!list.some(g => g.name === 'body')) list.push(flowRootOf(slide, p));
    return list;
}

// ---------- arranging ----------

/** Does glue `g` take element `el` first (its accepts)? */
export function accepts(g, el) {
    const list = String(g.accepts || 'any').split(',').map(s => s.trim()).filter(Boolean);
    return list.some(a => {
        const group = KIND_GROUPS[a];
        if (a === 'any' || group === null) return true;
        return group ? group.includes(el.type) : a === el.type;
    });
}

export const FLOW = new Set(['text', 'columns', 'table']); // as tall as their words, as wide as they are given
export const KEEPS_RATIO = new Set(['figure', 'plot', 'shape', 'path', 'macro', 'group']);

/** How tall a text is in a box this wide: measured as drawn (Markdown, math, its font), else estimated. */
export function textHeight(el, width, p = state) {
    const fs = Number(el.fontSize) || Number(inheritedValue(el, 'fontSize', p)) || 32;
    if (el.type === 'text') {
        const h = measuredHeight(el, width, fs, p);
        if (h) return h;
    }
    const text = String(el.content || el.text || '').replace(/[*_`#>$\\{}]/g, '');
    const perLine = Math.max(8, Math.floor(width / (fs * 0.52)));
    const lines = text.split('\n').reduce((n, p) => n + Math.max(1, Math.ceil(p.length / perLine)), 0);
    return Math.ceil(lines * fs * 1.35 + fs * 0.6);
}

// Texts measured off-screen, drawn like the canvas draws them (text-styles.css), by
// what changes their height; kept (per project), since slides are laid out on every redraw.
const measuredBy = new WeakMap();
let measureBox = null;
function measuredHeight(el, width, fs, p) {
    if (typeof document === 'undefined' || !document.body) return 0;
    const family = inheritedValue(el, 'fontFamily', p) || 'sans-serif';
    // the headings' sizes too (.markdown, core/markdownStyle.js)
    const md = p.markdown || (p.theme && p.theme.markdown) ? JSON.stringify([p.markdown, p.theme && p.theme.markdown]) : '';
    const key = `${Math.round(width)}|${fs}|${family}|${md}|${el.content || ''}`;
    if (!measuredBy.has(p)) measuredBy.set(p, new Map());
    const measured = measuredBy.get(p);
    if (measured.has(key)) return measured.get(key);
    try {
        if (!measureBox) {
            measureBox = document.createElement('div');
            measureBox.setAttribute('aria-hidden', 'true');
            measureBox.style.cssText = 'position:absolute; left:-10000px; top:0; visibility:hidden; pointer-events:none;';
            document.body.appendChild(measureBox);
        }
        const div = document.createElement('div');
        div.className = 'element-text align-left';
        div.style.cssText = `box-sizing:border-box; width:${Math.max(20, width)}px; font-size:${fs}px; font-family:${fontStack(family)};`;
        measureBox.appendChild(div);
        renderMarkdownAndKatex(div, el.content || '', p);
        const h = Math.ceil(div.scrollHeight) + 4;
        div.remove();
        if (measured.size > 2000) measured.clear();
        measured.set(key, h);
        return h;
    } catch {
        return 0;
    }
}

// ---------- components that flow (docs/flow.md, step 2) ----------
// core/macros.js resolves an instance (its definition, its parts with the
// values in place): set here, as macros.js imports this module.
// (kept on the function: macros.js may set it before this module has run, in a cycle of imports)
export function setComponentResolver(fn) {
    setComponentResolver.fn = fn;
}
const resolveParts = (el, p) => (setComponentResolver.fn ? setComponentResolver.fn(el, p) : null);

/** Is `el` an instance of a component that flows (.function {talk} flow)? Its definition, else null. */
export function flowComponentOf(el, p = state) {
    if (!el || (el.type !== 'macro' && el.type !== 'query')) return null; // a query: its records laid out the same way (core/query.js)
    const r = resolveParts(el, p);
    return r && r.macro && r.macro.flow ? r : null;
}

/**
 * Lays out a flowing component's parts `children` (in place: x, y, width,
 * height inside the instance) for width `width`. Returns its height.
 */
const layingOut = new Set(); // the components being laid out, one inside the other
export function layoutComponent(macro, children, width, p = state) {
    const pad = paddingOf(macro.padding);
    // a component holding itself (directly, through another, or through a query of its kind): not laid out
    // again inside itself (it would never end); drawn, it says "Component loop" (core/macros.js)
    const key = macro.name || macro;
    if (layingOut.has(key)) return Math.max(40, pad.t + pad.b, Number(macro.minHeight) || 0);
    layingOut.add(key);
    try {
        return layoutParts(macro, children, width, p, pad);
    } finally {
        layingOut.delete(key);
    }
}

function layoutParts(macro, children, width, p, pad) {
    const pseudo = { elements: children, _flow: { padding: macro.padding || 0, gap: macro.gap !== undefined ? Number(macro.gap) : 12, width: Math.max(20, width), component: true } };
    const root = flowRootOf(pseudo, p); // the same object layoutSlide lays out (asked again later, it would start again)
    layoutSlide(pseudo, p);
    // containers left with nothing in them (their parts hidden): not drawn
    const named = new Map(children.filter(c => c.type === 'glue').map(c => [c.name, c]));
    let changed = true;
    while (changed) {
        changed = false;
        named.forEach((g, name) => {
            if (g._skip || !isFlow(g) || Number(g.minHeight) > 0) return;
            if (!children.some(c => c.on === name && !c._skip)) { g._skip = true; changed = true; }
        });
    }
    const free = children.filter(c => !c.on).reduce((b, c) => Math.max(b, (Number(c.y) || 0) + (Number(c.height) || 0)), 0);
    return Math.max(Math.round(root.height || 0), Math.round(free), pad.t + pad.b, Number(macro.minHeight) || 0);
}

// a picture's own proportions, once read (elements/figure/figure.js sets it)
let naturalRatio = () => 0;
export function setNaturalRatio(fn) {
    naturalRatio = fn;
}

/** Its proportions (width ÷ height): a picture's own, else as written (ratio:), else as it was last drawn. */
const aspect = (el) => {
    const n = Number(naturalRatio(el)) || 0;
    if (n > 0) return n;
    return Number(el.ratio) > 0 ? Number(el.ratio) : Number(el.width) > 0 && Number(el.height) > 0 ? el.width / el.height : 4 / 3;
};

const setBox = (el, b) => {
    el.x = Math.round(b.x);
    el.y = Math.round(b.y);
    el.width = Math.max(4, Math.round(b.width));
    el.height = Math.max(4, Math.round(b.height));
};

/** How tall a container or a component that flows is, this wide (in a fixed glue). */
function flowingHeight(el, width, p) {
    const comp = flowComponentOf(el, p);
    if (comp) { el._flowComp = true; return layoutComponent(comp.macro, comp.children, width, p); }
    return contentHeight(flowCtx, el, width);
}

/** Puts the members of glue `g` in it, in order. */
export function arrange(g, members, p = state) {
    if (!members.length) return;
    const down = (g.dir || 'down') !== 'right';
    // along (A) and across (C): one piece of code for both directions
    const A = down ? { pos: 'y', size: 'height' } : { pos: 'x', size: 'width' };
    const C = down ? { pos: 'x', size: 'width' } : { pos: 'y', size: 'height' };
    const length = Math.max(0, Number(g[A.size]) || 0);
    const cross = Math.max(0, Number(g[C.size]) || 0);
    const gap = Number.isFinite(Number(g.gap)) ? Number(g.gap) : GLUE_DEFAULTS.gap;
    const fill = sizesMembers(g);
    const align = g.align || GLUE_DEFAULTS.align;
    const pack = g.pack || GLUE_DEFAULTS.pack;
    if (fill) members.forEach(el => { if (KEEPS_RATIO.has(el.type) && !flowComponentOf(el, p) && !(Number(el.ratio) > 0)) el.ratio = Math.round(aspect(el) * 1000) / 1000; });

    // a grid: equal cells; filled, each object as big as fits in its own, else its own size, centred
    if (g.wrap === 'yes' && members.length > 1) {
        const n = members.length;
        const cols = Math.ceil(Math.sqrt(n));
        const rows = Math.ceil(n / cols);
        const cellW = (Number(g.width) - gap * (cols - 1)) / cols;
        const cellH = (Number(g.height) - gap * (rows - 1)) / rows;
        members.forEach((el, i) => {
            const r = down ? i % rows : Math.floor(i / cols);
            const c = down ? Math.floor(i / rows) : i % cols;
            placeIn(el, { x: g.x + c * (cellW + gap), y: g.y + r * (cellH + gap), width: cellW, height: cellH }, fill);
        });
        return;
    }

    // each one's size: [along, across, kind]
    const sizes = members.map(el => {
        const own = [Number(el[A.size]) || 100, Number(el[C.size]) || 100];
        // its own size: the glue only places it (one with no size of its own takes the glue's)
        if (!fill && Number(el.width) > 0 && Number(el.height) > 0) return [own[0], own[1], 'own'];
        if (flowCtx && (isFlow(el) || flowComponentOf(el, p))) {
            if (down) return [flowingHeight(el, cross, p), cross, 'flow'];
            return [null, null, 'flow'];
        }
        if (FLOW.has(el.type)) {
            if (down) return [textHeight(el, cross, p), cross, 'flow'];
            return [null, null, 'flow']; // a text in a row: a share of what the others leave (below)
        }
        if (KEEPS_RATIO.has(el.type)) {
            const r = aspect(el); // width / height
            let c = cross;
            const alongOf = (cc) => (down ? cc / r : cc * r);
            if (members.length === 1 && length > 0 && alongOf(c) > length) c = down ? length * r : length / r;
            return [alongOf(c), c, 'ratio'];
        }
        return [own[0], cross, 'rigid'];
    });
    // texts in a row: an equal share of the length the others leave
    const flowN = sizes.filter(s => s[0] === null).length;
    if (flowN) {
        const fixed = sizes.reduce((t, s) => t + (s[0] === null ? 0 : s[0]), 0);
        const share = Math.max(40, (length - fixed - gap * (members.length - 1)) / flowN);
        sizes.forEach((s, i) => {
            if (s[0] !== null) return;
            s[0] = share; s[1] = Math.min(cross, flowCtx && (isFlow(members[i]) || flowComponentOf(members[i], p)) ? flowingHeight(members[i], share, p) : textHeight(members[i], share, p));
        });
    }
    // filled and too long: shrink them together
    const sum = sizes.reduce((t, s) => t + s[0], 0);
    const room = length - gap * (members.length - 1);
    if (fill && sum > room && length > 0) {
        const k = Math.max(0.05, room / sum);
        sizes.forEach(s => { s[0] *= k; if (s[2] === 'ratio') s[1] *= k; });
    }
    const used = sizes.reduce((t, s) => t + s[0], 0) + gap * (members.length - 1);
    const free = Math.max(0, length - used);
    let at = g[A.pos] + (pack === 'center' || (pack === 'spread' && members.length === 1) ? free / 2 : pack === 'end' ? free : 0);
    const step = pack === 'spread' && members.length > 1 ? gap + free / (members.length - 1) : gap;
    members.forEach((el, i) => {
        const [a, c, kind] = sizes[i];
        const cpos = align === 'end' ? g[C.pos] + cross - c : align === 'center' ? g[C.pos] + (cross - c) / 2 : g[C.pos];
        if (kind === 'own') {
            // only moved (its size is its own, as written)
            el[A.pos] = Math.round(at);
            el[C.pos] = Math.round(cpos);
        } else setBox(el, { [A.pos]: at, [A.size]: a, [C.pos]: cpos, [C.size]: c });
        at += a + step;
    });
}

/** Puts one object in a cell (a grid): filled, a text fills it and a figure is as big as fits; else its own size; centred. */
function placeIn(el, cell, fill) {
    if (!fill) {
        el.x = Math.round(cell.x + (cell.width - Number(el.width)) / 2);
        el.y = Math.round(cell.y + (cell.height - Number(el.height)) / 2);
    } else if (KEEPS_RATIO.has(el.type)) {
        const r = aspect(el);
        let w = cell.width;
        let h = w / r;
        if (h > cell.height) { h = cell.height; w = h * r; }
        setBox(el, { x: cell.x + (cell.width - w) / 2, y: cell.y + (cell.height - h) / 2, width: w, height: h });
    } else setBox(el, cell);
}

// ---------- flow containers (docs/flow.md) ----------
// A container is as big as its content: its height for a width is worked
// out first (contentHeight, recursively, texts measured), then each
// container places its children in its box (placeFlow), from the top down.

let flowCtx = null; // while a slide is laid out: { members, p, sizes }

const gapOf = (g) => (Number.isFinite(Number(g.gap)) && g.gap !== '' ? Number(g.gap) : GLUE_DEFAULTS.gap);
const modeOf = (g) => (g.wrap === 'yes' ? 'grid' : g.dir === 'right' ? 'row' : 'column');
const alignOf = (g) => g.align || (modeOf(g) === 'column' ? 'start' : 'center');
const offset = (align, free) => (align === 'end' ? free : align === 'center' ? free / 2 : 0);
/** A grid's cells: its columns and rows (given, or worked out), and each object's [row, column] in its order (dir:right row after row, down column after column). */
export function gridCells(g, n) {
    const C0 = Math.round(Number(g.cols)) || 0, R0 = Math.round(Number(g.rows)) || 0;
    const cols = Math.max(1, C0 || (R0 ? Math.ceil(n / R0) : Math.ceil(Math.sqrt(Math.max(1, n)))));
    const rows = Math.max(1, R0 && C0 ? Math.max(R0, Math.ceil(n / cols)) : Math.ceil(n / cols));
    const down = g.dir === 'down';
    const cells = Array.from({ length: n }, (_, i) => (down ? [i % rows, Math.floor(i / rows)] : [Math.floor(i / cols), i % cols]));
    return { cols, rows, cells };
}

/** Does `el` bring its own width into a row (rather than sharing what is left)? */
function hasWidth(el) {
    if (ownSize(el, 'width')) return true;
    if (el.type === 'glue') return !isFlow(el);
    if (FLOW.has(el.type)) return false;
    if (el._flowComp) return false; // a component that flows: shares the row
    if (KEEPS_RATIO.has(el.type)) return ownSize(el, 'height');
    return true; // an input, a button…: its own size
}

/** How big `el` is in a container giving it width `avail`: { w, h }. */
function measure(ctx, el, avail) {
    let byW = ctx.sizes.get(el);
    if (!byW) ctx.sizes.set(el, byW = new Map());
    const key = Math.round(avail);
    if (byW.has(key)) return byW.get(key);
    const ownW = ownSize(el, 'width') && Number(el.width) > 0;
    const ownH = ownSize(el, 'height') && Number(el.height) > 0;
    let w, h;
    const comp = el.type === 'macro' || el.type === 'query' ? flowComponentOf(el, ctx.p) : null;
    if (comp) {
        // a component that flows: as wide as given, as tall as its parts
        el._flowComp = true;
        w = ownW ? Number(el.width) : avail;
        h = ownH ? Number(el.height) : layoutComponent(comp.macro, comp.children, w, ctx.p);
    } else if (el.type === 'glue' && isFlow(el)) {
        w = ownW ? Number(el.width) : avail;
        h = ownH ? Number(el.height) : Math.max(Number(el.minHeight) || 0, contentHeight(ctx, el, w));
    } else if (FLOW.has(el.type)) {
        w = ownW ? Number(el.width) : avail;
        h = ownH ? Number(el.height) : textHeight(el, w, ctx.p);
    } else if (KEEPS_RATIO.has(el.type) && !(ownW && ownH)) {
        const r = aspect(el);
        if (ownH) { h = Number(el.height); w = h * r; } else { w = ownW ? Number(el.width) : avail; h = w / r; }
    } else {
        w = Number(el.width) || 100;
        h = Number(el.height) || 100;
    }
    const out = { w: Math.max(4, w), h: Math.max(4, h) };
    byW.set(key, out);
    return out;
}

/** The widths of a row's children: their own, the others sharing what is left (a container by its share:, else equally). */
function rowWidths(ctx, kids, inner, gap) {
    const fixed = kids.map(k => (hasWidth(k) ? measure(ctx, k, inner).w : null));
    const shareOf = (k) => (k.type === 'glue' && Number(k.share) > 0 ? Number(k.share) : 1);
    const total = kids.reduce((t, k, i) => t + (fixed[i] === null ? shareOf(k) : 0), 0);
    const left = inner - fixed.reduce((t, w) => t + (w || 0), 0) - gap * Math.max(0, kids.length - 1);
    return fixed.map((w, i) => (w === null ? Math.max(40, left * shareOf(kids[i]) / total) : w));
}

/** A grid's column widths (its widths:"60,40": shares; else equal) and where each starts, inside width `inner`. */
export function gridColumns(g, cols, inner, gap) {
    const given = String(g.widths ?? '').split(',').map(Number);
    const shares = Array.from({ length: cols }, (_, c) => (given[c] > 0 ? given[c] : given.length >= cols ? 1 : (given.filter(v => v > 0).reduce((t, v) => t + v, 0) / Math.max(1, given.filter(v => v > 0).length)) || 1));
    const total = shares.reduce((t, v) => t + v, 0) || 1;
    const room = Math.max(4 * cols, inner - gap * (cols - 1));
    const ws = shares.map(v => Math.max(4, room * v / total));
    const xs = ws.map((_, c) => ws.slice(0, c).reduce((t, w) => t + w + gap, 0));
    return { ws, xs };
}

/** Each row's height in a grid (the tallest object in it). */
function gridRowHeights(ctx, kids, grid, ws) {
    const hs = Array(grid.rows).fill(0);
    kids.forEach((k, i) => { const [r, c] = grid.cells[i]; hs[r] = Math.max(hs[r], measure(ctx, k, ws[c]).h); });
    return hs;
}

/** How tall container `g` is, `width` wide: its children's heights, gaps and padding. */
/** What a container shows: in a component, a container with nothing in it (its parts hidden) takes no room. */
function kidsOf(ctx, g) {
    const kids = ctx.members.get(g) || [];
    return ctx.component ? kids.filter(k => !(k.type === 'glue' && isFlow(k) && !kidsOf(ctx, k).length && !(Number(k.minHeight) > 0))) : kids;
}

export function contentHeight(ctx, g, width) {
    const pad = paddingOf(g.padding);
    const inner = Math.max(0, width - pad.l - pad.r);
    const kids = kidsOf(ctx, g);
    const gap = gapOf(g);
    // empty: the height it has (as drawn), until something is in it
    if (!kids.length) return ctx.component ? 0 : Math.max(40, pad.t + pad.b);
    let body;
    const mode = modeOf(g);
    if (mode === 'row') {
        const ws = rowWidths(ctx, kids, inner, gap);
        body = Math.max(...kids.map((k, i) => measure(ctx, k, ws[i]).h));
    } else if (mode === 'grid') {
        const grid = gridCells(g, kids.length);
        const { ws } = gridColumns(g, grid.cols, inner, gap);
        const hs = gridRowHeights(ctx, kids, grid, ws);
        body = hs.reduce((t, h) => t + h, 0) + gap * (grid.rows - 1);
    } else {
        body = kids.reduce((t, k) => t + measure(ctx, k, inner).h, 0) + gap * (kids.length - 1);
    }
    return pad.t + body + pad.b;
}

/** Puts container `g`'s children in its box (already set), in order. */
function placeFlow(ctx, g, kids) {
    if (!kids.length) return;
    const pad = paddingOf(g.padding);
    const ix = Number(g.x) + pad.l;
    const iy = Number(g.y) + pad.t;
    const iw = Math.max(0, Number(g.width) - pad.l - pad.r);
    const ih = Math.max(0, Number(g.height) - pad.t - pad.b);
    const gap = gapOf(g);
    const align = alignOf(g);
    const pack = g.pack || 'start';
    const put = (el, x, y, m) => {
        if (KEEPS_RATIO.has(el.type) && Number(naturalRatio(el)) > 0) el.ratio = Math.round(Number(naturalRatio(el)) * 1000) / 1000;
        setBox(el, { x, y, width: m.w, height: m.h });
    };
    // along: where the first starts and the step after each (pack, when there is room left)
    const along = (used, room) => {
        const free = Math.max(0, room - used);
        const start = pack === 'center' || (pack === 'spread' && kids.length === 1) ? free / 2 : pack === 'end' ? free : 0;
        return { start, step: pack === 'spread' && kids.length > 1 ? gap + free / (kids.length - 1) : gap };
    };
    const mode = modeOf(g);
    if (mode === 'row') {
        const ws = rowWidths(ctx, kids, iw, gap);
        let ms = kids.map((k, i) => measure(ctx, k, ws[i]));
        const rowH = Math.max(ih, ...ms.map(m => m.h));
        // containers in a row as tall as the row (their backgrounds even, their own alignment inside)
        ms = ms.map((m, i) => (kids[i].type === 'glue' && isFlow(kids[i]) && !ownSize(kids[i], 'height') ? { w: m.w, h: rowH } : m));
        const { start, step } = along(ms.reduce((t, m) => t + m.w, 0) + gap * (kids.length - 1), iw);
        let x = ix + start;
        kids.forEach((k, i) => { put(k, x, iy + offset(align, rowH - ms[i].h), ms[i]); x += ms[i].w + step; });
    } else if (mode === 'grid') {
        const grid = gridCells(g, kids.length);
        const { ws, xs } = gridColumns(g, grid.cols, iw, gap);
        const hs = gridRowHeights(ctx, kids, grid, ws);
        const tops = hs.map((_, r) => iy + hs.slice(0, r).reduce((t, h) => t + h + gap, 0));
        kids.forEach((k, i) => {
            const [r, c] = grid.cells[i];
            const m = measure(ctx, k, ws[c]);
            put(k, ix + xs[c] + offset(align, ws[c] - m.w), tops[r], m);
        });
    } else {
        const ms = kids.map(k => measure(ctx, k, iw));
        const { start, step } = along(ms.reduce((t, m) => t + m.h, 0) + gap * (kids.length - 1), ih);
        let y = iy + start;
        kids.forEach((k, i) => { put(k, ix + offset(align, iw - ms[i].w), y, ms[i]); y += ms[i].h + step; });
    }
}

/** A container hanging from nothing: placed by hand (its x / y), as wide as written (else to the slide's edge), as tall as its content. */
function sizeTopFlow(ctx, g) {
    if (g.flowRoot) {
        if (g.grows) g.height = Math.max(Number(g.height) || 0, contentHeight(ctx, g, g.width));
        return;
    }
    const W = ctx.p.slideWidth || 1920;
    if (!(ownSize(g, 'width') && Number(g.width) > 0)) g.width = Math.max(40, W - (Number(g.x) || 0) - paddingOf(flowSettings(ctx.p).padding).r);
    if (!(ownSize(g, 'height') && Number(g.height) > 0)) g.height = Math.round(Math.max(Number(g.minHeight) || 0, contentHeight(ctx, g, g.width)));
    g.x = Math.round(Number(g.x) || 0);
    g.y = Math.round(Number(g.y) || 0);
    g.width = Math.round(g.width);
}

/**
 * Places what hangs from glues on one slide (or master): each glue's
 * members in order, glues hanging from glues after their own glue.
 * An object whose glue no longer exists becomes free, where it is.
 * A master's glue is arranged here with the slide's objects only (its
 * own were placed with the master).
 */
export function layoutSlide(slide, p = state) {
    const glues = gluesOf(slide, p);
    const els = slide.elements || [];
    const members = new Map(glues.map(g => [g, []]));
    // the layout's nested glues, then the slide's objects, in order
    const fromLayout = glues.filter(g => g.layout);
    fromLayout.filter(g => g.on).forEach(g => { const p = findGlue(fromLayout, g.on); if (p && p !== g) members.get(p).push(g); });
    // A layout that isn't loaded (a typo in layouts.gl, My layouts of another computer,
    // loaded later): its objects keep their on: and are shown in a plain column for now.
    const missingLayout = Boolean(slide.layout) && !getLayout(slide.layout, p);
    const waiting = [];
    els.forEach(el => {
        if (!el.on) return;
        const p = findGlue(glues, el.on);
        if (p && p !== el) { members.get(p).push(el); return; }
        if (missingLayout && p !== el) { waiting.push(el); return; }
        delete el.on; // its glue is gone: free, where it is
    });
    if (waiting.length) {
        const W = p.slideWidth || 1920, H = p.slideHeight || 1080;
        arrange({ x: 0.05 * W, y: 0.21 * H, width: 0.9 * W, height: 0.72 * H, dir: 'down', align: 'start' }, waiting, p);
    }
    // roots first (glues hanging from nothing), then down the tree
    const hanging = new Set([...members.values()].flat());
    const done = new Set();
    const queue = glues.filter(g => !hanging.has(g));
    const before = flowCtx;
    flowCtx = { members, p, sizes: new Map(), component: Boolean(slide._flow) };
    try {
        queue.forEach(g => { if (isFlow(g)) sizeTopFlow(flowCtx, g); });
        while (queue.length) {
            const g = queue.shift();
            if (done.has(g)) continue;
            done.add(g);
            const list = members.get(g) || [];
            if (!g.layout && !g.flowRoot) { if (list.length) delete g._empty; else g._empty = true; } // drawn with a hint
            if (isFlow(g)) placeFlow(flowCtx, g, kidsOf(flowCtx, g)); else arrange(g, list, p);
            list.forEach(m => { if (members.has(m)) queue.push(m); });
        }
    } finally {
        flowCtx = before;
    }
    // glues hanging in a loop: freed
    els.forEach(el => { if (el.type === 'glue' && el.on && !done.has(el)) delete el.on; });
}

/** Places the hanging objects of every master, then every slide (before formulas: a formula on x still wins). */
export function applyLayouts(p = state) {
    const uses = (s) => s.layout || (s.elements || []).some(el => el.type === 'glue' || el.on); // on:@flow too
    (p.masters || []).forEach(m => { if (uses(m)) layoutSlide(m, p); });
    (p.slides || []).forEach(s => { if (uses(s) || masterGlues(s, p).length) layoutSlide(s, p); });
    // a component that flows, placed by hand: as tall as its parts at its width
    [...(p.masters || []), ...(p.slides || [])].forEach(s => (s.elements || []).forEach(el => {
        if (el.on || (el.type !== 'macro' && el.type !== 'query') || ownSize(el, 'height')) return;
        const comp = flowComponentOf(el, p);
        if (comp) { el._flowComp = true; el.height = Math.max(4, layoutComponent(comp.macro, comp.children, Number(el.width) || 600, p)); }
    }));
}

/** The objects hanging from glue `g` on a slide, in order. */
export function membersOf(slide, g) {
    const glues = gluesOf(slide);
    return (slide.elements || []).filter(el => el.on && findGlue(glues, el.on) === g);
}

/** Does glue `g` hang (directly or not) from `el`? (A glue can't be dropped into its own member.) */
function hangsFrom(slide, g, el) {
    const glues = gluesOf(slide);
    let cur = g;
    const seen = new Set();
    while (cur && cur.on && !seen.has(cur)) {
        seen.add(cur);
        cur = findGlue(glues, cur.on);
        if (cur === el) return true;
    }
    return false;
}

/** The glue under a slide point, for dropping `el`: the smallest whose box holds it, or null. */
export function glueAt(slide, x, y, el = null) {
    let best = null;
    let bestArea = Infinity;
    gluesOf(slide).forEach(g => {
        // the slide's flow: joined by having no position, not by dropping (what is in it moves about in it)
        if (g.flowRoot && !(el && el.on === FLOW_ROOT)) return;
        if (el && (g === el || hangsFrom(slide, g, el))) return;
        const w = Number(g.width) || 0;
        const h = Number(g.height) || 0;
        if (!(x >= g.x && x <= g.x + w && y >= g.y && y <= g.y + h)) return;
        const area = Math.max(1, w) * Math.max(1, h);
        if (area < bestArea) { best = g; bestArea = area; }
    });
    return best;
}

/** The glue a new object goes to: the first of the slide's (own, then layout's, then master's) that takes it. */
export function glueFor(slide, el) {
    return gluesOf(slide).filter(g => g !== el && !g.flowRoot).find(g => accepts(g, el)) || null;
}

/** Element types that can hang from a glue (not connectors, not animations…). */
export function canHang(el) {
    if (!el || el.type === 'animation') return false;
    if (el.type === 'path' && (el.from || el.to)) return false; // attached to shapes: follows them
    return Boolean(ElementRegistry.get(el.type));
}

/** Does the slide's master show the slide's title (a text with \slidetitle)? */
export function masterShowsTitle(slide) {
    const m = masterOf(slide);
    return Boolean(m && (m.elements || []).some(el => /\\slidetitle\b/.test(String(el.content || ''))));
}

