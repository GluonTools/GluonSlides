// ============================================================
// editor/clipboard.js — Keyboard shortcuts: moving between pages
// (slides) and selecting several, arrow movement, cut/copy/paste,
// deletion, undo/redo. Objects are copied here; pages through the
// document type's editor parts (copyPages / pastePages, stepPage,
// extendPageSelection, deletePages: editor/docEditor.js), which also
// say when they can't (a slides deck while a master is edited).
// ============================================================

import { copiedLink, pasteAsText } from './linkClipboard.js';
import { remapConnectors } from '../core/connectors.js';
import { clipboardSourceNow, fromAnotherProject, bringAlong } from './projectTransfer.js';
import { busy } from '../ui/busy.js';
import { state, reassignIdsDeep, pyApi } from '../core/state.js';
import { remapGlueRefs } from './pasteIds.js';
import {
    renderEditor,
    deleteSelectedElements,
    moveSelectedElementsByArrow,
    groupSelected,
    ungroupSelected,
    leaveGroup,
    insertElement,
    reorderSelected,
    toggleLockSelected,
} from './editor.js';
import { pageHook } from './docEditor.js';
import { stepByArrow, stepForNew } from './stepView.js';
import { flashSaveIndicator } from '../editor-core/saving.js';
import { commit } from '../editor-core/edits.js';
import {
    getSelectedElementIndices, setSelectedElementIndices, activeElements, currentSlide,
} from '../editor-core/session.js';
import { undo, redo } from '../editor-core/history.js';
import { syncProjectChrome } from './projectChrome.js';
import { withDefaults } from '../core/defaults.js';
import { addImageFile, addImageData, addImagePath } from '../elements/figure/figure.js';
import { rowsFromClipboardText } from '../elements/table/table.js';
import { matches } from '../core/shortcuts.js';
import { DEFAULT_DOC_TYPE } from '../core/gl/doctypes.js';

const PASTE_OFFSET_PX = 40;

function isTypingTarget(activeEl) {
    return activeEl && (
        activeEl.contentEditable === 'true'
        || activeEl.tagName === 'INPUT'
        || activeEl.tagName === 'TEXTAREA'
        || activeEl.tagName === 'SELECT'
    );
}

function syncUiAfterHistoryChange() {
    syncProjectChrome();
    renderEditor();
}

/**
 * What was copied, app-wide (every tab pastes it; projectTransfer.js
 * brings files along from another project): elements, or pages (a
 * document type's: { type, items, noun }).
 */
const clipboard = { elements: null, pages: null, source: null };

/** "3 slides" / "Slide": for messages. */
const counted = (n, noun) => (n > 1 ? `${n} ${noun}s` : noun.charAt(0).toUpperCase() + noun.slice(1));

function copySelectionToClipboard() {
    const slide = currentSlide();
    const selectedElIndices = getSelectedElementIndices();

    if (selectedElIndices.length > 0 && slide) {
        const copiedEls = selectedElIndices
            .map(idx => activeElements()[idx])
            .filter(Boolean)
            .map(el => JSON.parse(JSON.stringify(el)));
        if (copiedEls.length > 0) {
            clipboard.elements = copiedEls;
            clipboard.pages = null;
            clipboard.source = clipboardSourceNow(); // pasted in another tab: files come along
            return {kind: 'elements', count: copiedEls.length};
        }
        return null;
    }

    const pages = pageHook('copyPages');
    if (pages && pages.items && pages.items.length) {
        clipboard.pages = { type: state.docType || DEFAULT_DOC_TYPE, items: pages.items, noun: pages.noun || 'page' };
        clipboard.elements = null;
        clipboard.source = clipboardSourceNow();
        return {kind: 'pages', count: pages.items.length, noun: clipboard.pages.noun};
    }

    return null;
}

