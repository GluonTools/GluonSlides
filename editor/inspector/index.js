// ============================================================
// editor/inspector/index.js — The .gl inspector drawer: an editable,
// bidirectionally synced view of the project's Gluon source.
//
//   code-editor/    the CodeMirror wrapper, .gl syntax mode and tokenizer,
//                   asking providers (providers/: what it knows of the project)
//   glNavigation.js line <-> {slideId, elementId} mapping
//   settings.js     settings persistence + popover
//   contextMenu.js  right-click "Go to Gluon file"
//
// Sync model: while the user has no unapplied draft and the editor is
// not focused, the text follows the canvas (on every `editor-rendered`
// event). Edits are applied back to state with Apply / Ctrl+Enter, or
// automatically (debounced) when auto-apply is on.
// ============================================================

import { builtinMacro } from '../../core/builtinMacros.js';
import { escapeHtml } from '../../core/draw.js';
import { state, serializeProject, parseProjectContent, applyProjectData, findElementPath, whenApiReady, pyApi } from '../../core/state.js';
import { looksLikeGl, elementDirectiveWords } from '../../core/gl/glformat.js';
import { flashSaveIndicator } from '../../editor-core/saving.js';
import { commit } from '../../editor-core/edits.js';
import {
    session, setSelectedElementIndices, setSelectedSlideIndices, setEditingGroup, activeElements,
    resetSelection,
} from '../../editor-core/session.js';
import { syncProjectChrome } from '../projectChrome.js';
import { hydrateFigures } from '../../elements/figure/figure.js';
import { renderEditor } from '../editor.js';
import { undo, redo } from '../../editor-core/history.js';
import { pageHook } from '../docEditor.js';
import { createGlCodeEditor } from '../../code-editor/codeEditor.js';
import { setDocumentDirectives, setElementDirectives } from '../../code-editor/tokenizer.js';
import './providers/index.js'; // what the code editor knows of the project
import { docTypeDirectives, docTypeBodyDirectives } from '../../core/gl/doctypes.js';
import { findGlTargetLine, findTargetAtLine, formatTargetLabel, parseIdValue } from './glNavigation.js';
import { openMenu } from './contextMenu.js';
import { pathAt, insideProject } from '../../code-editor/pathAt.js';
import { directiveAt } from '../../ui/glDocs.js';
import { openGlHelp, closeGlHelp } from '../../ui/glHelp.js';
import {
    getSettings,
    loadSettings,
    saveSettings,
    updateSettings,
    applySettingsToDrawer,
    createSettingsPopover,
    maxDrawerHeight,
    MIN_DRAWER_HEIGHT,
} from './settings.js';
import { initContextMenu } from './contextMenu.js';
import { goToVariable } from '../../ui/goToVariable.js';
import { libraryFiles, libraryText, applyLibraryText, loadImportedLibraries, includedText, applyIncludedText } from '../../core/macros.js';
import { EVENT, emit, on } from '../../core/events.js';

const DRAWER_ID = 'gl-inspector-drawer';
const SETTINGS_ID = 'gl-inspector-settings-popover';
const STYLESHEETS = [
    'libs/codemirror/codemirror.min.css',
    'libs/codemirror/show-hint.min.css',
    'editor/inspector/inspector.css',
];
const APPLY_DEBOUNCE_MS = 350;
const FOLLOW_DELAY_MS = 150; // the cursor resting this long: the canvas shows its object

let drawer = null;
let editor = null;
let settingsPopover = null;
let initialized = false;

let currentTarget = {};      // { slideId, elementId } the view is centred on
let isOpen = false;
let isFocused = false;
let hasUnappliedDraft = false;
let activeFile = 'project'; // 'project', a macro library file such as macros.gl, or an included file of entries (entries.gl)
const isIncluded = (file) => (state.includes || []).includes(file);
let syncedText = '';         // text as last loaded from / applied to state
let isApplying = false;      // inspector -> state in progress
let isNavigating = false;    // caret -> canvas selection in progress
let debounceTimer = null;

// ---------- Small DOM helpers ----------

function ensureStylesheets() {
    for (const href of STYLESHEETS) {
        if (document.querySelector(`link[rel="stylesheet"][href="${href}"]`)) continue;
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = href;
        document.head.appendChild(link);
    }
}

