// ============================================================
// core/liveEngine.js — Variables, formulas and what follows them, the same
// in the editor and in an exported HTML file. No imports: the export
// (export/html.js) inlines this file into the presentation, then the
// elements' live files (plots: elements/plot/plot.live.js), which import
// from it only and add their part to liveUpdate (registerLive).
//
//   formatValue(v, fmt)            12.3456 / '%.2f' -> '12.35'
//   compileFormula(code, lang)     { evaluate(vars) -> (x -> y), names, error }
//   liveUpdate(root, vars)         after a slider moved: the values shown in
//                                  text (data-glvar) and the plots redrawn
//   bindSliders(root, vars, cb)    sliders (input[data-glslider]) set vars
//   controlStarts(root)            where the controls of a slide start
//
// Formulas are read by a small parser for each language (lang:python,
// lang:latex) into one expression tree, evaluated by a closure tree:
// nothing ever goes through eval / Function, so a shared .gl file or an
// exported HTML can only compute numbers.
// ============================================================

// ---------- numbers ----------

/** Exponent notation as Python writes it: 1.50e+03 (at least two exponent digits). */
export function expNotation(v, digits) {
    return v.toExponential(digits).replace(/e([+-])(\d)$/, 'e$10$2');
}

/** A value as text: a printf-style format (%.2f %.3e %.4g %d %.1%), else a short number. */
export function formatValue(v, fmt) {
    // true / false (a checkbox): its words, "on|off", else true / false
    if (typeof v === 'boolean') {
        const words = String(fmt || '').includes('|') ? String(fmt).split('|') : ['true', 'false'];
        return (v ? words[0] : words[1] ?? '').trim();
    }
    if (Array.isArray(v)) return v.map(x => formatValue(x)).join(', '); // several choices
    if (v && typeof v === 'object') return Object.entries(v).map(([k, x]) => `${k}: ${formatValue(x, fmt)}`).join(', '); // a record
    if (typeof v !== 'number') return String(v ?? '');
    if (!Number.isFinite(v)) return Number.isNaN(v) ? 'NaN' : (v > 0 ? '∞' : '−∞');
    const m = String(fmt || '').match(/^%?(\.(\d+))?([fegd%])$/);
    let s;
    if (m) {
        const p = m[2] !== undefined ? Number(m[2]) : 2;
        switch (m[3]) {
            case 'f': s = v.toFixed(p); break;
            case 'e': s = expNotation(v, p); break;
            case 'g': s = String(Number(v.toPrecision(Math.max(1, p)))); break;
            case 'd': s = String(Math.round(v)); break;
            case '%': s = `${(v * 100).toFixed(p)}%`; break;
            default: s = String(v);
        }
    } else {
        s = Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(6)));
    }
    return s.replace(/^-/, '−');
}

// ---------- math functions ----------

function erf(x) {
    // Abramowitz & Stegun 7.1.26 (error < 1.5e-7)
    const s = Math.sign(x);
    const a = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * a);
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
    return s * y;
}

function gamma(z) {
    // Lanczos approximation
    if (z < 0.5) return Math.PI / (Math.sin(Math.PI * z) * gamma(1 - z));
    const g = 7;
    const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
        -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    z -= 1;
    let x = c[0];
    for (let i = 1; i < g + 2; i++) x += c[i] / (z + i);
    const t = z + g + 0.5;
    return Math.sqrt(2 * Math.PI) * Math.pow(t, z + 0.5) * Math.exp(-t) * x;
}

/** round(x, n) as Python and numpy: n decimals, halves to the even neighbour (round(2.5) = 2). */
export function roundHalfEven(x, n = 0) {
    const m = 10 ** (Math.round(Number(n)) || 0);
    const v = Number(x) * m;
    const r = Math.abs(v % 1) === 0.5 ? 2 * Math.round(v / 2) : Math.round(v);
    return r / m;
}

/** n!, exact for whole numbers (factorial(5) == 120), else Γ(n + 1). */
function factorial(n) {
    if (Number.isInteger(n) && n >= 0 && n <= 170) { let f = 1; for (let k = 2; k <= n; k++) f *= k; return f; }
    return gamma(n + 1);
}

export const FUNCTIONS = {
    exp: Math.exp, log: (x, b) => (b === undefined ? Math.log(x) : Math.log(x) / Math.log(b)),
    ln: Math.log, log10: Math.log10, log2: Math.log2, log1p: Math.log1p, expm1: Math.expm1,
    sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, fabs: Math.abs,
    sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
    arcsin: Math.asin, arccos: Math.acos, arctan: Math.atan, atan2: Math.atan2, arctan2: Math.atan2,
    sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, asinh: Math.asinh, acosh: Math.acosh, atanh: Math.atanh,
    arcsinh: Math.asinh, arccosh: Math.acosh, arctanh: Math.atanh,
    sec: (x) => 1 / Math.cos(x), csc: (x) => 1 / Math.sin(x), cot: (x) => 1 / Math.tan(x),
    floor: Math.floor, ceil: Math.ceil, round: roundHalfEven, trunc: Math.trunc, sign: Math.sign,
    min: (...a) => Math.min(...spread(a)), max: (...a) => Math.max(...spread(a)), pow: Math.pow, power: Math.pow, hypot: Math.hypot,
    // lists and records (named tuples): their length, keys, values, sum, mean
    len: (v) => (Array.isArray(v) || typeof v === 'string' ? v.length : isRecord(v) ? Object.keys(v).length : 0),
    keys: (v) => (isRecord(v) ? Object.keys(v) : Array.isArray(v) ? v.map((_, i) => i) : []),
    values: (v) => (isRecord(v) ? Object.values(v) : Array.isArray(v) ? v.slice() : []),
    sum: (...a) => spread(a).reduce((x, y) => x + Number(y), 0),
    mean: (...a) => { const v = spread(a); return v.length ? v.reduce((x, y) => x + Number(y), 0) / v.length : NaN; },
    sorted: (v) => (Array.isArray(v) ? v.slice().sort((x, y) => (x < y ? -1 : x > y ? 1 : 0)) : isRecord(v) ? Object.values(v).sort((x, y) => (x < y ? -1 : x > y ? 1 : 0)) : []),
    str: (v) => formatValue(v),
    erf, erfc: (x) => 1 - erf(x), gamma, factorial,
    clip: (x, a, b) => Math.min(Math.max(x, a), b),
    where: (c, a, b) => (c ? a : b),
    heaviside: (x, h0 = 0.5) => (x > 0 ? 1 : x < 0 ? 0 : h0),
    sinc: (x) => (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)),
    degrees: (x) => x * 180 / Math.PI, radians: (x) => x * Math.PI / 180, deg2rad: (x) => x * Math.PI / 180,
    mod: (a, b) => ((a % b) + b) % b, float: Number, int: Math.trunc,
    // colours: the i-th theme colour; a colour along a colour map (cmap(err, 0, 0.1, 'magma'))
    palette: (i) => { const list = THEME.list.length ? THEME.list : PALETTE; const k = Math.round(Number(i) || 0); return list[((k % list.length) + list.length) % list.length]; },
    cmap: (v, lo = 0, hi = 1, name = 'viridis') => `#${colormap(String(name), (Number(v) - lo) / ((hi - lo) || 1)).map(c => c.toString(16).padStart(2, '0')).join('')}`,
};

// ---------- variables written as .name = expression (core/variables.js) ----------

/** A record's fields as dotted names (res = {adam: {acc: 1}} -> res.adam = {acc: 1}, res.adam.acc = 1). */
function flattenInto(out, name, value) {
    out[name] = value;
    if (isRecord(value)) Object.entries(value).forEach(([k, v]) => flattenInto(out, `${name}.${k}`, v));
}

/**
 * Values of the variables written as .name = expression, in the order
 * their names need (reactive, like a spreadsheet), over `base` (files,
 * inputs, animations). A constant (no names) gives way to a variable of
 * the same name in `base` (a slider's start); a computed one is computed
 * over it. defs: { name: source (a string: an expression) | value }.
 * Returns { values (base and these, records spread into dotted names),
 * errors: { name: message } }.
 */
