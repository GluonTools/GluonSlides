// ============================================================
// core/variables.js — Variables: values that text shows (\var{name},
// \var{name}[%.2f]) and plots compute with (elements/plot).
//
// Where a value comes from, the later winning:
//   .vars alpha:0.05                    written in the project
//   .vars {data/summary.json} sync:yes  a JSON / CSV file (backend/variables.py),
//                                       copied into data/ and following the
//                                       original when a script rewrites it
//   a slider (elements/slider)          its value; moved while presenting
//
// A slide's inputs start where they are set to each time it is shown: on a
// slide, a variable is at its last input up to that slide (slideInputValues).
//
// In text a value is drawn in a marker (a span, or KaTeX's \htmlData in
// math) so a slider can change it in place, in the editor and in an
// exported HTML (core/liveEngine.js liveUpdate).
// ============================================================

import { linkedCopies } from './projectLinks.js';
import { state, pyApi, forEachElementDeep } from './state.js';
import { protectMath } from './render.js';
import { formatValue, compileFormula, parseTracks, variableValue, evaluateDefinitions } from './liveEngine.js';
import { dataTable } from './plotData.js';
import { palette, resolveColor } from './colors.js';
import { chosen } from './gl/versions.js'; // a version's name: a variable, at the value shown
import { currentSlideSource } from './fields.js'; // the slide drawn (or edited): its inputs' values

const fileState = new Map();   // `${folder}\u0000${file}` -> { values, mtime, error }
const live = {};               // inputs moved on the canvas, per slide: { slide: { name: value } } (not saved)

const keyOf = (file, p = state) => `${p.projectFolder || ''}\u0000${file}`;
import { EVENT, emit, on } from './events.js';
import { setQueryVariables } from './query.js';
import { noteUntrusted } from './untrusted.js';

/** The values of the project's variable files, as last read. */
export function fileValues(p = state) {
    const out = {};
    (p.varFiles || []).forEach(f => Object.assign(out, (fileState.get(keyOf(f.file, p)) || {}).values || {}));
    return out;
}

/** The values one file gave (null: not read yet). */
export function valuesOfFile(file) {
    const st = fileState.get(keyOf(file));
    return st ? st.values || {} : null;
}

/** { file: error } for files that could not be read. */
export function fileErrors() {
    const out = {};
    (state.varFiles || []).forEach(f => {
        const s = fileState.get(keyOf(f.file));
        if (s && s.error) out[f.file] = s.error;
    });
    return out;
}

/** Where a slider starts: its value, kept inside its range (a value outside it can't be shown). */
export function sliderStart(el) {
    const num = (v, d) => (v === '' || v === undefined || v === null || !Number.isFinite(Number(v)) ? d : Number(v));
    const lo = num(el.min, 0);
    const hi = num(el.max, 1);
    const v = num(el.value, lo);
    return Math.min(Math.max(v, Math.min(lo, hi)), Math.max(lo, hi));
}

/**
 * The options a choice takes from a file (source:data/run.csv): { options,
 * error, loading, what }. use: header (a CSV's column names, the default),
 * column:<name> (the values of a column, each once), keys (a JSON's keys,
 * the default for JSON; a list: its items), keys:<path> (the keys of the
 * object at a.b inside it).
 */
