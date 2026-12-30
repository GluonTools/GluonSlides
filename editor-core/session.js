// ============================================================
// editor-core/session.js — The editing session of the open document
// (core/state.js `state`): where the editor is and what is selected.
// Never saved; each tab keeps its own (ui/tabs.js).
//
//   session.currentSlideIndex        the slide shown on the canvas
//   session.selectedSlideIndices     slides selected in the slide list
//   session.selectedElementIndex     the primary selected element
//   session.selectedElementIndices   every selected element (in the
//                                    active element list, see below)
//   session.editingGroupId           the group entered by double-click
//   session.editingMasterIndex       the master slide edited instead
//   session.undoStack, redoStack…    history (editor-core/history.js)
//   session.isDirty, lastSnapshot    saving (editor-core/saving.js)
//   session.stepView                 the steps the canvas shows (editor/
//                                    stepView.js; null: all)
// A document type's editor keeps its own fields here too.
// ============================================================

import { state, forEachElementDeep, findElementPath } from '../core/state.js';
import { masters } from '../core/masters.js';
import { closeSessionsExcept } from '../core/macros.js';
import { setEditedSlide } from '../core/fields.js';

/** A fresh session: nothing selected, the first slide shown. */
export function newSession() {
    return {
        currentSlideIndex: 0,
        selectedSlideIndices: [0],
        selectedElementIndex: null,
        selectedElementIndices: [],
        editingGroupId: null,
        editingMasterIndex: null,
        undoStack: [],
        redoStack: [],
        _isApplyingHistory: false,
        _historyAnchorSnapshot: '',
        isDirty: false,
        lastSnapshot: '',
    };
}

export const session = newSession();

// fields (\slidenumber…) drawn outside a slide's own context: the slide shown
setEditedSlide(() => session.currentSlideIndex);

/** Replaces the session's fields with `fields` (a tab put back: ui/tabs.js). */
export function putSession(fields) {
    Object.keys(session).forEach(k => delete session[k]);
    Object.assign(session, fields);
}

/** The session's fields, to keep aside (a tab left: ui/tabs.js). */
export function takeSession() {
    return { ...session };
}

/**
 * After the open document was replaced (opened, reloaded, applied from
 * the source): the first slide and no selection (`reset`), or the same
 * slide when it still exists. Selection is cleared either way.
 */
export function resetSelection({ reset = true } = {}) {
    const lastIdx = Math.max(0, state.slides.length - 1);
    session.currentSlideIndex = reset ? 0 : Math.max(0, Math.min(session.currentSlideIndex, lastIdx));
    session.selectedSlideIndices = state.slides.length > 0 ? [session.currentSlideIndex] : [];
    session.selectedElementIndex = null;
    session.selectedElementIndices = [];
    if (reset) session.editingGroupId = null;
    if (reset || !(state.masters || [])[session.editingMasterIndex]) session.editingMasterIndex = null;
}

// ---------- Masters being edited ----------

export function isEditingMaster() {
    return session.editingMasterIndex !== null && session.editingMasterIndex !== undefined
        && Boolean(masters()[session.editingMasterIndex]);
}

export function editedMaster() {
    return isEditingMaster() ? masters()[session.editingMasterIndex] : null;
}

// ---------- Where the editor is ----------

/** The slide being edited: a slide, or the master slide being edited. */
export function currentSlide() {
    if (session.editingMasterIndex !== null && session.editingMasterIndex !== undefined) {
        const m = (state.masters || [])[session.editingMasterIndex];
        if (m) return m;
        session.editingMasterIndex = null;
    }
    return state.slides[session.currentSlideIndex] || null;
}

/**
 * The group the user has entered (double-clicked into), or null.
 * Cleared when it no longer exists.
 */
export function activeGroup() {
    if (session.editingGroupId === null) return null;
    const slide = currentSlide();
    let found = null;
    forEachElementDeep(slide ? slide.elements : [], el => {
        // A group, or a macro instance with an open editing session.
        const editable = el.type === 'group' || (el.type === 'macro' && Array.isArray(el.children));
        if (el.id === session.editingGroupId && editable) found = el;
    });
    if (!found) session.editingGroupId = null;
    return found;
}

/** Groups from the slide down to the active group ([] at slide level). */
export function activeGroupPath() {
    const group = activeGroup();
    if (!group) return [];
    return [...findElementPath(currentSlide(), group.id), group];
}

/**
 * The element list that selection, dragging, arrow keys, delete,
 * copy/paste and the properties panel act on: the active group's
 * children, or the current slide's elements.
 */
export function activeElements() {
    const group = activeGroup();
    if (group) return group.children;
    const slide = currentSlide();
    return slide ? slide.elements : [];
}

/** Enters a group (id) or leaves group editing (null). Clears selection. */
export function setEditingGroup(id) {
    // Close macro editing sessions that are not on the way to `id`.
    const keep = new Set();
    if (id !== null) {
        keep.add(id);
        (findElementPath(currentSlide(), id) || []).forEach(g => keep.add(g.id));
    }
    closeSessionsExcept(keep, currentSlide());
    session.editingGroupId = id;
    session.selectedElementIndices = [];
    session.selectedElementIndex = null;
}

// ---------- Selection ----------

export function getSelectedElementIndices() {
    const elements = activeElements();
    const valid = (session.selectedElementIndices || [])
        .filter(idx => Number.isInteger(idx) && idx >= 0 && idx < elements.length);
    if (valid.length > 0) return [...new Set(valid)].sort((a, b) => a - b);
    if (session.selectedElementIndex !== null && elements[session.selectedElementIndex]) {
        return [session.selectedElementIndex];
    }
    return [];
}

export function setSelectedElementIndices(indices, primaryIndex = null) {
    const maxLen = activeElements().length;
    const cleaned = [...new Set(
        (indices || []).filter(idx => Number.isInteger(idx) && idx >= 0 && idx < maxLen)
    )].sort((a, b) => a - b);

    session.selectedElementIndices = cleaned;
    if (cleaned.length === 0) {
        session.selectedElementIndex = null;
    } else if (primaryIndex !== null && cleaned.includes(primaryIndex)) {
        session.selectedElementIndex = primaryIndex;
    } else {
        session.selectedElementIndex = cleaned[cleaned.length - 1];
    }
}

export function getSelectedSlideIndices() {
    const valid = (session.selectedSlideIndices || [])
        .filter(idx => Number.isInteger(idx) && idx >= 0 && idx < state.slides.length);
    if (valid.length > 0) return [...new Set(valid)].sort((a, b) => a - b);
    if (state.slides[session.currentSlideIndex]) return [session.currentSlideIndex];
    return [];
}

export function setSelectedSlideIndices(indices) {
    const cleaned = [...new Set(
        (indices || []).filter(idx => Number.isInteger(idx) && idx >= 0 && idx < state.slides.length)
    )].sort((a, b) => a - b);
    session.selectedSlideIndices = cleaned.length > 0
        ? cleaned
        : (state.slides.length > 0 ? [Math.max(0, Math.min(session.currentSlideIndex, state.slides.length - 1))] : []);
}

export function selectedElement() {
    const indices = getSelectedElementIndices();
    if (indices.length === 0) return null;
    const idx = (session.selectedElementIndex !== null && indices.includes(session.selectedElementIndex))
        ? session.selectedElementIndex
        : indices[indices.length - 1];
    return activeElements()[idx] || null;
}