export function evaluateDefinitions(defs, base = {}) {
    const values = { ...base };
    const errors = {};
    const compiled = {};
    Object.entries(defs || {}).forEach(([name, src]) => {
        if (typeof src !== 'string') { compiled[name] = { value: src, names: [] }; return; }
        // one expression: its continuation lines (tab-indented in the file) go on the same line
        const f = compileFormula(src.replace(/\s*\n\s*/g, ' '), 'python');
        compiled[name] = f.error ? { error: f.error, names: [] } : { f, names: f.names };
    });
    const defined = new Set(Object.keys(compiled));
    // dotted definitions (res.adam) answer to their record's name (res) too
    const owner = (n) => { if (defined.has(n)) return n; const hit = [...defined].find(d => d.startsWith(`${n}.`) || n.startsWith(`${d}.`)); return hit || null; };
    const deps = {};
    Object.entries(compiled).forEach(([name, c]) => { deps[name] = [...new Set(c.names.map(owner).filter(d => d && d !== name))]; });
    // in the order they need: names first; a cycle is flagged on each of its names
    const order = [];
    const state = {};
    const visit = (n, stack) => {
        if (state[n] === 2) return;
        if (state[n] === 1) { stack.slice(stack.indexOf(n)).forEach(m => { errors[m] = `a cycle: ${stack.slice(stack.indexOf(n)).concat(n).join(' → ')}`; }); return; }
        state[n] = 1;
        deps[n].forEach(d => visit(d, stack.concat(n)));
        state[n] = 2;
        order.push(n);
    };
    Object.keys(compiled).forEach(n => visit(n, []));
    order.forEach(name => {
        const c = compiled[name];
        if (errors[name]) return;
        if (c.error) { errors[name] = c.error; return; }
        if (!c.f) {
            if (!(name in base)) flattenInto(values, name, c.value);
            return;
        }
        if (!c.names.length && name in base) return; // a constant: an input of that name wins
        const missing = c.names.filter(n => !(n in values) && !(n in CONSTANTS));
        if (missing.length) { errors[name] = `unknown name${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}${hintFor(missing[0], values)}`; return; }
        try {
            const v = c.f.exec(Object.assign(Object.create(null), values));
            flattenInto(values, name, typeof v === 'boolean' ? v : v);
        } catch (e) {
            errors[name] = e.message;
        }
    });
    return { values: withRecords(values), errors };
}

/** Records for dotted names (summary.adam.acc -> summary = {adam: {acc}}, summary.adam = {acc}), where not set to something else. */
export function withRecords(vars) {
    const out = { ...vars };
    const roots = {};
    Object.keys(vars).forEach(name => {
        if (!name.includes('.')) return;
        const parts = name.split('.');
        // a plain value at a prefix (x = 3 and x.y = 1): no record there
        for (let k = 1; k < parts.length; k++) {
            const prefix = parts.slice(0, k).join('.');
            if (prefix in vars && !isRecord(vars[prefix])) return;
        }
        let node = roots;
        for (let k = 0; k < parts.length - 1; k++) {
            if (!isRecord(node[parts[k]])) node[parts[k]] = {};
            node = node[parts[k]];
        }
        const leaf = parts[parts.length - 1];
        if (!(leaf in node) || !isRecord(vars[name])) node[leaf] = isRecord(vars[name]) ? { ...vars[name], ...(isRecord(node[leaf]) ? node[leaf] : {}) } : vars[name];
    });
    const assign = (node, prefix) => Object.entries(node).forEach(([k, v]) => {
        if (!isRecord(v)) return;
        const name = prefix ? `${prefix}.${k}` : k;
        if (!(name in vars) || isRecord(vars[name])) out[name] = v;
        assign(v, name);
    });
    assign(roots, '');
    return out;
}

/** " (did you mean res[pick]?)" for res.pick when res has no field pick but pick is a variable. */
export function hintFor(name, vars) {
    const m = /^(.+)\.([A-Za-z_]\w*)$/.exec(String(name || ''));
    if (!m) return '';
    const [, base, last] = m;
    const isRec = (base in vars && isRecord(vars[base])) || Object.keys(vars).some(k => k.startsWith(`${base}.`));
    return isRec && last in vars ? ` (did you mean ${base}[${last}]?)` : '';
}

// ---------- colours ----------

// The project's theme colours (core/colors.js; the exported page is given them): @name and palette(i).
let THEME = { names: {}, list: [] };
export function setThemeColors(entries) {
    const list = Array.isArray(entries) ? entries.filter(e => e && e.color) : [];
    THEME = { names: Object.fromEntries(list.map(e => [e.name, e.color])), list: list.map(e => e.color) };
}

/** The theme colours as they are now (a kept drawing's key holds them: elements/plot/plot.live.js). */
export function themeColors() {
    return THEME;
}

/** A colour as CSS: a theme colour (@primary) as its value. */
export function cssColor(v) {
    const s = String(v ?? '').trim();
    if (s.startsWith('@')) return THEME.names[s.slice(1)] || '#ff00ff';
    return s;
}

// the colour settings an object can take a formula for, and where each goes on its node
// the element settings that are colours (in the app: core/gl/elements.js COLOR_PARAMS, given by setColorKeys)
export const COLOR_KEYS = ['bg', 'borderCol', 'fontColor', 'stroke', 'fill', 'accent'];
export function setColorKeys(keys) {
    keys.forEach(k => { if (!COLOR_KEYS.includes(k)) COLOR_KEYS.push(k); });
}

