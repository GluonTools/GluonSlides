// ============================================================
// ui/paletteSources.js — What the Ctrl+K box (ui/palette.js) finds:
//   Add          the toolbar's objects (editor/toolbar.js), with what
//                else they are called (KEYWORDS: "grid" finds Table)
//   Macro        the project's macros, to place one
//   Show me how  the tours (ui/tours.js)
//   Command      the shortcuts' commands (core/shortcuts.js: run by
//                their keys, so a changed shortcut still works) and the
//                window's buttons (main.js's actions: present, export…)
//   Open         places: Project settings' tabs, the bibliography…
//   Slide        the file's slides; Object its named objects and a
//                page's headings; Variable its variables
// Each source gives only what applies now (a file open, a selection,
// the kind of file).
//
//   initPaletteSources({ runAction })   runAction(name, arg): main.js's buttons
// ============================================================

import { state, forEachElementDeep } from '../core/state.js';
import { COMMANDS, keysFor, display } from '../core/shortcuts.js';
import { allVariables } from '../core/variables.js';
import { declaredVersions } from '../core/gl/versions.js';
import { cachesOn, setCachesOn } from '../core/caches.js';
import { session, setSelectedElementIndices } from '../editor-core/session.js';
import { toolbarEntries } from '../editor/toolbar.js';
import { addElement, renderEditor } from '../editor/editor.js';
import { pageHook, docEditor } from '../editor/docEditor.js';
import { DEFAULT_DOC_TYPE, docCan, docTypes, getDocType } from '../core/gl/doctypes.js';
import { tutorials } from './project.js';
import { goToNamed } from '../editor/links.js';
import { addPaletteSource } from './palette.js';
import { allTours, startTourById } from './tours.js';
import { IMPORT_FORMATS, formatLabels } from './importFormats.js';

const editorOpen = () => document.getElementById('editor-view')?.classList.contains('active');
const docType = () => state.docType || DEFAULT_DOC_TYPE;
const can = (what) => docCan(docType(), what);
const selected = () => (session.selectedElementIndices || []).length;
const keysHint = (id) => (keysFor(id)[0] ? display(keysFor(id)[0]) : '');

// what else each object is called (by type, or type:variant)
const KEYWORDS = {
    text: ['paragraph', 'words', 'write', 'markdown', 'math', 'latex', 'title', 'label', 'equation'],
    columns: ['text', 'two columns', 'side by side', 'layout'],
    table: ['text', 'grid', 'cells', 'rows', 'csv', 'spreadsheet', 'excel', 'data'],
    shape: ['rectangle', 'box', 'square', 'circle', 'ellipse', 'dot', 'polygon', 'triangle'],
    path: ['line', 'arrow', 'curve', 'connector', 'draw', 'freehand', 'pen'],
    figure: ['image', 'picture', 'photo', 'png', 'svg', 'pdf', 'graphic', 'media'],
    plot: ['chart', 'graph', 'curve', 'function', 'histogram', 'data', 'bars', 'scatter'],
    slider: ['variable', 'interactive', 'range', 'input', 'number'],
    checkbox: ['variable', 'interactive', 'toggle', 'switch', 'tick', 'boolean'],
    numberbox: ['variable', 'interactive', 'input', 'number'],
    textbox: ['variable', 'interactive', 'input', 'text field'],
    choice: ['variable', 'interactive', 'dropdown', 'select', 'options', 'menu'],
    button: ['link', 'interactive', 'click', 'action'],
    animation: ['variable', 'interactive', 'play', 'time', 'motion'],
    stepper: ['scroll', 'steps', 'page', 'scrollytelling'],
    colorkey: ['legend', 'key', 'colors', 'colours', 'runs'],
    glue: ['layout', 'arrange', 'row', 'column', 'stack', 'align'],
    macro: ['component', 'reuse', 'instance'],
};

function addEntries() {
    if (!editorOpen()) return [];
    return toolbarEntries().map(e => {
        const macro = e.category === 'macros';
        return {
            kind: macro ? 'Component' : 'Add', icon: e.icon, title: e.label,
            hint: macro ? 'place an instance' : e.categoryLabel,
            keywords: [...(KEYWORDS[`${e.type}:${e.variant}`] || []), ...(KEYWORDS[e.type] || []), e.categoryLabel, e.type],
            add: { type: e.type, variant: e.variant }, // right-click → Add here → Search (editor/addHere.js)
            run: () => addElement(e.type, e.variant),
        };
    });
}

