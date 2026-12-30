// ============================================================
// code-editor/codeEditor.js — CodeMirror 5 wrapper for .gl text: the
// "gluon" syntax mode (driven by tokenizer.js) and a small adapter API.
// Knows nothing about slides or app state: what it suggests, which names
// are variables and what a Ctrl+click goes to come from the providers
// registered with providers.js.
//
// CodeMirror itself is loaded globally from libs/codemirror (see
// dependencies.yaml / index.html).
// ============================================================

import { scanGlLine } from './tokenizer.js';
import { glHints, contextAt, definitionAt, variableNames, callNames } from './providers.js';

const ACTIVE_LINE_CLASS = 'gl-active-line';

// ---------- Syntax mode ----------

function defineGluonMode(CodeMirror) {
    if (CodeMirror.modes.gluon) return;

    CodeMirror.defineMode('gluon', (config, opts) => ({
        startState: () => ({ inElementBody: false, queue: [], plot: false }),
        copyState: (s) => ({ inElementBody: s.inElementBody, queue: s.queue.slice(), plot: s.plot }),

        token(stream, st) {
            if (stream.sol()) {
                const scanned = scanGlLine(stream.string, st.inElementBody);
                st.inElementBody = scanned.inElementBody;
                // a plot's body: its formulas use variables by name
                if (/^\S/.test(stream.string)) st.plot = /^\.(?:element\.)?plot\b/.test(stream.string);
                const vars = typeof opts.variables === 'function' ? opts.variables() : null;
                const inPlot = st.plot && /^\s/.test(stream.string);
                const calls = !inPlot && typeof opts.calls === 'function' ? opts.calls() : null;
                st.queue = markVariables(markCalls(scanned.tokens.filter(t => t.value !== ''), calls), vars, inPlot);
                // settings given by formulas (x:"=860 + 300*mu"): their variables too
                st.queue = markFormulaParams(st.queue, vars);
            }
            const tok = st.queue.shift();
            if (!tok) {
                stream.skipToEnd();
                return null;
            }
            // Tokens cover the line exactly; clamp defensively anyway.
            stream.pos = Math.min(stream.string.length, stream.pos + tok.value.length);
            if (stream.pos === stream.start) stream.next();
            return `gl-${tok.type}`;
        },

        blankLine(st) {
            st.queue = [];
        },

        // Body lines of an .element.* directive are indented one level.
        indent(st) {
            return st.inElementBody ? config.indentUnit : 0;
        },

        lineComment: '#',
    }));
}

/**
 * Variables shown as such: \var{name} in any body, and in a plot's body
 * (its layer lines' values and its formulas) every name that is one.
 */
