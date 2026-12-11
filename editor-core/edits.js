// ============================================================
// editor-core/edits.js — The one way an edit of the open document is
// committed. An action changes the project, then commits:
//
//   commit({ redraw })            after the change (one line)
//   change(() => { … }, { redraw }) the change and its commit; changes
//                                  nested in it (helpers committing on
//                                  their own) join it: one undo step
//
// A commit records what saving.js does for every change (formulas follow,
// macro sessions sync, an undo checkpoint, an autosave soon), finds what
// changed by comparing the document with the last commit (core/state.js
// snapshotParts: each slide, master and setting as text: nothing a write
// forgot to say can be missed) and tells it (EVENT.edited { changed,
// redraw }). redraw is what the editor draws again: 'all'; 'panel' (the
// page edited, its thumbnail and the properties panel); 'canvas' (the page
// edited and its thumbnail: a panel being typed in is kept); 'none' (the
// caller draws, or nothing shows it).
// ============================================================

import { snapshotParts } from '../core/state.js';
import { EVENT, emit, on } from '../core/events.js';
import { recordChange } from './saving.js';

const REDRAWS = ['none', 'canvas', 'panel', 'all'];

let depth = 0;        // inside change(): commits wait for its end
let wanted = 'none';  // the most any of them asked to draw
let last = null;      // the document's parts at the last commit (or shown)

function more(a, b) {
    return REDRAWS.indexOf(a) >= REDRAWS.indexOf(b) ? a : b;
}

/** The parts of the document that differ from the last commit: ['slide:4', 'palette', …]. */
function changedParts() {
    const now = snapshotParts();
    const before = last;
    last = now;
    if (!before) return [...now.keys()];
    const changed = [];
    now.forEach((text, key) => { if (before.get(key) !== text) changed.push(key); });
    before.forEach((_, key) => { if (!now.has(key)) changed.push(key); });
    return changed;
}

/**
 * The document as it is now is the one edits are compared with (opened,
 * undone: what changed there is not an edit to tell).
 */
export function rebaseEdits() {
    last = snapshotParts();
}

/** Commits the change just made (see the top of this file). Inside change(): at its end. */
export function commit({ redraw = 'none' } = {}) {
    wanted = more(wanted, redraw);
    if (depth > 0) return; // at the end of the change() it is in
    const draw = wanted;
    wanted = 'none';
    recordChange();
    emit(EVENT.edited, { changed: changedParts(), redraw: draw });
}

/** Runs `fn` (an edit) and commits it once, joined with any commit asked inside it (also if it throws: what it wrote is kept). */
export function change(fn, { redraw = 'all' } = {}) {
    depth += 1;
    try {
        return fn();
    } finally {
        depth -= 1;
        wanted = more(wanted, redraw);
        if (depth === 0) commit();
    }
}

/** Whether an edit is being made (inside change()). */
export function editing() {
    return depth > 0;
}

on(EVENT.projectShown, rebaseEdits);