function setBadge(mode, text) {
    if (!drawer) return; // not built yet (a replacement applied from Find)
    const badge = drawer.querySelector('.gl-inspector-badge');
    badge.classList.toggle('listening', mode === 'listening');
    badge.classList.toggle('error', mode === 'error');
    badge.textContent = text;
}

function setStatus(text) {
    if (!drawer) return;
    drawer.querySelector('.gl-inspector-status').textContent = text;
}

function applySettings() {
    applySettingsToDrawer(drawer);
    editor.setTabSize(getSettings().tabSize);
    editor.refresh();
}

// ---------- Drawer construction ----------

function attachResizeHandle() {
    const handle = document.createElement('div');
    handle.className = 'gl-inspector-resize-handle';
    handle.title = 'Drag up or down to resize inspector';
    drawer.prepend(handle);

    let startY = 0;
    let startHeight = 0;

    const onMove = (e) => {
        const next = Math.max(MIN_DRAWER_HEIGHT, Math.min(maxDrawerHeight(), startHeight + (startY - e.clientY)));
        drawer.style.height = `${next}px`;
        editor.refresh();
    };
    const onUp = () => {
        drawer.classList.remove('resizing');
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        updateSettings({ drawerHeight: drawer.getBoundingClientRect().height });
    };

    handle.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        startY = e.clientY;
        startHeight = drawer.getBoundingClientRect().height;
        drawer.classList.add('resizing');
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
    });
}

function buildDrawer() {
    ensureStylesheets();

    drawer = document.createElement('section');
    drawer.id = DRAWER_ID;
    drawer.setAttribute('aria-label', 'Gluon File Inspector');
    drawer.innerHTML = `
        <div class="gl-inspector-header">
            <div class="gl-inspector-meta">
                <strong>.gl Inspector</strong>
                <span class="gl-inspector-tabs" role="tablist"></span>
                <span class="gl-inspector-badge">Editor Sync</span>
                <span class="gl-inspector-status" id="gl-inspector-status">Ready</span>
            </div>
            <div class="gl-inspector-actions">
                <button type="button" data-action="apply" class="primary" title="Apply .gl changes to editor (Ctrl/Cmd+Enter)">Apply</button>
                <button type="button" data-action="reset" title="Discard draft & reload from editor state">Reset from State</button>
                <button type="button" data-action="settings" title="Editor & syntax highlight settings">⚙ Settings</button>
                <button type="button" data-action="close" title="Close inspector">✕</button>
            </div>
        </div>
        <div class="gl-inspector-body">
            <div class="gl-code-editor"></div>
        </div>`;
    document.body.appendChild(drawer);

    // the document types' own directives (.slide, .master…) coloured as directives
    setElementDirectives(elementDirectiveWords());
    setDocumentDirectives(docTypeDirectives(), docTypeBodyDirectives());
    editor = createGlCodeEditor(drawer.querySelector('.gl-code-editor'), {
        tabSize: getSettings().tabSize,
        onApplyShortcut: () => applyNow({ silentOnError: false }),
        // nothing more to undo in the text (it is set again after each apply): the app's undo, each apply a step
        onHistoryEnd: (which) => {
            if (hasUnappliedDraft) return;
            if (!(which === 'undo' ? undo() : redo())) return;
            syncProjectChrome();
            renderEditor();
            refreshFromState({ force: true });
        },
        // right-click: a file path there (Open file, Open containing folder), this file's folder
        onContextMenu: (where, e) => {
            const help = helpEntry(where);
            const files = fileMenu(where);
            const entries = help ? [help, ...(files.length ? ['-', ...files] : [])] : files;
            if (!entries.length) return; // the browser's own menu
            e.preventDefault();
            openMenu({ x: e.clientX, y: e.clientY }, entries);
        },
        // Ctrl+click (the providers say on what): a variable, a macro, a layout, a function, a text style or an imported file: its definition
        onDefinition: (ref, e) => {
            if (ref.kind === 'variable') return goToVariable(ref.name);
            setTimeout(() => goToDefinition(ref, e));
            return true;
        },
    });
    attachResizeHandle();

    settingsPopover = createSettingsPopover(SETTINGS_ID, { onChange: applySettings });

    drawer.querySelector('.gl-inspector-tabs').addEventListener('click', (e) => {
        const tab = e.target.closest('[data-file]');
        if (tab) switchFile(tab.dataset.file);
    });

    // the canvas follows the cursor once it rests (holding an arrow key: not at every object
    // it passes, each a redraw); a click, at once
    let followTimer = null;
    let clickedAt = 0;
    drawer.addEventListener('mousedown', () => { clickedAt = performance.now(); }, true);
    editor.onCursorLineChange((lineIdx) => {
        if (activeFile !== 'project') return; // libraries are not on a slide
        const target = findTargetAtLine(editor.getValue(), lineIdx);
        if (!target) return;
        setStatus(formatTargetLabel(target, lineIdx));
        clearTimeout(followTimer);
        const follow = () => { if (activeFile === 'project' && !hasUnappliedDraft) selectOnCanvas(target); };
        if (performance.now() - clickedAt < 300) follow();
        else followTimer = setTimeout(follow, FOLLOW_DELAY_MS);
    });

    editor.onFocusChange((focused) => {
        isFocused = focused;
        if (focused) {
            setBadge('listening', 'Editor Listening');
        } else if (!hasUnappliedDraft) {
            setBadge('synced', 'Editor Sync');
            refreshFromState({ force: true });
        }
    });

    editor.onInput((text) => {
        clearTimeout(debounceTimer);
        // Undoing back to the synced text is not a draft.
        hasUnappliedDraft = text !== syncedText;
        if (!hasUnappliedDraft) return;
        setBadge('listening', 'Editor Listening');
        if (getSettings().autoApply) {
            debounceTimer = setTimeout(() => applyInspectorText(text, { silentOnError: true }), APPLY_DEBOUNCE_MS);
        }
    });

    const actions = {
        apply: () => applyNow({ silentOnError: false }),
        reset: () => {
            clearTimeout(debounceTimer);
            hasUnappliedDraft = false;
            refreshFromState({ force: true });
        },
        settings: () => settingsPopover.setOpen(!settingsPopover.isOpen(), {
            anchorBottom: drawer.getBoundingClientRect().height,
        }),
        close: () => closeGlInspector(),
    };
    drawer.querySelector('.gl-inspector-actions').addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-action]');
        if (!btn) return;
        e.stopPropagation();
        actions[btn.dataset.action]();
    });

    applySettings();
}

