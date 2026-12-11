// ============================================================
// editor-core/saving.js — Changes to the open document and its saving:
// recordChange() at every edit's commit (editor-core/edits.js) (formulas follow, open macro sessions
// sync, an undo checkpoint, an autosave soon), autosave, the save
// indicator. Whether it changed since saved: session.isDirty.
// ============================================================

import { state, pyApi, currentSnapshot, serializeProject, repairGeometry, applyDocumentSize } from '../core/state.js';
import { reconcileFormulas } from '../core/bindings.js';
import { syncOpenSessions, saveChangedLibraries } from '../core/macros.js';
import { session, currentSlide } from './session.js';
import { flushVersionEdits } from '../core/versionView.js';
import { markOutdated } from '../core/translations.js';
import { recordUndoCheckpoint } from './history.js';
import { commit } from './edits.js';

export const AUTOSAVE_INTERVAL_MS = 5000;   // safety-net interval
export const AUTOSAVE_DEBOUNCE_MS = 800;    // save this long after the last change

/** What every committed change does (editor-core/edits.js). */
export function recordChange() {
    flushVersionEdits(); // columns' / tables' words edited in a version: into it (core/versionView.js)
    session.isDirty = true;
    const slide = currentSlide();
    if (slide) repairGeometry(slide.elements); // never saved or kept in the history as NaN
    applyDocumentSize(); // a page: as tall as its content
    reconcileFormulas(); // a moved formula-driven object: its formula's constant follows
    const outdated = markOutdated(state); // the default's words changed: their translations to review
    if (outdated.length) flashSaveIndicator(`${outdated.length === 1 ? 'Its translation' : `${outdated.length} translations`} marked to review: the ${outdated.length === 1 ? 'original' : 'originals'} changed`);
    syncOpenSessions(currentSlide()); // canvas edits inside a macro -> overrides / definition
    recordUndoCheckpoint();
    scheduleAutosave();
}

let autosaveTimer = null;
function scheduleAutosave() {
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(autoSaveTick, AUTOSAVE_DEBOUNCE_MS);
}

export function flashSaveIndicator(text) {
    const el = document.getElementById('save-indicator');
    if (!el) return;
    el.textContent = text;
    el.classList.add('visible');
    clearTimeout(flashSaveIndicator._t);
    flashSaveIndicator._t = setTimeout(() => el.classList.remove('visible'), 1600);
}

/** The open document is as last saved (or opened): nothing to save. */
export function markSaved() {
    session.lastSnapshot = currentSnapshot();
    session.isDirty = false;
}

/**
 * Writes the project if it changed since the last save. The snapshot
 * and text are captured *before* awaiting, so edits made while the
 * write is in flight stay marked dirty and are saved next time.
 */
async function saveIfChanged({ flash = null, force = false } = {}) {
    const api = pyApi();
    if (!state.projectPath || !api) return false;
    const snap = currentSnapshot();
    if (!force && snap === session.lastSnapshot) {
        session.isDirty = false;
        await saveChangedLibraries(); // only an imported library changed (a theme's style: core/theme.js)
        return false;
    }
    const res = await api.save_project_data(state.projectPath, serializeProject());
    if (!res || !res.success) {
        console.error('Save failed:', res && res.error);
        return false;
    }
    session.lastSnapshot = snap;
    session.isDirty = currentSnapshot() !== snap;
    await saveChangedLibraries(); // e.g. macros.gl, when a definition changed
    if (flash) flashSaveIndicator(flash);
    return true;
}

async function autoSaveTick() {
    if (!session.isDirty) return;
    await saveIfChanged({ flash: 'Autosaved ✓' });
}

export function startAutosave() {
    setInterval(autoSaveTick, AUTOSAVE_INTERVAL_MS);
}

export async function flushPendingSave() {
    if (!session.isDirty) return;
    await saveIfChanged();
}

export async function renameProject(value) {
    state.projectName = (value || '').trim() || 'Untitled Project';
    commit();
    // The name is not part of the snapshot, so force the write.
    await saveIfChanged({ flash: 'Saved ✓', force: true });
}
