// ============================================================
// editor-core/liveTokens.js — What a text's source has that the live preview
// (editor-core/liveText.js) shows by its look instead of its marks: the parts
// of a text with marks around words, each
//
//   { kind, s, e, marks: [[s, a], [b, e]], inner: [a, b], css, children }
//
// kind: 'call' (.style … {…}, a text style .important {…}, a function),
// 'bold', 'italic', 'cmd' (\textcolor{c}{…}, \textbf{…}…), 'math'
// ($…$, $$…$$: shown typeset), 'heading' (# at a line's start). The
// marks are hidden while the caret isn't in the part; children: the
// parts inside its words. Pure: no DOM.
// ============================================================

import { inlineCallAt, inlineCss } from '../core/inlineCalls.js';

/** The end of the balanced {…} at s[i] ('{'), or -1 (escaped braces skipped). */
function braceEnd(s, i, limit) {
    let depth = 0;
    for (let j = i; j < limit; j++) {
        if (s[j] === '\\') { j++; continue; }
        if (s[j] === '{') depth++;
        else if (s[j] === '}' && --depth === 0) return j;
    }
    return -1;
}

const ONE_GROUP = { textbf: 'font-weight:bold', textit: 'font-style:italic', emph: 'font-style:italic', underline: 'text-decoration:underline', texttt: 'font-family:monospace' };
const TWO_GROUPS = { textcolor: 'color', highlight: 'background-color', colorbox: 'background-color' };
const CMD_RE = /\\([A-Za-z]+)(?=\{)/y;
const HEADING_RE = /#{1,6}[ \t]/y;

/**
 * The parts of src[from, to) with marks (see above). ctx: what core/inlineCalls.js
 * needs (isCall, fn, style, color, family) and heading(level) → CSS.
 */
export function liveTokens(src, ctx = {}, from = 0, to = src.length) {
    const out = [];
    const isCall = ctx.isCall || ((n) => n === 'style');
    const color = ctx.color || ((v) => v);
    let i = from;
    const lineStart = (k) => k === 0 || src[k - 1] === '\n';
    while (i < to) {
        const ch = src[i];
        // a heading: the whole line
        if (ch === '#' && lineStart(i)) {
            HEADING_RE.lastIndex = i;
            if (HEADING_RE.exec(src) && HEADING_RE.lastIndex <= to) {
                const a = HEADING_RE.lastIndex;
                let e = src.indexOf('\n', a);
                if (e < 0 || e > to) e = to;
                const level = src.slice(i, a).trim().length;
                out.push(part('heading', i, e, a, e, ctx.heading ? ctx.heading(level) : `font-size:${[2, 1.5, 1.17, 1, 0.83, 0.67][level - 1]}em;font-weight:bold`, src, ctx));
                i = e;
                continue;
            }
        }
        if (ch === '\\') {
            CMD_RE.lastIndex = i;
            const m = CMD_RE.exec(src);
            const name = m && m[1];
            if (name && (ONE_GROUP[name] || TWO_GROUPS[name])) {
                const g1 = i + 1 + name.length;
                const e1 = braceEnd(src, g1, to);
                if (e1 > 0 && ONE_GROUP[name]) {
                    out.push(part('cmd', i, e1 + 1, g1 + 1, e1, ONE_GROUP[name], src, ctx));
                    i = e1 + 1;
                    continue;
                }
                if (e1 > 0 && src[e1 + 1] === '{') {
                    const e2 = braceEnd(src, e1 + 1, to);
                    if (e2 > 0) {
                        const c = color(src.slice(g1 + 1, e1).trim());
                        out.push(part('cmd', i, e2 + 1, e1 + 2, e2, c ? `${TWO_GROUPS[name]}:${c}` : '', src, ctx));
                        i = e2 + 1;
                        continue;
                    }
                }
            }
            i += 2; // an escaped character (\$, \*, \.) or another command: as written
            continue;
        }
        if (ch === '$') {
            const display = src[i + 1] === '$';
            const open = display ? 2 : 1;
            let j = i + open;
            let close = -1;
            for (; j < to; j++) {
                if (src[j] === '\\') { j++; continue; }
                if (!display && src[j] === '\n') break;
                if (src[j] === '$' && (!display || src[j + 1] === '$')) { close = j; break; }
            }
            if (close > i + open) {
                const e = close + open;
                out.push({ kind: 'math', s: i, e, marks: [[i, i + open], [close, e]], inner: [i + open, close], display, tex: src.slice(i + open, close), css: '', children: [] });
                i = e;
                continue;
            }
            i += open;
            continue;
        }
        if (ch === '.') {
            const call = inlineCallAt(src, i, isCall, ctx.groups || null);
            if (call && call.end <= to) {
                const a = i + call.open.length;
                const b = a + call.inner.length;
                if (call.args.length === 1) {
                    let css = '';
                    if (call.name === 'style') css = inlineCss(call.params, ctx);
                    else if (ctx.style && ctx.style(call.name) && !(ctx.fn && ctx.fn(call.name))) css = inlineCss(ctx.style(call.name), ctx);
                    const fn = Boolean(ctx.fn && ctx.fn(call.name));
                    out.push({ ...part('call', i, call.end, a, b, css, src, ctx), name: call.name, fn });
                } else {
                    out.push({ kind: 'call', name: call.name, fn: true, s: i, e: call.end, marks: [], inner: [i, i], css: '', children: [] });
                }
                i = call.end;
                continue;
            }
        }
        if (ch === '*') {
            const bold = src[i + 1] === '*';
            const n = bold ? 2 : 1;
            const a = i + n;
            if (a < to && !/\s/.test(src[a]) && src[a] !== '*') {
                const mark = bold ? '**' : '*';
                let j = a;
                let close = -1;
                for (; j < to && src[j] !== '\n'; j++) {
                    if (src[j] === '\\') { j++; continue; }
                    if (src.startsWith(mark, j) && !/\s/.test(src[j - 1]) && (j + n >= to || src[j + n] !== '*')) { close = j; break; } // ***: the last two close the bold
                    if (!bold && src.startsWith('**', j)) { j++; continue; } // bold inside italic
                }
                if (close > a) {
                    out.push(part(bold ? 'bold' : 'italic', i, close + n, a, close, bold ? 'font-weight:bold' : 'font-style:italic', src, ctx));
                    i = close + n;
                    continue;
                }
            }
            i += n;
            continue;
        }
        i++;
    }
    return out;
}

function part(kind, s, e, a, b, css, src, ctx) {
    return { kind, s, e, marks: [[s, a], [b, e]], inner: [a, b], css, children: liveTokens(src, ctx, a, b) };
}

/** Every part, outermost first (children after their parent). */
export function allParts(parts) {
    return parts.flatMap(p => [p, ...allParts(p.children)]);
}

/** The selection [a, b] grown to the parts whose words it is exactly (so B on a bold word takes its ** off). */
export function wholeParts(parts, a, b) {
    let grown = true;
    while (grown) {
        grown = false;
        for (const p of allParts(parts)) {
            if (p.marks.length && p.inner[0] === a && p.inner[1] === b && (p.s !== a || p.e !== b)) {
                [a, b] = [p.s, p.e];
                grown = true;
            }
        }
    }
    return [a, b];
}