function tourEntries() {
    return allTours().map(t => ({
        kind: 'Show me how', icon: '🧭', title: t.title, hint: t.docTypes && !t.docTypes.includes(docType()) ? `for a ${t.docTypes[0]}` : 'a short tour',
        keywords: [...(t.keywords || []), 'how', 'help', 'tour', 'show me'],
        run: () => startTourById(t.id),
    }));
}

// ---------- commands ----------

/** Presses keys ('Ctrl+Shift+G') as the keyboard would: the shortcut's own handler runs. */
function press(spec) {
    const parts = String(spec).split('+');
    const key = parts.pop();
    const mac = /Mac|iPhone|iPad/.test(navigator.platform || '');
    const ctrl = parts.includes('Ctrl');
    const code = /^\d$/.test(key) ? `Digit${key}` : /^[A-Z]$/.test(key) ? `Key${key}` : ({ ']': 'BracketRight', '[': 'BracketLeft', '/': 'Slash' })[key] || key;
    const ev = new KeyboardEvent('keydown', {
        key: key.length === 1 ? key.toLowerCase() : key, code, bubbles: true, cancelable: true,
        ctrlKey: ctrl && !mac, metaKey: ctrl && mac, shiftKey: parts.includes('Shift'), altKey: parts.includes('Alt'),
    });
    document.body.dispatchEvent(ev);
}

// when each shortcut's command makes sense; those not listed: with a file open
const SHORTCUT_WHEN = {
    group: () => selected() > 1, ungroup: () => selected() > 0, lock: () => selected() > 0,
    forward: () => selected() > 0, backward: () => selected() > 0, front: () => selected() > 0, back: () => selected() > 0,
    delete: () => selected() > 0,
    presentStart: () => can('present'), presentHere: () => can('present'),
    shortcuts: () => true,
};
const SKIP = new Set(['cut', 'copy', 'paste', 'palette', 'nextTab', 'prevTab']);

function shortcutEntries() {
    return COMMANDS.filter(c => !SKIP.has(c.id) && keysFor(c.id)[0])
        .filter(c => (SHORTCUT_WHEN[c.id] || editorOpen)())
        .map(c => ({ kind: 'Command', icon: '⌘', title: c.label, hint: keysHint(c.id), keywords: [c.group, c.id], run: () => press(keysFor(c.id)[0]) }));
}

let runAction = () => {};

// the window's buttons (main.js's actions), when they apply
function actionEntries() {
    const open = editorOpen();
    const hasLang = declaredVersions(state).some(v => v.name === 'lang');
    const a = (when, icon, title, action, arg, keywords = [], hint = '') => (when ? [{ kind: 'Command', icon, title, hint, keywords, run: () => runAction(action, arg) }] : []);
    return [
        ...a(open && can('present'), '▶', 'Present', 'present', null, ['slideshow', 'play', 'full screen', 'start'], keysHint('presentHere')),
        ...a(open && can('present'), '🗒', 'Presenter view', 'present-presenter', null, ['notes', 'speaker', 'timer']),
        ...a(open && can('preview'), '▶', 'Preview', 'preview', null, ['phone', 'tablet', 'mobile', 'see', 'browser']),
        ...a(open, '⟨⟩', 'Export HTML', 'export-html', null, ['html', 'web', 'share', 'publish', 'save as']),
        ...a(open && can('pdf'), '📄', 'Export PDF', 'export-pdf', null, ['pdf', 'print', 'share', 'save as']),
        ...a(open, '📦', 'Share as a zip', 'share-zip', null, ['zip', 'share', 'send', 'archive', 'colleague', 'another computer']),
        ...a(open, '🌙', 'Night mode (dark / light)', 'toggle-dark-mode', null, ['dark', 'light', 'theme']),
        ...a(open && selected() > 0, '🧩', 'Make a component of the selection', 'make-macro', null, ['component', 'macro', 'reuse']),
        ...a(open && hasLang, '🌐', 'Translations', 'open-translations', null, ['language', 'translate', 'missing', 'csv'], ''),
        ...a(open, '🏠', 'Back to Home', 'go-home', null, ['home', 'start', 'recent', 'close']),
        // the drawing caches (core/caches.js): off to see if a display problem comes from them
        ...(open ? [{ kind: 'Command', icon: '🧪', title: cachesOn() ? 'Draw without caches (to diagnose a display problem)' : 'Draw with caches again', hint: cachesOn() ? '' : 'caches are off: slower', keywords: ['cache', 'caches', 'diagnose', 'debug', 'stale', 'slow', 'redraw'], run: () => { setCachesOn(!cachesOn()); renderEditor(); } }] : []),
        ...docTypes().flatMap(t => a(true, t.icon || '+', `New ${t.kind || t.label}`, 'new-project', t.name, ['new', 'create', t.name, ...(t.words || [])])),
        ...a(true, '📂', 'Open a project…', 'open-project', null, ['open', 'file', 'load']),
        ...a(true, '📥', `Import a talk (${formatLabels(', ')})`, 'import-talk', null, ['import', 'latex', ...IMPORT_FORMATS.flatMap(f => [f.id, f.label.toLowerCase(), f.ext])]),
        ...tutorials().flatMap(({ type }) => { const t = getDocType(type) || {}; return a(true, '🎓', `Tutorial: a ${t.kind || type}`, 'help', `tutorial-${type}`, ['learn', 'tutorial', 'help', 'example', type, ...(t.words || [])]); }),
        ...a(true, '📘', 'Gluon format reference', 'help', 'format', ['format', 'syntax', 'reference', 'docs', 'help']),
        ...a(true, '📖', 'User guide', 'help', 'guide', ['guide', 'manual', 'docs', 'help']),
    ];
}