// ---------- Inspector -> canvas ----------

/**
 * Selects the slide/element the caret is on, without touching the text.
 * An element inside a group opens that group for editing.
 */
function selectOnCanvas(target) {
    if (!state.slides.length) return;

    let slideIdx = state.slides.findIndex(s => parseIdValue(s.id) === parseIdValue(target.slideId));
    if (slideIdx === -1) slideIdx = Math.max(0, Math.min(session.currentSlideIndex, state.slides.length - 1));
    const slide = state.slides[slideIdx];

    const elementId = parseIdValue(target.elementId);
    const path = elementId === null ? [] : (findElementPath(slide, elementId) || []);
    const groupId = path.length ? path[path.length - 1].id : null;
    const container = path.length ? path[path.length - 1].children : slide.elements;
    const elIdx = elementId === null ? -1 : container.findIndex(el => el.id === elementId);

    const wanted = elIdx >= 0 ? [elIdx] : [];
    const current = session.selectedElementIndices || [];
    const unchanged = session.currentSlideIndex === slideIdx && session.editingGroupId === groupId
        && current.length === wanted.length && current.every((v, i) => v === wanted[i]);
    if (unchanged) return;

    currentTarget = { slideId: slide.id, elementId: elIdx >= 0 ? container[elIdx].id : null };
    session.currentSlideIndex = slideIdx;
    setSelectedSlideIndices([slideIdx]);
    setEditingGroup(groupId);
    setSelectedElementIndices(wanted, elIdx >= 0 ? elIdx : null);

    isNavigating = true;
    try {
        renderEditor();
    } finally {
        isNavigating = false;
    }
    // a page is one long sheet: the object scrolled into view when it is off screen
    // (slides need nothing: showing its slide shows it). Inside a group: the group, placed on the page.
    if (elIdx >= 0) showIfOffScreen(path.length ? path[0] : container[elIdx]);
}

