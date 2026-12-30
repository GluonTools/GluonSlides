// ============================================================
// core/state.js — The open document (`state`, a project object as
// core/project.js makes them) and reading and writing it (.gl format,
// legacy JSON): ids, element walking, snapshots, loading data into it.
// Where the editor is in it, its history and its saving are the
// editing session's: editor-core/ (session.js, history.js, saving.js).
// ============================================================

import { ElementRegistry } from './registry.js';
import {serializeGl, parseGl, looksLikeGl, GL_FORMAT_VERSION} from './gl/glformat.js';
import { getDocType, docTypes, DEFAULT_DOC_TYPE } from './gl/doctypes.js';
import { builtinInstance } from './builtinMacros.js';

export const PROJECT_SCHEMA_VERSION = GL_FORMAT_VERSION;

export const DEFAULT_TEX_MACROS = `\\usepackage{amssymb}
\\usepackage{amsfonts}
\\newcommand{\\R}{\\mathbb{R}}
\\newcommand{\\N}{\\mathbb{N}}
\\newcommand{\\eps}{\\varepsilon}
\\newcommand{\\vec}[1]{\\mathbf{#1}}`;

export const state = {
    slides: [],
    slideWidth: 1920,
    slideHeight: 1080,
    gridSize: 20,
    isDarkMode: false,

    // Monotonic element-ID counter. IDs are never reused; the
    // counter travels with the project (.gl header param `nextid`).
    nextId: 1,

    // Element macros (core/macros.js): name -> { name, width, height,
    // children, source } and the library files the project imports.
    macros: {},
    imports: [],
    includes: [], // files of records (.include {entries.gl}), drawn by queries (core/query.js)
    // Project-wide style defaults per element type (core/defaults.js),
    // named styles per type, and the theme colors (core/colors.js;
    // null = the starter palette).
    defaults: {},
    styles: {},
    palette: null,
    markdown: null, // headings in Markdown: { h1, … h6, color } (core/markdownStyle.js)
    versions: [], // its versions (a language, an audience…): [{ name, label, values }] (core/gl/versions.js)
    // Variables (core/variables.js): files of values ({ file, original,
    // sync }) and values written in the project ({ name: value }).
    varFiles: [],
    vars: {},
    _loadedLibraries: {},   // file -> text as last loaded/saved

    rawTexMacros: DEFAULT_TEX_MACROS,
    projectMacros: {},

    // Citations
    rawBib: '',
    bibEntries: {},
    citestyle: 'numeric',
    docType: DEFAULT_DOC_TYPE, // what kind of document (core/gl/doctypes.js): .project … type:slides
    _citationOrder: [],

    projectPath: null,
    projectFolder: null,
    projectName: '',

    // Master slides (core/masters.js).
    masters: [],
};

// A new element's defaults (an element language's defaults({ scale, dark })) follow the slide's size and dark mode.
ElementRegistry.setLangContext(() => ({
    scale: state.slideWidth / 1920,
    dark: state.isDarkMode,
    // the variables the slides' elements set (keep: which elements count), for a new input's fresh name
    usedVars: (keep = () => true) => new Set((state.slides || []).flatMap(s => s.elements || []).filter(e => e.var && keep(e)).map(e => e.var)),
}));

// The Python side (core/pyApi.js; state's users import it from here too).
export { pyApi, whenApiReady } from './pyApi.js';

// ---------- IDs ----------

/**
 * Allocate the next ID (monotonic, never reused). Slides and elements
 * share one counter, so every ID is unique project-wide; the counter
 * travels with the project (.gl header param `nextid`).
 */
export function allocateId(p = state) {
    const id = p.nextId;
    p.nextId += 1;
    return id;
}

export const allocateElementId = allocateId;
export const allocateSlideId = allocateId;

/**
 * Assigns IDs to slides/elements that lack one or carry a duplicate
 * (legacy JSON, hand-edited files), and lifts nextId above every ID
 * seen. Safe to call repeatedly.
 */