export function initKeyboardShortcuts() {
    window.addEventListener('keydown', (e) => {
        const activeEl = document.activeElement;
        if (isTypingTarget(activeEl)) return;

        const slide = currentSlide();
        const hasCtrlOrCmd = e.ctrlKey || e.metaKey;

        // The changeable shortcuts (core/shortcuts.js): group, layers, lock, undo...
        if (matches(e, 'group') || matches(e, 'ungroup')) {
            e.preventDefault();
            if (matches(e, 'ungroup')) ungroupSelected();
            else groupSelected();
            return;
        }

        // Ctrl/Cmd + ] / [ — bring forward / send backward; with Shift: to front / back
        const layer = ['front', 'back', 'forward', 'backward'].find(id => matches(e, id));
        if (layer) {
            if (getSelectedElementIndices().length === 0) return;
            e.preventDefault();
            reorderSelected(layer);
            return;
        }

        // Ctrl/Cmd + Shift + L — lock / unlock the selection
        if (matches(e, 'lock')) {
            if (getSelectedElementIndices().length === 0) return;
            e.preventDefault();
            toggleLockSelected();
            return;
        }

        // Escape — leave the group being edited
        if (e.key === 'Escape' && (leaveGroup() || pageHook('escape'))) {
            e.preventDefault();
            return;
        }

        // 0a. Ctrl/Cmd + Shift + Z (or Ctrl/Cmd + Y) — Redo
        if (matches(e, 'redo')) {
            if (redo()) {
                syncUiAfterHistoryChange();
                e.preventDefault();
            }
            return;
        }

        // 0b. Ctrl/Cmd + Z (without Shift) — Undo
        if (matches(e, 'undo')) {
            if (undo()) {
                syncUiAfterHistoryChange();
                e.preventDefault();
            }
            return;
        }

        // 0c. Shift + ArrowUp / ArrowDown — extend multi-selection across pages
        if (e.shiftKey && !hasCtrlOrCmd && !e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
            const delta = e.key === 'ArrowUp' ? -1 : 1;
            if (pageHook('extendPageSelection', delta)) {
                e.preventDefault();
            }
            return;
        }

        // 0d'. Ctrl + ←/→ with nothing selected — one more step looked at on that side (editor/stepView.js)
        if (hasCtrlOrCmd && !e.shiftKey && !e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
            && getSelectedElementIndices().length === 0) {
            if (stepByArrow(e.key === 'ArrowLeft' ? -1 : 1, true)) e.preventDefault();
            return;
        }

        // 0d. Plain Arrow keys — move selected object(s) if any are selected, otherwise ←/→ the previous / next step
        // (editor/stepView.js; past the last, the next page) and ↑/↓ the previous / next page
        if (!hasCtrlOrCmd && !e.shiftKey && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
            if (getSelectedElementIndices().length > 0) {
                if (moveSelectedElementsByArrow(e.key, e.altKey)) {
                    e.preventDefault();
                }
                return;
            }
            if (!e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
                const delta = (e.key === 'ArrowUp' || e.key === 'ArrowLeft') ? -1 : 1;
                if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && stepByArrow(delta)) {
                    e.preventDefault();
                } else if (pageHook('stepPage', delta)) {
                    e.preventDefault();
                }
            }
            return;
        }

        // 1. Delete / Backspace — delete selected object(s), or selected page(s) if no object is active
        if (matches(e, 'delete')) {
            if (getSelectedElementIndices().length > 0) {
                if (deleteSelectedElements()) {
                    e.preventDefault();
                }
                return;
            }
            if (pageHook('deletePages', true)) {
                e.preventDefault();
            }
            return;
        }

        // 2. Ctrl/Cmd + X — cut selected element(s) or selected page(s) into clipboard
        if (matches(e, 'cut')) {
            const copied = copySelectionToClipboard();
            if (!copied) return;

            if (copied.kind === 'elements') {
                deleteSelectedElements(false);
                flashSaveIndicator(copied.count > 1 ? `${copied.count} objects cut ✓` : 'Object cut ✓');
                markInternalCopy();
                return;
            }

            if (copied.kind === 'pages') {
                pageHook('deletePages', false);
                flashSaveIndicator(`${counted(copied.count, copied.noun)} cut ✓`);
                markInternalCopy();
            }
            return;
        }

        // 3. Ctrl/Cmd + C — copy selected element(s), or selected page(s) if no element is active
        if (matches(e, 'copy')) {
            const copied = copySelectionToClipboard();
            if (!copied) return;

            if (copied.kind === 'elements') {
                flashSaveIndicator(copied.count > 1 ? `${copied.count} objects copied ✓` : 'Object copied ✓');
            } else if (copied.kind === 'pages') {
                flashSaveIndicator(`${counted(copied.count, copied.noun)} copied ✓`);
            }
            markInternalCopy(); // the browser's copy event follows (not prevented)
            return;
        }

        // 4. Ctrl/Cmd + V — an image from the system clipboard, else the
        // object(s) or page(s) copied in the app.
        if (matches(e, 'paste')) {
            clearTimeout(pendingPaste);
            pendingPaste = null;
            const api = pyApi();
            if (api && typeof api.read_clipboard === 'function') {
                // In the app the page gets no paste event without a focused
                // text field: the backend reads the clipboard.
                systemPasteAt = Date.now();
                pasteFromSystem(api, slide);
                return;
            }
            // In a browser the paste event comes next: an image in it wins
            // (see the 'paste' listener); otherwise, a moment later, what
            // was copied in the app is pasted.
            pendingPaste = setTimeout(() => { pendingPaste = null; pasteInternal(slide); }, PASTE_WAIT_MS);
        }
    });
    initImagePaste();
}