/** Puts colour setting `key` = `value` on an element's node (canvas or exported page). */
export function applyColor(node, key, value) {
    const c = cssColor(value);
    if (!c) return;
    const fill = node.querySelector(':scope > .shape-fill');
    const path = node.querySelector(':scope > svg.path-svg > path');
    if (key === 'bg') (fill || node).style.backgroundColor = c;
    else if (key === 'borderCol') (fill || node).style.borderColor = c;
    else if (key === 'fontColor') node.style.color = c;
    else if (key === 'stroke' && path) path.setAttribute('stroke', c);
    else if (key === 'fill' && path && path.getAttribute('fill') !== 'none') path.setAttribute('fill', c);
    else if (key === 'accent') node.querySelectorAll('input, select').forEach(i => { i.style.accentColor = c; });
}
// Random numbers (histograms sampled from a formula): a seeded generator, so a
// slider moving the distribution moves the same draws instead of new noise.
function mulberry32(seed) {
    let a = (Number(seed) || 1) >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
let rng = mulberry32(1);
/** np.random.seed(n): the generator starts again at n. */
export function reseed(seed) {
    rng = mulberry32(seed);
}

/** Runs `fn` with the random generator started at `seed`. */
export function seeded(seed, fn) {
    const previous = rng;
    rng = mulberry32(seed);
    try {
        return fn();
    } finally {
        rng = previous;
    }
}
const normal = (mu = 0, sigma = 1) => {
    const u = 1 - rng();
    const v = rng();
    return mu + sigma * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};
Object.assign(FUNCTIONS, {
    rand: () => rng(), random: () => rng(), uniform: (a = 0, b = 1) => a + (b - a) * rng(),
    normal, gauss: normal, randn: () => normal(),
    lognormal: (mu = 0, sigma = 1) => Math.exp(normal(mu, sigma)),
    exponential: (scale = 1) => -scale * Math.log(1 - rng()), expovariate: (rate = 1) => -Math.log(1 - rng()) / rate,
    poisson: (lam = 1) => {
        if (lam > 50) return Math.max(0, Math.round(normal(lam, Math.sqrt(lam))));
        const l = Math.exp(-lam);
        let k = 0;
        let p = 1;
        do { k++; p *= rng(); } while (p > l);
        return k - 1;
    },
    binomial: (n = 1, p = 0.5) => { let k = 0; for (let i = 0; i < n; i++) if (rng() < p) k++; return k; },
    randint: (a, b) => a + Math.floor(rng() * (b - a + 1)),
});

/** Names a formula can call, and the constants (suggestions in the formula editors). */
export function formulaNames() {
    return { functions: Object.keys(FUNCTIONS).sort(), constants: Object.keys(CONSTANTS).filter(k => !['True', 'False', 'infty'].includes(k)) };
}

export const CONSTANTS = { pi: Math.PI, e: Math.E, tau: 2 * Math.PI, inf: Infinity, nan: NaN, True: 1, False: 0, infty: Infinity };

// ---------- the expression tree and its evaluation ----------
// Nodes: {t:'num', v} {t:'name', n} {t:'neg', a} {t:'not', a}
//        {t:'op', op, a, b} {t:'call', f, args} {t:'if', c, a, b}

export class FormulaError extends Error {
    constructor(message, line) {
        super(message);
        this.line = line;
    }
}

const BINARY = {
    '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => a / b,
    '//': (a, b) => Math.floor(a / b), '%': (a, b) => ((a % b) + b) % b, '**': Math.pow,
    '<': (a, b) => (a < b ? 1 : 0), '<=': (a, b) => (a <= b ? 1 : 0), '>': (a, b) => (a > b ? 1 : 0),
    '>=': (a, b) => (a >= b ? 1 : 0), '==': (a, b) => (same(a, b) ? 1 : 0), '!=': (a, b) => (same(a, b) ? 0 : 1),
    // 'Adam' in opts (a choice of several), 'da' in name (a text)
    in: (a, b) => (Array.isArray(b) ? (b.some(x => same(x, a)) ? 1 : 0) : typeof b === 'string' ? (b.includes(String(a)) ? 1 : 0) : isRecord(b) ? (String(a) in b ? 1 : 0) : 0),
};

/** A record: a plain object (not a list). */
function isRecord(v) {
    return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

/** The numbers of max(…), sum(…)…: lists and records opened up. */
function spread(args) {
    const out = [];
    const add = (v) => { if (Array.isArray(v)) v.forEach(add); else if (isRecord(v)) Object.values(v).forEach(add); else out.push(v); };
    args.forEach(add);
    return out;
}

/** Equal as Python would say: true == 1, '2' isn't 2. */
export function same(a, b) {
    const n = (v) => (typeof v === 'boolean' ? (v ? 1 : 0) : v);
    return n(a) === n(b);
}

/** A function (env -> number) for a node. */
function compileNode(node) {
    switch (node.t) {
        case 'num': { const v = node.v; return () => v; }
        case 'name': {
            const n = node.n;
            return (env) => {
                if (n in env) return env[n];
                if (n in CONSTANTS) return CONSTANTS[n];
                throw new FormulaError(`unknown name: ${n}`);
            };
        }
        case 'list': {
            const items = node.args.map(compileNode);
            return (env) => items.map(f => f(env));
        }
        case 'record': {
            const items = node.args.map(compileNode);
            const keys = node.keys;
            return (env) => { const o = {}; keys.forEach((k, i) => { o[k] = items[i](env); }); return o; };
        }
        case 'path': {
            const parts = node.parts.map(part => (typeof part === 'string' ? part : compileNode(part.e)));
            return (env) => {
                let name = parts[0];
                let value;
                let isValue = false;
                for (let k = 1; k < parts.length; k++) {
                    const part = parts[k];
                    if (typeof part === 'string') {
                        if (isValue) throw new FormulaError(`.${part}: only names have parts`);
                        name += `.${part}`;
                        continue;
                    }
                    const key = part(env);
                    if (!isValue && name in env && (Array.isArray(env[name]) || typeof env[name] === 'string')) { value = env[name]; isValue = true; }
                    if (isValue && isRecord(value)) {
                        // a record: its field (a record value went on with a key)
                        if (!(String(key) in value)) throw new FormulaError(`no field ${key}`);
                        value = value[String(key)];
                        continue;
                    }
                    if (isValue) {
                        if (!(Array.isArray(value) || typeof value === 'string')) throw new FormulaError('only a list, a text or a record has elements');
                        const i = Math.trunc(Number(key));
                        value = value[i < 0 ? value.length + i : i];
                        if (value === undefined) throw new FormulaError(`no element ${key}`);
                    } else name += `.${typeof key === 'boolean' ? (key ? 'True' : 'False') : key}`;
                }
                if (isValue) return value;
                if (name in env) return env[name];
                throw new FormulaError(`unknown name: ${name}`);
            };
        }
        case 'neg': { const a = compileNode(node.a); return (env) => -a(env); }
        case 'not': { const a = compileNode(node.a); return (env) => (a(env) ? 0 : 1); }
        case 'and': { const a = compileNode(node.a); const b = compileNode(node.b); return (env) => (a(env) ? b(env) : 0); }
        case 'or': { const a = compileNode(node.a); const b = compileNode(node.b); return (env) => (a(env) || b(env)); }
        case 'if': {
            const c = compileNode(node.c); const a = compileNode(node.a); const b = compileNode(node.b);
            return (env) => (c(env) ? a(env) : b(env));
        }
        case 'op': {
            const f = BINARY[node.op];
            const a = compileNode(node.a); const b = compileNode(node.b);
            return (env) => f(a(env), b(env));
        }
        case 'call': {
            const f = FUNCTIONS[node.f];
            if (!f) throw new FormulaError(`unknown function: ${node.f}`);
            const args = node.args.map(compileNode);
            if (args.length === 1) { const a = args[0]; return (env) => f(a(env)); }
            return (env) => f(...args.map(a => a(env)));
        }
        default: throw new FormulaError('cannot read this formula');
    }
}

function namesIn(node, out = new Set()) {
    if (!node || typeof node !== 'object') return out;
    if (node.t === 'name') out.add(node.n);
    // results[opt].acc: only the names inside the brackets are known beforehand
    if (node.t === 'path') node.parts.forEach(part => { if (typeof part !== 'string') namesIn(part.e, out); });
    for (const k of ['a', 'b', 'c']) if (node[k]) namesIn(node[k], out);
    (node.args || []).forEach(a => namesIn(a, out));
    return out;
}

// ---------- lang:python ----------

const PY_TOKEN = /\s*(?:(\d+(?:_\d+)*(?:\.\d*)?(?:[eE][-+]?\d+)?|\.\d+(?:[eE][-+]?\d+)?)|([A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*)|(\*\*|\/\/|<=|>=|==|!=|[-+*/%()<>,=[\]{}:])|('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")|\.([A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*))/y;
const PY_MODULES = /^(?:(?:np|numpy)\.random\.|random\.|math\.|np\.|numpy\.|scipy\.special\.|special\.|sp\.|cmath\.)/;

function tokenizePython(src, line) {
    const out = [];
    let i = 0;
    PY_TOKEN.lastIndex = 0;
    while (i < src.length) {
        if (/^\s*$/.test(src.slice(i))) break;
        PY_TOKEN.lastIndex = i;
        const m = PY_TOKEN.exec(src);
        if (!m) throw new FormulaError(`can't read “${src.slice(i).trim().slice(0, 12)}”`, line);
        if (m[1] !== undefined) out.push({ k: 'num', v: Number(m[1].replace(/_/g, '')) });
        else if (m[2] !== undefined) {
            const word = m[2].replace(PY_MODULES, '');
            out.push(['and', 'or', 'not', 'if', 'else', 'in'].includes(word) ? { k: 'op', v: word } : { k: 'name', v: word });
        } else if (m[4] !== undefined) out.push({ k: 'str', v: m[4].slice(1, -1).replace(/\\(.)/g, '$1') });
        else if (m[5] !== undefined) out.push({ k: 'attr', v: m[5] }); // .acc after results[opt]
        else out.push({ k: 'op', v: m[3] });
        i = PY_TOKEN.lastIndex;
    }
    return out;
}

function parsePythonExpr(tokens, line) {
    let p = 0;
    const peek = () => tokens[p];
    const isOp = (v) => tokens[p] && tokens[p].k === 'op' && tokens[p].v === v;
    const expect = (v) => {
        if (!isOp(v)) throw new FormulaError(`expected “${v}”`, line);
        p++;
    };
    const ternary = () => {
        const a = orExpr();
        if (isOp('if')) {
            p++;
            const c = orExpr();
            expect('else');
            const b = ternary();
            return { t: 'if', c, a, b };
        }
        return a;
    };
    const orExpr = () => {
        let a = andExpr();
        while (isOp('or')) { p++; a = { t: 'or', a, b: andExpr() }; }
        return a;
    };
    const andExpr = () => {
        let a = notExpr();
        while (isOp('and')) { p++; a = { t: 'and', a, b: notExpr() }; }
        return a;
    };
    const notExpr = () => {
        if (isOp('not')) { p++; return { t: 'not', a: notExpr() }; }
        return compare();
    };
    const compare = () => {
        let a = sum();
        let right = null; // the last compared term: 0 < x < 1 is 0 < x and x < 1, as in Python
        for (;;) {
            if (peek() && peek().k === 'op' && ['<', '<=', '>', '>=', '==', '!='].includes(peek().v)) {
                const op = tokens[p++].v;
                const b = sum();
                a = right ? { t: 'and', a, b: { t: 'op', op, a: right, b } } : { t: 'op', op, a, b };
                right = b;
            } else if (isOp('in')) {
                p++;
                a = { t: 'op', op: 'in', a, b: sum() };
            } else if (isOp('not') && tokens[p + 1] && tokens[p + 1].k === 'op' && tokens[p + 1].v === 'in') {
                p += 2;
                a = { t: 'not', a: { t: 'op', op: 'in', a, b: sum() } };
            } else return a;
        }
    };
    const sum = () => {
        let a = product();
        while (isOp('+') || isOp('-')) { const op = tokens[p++].v; a = { t: 'op', op, a, b: product() }; }
        return a;
    };
    const product = () => {
        let a = unary();
        while (isOp('*') || isOp('/') || isOp('//') || isOp('%')) { const op = tokens[p++].v; a = { t: 'op', op, a, b: unary() }; }
        return a;
    };
    const unary = () => {
        if (isOp('-')) { p++; return { t: 'neg', a: unary() }; }
        if (isOp('+')) { p++; return unary(); }
        return power();
    };
    const power = () => {
        const base = atom();
        if (isOp('**')) { p++; return { t: 'op', op: '**', a: base, b: unary() }; }
        return base;
    };
    const atom = () => {
        const tok = tokens[p];
        if (!tok) throw new FormulaError('the formula ends too early', line);
        if (tok.k === 'num') { p++; return { t: 'num', v: tok.v }; }
        if (tok.k === 'str') { p++; return { t: 'num', v: tok.v }; } // a text value (compared with ==, in)
        if (tok.k === 'name') {
            p++;
            if (isOp('(')) {
                p++;
                const args = [];
                if (!isOp(')')) {
                    args.push(ternary());
                    while (isOp(',')) { p++; args.push(ternary()); }
                }
                expect(')');
                if (!FUNCTIONS[tok.v]) throw new FormulaError(`unknown function: ${tok.v}`, line);
                return { t: 'call', f: tok.v, args };
            }
            // results[opt].acc: the name results.<opt's value>.acc (opts[0]: an element of a list)
            if (isOp('[')) {
                const parts = [tok.v];
                while (isOp('[') || (tokens[p] && tokens[p].k === 'attr')) {
                    if (tokens[p].k === 'attr') { parts.push(tokens[p++].v); continue; }
                    p++;
                    parts.push({ e: ternary() });
                    expect(']');
                }
                return { t: 'path', parts };
            }
            return { t: 'name', n: tok.v };
        }
        if (isOp('(')) {
            p++;
            const e = ternary();
            expect(')');
            return e;
        }
        // a list: [1, 2, 'a']
        if (isOp('[')) {
            p++;
            const args = [];
            while (!isOp(']')) {
                args.push(ternary());
                if (!isOp(',')) break;
                p++;
            }
            expect(']');
            return { t: 'list', args };
        }
        // a record (a named tuple): {adam: 0.91, 'my run': 1, opt: {lr: 0.01}}
        if (isOp('{')) {
            p++;
            const keys = [];
            const args = [];
            while (!isOp('}')) {
                const k = tokens[p];
                if (!k || (k.k !== 'name' && k.k !== 'str' && k.k !== 'num')) throw new FormulaError('a record\'s keys are names or texts: {adam: 0.91}', line);
                p++;
                expect(':');
                keys.push(String(k.v));
                args.push(ternary());
                if (!isOp(',')) break;
                p++;
            }
            expect('}');
            return { t: 'record', keys, args };
        }
        throw new FormulaError(`unexpected “${tok.v}”`, line);
    };
    const tree = ternary();
    if (p < tokens.length) throw new FormulaError(`unexpected “${tokens[p].v}”`, line);
    return tree;
}

/** Statements of lang:python: [{ name | null, tree }]. */
/** A line without its # comment (a # inside quotes, '#dc2626', is text). */
export function withoutComment(line) {
    let quote = null;
    for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (quote) {
            if (c === '\\') i++;
            else if (c === quote) quote = null;
        } else if (c === "'" || c === '"') quote = c;
        else if (c === '#') return line.slice(0, i);
    }
    return line;
}

function parsePython(code) {
    const statements = [];
    let pending = '';
    let pendingLine = 0;
    String(code || '').split('\n').forEach((raw, i) => {
        const text = withoutComment(raw).trim();
        if (!text && !pending) return;
        if (!pending) pendingLine = i + 1;
        pending = pending ? `${pending} ${text}` : text;
        const depth = (pending.match(/\(/g) || []).length - (pending.match(/\)/g) || []).length;
        if (depth > 0 || /[\\,+\-*/]$/.test(pending)) { pending = pending.replace(/\\$/, ''); return; }
        statements.push(pythonStatement(pending, pendingLine));
        pending = '';
    });
    if (pending) statements.push(pythonStatement(pending, pendingLine));
    return statements;
}

function pythonStatement(text, line) {
    const m = text.match(/^(?:return\s+)?(?:([A-Za-z_][A-Za-z0-9_]*)\s*=(?!=))?\s*([\s\S]+)$/);
    const name = m && m[1] ? m[1] : null;
    const body = m ? m[2] : text;
    return { name, tree: parsePythonExpr(tokenizePython(body, line), line), line };
}

// ---------- lang:latex ----------

const GREEK = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'varepsilon', 'zeta', 'eta', 'theta', 'vartheta', 'iota', 'kappa',
    'lambda', 'mu', 'nu', 'xi', 'rho', 'varrho', 'sigma', 'varsigma', 'tau', 'upsilon', 'phi', 'varphi', 'chi', 'psi', 'omega',
    'Gamma', 'Delta', 'Theta', 'Lambda', 'Xi', 'Pi', 'Sigma', 'Upsilon', 'Phi', 'Psi', 'Omega', 'ell'];
const LATEX_FUNCS = { sin: 'sin', cos: 'cos', tan: 'tan', sec: 'sec', csc: 'csc', cot: 'cot', arcsin: 'asin', arccos: 'acos',
    arctan: 'atan', sinh: 'sinh', cosh: 'cosh', tanh: 'tanh', exp: 'exp', ln: 'log', log: 'log', lg: 'log10',
    max: 'max', min: 'min', erf: 'erf', sgn: 'sign', operatorname: null };
const LATEX_IGNORE = new Set([',', ';', ':', '!', ' ', 'quad', 'qquad', 'displaystyle', 'textstyle', 'limits', 'left', 'right',
    'big', 'Big', 'bigg', 'Bigg', 'bigl', 'bigr', 'Bigl', 'Bigr', 'mathrm_space']);

function tokenizeLatex(src, line) {
    const out = [];
    let i = 0;
    while (i < src.length) {
        const ch = src[i];
        if (/\s/.test(ch)) { i++; continue; }
        if (ch === '\\') {
            const m = src.slice(i + 1).match(/^([A-Za-z]+|.)/);
            if (!m) throw new FormulaError('a lone \\ at the end', line);
            i += 1 + m[1].length;
            if (LATEX_IGNORE.has(m[1])) continue;
            if (m[1] === '{' || m[1] === '}') { out.push({ k: 'op', v: m[1] === '{' ? '(' : ')' }); continue; }
            if (m[1] === '\\') { out.push({ k: 'op', v: ';' }); continue; }
            out.push({ k: 'cmd', v: m[1] });
            continue;
        }
        const num = src.slice(i).match(/^(\d+(?:\.\d*)?|\.\d+)/);
        if (num) { out.push({ k: 'num', v: Number(num[1]) }); i += num[1].length; continue; }
        if (/[A-Za-z]/.test(ch)) { out.push({ k: 'letter', v: ch }); i++; continue; }
        if ('+-*/^_(){}[]|=,<>!'.includes(ch)) { out.push({ k: 'op', v: ch }); i++; continue; }
        throw new FormulaError(`can't read “${ch}”`, line);
    }
    return out;
}

function parseLatexExpr(tokens, line) {
    let p = 0;
    let absDepth = 0;
    const tok = () => tokens[p];
    const isOp = (v) => tokens[p] && tokens[p].k === 'op' && tokens[p].v === v;
    const isCmd = (v) => tokens[p] && tokens[p].k === 'cmd' && tokens[p].v === v;
    const expect = (v) => {
        if (!isOp(v)) throw new FormulaError(`expected “${v}”`, line);
        p++;
    };
    const group = () => {           // {…} or one token
        if (isOp('{')) { p++; const e = sum(); expect('}'); return e; }
        return atomNoImplicit();
    };
    const textGroup = () => {       // {name} as text
        expect('{');
        let s = '';
        while (tok() && !isOp('}')) { const t = tokens[p++]; s += t.k === 'num' ? String(t.v) : t.v; }
        expect('}');
        return s;
    };
    const sum = () => {
        let a = term();
        while (isOp('+') || isOp('-')) { const op = tokens[p++].v; a = { t: 'op', op, a, b: term() }; }
        return a;
    };
    const startsFactor = () => {
        const t = tok();
        if (!t) return false;
        if (t.k === 'num' || t.k === 'letter') return true;
        if (t.k === 'cmd') return !['cdot', 'times', 'div', 'right'].includes(t.v);
        if (t.k === 'op') return t.v === '(' || t.v === '[' || t.v === '{' || (t.v === '|' && absDepth === 0);
        return false;
    };
    const term = (stopAtFunction = false) => {
        let a = unary();
        for (;;) {
            if (isCmd('cdot') || isCmd('times') || isOp('*')) { p++; a = { t: 'op', op: '*', a, b: unary() }; continue; }
            if (isCmd('div') || isOp('/')) { p++; a = { t: 'op', op: '/', a, b: unary() }; continue; }
            if (startsFactor()) {
                if (stopAtFunction && tok().k === 'cmd' && tok().v in LATEX_FUNCS) break;
                a = { t: 'op', op: '*', a, b: power() };
                continue;
            }
            break;
        }
        return a;
    };
    const unary = () => {
        if (isOp('-')) { p++; return { t: 'neg', a: unary() }; }
        if (isOp('+')) { p++; return unary(); }
        return power();
    };
    const power = () => {
        let base = atom();
        if (isOp('^')) {
            p++;
            const exp = isOp('-') ? (p++, { t: 'neg', a: group() }) : group();
            if (base.t === 'name' && base.n === 'e') return { t: 'call', f: 'exp', args: [exp] };
            base = { t: 'op', op: '**', a: base, b: exp };
        }
        if (isOp('!')) { p++; base = { t: 'call', f: 'factorial', args: [base] }; }
        return base;
    };
    const subscript = (name) => {
        if (!isOp('_')) return name;
        p++;
        if (isOp('{')) return `${name}_${textGroup()}`;
        const t = tokens[p++];
        if (!t) throw new FormulaError('a _ at the end', line);
        return `${name}_${t.k === 'num' ? t.v : t.v}`;
    };
    const fnArgument = () => {
        if (isOp('(') || isOp('[')) {
            const close = isOp('(') ? ')' : ']';
            p++;
            const args = [sum()];
            while (isOp(',')) { p++; args.push(sum()); }
            expect(close);
            return args;
        }
        return [term(true)];
    };
    const atomNoImplicit = () => {
        const t = tok();
        if (!t) throw new FormulaError('the formula ends too early', line);
        if (t.k === 'num') { p++; return { t: 'num', v: t.v }; }
        if (t.k === 'letter') { p++; return { t: 'name', n: subscript(t.v) }; }
        return atom();
    };
    const atom = () => {
        const t = tok();
        if (!t) throw new FormulaError('the formula ends too early', line);
        if (t.k === 'num' || t.k === 'letter') return atomNoImplicit();
        if (t.k === 'op') {
            if (t.v === '(' || t.v === '[' || t.v === '{') {
                const close = { '(': ')', '[': ']', '{': '}' }[t.v];
                p++;
                const e = sum();
                expect(close);
                return e;
            }
            if (t.v === '|') {
                p++;
                absDepth++;
                const e = sum();
                absDepth--;
                expect('|');
                return { t: 'call', f: 'abs', args: [e] };
            }
            throw new FormulaError(`unexpected “${t.v}”`, line);
        }
        // a command
        p++;
        const c = t.v;
        if (c === 'frac' || c === 'dfrac' || c === 'tfrac') return { t: 'op', op: '/', a: group(), b: group() };
        if (c === 'sqrt') {
            if (isOp('[')) {
                p++;
                const n = sum();
                expect(']');
                return { t: 'op', op: '**', a: group(), b: { t: 'op', op: '/', a: { t: 'num', v: 1 }, b: n } };
            }
            return { t: 'call', f: 'sqrt', args: [group()] };
        }
        if (c === 'pi') return { t: 'name', n: 'pi' };
        if (c === 'infty') return { t: 'num', v: Infinity };
        if (c === 'mathrm' || c === 'text' || c === 'mathit' || c === 'operatorname') {
            const name = subscript(textGroup());
            if (FUNCTIONS[name] && (isOp('(') || isOp('['))) return { t: 'call', f: name, args: fnArgument() };
            return { t: 'name', n: name };
        }
        if (c in LATEX_FUNCS) {
            let exponent = null;
            if (isOp('^')) { p++; exponent = group(); }
            const call = { t: 'call', f: LATEX_FUNCS[c], args: fnArgument() };
            return exponent ? { t: 'op', op: '**', a: call, b: exponent } : call;
        }
        if (GREEK.includes(c)) return { t: 'name', n: subscript(c) };
        throw new FormulaError(`\\${c} isn't understood in a formula`, line);
    };
    const tree = sum();
    if (p < tokens.length) throw new FormulaError(`unexpected “${tokens[p].v}”`, line);
    return tree;
}

/** Statements of lang:latex: lines (or \\) of "name = …", "f(x) = …" or a bare expression. */
function parseLatex(code) {
    const statements = [];
    String(code || '').replace(/\$/g, '').split('\n').forEach((raw, i) => {
        raw.split(/\\\\/).forEach(part => {
            const text = part.replace(/%.*$/, '').trim();
            if (!text) return;
            const tokens = tokenizeLatex(text, i + 1);
            const eq = tokens.findIndex(t => t.k === 'op' && t.v === '=');
            let name = null;
            let rhs = tokens;
            if (eq >= 0) {
                const lhs = tokens.slice(0, eq);
                rhs = tokens.slice(eq + 1);
                // "y =", "\sigma_2 =": a name; "f(x) =" or anything else: the output
                if (lhs.length && (lhs[0].k === 'letter' || lhs[0].k === 'cmd') && !lhs.some(t => t.k === 'op' && t.v === '(')) {
                    const tree = parseLatexExpr(lhs, i + 1);
                    if (tree.t === 'name') name = tree.n;
                }
            }
            statements.push({ name, tree: parseLatexExpr(rhs, i + 1), line: i + 1 });
        });
    });
    return statements;
}

// ---------- formulas ----------

export const LANGUAGES = ['python', 'latex'];
const PARSERS = { python: parsePython, latex: parseLatex };
const formulaCache = new Map();

/**
 * Reads a formula once: { evaluate(vars) -> (x -> y), names, error }.
 * The result is the variable `y` if a line sets it, else the last line.
 */
export function compileFormula(code, lang = 'python') {
    const key = `${lang}\u0000${code}`;
    if (formulaCache.has(key)) return formulaCache.get(key);
    let result;
    try {
        const parse = PARSERS[lang];
        if (!parse) throw new FormulaError(`unknown language: ${lang} (${LANGUAGES.join(', ')})`);
        const statements = parse(code);
        if (!statements.length) throw new FormulaError('no formula');
        const steps = statements.map(s => ({ name: s.name, run: compileNode(s.tree), line: s.line }));
        const outIndex = (() => {
            for (let i = steps.length - 1; i >= 0; i--) if (steps[i].name === 'y') return i;
            return steps.length - 1;
        })();
        const names = new Set();
        statements.forEach(s => namesIn(s.tree, names));
        statements.forEach(s => s.name && names.delete(s.name));
        names.delete('x');
        Object.keys(CONSTANTS).forEach(n => names.delete(n));
        result = {
            error: null,
            names: [...names],
            /** Runs every line on `env` (names set there): the last line's value. */
            exec(env) {
                let out = NaN;
                for (const step of steps) {
                    try {
                        out = step.run(env);
                    } catch (e) {
                        if (e instanceof FormulaError && e.line === undefined) e.line = step.line;
                        throw e;
                    }
                    if (step.name) env[step.name] = out;
                }
                return out;
            },
            evaluate(vars) {
                return (x) => {
                    const env = Object.assign(Object.create(null), vars, { x });
                    let out = NaN;
                    for (let i = 0; i <= outIndex; i++) {
                        const step = steps[i];
                        let v;
                        try {
                            v = step.run(env);
                        } catch (e) {
                            if (e instanceof FormulaError && e.line === undefined) e.line = step.line;
                            throw e;
                        }
                        if (step.name) env[step.name] = v;
                        if (i === outIndex) out = v;
                    }
                    return typeof out === 'number' ? out : Number(out);
                };
            },
        };
    } catch (e) {
        result = { error: e.line ? `line ${e.line}: ${e.message}` : e.message, names: [], evaluate: null, exec: null };
    }
    if (formulaCache.size > 500) formulaCache.clear();
    formulaCache.set(key, result);
    return result;
}

// ---------- what the plots share with the rest (elements/plot/plot.live.js) ----------

export const LAYER_KINDS = ['curve', 'fill', 'parametric', 'vline', 'hline', 'point', 'text', 'points', 'line', 'hist', 'bar', 'heatmap', 'contour', 'quiver'];
export const PALETTE = ['#2563eb', '#dc2626', '#16a34a', '#d97706', '#7c3aed', '#0891b2'];

// small helpers (the plots' too)
export const num = (v, d) => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? d : Number(v));
export const isSet = (v) => v !== '' && v !== null && v !== undefined && Number.isFinite(Number(v));
export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------- results kept: a drawing asks for the same ones several times ----------
// (the ranges, then the plot; the canvas and its thumbnail; the slide shown
// again): computed again only when their inputs changed (elements/plot/plot.live.js)

let keeping = true; // off: computed every time (core/caches.js, the editor's switch)

/** Results kept or not (the editor's caches switch, core/caches.js). */
export function keepResults(on) {
    keeping = Boolean(on);
}

/** A map that forgets the oldest entries past `size`: `kept(key, compute)`. */
export function keptResults(size) {
    const map = new Map();
    return (key, compute) => {
        if (!keeping) return compute();
        if (map.has(key)) {
            const got = map.get(key);
            map.delete(key); map.set(key, got); // used last: kept longest
            return got;
        }
        const value = compute();
        map.set(key, value);
        if (map.size > size) map.delete(map.keys().next().value);
        return value;
    };
}
// numbers JSON would write as null (NaN, ±Infinity): written apart, or a NaN and a null would share a key
const exactNumbers = (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? `#${v}` : v);

/** A key of `parts` (vars included: a value changed, another key), or null (can't be written: not kept). */
export function resultKey(parts) {
    try { return JSON.stringify(parts, exactNumbers); } catch (e) { return null; }
}

// ---------- colour maps (cmap() in formulas, heatmaps) ----------

const COLORMAPS = {
    viridis: ['#440154', '#482878', '#3e4989', '#31688e', '#26828e', '#1f9e89', '#35b779', '#6ece58', '#b5de2b', '#fde725'],
    magma: ['#000004', '#1c1044', '#4f127b', '#812581', '#b5367a', '#e55964', '#fb8761', '#fec287', '#fcfdbf'],
    coolwarm: ['#3b4cc0', '#6889ee', '#9abbff', '#c9d7f0', '#edd1c2', '#f7a889', '#e26952', '#b40426'],
    blues: ['#f7fbff', '#c6dbef', '#6baed6', '#2171b5', '#08306b'],
    gray: ['#000000', '#ffffff'],
};
export const COLORMAP_NAMES = Object.keys(COLORMAPS);

function hexRgb(h) {
    return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
}

/** [r, g, b] of colour map `name` at t in 0..1. */
export function colormap(name, t) {
    const stops = COLORMAPS[name] || COLORMAPS.viridis;
    const x = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0)) * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.floor(x));
    const a = hexRgb(stops[i]);
    const b = hexRgb(stops[i + 1]);
    const f = x - i;
    return a.map((c, k) => Math.round(c + (b[k] - c) * f));
}

