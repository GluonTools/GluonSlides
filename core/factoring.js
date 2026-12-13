// ============================================================
// core/factoring.js — What repeats in a project, made its own
// vocabulary (offered after an import, ui/importTalk.js):
//
//   a colour used again and again in equations   a LaTeX macro:
//     {\color{blue}u}, \textcolor{blue}{u}         \cblue{u}   (\newcommand{\cblue}[1]{{\color{blue}#1}})
//   a look on words that comes back               a named text style:
//     .style fontColor:#c00000 fontSize:80% {…}    .redSmall {…}  (.style.text {redSmall} …)
//   a shape with words in it, again and again     a component:
//     (a round badge with a number)                .badge {2}  (.function {badge} width:94 height:94)
//
// findRepeats(p) lists them, each with how many places use it;
// applyRepeats(p, chosen) rewrites the texts and returns the macros to
// add to macros.tex (the styles go into p.styles.text, the components
// into p.macros). Each by its name as it is then (renamed in the dialog:
// nameProblem says why a name can't be). Pure: no DOM.
// ============================================================

import { inlineCalls } from './inlineCalls.js';
import { isDirectiveWord } from './gl/glformat.js';

const MIN_COLOUR_USES = 4; // a colour in equations this often: a macro
const MIN_LOOK_USES = 3;   // a look on words this often: a text style
const MIN_GROUP_USES = 3;  // a group of objects this often: a component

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
    const word = /^[A-Za-z]+$/.test(colour) ? colour.toLowerCase() : colourWord(colour);
    const base = word ? `c${word}` : 'c';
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

// ---------- groups of objects that come back: components ----------

// what isn't an object's look: where it is, its words, its name, when it shows
const NOT_LOOK = new Set(['id', 'x', 'y', 'width', 'height', 'content', 'name', 'step', 'until', 'visible', 'notes']);
const WHEN = ['step', 'until', 'visible'];

const area = (e) => Math.max(0, e.width) * Math.max(0, e.height);
/** Most of a (80% of its area) lies inside b. */
function within(a, b) {
    const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
    const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
    return w > 0 && h > 0 && w * h >= 0.8 * area(a);
}
const lookOf = (el, but = []) => JSON.stringify(Object.keys(el).filter(k => !NOT_LOOK.has(k) && !but.includes(k) && !k.startsWith('_')).sort().map(k => [k, el[k]]));
const near = (v, unit) => Math.round(v / unit);

/**
 * The groups on each slide: a shape with what lies inside it (its words, an icon), all shown
 * at the same click. [{ slide, members: [element…] (in their order on the slide), key }]
 */
function groupsOn(p) {
    const out = [];
    (p.slides || []).forEach((slide, si) => {
        const els = slide.elements || [];
        els.forEach((frame) => {
            if (frame.type !== 'shape' || area(frame) <= 0 || /^(line|arrow)$/.test(frame.kind || '')) return;
            const members = els.filter(e => e === frame || (e.type !== 'group' && e.type !== 'macro' && typeof e.width === 'number'
                && area(e) > 0 && (e.type !== 'shape' || area(e) < 0.95 * area(frame)) && within(e, frame)));
            if (members.length < 2 || members.length > 8) return;
            const when = JSON.stringify(WHEN.map(k => frame[k]));
            if (members.some(e => JSON.stringify(WHEN.map(k => e[k])) !== when)) return;
            if (!members.some(e => typeof e.content === 'string')) return;
            // the same group elsewhere: the same looks (the frame's colour may change), sizes and places inside the frame (to a few %)
            const ux = Math.max(4, frame.width * 0.03), uy = Math.max(4, frame.height * 0.03);
            const key = JSON.stringify([near(frame.width, 8), near(frame.height, 8), members.map(e => [
                e.type, lookOf(e, e === frame ? ['bg'] : []), near(e.x - frame.x, ux), near(e.y - frame.y, uy), near(e.width, ux), near(e.height, uy)])]);
            out.push({ slide: si, members, key });
        });
    });
    return out;
}

