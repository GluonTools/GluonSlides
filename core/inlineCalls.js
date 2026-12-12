// ============================================================
// core/inlineCalls.js — styles on words, written in a text:
//
//   .style fontColor:red fontSize:120% {these words}
//   .important {these words}           a named text style
//                                      (.style.text {important} fontColor:red bold:yes)
//   .important fontSize:90% {words}    the style, with some values changed
//   .highlight {words}                 a function (.function {highlight}, its
//                                      first line "body:", then .style … {.body}):
//                                      its body, .body replaced by the words
//   .greet from:Ana {Bo}               parameters by name, the others in
//   .greet {Bo} {Ana}                  {…} in order
//
// A call is a dot (at the start, after a space or a bracket, like a
// variable), `style`, the name of a function or of a text style (a
// function wins), settings key:value, then the words in {…}. Calls nest; \.style is written as it is.
// Anything else (.mu, .runs.adam) is left to the variables.
//
// Pure (no DOM, no project): the project's colours, fonts and styles
// are given in ctx by core/render.js. Runs on the text before the
// variables, with code and math set aside.
// ============================================================

/** The settings a style has on words (a box's alignment and borders stay the box's). */
export const INLINE_KEYS = ['fontFamily', 'fontSize', 'fontColor', 'bg', 'bold', 'italic', 'underline'];

