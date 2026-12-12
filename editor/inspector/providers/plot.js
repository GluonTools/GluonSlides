// ============================================================
// editor/inspector/providers/plot.js — Suggestions in a plot's body:
// its layer lines (core/plotSchema.js), their settings and values, and
// the names a formula uses (the layer's coordinates, the variables, the
// engine's functions). A provider of the code editor.
// ============================================================

import { LAYERS, paramOf } from '../../../core/plotSchema.js';
import { formulaNames } from '../../../core/liveEngine.js';
import { allVariables } from '../../../core/variables.js';
import { dataTable } from '../../../core/plotData.js';
import { palette } from '../../../core/colors.js';
import { enclosingDirective } from '../../../code-editor/params.js';

const LAYER_LINE_RE = /^[ \t]+\.([a-z]+)\b/;

/** A layer line's setting key:… being typed: its values; or the settings not on the line. */
function layerLine(ctx, kind) {
    const { before, lineText } = ctx;
    const word = before.match(/[^\s]*$/)[0];
    if (/^[A-Za-z]+:/.test(word)) {
        const key = word.slice(0, word.indexOf(':'));
        const typed = word.slice(key.length + 1).replace(/^"/, '');
        const param = paramOf(kind, key);
        if (!param) return ctx.result([], ctx.ch);
        let values = [];
        if (param.type === 'select') values = param.options.map(([v]) => v).filter(Boolean);
        else if (param.type === 'bool') values = ['yes', 'no'];
        else if (param.type === 'color') values = palette().map(p => `@${p.name}`);
        else if (param.type === 'formula') values = Object.keys(allVariables()).sort();
        else if (param.type === 'column') {
            const data = (lineText.match(/\bdata:(?:\{([^}]+)\}|"([^"]+)"|(\S+))/) || []).slice(1).find(Boolean);
            const t = data ? dataTable(data) : null;
            values = (t && t.header) || [];
        }
        const quote = (v) => (/[\s"]/.test(v) ? `"${v}"` : v);
        const list = values.filter(v => String(v).toLowerCase().startsWith(typed.toLowerCase()) && v !== typed)
            .map(v => ({ text: `${key}:${quote(String(v))} `, displayText: String(v) }));
        return ctx.result(list, ctx.ch - word.length);
    }
    if (/^[A-Za-z]*$/.test(word) && /\s$/.test(before.slice(0, before.length - word.length))) {
        const present = new Set([...lineText.matchAll(/([A-Za-z]+):/g)].map(m => m[1]));
        const list = LAYERS[kind].params.filter(p => !present.has(p.key) && p.key.startsWith(word))
            .map(p => ({ text: `${p.key}:`, displayText: `${p.key}  —  ${p.label}${p.help ? `: ${p.help}` : ''}`, chainValues: ['select', 'bool', 'color', 'column', 'formula'].includes(p.type) }));
        return ctx.result(list, ctx.ch - word.length);
    }
    return ctx.result([], ctx.ch);
}

/** A formula line: the layer above says which names it gets. */
function formulaLine(ctx) {
    let kind = 'curve';
    for (let i = ctx.line - 1; i >= 0; i--) {
        const m = ctx.getLine(i).match(LAYER_LINE_RE);
        if (m) { kind = m[1]; break; }
        if (/^\S/.test(ctx.getLine(i))) break;
    }
    const word = ctx.before.match(/[A-Za-z_][A-Za-z0-9_]*$/);
    // nothing typed yet: at the start of a term, every name
    if (!word && !/[=+\-*/%(,<>^]\s*$/.test(ctx.before)) return ctx.result([], ctx.ch);
    const typed = word ? word[0] : '';
    const d = LAYERS[kind] || {};
    const vars = allVariables();
    const { functions, constants } = formulaNames();
    const list = [
        ...(d.coords || []).map(n => ({ text: n, displayText: `${n}  —  the layer's ${n}` })),
        ...Object.keys(vars).sort().map(n => ({ text: n, displayText: `${n}  —  ${vars[n]}` })),
        ...(d.outputs || []).map(n => ({ text: `${n} = `, displayText: `${n} = …  —  what the layer draws` })),
        ...functions.map(n => ({ text: `${n}(`, displayText: `${n}(…)` })),
        ...constants.map(n => ({ text: n, displayText: n })),
    ].filter(c => c.text.toLowerCase().startsWith(typed.toLowerCase()) && c.text !== typed);
    return ctx.result(list.slice(0, 40), ctx.ch - typed.length);
}

export const plotProvider = {
    name: 'plot',
    complete(ctx) {
        if (!ctx.indent.length || !/^\.(?:element\.)?plot(?![\w-])/.test(enclosingDirective(ctx))) return undefined;
        // a layer line being started
        if (/^\.[a-z]*$/.test(ctx.text)) {
            const list = Object.entries(LAYERS).filter(([k]) => `.${k}`.startsWith(ctx.text) && `.${k}` !== ctx.text)
                .map(([k, d]) => ({ text: `.${k} `, displayText: `.${k}  —  ${d.label}${d.formula ? `: ${d.formula}` : ''}` }));
            return ctx.result(list, ctx.indent.length);
        }
        const head = ctx.lineText.match(LAYER_LINE_RE);
        if (head && LAYERS[head[1]]) return layerLine(ctx, head[1]);
        return formulaLine(ctx);
    },
};
