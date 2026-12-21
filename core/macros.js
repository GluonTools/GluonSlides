// ============================================================
// core/macros.js — Macro library: reusable element combinations.
//
//   .define {card} width:600 height:400      (in the project file or
//   	.shape name:frame ...          in an imported file such
//   	.text name:title ...           as macros.gl)
//
//   .macro.card id:20 x:100 y:100 width:900 height:600
//   	::title                                override the text body
//   		Results
//   	::frame bg:#fee2e2                     override properties
//   	::badge hidden:yes                     hide one element
//   	.text x:10 y:10 ...            extra element, this instance only
//
// state.macros maps name -> { name, width, height, children, source },
// where source is 'project' or the library file it came from.
// state.imports lists the files the project imports.
// ============================================================

import { state, pyApi, allocateId } from './state.js';
import { ElementRegistry } from './registry.js';
import { parseGlLibrary, serializeGlLibrary, parseGlParams, encodeGlParamValue } from './gl/glformat.js';
import { BLOCK_RE, splitVersionBlocks, versionBlockLines, escapeBlockLike, pruneBlocks } from './gl/versions.js';
import { setLibraryTheme, clearLibraryThemes, libraryTheme } from './theme.js';
import { USER_LAYOUTS, getUserLayouts, setUserLayouts, setComponentResolver, layoutComponent } from './layouts.js';
import { builtinMacro, builtinMacroNames } from './builtinMacros.js';
import { backdropTone } from './backdrop.js';
import { substituteParams } from './inlineCalls.js';
import { queryParts, readRecords } from './query.js';

export const DEFAULT_LIBRARY = 'macros.gl';
export const MACRO_NAME_RE = /^[A-Za-z][\w-]*$/;

/** Macro `name`: the project's (or a library's it imports), else the app's own (core/builtinMacros.js). */
export function getMacro(name, p = state) {
    return (p.macros && p.macros[name]) || builtinMacro(name);
}

/**
 * The project's own macro `name`, to change it: a built-in one (core/builtinMacros.js)
 * is copied into the project first, so the app's stays as it is (the copy
 * replaces it here, and is saved with the project). Null if there is none.
 */
export function ownMacro(name) {
    if (state.macros && state.macros[name]) return state.macros[name];
    const builtin = builtinMacro(name);
    if (!builtin) return null;
    const { instance, source, ...def } = structuredClone(builtin);
    if (!state.macros) state.macros = {};
    state.macros[name] = { ...def, source: 'project' };
    return state.macros[name];
}

export function macroNames() {
    const names = new Set([...Object.keys(state.macros || {}), ...builtinMacroNames()]);
    return [...names].sort((a, b) => a.localeCompare(b));
}

/** Calls fn(el) for every element of a list, descending into groups. */
function walk(elements, fn) {
    (elements || []).forEach(el => {
        fn(el);
        if (Array.isArray(el.children)) walk(el.children, fn);
    });
}

/** The element named `name` inside a definition (searching into groups). */
function findByName(elements, name) {
    let found = null;
    walk(elements, el => {
        if (!found && el.name === name) found = el;
    });
    return found;
}

/**
 * An override's text, its versions split off (core/gl/versions.js):
 *   ::title
 *   	Results
 *   	::lang:fr
 *   		Résultats
 * { text, blocks }: text null when only versions are given (the part's
 * own text not changed).
 */
export function overrideBody(body, target) {
    const lines = String(body).split('\n');
    if (!lines.some(l => BLOCK_RE.test(l))) return { text: String(body).replace(/^\\::/gm, '::'), blocks: [] };
    const typed = (rest) => Object.fromEntries(Object.entries(parseGlParams(rest)).map(([k, v]) => [k, typedValue(target, k, v)]));
    const { base, versions } = splitVersionBlocks(lines, 0, typed);
    const text = base.join('\n').replace(/^\n+|\n+$/g, '');
    return { text: text === '' ? null : text, blocks: versions };
}

/** A part's text and versions as an override's text (overrideBody read back). */
function overrideText(text, versions) {
    const lines = text === null ? [] : String(text).split('\n').map(escapeBlockLike);
    return [...lines, ...versionBlockLines(versions, encodeGlParamValue)].join('\n');
}