/** A name for a component: badge (a round shape with a word or a number), box, card… */
function componentName(sample, taken) {
    const frame = sample.members[0].type === 'shape' ? sample.members[0] : sample.members.find(e => e.type === 'shape');
    const words = sample.members.filter(e => typeof e.content === 'string');
    const base = frame && /ellipse|circle/.test(frame.kind || '') && words.length === 1 ? 'badge'
        : words.length === 1 ? 'box' : 'card';
    let name = base;
    for (let n = 2; taken.has(name) || isDirectiveWord(name); n++) name = `${base}${n}`;
    return name;
}

function findComponents(p, names) {
    const byKey = new Map();
    for (const g of groupsOn(p)) byKey.set(g.key, [...(byKey.get(g.key) || []), g]);
    // the most objects replaced first; an object in one component only
    const candidates = [...byKey.values()].filter(gs => gs.length >= MIN_GROUP_USES)
        .sort((a, b) => b.length * b[0].members.length - a.length * a[0].members.length);
    const used = new Set();
    const out = [];
    for (const gs of candidates) {
        const free = gs.filter(g => g.members.every(e => !used.has(e)));
        if (free.length < MIN_GROUP_USES) continue;
        const first = free[0];
        // the words that change from one place to the next: the first is the component's parameter
        const changing = first.members.map((e, i) => typeof e.content === 'string' && free.some(g => g.members[i].content !== e.content));
        const label = changing.indexOf(true);
        // the frame's colour changes from one place to the next: a parameter too (bg:.color)
        const frameAt = first.members.findIndex(e => e.type === 'shape');
        const coloured = new Set(free.map(g => String(g.members[frameAt].bg))).size > 1 ? frameAt : -1;
        // the same group copied as it is (a slide's header on the next ones): left as it is
        if (label < 0 && coloured < 0) continue;
        free.forEach(g => g.members.forEach(e => used.add(e)));
        const name = componentName(first, names);
        names.add(name);
        out.push({
            id: `component:${name}`, kind: 'component', name, count: free.length,
            sample: label >= 0 ? first.members[label].content : '',
            parts: first.members.length,
            places: free.map(g => ({ slide: g.slide, members: g.members })),
            changing, coloured,
        });
    }
    return out;
}

/** Makes component r: its definition (from its first place) in p.macros, each place an instance of it. */
function applyComponent(p, r) {
    // the places still as they were found (the same objects on their slide)
    const places = r.places.filter(pl => pl.members.every(e => (p.slides[pl.slide].elements || []).includes(e)));
    if (!places.length) return;
    const box = (members) => {
        const x = Math.min(...members.map(e => e.x)), y = Math.min(...members.map(e => e.y));
        return { x, y, width: Math.max(...members.map(e => e.x + e.width)) - x, height: Math.max(...members.map(e => e.y + e.height)) - y };
    };
    const first = places[0];
    const frame = box(first.members);
    const label = r.changing.indexOf(true);
    const names = [];
    let words = 0;
    const children = first.members.map((e, i) => {
        const c = structuredClone(e);
        delete c.id; WHEN.forEach(k => delete c[k]);
        Object.keys(c).filter(k => k.startsWith('_')).forEach(k => delete c[k]);
        c.x = e.x - frame.x; c.y = e.y - frame.y;
        c.name = i === 0 && e.type === 'shape' ? 'frame' : typeof e.content === 'string' ? (words++ ? `text${words}` : 'text') : `${e.type}${i}`;
        if (i === label) c.content = '.label';
        names.push(c.name);
        return c;
    });
    const params = [...(label >= 0 ? ['label'] : []), ...(r.coloured >= 0 ? ['color'] : [])];
    if (r.coloured >= 0) children[r.coloured].bg = '.color';
    p.macros = p.macros || {};
    p.macros[r.name] = { name: r.name, width: frame.width, height: frame.height, ...(params.length ? { params } : {}), children, source: 'project' };
    for (const pl of places) {
        const els = p.slides[pl.slide].elements;
        const at = Math.min(...pl.members.map(e => els.indexOf(e)));
        const inst = { type: 'macro', ...(pl.members[0].id !== undefined ? { id: pl.members[0].id } : {}), ref: r.name, ...box(pl.members), overrides: [], extras: [] };
        WHEN.forEach(k => { if (pl.members[0][k] !== undefined) inst[k] = pl.members[0][k]; });
        if (label >= 0) inst.text = pl.members[label].content;
        if (r.coloured >= 0) inst.args = { color: pl.members[r.coloured].bg };
        // the other words that change: this place's own
        pl.members.forEach((e, i) => {
            if (r.changing[i] && i !== label && e.content !== first.members[i].content) inst.overrides.push({ target: names[i], props: {}, body: e.content });
        });
        const gone = new Set(pl.members);
        const kept = els.filter(e => !gone.has(e));
        kept.splice(Math.min(at, kept.length), 0, inst);
        els.splice(0, els.length, ...kept);
    }
}