/** Brings `el` (on the page shown) into view through the document type (a page scrolls), unless it is already there. */
function showIfOffScreen(el) {
    const node = document.querySelector(`#slide-canvas [data-element-id="${CSS.escape(String(el.id))}"]`);
    const ws = document.getElementById('workspace-area');
    if (node && ws) {
        const r = node.getBoundingClientRect();
        const view = ws.getBoundingClientRect();
        if (r.bottom > view.top && r.top < view.bottom) return; // (partly) visible: left where it is
    }
    pageHook('showElement', el);
}

function applyNow({ silentOnError }) {
    clearTimeout(debounceTimer);
    return applyInspectorText(editor.getValue(), { silentOnError });
}

function reportError(badge, message, silentOnError) {
    setBadge('error', badge);
    setStatus(message);
    if (!silentOnError) alert(`Could not apply .gl: ${message}`);
    return false;
}

/** Parses `glText` and, if valid, replaces the project in state with it. */
export async function applyInspectorText(glText, { silentOnError = true } = {}) {
    const raw = String(glText ?? '');
    if (isIncluded(activeFile)) return applyIncluded(raw, silentOnError);
    if (activeFile !== 'project') return applyLibrary(raw, silentOnError);
    return applyProjectText(raw, { silentOnError });
}

/**
 * The project's whole .gl text `raw` applied (an undo step), if it reads:
 * from the source view, or a replacement in the .gl (ui/find.js). False
 * (and said) when it doesn't: nothing changed.
 */
export async function applyProjectText(raw, { silentOnError = true } = {}) {
    if (!raw.trim() || !looksLikeGl(raw)) {
        return reportError('Invalid .gl', 'Expected .project / .slide directives', silentOnError);
    }

    let parsed;
    try {
        parsed = parseProjectContent(raw);
    } catch (err) {
        return reportError('Parse Error', err.message, silentOnError);
    }

    isApplying = true;
    try {
        await hydrateFigures(parsed.slides, state.projectFolder);
        applyProjectData(parsed);
        resetSelection({ reset: false }); // the same slide, nothing selected
        await loadImportedLibraries(); // a new .import line takes effect at once
        if (drawer) renderTabs();
        if (activeFile === 'project') { hasUnappliedDraft = false; syncedText = raw; }
        syncProjectChrome();
        commit({ redraw: 'all' }); // also records an undo checkpoint
        setBadge(isFocused ? 'listening' : 'synced', isFocused ? 'Editor Listening' : 'Synced');
        setStatus('Applied to editor');
        return true;
    } finally {
        isApplying = false;
    }
}

/** Applies the text of the active library tab (definitions only). */
async function applyLibrary(raw, silentOnError) {
    try {
        applyLibraryText(activeFile, raw);
    } catch (err) {
        return reportError('Parse Error', err.message, silentOnError);
    }
    isApplying = true;
    try {
        hasUnappliedDraft = false;
        syncedText = raw;
        commit({ redraw: 'all' }); // every instance follows the new definitions
        setBadge(isFocused ? 'listening' : 'synced', isFocused ? 'Editor Listening' : 'Synced');
        setStatus(`Applied ${activeFile} — all instances updated`);
        return true;
    } finally {
        isApplying = false;
    }
}

/** Applies the text of an included file's tab (its entries: every query redrawn; saved with the project). */
async function applyIncluded(raw, silentOnError) {
    try {
        applyIncludedText(activeFile, raw);
    } catch (err) {
        return reportError('Parse Error', err.message, silentOnError);
    }
    isApplying = true;
    try {
        hasUnappliedDraft = false;
        syncedText = raw;
        session.isDirty = true; // written with the project
        commit({ redraw: 'all' });
        setBadge(isFocused ? 'listening' : 'synced', isFocused ? 'Editor Listening' : 'Synced');
        setStatus(`Applied ${activeFile} — the queries show the entries as they are now (saved with the project)`);
        return true;
    } finally {
        isApplying = false;
    }
}

// ---------- File tabs ----------

