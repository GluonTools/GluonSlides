// ============================================================
// core/gl/glue.js — Glue and layouts in the .gl format: reading and
// writing .layout blocks (.glue lines), finding a glue, and whether an
// object hanging from one has its size written (docs/layouts.md). Only
// the language: arranging the objects is core/layouts.js's. No state,
// no DOM.
// ============================================================

export const GLUE_DEFAULTS = { dir: 'down', align: 'center', pack: 'start', gap: 24, fit: 'fill', wrap: 'no' };

// ---------- flow containers (docs/flow.md) ----------
// A container (.column / .row / .grid) is a glue as big as its content
// (size:content); an old .glue is a fixed box (size:fixed, or no size).

/** What an object with no position (on the slide, outside any container) hangs from: the slide's flow. */
export const FLOW_ROOT = '@flow';
/** The containers' directives: what each presets. */
export const CONTAINER_DIRECTIVES = { column: { dir: 'down' }, row: { dir: 'right' }, grid: { wrap: 'yes' } };
/** The slide's flow when neither the theme (.flow …) nor the document type (its flow) says. */
export const FLOW_DEFAULTS = { padding: '64 96', gap: 28, align: 'start' };

/** Is glue `g` sized by its content (a .column / .row / .grid), not a fixed box? */
export const isFlow = (g) => Boolean(g) && (g.size === 'content' || Boolean(g.flowRoot));

/** The directive a glue is written with. */
export const containerDirective = (g) => (g.wrap === 'yes' ? 'grid' : g.dir === 'right' ? 'row' : 'column');

/** A padding (24, or "top right bottom left", "vertical horizontal", "top horizontal bottom") as { t, r, b, l }. */
export function paddingOf(v, scale = 1) {
    const n = String(v ?? '').trim().split(/[\s,]+/).filter(Boolean).map(Number).map(x => (Number.isFinite(x) ? Math.max(0, x) * scale : 0));
    const [t = 0, r = t, b = t, l = r] = n;
    return { t, r, b, l };
}

/** Did the file give `el` its own width / height (kept, not taken from its container)? */
export const ownSize = (el, key) => Boolean(el && el.ownSize && (el.ownSize === 'both' || el.ownSize === key));
/** Records that `el` keeps (or not) its own width / height. */
export function setOwnSize(el, key, on = true) {
    const w = key === 'width' ? on : ownSize(el, 'width');
    const h = key === 'height' ? on : ownSize(el, 'height');
    if (w && h) el.ownSize = 'both';
    else if (w) el.ownSize = 'width';
    else if (h) el.ownSize = 'height';
    else delete el.ownSize;
}

/** Does glue `g` size what hangs from it (constrained: the default; fit:none keeps their own size)? */
export const sizesMembers = (g) => Boolean(g) && g.fit !== 'none';


const GLUE_KEYS = ['x', 'y', 'width', 'height', 'dir', 'align', 'pack', 'gap', 'fit', 'wrap', 'accepts', 'on'];

/** [{ name, label, title, params, glues, source }] from .layout blocks (each glue on its own .glue line). */
export function parseLayouts(text, source, parseLine) {
    const out = [];
    let cur = null;
    String(text || '').split('\n').forEach(raw => {
        const line = raw.replace(/\s+$/, '');
        if (!line.trim() || line.trim().startsWith('#')) return;
        const m = /^\s*\.(layout|glue)\b(.*)$/.exec(line);
        if (!m) return;
        const { braceArg, params } = parseLine(m[2]);
        if (m[1] === 'layout') {
            const { label, title, ...rest } = params;
            cur = { name: braceArg, label: label || braceArg, params: numbersOf(rest), glues: [], source };
            if (title === 'own') cur.title = 'own';
            out.push(cur);
        } else if (cur) {
            cur.glues.push(glueSpec(braceArg, params));
        }
    });
    return out;
}

function numbersOf(params) {
    return Object.fromEntries(Object.entries(params).map(([k, v]) => [k, Number.isFinite(Number(v)) && v !== '' ? Number(v) : v]));
}

function glueSpec(name, params) {
    const num = (v, d) => (v === undefined || v === '' ? d : Number.isFinite(Number(v)) ? Number(v) : String(v));
    const spec = { name, x: num(params.x, 0), y: num(params.y, 0), width: num(params.width, 100), height: num(params.height, 100) };
    ['dir', 'align', 'pack', 'fit', 'wrap', 'accepts', 'on'].forEach(k => { if (params[k] !== undefined && params[k] !== '') spec[k] = params[k]; });
    if (params.gap !== undefined && params.gap !== '') spec.gap = num(params.gap, GLUE_DEFAULTS.gap);
    return spec;
}

/** The .layout block of one layout, as written in layouts.gl. */
export function serializeLayout(layout, encode) {
    // formulas always quoted (x:"=split"), as elements' are
    const quote = (v) => (typeof v === 'string' && v.trim().startsWith('=') ? `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"` : encode(v));
    const p = Object.entries(layout.params || {}).map(([k, v]) => `${k}:${quote(v)}`).join(' ');
    const lines = [`.layout {${layout.name}}${layout.label && layout.label !== layout.name ? ` label:${quote(layout.label)}` : ''}${layout.title === 'own' ? ' title:own' : ''}${p ? ` ${p}` : ''}`];
    (layout.glues || []).forEach(g => {
        const parts = GLUE_KEYS.filter(k => g[k] !== undefined && g[k] !== '').map(k => `${k}:${quote(g[k])}`);
        lines.push(`\t.glue {${g.name}} ${parts.join(' ')}`);
    });
    return lines;
}

/** The glue `ref` (a name or an id) names, among `glues`. */
export function findGlue(glues, ref) {
    if (ref === undefined || ref === null || ref === '') return null;
    const r = String(ref);
    // the slide's flow: a container named body (the slide's, its layout's, its master's), else the theme's
    if (r === FLOW_ROOT) return glues.find(g => g.name === 'body') || glues.find(g => g.flowRoot) || null;
    return glues.find(g => g.name === r) || glues.find(g => g.id !== undefined && g.id !== null && String(g.id) === r) || null;
}

/** What an object writes in on: for glue `g` (its name, else its id). */
export const glueRef = (g) => (g.name ? g.name : String(g.id));

/**
 * For writing a slide (core/gl/glformat.js): does `el` take its width (or
 * height: `key`) from the glue it hangs from? Then it isn't written;
 * otherwise it is (only its x / y come from the glue). A fixed glue
 * sizes its objects unless fit:none; a container (and the slide's flow)
 * unless the object keeps its own (ownSize). Pure: works from the slide,
 * its layout (`getLayout(name)`) and the project's masters.
 */
export function sizedByGlue(el, slide, masters = [], getLayout = () => null, key = 'width') {
    if (!el || !el.on || !slide) return false;
    const g = glueOfIn(el, slide, masters, getLayout);
    if (!g ? el.on === FLOW_ROOT : isFlow(g)) return !ownSize(el, key);
    return sizesMembers(g);
}

function glueOfIn(el, slide, masters, getLayout) {
    const own = (slide.elements || []).filter(x => x.type === 'glue');
    const layout = slide.layout ? getLayout(slide.layout) : null;
    const isMaster = masters.includes(slide);
    const master = isMaster || slide.master === 'none' ? null : (slide.master && masters.find(m => m.name === slide.master)) || masters[0];
    const glues = [...own, ...(layout ? layout.glues : []), ...(master ? (master.elements || []).filter(x => x.type === 'glue') : [])];
    return findGlue(glues, el.on);
}