// ---------- live values in a page ----------

/** Objects whose settings are formulas (data-glbind, core/bindings.js): moved, sized, turned, shown for these values. */
// ---------- connectors in an exported page (core/connectors.js, kept in step) ----------

const SIDE_NORMALS = { top: [0, -1], right: [1, 0], bottom: [0, 1], left: [-1, 0], center: [0, 0] };

function boxAnchor(box, side) {
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const local = { top: [0, -box.height / 2], right: [box.width / 2, 0], bottom: [0, box.height / 2], left: [-box.width / 2, 0], center: [0, 0] }[side] || [0, 0];
    const a = (box.rotate || 0) * Math.PI / 180;
    const turn = ([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
    const [dx, dy] = turn(local);
    return { point: [cx + dx, cy + dy], normal: turn(SIDE_NORMALS[side] || [0, 0]) };
}

function boxFacing(box, toward) {
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const a = -(box.rotate || 0) * Math.PI / 180;
    const vx = toward[0] - cx;
    const vy = toward[1] - cy;
    const lx = vx * Math.cos(a) - vy * Math.sin(a);
    const ly = vx * Math.sin(a) + vy * Math.cos(a);
    return Math.abs(lx) / (box.width || 1) >= Math.abs(ly) / (box.height || 1) ? (lx >= 0 ? 'right' : 'left') : (ly >= 0 ? 'bottom' : 'top');
}

function connectorRoute(a, na, b, nb, kind) {
    const dist = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    if (kind === 'curved') {
        const k = Math.max(30, dist * 0.4);
        const dir = (n, from, to) => (n[0] || n[1] ? n : [(to[0] - from[0]) / dist, (to[1] - from[1]) / dist]);
        const da = dir(na, a, b);
        const db = dir(nb, b, a);
        return { points: [a, [a[0] + da[0] * k, a[1] + da[1] * k], [b[0] + db[0] * k, b[1] + db[1] * k], b], bezier: true };
    }
    if (kind === 'elbow') {
        const horizontal = (n) => Math.abs(n[0]) >= Math.abs(n[1]) && (n[0] || n[1]);
        const ha = na[0] || na[1] ? horizontal(na) : Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]);
        const hb = nb[0] || nb[1] ? horizontal(nb) : ha;
        let pts;
        if (ha && hb) { const mx = (a[0] + b[0]) / 2; pts = [a, [mx, a[1]], [mx, b[1]], b]; }
        else if (!ha && !hb) { const my = (a[1] + b[1]) / 2; pts = [a, [a[0], my], [b[0], my], b]; }
        else if (ha) pts = [a, [b[0], a[1]], b];
        else pts = [a, [a[0], b[1]], b];
        return { points: pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 0.01), bezier: false };
    }
    return { points: [a, b], bezier: false };
}