function renderTabs() {
    const files = [...new Set(['project', ...libraryFiles(), ...(state.includes || [])])];
    if (!files.includes(activeFile)) activeFile = 'project';
    const tabs = drawer.querySelector('.gl-inspector-tabs');
    // Rebuild only when the file list changes: replacing the buttons
    // between mousedown and mouseup (the editor's blur refreshes the
    // view) would swallow the click on a tab.
    const key = files.length < 2 ? '' : files.join('|');
    if (tabs.dataset.files !== key) {
        tabs.dataset.files = key;
        tabs.innerHTML = key === '' ? '' : files.map(f => `
            <button type="button" role="tab" data-file="${escapeHtml(f)}">${f === 'project' ? 'Project' : f === '~/layouts.gl' ? 'My layouts (all projects)' : escapeHtml(f)}</button>`).join('');
    }
    tabs.querySelectorAll('[data-file]').forEach(b => b.classList.toggle('active', b.dataset.file === activeFile));
}

function switchFile(file) {
    if (file === activeFile) return;
    if (hasUnappliedDraft) {
        setStatus('Apply or Reset your changes before switching files');
        return;
    }
    activeFile = file;
    renderTabs();
    refreshFromState({ force: true });
}

// ---------- Canvas -> inspector ----------

/**
 * Re-serializes the project into the editor. Skipped while the user is
 * typing or has a draft, unless `force` is set.
 */
function refreshFromState({ force = false, jump = false } = {}) {
    if (editor) editor.refreshVariables(); // the variables' colours (refreshed with the text)
    if (!isOpen || isApplying || isNavigating) return;
    if (!force && (isFocused || hasUnappliedDraft)) return;

    renderTabs();
    if (isIncluded(activeFile)) {
        const text = includedText(activeFile);
        editor.setValue(text);
        syncedText = text;
        hasUnappliedDraft = false;
        setBadge('synced', 'Editor Sync');
        setStatus(`${activeFile} — entries (.talk title:… date:…), drawn by the queries of the pages that include it`);
        return;
    }
    if (activeFile !== 'project') {
        const text = libraryText(activeFile);
        editor.setValue(text);
        syncedText = text;
        hasUnappliedDraft = false;
        setBadge('synced', 'Editor Sync');
        setStatus(`${activeFile === '~/layouts.gl' ? 'My layouts, for every project (your settings folder)' : activeFile} — ${/layouts/.test(activeFile) ? 'slide layouts (.layout)' : /drawings/.test(activeFile) ? 'drawings (.define)' : 'library (.define, .layout)'}`);
        return;
    }

    const glText = serializeProject();
    editor.setValue(glText);
    syncedText = glText;
    hasUnappliedDraft = false;
    const lineIdx = findGlTargetLine(glText, currentTarget);
    setBadge('synced', 'Editor Sync');
    setStatus(formatTargetLabel(currentTarget, lineIdx));
    if (jump) editor.jumpToLine(lineIdx);
    else editor.setHighlightLine(lineIdx);
}

function followSelection() {
    const slide = state.slides[session.currentSlideIndex];
    if (!slide) return;
    const el = session.selectedElementIndex !== null ? activeElements()[session.selectedElementIndex] : null;
    const group = session.editingGroupId;
    currentTarget = { slideId: slide.id, elementId: el ? el.id : group };
}

/**
 * The source view's right-click menu: on a file path (a figure, a data
 * file, an imported library, an original kept in sync), Open file (a file
 * of the project only: a path written in a shared file may name anything)
 * and Open containing folder; anywhere, the folder of the file shown.
 */
function fileMenu({ ch, text }) {
    const api = pyApi();
    const folder = state.projectFolder;
    if (!api || !folder || typeof api.open_containing_folder !== 'function') return [];
    const failed = (res) => { if (!res || !res.success) flashSaveIndicator((res && res.error) || 'Could not open it'); };
    const path = pathAt(text, ch);
    const entries = path ? pathEntries(path, text) : [];
    // the file shown: the project's .gl, or a library of it (the user's layouts live in the settings folder: not offered)
    const shown = activeFile === 'project' ? null : activeFile;
    if (!shown || !shown.startsWith('~')) {
        const name = shown || (state.projectPath ? state.projectPath.split(/[\\/]/).pop() : 'the project');
        entries.push({ icon: '📂', label: `Open containing folder (${name})`, run: async () => failed(await api.open_containing_folder(folder, shown || '.')) });
    }
    return entries;
}

// ---------- Public API ----------