function placeEntries() {
    if (!editorOpen()) return [];
    const tabs = [['presentation', 'Presentation', ['slide size', 'aspect', 'author', 'title', 'date']], ['defaults', 'Defaults', ['font', 'size', 'default text']], ['styles', 'Styles', ['style', 'title style']], ['colors', 'Colors', ['theme', 'palette', 'colour', 'primary', 'accent']], ['variables', 'Variables', ['variable', 'values', 'json', 'csv', 'results']], ['versions', 'Versions', ['language', 'translation', 'audience', 'versions']], ['files', 'Files', ['import', 'library', 'theme library']]];
    const settingsOf = (tab) => async () => (await import('./projectSettings.js')).openProjectSettings(tab);
    return [
        ...tabs.map(([tab, label, keywords]) => ({ kind: 'Open', icon: '⚙️', title: `Project settings → ${label}`, hint: '', keywords: ['settings', 'project', ...keywords], run: settingsOf(tab) })),
        { kind: 'Open', icon: '📚', title: 'Bibliography (.bib)', keywords: ['bibtex', 'citation', 'cite', 'references', 'zotero'], run: () => runAction('open-bib') },
        { kind: 'Open', icon: '∑', title: 'LaTeX macros', keywords: ['latex', 'newcommand', 'macro', 'math'], run: () => runAction('open-macros') },
        { kind: 'Open', icon: '🗂', title: 'Project files', keywords: ['figures', 'data', 'files', 'libraries', 'cleanup', 'unused'], run: () => runAction('open-project-files') },
    ];
}

// ---------- what is in the file ----------

// the type's own (slides: each slide; a page: its headings): its editor's paletteEntries part
function typeEntries() {
    if (!editorOpen()) return [];
    const fn = docEditor().paletteEntries;
    return typeof fn === 'function' ? fn() || [] : [];
}

function objectEntries() {
    if (!editorOpen()) return [];
    const out = [];
    const type = getDocType(docType()) || {};
    state.slides.forEach((slide, page) => {
        forEachElementDeep(slide.elements || [], (el) => {
            if (el.name) out.push({ kind: 'Object', icon: '◎', title: String(el.name), hint: `${el.type}${type.onePage ? '' : ` · ${type.noun || 'page'} ${page + 1}`}`, keywords: [el.type], run: () => goToNamed(String(el.name)) });
        });
    });
    return out;
}

function variableEntries() {
    if (!editorOpen()) return [];
    let values = {};
    try { values = allVariables(); } catch (e) { return []; }
    return Object.entries(values).filter(([name]) => !name.startsWith('_')).map(([name, value]) => {
        const shown = typeof value === 'number' ? String(Math.round(value * 1000) / 1000) : typeof value === 'string' ? value : '';
        return {
            kind: 'Variable', icon: '𝑥', title: name, hint: shown.length > 24 ? `${shown.slice(0, 24)}…` : shown, keywords: ['variable'],
            run: async () => {
                // the input that sets it (a slider, a checkbox…), else Project settings → Variables
                for (let page = 0; page < state.slides.length; page++) {
                    const i = (state.slides[page].elements || []).findIndex(e => e.var === name);
                    if (i >= 0) { pageHook('goToPage', page); setSelectedElementIndices([i], i); renderEditor(); pageHook('showElement', state.slides[page].elements[i]); return; }
                }
                (await import('./projectSettings.js')).openProjectSettings('variables');
            },
        };
    });
}

/** Installs the sources; `runAction(name, arg)` runs one of the window's buttons (main.js). */
export function initPaletteSources({ runAction: run }) {
    runAction = run;
    [addEntries, tourEntries, shortcutEntries, actionEntries, placeEntries, typeEntries, objectEntries, variableEntries].forEach(addPaletteSource);
}
