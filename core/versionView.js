// ============================================================
// core/versionView.js — An object as it is in the version shown
// (core/gl/versions.js chosen: the editor's choice, an export's), as a
// view: reading gives that version's values; writing its words (a
// text's or a button's, a label) in a version other than the default
// goes to that version's block (made if missing), a setting a block
// gives goes to that block, anything else to the object itself (shared
// by every version: moving a box moves it in all of them). Drawing goes
// through it (core/defaults.js forDrawing), the editor's panel too.
//
//   versionView(el, p)        the view (el itself when no version applies)
//   rawOf(view)               the object behind a view
//   versionKeyOwner(el, key, p)  the block giving key in the version shown, or null
//   isWordsKey(type, key)     what goes to the version shown when typed (its words)
//   flushVersionEdits()       columns' and tables' words edited in place, into
//                             their version (at its commit: editor-core/edits.js)
//   wordsPiece(key) / changedPieces(type, before, after)
//                             the pieces of words a key / an edit is (review marks)
//
// Words edited in a version lose their review mark (a machine translation
// revised: core/gl/versions.js setReview).
//
// Columns and tables are edited in place (a cell, a column's text): in a
// version other than the default the view hands out a working copy of
// them, written into the version's block (the type's versionBody) when
// the edit is marked done; the object's own words untouched (what is not
// words, a column's width, goes to the object: the type's shareFromVersion).
// ============================================================

import { state } from './state.js';
import { elementLang, glSpecOf } from './gl/elements.js';
import { chosen, nonDefault, applyingBlocks, wordsBlock, inVersion, pruneBlocks, setReview } from './gl/versions.js';

/** Settings that are words (translated with the text). */
export const WORDS_PARAMS = ['label', 'placeholder', 'xlabel', 'ylabel'];

/** Its type's body ({ body, parseBody, versionBody, readVersionBody }). */
export function bodySpec(type) {
    const lang = elementLang(type);
    const gl = lang ? glSpecOf(lang) : null;
    return {
        body: gl ? gl.body : null,
        parseBody: gl ? gl.parseBody : null,
        versionBody: gl ? gl.versionBody : null,
        readVersionBody: gl ? gl.readVersionBody : null,
        shareFromVersion: gl ? gl.shareFromVersion : null,
    };
}

/** Does its type keep words in a body it reads itself (columns, tables)? */
const wordsInBody = (spec) => Boolean(spec.body && spec.parseBody && spec.versionBody);

/** Is `key` an object's words (its body when that is plain text or columns / cells, a label)? */
export function isWordsKey(type, key) {
    const spec = bodySpec(type);
    return (key === spec.body && ((!spec.parseBody && key === 'content') || wordsInBody(spec))) || WORDS_PARAMS.includes(key);
}

// Working copies handed out (see above): their flushes, the latest last (a few kept).
const pending = [];
const KEPT = 200;

/** Columns' and tables' words edited in a version: into its block. */
export function flushVersionEdits() {
    pending.forEach(flush => flush());
}

/** The deepest block giving `key` in the version shown, or null. */
export function versionKeyOwner(el, key, p = state) {
    const spec = bodySpec(el.type);
    const blocks = applyingBlocks(el, chosen(p));
    for (let i = blocks.length - 1; i >= 0; i--) {
        const b = blocks[i];
        if (key === spec.body ? b.body !== undefined : (b.params && key in b.params)) return b;
    }
    return null;
}

/** The object behind a view. */
export function rawOf(el) {
    return el && el.__versionRaw ? el.__versionRaw : el;
}

/** The review piece a words key is ('content', 'label'…); columns / rows: null (per column / cell). */
export function wordsPiece(key) {
    return key === 'columns' || key === 'rows' ? null : key;
}

/** Columns' / a table's pieces an edit changed: ['col:2'], ['cell:1,3']… */
export function changedPieces(type, before, after) {
    const out = [];
    if (type === 'columns') {
        const n = Math.max((before || []).length, (after || []).length);
        for (let i = 0; i < n; i++) {
            if ((((before || [])[i] || {}).content || '') !== (((after || [])[i] || {}).content || '')) out.push(`col:${i + 1}`);
        }
    } else if (type === 'table') {
        const rows = Math.max((before || []).length, (after || []).length);
        for (let r = 0; r < rows; r++) {
            const a = (before || [])[r] || [];
            const b = (after || [])[r] || [];
            for (let c = 0; c < Math.max(a.length, b.length); c++) if ((a[c] || '') !== (b[c] || '')) out.push(`cell:${r + 1},${c + 1}`);
        }
    }
    return out;
}

/** Words written into a block: their review mark taken away. */
function revised(block, key, type, before, after) {
    const piece = wordsPiece(key);
    if (piece !== null) { setReview(block, piece, false); return; }
    changedPieces(type, before, after).forEach(x => setReview(block, x, false));
}

function setInBlock(block, key, value, spec, type) {
    if (key === spec.body) block.body = wordsInBody(spec) ? spec.versionBody({ type, [key]: value }) : value;
    else (block.params = block.params || {})[key] = value;
}