/** Converts override values (strings from .gl) to numbers where the type expects it. */
function typedValue(target, key, value) {
    const def = ElementRegistry.get(target.type);
    const numeric = new Set(def && def.gl && def.gl.numericProps ? def.gl.numericProps : ['x', 'y', 'width', 'height', 'fontSize', 'borderWidth']);
    if (!numeric.has(key)) return value;
    const n = Number(value);
    return Number.isFinite(n) ? n : value;
}

/** A component's parameters for instance inst: given by name (title:Results), else the words of its
 *  body for the first one not given, else its default, else empty. { name: value } */
export function instanceValues(macro, inst) {
    const params = macro.params || [];
    if (!params.length) return {};
    const args = inst.args || {};
    const defaults = macro.defaults || {};
    const values = {};
    const first = params.find(p => !(p in args));
    params.forEach(p => {
        values[p] = p in args ? String(args[p]) : p === first && inst.text ? inst.text : (defaults[p] ?? ''); // (no words: its default, as the panel shows)
    });
    return values;
}

/** An element's texts and settings with the parameters' values in place (numbers as numbers). */
function fillParams(el, values) {
    const deep = (v) => (typeof v === 'string' ? substituteParams(v, values)
        : Array.isArray(v) ? v.map(deep)
            : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x)])) : v);
    for (const [key, v] of Object.entries(el)) {
        if (key === 'children' || key === 'type' || key === 'name' || key.startsWith('_')) continue;
        if (typeof v === 'string') {
            if (v.includes('.')) { const now = substituteParams(v, values); if (now !== v) el[key] = typedValue(el, key, now); }
        } else if (v && typeof v === 'object') {
            el[key] = deep(v); // a table's cells, a column's texts, formulas…
        }
    }
}

/** Removes elements marked hidden (searching into groups). */
function dropHidden(elements) {
    return elements
        .filter(el => !el._hidden)
        .map(el => (Array.isArray(el.children) ? { ...el, children: dropHidden(el.children) } : el));
}

// Macros currently being drawn, outermost first. Nested instances are
// drawn by the renderer after resolveInstance returns, so loop
// detection has to span the whole drawing (see withinMacro).
const drawing = [];

/** Runs fn while drawing the contents of macro `ref` (for loop detection). */
export function withinMacro(ref, fn) {
    drawing.push(ref);
    try {
        return fn();
    } finally {
        drawing.pop();
    }
}

/**
 * The elements an instance shows: a copy of the definition with the
 * instance's overrides applied, plus its extra elements.
 * Returns { macro, children, missingTargets, error }.
 */
export function resolveInstance(inst, p = state, { laidOut = true } = {}) {
    const macro = getMacro(inst.ref, p);
    if (!macro) return { macro: null, children: [], missingTargets: [], error: `Unknown component "${inst.ref}"` };
    if (drawing.includes(inst.ref)) {
        return { macro, children: [], missingTargets: [], error: `Component loop: ${[...drawing, inst.ref].join(' → ')}` };
    }

    const children = structuredClone(macro.children || []);
    // its parameters (.function {card} … title color=#e0f2fe:): the instance's values in place of
    // .title, bg:.color… in its elements' texts and settings
    const values = instanceValues(macro, inst);
    // a part whose words, link or settings use a parameter left empty is hidden (no slides: no "Slides" button)
    const empty = Object.keys(values).filter(k => values[k] === '' || values[k] === undefined || values[k] === null);
    if (empty.length) walk(children, (c) => { if (usesEmpty(c, empty)) c._hidden = true; });
    if (Object.keys(values).length) walk(children, (c) => fillParams(c, values));
    // Remember which definition element each top-level child came from
    // (used when editing an instance on the canvas).
    children.forEach(c => { if (c.name) c._origin = c.name; });
    const missingTargets = [];
    for (const o of inst.overrides || []) {
        const target = findByName(children, o.target);
        if (!target) {
            missingTargets.push(o.target);
            continue;
        }
        for (const [key, value] of Object.entries(o.props || {})) {
            if (key === 'hidden') target._hidden = value === 'yes';
            else target[key] = typedValue(target, key, value);
        }
        if (o.body !== undefined) {
            const def = ElementRegistry.get(target.type);
            // Only plain text bodies (not a group's children or a path's points).
            const bodyProp = def && def.gl && typeof def.gl.body === 'string' && !def.gl.parseBody ? def.gl.body : null;
            // its versions (::lang:fr inside): this instance's, instead of the definition's
            const { text, blocks } = overrideBody(o.body, target);
            if (bodyProp && text !== null) target[bodyProp] = text;
            if (blocks.length) target.versions = blocks;
            else if (text !== null && target.versions) {
                // a text of its own: the definition's translations of its text no longer apply
                const strip = (list) => (list || []).forEach(b => { delete b.body; strip(b.versions); });
                strip(target.versions);
                pruneBlocks(target);
            }
        }
    }
    let shown = [...dropHidden(children), ...structuredClone(inst.extras || [])];
    // a component that flows (docs/flow.md): its parts laid out for the instance's width (unless asked not to)
    let flowHeight = null;
    if (macro.flow && laidOut) {
        flowHeight = layoutComponent(macro, shown, Number(inst.width) || 600, p);
        shown = shown.filter(c => !c._skip);
    }
    // pictures in two versions (a figure's fileDark): the background behind the instance chooses, for all its parts (core/backdrop.js)
    let twoTone = false;
    walk(shown, c => { if (c.fileDark) twoTone = true; });
    if (twoTone) {
        const tone = backdropTone(inst, p);
        walk(shown, c => { if (c._tone === undefined) c._tone = tone; });
    }
    return {
        macro,
        children: shown,
        missingTargets,
        error: null,
        ...(flowHeight !== null ? { flowHeight } : {}),
    };
}

