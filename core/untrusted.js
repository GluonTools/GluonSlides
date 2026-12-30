// ============================================================
// core/untrusted.js — Originals outside a project's folder that it may
// not follow yet. A project received from someone names files of their
// computer (or of this one, but never linked here): the backend
// (backend/sandbox.py) leaves its copies as they are and answers those
// originals as `untrusted`. They are gathered here, from the figures,
// tables, plot data and variable files refreshed, and handed once per
// project and session to the handler the app sets (ui/trustOriginals.js:
// "Follow them" / "Not now").
// ============================================================

const asked = new Set();     // project folders asked this session
const pending = new Map();   // project folder -> Set of originals
let handler = null;
let timer = null;

/** The originals of `p` a refresh answered as untrusted (the backend's `untrusted`). */
export function noteUntrusted(p, originals) {
    const folder = p && p.projectFolder;
    if (!folder || !Array.isArray(originals) || !originals.length || asked.has(folder)) return;
    if (!pending.has(folder)) pending.set(folder, new Set());
    originals.forEach(o => { if (typeof o === 'string' && o) pending.get(folder).add(o); });
    // the figures, tables, data and variable files answer one after the other: one question
    clearTimeout(timer);
    timer = setTimeout(flush, 400);
}

function flush() {
    if (!handler) return;
    for (const [folder, set] of pending) {
        pending.delete(folder);
        if (asked.has(folder) || !set.size) continue;
        asked.add(folder);
        handler(folder, [...set].sort());
    }
}

/** fn(folder, originals): asks the user (once per project and session). */
export function onUntrusted(fn) { handler = fn; }

/** The originals noted and not asked about yet, all projects together (a build reports them), forgotten then. */
export function takeUntrusted() {
    clearTimeout(timer);
    const all = new Set();
    for (const set of pending.values()) set.forEach(o => all.add(o));
    pending.clear();
    return [...all].sort();
}

/** (tests) forget what was asked. */
export function resetUntrusted() { asked.clear(); pending.clear(); }