export function ensureIds(p = state) {
    let maxSeen = 0;
    const isId = v => Number.isInteger(v) && v > 0;
    const all = [...(p.masters || []), ...p.slides]; // shared ID space
    all.forEach(s => {
        if (isId(s.id)) maxSeen = Math.max(maxSeen, s.id);
        forEachElementDeep(s.elements || [], el => {
            if (isId(el.id)) maxSeen = Math.max(maxSeen, el.id);
        });
    });
    if (p.nextId <= maxSeen) p.nextId = maxSeen + 1;

    const seenSlides = new Set();
    const seenElements = new Set();
    all.forEach(s => {
        if (!isId(s.id) || seenSlides.has(s.id)) s.id = allocateId(p);
        seenSlides.add(s.id);
        s.elements = s.elements || [];
        forEachElementDeep(s.elements, el => {
            if (!isId(el.id) || seenElements.has(el.id)) el.id = allocateId(p);
            seenElements.add(el.id);
        });
        repairGeometry(s.elements);
    });
    Object.values(p.macros || {}).forEach(m => repairGeometry(m.children));
}

// ---------- Geometry that isn't a number ----------

const BOX = ['x', 'y', 'width', 'height'];
const broken = (v) => v !== undefined && !(typeof v === 'string' && v.trim().startsWith('=')) && !Number.isFinite(Number(v));

/**
 * An element's x, y, width or height that is there but isn't a number
 * (NaN, text…) takes what the canvas shows: the slide's top-left corner,
 * and the type's default size. Missing values are left alone (an object
 * hung from a glue is placed by it). Returns how many were repaired.
 */
export function repairGeometry(elements) {
    let repaired = 0;
    forEachElementDeep(elements || [], el => {
        const bad = BOX.filter(k => broken(el[k]));
        if (!bad.length) return;
        let size = {};
        try { size = (ElementRegistry.get(el.type)?.defaults({})) || {}; } catch { size = {}; }
        bad.forEach(k => {
            el[k] = k === 'x' || k === 'y' ? 0 : (Number(size[k]) > 0 ? Number(size[k]) : 200);
        });
        console.warn(`Element ${el.id} (${el.type}): ${bad.join(', ')} not a number, set to ${bad.map(k => el[k]).join(', ')}`);
        repaired++;
    });
    return repaired;
}

/** Gives `el` (and, for groups, every descendant) fresh IDs. */
export function reassignIdsDeep(el, idMap = null) {
    forEachElementDeep([el], e => {
        const fresh = allocateId();
        if (idMap && e.id !== undefined && e.id !== null) idMap.set(e.id, fresh);
        e.id = fresh;
    });
    return el;
}

// ---------- Element tree (groups) ----------

/** Calls fn(el, parentGroup) for every element, descending into groups. */
export function forEachElementDeep(elements, fn, parent = null) {
    (elements || []).forEach(el => {
        fn(el, parent);
        if (Array.isArray(el.children)) forEachElementDeep(el.children, fn, el);
    });
}

/**
 * Chain of groups from the slide down to the element with `id`
 * (excluding the element itself), or null if not found.
 * [] means the element is top-level.
 */
export function findElementPath(slide, id) {
    const walk = (elements, path) => {
        for (const el of elements || []) {
            if (el.id === id) return path;
            if (Array.isArray(el.children)) {
                const found = walk(el.children, [...path, el]);
                if (found) return found;
            }
        }
        return null;
    };
    return slide ? walk(slide.elements, []) : null;
}

// ---------- LaTeX macros ----------