/** Does part `el` use one of the parameters `names` (.name in its words or settings)? */
function usesEmpty(el, names) {
    const marks = Object.fromEntries(names.map(n => [n, '\u0000']));
    const look = (v) => (typeof v === 'string' ? substituteParams(v, marks).includes('\u0000')
        : Array.isArray(v) ? v.some(look) : v && typeof v === 'object' ? Object.values(v).some(look) : false);
    return Object.entries(el).some(([k, v]) => !['type', 'name', 'children', 'on'].includes(k) && !k.startsWith('_') && look(v));
}

/**
 * What query `el` shows (core/query.js), as resolveInstance gives an
 * instance's parts: { macro, children, error, flowHeight }, laid out for its width.
 */
export function resolveQuery(el, p = state, { laidOut = true } = {}) {
    const r = queryParts(el, p, getMacro);
    if (!r.children.length) r.macro.minHeight = 40; // room for what it says (nothing found, an error)
    if (laidOut && !r.error) {
        r.flowHeight = layoutComponent(r.macro, r.children, Number(el.width) || 600, p);
        r.children = r.children.filter(c => !c._skip);
    }
    return r;
}

// the layout measures flowing instances (and queries) through this (core/layouts.js)
setComponentResolver((inst, p) => (inst.type === 'query' ? resolveQuery(inst, p, { laidOut: false }) : resolveInstance(inst, p, { laidOut: false })));

/** Gives every unnamed element in `elements` a unique name (for overrides). */
export function nameElements(elements) {
    const used = new Set();
    walk(elements, el => { if (el.name) used.add(el.name); });
    walk(elements, el => {
        if (el.name) return;
        let i = 1;
        while (used.has(`${el.type}${i}`)) i++;
        el.name = `${el.type}${i}`;
        used.add(el.name);
    });
}

/** Strips project ids from definition elements (they are addressed by name). */
export function stripIds(elements) {
    walk(elements, el => { delete el.id; });
}

// ---------- Editing on the canvas (sessions) ----------
//
// Double-clicking an instance opens a session: the instance gets a
// working copy of its contents as `children` (plus frameWidth/Height),
// so the group-editing machinery (selection, drag, add, delete, paste)
// works on it unchanged. After every change, syncSession() turns the
// working copy back into overrides + extras ('instance' mode) or into
// the macro's definition ('definition' mode: all instances follow).

const INTERNAL_KEYS = new Set(['id', 'name', '_origin', 'type', 'children', 'points', 'overrides', 'extras', 'versions']);

function textBodyKey(type) {
    const def = ElementRegistry.get(type);
    return def && def.gl && typeof def.gl.body === 'string' && !def.gl.parseBody ? def.gl.body : null;
}

/** Copy of an element for storing in a definition / as an extra. */
function cleanCopy(el) {
    const copy = structuredClone(el);
    walk([copy], e => { delete e.id; delete e._origin; delete e._tone; });
    return copy;
}

/** Gives the working copy temporary project ids (canvas machinery needs them). */
function giveIds(elements) {
    walk(elements, e => { if (!Number.isInteger(e.id)) e.id = allocateId(); });
}