/** Pastes the objects or pages copied in the app (Ctrl+V without an image). */
async function pasteInternal(slide) {
    if (Array.isArray(clipboard.elements) && clipboard.elements.length > 0 && slide) {
        const pastedIndices = [];
        const copies = clipboard.elements.map(el => JSON.parse(JSON.stringify(el)));
        // From another project (tab): its figures, tables, macros and styles come along,
        // and the objects keep their place (a duplicate here would be offset).
        const other = fromAnotherProject(clipboard.source);
        const missing = other ? await busy('Copying the files they use…', bringAlong(copies, clipboard.source)) : [];
        // Paste mints fresh IDs (copy keeps the original's identity); connectors
        // among the pasted objects attach to the pasted copies (core/connectors.js).
        const idMap = new Map();
        copies.forEach(newEl => reassignIdsDeep(newEl, idMap));
        remapConnectors(copies, idMap, other ? [] : activeElements());
        remapGlueRefs(copies, idMap, activeElements());
        copies.forEach(newEl => {
            if (!other) {
                newEl.x += PASTE_OFFSET_PX;
                newEl.y += PASTE_OFFSET_PX;
            }
            stepForNew(newEl); // at the step looked at (editor/stepView.js)
            activeElements().push(newEl);
            pastedIndices.push(activeElements().length - 1);
        });
        setSelectedElementIndices(pastedIndices, pastedIndices[pastedIndices.length - 1]);
        commit({ redraw: 'all' });
        flashSaveIndicator(missing.length ? `Pasted; not found in the other project: ${missing.join(', ')}`
            : pastedIndices.length > 1 ? `${pastedIndices.length} objects pasted ✓` : 'Object pasted ✓');
        return;
    }

    // pages: the document type pastes them (a deck's slides into a deck)
    if (clipboard.pages && clipboard.pages.items.length && clipboard.pages.type === (state.docType || DEFAULT_DOC_TYPE)) {
        const copies = clipboard.pages.items.map(p => JSON.parse(JSON.stringify(p)));
        const otherProject = fromAnotherProject(clipboard.source);
        if (otherProject) {
            await busy('Copying the files they use…', bringAlong(copies.flatMap(p => p.elements || []), clipboard.source));
        }
        const n = pageHook('pastePages', copies, { otherProject: Boolean(otherProject) }) || 0;
        if (!n) return;
        commit({ redraw: 'all' });
        flashSaveIndicator(`${counted(n, clipboard.pages.noun)} pasted ✓`);
    }
}

// ---------- System clipboard: images and text in, a marker out ----------

const PASTE_WAIT_MS = 60;
const INTERNAL_MARKER = 'GluonSlides objects';
let pendingPaste = null;
let internalCopyAt = 0;

let systemPasteAt = 0;

/**
 * Ctrl+C/X in the app: the system clipboard is replaced (by the backend,
 * or by the copy event that follows in a browser), so an older
 * screenshot is not pasted instead of the objects.
 */
function markInternalCopy() {
    internalCopyAt = Date.now();
    const api = pyApi();
    if (api && typeof api.set_clipboard_text === 'function') {
        Promise.resolve(api.set_clipboard_text(INTERNAL_MARKER)).catch(() => {});
    }
}

/** Text from outside the app (not the marker of an in-app copy). */
function outsideText(text) {
    const t = String(text ?? '').replace(/\r\n?/g, '\n');
    return t.trim() && t.trim() !== INTERNAL_MARKER ? t.replace(/^\n+|\s+$/g, '') : '';
}

/**
 * Pasted text: a new text box holding it, centred on the slide, wide
 * enough for its lines (up to 70% of the slide) and tall enough for them.
 */
/** Cells copied from a spreadsheet: a table sized for them, centred. */
function addTableFromRows(rows) {
    const scale = state.slideWidth / 1920;
    const fontSize = Math.round(28 * scale);
    const width = Math.round(Math.min(state.slideWidth * 0.85, rows[0].length * 260 * scale));
    const height = Math.round(Math.min(state.slideHeight * 0.85, rows.length * fontSize * 1.9));
    insertElement('table', {
        rows, x: Math.round((state.slideWidth - width) / 2), y: Math.round((state.slideHeight - height) / 2), width, height,
    });
}