export function openGlInspector(target = {}) {
    activeFile = 'project';
    currentTarget = target || {};
    isOpen = true;
    hasUnappliedDraft = false;
    drawer.classList.add('open');
    applySettings();
    refreshFromState({ force: true, jump: true });
}

/**
 * Opens the inspector on a library file (layouts.gl, drawings.gl,
 * macros.gl…); a file the project doesn't import yet is imported first
 * (with the built-in layouts written in it, for layouts.gl, to start from).
 */
export async function openLibraryFile(file) {
    const { USER_LAYOUTS, defaultLayoutsText, getUserLayouts } = await import('../../core/layouts.js');
    const isUser = file === USER_LAYOUTS;
    if (isUser) state._userLayoutsOpen = true; // a tab for it from now on (not an import of the project)
    else if (isIncluded(file)) {
        // a file of entries (.include): its own tab, its text as written
        if (!isOpen) openGlInspector({});
        hasUnappliedDraft = false;
        activeFile = file;
        refreshFromState({ force: true });
        setStatus(`${file} — entries: edit, then Apply (saved with the project)`);
        return;
    } else if (!(state.imports || []).includes(file)) {
        state.imports = [...(state.imports || []), file];
        await loadImportedLibraries();
        commit();
    }
    if (!isOpen) openGlInspector({});
    hasUnappliedDraft = false;
    activeFile = file;
    refreshFromState({ force: true });
    const empty = isUser ? !getUserLayouts().length : file === 'layouts.gl' && !(state.layouts || []).some(l => l.source === file);
    if (empty && /layouts/.test(file)) {
        // empty: the app's layouts as comments, to copy and change (one with the same name replaces it)
        const sample = defaultLayoutsText().trim().split('\n').filter(l => !l.startsWith('#')).map(l => `# ${l}`).join('\n');
        const where = isUser ? 'every project' : 'this project';
        editor.setValue(`${editor.getValue().replace(/\s+$/, '')}\n\n# Your layouts for ${where} go here: .layout blocks of .glue lines\n# (docs/layouts.md). The app's own (layouts/default.gl), to copy and\n# change — one with the same name replaces it:\n#\n${sample}\n`);
        syncedText = editor.getValue();
    }
    setStatus(`${isUser ? 'My layouts (all projects)' : file} — edit, then Apply`);
}

/** Opens the inspector on the file defining component `name`, at its .function {name} (or older .define) line. */
export function openMacroDefinition(name) {
    const macro = state.macros && state.macros[name];
    if (!macro) {
        flashSaveIndicator(builtinMacro(name) ? `${name} comes with the app (a component of the same name in the project replaces it)` : `No component called ${name} (is its file imported?)`);
        return;
    }
    if (!isOpen) openGlInspector({});
    hasUnappliedDraft = false;
    activeFile = macro.source === 'project' ? 'project' : macro.source;
    refreshFromState({ force: true });
    const lines = editor.getValue().split('\n');
    const idx = lines.findIndex(l => l.startsWith(`.function {${name}}`) || l.startsWith(`.define {${name}}`));
    if (idx >= 0) {
        editor.jumpToLine(idx);
        setStatus(`Definition of ${name} — ${activeFile === 'project' ? 'project file' : activeFile}`);
    }
}

/**
 * ❓ Help: .query — the directive of the line right-clicked, its section of the format's
 * documentation (ui/glHelp.js), with the parameter under the cursor; the directive a layer or
 * a part is under (a plot's .line, a table's .data) when the line's own has no section.
 */
function helpEntry({ line, ch, text }) {
    const at = directiveAt(text, ch);
    if (!at) return null;
    const lines = editor ? editor.getValue().split('\n') : [];
    const indent = (l) => l.match(/^\s*/)[0].length;
    let parent = '';
    for (let i = line - 1; i >= 0 && indent(text) > 0; i--) {
        if (indent(lines[i]) < indent(text) && /^\s*\./.test(lines[i])) { parent = (directiveAt(lines[i], 0) || {}).name || ''; break; }
    }
    const name = at.name.replace(/^macro\./, '');
    const instance = at.name.startsWith('macro.') || Boolean(state.macros && state.macros[name]) || Boolean(builtinMacro(name));
    return {
        icon: '❓',
        label: `Help: .${at.name}${at.param ? ` — ${at.param}:` : ''}`,
        run: () => openGlHelp({ name, parent, param: at.param, instance }),
    };
}

