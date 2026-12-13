// ============================================================
// core/factoring.js — What repeats in a project, made its own
// vocabulary (offered after an import, ui/importTalk.js):
//
//   a colour used again and again in equations   a LaTeX macro:
//     {\color{blue}u}, \textcolor{blue}{u}         \cblue{u}   (\newcommand{\cblue}[1]{{\color{blue}#1}})
//   a look on words that comes back               a named text style:
//     .style fontColor:#c00000 fontSize:80% {…}    .redSmall {…}  (.style.text {redSmall} …)
//
// findRepeats(p) lists them, each with how many places use it;
// applyRepeats(p, chosen) rewrites the texts and returns the macros to
// add to macros.tex (the styles go into p.styles.text). Pure: no DOM.
// ============================================================

import { inlineCalls } from './inlineCalls.js';

const MIN_COLOUR_USES = 4; // a colour in equations this often: a macro
const MIN_LOOK_USES = 3;   // a look on words this often: a text style

/** Every text of project p, as { get, set } (boxes, columns, table cells; inside groups, on masters). */
function texts(p) {
    const out = [];
    const visit = (elements) => (elements || []).forEach(el => {
        if (typeof el.content === 'string') out.push({ get: () => el.content, set: (v) => { el.content = v; } });
        (el.columns || []).forEach(c => {
            if (typeof c.content === 'string') out.push({ get: () => c.content, set: (v) => { c.content = v; } });
        });
        (el.rows || []).forEach(row => row.forEach((cell, i) => {
            if (typeof cell === 'string') out.push({ get: () => row[i], set: (v) => { row[i] = v; } });
        }));
        visit(el.children);
    });
    (p.slides || []).forEach(s => visit(s.elements));
    (p.masters || []).forEach(m => visit(m.elements));
    return out;
}

// ---------- colours in equations ----------

/** The math of a text: [start, end] of each $…$ / $$…$$ (\$ is not one). */
function mathSpans(src) {
    const spans = [];
    const re = /(?<!\\)\$\$([\s\S]*?)(?<!\\)\$\$|(?<!\\)\$((?:[^$\\]|\\[\s\S])+?)\$/g;
    for (let m = re.exec(src); m; m = re.exec(src)) spans.push([m.index, m.index + m[0].length]);
    return spans;
}

/** The end (index after) of the {…} group opening at s[i], or -1. */
function groupEnd(s, i) {
    let depth = 0;
    for (let j = i; j < s.length; j++) {
        if (s[j] === '\\') { j++; continue; }
        if (s[j] === '{') depth++;
        else if (s[j] === '}' && --depth === 0) return j + 1;
    }
    return -1;
}

