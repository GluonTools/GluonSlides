// ============================================================
// editor/inspector/providers/format.js — The .gl format's own lines:
// .project, .element.<type> (the element languages' parameters),
// .define, .import, .defaults / .style (the style keys), .palette,
// .vars; and the values of enumerated and colour parameters, styles.
// A provider of the code editor (the slides type's lines: slides.js).
// ============================================================

import { ElementRegistry } from '../../../core/registry.js';
import { STYLE_KEYS, styleNames, functionNames } from '../../../core/defaults.js';
import { palette } from '../../../core/colors.js';
import { docTypes } from '../../../core/gl/doctypes.js';
import { COLOR_PARAMS } from '../../../core/gl/elements.js';
import { paramCompletions } from '../../../code-editor/params.js';

const PROJECT_PARAMS = ['type', 'glversion', 'width', 'height', 'grid', 'darkmode', 'citestyle', 'nextid', 'author', 'date'];

// Known values for enumerated parameters.
const VALUES = {
    kind: ['rect', 'ellipse'],
    curve: ['straight', 'smooth'],
    closed: ['yes', 'no'],
    lockAspect: ['yes', 'no'],
    locked: ['yes', 'no'],
    divider: ['none', 'line'],
    header: ['yes', 'no'],
    borders: ['horizontal', 'all', 'none'],
    stripes: ['yes', 'no'],
    hidden: ['yes', 'no'],
    darkmode: ['yes', 'no'],
    dash: ['solid', 'dashed', 'dotted'],
    start: ['none', 'arrow', 'dot'],
    end: ['none', 'arrow', 'dot'],
    textAlign: ['left', 'center', 'right'],
    verticalAlign: ['top', 'center', 'bottom'],
    fontFamily: ['sans-serif', 'serif', 'monospace'],
    borderStyle: ['solid', 'dashed', 'dotted', 'none'],
    citestyle: ['numeric', 'authoryear'],
    get type() { return docTypes().map(t => t.name); }, // the document types (core/gl/doctypes.js)
};

/** An element type's parameters (its language's). */
export function elementProps(type) {
    const def = ElementRegistry.get(type);
    return def && def.gl && Array.isArray(def.gl.props) ? def.gl.props : [];
}

/** Colours already used in the document, most frequent first. */
function documentColors(ctx) {
    const counts = new Map();
    for (const m of ctx.value().matchAll(/:(#[0-9a-fA-F]{3,8})\b/g)) counts.set(m[1], (counts.get(m[1]) || 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
}

/** The values key `key` takes on a line of an element of `type` (enumerations, colours, styles). */
export function valuesFor(ctx, key, type = '') {
    if (key === 'style') return styleNames(type);
    if (VALUES[key]) return VALUES[key];
    if (COLOR_PARAMS.includes(key)) return ['transparent', ...palette().map(p => `@${p.name}`), ...documentColors(ctx)];
    return [];
}

/** The parameters of a format line (and its element type), or null when the line isn't one of the format's. */
function lineParams(text) {
    let m;
    if ((m = text.match(/^\.element\.([\w-]+)/) || text.match(/^\.([\w-]+)(?=\s|$)/)) && ElementRegistry.types().some(d => d.type === m[1] && d.type !== 'macro')) {
        return { type: m[1], params: ['id', 'name', ...(STYLE_KEYS[m[1]] ? ['style'] : []), 'step', 'locked', ...elementProps(m[1])] };
    }
    if (text.startsWith('.project')) return { params: PROJECT_PARAMS };
    if (text.startsWith('.define') || text.startsWith('.function')) return { params: ['width', 'height'] }; // a component's frame
    if ((m = text.match(/^\.(?:defaults|style)\.([\w-]+)/))) return { params: STYLE_KEYS[m[1]] || [] };
    if (text.startsWith('.palette')) return { params: [] };
    if (text.startsWith('.markdown')) return { params: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'color'] };
    if (text.startsWith('.version')) return { params: ['label', 'values'] };
    if (text.startsWith('.vars {')) return { params: ['sync', 'original'] };
    if (text.startsWith('.vars')) return { params: [] };
    return null;
}

export const formatProvider = {
    name: 'format',
    // styles and functions on words in a text: .style … {…}, .important {…}, .highlight {…} (core/inlineCalls.js)
    calls: () => ['style', ...styleNames('text'), ...functionNames()],
    // Ctrl+click on a call: the function's .function line, the text style's .style.text line
    definition(ctx) {
        const w = ctx.word;
        if (!w) return null;
        const i = ctx.lineText.lastIndexOf(w, ctx.ch);
        const dotted = i > 0 && ctx.lineText[i - 1] === '.' && !/[\w.]/.test(ctx.lineText[i - 2] || '');
        if (!dotted) return null;
        if (functionNames().includes(w)) return { kind: 'function', name: w };
        if (styleNames('text').includes(w)) return { kind: 'style', name: w };
        return null;
    },
    directives: () => [
        { text: '.import {', displayText: '.import {macros.gl}' },
        { text: '.project {', displayText: '.project {Name} ...' },
        ...Object.keys(STYLE_KEYS).map(t => ({ text: `.defaults.${t} `, displayText: `.defaults.${t}  (project defaults)` })),
        ...Object.keys(STYLE_KEYS).map(t => ({ text: `.style.${t} {`, displayText: `.style.${t} {name}  (named style)` })),
        { text: '.palette ', displayText: '.palette name:#hex ...  (theme colors)' },
        { text: '.function {', displayText: '.function {name}, then "body:" and its text  (a function: .name {words})' },
        { text: '.function {', displayText: '.function {name} width: height:, then its parameters and elements  (a component: .name …)' },
        { text: '.markdown ', displayText: '.markdown h1:1.6 h2:1.3 color:@primary  (headings in texts)' },
        { text: '.version {', displayText: '.version {lang} label:Language values:en,fr  (versions: a language, an audience…)' },
        { text: '.vars {', displayText: '.vars {data/file.json} sync:yes  (variables from a file)' },
        { text: '.vars ', displayText: '.vars name:value ...  (variables)' },
        ...ElementRegistry.types().filter(def => def.type !== 'macro')
            .map(def => ({ text: `.${def.type} `, displayText: `.${def.type}` })),
    ],
    complete(ctx) {
        const line = lineParams(ctx.lineText.trim());
        if (!line) return undefined;
        return paramCompletions(ctx, { params: line.params, valuesOf: (k) => valuesFor(ctx, k, line.type || '') });
    },
};