/**
 * What can be done with file `path` written on line `text`: open it (a file of the project
 * only: a path written in a shared file may name anything), open its folder, and, a copy
 * following an original (original:, originalPath: on the line), the original's folder.
 */
function pathEntries(path, text = '') {
    const api = pyApi();
    const folder = state.projectFolder;
    if (!api || !folder || typeof api.open_containing_folder !== 'function') return [];
    const failed = (res) => { if (!res || !res.success) flashSaveIndicator((res && res.error) || 'Could not open it'); };
    const entries = [];
    if (insideProject(path)) entries.push({ icon: '↗', label: `Open ${path}`, run: async () => failed(await api.open_project_file(folder, path)) });
    entries.push({ icon: '📁', label: `Open the folder of ${path}`, run: async () => failed(await api.open_containing_folder(folder, path)) });
    const orig = String(text).match(/(?:^|\s)(?:original|originalPath):("(?:[^"\\]|\\.)*"|\S+)/);
    const original = orig ? orig[1].replace(/^"|"$/g, '') : '';
    if (original && original !== path) {
        entries.push({ icon: '📂', label: `Open the folder of its original (${original.split(/[\\/]/).pop()})`, run: async () => failed(await api.open_containing_folder(folder, original)) });
    }
    return entries;
}

/** Ctrl+click on a query's from:talk / as:talk: the component drawing them, else the entries in their file. */
async function openRecordKind(name) {
    if (state.macros && state.macros[name]) { openMacroDefinition(name); return; }
    const rec = (state._records || []).find(r => r.kind === name);
    if (rec && rec.source) {
        await openLibraryFile(rec.source);
        const idx = editor.getValue().split('\n').findIndex(l => l.startsWith(`.${name}`) && /[\s]|$/.test(l.charAt(name.length + 1)));
        if (idx >= 0) editor.jumpToLine(idx);
        setStatus(`No component called ${name}: its entries, in ${rec.source} (drawn as a list)`);
        return;
    }
    flashSaveIndicator(builtinMacro(name) ? `${name} comes with the app` : `No component and no entries called ${name} (is its file included?)`);
}

/** Ctrl+click on a name that is defined elsewhere (glNavigation.js definitionRefAt); `e`: the click (a menu opens there). */
function goToDefinition(ref, e) {
    if (ref.kind === 'record') { openRecordKind(ref.name); return; }
    if (ref.kind === 'bib') { import('../../ui/modals.js').then(m => m.openBibModal()); return; }
    if (ref.kind === 'path') {
        const entries = pathEntries(ref.name, ref.line || '');
        if (!entries.length) { flashSaveIndicator('Files need the app, and a saved project'); return; }
        openMenu(e ? { x: e.clientX, y: e.clientY } : { x: 200, y: 200 }, entries);
        return;
    }
    if (ref.kind === 'file') { openLibraryFile(ref.name); return; }
    if (ref.kind === 'link') { import('../links.js').then(m => m.followLink(ref.name)); return; } // editor/links.js: a page, an object, an address
    if (ref.kind === 'macro') {
        if (state.macros && state.macros[ref.name]) openMacroDefinition(ref.name);
        else if (builtinMacro(ref.name)) flashSaveIndicator(`${ref.name} comes with the app (a component of the same name in the project replaces it)`);
        else flashSaveIndicator(`No component called ${ref.name} (is its file imported?)`);
        return;
    }
    if (ref.kind === 'layout') openLayoutDefinition(ref.name);
    if (ref.kind === 'function' || ref.kind === 'style') openNamedDefinition(ref);
}

/** Opens the file declaring function / text style `name` (the project's or a library), at its line. */
async function openNamedDefinition({ kind, name }) {
    const { functionLibrary, styleLibrary } = await import('../../core/theme.js');
    const lib = kind === 'function' ? functionLibrary(state, name) : styleLibrary(state, 'text', name);
    if (lib) {
        await openLibraryFile(lib);
    } else {
        if (!isOpen) openGlInspector({});
        hasUnappliedDraft = false;
        activeFile = 'project';
        refreshFromState({ force: true });
    }
    const head = kind === 'function' ? `.function {${name}}` : `.style.text {${name}}`;
    const idx = editor.getValue().split('\n').findIndex(l => l.startsWith(head));
    if (idx >= 0) editor.jumpToLine(idx);
    setStatus(`${kind === 'function' ? 'Function' : 'Text style'} ${name} — ${lib || 'project file'}`);
}