const BEFORE_OK = /[\s([{>=,;+\-*/|"'«]/;
const NAME_RE = /[A-Za-z][\w-]*/y;
const PARAM_RE = /[ \t]+([A-Za-z]\w*):("(?:[^"\\\n]|\\.)*"|[^\s{}"]+)/y;
const MAX_DEPTH = 20;

const unquote = (v) => (v.startsWith('"') ? v.slice(1, -1).replace(/\\(.)/g, '$1') : v);

/** The end of the balanced {…} starting at s[i] ('{'), or -1 (\{ \} skipped). */
function braceEnd(s, i) {
    let depth = 0;
    for (let j = i; j < s.length; j++) {
        if (s[j] === '\\') { j++; continue; }
        if (s[j] === '{') depth++;
        else if (s[j] === '}' && --depth === 0) return j;
    }
    return -1;
}

/**
 * The call starting at src[i] (a '.'), or null:
 * { name, params, inner, args, start, end, open } (open: ".name settings {", inner: the words,
 * args: every {…} read). isCall(name): whether the name is one (style, a function, a text style);
 * groups(name, params): how many {…} it takes (at least one is needed; 1 when not given).
 */
export function inlineCallAt(src, i, isCall, groups = null) {
    if (src[i] !== '.') return null;
    if (i > 0 && !BEFORE_OK.test(src[i - 1])) return null;
    NAME_RE.lastIndex = i + 1;
    const m = NAME_RE.exec(src);
    if (!m || !isCall(m[0])) return null;
    let j = NAME_RE.lastIndex;
    const params = {};
    for (;;) {
        PARAM_RE.lastIndex = j;
        const p = PARAM_RE.exec(src);
        if (!p) break;
        params[p[1]] = unquote(p[2]);
        j = PARAM_RE.lastIndex;
    }
    while (src[j] === ' ' || src[j] === '\t') j++;
    if (src[j] !== '{') return null;
    const close = braceEnd(src, j);
    if (close < 0) return null;
    const args = [src.slice(j + 1, close)];
    let end = close + 1;
    const wanted = groups ? groups(m[0], params) : 1;
    while (args.length < wanted) {
        let k = end;
        while (src[k] === ' ' || src[k] === '\t') k++;
        const e = src[k] === '{' ? braceEnd(src, k) : -1;
        if (e < 0) break;
        args.push(src.slice(k + 1, e));
        end = e + 1;
    }
    return { name: m[0], params, inner: args[0], args, start: i, end, open: src.slice(i, j + 1) };
}

/** The parameters of a function given in {…} (those not given by name), in order. */
const positional = (fn, params) => (fn.params || []).filter(p => !(p in params));

/** A function's body with its parameters (.name) replaced by their values (\.name kept). */
export function functionBody(fn, call) {
    const values = {};
    const defaults = fn.defaults || {};
    // given in {…} in order, else its default (name=value), else empty (name? or nothing)
    positional(fn, call.params).forEach((p, k) => { values[p] = call.args[k] ?? defaults[p] ?? ''; });
    (fn.params || []).forEach(p => { if (p in call.params) values[p] = call.params[p]; });
    return substituteParams(fn.body, values);
}

/**
 * A text with the parameters (.name, name a key of values) replaced by their values: a
 * function's body, a component's texts and settings. A dot as a variable's (at the start,
 * after a space or a bracket); \.name and longer names (.titles) kept.
 */
export function substituteParams(text, values) {
    const body = String(text ?? '');
    if (!body.includes('.')) return body;
    let out = '';
    let i = 0;
    for (let k = body.indexOf('.'); k >= 0; k = body.indexOf('.', k + 1)) {
        if (k > 0 && !BEFORE_OK.test(body[k - 1])) continue;
        NAME_RE.lastIndex = k + 1;
        const m = NAME_RE.exec(body);
        if (!m || !Object.prototype.hasOwnProperty.call(values, m[0]) || /[\w-]/.test(body[NAME_RE.lastIndex] || '')) continue;
        out += body.slice(i, k) + values[m[0]];
        i = NAME_RE.lastIndex;
        k = i - 1;
    }
    return out + body.slice(i);
}

/** Every call in a text, outermost first, nested ones after their caller: [{ …inlineCallAt, depth }]. */
export function inlineCalls(text, isCall, depth = 0) {
    const src = String(text ?? '');
    const found = [];
    if (depth > MAX_DEPTH) return found;
    for (let k = src.indexOf('.'); k >= 0; k = src.indexOf('.', k + 1)) {
        const c = inlineCallAt(src, k, isCall);
        if (!c) continue;
        found.push({ ...c, depth });
        const at = c.start + c.open.length;
        inlineCalls(c.inner, isCall, depth + 1).forEach(n => found.push({ ...n, start: n.start + at, end: n.end + at }));
        k = c.end - 1;
    }
    return found;
}

/** CSS for a style's values on words (ctx.color, ctx.family: the project's colours and fonts). */
export function inlineCss(values, ctx = {}) {
    const color = ctx.color || ((v) => (/^[#\w(),.% -]+$/.test(v) ? v : null));
    const css = [];
    const v = (k) => (values[k] === undefined || values[k] === null ? '' : String(values[k]).trim());
    const yes = (k) => /^(yes|true|on|1)$/i.test(v(k));
    const no = (k) => /^(no|false|off|0)$/i.test(v(k));
    if (v('fontFamily')) {
        const stack = ctx.family ? ctx.family(v('fontFamily')) : v('fontFamily');
        css.push(`font-family:${String(stack).replace(/"/g, "'").replace(/[;<>{}\\]/g, '')}`);
    }
    const size = v('fontSize');
    if (/^\d*\.?\d+(px|%|em|rem|pt)?$/.test(size)) css.push(`font-size:${/\d$/.test(size) ? `${size}px` : size}`);
    if (v('fontColor')) { const c = color(v('fontColor')); if (c) css.push(`color:${c}`); }
    if (v('bg')) { const c = color(v('bg')); if (c) css.push(`background-color:${c};padding:0 0.15em;border-radius:0.15em`); }
    if (yes('bold')) css.push('font-weight:bold'); else if (no('bold')) css.push('font-weight:normal');
    if (yes('italic')) css.push('font-style:italic'); else if (no('italic')) css.push('font-style:normal');
    if (yes('underline')) css.push('text-decoration:underline'); else if (no('underline')) css.push('text-decoration:none');
    return css.join(';');
}

/** How many {…} a call takes in ctx (a function: its parameters not given by name). */
export function groupsIn(ctx) {
    return (name, params) => {
        const fn = ctx.fn && ctx.fn(name);
        return fn ? Math.max(1, positional(fn, params).length) : 1;
    };
}

/**
 * The text with its calls turned into <span>s (styles) and bodies (functions).
 * ctx: { isCall(name), fn(name) -> { params, body } | null, style(name) -> values | null,
 * color(v) -> CSS | null, family(name) -> CSS stack }.
 */
export function expandInlineCalls(text, ctx, depth = 0) {
    const src = String(text ?? '');
    if (depth > MAX_DEPTH || !src.includes('.')) return src;
    const groups = groupsIn(ctx);
    let out = '';
    let i = 0;
    for (let k = src.indexOf('.'); k >= 0; k = src.indexOf('.', k + 1)) {
        const c = inlineCallAt(src, k, ctx.isCall, groups);
        if (!c) continue;
        const fn = c.name !== 'style' && ctx.fn && ctx.fn(c.name);
        if (fn) {
            // a function: its body, the arguments in place, expanded in turn (the calls it makes)
            out += src.slice(i, k) + expandInlineCalls(functionBody(fn, c), ctx, depth + 1);
            i = c.end;
            k = c.end - 1;
            continue;
        }
        const named = c.name !== 'style';
        const values = { ...((named && ctx.style && ctx.style(c.name)) || {}), ...c.params };
        const css = inlineCss(values, ctx);
        const cls = named ? `gl-style gl-style-${c.name}` : 'gl-style';
        out += src.slice(i, k) + `<span class="${cls}"${css ? ` style="${css}"` : ''}>${expandInlineCalls(c.inner, ctx, depth + 1)}</span>`;
        i = c.end;
        k = c.end - 1;
    }
    return out + src.slice(i);
}

/** The fonts named in a text's calls (fontFamily:…), for the fonts an export embeds. */
export function inlineFamilies(text) {
    const src = String(text ?? '');
    if (!src.includes('fontFamily:')) return [];
    return inlineCalls(src, () => true).map(c => c.params.fontFamily).filter(Boolean);
}