/**
 * Starts editing `inst` on the canvas. mode 'instance': changes become
 * overrides of this instance; 'definition': they change the macro.
 */
export function openSession(inst, mode = 'instance') {
    const macro = getMacro(inst.ref);
    if (!macro) return false;
    let children;
    if (mode === 'definition') {
        children = structuredClone(macro.children || []);
        children.forEach(c => { c._origin = c.name; });
    } else {
        children = resolveInstance(inst).children;
    }
    giveIds(children);
    inst.children = children;
    inst.frameWidth = macro.width;
    inst.frameHeight = macro.height;
    inst._session = mode;
    return true;
}

/** How working element `w` differs from definition element `d`. */
function diffElement(d, w) {
    // Changes a property override cannot express (a path's points, a
    // group's contents): replace the element by an extra instead.
    if (JSON.stringify(d.points || null) !== JSON.stringify(w.points || null)
        || JSON.stringify(cleanCopy(d).children || null) !== JSON.stringify(cleanCopy(w).children || null)) {
        return { replace: true };
    }
    const bodyKey = textBodyKey(w.type);
    const props = {};
    const keys = new Set([...Object.keys(d), ...Object.keys(w)]);
    keys.forEach(k => {
        if (INTERNAL_KEYS.has(k) || k === bodyKey || k.startsWith('_')) return;
        if (String(d[k] ?? '') !== String(w[k] ?? '')) props[k] = w[k] ?? '';
    });
    const textChanged = Boolean(bodyKey) && String(d[bodyKey] ?? '') !== String(w[bodyKey] ?? '');
    // its versions (::lang:fr) changed in this instance: written inside the override's text
    const clean = (list) => JSON.stringify(list && list.length ? list : null, (k, v) => (k === 'lineNo' ? undefined : v));
    const versionsChanged = clean(d.versions) !== clean(w.versions) && Boolean(w.versions && w.versions.length);
    let body;
    if (versionsChanged) body = overrideText(textChanged ? String(w[bodyKey] ?? '') : null, w.versions);
    else if (textChanged) body = overrideText(String(w[bodyKey] ?? ''), []);
    return { props, body };
}

/** Writes the working copy of an open session back (see above). */
export function syncSession(inst) {
    const macro = getMacro(inst.ref);
    if (!macro || !Array.isArray(inst.children)) return;

    if (inst._session === 'definition') {
        const children = inst.children.map(cleanCopy);
        nameElements(children);
        macro.children = children;
        // Keep the working copy's names/origins in step (new elements got names).
        inst.children.forEach((w, i) => { w.name = children[i].name; w._origin = children[i].name; });
        return;
    }

    const byOrigin = new Map(inst.children.filter(w => w._origin).map(w => [w._origin, w]));
    const known = new Set((macro.children || []).map(d => d.name));
    const overrides = [];
    const extras = [];
    for (const d of macro.children || []) {
        const w = byOrigin.get(d.name);
        if (!w) {
            overrides.push({ target: d.name, props: { hidden: 'yes' } });
            continue;
        }
        const diff = diffElement(d, w);
        if (diff.replace) {
            overrides.push({ target: d.name, props: { hidden: 'yes' } });
            extras.push(cleanCopy(w));
            continue;
        }
        if (Object.keys(diff.props).length || diff.body !== undefined) {
            const o = { target: d.name, props: diff.props };
            if (diff.body !== undefined) o.body = diff.body;
            overrides.push(o);
        }
    }
    inst.children.forEach(w => {
        if (!w._origin || !known.has(w._origin)) extras.push(cleanCopy(w));
    });
    // Keep overrides for names the definition no longer has (still flagged).
    const stale = (inst.overrides || []).filter(o => !known.has(o.target));
    inst.overrides = [...overrides, ...stale];
    inst.extras = extras;
}

/**
 * Puts working element `name` back to its definition (dropping this
 * instance's override of it); the next sync removes the override.
 */
export function resetWorkingElement(inst, name) {
    const macro = getMacro(inst.ref);
    const original = macro && (macro.children || []).find(d => d.name === name);
    const idx = (inst.children || []).findIndex(w => w._origin === name);
    if (!original || idx < 0) return false;
    const fresh = structuredClone(original);
    fresh._origin = name;
    fresh.id = inst.children[idx].id;
    giveIds([fresh]);
    inst.children[idx] = fresh;
    return true;
}

