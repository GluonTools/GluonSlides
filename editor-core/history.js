// ============================================================
// editor-core/history.js — Undo / redo of the open document: snapshots
// of it (core/state.js currentSnapshot) with where the editor was. A
// checkpoint is recorded on each change (editor-core/saving.js
// recordChange, at each commit: editor-core/edits.js); the stacks are the session's (editor-core/session.js).
// ============================================================

import { state, currentSnapshot, applyProjectData, parseTexMacros } from '../core/state.js';
import { session, activeGroup, activeElements, getSelectedSlideIndices, getSelectedElementIndices } from './session.js';
import { flashSaveIndicator } from './saving.js';
import { rebaseEdits } from './edits.js';

export const MAX_HISTORY_ENTRIES = 100;

function where(snapshot) {
    return {
        snapshot,
        currentSlideIndex: session.currentSlideIndex,
        selectedSlideIndices: [...getSelectedSlideIndices()],
        selectedElementIndex: session.selectedElementIndex,
        selectedElementIndices: [...getSelectedElementIndices()],
    };
}

export function resetHistory() {
    session.undoStack = [];
    session.redoStack = [];
    session._isApplyingHistory = false;
    session._historyAnchorSnapshot = currentSnapshot();
}

export function recordUndoCheckpoint() {
    if (session._isApplyingHistory) return;
    const currentSnap = currentSnapshot();
    if (!session._historyAnchorSnapshot) {
        session._historyAnchorSnapshot = currentSnap;
    }
    if (currentSnap === session._historyAnchorSnapshot) return;

    session.undoStack.push(where(session._historyAnchorSnapshot));
    if (session.undoStack.length > MAX_HISTORY_ENTRIES) {
        session.undoStack.shift();
    }
    session.redoStack = [];
    session._historyAnchorSnapshot = currentSnap;
}

function applyHistoryEntry(entry) {
    if (!entry) return false;
    session._isApplyingHistory = true;
    try {
        const parsed = JSON.parse(entry.snapshot);
        applyProjectData(parsed);
        state._baseWords = null; // (core/translations.js markOutdated: what is there now taken as it is)
        if (typeof parsed.rawTexMacros === 'string') {
            state.rawTexMacros = parsed.rawTexMacros;
            state.projectMacros = parseTexMacros(state.rawTexMacros);
        }
        if (!state.masters[session.editingMasterIndex]) session.editingMasterIndex = null;

        if (state.slides.length === 0) {
            session.currentSlideIndex = 0;
            session.selectedSlideIndices = [];
            session.selectedElementIndex = null;
            session.selectedElementIndices = [];
        } else {
            const clampedSlideIdx = Math.max(0, Math.min(entry.currentSlideIndex ?? 0, state.slides.length - 1));
            session.currentSlideIndex = clampedSlideIdx;

            const validSlides = (entry.selectedSlideIndices || [])
                .filter(i => Number.isInteger(i) && i >= 0 && i < state.slides.length);
            session.selectedSlideIndices = validSlides.length > 0 ? [...new Set(validSlides)].sort((a, b) => a - b) : [clampedSlideIdx];

            activeGroup(); // drops editingGroupId if the group no longer exists
            const elCount = activeElements().length;
            const validEls = (entry.selectedElementIndices || [])
                .filter(i => Number.isInteger(i) && i >= 0 && i < elCount);
            session.selectedElementIndices = [...new Set(validEls)].sort((a, b) => a - b);

            if (Number.isInteger(entry.selectedElementIndex) && session.selectedElementIndices.includes(entry.selectedElementIndex)) {
                session.selectedElementIndex = entry.selectedElementIndex;
            } else {
                session.selectedElementIndex = session.selectedElementIndices.length > 0
                    ? session.selectedElementIndices[session.selectedElementIndices.length - 1]
                    : null;
            }
        }

        session._historyAnchorSnapshot = entry.snapshot;
        rebaseEdits(); // undone: not an edit to tell
        session.isDirty = currentSnapshot() !== session.lastSnapshot;
        return true;
    } finally {
        session._isApplyingHistory = false;
    }
}

export function canUndo() {
    return session.undoStack.length > 0;
}

export function canRedo() {
    return session.redoStack.length > 0;
}

export function undo() {
    if (!canUndo()) return false;
    const currentEntry = where(currentSnapshot());
    const targetEntry = session.undoStack.pop();
    session.redoStack.push(currentEntry);
    const applied = applyHistoryEntry(targetEntry);
    if (applied) flashSaveIndicator('Undo ✓');
    return applied;
}

export function redo() {
    if (!canRedo()) return false;
    const currentEntry = where(currentSnapshot());
    const targetEntry = session.redoStack.pop();
    session.undoStack.push(currentEntry);
    const applied = applyHistoryEntry(targetEntry);
    if (applied) flashSaveIndicator('Redo ✓');
    return applied;
}
