// ============================================================
// editor/inspector/providers/text.js — Suggestions in body text (an
// indented line): \cite{ keys (core/citations.js), \var{ and .name
// variables (core/variables.js), \ commands (core/fields.js). Variables
// are also coloured as such, and Ctrl+click on one goes to it.
// Providers of the code editor (code-editor/providers.js), asked in text
// boxes on the canvas too (bodyText: editor/textAutocomplete.js).
// ============================================================

import { citationCandidates, OPEN_CITE_RE } from '../../../core/citations.js';
import { variableCandidates, allVariables, OPEN_VAR_RE, OPEN_DOT_RE } from '../../../core/variables.js';
import { commandCandidates, OPEN_COMMAND_RE } from '../../../core/fields.js';
import { formulaNames } from '../../../core/liveEngine.js';
import { styleNames, functionNames, getFunction } from '../../../core/defaults.js';
import { INLINE_KEYS } from '../../../core/inlineCalls.js';

const inBody = (ctx) => ctx.indent.length > 0;

export const citationsProvider = {
    name: 'citations',
    bodyText: true,
    complete(ctx) {
        const cite = inBody(ctx) && ctx.before.match(OPEN_CITE_RE);
        if (!cite) return undefined;
        const typed = cite[1];
        const close = /^\s*[},]/.test(ctx.lineText.slice(ctx.ch)) ? '' : '}';
        const list = citationCandidates(typed)
            .filter(c => c.key !== typed || close)
            .map(c => ({ text: c.key + close, displayText: `${c.key}  —  ${c.label}`, key: c.key, label: c.label }));
        return ctx.result(list, ctx.ch - typed.length);
    },
};

/** The variables and the formulas' functions (a setting written as a formula: x:"=860 + 300*mu"). */
function formulaCompletions(ctx) {
    const formula = ctx.before.match(/[A-Za-z]\w*:"?=[^"]*?([A-Za-z_]\w*)?$/);
    if (!formula || !(formula[1] || /[=+\-*/%(,<>\s]$/.test(ctx.before))) return undefined;
    const typed = formula[1] || '';
    const vars = allVariables();
    const { functions } = formulaNames();
    const list = [
        ...Object.keys(vars).sort().map(n => ({ text: n, displayText: `${n}  —  ${vars[n]}` })),
        ...functions.map(n => ({ text: `${n}(`, displayText: `${n}(…)` })),
    ].filter(c => c.text.startsWith(typed) && c.text !== typed);
    return ctx.result(list, ctx.ch - typed.length);
}

export const variablesProvider = {
    name: 'variables',
    bodyText: true,
    complete(ctx) {
        // \var{… in body text
        const variable = inBody(ctx) && ctx.before.match(OPEN_VAR_RE);
        if (variable) {
            const typed = variable[1];
            const close = /^\s*\}/.test(ctx.lineText.slice(ctx.ch)) ? '' : '}';
            const list = variableCandidates(typed)
                .filter(c => c.name !== typed || close)
                .map(c => ({ text: c.name + close, displayText: `${c.name}  —  ${c.label}`, key: c.name, label: c.label }));
            return ctx.result(list, ctx.ch - typed.length);
        }
        // the settings of a style on words: .style fontColor:red fo…
        const setting = inBody(ctx) && ctx.before.match(/(?:^|[\s([{])\\?\.(?:style|[A-Za-z][\w-]*)(?:[ \t]+[A-Za-z]\w*:(?:"[^"]*"|[^\s{}"]+))*[ \t]+([A-Za-z]\w*)?$/);
        if (setting && (setting[0].includes('.style') || styleNames('text').some(n => setting[0].includes(`.${n}`)))) {
            const typed = setting[1] || '';
            const list = INLINE_KEYS.filter(k => k.startsWith(typed) && k !== typed).map(k => ({ text: `${k}:`, displayText: `${k}:` }));
            if (list.length) return ctx.result(list, ctx.ch - typed.length);
        }
        // .na… in body text (an isolated dot): the variables, written .name, and the styles on words
        // (at a line start too in a text box: in the source, that's a directive unless written \.)
        const dotted = inBody(ctx) && ctx.before.match(OPEN_DOT_RE);
        if (dotted && (ctx.inText || !/^\s*\./.test(ctx.before))) {
            const typed = dotted[1];
            const calls = [
                { text: 'style ', displayText: '.style fontColor:… {words}  —  a style on words', key: '.style' },
                ...functionNames().map(n => { const f = getFunction(n); return { text: `${n} {`, displayText: `.${n} ${(f.params || []).map(x => `{${x}${f.defaults && x in f.defaults ? '?' : ''}}`).join(' ') || '{}'}  —  function`, key: `.${n}` }; }),
                ...styleNames('text').map(n => ({ text: `${n} {`, displayText: `.${n} {words}  —  text style`, key: `.${n}` })),
            ].filter(c => c.key.slice(1).startsWith(typed) && c.key.slice(1) !== typed);
            const list = [...calls, ...variableCandidates(typed)
                .filter(c => c.name !== typed)
                .map(c => ({ text: c.name, displayText: `.${c.name}  —  ${c.label}`, key: `.${c.name}`, label: c.label }))];
            if (list.length) return ctx.result(list, ctx.ch - typed.length);
        }
        // a setting of a directive or an override line written as a formula
        if (!ctx.inText && /^\s*(\.|::)/.test(ctx.lineText)) return formulaCompletions(ctx);
        return undefined;
    },
    variables: () => Object.keys(allVariables()),
};

/** Ctrl+click on a variable's name: it (asked last: a macro, layout or file reference around the click wins). */
export const variableLinksProvider = {
    name: 'variable-links',
    definition: (ctx) => (ctx.word && ctx.word in allVariables() ? { kind: 'variable', name: ctx.word } : null),
};

export const fieldsProvider = {
    name: 'fields',
    bodyText: true,
    complete(ctx) {
        const command = inBody(ctx) && ctx.before.match(OPEN_COMMAND_RE);
        if (!command) return undefined;
        const list = commandCandidates(command[1])
            .map(c => ({ text: c.insert, displayText: `\\${c.name}  —  ${c.label}`, key: `\\${c.name}`, label: c.label, chainValues: c.insert.endsWith('{') }));
        return ctx.result(list, ctx.ch - command[1].length);
    },
};
