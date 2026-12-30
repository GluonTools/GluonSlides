// ============================================================
// editor/inspector/providers/macros.js — Components (core/macros.js) in
// the source: instance lines (.card …, older .macro.card) and their
// parameters (the component's own too), ::name overrides in an instance
// (the definition's element names, then that element's parameters), and
// Ctrl+click on an instance or .import {file}: its definition; on a
// link (link:target, [words](target)): where it leads. A provider
// of the code editor.
// ============================================================

import { getMacro, macroNames } from '../../../core/macros.js';
import { isDirectiveWord } from '../../../core/gl/glformat.js';
import { paramCompletions } from '../../../code-editor/params.js';
import { elementProps, valuesFor } from './format.js';
import { definitionRefAt, instanceNameOf } from '../glNavigation.js';

/** The instance (.card …) whose body line `line` is in, if any. */
function enclosingMacro(ctx) {
    const indentOf = (s) => s.match(/^[ \t]*/)[0].length;
    const here = indentOf(ctx.getLine(ctx.line));
    for (let i = ctx.line - 1; i >= 0; i--) {
        const line = ctx.getLine(i);
        if (line.trim() === '' || indentOf(line) >= here) continue;
        const name = instanceNameOf(line.trim());
        return name ? getMacro(name) : null; // the app's own too (core/builtinMacros.js)
    }
    return null;
}

/** ": title, color, note?" — the component's parameters, for its suggestion. */
function paramsNote(name) {
    const m = getMacro(name);
    const params = (m?.params || []).map(p => (m.defaults && p in m.defaults ? `${p}?` : p));
    return params.length ? `: ${params.join(', ')}` : '';
}

function findNamed(elements, name) {
    for (const el of elements || []) {
        if (el.name === name) return el;
        const inner = findNamed(el.children, name);
        if (inner) return inner;
    }
    return null;
}

export const macrosProvider = {
    name: 'macros',
    directives: () => macroNames()
        .map(name => ({ text: isDirectiveWord(name) ? `.macro.${name} ` : `.${name} `, displayText: `.${name}  (component${paramsNote(name)})` })),
    complete(ctx) {
        // ::name inside a macro instance
        if (/^::[\w-]*$/.test(ctx.text)) {
            const macro = enclosingMacro(ctx);
            if (!macro) return ctx.result([], ctx.ch);
            const typed = ctx.text.slice(2);
            const list = (macro.children || [])
                .filter(c => c.name && c.name.toLowerCase().startsWith(typed.toLowerCase()) && c.name !== typed)
                .map(c => ({ text: `::${c.name} `, displayText: `::${c.name}  (${c.type})` }));
            return ctx.result(list, ctx.indent.length);
        }
        const text = ctx.lineText.trim();
        let m;
        if ((m = text.match(/^::([\w-]+)/))) {
            const macro = enclosingMacro(ctx);
            const target = macro && findNamed(macro.children, m[1]);
            const params = target ? [...elementProps(target.type), 'hidden'] : ['hidden'];
            return paramCompletions(ctx, { params, valuesOf: (k) => valuesFor(ctx, k) });
        }
        const instance = instanceNameOf(text);
        if (instance) {
            const own = getMacro(instance)?.params || [];
            return paramCompletions(ctx, { params: ['id', 'name', 'step', 'locked', ...elementProps('macro'), ...own], valuesOf: (k) => valuesFor(ctx, k) });
        }
        return undefined;
    },
    definition(ctx) {
        const ref = definitionRefAt(ctx.lineText, ctx.ch);
        return ref && ['macro', 'file', 'link', 'record', 'bib', 'path'].includes(ref.kind) ? ref : null;
    },
};