/** Ends a session: final sync, then drop the working copy. */
export function closeSession(inst) {
    syncSession(inst);
    delete inst.children;
    delete inst.frameWidth;
    delete inst.frameHeight;
    delete inst._session;
}

/** Instances with an open session on `slide` (the one being edited). */
function openSessions(slide) {
    const found = [];
    const visit = (elements) => (elements || []).forEach(el => {
        if (el.type === 'macro' && el._session) found.push(el);
        if (Array.isArray(el.children)) visit(el.children);
    });
    visit(slide ? slide.elements : []);
    return found;
}

/** Syncs every open session, innermost first (called on each change). */
export function syncOpenSessions(slide) {
    openSessions(slide).reverse().forEach(syncSession);
}

/** Closes open sessions except those whose ids are in `keepIds`. */
export function closeSessionsExcept(keepIds, slide) {
    openSessions(slide).reverse().forEach(inst => {
        if (!keepIds.has(inst.id)) closeSession(inst);
    });
}

/** Drops a session's bookkeeping from an element copy (e.g. on detach). */
export function stripSessionKeys(elements) {
    walk(elements, e => { delete e._origin; delete e._tone; }); // _tone: worked out again where it is drawn
}

// ---------- Library files ----------

/** Writes the user's layouts (for every project) to their settings folder. */
export async function saveUserLayouts() {
    const api = pyApi();
    if (!api || !api.save_user_layouts) return;
    const res = await api.save_user_layouts(libraryText(USER_LAYOUTS));
    if (!res || !res.success) console.error('Could not save your layouts:', res && res.error);
}

/** Text of a library file from the macros whose source is `file`. */
export function libraryText(file) {
    // the user's layouts, for every project (their settings folder)
    if (file === USER_LAYOUTS) return serializeGlLibrary({ layouts: getUserLayouts() });
    const macros = Object.values(state.macros || {})
        .filter(m => m.source === file)
        .sort((a, b) => a.name.localeCompare(b.name));
    const layouts = (state.layouts || []).filter(l => l.source === file);
    const imports = (state._libraryImports || {})[file] || [];
    return serializeGlLibrary({ imports, macros, layouts, theme: libraryTheme(state, file) });
}

/** Library files in use: the project's imports plus any file holding macros. */
export function libraryFiles() {
    const files = new Set(state.imports || []);
    if (getUserLayouts().length || state._userLayoutsOpen) files.add(USER_LAYOUTS);
    Object.values(state.macros || {}).forEach(m => { if (m.source && m.source !== 'project') files.add(m.source); });
    (state.layouts || []).forEach(l => { if (l.source && l.source !== 'project' && l.source !== 'builtin') files.add(l.source); });
    return [...files];
}

/**
 * Replaces the macros of library `file` with those defined in `text`
 * (e.g. edited in the .gl inspector). Throws on a parse error.
 */
export function applyLibraryText(file, text) {
    const lib = parseGlLibrary(text, file);
    if (file === USER_LAYOUTS) {
        // only layouts there; kept in the user's settings folder
        if (lib.macros.length || lib.imports.length) throw new Error('My layouts holds only .layout blocks.');
        setUserLayouts(lib.layouts);
        saveUserLayouts();
        return lib;
    }
    // its layouts (core/layouts.js): replace those it had; the project file's win by name
    const projectLayouts = new Set((state.layouts || []).filter(l => l.source === 'project').map(l => l.name));
    state.layouts = [...(state.layouts || []).filter(l => l.source !== file), ...(lib.layouts || []).filter(l => !projectLayouts.has(l.name)).map(l => ({ ...l, source: file }))];
    const next = Object.fromEntries(Object.entries(state.macros || {}).filter(([, m]) => m.source !== file));
    for (const m of lib.macros) {
        if (next[m.name] && next[m.name].source === 'project') continue; // project definitions win
        next[m.name] = { ...m, source: file };
    }
    state.macros = next;
    (state._libraryImports || (state._libraryImports = {}))[file] = lib.imports;
    setLibraryTheme(state, file, lib.theme); // its palette, defaults, styles (core/theme.js)
    return lib;
}

/**
 * Loads every file the project imports (and what those import), adding
 * their macros to the project's (the open one by default). Missing files are skipped with a
 * warning; macros already defined in the project file take precedence.
 */