/** Lines attached to shapes that moved (data-glconnect): redrawn from where the shapes are now. */
function liveConnectors(root) {
    within(root, '[data-glconnect]').forEach(node => {
        let spec;
        try { spec = JSON.parse(node.getAttribute('data-glconnect')); } catch (e) { return; }
        const scope = node.parentElement || root;
        const boxOf = (end) => {
            if (!end) return null;
            // a version not shown (export/versions.js): its copy skipped
            const t = scope.querySelector(`:scope > [data-glid="${end.id}"]:not([data-glv]:not(.gl-von))`);
            if (!t) return null;
            const px = (v) => parseFloat(v) || 0;
            const rot = /rotate\((-?[\d.]+)deg\)/.exec(t.style.transform || '');
            return { x: px(t.style.left), y: px(t.style.top), width: px(t.style.width), height: px(t.style.height), rotate: rot ? Number(rot[1]) : 0, off: t.classList.contains('gl-off') };
        };
        const A0 = boxOf(spec.from);
        const B0 = boxOf(spec.to);
        if (!A0 && !B0) return;
        // hidden by its own condition (liveBindings), or one of its ends hidden
        node.classList.toggle('gl-off', node.hasAttribute('data-gloffself') || Boolean((A0 && A0.off) || (B0 && B0.off)));
        const centre = (b) => [b.x + b.width / 2, b.y + b.height / 2];
        const freeA = (spec.free && spec.free[0]) || [0, 0];
        const freeB = (spec.free && spec.free[1]) || [0, 0];
        const end = (box, e, other, free) => (box ? boxAnchor(box, e.side === 'auto' ? boxFacing(box, other) : e.side) : { point: free, normal: [0, 0] });
        const A = end(A0, spec.from, B0 ? centre(B0) : freeB, freeA);
        const B = end(B0, spec.to, A0 ? centre(A0) : freeA, freeB);
        const { points, bezier } = connectorRoute(A.point, A.normal, B.point, B.normal, spec.route);
        let x = Math.min(...points.map(p => p[0]));
        let y = Math.min(...points.map(p => p[1]));
        let w = Math.max(...points.map(p => p[0])) - x;
        let h = Math.max(...points.map(p => p[1])) - y;
        if (w < 1) { x -= (1 - w) / 2; w = 1; }
        if (h < 1) { y -= (1 - h) / 2; h = 1; }
        Object.assign(node.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
        const svg = node.querySelector('svg');
        const path = svg && svg.querySelector(':scope > path'); // the line (an arrowhead's path is in <defs>)
        if (!path) return;
        svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
        const P = (p) => `${(p[0] - x).toFixed(2)},${(p[1] - y).toFixed(2)}`;
        let d = `M${P(points[0])}`;
        if (bezier) d += ` C${P(points[1])} ${P(points[2])} ${P(points[3])}`;
        else d += points.slice(1).map(p => ` L${P(p)}`).join('');
        path.setAttribute('d', d);
    });
}

function liveBindings(root, vars) {
    within(root, '[data-glbind]').forEach(node => {
        let formulas;
        try { formulas = JSON.parse(node.getAttribute('data-glbind')); } catch (e) { return; }
        const value = (code) => {
            const f = compileFormula(String(code), 'python');
            if (f.error || f.names.some(n => !(n in vars))) return NaN;
            try { const v = f.exec(Object.assign(Object.create(null), vars)); return typeof v === 'boolean' ? (v ? 1 : 0) : Number(v); } catch (e) { return NaN; }
        };
        // a circle: its box from the centre and radius (formulas or their values)
        if (formulas.__circle) {
            const base = formulas.__circle;
            const pick = (k) => (formulas[k] !== undefined ? value(formulas[k]) : Number(base[k]));
            const cx = pick('cx');
            const cy = pick('cy');
            const r = Math.max(0, pick('r'));
            if ([cx, cy, r].every(Number.isFinite)) {
                node.style.left = `${cx - r}px`;
                node.style.top = `${cy - r}px`;
                node.style.width = `${2 * r}px`;
                node.style.height = `${2 * r}px`;
            }
        }
        Object.entries(formulas).forEach(([key, code]) => {
            if (key.startsWith('__')) return;
            const f = compileFormula(String(code), 'python');
            if (f.error || f.names.some(n => !(n in vars))) return;
            let v;
            try { v = f.exec(Object.assign(Object.create(null), vars)); } catch (e) { return; }
            if (COLOR_KEYS.includes(key)) { if (typeof v === 'string') applyColor(node, key, v); return; }
            v = typeof v === 'boolean' ? (v ? 1 : 0) : Number(v);
            if (!Number.isFinite(v)) return;
            const px = `${Math.round(v * 1000) / 1000}px`;
            switch (key) {
                case 'x': node.style.left = px; break;
                case 'y': node.style.top = px; break;
                case 'width': node.style.width = px; break;
                case 'height': node.style.height = px; break;
                case 'rotate': node.style.transform = v ? `rotate(${v}deg)` : ''; break;
                case 'opacity': node.style.opacity = String(Math.max(0, Math.min(1, v))); break;
                case 'visible': node.classList.toggle('gl-off', !v); node.toggleAttribute('data-gloffself', !v); break;
                case 'fontSize': node.style.fontSize = px; break;
                case 'borderWidth': node.style.borderWidth = px; break;
                default: break; // other settings: their starting value (they need the whole object redrawn)
            }
        });
    });
    liveConnectors(root);
}

/** Nodes of `root` matching `selector`, but not inside the print pages (unless `root` is one). */
export function within(root, selector) {
    const inPrint = root.classList && root.classList.contains('print-page');
    return [...root.querySelectorAll(selector)].filter(n => inPrint || !n.closest('.print-pages'));
}

/** The value \\var{name} shows: a variable, or a path picked by others (results[opt].acc); undefined if none. */
export function variableValue(name, vars) {
    if (name in vars) return vars[name];
    if (!name.includes('[')) return undefined;
    const f = compileFormula(name, 'python');
    if (f.error || f.names.some(n => !(n in vars))) return undefined;
    try { return f.exec(Object.assign(Object.create(null), vars)); } catch (e) { return undefined; }
}

const LIVE_PARTS = [];

/** An element's part of liveUpdate: `part(root, vars)` after the values shown (a plot drawn again). */
export function registerLive(part) {
    LIVE_PARTS.push(part);
}

/** Shows the variables' current values in `root`, and what elements registered (registerLive): plots drawn again. */
export function liveUpdate(root, vars) {
    if (!root) return;
    liveBindings(root, vars);
    liveInputs(root, vars);
    within(root, '[data-glvar]').forEach(node => {
        if (node.tagName === 'INPUT') return;
        const name = node.getAttribute('data-glvar');
        const value = variableValue(name, vars);
        if (value === undefined) return;
        const text = formatValue(value, node.getAttribute('data-glfmt') || '');
        if (node.classList.contains('gl-var')) node.textContent = text;
        else node.innerHTML = `<span class="mord">${esc(text)}</span>`; // inside KaTeX math
    });
    within(root, 'input[data-glslider]').forEach(input => {
        const name = input.getAttribute('data-glslider');
        if (name in vars && input !== document.activeElement && Number(input.value) !== Number(vars[name])) input.value = vars[name];
    });
    LIVE_PARTS.forEach(part => part(root, vars)); // the elements' own (plots: elements/plot/plot.live.js)
}

/**
 * Sliders in `root` (input[data-glslider]) set their variable; `onChange(name,
 * value)` after each move. One set of listeners on `root`, so sliders added
 * later (the presenter view's copies of a slide) work too. Clicks and keys
 * on a slider stay there (they don't change slide or start a drag).
 */
export function bindSliders(root, vars, onChange) {
    if (!root || root._glSliders) return;
    root._glSliders = true;
    // sliders, and the other inputs (checkbox, number box, text box, choice)
    const control = (e) => (e.target && e.target.closest ? e.target.closest('input[data-glslider], [data-glinput]') : null);
    ['pointerdown', 'mousedown', 'click', 'dblclick', 'keydown', 'wheel', 'touchstart'].forEach(t => root.addEventListener(t, (e) => {
        if (control(e)) e.stopPropagation();
    }));
    root.addEventListener('input', (e) => {
        const node = control(e);
        if (!node) return;
        let name;
        let value;
        if (node.hasAttribute('data-glslider')) { name = node.getAttribute('data-glslider'); value = Number(node.value); }
        else { name = node.getAttribute('data-glinput'); value = readControl(node); }
        if (value === undefined) return;
        vars[name] = value;
        onChange(name, value);
    });
    // a colour key's legend (elements/colorkey, data-gltype="keys"): a click on a key turns it off or on;
    // its variable is the list of keys on
    root.addEventListener('click', (e) => {
        const key = e.target && e.target.closest ? e.target.closest('[data-glkey]') : null;
        const box = key && key.closest('[data-glinput][data-gltype="keys"]');
        if (!box || box.getAttribute('data-glclickable') === 'no') return;
        key.classList.toggle('off');
        const name = box.getAttribute('data-glinput');
        const value = [...box.querySelectorAll('[data-glkey]')].filter(k => !k.classList.contains('off')).map(k => k.getAttribute('data-glkey'));
        vars[name] = value;
        onChange(name, value);
    });
    // A clicked input keeps the keys until Esc or Enter (or a click
    // elsewhere): they let go of it, without ending the slide show. (In
    // full screen the browser keeps Esc for leaving full screen: Enter then.)
    root.addEventListener('keydown', (e) => {
        const node = control(e);
        if (node && (e.key === 'Escape' || e.key === 'Enter')) {
            e.preventDefault();
            node.blur();
        }
    });
}

// ---------- inputs: checkbox, number box, text box, choice ----------
// <input / select data-glinput="name" data-gltype="bool | number | text | choice | choices">

/** The value a control holds (undefined when it isn't one yet: a number box half typed). */
function readControl(node) {
    const type = node.getAttribute('data-gltype');
    if (type === 'bool') return node.checked;
    if (type === 'number') {
        const v = Number(node.value);
        if (node.value === '' || !Number.isFinite(v)) return undefined;
        const lo = node.min !== '' ? Number(node.min) : -Infinity;
        const hi = node.max !== '' ? Number(node.max) : Infinity;
        return Math.min(Math.max(v, lo), hi);
    }
    if (type === 'choices') return [...node.selectedOptions].map(o => o.value);
    return node.value;
}

/** Where the controls in `root` start, as the page writes them (not where they were moved): { name: value }. */
export function controlStarts(root) {
    const out = {};
    within(root, 'input[data-glslider]').forEach(node => { out[node.getAttribute('data-glslider')] = Number(node.defaultValue); });
    within(root, '[data-glinput]').forEach(node => {
        const type = node.getAttribute('data-gltype');
        let value;
        if (type === 'bool') value = node.defaultChecked;
        else if (node.tagName === 'SELECT') {
            const picked = [...node.options].filter(o => o.defaultSelected).map(o => o.value);
            value = type === 'choices' ? picked : (picked[0] ?? (node.options[0] ? node.options[0].value : ''));
        } else if (type === 'number') {
            value = Number(node.defaultValue);
            if (node.defaultValue === '' || !Number.isFinite(value)) return;
        } else if (node.tagName === 'INPUT') value = node.defaultValue;
        else return; // a colour key's legend: its keys, not a start
        out[node.getAttribute('data-glinput')] = value;
    });
    return out;
}

/** A colour key's legend with only:"=pick": the keys not listed now hidden. */
function liveOnly(root, vars) {
    within(root, '[data-glonly]').forEach(node => {
        const code = node.getAttribute('data-glonly');
        let v = variableValue(code, vars);
        if (v === undefined) {
            const f = compileFormula(code, 'python');
            if (f.error || f.names.some(n => !(n in vars))) return;
            try { v = f.exec(Object.assign(Object.create(null), vars)); } catch (e) { return; }
        }
        const list = (Array.isArray(v) ? v : [v]).map(String);
        node.querySelectorAll('[data-glkey]').forEach(k => { const out = !list.includes(k.getAttribute('data-glkey')); k.classList.toggle('unlisted', out); k.style.display = out ? 'none' : 'flex'; });
    });
}

/** Shows the variables' values in the controls of `root` (not the one being typed in). */
function liveInputs(root, vars) {
    liveOnly(root, vars);
    within(root, '[data-glinput]').forEach(node => {
        const name = node.getAttribute('data-glinput');
        if (!(name in vars) || node === document.activeElement) return;
        const v = vars[name];
        const type = node.getAttribute('data-gltype');
        if (type === 'bool') node.checked = Boolean(v);
        else if (type === 'keys') node.querySelectorAll('[data-glkey]').forEach(k => k.classList.toggle('off', !(Array.isArray(v) && v.includes(k.getAttribute('data-glkey')))));
        else if (type === 'choices') [...node.options].forEach(o => { o.selected = Array.isArray(v) && v.includes(o.value); });
        else if (String(node.value) !== String(v)) node.value = v;
    });
}

// ---------- animations (elements/animation) ----------
//   mu: -2 -> 2          from one value to another (numbers or formulas)
//   phase = 2*pi*t/4     a formula of t (seconds) and p (the eased progress, 0 to 1)

/** An animation's lines: [{ name, from, to } | { name, formula } | { error }]. */
export function parseTracks(text) {
    const out = [];
    String(text || '').split('\n').forEach(raw => {
        const line = withoutComment(raw).trim();
        if (!line) return;
        let m = line.match(/^([A-Za-z_]\w*)\s*:\s*(.+?)\s*(?:->|→)\s*(.+)$/);
        if (m) { out.push({ name: m[1], from: m[2], to: m[3] }); return; }
        m = line.match(/^([A-Za-z_]\w*)\s*=\s*(.+)$/);
        if (m) out.push({ name: m[1], formula: m[2] });
        else out.push({ error: `can't read “${line}” (name: from -> to, or name = formula of t)` });
    });
    return out;
}

const EASE = { linear: (p) => p, in: (p) => p * p, out: (p) => 1 - (1 - p) ** 2, inout: (p) => (p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) ** 2) };
export const EASINGS = Object.keys(EASE);

