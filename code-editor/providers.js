// ============================================================
// code-editor/providers.js — What the .gl code editor knows of a
// document comes from providers that register here: the format's
// directives and parameters, a document type's, citations, variables,
// fields, macros, layouts, plots… The editor itself knows only text.
//
// A provider is { name, complete?, definition?, variables?, calls?, directives?, bodyText? }:
//   directives(ctx)  [{ text, displayText }]: the directives it adds,
//                    offered at a line start (directivesProvider)
//   complete(ctx)    suggestions at the cursor: undefined/null to leave
//                    it to the next provider, or ctx.result(list, fromCh)
//                    to answer (an empty list: no suggestions, and no
//                    later provider is asked)
//   definition(ctx)  what is under a Ctrl+click: a reference
//                    { kind, name } the host goes to, or null
//   variables()      names shown as variables (a Set or an array)
//   calls()          names called on words in a text (.name … {words}),
//                    shown as calls (a Set or an array)
//   bodyText         true: it is also asked in an element's text outside
//                    the source (a text box on the canvas: ctx.inText),
//                    where no line is a directive or an override
// Providers are asked in the order they registered (the more specific
// first: the host registers them, e.g. editor/inspector/providers/).
//
// ctx: { line, ch, lineText, before (the line up to the cursor),
//        indent, text (before, without the indent), word (for a
//        definition: the name under the click), inText (an element's
//        text, not source: only bodyText providers are asked),
//        getLine(i), lineCount(), value(), result(list, fromCh) }
// A suggestion: { text, displayText, chainValues? } (CodeMirror show-hint's);
// bodyText providers add { key, label }: what a list outside the code
// editor shows in two columns.
// ============================================================

const providers = [];

/** Adds a provider (see above); returns a function that removes it. */
export function registerProvider(provider) {
    if (!provider || !provider.name) throw new Error('registerProvider: a provider needs a name');
    if (providers.some(p => p.name === provider.name)) throw new Error(`registerProvider: '${provider.name}' is registered already`);
    providers.push(provider);
    return () => { const i = providers.indexOf(provider); if (i >= 0) providers.splice(i, 1); };
}

/** The registered providers' names, in the order they are asked. */
export function providerNames() {
    return providers.map(p => p.name);
}

/** A context at line `line`, column `ch` of a document read through getLine / lineCount / value. */
export function contextAt(doc, line, ch, extra = {}) {
    const lineText = doc.getLine(line) ?? '';
    const before = lineText.slice(0, ch);
    const indent = before.match(/^[ \t]*/)[0];
    return {
        line, ch, lineText, before, indent,
        text: before.slice(indent.length),
        getLine: (i) => doc.getLine(i),
        lineCount: () => (doc.lineCount ? doc.lineCount() : line + 1),
        value: () => (doc.getValue ? doc.getValue() : ''),
        /** The document type its .project line declares (type:page), else 'slides'. */
        docType() {
            const n = doc.lineCount ? doc.lineCount() : line + 1;
            for (let i = 0; i < n; i++) {
                const m = String(doc.getLine(i) ?? '').match(/^\.project\b.*?(?:^|\s)type:([\w-]+)/);
                if (m) return m[1] === 'slide' ? 'slides' : m[1];
                if (/^\.(?!project\b)\w/.test(String(doc.getLine(i) ?? ''))) break; // past the header
            }
            return 'slides';
        },
        result(list, fromCh) {
            return { list, from: { line, ch: fromCh }, to: { line, ch } };
        },
        ...extra,
    };
}

/** Suggestions at a context: { list, from, to }, or null (in an element's text, ctx.inText: only from bodyText providers). */
export function completionsAt(ctx) {
    for (const p of providers) {
        if (typeof p.complete !== 'function' || (ctx.inText && !p.bodyText)) continue;
        const r = p.complete(ctx);
        if (r === undefined || r === null) continue;
        return r.list && r.list.length ? r : null;
    }
    return null;
}

/** What is under a Ctrl+click at a context ({ kind, name }), or null. */
export function definitionAt(ctx) {
    for (const p of providers) {
        if (typeof p.definition !== 'function') continue;
        const ref = p.definition(ctx);
        if (ref) return ref;
    }
    return null;
}

/** Every name a provider shows as a call on words (.style, a text style). */
export function callNames() {
    const names = new Set();
    providers.forEach(p => { if (typeof p.calls === 'function') for (const n of p.calls() || []) names.add(n); });
    return names;
}

/** Every name a provider shows as a variable. */
export function variableNames() {
    const names = new Set();
    providers.forEach(p => { if (typeof p.variables === 'function') for (const n of p.variables() || []) names.add(n); });
    return names;
}

/**
 * The provider of directive names: at the start of a line (".sl…"),
 * what every provider's directives() offers ([{ text, displayText }]),
 * in the order they registered. Register it where line starts should be
 * answered (after the providers that take a body's own "." lines).
 */
export const directivesProvider = {
    name: 'directives',
    complete(ctx) {
        if (!/^\.[\w.-]*$/.test(ctx.text)) return undefined;
        const t = ctx.text.toLowerCase();
        const list = providers.flatMap(p => (typeof p.directives === 'function' ? p.directives(ctx) || [] : []))
            .filter(c => { const s = String(c.text).toLowerCase(); return s.startsWith(t) && s !== t; });
        return ctx.result(list, ctx.indent.length);
    },
};

/** CodeMirror show-hint adapter: the suggestions at the cursor of `cm` (or of anything with getCursor / getLine). */
export function glHints(cm) {
    const cur = cm.getCursor();
    return completionsAt(contextAt(cm, cur.line, cur.ch));
}