/** Opens the inspector on the file defining layout `name`, at its .layout line (the app's own: shown in layouts.gl, as comments to copy). */
export async function openLayoutDefinition(name) {
    const { getLayout, USER_LAYOUTS } = await import('../../core/layouts.js');
    const layout = getLayout(name);
    if (!layout) { flashSaveIndicator(`No layout called ${name}`); return; }
    const file = layout.source === 'builtin' ? 'layouts.gl' : layout.source === 'user' ? USER_LAYOUTS : layout.source;
    if (file === 'project') {
        if (!isOpen) openGlInspector({});
        hasUnappliedDraft = false;
        activeFile = 'project';
        refreshFromState({ force: true });
    } else {
        await openLibraryFile(file);
    }
    const lines = editor.getValue().split('\n');
    const idx = lines.findIndex(l => l.replace(/^# /, '').startsWith(`.layout {${name}}`));
    if (idx >= 0) editor.jumpToLine(idx);
    const where = layout.source === 'builtin' ? 'built into the app: copy it here (without the #) to change it'
        : layout.source === 'user' ? 'My layouts (all projects)' : file === 'project' ? 'project file' : file;
    setStatus(`Layout ${name} — ${where}`);
}

export function isGlInspectorOpen() {
    return isOpen;
}

/** Typed in the source view and not applied yet (a replacement in the whole .gl would lose it). */
export function glDraftPending() {
    return isOpen && hasUnappliedDraft;
}

/** Shows line `lineIdx` of the project file with characters [ch, ch + length) selected (Find). */
export function showGlLine(lineIdx, ch = 0, length = 0, { focus = false } = {}) {
    if (!isOpen || activeFile !== 'project') openGlInspector({});
    refreshFromState({ force: true });
    if (editor.selectRange) editor.selectRange(lineIdx, ch, length, { focus });
    else editor.jumpToLine(lineIdx, { focus });
}

/** Opens the inspector at the current slide / selection, or closes it (Ctrl+E, Help menu). */
export function toggleGlInspector() {
    if (isOpen) {
        closeGlInspector();
        return;
    }
    followSelection();
    openGlInspector(currentTarget);
}

export function closeGlInspector() {
    clearTimeout(debounceTimer);
    settingsPopover.setOpen(false);
    isOpen = false;
    isFocused = false;
    hasUnappliedDraft = false;
    drawer.classList.remove('open');
}

export function initGlInspector() {
    if (initialized) return;
    initialized = true;

    buildDrawer();
    initContextMenu({ onGoTo: openGlInspector });
    loadSettings().then(applySettings);
    // Settings saved in the user config arrive once the bridge is ready.
    whenApiReady(60000).then(api => { if (api) loadSettings().then(applySettings); });

    document.addEventListener('click', (e) => {
        const popover = settingsPopover.element;
        const settingsBtn = drawer.querySelector('[data-action="settings"]');
        if (settingsPopover.isOpen() && !popover.contains(e.target) && !settingsBtn.contains(e.target)) {
            settingsPopover.setOpen(false);
        }
    });

    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        if (document.getElementById('gl-help-panel')) {
            closeGlHelp(); // the help first, the source view stays
        } else if (settingsPopover.isOpen()) {
            settingsPopover.setOpen(false);
        } else if (isOpen && !isFocused && session.editingGroupId === null) {
            // (While editing a group, Esc leaves the group instead.)
            closeGlInspector();
        }
    });

    window.addEventListener('beforeunload', saveSettings);

    // Follow the canvas: every full render, plus element-level edits.
    const onCanvasChanged = () => {
        if (!isOpen || isApplying || isNavigating) return;
        followSelection();
        refreshFromState();
    };
    on(EVENT.rendered, onCanvasChanged);
    on(EVENT.projectShown, () => closeGlInspector()); // another project (opened, a tab): its text is not this one
    on(EVENT.openMacroDefinition, (d) => openMacroDefinition(d.name));
    on(EVENT.slideEdited, onCanvasChanged);
    on(EVENT.thumbnailStale, onCanvasChanged);
}