/** Where an animation is at t seconds: { p (0 to 1), done }. */
export function animationProgress(spec, t) {
    const d = Number(spec.duration);
    if (!(d > 0)) return { p: 0, done: false };
    const x = Math.max(0, t) / d;
    if (spec.repeat === 'loop') return { p: x % 1, done: false };
    if (spec.repeat === 'bounce') { const q = x % 2; return { p: q <= 1 ? q : 2 - q, done: false }; }
    return { p: Math.min(1, x), done: x >= 1 };
}

function trackValue(code, env) {
    if (isSet(code)) return Number(code);
    const f = compileFormula(String(code), 'python');
    if (f.error) throw new FormulaError(f.error);
    return Number(f.exec(Object.assign(Object.create(null), env)));
}

/** The values an animation gives at t seconds: { values: { name: value }, done }. */
export function animationAt(spec, t, vars) {
    const { p, done } = animationProgress(spec, t);
    const e = (EASE[spec.easing] || EASE.linear)(p);
    const env = { ...(vars || {}), t: Math.max(0, t), p: e };
    const values = {};
    parseTracks(spec.tracks).forEach(tr => {
        if (tr.error) return;
        try {
            if (tr.formula !== undefined) values[tr.name] = trackValue(tr.formula, { ...env, ...values });
            else {
                const a = trackValue(tr.from, env);
                const b = trackValue(tr.to, env);
                values[tr.name] = a + (b - a) * e;
            }
        } catch (err) { /* a track that can't be computed is left alone */ }
    });
    return { values, done };
}