/** The object as it is in the version shown (itself when nothing applies and nothing can). */
export function versionView(el, p = state) {
    if (!el || el.__versionRaw) return el;
    const nd = nonDefault(p);
    if (!nd.length && !(el.versions && el.versions.length)) return el;
    const choice = chosen(p);
    const spec = bodySpec(el.type);
    let resolved = inVersion(el, choice, spec);
    // the keys a block gives in this version (worked out again after a write)
    const keysGiven = () => {
        const keys = new Set();
        applyingBlocks(el, choice).forEach(b => {
            Object.keys(b.params || {}).forEach(k => { if (k !== 'review') keys.add(k); });
            if (b.body !== undefined && spec.body) keys.add(spec.body);
        });
        return keys;
    };
    let givenKeys = keysGiven();
    const given = (key) => (givenKeys.has(key) ? versionKeyOwner(el, key, p) : null);
    const gives = (key) => (b) => (key === spec.body ? b.body !== undefined : Boolean(b.params && key in b.params));
    const refresh = () => { resolved = inVersion(el, choice, spec); givenKeys = keysGiven(); };
    // columns / cells in a version: a working copy, written into the block when changed
    let work = null;
    let baseline = null;
    let before = null; // the words as they were (review marks: what changed)
    const words = (value) => spec.versionBody({ type: el.type, [spec.body]: value });
    let snapshot = null; // the working copy as handed out (or last flushed): unchanged, nothing shared
    const flush = () => {
        if (!work) return;
        const whole = JSON.stringify(work);
        if (whole === snapshot) return; // not edited through this view (an old one: its copy is stale)
        snapshot = whole;
        if (spec.shareFromVersion) spec.shareFromVersion(work, el); // what is not words (a column's width): shared
        const now = words(work);
        if (now === baseline) return;
        baseline = now;
        const block = wordsBlock(el, p, gives(spec.body));
        if (!block) return;
        block.body = now;
        revised(block, spec.body, el.type, before, work);
        before = structuredClone(work);
        refresh();
    };
    return new Proxy(el, {
        get(t, key, receiver) {
            if (key === '__versionRaw') return t;
            if (typeof key !== 'string') return Reflect.get(t, key, receiver);
            if (key === '_hidden') return Boolean(t._hidden || resolved._versionHidden);
            if (key === '_versionHidden') return Boolean(resolved._versionHidden);
            if (nd.length && key === spec.body && wordsInBody(spec)) {
                if (!work) {
                    const current = givenKeys.has(key) ? resolved[key] : t[key];
                    work = current === undefined ? current : structuredClone(current);
                    if (work === undefined) return work;
                    baseline = words(work);
                    before = structuredClone(work);
                    snapshot = JSON.stringify(work);
                    pending.push(flush);
                    if (pending.length > KEPT) pending.shift();
                }
                return work;
            }
            // what a block gives (its settings, its words), else the object's own, live
            if (givenKeys.has(key)) return resolved[key];
            return Reflect.get(t, key, receiver);
        },
        set(t, key, value) {
            if (typeof key !== 'string') return Reflect.set(t, key, value);
            // words in a version: where wordsBlock says (never a block also showing another version's words)
            const block = nd.length && isWordsKey(t.type, key) ? wordsBlock(t, p, gives(key)) : given(key);
            if (!block) return Reflect.set(t, key, value);
            const was = givenKeys.has(key) ? resolved[key] : t[key];
            setInBlock(block, key, value, spec, t.type);
            if (key === spec.body && spec.shareFromVersion) spec.shareFromVersion(value, t);
            if (isWordsKey(t.type, key)) revised(block, key, t.type, was, value);
            if (key === spec.body && wordsInBody(spec)) { work = value; baseline = words(value); before = structuredClone(value); snapshot = JSON.stringify(value); }
            refresh();
            return true;
        },
        deleteProperty(t, key) {
            const owner = typeof key === 'string' ? given(key) : null;
            if (!owner) return Reflect.deleteProperty(t, key);
            if (key === spec.body) { delete owner.body; work = null; } else delete owner.params[key];
            if (isWordsKey(t.type, key)) { const piece = wordsPiece(key); if (piece !== null) setReview(owner, piece, false); else setReview(owner, null, false); }
            pruneBlocks(t);
            refresh();
            return true;
        },
    });
}

// ---------- dragging what a version places ----------
// A drag moves the object itself (editor/editor.js); where a version
// gives its position or size, that is lifted onto the object while it
// moves, then put back into the version (the shared values untouched).
let lifted = [];

/** Before a drag: positions and sizes the version shown gives, onto the objects. */
export function liftVersionGeometry(els, p = state) {
    lifted = [];
    (els || []).forEach(el => {
        if (!el) return;
        ['x', 'y', 'width', 'height'].forEach(key => {
            const owner = versionKeyOwner(el, key, p);
            if (!owner || owner.params[key] === undefined) return;
            lifted.push({ el, key, owner, shared: el[key] });
            el[key] = owner.params[key];
            delete owner.params[key];
        });
    });
}

/** After it: those back into the version, the objects' own values as they were. */
export function settleVersionGeometry() {
    lifted.forEach(({ el, key, owner, shared }) => {
        owner.params[key] = el[key];
        el[key] = shared;
    });
    lifted = [];
}