export function fileOptions(el, p = state) {
    const t = el.source ? dataTable(el.source, p) : null;
    if (!el.source) return { options: [] };
    if (!t) return { options: [], loading: true };
    if (t.error) return { options: [], error: t.error };
    const use = String(el.use || (t.json !== undefined ? 'keys' : 'header'));
    if (t.json !== undefined) {
        const m = use.match(/^keys(?::(.+))?$/);
        if (!m) return { options: [], error: `use:${use}: a JSON file takes keys or keys:<path>` };
        let node = t.json;
        for (const part of (m[1] || '').split('.').filter(Boolean)) {
            node = node && typeof node === 'object' ? node[part] : undefined;
            if (node === undefined) return { options: [], error: `${el.source}: no “${m[1]}” in it` };
        }
        if (Array.isArray(node)) return { options: node.filter(v => v !== null && typeof v !== 'object').map(String) };
        if (node && typeof node === 'object') return { options: Object.keys(node) };
        return { options: [], error: `${el.source}: “${m[1] || 'the file'}” is not an object or a list` };
    }
    if (use === 'header') {
        if (t.header && t.header.length) return { options: t.header.map(String) };
        // a file of names only: on one row ("Input;Output"), or one per line
        const rows = (t.rows || []).map(r => r.map(c => String(c ?? '').trim()).filter(Boolean)).filter(r => r.length);
        if (rows.length === 1) return { options: rows[0] };
        if (rows.length && rows.every(r => r.length === 1)) return { options: rows.map(r => r[0]) };
        return { options: [], error: `${el.source}: no header row (its first row is numbers)` };
    }
    const c = use.match(/^column:(.+)$/);
    if (!c) return { options: [], error: `use:${use}: a CSV file takes header or column:<name>` };
    const which = c[1].trim();
    let i = t.header ? t.header.indexOf(which) : -1;
    if (i < 0 && /^\d+$/.test(which)) i = Number(which) - 1;
    if (i < 0) return { options: [], error: `${el.source}: no column “${which}”` };
    return { options: [...new Set((t.rows || []).map(r => String(r[i] ?? '').trim()).filter(Boolean))] };
}

/** The options of a choice: written ("Adam, SGD, NGD"), or from a file (while it is read: the written ones), less skip:"step, x". */
export function choiceOptions(el, p = state) {
    if (el.source) {
        const r = fileOptions(el, p);
        const skip = new Set(String(el.skip || '').split(',').map(o => o.trim()).filter(Boolean));
        if (!r.loading && !r.error) return r.options.filter(o => !skip.has(o));
    }
    return String(el.options ?? '').split(',').map(o => o.trim()).filter(Boolean);
}

/** Where an input starts: a slider's number, a checkbox's true / false, a box's number or text, a choice's option(s). */
export function inputStart(el, p = state) {
    const num = (v, d) => (v === '' || v === undefined || v === null || !Number.isFinite(Number(v)) ? d : Number(v));
    switch (el.type) {
        case 'slider': return sliderStart(el);
        case 'checkbox': return el.value === 'yes' || el.value === true;
        case 'numberbox': {
            let v = num(el.value, num(el.min, 0));
            if (el.min !== undefined && el.min !== '') v = Math.max(v, num(el.min, v));
            if (el.max !== undefined && el.max !== '') v = Math.min(v, num(el.max, v));
            return v;
        }
        case 'textbox': return String(el.value ?? '');
        case 'choice': {
            const opts = choiceOptions(el, p);
            const picked = String(el.value ?? '').split(',').map(o => o.trim()).filter(o => opts.includes(o));
            return el.multiple === 'yes' ? picked : (picked[0] ?? opts[0] ?? '');
        }
        default: return undefined;
    }
}

export const INPUT_TYPES = ['slider', 'checkbox', 'numberbox', 'textbox', 'choice'];

// ---------- colour keys (elements/colorkey) ----------

/** A colour key's lines: [{ key, color? }] ("adam: @primary", or just "adam": its place in the order). */
export function parseColorLines(text) {
    return String(text || '').split('\n').map(l => l.replace(/#(?![0-9a-fA-F]{3,8}\b).*$/, '').trim()).filter(Boolean).map(l => {
        const m = l.match(/^(.+?)\s*:\s*(\S.*)$/);
        return m ? { key: m[1].trim(), color: m[2].trim() } : { key: l };
    });
}

/** Its keys, in order, each with its colour: [{ key, color (CSS), set (written by hand) }]. */
export function colorKeyEntries(el, p = state) {
    const lines = parseColorLines(el.entries);
    let keys;
    if (el.source) {
        const r = fileOptions(el, p);
        const skip = new Set(String(el.skip || '').split(',').map(o => o.trim()).filter(Boolean));
        keys = r.loading || r.error ? lines.map(l => l.key) : r.options.filter(o => !skip.has(o));
    } else if (el.keys) keys = String(el.keys).split(',').map(k => k.trim()).filter(Boolean);
    else keys = lines.map(l => l.key);
    // the order: the body's when it lists every key (reordered in the panel), else the keys' own
    const written = lines.map(l => l.key);
    const ordered = keys.length && keys.every(k => written.includes(k)) ? written.filter(k => keys.includes(k)) : keys;
    const pal = palette(p).map(c => resolveColor(c.color, p) || c.color);
    return [...new Set(ordered)].map((key, i) => {
        const line = lines.find(l => l.key === key);
        const set = Boolean(line && line.color);
        return { key, color: set ? (resolveColor(line.color, p) || line.color) : pal[i % pal.length], set, written: line ? line.color : '' };
    });
}