/** Where an animation ends (once: at its end; a loop, a bounce or no duration: its start). */
export function animationEnd(spec, vars) {
    const d = Number(spec.duration);
    const once = !spec.repeat || spec.repeat === 'once';
    return animationAt(spec, d > 0 && once ? d : 0, vars).values;
}

/**
 * Plays animations: start(key, spec) / stop(key); each frame (about 30 a
 * second) their values go into `vars` and `redraw()` runs. touch(name):
 * someone moved that variable by hand, the animations driving it stop.
 */
export function animationPlayer(vars, redraw, fps = 30) {
    const running = new Map();
    let frame = null;
    let last = 0;
    const tick = (now) => {
        frame = null;
        if (now - last >= 1000 / fps) {
            last = now;
            for (const [key, a] of running) {
                const { values, done } = animationAt(a.spec, (now - a.t0) / 1000, vars);
                Object.assign(vars, values);
                if (done) running.delete(key);
            }
            redraw();
        }
        if (running.size) frame = requestAnimationFrame(tick);
    };
    return {
        start(key, spec) {
            if (running.has(key)) return;
            running.set(key, { spec, t0: performance.now() });
            if (!frame) frame = requestAnimationFrame(tick);
        },
        stop(key) { running.delete(key); },
        stopAll() { running.clear(); },
        keys: () => [...running.keys()],
        touch(name) {
            for (const [key, a] of running) if (parseTracks(a.spec.tracks).some(tr => tr.name === name)) running.delete(key);
        },
        isRunning: () => running.size > 0,
    };
}