/** Pasted text: a table for spreadsheet cells, else a text box. */
function pasteOutsideText(text) {
    if (copiedLink(text) && pasteAsText()) return; // a link copied in the app (editor/linkClipboard.js)
    const rows = rowsFromClipboardText(text);
    if (rows) {
        addTableFromRows(rows);
        flashSaveIndicator(`Table pasted (${rows.length} × ${rows[0].length}) ✓`);
    } else {
        addTextBox(text);
        flashSaveIndicator('Text pasted ✓');
    }
}

export function addTextBox(text) {
    const slideW = state.slideWidth;
    const fontSize = withDefaults({ type: 'text' }).fontSize || Math.round(32 * slideW / 1920);
    const charW = fontSize * 0.55;
    const lines = text.split('\n');
    const longest = Math.max(...lines.map(l => l.length));
    const width = Math.round(Math.min(slideW * 0.7, Math.max(slideW * 0.2, longest * charW + fontSize)));
    const perLine = Math.max(1, Math.floor((width - fontSize) / charW));
    const rows = lines.reduce((n, l) => n + Math.max(1, Math.ceil(l.length / perLine)), 0);
    const height = Math.round(Math.min(state.slideHeight * 0.9, rows * fontSize * 1.5 + fontSize));
    insertElement('text', {
        content: text,
        x: Math.round((slideW - width) / 2),
        y: Math.round(Math.max(0, (state.slideHeight - height) / 2)),
        width, height,
        ...(lines.length > 1 ? { textAlign: 'left', verticalAlign: 'top' } : {}),
    });
}

/**
 * Ctrl+V in the app: the clipboard's image (or copied image files), or
 * its text as a new text box, else what was copied in the app.
 */
async function pasteFromSystem(api, slide) {
    let res = null;
    try {
        res = await api.read_clipboard();
    } catch (err) {
        res = null;
    }
    const insert = props => insertElement('figure', props);
    try {
        if (res && res.data_uri) {
            await addImageData(res.data_uri, insert);
            flashSaveIndicator('Image pasted ✓');
            return;
        }
        if (res && Array.isArray(res.paths) && res.paths.length) {
            for (const [i, path] of res.paths.entries()) {
                await addImagePath(path, insert, { x: state.slideWidth / 2 + i * 40, y: state.slideHeight / 2 + i * 40 });
            }
            flashSaveIndicator(res.paths.length > 1 ? `${res.paths.length} images pasted ✓` : 'Image pasted ✓');
            return;
        }
        if (res && outsideText(res.text) && slide) {
            pasteOutsideText(res.text.replace(/\r\n?/g, '\n').replace(/\n+$/, ''));
            return;
        }
    } catch (err) {
        flashSaveIndicator(`Could not paste the image: ${err.message}`);
        return;
    }
    pasteInternal(slide);
}

/** An image file in a paste event's data, or null. */
function clipboardImage(data) {
    if (!data) return null;
    const files = [...(data.files || [])].filter(f => f.type.startsWith('image/'));
    if (files.length) return files[0];
    const item = [...(data.items || [])].find(i => i.kind === 'file' && i.type.startsWith('image/'));
    return item ? item.getAsFile() : null;
}

function initImagePaste() {
    // Objects copied in the app replace what the system clipboard held,
    // so an older screenshot is not pasted instead of them.
    const writeMarker = (e) => {
        if (Date.now() - internalCopyAt > 500 || isTypingTarget(document.activeElement)) return;
        internalCopyAt = 0;
        if (e.clipboardData) {
            e.clipboardData.setData('text/plain', INTERNAL_MARKER);
            e.preventDefault();
        }
    };
    document.addEventListener('copy', writeMarker);
    document.addEventListener('cut', writeMarker);

    document.addEventListener('paste', async (e) => {
        if (isTypingTarget(document.activeElement)) return;
        const editor = document.getElementById('editor-view');
        if (!editor || !editor.classList.contains('active')) return;
        // Already handled from the keydown, through the backend.
        if (Date.now() - systemPasteAt < 1500) {
            e.preventDefault();
            return;
        }
        const file = clipboardImage(e.clipboardData);
        if (!file) {
            const text = outsideText(e.clipboardData && e.clipboardData.getData('text/plain'));
            if (!text || !currentSlide()) return; // the app's own clipboard is pasted (pendingPaste)
            e.preventDefault();
            clearTimeout(pendingPaste);
            pendingPaste = null;
            pasteOutsideText((e.clipboardData.getData('text/plain') || '').replace(/\r\n?/g, '\n').replace(/\n+$/, ''));
            return;
        }
        e.preventDefault();
        clearTimeout(pendingPaste);
        pendingPaste = null;
        try {
            await addImageFile(file, props => insertElement('figure', props));
            flashSaveIndicator('Image pasted ✓');
        } catch (err) {
            flashSaveIndicator(`Could not paste the image: ${err.message}`);
        }
    });
}