/** The starting values the inputs among `els` give their variables, written into `out`. */
function inputStartsOf(els, p, out) {
    forEachElementDeep(els || [], el => {
        if (INPUT_TYPES.includes(el.type) && el.var) out[el.var] = inputStart(el, p);
        // a colour key: name.key = its colour; name.shown = the keys on (all, at the start)
        if (el.type === 'colorkey' && el.var) {
            const entries = colorKeyEntries(el, p);
            entries.forEach(e => { out[`${el.var}.${e.key}`] = e.color; });
            out[`${el.var}.shown`] = entries.map(e => e.key);
        }
    });
    return out;
}

/** Each input's variable and its starting value, over the whole project (the last input of a name winning). */
export function sliderValues(p = state) {
    const out = {};
    (p.slides || []).forEach(s => inputStartsOf(s.elements, p, out));
    (p.masters || []).forEach(m => inputStartsOf(m.elements, p, out));
    return out;
}
export const inputValues = sliderValues;

/**
 * The inputs' values on slide `slide` (its index in p.slides), as when arriving
 * there in order: a slide's inputs start where they are set to, at each visit
 * (export/html.js does the same while presenting). Each variable at the start
 * of its last input on a slide up to this one, this slide's own winning; one
 * only met later, at the start of the first.
 */
export function slideInputValues(p = state, slide = currentSlideSource(p)) {
    const out = {};
    (p.masters || []).forEach(m => inputStartsOf(m.elements, p, out));
    const slides = p.slides || [];
    for (let i = slides.length - 1; i > slide; i--) inputStartsOf(slides[i].elements, p, out);
    for (let i = 0; i <= Math.min(slide, slides.length - 1); i++) inputStartsOf(slides[i].elements, p, out);
    return out;
}

/** Starting values of variables only animations (and a page's scroll steppers) set: their value at the start. */
export function animationValues(p = state) {
    const out = {};
    const visit = (els) => forEachElementDeep(els || [], el => {
        if (el.type !== 'animation' && el.type !== 'stepper') return;
        parseTracks(el.tracks).forEach(t => {
            if (t.name in out) return;
            if (t.from !== undefined && Number.isFinite(Number(t.from))) out[t.name] = Number(t.from);
            else if (t.formula !== undefined) {
                const f = compileFormula(t.formula, 'python');
                try { if (!f.error) out[t.name] = Number(f.exec(Object.assign(Object.create(null), { t: 0, p: 0, step: 1 }))); } catch (e) { /* needs other variables */ }
            }
        });
    });
    (p.slides || []).forEach(s => visit(s.elements));
    (p.masters || []).forEach(m => visit(m.elements));
    return out;
}

let lastErrors = {};

/**
 * Every variable now: files, animations, inputs (where they were moved),
 * then the ones written in the project (.name = expression), computed over
 * them in the order they need (a written constant gives way to an input of
 * its name); records also as dotted names and dotted names as records.
 */
export function allVariables(p = state, slide = currentSlideSource(p)) {
    // what inputs were moved to on the canvas, on this slide: the open project's only
    const moved = p === state ? (live[slide] || {}) : {};
    const r = evaluateDefinitions(p.vars || {}, { ...chosen(p), ...fileValues(p), ...animationValues(p), ...slideInputValues(p, slide), ...moved });
    if (p === state) lastErrors = r.errors;
    return r.values;
}

/** Starting values (no input moved) on slide `slide`: what an export starts with there. */
export function startingVariables(p = state, slide = currentSlideSource(p)) {
    return evaluateDefinitions(p.vars || {}, { ...chosen(p), ...fileValues(p), ...animationValues(p), ...slideInputValues(p, slide) }).values;
}
// a query's where: sees the variables where they start (core/query.js)
setQueryVariables((p) => startingVariables(p));