// A # not followed by a digit or another # is a colour's (\color{#ff0000}), not a parameter: doubled for KaTeX
// A # in a macro's body is a parameter's (#1); a literal one is written ##. A colour written with
// a # (\color{#1d4ed8}, \textcolor{#0a0}{…}) is a colour even when its first digit could be a
// parameter's: a whole {#hex} of 3, 4, 6 or 8 digits ({#1} stays the parameter).
const literalHashes = (body) => body
    .replace(/\{#((?:[0-9a-fA-F]{3}){1,2}|[0-9a-fA-F]{4}|[0-9a-fA-F]{8})\}/g, '{##$1}')
    .replace(/##|#(?![1-9])/g, '##');

export function parseTexMacros(texText) {
    const macros = {};
    const lines = (texText || '').split('\n');
    for (let line of lines) {
        line = line.trim();
        if (!line || line.startsWith('%') || line.startsWith('\\usepackage')) continue;

        // \newcommand{\x}…, \newcommand\x…, \renewcommand, \newcommand*
        const ncMatch = line.match(/\\(?:re)?newcommand\*?\s*(?:\{\s*(\\[a-zA-Z]+)\s*\}|(\\[a-zA-Z]+))(?:\[(\d+)\])?\s*\{([\s\S]*)\}/);
        if (ncMatch) {
            macros[ncMatch[1] || ncMatch[2]] = literalHashes(ncMatch[4].trim());
            continue;
        }
        const opMatch = line.match(/\\DeclareMathOperator(\*?)\s*\{\s*(\\[a-zA-Z]+)\s*\}\s*\{([\s\S]*)\}/);
        if (opMatch) {
            macros[opMatch[2]] = `\\operatorname${opMatch[1]}{${opMatch[3].trim()}}`;
            continue;
        }
        const defMatch = line.match(/\\def\s*(\\[a-zA-Z]+)\s*\{([\s\S]*)\}/);
        if (defMatch) {
            macros[defMatch[1]] = literalHashes(defMatch[2].trim());
        }
    }
    return macros;
}

export function resetMacros() {
    state.rawTexMacros = DEFAULT_TEX_MACROS;
    state.projectMacros = parseTexMacros(state.rawTexMacros);
}

export function currentSnapshot() {
    // Internal-only representation (never user-facing): stays JSON.
    return JSON.stringify(snapshotObject());
}

/**
 * The document in parts, each as text, to compare (editor-core/edits.js):
 * 'slide:<id>', 'master:<id>', 'order' (the slides' and masters' ids), and
 * each setting by its name ('palette', 'macros', 'vars'…).
 */
export function snapshotParts() {
    const o = snapshotObject();
    const parts = new Map();
    const idOf = (x, i) => (x && x.id !== undefined ? x.id : `#${i}`);
    (o.slides || []).forEach((x, i) => parts.set(`slide:${idOf(x, i)}`, JSON.stringify(x)));
    (o.masters || []).forEach((x, i) => parts.set(`master:${idOf(x, i)}`, JSON.stringify(x)));
    parts.set('order', JSON.stringify([(o.slides || []).map(idOf), (o.masters || []).map(idOf)]));
    delete o.slides;
    delete o.masters;
    Object.entries(o).forEach(([k, v]) => parts.set(k, JSON.stringify(v)));
    return parts;
}

function snapshotObject() {
    return {
        slideWidth: state.slideWidth,
        slideHeight: state.slideHeight,
        gridSize: state.gridSize,
        isDarkMode: state.isDarkMode,
        nextId: state.nextId,
        citestyle: state.citestyle,
        docType: state.docType,
        rawTexMacros: state.rawTexMacros,
        imports: state.imports,
        includes: state.includes,
        macros: state.macros,
        layouts: state.layouts,
        macrosComplete: true,
        defaults: state.defaults,
        styles: state.styles,
        functions: state.functions,
        palette: state.palette,
        markdown: state.markdown,
        versions: state.versions,
        varFiles: state.varFiles,
        vars: state.vars,
        author: state.author,
        date: state.date,
        equations: state.equations,
        poweredBy: state.poweredBy,
        masters: state.masters,
        slides: state.slides,
        site: state.site,
    };
}

/** User-facing serialization: the Gluon (.gl) text format. */
export function serializeProject() {
    return serializeGl({
        projectName: state.projectName,
        docType: state.docType,
        citestyle: state.citestyle,
        imports: state.imports,
        includes: state.includes,
        macros: Object.values(state.macros).filter(m => m.source === 'project'),
        layouts: (state.layouts || []).filter(l => l.source === 'project'),
        defaults: state.defaults,
        styles: state.styles,
        functions: state.functions,
        palette: state.palette,
        markdown: state.markdown,
        versions: state.versions,
        varFiles: state.varFiles,
        vars: state.vars,
        slideWidth: state.slideWidth,
        slideHeight: state.slideHeight,
        gridSize: state.gridSize,
        isDarkMode: state.isDarkMode,
        nextId: state.nextId,
        citestyle: state.citestyle,
        author: state.author,
        date: state.date,
        equations: state.equations,
        poweredBy: state.poweredBy,
        masters: state.masters,
        slides: state.slides,
        site: state.site, // a site's list (types/site/)
    });
}

/** Legacy JSON serialization, kept for explicit JSON export if needed. */
export function serializeProjectJson() {
    return JSON.stringify({
        version: 1,
        name: state.projectName,
        slideWidth: state.slideWidth,
        slideHeight: state.slideHeight,
        gridSize: state.gridSize,
        isDarkMode: state.isDarkMode,
        slides: state.slides,
    });
}

// ---------- Loading project data into state ----------

const DEFAULT_SLIDE_WIDTH = 1920;
const DEFAULT_SLIDE_HEIGHT = 1080;
const DEFAULT_GRID_SIZE = 20;

/**
 * A document whose size follows its content (a page: as tall as what is
 * on it; core/gl/doctypes.js size()) takes that size. Done when it is
 * loaded, after each edit and before it is drawn or exported.
 */
export function applyDocumentSize(p = state) {
    const type = getDocType(p.docType);
    const size = type && typeof type.size === 'function' ? type.size(p) : null;
    if (size && Number.isFinite(size.height)) p.slideHeight = size.height;
    if (size && Number.isFinite(size.width)) p.slideWidth = size.width;
}

/**
 * A new document's data, of type `docType` (core/gl/doctypes.js: its newFile),
 * for applyProjectData. `starter`: a file the user creates (New): what its
 * type starts one with (a presentation: Powered by on its second slide).
 */
export function newProjectData(docType = DEFAULT_DOC_TYPE, name = 'Untitled Project', { starter = false } = {}) {
    const type = getDocType(docType);
    return {
        docType,
        name,
        slides: [],
        slideWidth: DEFAULT_SLIDE_WIDTH,
        slideHeight: DEFAULT_SLIDE_HEIGHT,
        gridSize: DEFAULT_GRID_SIZE,
        isDarkMode: false,
        citestyle: 'numeric',
        nextId: 1,
        ...(type && type.newFile ? type.newFile(name, starter ? { starter, builtinInstance } : {}) : { slides: [{ title: 'Page 1', elements: [] }] }),
    };
}

/**
 * Resets every project-scoped field to a fresh, empty project.
 * Use before starting a new project (or the sample) so nothing leaks
 * over from a previously opened one.
 */
export function resetProjectState({ name = 'Untitled Project', path = null, folder = null, docType = DEFAULT_DOC_TYPE, starter = false } = {}) {
    state.projectName = name;
    state.projectPath = path;
    state.projectFolder = folder;
    state.nextId = 1;
    state.macros = {};
    state.layouts = [];
    state.imports = [];
    state.includes = [];
    state._records = [];
    state.defaults = {};
    state.styles = {};
    state.functions = {};
    state.palette = null;
    state.markdown = null;
    state.versions = [];
    state._versionChoice = {}; // the version shown in the editor (not saved: core/gl/versions.js chosen)
    state._baseWords = null; // the default's words translated, as last seen (core/translations.js markOutdated)
    state._exportVersions = null; // the export dialog's ticks (ui/exportMenu.js)
    state._pdfVersions = null;
    state.varFiles = [];
    state.vars = {};
    state._loadedLibraries = {};
    state._libraryImports = {};
    state._libraryThemes = {}; // imported libraries' palette, defaults, styles (core/theme.js)
    state.theme = null;
    applyProjectData(newProjectData(docType, name, { starter }));
    resetMacros();
    state.rawBib = '';
    state.bibEntries = {};
    state._citationOrder = [];
}

/**
 * The single place that copies parsed project data (from .gl, legacy
 * JSON, an undo snapshot or the inspector) into `state` (or into project
 * object `p`: core/project.js). The document only: the editor puts its
 * session back itself (editor-core/session.js resetSelection).
 */
export function applyProjectData(data, p = state) {
    const num = (v, fallback) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : fallback);

    p.slides = Array.isArray(data.slides) ? data.slides : [];
    p.masters = Array.isArray(data.masters) ? data.masters : [];
    p.slideWidth = num(data.slideWidth, DEFAULT_SLIDE_WIDTH);
    p.slideHeight = num(data.slideHeight, DEFAULT_SLIDE_HEIGHT);
    p.gridSize = num(data.gridSize, DEFAULT_GRID_SIZE);
    p.isDarkMode = !!data.isDarkMode;
    p.citestyle = data.citestyle === 'authoryear' ? 'authoryear' : 'numeric';
    p.docType = data.docType || DEFAULT_DOC_TYPE;
    // what the type holds besides the format's (a site: its list of files): kept, or a new file's; another type's dropped
    const type = getDocType(p.docType);
    const keeps = (type && type.keeps) || [];
    docTypes().flatMap(t => t.keeps || []).forEach(key => {
        if (!keeps.includes(key)) delete p[key];
        else p[key] = data[key] ? structuredClone(data[key]) : (type.newFile ? type.newFile(p.projectName || '')[key] : undefined);
    });
    p.nextId = Math.max(1, num(data.nextId, 1));
    p.author = data.author || '';
    p.date = data.date || '';
    // Display equations: 'center' (as in LaTeX) or 'text' (follow the text's alignment).
    p.equations = data.equations === 'text' ? 'text' : 'center';
    p.poweredBy = !!data.poweredBy; // Powered by under the exported page (a page, a site)
    if (p === state && typeof document !== 'undefined') document.documentElement.dataset.equations = p.equations; // (none: Node, tests/unit)
    const name = data.name || data.projectName;
    if (name) p.projectName = name;
    applyMacroData(data, p);
    if (data.defaults !== undefined) p.defaults = structuredClone(data.defaults || {});
    if (data.styles !== undefined) p.styles = structuredClone(data.styles || {});
    if (data.functions !== undefined) p.functions = structuredClone(data.functions || {});
    if (data.palette !== undefined) p.palette = data.palette ? structuredClone(data.palette) : null;
    if (data.markdown !== undefined) p.markdown = data.markdown ? structuredClone(data.markdown) : null;
    if (data.versions !== undefined) p.versions = structuredClone(data.versions || []);
    if (data.varFiles !== undefined || data.vars !== undefined) {
        p.varFiles = structuredClone(data.varFiles || []);
        p.vars = structuredClone(data.vars || {});
    }
    ensureIds(p);
    applyDocumentSize(p); // a page: as tall as its content
}

/**
 * Macros/imports from parsed data. An undo snapshot carries the whole
 * library; a parsed .gl only its own definitions (source 'project'),
 * so macros loaded from imported files are kept.
 */
function applyMacroData(data, p) {
    if (data.macrosComplete) {
        p.macros = structuredClone(data.macros || {});
        p.layouts = structuredClone(data.layouts || []);
        p.imports = [...(data.imports || [])];
        p.includes = [...(data.includes || [])];
        return;
    }
    if (data.macros === undefined && data.imports === undefined) return;
    const kept = Object.fromEntries(Object.entries(p.macros || {}).filter(([, m]) => m.source !== 'project'));
    (data.macros || []).forEach(m => { kept[m.name] = { ...m, source: 'project' }; });
    p.macros = kept;
    // layouts (core/layouts.js): the project file's replace its own; a library's stay
    p.layouts = [...(p.layouts || []).filter(l => l.source !== 'project'), ...(data.layouts || []).map(l => ({ ...l, source: 'project' }))];
    p.imports = [...(data.imports || [])];
    p.includes = [...(data.includes || [])];
}

/**
 * Parses project file content (.gl or legacy JSON). Throws on invalid
 * content. Pure: does not touch p.
 */
export function parseProjectContent(content) {
    if (looksLikeGl(content)) return parseGl(content);
    const data = JSON.parse(content); // legacy .ssproj JSON
    if (!Array.isArray(data.slides)) throw new Error("Missing 'slides' array");
    return data;
}

/** Loads project file content into state. Throws on invalid content. */
export function deserializeProject(content) {
    const data = parseProjectContent(content);
    if (!data.name && !data.projectName) data.name = 'Untitled Project';
    applyProjectData(data);
}