function markVariables(tokens, vars, inPlot) {
    if (!vars) return tokens;
    const out = [];
    tokens.forEach(tok => {
        const splittable = tok.type === 'body-text' || tok.type === 'body-math' || (inPlot && (tok.type === 'param-val' || tok.type === 'param-str'));
        if (!splittable) { out.push(tok); return; }
        // in text: \var{name} and .name (an isolated dot); in a plot's body: every name that is a variable
        const re = inPlot ? /\\var\{[A-Za-z_][\w.]*\}|(?<![\w.\\])[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*/g
            : /\\var\{[A-Za-z_][\w.]*\}|(?<=^|[\s([{>=,;+\-*/|"'«])\.[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*/g;
        let last = 0;
        for (const m of tok.value.matchAll(re)) {
            const dotted = !inPlot && m[0].startsWith('.');
            const name = m[0].startsWith('\\var{') ? m[0].slice(5, -1) : dotted ? m[0].slice(1) : m[0];
            if (!vars.has(name)) continue;
            if (m.index > last) out.push({ type: tok.type, value: tok.value.slice(last, m.index) });
            if (m[0].startsWith('\\var{')) {
                out.push({ type: tok.type, value: '\\var{' }, { type: 'var', value: name }, { type: tok.type, value: '}' });
            } else if (dotted) {
                out.push({ type: tok.type, value: '.' }, { type: 'var', value: name });
            } else out.push({ type: 'var', value: m[0] });
            last = m.index + m[0].length;
        }
        if (last < tok.value.length) out.push({ type: tok.type, value: tok.value.slice(last) });
    });
    return out;
}

// .name settings… { : a call on words (core/inlineCalls.js), its name coloured
// (a text line starting with one is written \.name in the file: the backslash at the line's start)
const CALL_RE = /(?<=^|^[ \t]*\\|[\s([{>=,;+\-*/|"'«])\.([A-Za-z][\w-]*)(?=(?:[ \t]+[A-Za-z]\w*:(?:"(?:[^"\\\n]|\\.)*"|[^\s{}"]+))*[ \t]*\{)/g;

/** The calls on words in a text's lines (.style …{, .important {): their names. */
function markCalls(tokens, calls) {
    if (!calls || !calls.size) return tokens;
    const out = [];
    tokens.forEach(tok => {
        if (tok.type !== 'body-text') { out.push(tok); return; }
        let last = 0;
        for (const m of tok.value.matchAll(CALL_RE)) {
            if (!calls.has(m[1])) continue;
            if (m.index > last) out.push({ type: tok.type, value: tok.value.slice(last, m.index) });
            out.push({ type: 'call', value: m[0] });
            last = m.index + m[0].length;
        }
        if (last < tok.value.length) out.push({ type: tok.type, value: tok.value.slice(last) });
    });
    return out;
}

/** The variables in settings written as formulas (a value starting with "="). */
function markFormulaParams(tokens, vars) {
    if (!vars) return tokens;
    const out = [];
    tokens.forEach(tok => {
        if (!(tok.type === 'param-str' || tok.type === 'param-val') || !/^"?=/.test(tok.value)) { out.push(tok); return; }
        let last = 0;
        for (const m of tok.value.matchAll(/(?<![\w.])[A-Za-z_][A-Za-z0-9_]*/g)) {
            if (!vars.has(m[0])) continue;
            if (m.index > last) out.push({ type: tok.type, value: tok.value.slice(last, m.index) });
            out.push({ type: 'var', value: m[0] });
            last = m.index + m[0].length;
        }
        if (last < tok.value.length) out.push({ type: tok.type, value: tok.value.slice(last) });
    });
    return out;
}

// ---------- Adapter ----------

// Keys while the suggestion list is open: Enter or Tab accepts the
// highlighted suggestion, Esc closes the list.
const HINT_KEYS = {
    Enter: (cm, h) => h.pick(),
    Up: (cm, h) => h.moveFocus(-1),
    Down: (cm, h) => h.moveFocus(1),
    PageUp: (cm, h) => h.moveFocus(-h.menuSize() + 1, true),
    PageDown: (cm, h) => h.moveFocus(h.menuSize() - 1, true),
    Home: (cm, h) => h.setFocus(0),
    End: (cm, h) => h.setFocus(h.length - 1),
    Tab: (cm, h) => h.pick(),
    Esc: (cm, h) => h.close(),
};

/**
 * Creates the editor inside `host`. Returns an adapter with a small,
 * app-agnostic API. `onApplyShortcut` runs on Ctrl/Cmd+Enter;
 * `onHistoryEnd('undo' | 'redo')`: undo or redo with nothing left in
 * the editor's own history (its text is set again after each apply,
 * which starts it afresh): the host's history goes on from there;
 * `onDefinition(ref)` gets what a Ctrl+click is on (a provider's
 * { kind, name }) and returns true when it goes there; `onContextMenu(
 * { line, ch, text }, event)` gets a right-click (where, and that line's
 * text) and calls event.preventDefault() when it shows a menu of its own.
 * Suggestions and the variables' colour come from the providers.
 */
export function createGlCodeEditor(host, { tabSize = 2, onApplyShortcut = null, onHistoryEnd = null, onDefinition = null, onContextMenu = null, hint = glHints } = {}) {
    const CodeMirror = window.CodeMirror;
    if (!CodeMirror) throw new Error('CodeMirror is not loaded (libs/codemirror/codemirror.min.js).');
    defineGluonMode(CodeMirror);
    // the names coloured as variables (refreshVariables: again from the providers)
    let names = variableNames();
    const variables = () => names;
    let callList = callNames();
    const calls = () => callList;

    const historyStep = (ed, which) => {
        if (ed.historySize()[which] > 0 || !onHistoryEnd) ed[which]();
        else onHistoryEnd(which);
    };
    const cm = CodeMirror(host, {
        value: '',
        mode: { name: 'gluon', variables, calls },
        lineNumbers: false,
        indentWithTabs: true,
        indentUnit: tabSize,
        tabSize,
        smartIndent: true,
        lineWrapping: false,
        spellcheck: false,
        extraKeys: {
            Tab: (ed) => {
                if (ed.somethingSelected()) ed.indentSelection('add');
                else ed.replaceSelection('\t', 'end', '+input');
            },
            'Shift-Tab': 'indentLess',
            'Ctrl-Enter': () => onApplyShortcut && onApplyShortcut(),
            'Cmd-Enter': () => onApplyShortcut && onApplyShortcut(),
            'Ctrl-Space': (ed) => showHints(ed),
            // its own history first, then the host's (the app's undo: each apply a step)
            'Ctrl-Z': (ed) => historyStep(ed, 'undo'),
            'Cmd-Z': (ed) => historyStep(ed, 'undo'),
            'Ctrl-Y': (ed) => historyStep(ed, 'redo'),
            'Shift-Ctrl-Z': (ed) => historyStep(ed, 'redo'),
            'Shift-Cmd-Z': (ed) => historyStep(ed, 'redo'),
        },
    });

    // Ctrl+click (Cmd on macOS): what is there (a variable, a macro, a layout…), says a provider; the host goes to it.
    if (onDefinition) {
        cm.on('mousedown', (ed, e) => {
            if (!(e.ctrlKey || e.metaKey) || e.button !== 0) return;
            const pos = ed.coordsChar({ left: e.clientX, top: e.clientY });
            const range = ed.findWordAt(pos);
            const word = ed.getRange(range.anchor, range.head);
            const ref = definitionAt(contextAt(ed, pos.line, pos.ch, { word: /^[A-Za-z_]\w*$/.test(word) ? word : '' }));
            if (ref && onDefinition(ref, e)) e.preventDefault();
        });
    }

    // a right-click: where it is, for the host's menu (none: the browser's)
    if (onContextMenu) {
        cm.on('contextmenu', (ed, e) => {
            const pos = ed.coordsChar({ left: e.clientX, top: e.clientY });
            onContextMenu({ line: pos.line, ch: pos.ch, text: ed.getLine(pos.line) || '' }, e);
        });
    }

    // ---------- Suggestions (CodeMirror show-hint add-on) ----------
    function showHints(ed) {
        if (!hint || typeof ed.showHint !== 'function') return;
        ed.showHint({
            completeSingle: false,
            customKeys: HINT_KEYS,
            closeCharacters: /[\s()[\]{};>,]/,
            hint: (cmInst) => {
                const res = hint(cmInst);
                if (res) {
                    // After picking a parameter name, offer its values.
                    window.CodeMirror.on(res, 'pick', (picked) => {
                        if (picked && picked.chainValues) setTimeout(() => showHints(ed), 0);
                    });
                }
                return res;
            },
        });
    }
    if (hint) {
        cm.on('inputRead', (ed, change) => {
            if (change.origin !== '+input' || ed.state.completionActive) return;
            const ch = change.text[change.text.length - 1].slice(-1);
            // "{" and "," too: \cite{ suggests bibliography keys.
            if (/[\w.:#{,\\=+*/(-]/.test(ch) || ch === ' ') showHints(ed);
        });
    }

    let inputHandler = null;
    let focusHandler = null;
    let cursorLineHandler = null;
    let activeLineHandle = null;
    let lastCursorLine = -1;
    let silent = false; // true while we change the text programmatically

    function markActiveLine(lineIdx) {
        if (activeLineHandle) cm.removeLineClass(activeLineHandle, 'background', ACTIVE_LINE_CLASS);
        activeLineHandle = lineIdx >= 0 && lineIdx < cm.lineCount()
            ? cm.addLineClass(lineIdx, 'background', ACTIVE_LINE_CLASS)
            : null;
    }

    cm.on('changes', () => {
        if (!silent && inputHandler) inputHandler(cm.getValue());
    });

    cm.on('cursorActivity', () => {
        const line = cm.getCursor().line;
        markActiveLine(line);
        if (silent || line === lastCursorLine) return;
        lastCursorLine = line;
        if (cursorLineHandler) cursorLineHandler(line);
    });

    cm.on('focus', () => focusHandler && focusHandler(true));
    cm.on('blur', () => focusHandler && focusHandler(false));

    function withSilence(fn) {
        silent = true;
        try {
            fn();
        } finally {
            silent = false;
        }
    }

    return {
        getValue: () => cm.getValue(),

        /**
         * Replaces the whole text (e.g. when the canvas changed). Keeps
         * the scroll position and clears undo history, since the new text
         * did not come from typing.
         */
        setValue(text) {
            const next = String(text ?? '');
            if (next === cm.getValue()) return;
            const scroll = cm.getScrollInfo();
            const cursor = cm.getCursor();
            withSilence(() => {
                cm.setValue(next);
                cm.clearHistory();
                // the cursor where it was (an undo through the app sets the text again)
                const line = Math.min(cursor.line, cm.lineCount() - 1);
                cm.setCursor({ line, ch: Math.min(cursor.ch, cm.getLine(line).length) });
            });
            cm.scrollTo(scroll.left, scroll.top);
        },

        /** Moves the cursor to a line and scrolls it into view. */
        jumpToLine(lineIdx, { focus = true } = {}) {
            const line = Math.max(0, Math.min(lineIdx, cm.lineCount() - 1));
            withSilence(() => cm.setCursor({ line, ch: 0 }));
            lastCursorLine = line;
            markActiveLine(line);
            const top = cm.charCoords({ line, ch: 0 }, 'local').top;
            cm.scrollTo(null, Math.max(0, top - cm.getScrollInfo().clientHeight * 0.35));
            if (focus) cm.focus();
        },

        /** Selects characters [from, from + length) of a line and scrolls there. */
        selectRange(lineIdx, from, length, { focus = true } = {}) {
            const line = Math.max(0, Math.min(lineIdx, cm.lineCount() - 1));
            withSilence(() => cm.setSelection({ line, ch: from }, { line, ch: from + length }));
            lastCursorLine = line;
            markActiveLine(line);
            const top = cm.charCoords({ line, ch: 0 }, 'local').top;
            cm.scrollTo(null, Math.max(0, top - cm.getScrollInfo().clientHeight * 0.35));
            if (focus) cm.focus();
        },

        /** The variables' names asked of the providers again; coloured again if they changed. */
        refreshVariables() {
            const next = variableNames();
            const nextCalls = callNames();
            const same = (a, b) => a.size === b.size && [...a].every(n => b.has(n));
            if (same(next, names) && same(nextCalls, callList)) return;
            names = next;
            callList = nextCalls;
            cm.setOption('mode', { name: 'gluon', variables, calls });
        },

        /** Highlights a line without moving the cursor or focusing. */
        setHighlightLine(lineIdx) {
            markActiveLine(lineIdx);
        },

        setTabSize(size) {
            cm.setOption('tabSize', size);
            cm.setOption('indentUnit', size);
        },

        /** Call after the host becomes visible or changes size. */
        refresh: () => cm.refresh(),
        focus: () => cm.focus(),
        isFocused: () => cm.hasFocus(),

        onInput(handler) { inputHandler = handler; },
        onFocusChange(handler) { focusHandler = handler; },
        onCursorLineChange(handler) { cursorLineHandler = handler; },
    };
}