// ---------- all together ----------

/** What a repeat adds to the project, with its name as it is now. */
export function definitionOf(r) {
    if (r.kind === 'macro') return `\\newcommand{\\${r.name}}[1]{{\\color{${r.colour.replace(/#/g, '##')}}#1}}`; // ## : a # in a macro is a parameter's
    if (r.kind === 'style') {
        const settings = Object.entries(r.params).map(([k, v]) => `${k}:${/[\s{}"]/.test(String(v)) ? `"${v}"` : v}`).join(' ');
        return `.style.text {${r.name}} ${settings}`;
    }
    return `.function {${r.name}}`;
}

/**
 * Why `name` can't be repeat r's ('' if it can): a macro's name is letters, a style's or a
 * component's letters and digits, none taken by the project or another of `all` (the repeats
 * offered, those ticked). `isTexCommand(name)`: true for a command KaTeX already has.
 */
export function nameProblem(r, name, p, all = [], { macros = [], names = [], isTexCommand = () => false } = {}) {
    const others = all.filter(o => o !== r);
    if (r.kind === 'macro') {
        if (!/^[A-Za-z]+$/.test(name)) return 'letters only';
        if (Object.keys(p.projectMacros || {}).concat(macros).includes(`\\${name}`) || others.some(o => o.kind === 'macro' && o.name === name)) return 'already used';
        if (isTexCommand(name)) return `\\${name} is a LaTeX command`;
        return '';
    }
    if (!/^[A-Za-z][A-Za-z0-9]*$/.test(name)) return 'letters and digits, starting with a letter';
    if (isDirectiveWord(name)) return `.${name} is a word of the format`;
    const used = [...Object.keys((p.styles && p.styles.text) || {}), ...Object.keys(p.functions || {}), ...Object.keys(p.macros || {}), ...names];
    if (used.includes(name) || others.some(o => o.kind !== 'macro' && o.name === name)) return 'already used';
    return '';
}

/**
 * What repeats in project p: [{ id, kind: 'macro' | 'style' | 'component', name, count, sample, … }],
 * the most used first. `taken`: names already in use (macros, and names of styles, functions…).
 */
export function findRepeats(p, taken = {}) {
    const macros = new Set(Object.keys(p.projectMacros || {}).concat(taken.macros || []));
    const names = new Set([...Object.keys((p.styles && p.styles.text) || {}), ...Object.keys(p.functions || {}), ...Object.keys(p.macros || {}), ...(taken.names || [])]);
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
        out.push({ id: `macro:${name}`, kind: 'macro', name, colour: c.colour, count: c.count, sample: c.sample });
    }
    for (const l of looks.values()) {
        if (l.count < MIN_LOOK_USES) continue;
        const name = lookName(l.params, names);
        names.add(name);
        out.push({ id: `style:${name}`, kind: 'style', name, params: l.params, count: l.count, sample: l.sample });
    }
    out.push(...findComponents(p, names));
    out.forEach(r => { r.definition = definitionOf(r); });
    return out.sort((a, b) => b.count - a.count);
}

/**
 * Makes the chosen repeats p's own, by their names as they are now: equations call the colour
 * macros, words the named styles (added to p.styles.text), each place of a component an
 * instance of it (its definition in p.macros). Returns the macro definitions to add to
 * macros.tex (one per line).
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
                // a group that is an argument keeps its braces: x_{\cblue{k}}, \textrm{\cblue{words}}, \frac{a}{\cblue{b}}
                const wrap = /(?:[_^}]\s*|\\[A-Za-z]+)$/.test(src.slice(0, piece.start));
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
    // after the words: a component's words are the place's own, with their macros and styles
    chosen.filter(r => r.kind === 'component').forEach(r => applyComponent(p, r));
    return macros.map(m => definitionOf(m)).join('\n');
}