/** Coloured pieces in a piece of math: [{ start, end, colour, inner }] ({\color{c}x} and \textcolor{c}{x}). */
function colouredIn(math, offset) {
    const found = [];
    const re = /\{\\color\{([^{}]+)\}|\\textcolor\{([^{}]+)\}\{/g;
    for (let m = re.exec(math); m; m = re.exec(math)) {
        if (m[1] !== undefined) { // {\color{c} … }
            const end = groupEnd(math, m.index);
            if (end < 0) continue;
            found.push({ start: offset + m.index, end: offset + end, colour: m[1].trim(), inner: math.slice(m.index + m[0].length, end - 1) });
            re.lastIndex = end;
        } else { // \textcolor{c}{ … }
            const open = m.index + m[0].length - 1;
            const end = groupEnd(math, open);
            if (end < 0) continue;
            found.push({ start: offset + m.index, end: offset + end, colour: m[2].trim(), inner: math.slice(open + 1, end - 1) });
            re.lastIndex = end;
        }
    }
    return found;
}

function colourPieces(src) {
    return mathSpans(src).flatMap(([a, b]) => colouredIn(src.slice(a, b), a));
}

/** A macro name for a colour: \cblue for blue, \cA, \cB… for #4285f4. */
function colourMacroName(colour, taken) {
    const base = /^[A-Za-z]+$/.test(colour) ? `c${colour.toLowerCase()}` : 'c';
    if (base !== 'c' && !taken.has(`\\${base}`)) return base;
    for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
        const name = `${base === 'c' ? 'c' : base}${letter}`;
        if (!taken.has(`\\${name}`)) return name;
    }
    return null;
}

// ---------- looks on words ----------

/** A plain colour word for a colour value, by its hue and lightness ('#c00000' -> 'red', '#595959' -> 'darkGrey'). */
function colourWord(v) {
    const s = String(v || '').trim().toLowerCase();
    if (/^[a-z]+$/.test(s)) return s;
    const m = /^#([0-9a-f]{6}|[0-9a-f]{3})$/.exec(s);
    if (!m) return '';
    const h6 = m[1].length === 3 ? m[1].split('').map(c => c + c).join('') : m[1];
    const [r, g, b] = [0, 2, 4].map(i => parseInt(h6.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const sat = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
    if (sat < 0.15) return l < 0.2 ? 'black' : l < 0.45 ? 'darkGrey' : l < 0.75 ? 'grey' : l < 0.95 ? 'lightGrey' : 'white';
    let hue = max === r ? ((g - b) / (max - min)) % 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4;
    hue = (hue * 60 + 360) % 360;
    const word = hue < 15 || hue >= 340 ? 'red' : hue < 40 ? 'orange' : hue < 65 ? 'yellow' : hue < 160 ? 'green'
        : hue < 195 ? 'teal' : hue < 255 ? 'blue' : hue < 290 ? 'purple' : 'pink';
    return l < 0.3 ? `dark${word[0].toUpperCase()}${word.slice(1)}` : l > 0.8 ? `light${word[0].toUpperCase()}${word.slice(1)}` : word;
}

/** A style name for a look: redSmall, blueBold, look… */
function lookName(params, taken) {
    let name = colourWord(params.fontColor);
    const size = parseFloat(params.fontSize);
    if (Number.isFinite(size) && /%$/.test(String(params.fontSize))) name += size < 100 ? 'Small' : size > 100 ? 'Large' : '';
    if (params.bold === 'yes') name += 'Bold';
    if (params.italic === 'yes') name += 'Italic';
    if (params.underline === 'yes') name += 'Underlined';
    if (params.fontFamily && !name) name = String(params.fontFamily).replace(/[^A-Za-z]/g, '').replace(/^./, c => c.toLowerCase());
    name = name.replace(/^[A-Z]/, c => c.toLowerCase()) || 'look';
    let out = name;
    for (let n = 2; taken.has(out); n++) out = `${name}${n}`;
    return out;
}

const lookKey = (params) => JSON.stringify(Object.keys(params).sort().map(k => [k, String(params[k])]));

// ---------- the two together ----------

/**
 * What repeats in project p: [{ id, kind: 'macro' | 'style', name, definition, count, sample, colour | params }],
 * the most used first. `taken`: names already in use (macros, styles, functions, variables).
 */
export function findRepeats(p, taken = {}) {
    const macros = new Set(Object.keys(p.projectMacros || {}).concat(taken.macros || []));
    const names = new Set([...Object.keys((p.styles && p.styles.text) || {}), ...Object.keys(p.functions || {}), ...(taken.names || [])]);
    const colours = new Map();
    const looks = new Map();
    for (const t of texts(p)) {
        const src = t.get();
        if (src.includes('\\color') || src.includes('\\textcolor')) {
            for (const piece of colourPieces(src)) {
                const k = piece.colour.toLowerCase();
                const c = colours.get(k) || { colour: piece.colour, count: 0, sample: piece.inner };
                c.count++;
                colours.set(k, c);
            }
        }
        if (src.includes('.style')) {
            for (const call of inlineCalls(src, (n) => n === 'style')) {
                if (call.name !== 'style' || !Object.keys(call.params || {}).length) continue;
                const k = lookKey(call.params);
                const l = looks.get(k) || { params: call.params, count: 0, sample: call.inner };
                l.count++;
                looks.set(k, l);
            }
        }
    }
    const out = [];
    for (const c of colours.values()) {
        // white / transparent: spacers that keep a place, not a colour of the talk
        if (c.count < MIN_COLOUR_USES || /^(white|#fff(fff)?|transparent)$/i.test(c.colour)) continue;
        const name = colourMacroName(c.colour, macros);
        if (!name) continue;
        macros.add(`\\${name}`);
        out.push({ id: `macro:${name}`, kind: 'macro', name, colour: c.colour, count: c.count, sample: c.sample,
            definition: `\\newcommand{\\${name}}[1]{{\\color{${c.colour}}#1}}` });
    }
    for (const l of looks.values()) {
        if (l.count < MIN_LOOK_USES) continue;
        const name = lookName(l.params, names);
        names.add(name);
        const settings = Object.entries(l.params).map(([k, v]) => `${k}:${/[\s{}"]/.test(String(v)) ? `"${v}"` : v}`).join(' ');
        out.push({ id: `style:${name}`, kind: 'style', name, params: l.params, count: l.count, sample: l.sample,
            definition: `.style.text {${name}} ${settings}` });
    }
    return out.sort((a, b) => b.count - a.count);
}

/**
 * Makes the chosen repeats p's own: equations call the colour macros, words the named styles
 * (added to p.styles.text). Returns the macro definitions to add to macros.tex (one per line).
 */
export function applyRepeats(p, chosen) {
    const macros = chosen.filter(r => r.kind === 'macro');
    const styles = chosen.filter(r => r.kind === 'style');
    const byColour = new Map(macros.map(m => [m.colour.toLowerCase(), m.name]));
    const byLook = new Map(styles.map(s => [lookKey(s.params), s.name]));
    for (const t of texts(p)) {
        let src = t.get();
        if (byColour.size && (src.includes('\\color') || src.includes('\\textcolor'))) {
            // from the last piece back, so the places before stay right
            const pieces = colourPieces(src).filter(piece => byColour.has(piece.colour.toLowerCase())).sort((a, b) => b.start - a.start);
            for (const piece of pieces) {
                const call = `\\${byColour.get(piece.colour.toLowerCase())}{${piece.inner}}`;
                // a sub- or superscript's group keeps its braces: x_{\cblue{k}}
                const wrap = /[_^]\s*$/.test(src.slice(0, piece.start));
                src = `${src.slice(0, piece.start)}${wrap ? `{${call}}` : call}${src.slice(piece.end)}`;
            }
        }
        if (byLook.size && src.includes('.style')) {
            const calls = inlineCalls(src, (n) => n === 'style')
                .filter(c => c.name === 'style' && byLook.has(lookKey(c.params || {})))
                .sort((a, b) => b.start - a.start);
            for (const c of calls) src = `${src.slice(0, c.start)}.${byLook.get(lookKey(c.params))} {${src.slice(c.start + c.open.length)}`;
        }
        if (src !== t.get()) t.set(src);
    }
    if (styles.length) {
        p.styles = p.styles || {};
        p.styles.text = p.styles.text || {};
        styles.forEach(s => { p.styles.text[s.name] = { ...s.params }; });
    }
    return macros.map(m => m.definition).join('\n');
}