export async function loadImportedLibraries(p = state) {
    const api = pyApi();
    const loaded = p._loadedLibraries || (p._loadedLibraries = {});
    const queue = [...(p.imports || [])];
    const seen = new Set();
    clearLibraryThemes(p); // read again, in import order
    while (queue.length) {
        const file = queue.shift();
        if (seen.has(file)) continue;
        seen.add(file);
        if (!api || !p.projectFolder) continue;
        let res;
        try {
            res = await api.load_text_file(p.projectFolder, file);
        } catch (e) {
            res = null;
        }
        if (!res || !res.success) {
            console.warn(`Component library not found: ${file}`);
            loaded[file] = null;
            continue;
        }
        try {
            const lib = parseGlLibrary(res.content, file);
            (p._libraryImports || (p._libraryImports = {}))[file] = lib.imports;
            setLibraryTheme(p, file, lib.theme); // its palette, defaults, styles (core/theme.js)
            lib.macros.forEach(m => {
                const existing = p.macros[m.name];
                if (!existing || existing.source !== 'project') p.macros[m.name] = { ...m, source: file };
            });
            // its layouts (layouts.gl): a name the project file defines stays the project's
            const own = new Set((p.layouts || []).filter(l => l.source === 'project').map(l => l.name));
            p.layouts = [...(p.layouts || []).filter(l => l.source !== file), ...(lib.layouts || []).filter(l => !own.has(l.name))];
            queue.push(...lib.imports);
            if (p === state) loaded[file] = libraryText(file); // the text as loaded (saving compares with it)
        } catch (e) {
            console.error(`Could not read ${file}: ${e.message}`);
        }
    }
    await loadIncludedRecords(p);
}

/** Reads the files of records the project includes (.include {entries.gl}) into p._records (core/query.js). */
export async function loadIncludedRecords(p = state) {
    const api = pyApi();
    const records = [];
    for (const file of p.includes || []) {
        if (!api || !p.projectFolder) break;
        let res = null;
        try {
            res = await api.load_text_file(p.projectFolder, file);
        } catch (e) {
            res = null;
        }
        if (!res || !res.success) {
            console.warn(`Included file not found: ${file}`);
            continue;
        }
        const texts = p._includedTexts || (p._includedTexts = {});
        texts[file] = res.content; // as written (its comments kept: the source view edits it so)
        (p._includedSaved || (p._includedSaved = {}))[file] = res.content;
        try {
            records.push(...readRecords(res.content, file));
        } catch (e) {
            console.error(`Could not read ${file}: ${e.message}`);
        }
    }
    p._records = records;
}

/** The text of included file `file` (as read, or as edited in the source view). */
export function includedText(file, p = state) {
    return ((p._includedTexts || {})[file]) ?? '';
}

/**
 * Included file `file`'s text replaced by `text` (the source view's Apply):
 * its records read again (throws, changing nothing, when a line doesn't read).
 * Saved with the project (saveChangedLibraries).
 */
export function applyIncludedText(file, text, p = state) {
    const fresh = readRecords(text, file);
    (p._includedTexts || (p._includedTexts = {}))[file] = text;
    p._records = [...(p._records || []).filter(r => r.source !== file), ...fresh];
}

/** Writes library files whose macros changed since the last load/save. */
export async function saveChangedLibraries() {
    const api = pyApi();
    if (!api || !state.projectFolder) return;
    const loaded = state._loadedLibraries || (state._loadedLibraries = {});
    // Files that still hold macros, plus loaded ones that may now be empty.
    const files = new Set([
        ...Object.values(state.macros || {}).map(m => m.source),
        ...(state.layouts || []).map(l => l.source),
        ...Object.keys(loaded).filter(f => loaded[f] !== null),
    ].filter(f => f && f !== 'project'));
    // included files edited in the source view (their text as written)
    const saved = state._includedSaved || (state._includedSaved = {});
    for (const [file, text] of Object.entries(state._includedTexts || {})) {
        if (!(state.includes || []).includes(file) || saved[file] === text) continue;
        const res = await api.save_text_file(state.projectFolder, file, text);
        if (res && res.success) saved[file] = text;
        else console.error(`Could not save ${file}:`, res && res.error);
    }
    for (const file of files) {
        const text = libraryText(file);
        if (loaded[file] === text) continue;
        const res = await api.save_text_file(state.projectFolder, file, text);
        if (res && res.success) loaded[file] = text;
        else console.error(`Could not save ${file}:`, res && res.error);
    }
}