/** What is wrong with the written variables: { name: message } (cycles, unknown names…). */
export function definitionErrors() {
    allVariables();
    return lastErrors;
}

/** A written value as the expression it is: 0.05, 'Adam', [1, 2], {a: 1}. */
export function asExpression(value) {
    if (typeof value === 'string') return value;
    const lit = (v) => (typeof v === 'string' ? `'${v.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
        : Array.isArray(v) ? `[${v.map(lit).join(', ')}]`
            : v && typeof v === 'object' ? `{${Object.entries(v).map(([k, x]) => `${/^[A-Za-z_]\w*$/.test(k) ? k : lit(k)}: ${lit(x)}`).join(', ')}}`
                : typeof v === 'boolean' ? (v ? 'True' : 'False') : String(v));
    return lit(value);
}

/** An input moved on the canvas: its value on the slide being edited (not saved). */
export function setLiveValue(name, value, slide = currentSlideSource()) {
    (live[slide] = live[slide] || {})[name] = value;
}

export function resetLiveValues() {
    Object.keys(live).forEach(k => delete live[k]);
}

// ---------- \var{name} in text ----------

// \var{name}, \var{name}[%.2f] (a number format) or \var{name}[on|off] (words for true / false);
// the name may pick by others: \var{results[opt].acc} (results.<opt's value>.acc)
const VAR_RE = /\\var\{([A-Za-z_][A-Za-z0-9_.]*(?:\[[^\]\n{}]*\](?:\.[A-Za-z_][A-Za-z0-9_.]*)?)*)\}(?:\[([^\]\n]*)\])?/g;
const escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function mathValue(v, fmt) {
    if (typeof v !== 'number') return `\\text{${formatValue(v, fmt).replace(/[\\{}$%#&_^~]/g, ' ')}}`;
    const s = formatValue(v, fmt).replace(/−/g, '-').replace(/%$/, '\\%').replace(/∞/g, '\\infty');
    const m = s.match(/^(-?[\d.]+)e([-+])(\d+)$/);
    return m ? `${m[1]}\\times 10^{${m[2] === '-' ? '-' : ''}${Number(m[3])}}` : s;
}

/** Text with \var{…} replaced by markers showing the values (math gets KaTeX's \htmlData). */
// .name in text: a dot after the start, a space or a bracket (not after a letter, a digit,
// '.', '/', ':': e.g., data.csv, www.site.org stay text), then a name; dotted parts and
// [picks] belong to it; [%.2f] or [on|off] after it is its format.
const DOT_START = /(^|[\s([{>=,;+\-*/|"'«])\.(?=[A-Za-z_])/g;
const HAS_DOT_VAR = /(^|[\s([{>=,;+\-*/|"'«])\.[A-Za-z_]/m;
const isFormat = (inside) => /^%/.test(inside) || inside.includes('|');

/**
 * Text with each .name replaced by replace(name, format) (null: kept as written).
 * \.name stays .name, as written.
 */
export function replaceDotVariables(text, replace) {
    let out = '';
    let i = 0;
    const src = String(text);
    while (i < src.length) {
        const dot = src.indexOf('.', i);
        if (dot < 0) { out += src.slice(i); break; }
        const before = dot === 0 ? '' : src[dot - 1];
        const okBefore = dot === 0 || /[\s([{>=,;+\-*/|"'«]/.test(before);
        if (before === '\\') {
            // \.name: .name as written; any other \. (Markdown's 1986\. ) is left for Markdown
            out += src.slice(i, dot - 1) + (/[A-Za-z_]/.test(src[dot + 1] || '') ? '.' : '\\.');
            i = dot + 1;
            continue;
        }
        const m = okBefore ? /^[A-Za-z_]\w*/.exec(src.slice(dot + 1)) : null;
        if (!m) { out += src.slice(i, dot + 1); i = dot + 1; continue; }
        let name = m[0];
        let j = dot + 1 + name.length;
        let fmt = '';
        for (;;) {
            if (src[j] === '.' && /[A-Za-z_]/.test(src[j + 1] || '')) {
                const part = /^[A-Za-z_]\w*/.exec(src.slice(j + 1))[0];
                name += `.${part}`;
                j += 1 + part.length;
            } else if (src[j] === '[') {
                const close = src.indexOf(']', j);
                if (close < 0 || src.slice(j + 1, close).includes('\n')) break;
                const inside = src.slice(j + 1, close);
                if (isFormat(inside)) { fmt = inside; j = close + 1; break; }
                name += `[${inside}]`;
                j = close + 1;
            } else break;
        }
        const r = replace(name, fmt);
        out += src.slice(i, dot) + (r === null || r === undefined ? src.slice(dot, j) : r);
        i = j;
    }
    return out;
}

// a colour argument given by a variable: \textcolor{.runcol.adam}{…}, $\color{.c} x$, \highlight{\var{c}}{…}
const COLOR_ARG_RE = /\\(textcolor|color|colorbox|highlight)\{\s*(\.[A-Za-z_][\w.]*(?:\[[^\]\n{}]*\][\w.]*)*|\\var\{[^}]+\})\s*\}/g;

export function resolveVars(text, p = state) {
    let raw = String(text ?? '');
    const dots = HAS_DOT_VAR.test(raw) || raw.includes('\\.');
    if (!raw.includes('\\var{') && !dots) return raw;
    const vars = allVariables(p);
    // colours first: the variable's value itself (a colour), not a value shown in text
    raw = raw.replace(COLOR_ARG_RE, (all, cmd, ref) => {
        const name = ref.startsWith('\\var{') ? ref.slice(5, -1) : ref.slice(1);
        const value = variableValue(name, vars);
        return typeof value === 'string' && value.trim() ? `\\${cmd}{${value.trim()}}` : all;
    });
    const { text: outside, pieces } = protectMath(raw);
    const fmtKey = (fmt) => (fmt ? fmt.replace(/^%/, '') : '');
    const textValue = (name, fmt) => {
        const value = variableValue(name, vars);
        if (value === undefined) return null;
        return `<span class="gl-var" data-glvar="${escapeHtml(name)}"${fmt ? ` data-glfmt="${escapeHtml(fmt)}"` : ''}>${escapeHtml(formatValue(value, fmt))}</span>`;
    };
    // .name: only a variable that exists becomes its value; another dot-word stays text (faintly underlined in the editor)
    const dotText = (name, fmt) => textValue(name, fmt)
        ?? (/^[A-Za-z_]\w*\.\w|^[A-Za-z_]\w*\[/.test(name) || name in vars ? null
            : `<span class="gl-var-unknown" title="No variable named ${escapeHtml(name)}">.${escapeHtml(name)}${fmt ? `[${escapeHtml(fmt)}]` : ''}</span>`);
    // `inline code` shows \var{…} and .name as written
    const inText = outside.split(/(`+[^`]*`+)/).map((part, i) => (i % 2 ? part : (dots ? replaceDotVariables(part, dotText) : part).replace(VAR_RE, (_, name, fmt) => {
        const value = variableValue(name, vars);
        if (value === undefined) return `<span class="cite-missing" title="No variable named ${escapeHtml(name)}">[? ${escapeHtml(name)}]</span>`;
        return `<span class="gl-var" data-glvar="${escapeHtml(name)}"${fmt ? ` data-glfmt="${escapeHtml(fmt)}"` : ''}>${escapeHtml(formatValue(value, fmt))}</span>`;
    }))).join('');
    const mathVar = (name, fmt) => {
        const value = variableValue(name, vars);
        if (value === undefined) return null;
        return `\\htmlData{glvar=${name}${fmt ? `, glfmt=${fmtKey(fmt)}` : ''}}{${mathValue(value, fmt)}}`;
    };
    const inMath = pieces.map(p => (dots ? replaceDotVariables(p, mathVar) : p).replace(VAR_RE, (_, name, fmt) => {
        const value = variableValue(name, vars);
        if (value === undefined) return `\\textcolor{red}{?\\text{${name.replace(/_/g, '\\_').replace(/[[\]]/g, ' ')}}}`;
        const attrs = `glvar=${name}${fmt ? `, glfmt=${fmtKey(fmt)}` : ''}`;
        return `\\htmlData{${attrs}}{${mathValue(value, fmt)}}`;
    }));
    return inText.replace(/GLMATH(\d+)X/g, (t, i) => (inMath[Number(i)] !== undefined ? inMath[Number(i)] : t)).replace(/GLDOLLARX/g, '\\$');
}

/** Text before the cursor inside \var{…: group 1 = the name typed so far. */
export const OPEN_VAR_RE = /\\var\{([A-Za-z0-9_.]*)$/;

/** Text before the cursor after an isolated dot (.na…): group 1 = the name typed so far. */
export const OPEN_DOT_RE = /(?:^|[\s([{>=,;+\-*/|"'«])\.([A-Za-z_][A-Za-z0-9_.]*|)$/;

/** Names offered after \var{ (autocomplete): [{ name, label }]. */
export function variableCandidates(typed = '') {
    const vars = allVariables();
    return Object.keys(vars).sort()
        .filter(n => n.toLowerCase().startsWith(typed.toLowerCase()))
        .map(n => ({ name: n, label: formatValue(vars[n]) }));
}

// ---------- files: read at opening, followed while editing ----------

let busy = false;

/** Reads the variable files that changed (all of them with `force`) of `project` (the open one by default). True if a value changed. */
export async function syncVarFiles({ force = false, project: p = state } = {}) {
    const api = pyApi();
    // a forced read (a project opened or compiled) waits for one under way
    while (busy && force) await new Promise(r => setTimeout(r, 30));
    if (busy || !api || typeof api.refresh_vars !== 'function' || !p.projectFolder) return false;
    const files = (p.varFiles || []).filter(f => force || f.sync !== false || !fileState.has(keyOf(f.file, p)));
    if (!files.length) return false;
    busy = true;
    try {
        const items = files.map(f => ({ src: f.file, original: f.sync === false ? '' : (f.original || ''), mtime: force ? 0 : ((fileState.get(keyOf(f.file, p)) || {}).mtime || 0) }));
        const res = await api.refresh_vars(p.projectFolder, items);
        noteUntrusted(p, res && res.untrusted);
        let changed = false;
        (res && res.updated || []).forEach(u => {
            const before = JSON.stringify(fileState.get(keyOf(u.src, p)) || null);
            fileState.set(keyOf(u.src, p), u.success ? { values: u.values || {}, mtime: u.mtime } : { values: {}, mtime: -1, error: u.error });
            if (JSON.stringify(fileState.get(keyOf(u.src, p))) !== before) changed = true;
        });
        if (changed) emit(EVENT.filesRead);
        return changed;
    } catch (e) {
        return false;
    } finally {
        busy = false;
    }
}

/** Links a file of variables: copied into data/, read, added to the project. */
export async function linkVarFile(path) {
    const api = pyApi();
    if (!api || !state.projectFolder) return { success: false, error: 'Save the project first: the file is copied into its folder.' };
    const res = await api.link_vars_file(state.projectFolder, path, linkedCopies());
    if (!res || !res.success) return res || { success: false, error: 'Could not read the file' };
    state.varFiles = (state.varFiles || []).filter(f => f.file !== res.relative_path);
    state.varFiles.push({ file: res.relative_path, original: res.original, sync: true });
    fileState.set(keyOf(res.relative_path), { values: res.values || {}, mtime: res.mtime });
    return res;
}

let timer = null;
export function startVarSync(intervalMs = 3000) {
    if (timer) return;
    const tick = () => {
        const editor = document.getElementById('editor-view');
        if (editor && editor.classList.contains('active') && !document.hidden) syncVarFiles();
    };
    timer = setInterval(tick, intervalMs);
    window.addEventListener('focus', tick);
    // another project: values moved in the previous one (sliders, inputs, animations) don't carry over;
    // its variable files read now (an opened one: all of them, not only the changed)
    on(EVENT.projectShown, (d) => { resetLiveValues(); syncVarFiles({ force: Boolean(d && d.reason === 'opened') }); });
}
