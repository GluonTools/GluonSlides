// ============================================================
// core/gl/glformat.js — The Gluon (.gl) project format.
// Generic reader and writer driven by the element languages
// (core/gl/elements.js; elements/lang.js imports them all) and the
// document types (core/gl/doctypes.js), with tab-indented block bodies.
// No state, no DOM: it runs in Node too.
// ============================================================

// colour settings that may be a formula of the variables (core/liveEngine.js COLOR_KEYS)
const COLOR_FORMULA_KEYS = ['bg', 'borderCol', 'fontColor', 'stroke', 'fill', 'accent'];
import { parseLayouts, serializeLayout, sizedByGlue, findGlue, glueRef, FLOW_ROOT, CONTAINER_DIRECTIVES, ownSize } from './glue.js';
import { elementLang, elementLangs, glSpecOf } from './elements.js';
import { getDocType, docTypes, docTypeDirectives, BODY_TEXT, bodyText, DEFAULT_DOC_TYPE } from './doctypes.js';
import { BLOCK_RE, splitVersionBlocks, versionBlockLines, escapeBlockLike, readVersionLine, versionLines, checkVersions } from './versions.js';

// 3: elements written by their type alone (.text …); 4: components are .function {card} width:… height:…,
// placed as .card … (.define / .macro.card still read); 5: flow (docs/flow.md): .column / .row / .grid
// with their children nested, objects with no position in the slide's flow, .flow (.glue still read)
export const GL_FORMAT_VERSION = 5;
// the newest edition this version reads
export const GL_FORMAT_READS = 5;
// the edition flow came in (docs/flow.md): a file without containers, objects in the flow or .flow is written 4
const FLOW_EDITION = 5;

/** Is `el` written without an id (a component placed by flow, changed in nothing)? Its id is made when read. */
const writtenBare = (el) => el.type === 'macro' && Boolean(el.on) && !(el.overrides || []).length && !(el.extras || []).length
    && !referencedIds.has(String(el.id)); // a line attached to it (from:12@right) needs its id kept

// the ids lines are attached to (a connector's from: / to:), while a project is written
let referencedIds = new Set();
function idsReferenced(project) {
    const ids = new Set();
    const visit = (els) => (els || []).forEach(el => {
        [el.from, el.to].forEach(end => { const m = /^\s*([^@\s]+)/.exec(String(end ?? '')); if (m) ids.add(m[1]); });
        if (Array.isArray(el.children)) visit(el.children);
    });
    [...(project.masters || []), ...(project.slides || [])].forEach(h => visit(h.elements));
    return ids;
}

/**
 * The header's nextid: the project's, but with elements written without an id
 * (theirs made again when read), one more than the largest id written, so
 * the file reads back to the same text.
 */
function writtenNextId(project) {
    const holders = [...(project.masters || []), ...(project.slides || [])];
    let bare = false;
    let max = 0;
    const visit = (els) => (els || []).forEach(el => {
        if (writtenBare(el)) { bare = true; return; }
        if (Number.isInteger(Number(el.id))) max = Math.max(max, Number(el.id));
        if (Array.isArray(el.children)) visit(el.children);
    });
    holders.forEach(h => { if (Number.isInteger(Number(h.id))) max = Math.max(max, Number(h.id)); visit(h.elements); });
    return bare ? max + 1 : project.nextId;
}

/** Does the project use flow (containers, glue, objects with no position, .flow), needing edition 5? */
function usesFlow(project) {
    const flowing = (els) => (els || []).some(el => el.type === 'glue' || el.type === 'query' || el.on === FLOW_ROOT || (Array.isArray(el.children) && flowing(el.children)));
    const defs = Array.isArray(project.macros) ? project.macros : Object.values(project.macros || {});
    return Boolean((project.defaults && project.defaults.flow)
        || (project.includes || []).length
        || [...(project.masters || []), ...(project.slides || [])].some(s => flowing(s.elements))
        || defs.some(d => d.flow || flowing(d.children)));
}

const BODY_INDENT = '\t';
const PROJECT_PARAMS = ['type', 'glversion', 'width', 'height', 'grid', 'darkmode', 'citestyle', 'nextid'];
/** Header values written only when set: shown by the \author and \date fields. */
export const PROJECT_TEXT_PARAMS = ['author', 'date'];
/** Display equations follow the text's alignment (written only then; centred otherwise). */
const EQUATIONS_PARAM = 'equations';
/** Powered by GluonSlides under the exported page (a page, a site's pages; written only then). */
const POWERED_BY_PARAM = 'poweredby';
// a variable written here: .name = expression (name may be dotted: .res.adam = 0.91), at the start of a line
const DEFINITION_RE = /^\.([A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*)\s*=(?!=)\s*(.*)$/;
// the language's own directives; each document type adds its own (core/gl/doctypes.js)
const LANGUAGE_DIRECTIVES = ['project', 'element', 'import', 'define', 'macro', 'defaults', 'palette', 'markdown', 'style', 'function', 'vars', 'layout', 'version', 'flow', 'include'];
// containers, read as glue (core/gl/glue.js CONTAINER_DIRECTIVES): .column, .row, .grid
const CONTAINER_WORDS = Object.keys(CONTAINER_DIRECTIVES);
let directiveRe = null;
let directiveWords = '';
/**
 * Elements written by their type alone: `.text …` as `.element.text …`
 * (every registered type but those that are directives already: .macro).
 */
export function shortElementTypes() {
    const taken = new Set([...LANGUAGE_DIRECTIVES, ...docTypeDirectives()]);
    return elementLangs().map(l => l.type).filter(t => t && !taken.has(t));
}
/** The words an element's line starts with: its type alone (.text), a container (.column, .row, .grid). */
export function elementDirectiveWords() {
    return [...shortElementTypes(), ...CONTAINER_WORDS];
}
/** True when `.name` is one of the format's words (a directive, an element type): a component of that name is placed as .macro.name. */
export function isDirectiveWord(name) {
    return [...LANGUAGE_DIRECTIVES, ...docTypeDirectives(), ...shortElementTypes(), ...CONTAINER_WORDS].includes(name);
}

function DIRECTIVE_RE() {
    const words = [...LANGUAGE_DIRECTIVES, ...docTypeDirectives(), ...shortElementTypes(), ...CONTAINER_WORDS].join('|');
    if (words !== directiveWords) {
        directiveWords = words;
        directiveRe = new RegExp(`^\\.(${words})(?:\\.([a-zA-Z0-9_-]+))?(?=\\s|$|\\{)`);
    }
    return directiveRe;
}

/**
 * A file of an edition newer than this version reads (.project … glversion:4)
 * is refused, before anything is read: half read, then saved, it would be
 * damaged. Its message says to update.
 */
function refuseNewerEdition(rawLines) {
    const line = rawLines.find(l => /^\.project(?=\s|$|\{)/.test(l));
    const m = line && line.match(/\s(?:glversion|version):("?)(\d+)\1(?=\s|$)/);
    const edition = m ? Number(m[2]) : 0;
    if (edition > GL_FORMAT_READS) {
        const err = new Error(`This file was written by a newer GluonSlides (format ${edition}; this version reads up to ${GL_FORMAT_READS}). Please update GluonSlides to open it.`);
        err.newerFormat = edition;
        throw err;
    }
}

/** The document type a .gl text declares (.project … type:slides), before reading it. */
function declaredDocType(rawLines) {
    const line = rawLines.find(l => /^\.project(?=\s|$|\{)/.test(l));
    const m = line && line.match(/\stype:("([^"]*)"|\S+)/);
    const name = m ? (m[2] !== undefined ? m[2] : m[1]) : DEFAULT_DOC_TYPE;
    const type = getDocType(name);
    if (!type) {
        const known = docTypes().map(t => t.name).join(', ') || 'none';
        throw new Error(`This file is a “${name}” document (type:${name}); this version of GluonSlides reads ${known} only.`);
    }
    return type;
}

const DEFAULT_NUMERIC_PROPS = new Set(['x', 'y', 'width', 'height', 'fontSize', 'borderWidth']);
const COMMON_ELEMENT_PROPS = [
    'x', 'y', 'width', 'height', 'bg', 'borderCol', 'borderWidth', 'borderStyle',
];

function getElementGlSpec(type) {
    // The element's language (elements/<type>/<type>.lang.js); an unknown type: its parameters as they are.
    const lang = elementLang(type);
    const gl = lang ? glSpecOf(lang) : null;
    return {
        registered: Boolean(lang),
        props: Array.isArray(gl?.props) ? gl.props : COMMON_ELEMENT_PROPS,
        body: gl && 'body' in gl ? gl.body : null,
        numericProps: new Set(
            Array.isArray(gl?.numericProps) ? gl.numericProps : DEFAULT_NUMERIC_PROPS
        ),
        serializeBody: typeof gl?.serializeBody === 'function' ? gl.serializeBody : null,
        parseBody: typeof gl?.parseBody === 'function' ? gl.parseBody : null,
        // Optional directive name, e.g. 'macro.card' (default 'element.<type>').
        directive: typeof gl?.directive === 'function' ? gl.directive : null,
        // Optional: settings an element doesn't write (e.g. a circle's box: it writes cx, cy, r).
        omit: typeof gl?.omit === 'function' ? gl.omit : null,
        // Optional: completes an element just read (e.g. a circle's box from cx, cy, r).
        afterParse: typeof gl?.afterParse === 'function' ? gl.afterParse : null,
        // Optional: the property its other settings are kept in (a component's arguments)
        args: typeof gl?.args === 'string' ? gl.args : null,
    };
}

// ---------- low-level encoding ----------

function normalizeGlText(text) {
    return String(text ?? '')
        .replace(/[\u200B-\u200D\uFEFF]/g, '')
        .replace(/\u00A0/g, ' ')
        .replace(/\uFF0E/g, '.')
        .replace(/\r\n|\r|\u2028|\u2029/g, '\n');
}

function encodeBraceArg(value) {
    return String(value ?? '')
        .replace(/\\/g, '\\\\')
        .replace(/\{/g, '\\{')
        .replace(/\}/g, '\\}');
}

function decodeBraceArg(value) {
    let out = '';
    for (let i = 0; i < value.length; i++) {
        const ch = value[i];
        if (ch === '\\' && i + 1 < value.length) {
            out += value[i + 1];
            i++;
        } else {
            out += ch;
        }
    }
    return out;
}

function encodeParamValue(value) {
    const s = String(value ?? '');
    if (s === '' || /[\s"]/.test(s)) {
        return '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
    }
    return s;
}

function parseParams(line) {
    const params = {};
    const re = /([a-zA-Z0-9_]+):(?:"((?:[^"\\]|\\.)*)"|(\S*))/g;
    let m;
    while ((m = re.exec(line)) !== null) {
        const key = m[1];
        if (m[2] !== undefined) {
            params[key] = m[2].replace(/\\(["\\])/g, '$1');
        } else {
            params[key] = m[3];
        }
    }
    return params;
}

/** `key:value key:value` for an object (values encoded as in directives). */
/** A value as a param writes it (quoted when needed). */
export function encodeGlParamValue(value) {
    return encodeParamValue(value);
}

export function formatGlParams(obj) {
    return Object.entries(obj)
        .filter(([, v]) => v !== undefined && v !== null && v !== '')
        .map(([k, v]) => `${k}:${encodeParamValue(v)}`)
        .join(' ');
}

/** Parses `key:value key:"quoted value"` pairs from a line. */
export function parseGlParams(line) {
    return parseParams(line);
}

/** Indents a multi-line text body one level (escaping lines that start with '.'). */
export function indentGlBody(text) {
    return String(text).split('\n').map(indentBodyLine).join('\n');
}

/** Reverses one level of body indentation (and the '.' escape). */
export function unindentGlBodyLine(line) {
    return unindentBodyLine(line);
}

function indentBodyLine(line) {
    // a line starting with '.' (a directive otherwise) or with \. (\\.…) gets one more backslash
    const escaped = /^\\*\./.test(line) ? '\\' + line : line;
    if (escaped.length === 0) return '';
    return BODY_INDENT + escaped;
}

function unindentBodyLine(line) {
    let s = line;
    if (s.startsWith('\t')) {
        s = s.slice(1);
    } else if (s.startsWith('  ')) {
        s = s.slice(2);
    } else if (s.startsWith(' ')) {
        s = s.replace(/^ +/, '');
    }
    return /^\\+\./.test(s) ? s.slice(1) : s;
}

function normalizeUniqueIds(project) {
    let maxId = Math.max(1, Number(project.nextId) || 1);
    const seenSlideIds = new Set();
    const seenElementIds = new Set();

    const allocFreshId = () => {
        const id = maxId;
        maxId += 1;
        return id;
    };

    const fixElements = (elements) => {
        for (const el of (elements || [])) {
            const rawElId = Number(el.id);
            let elId = Number.isInteger(rawElId) && rawElId > 0 ? rawElId : null;
            if (elId === null || seenElementIds.has(elId)) {
                elId = allocFreshId();
            }
            el.id = elId;
            seenElementIds.add(elId);
            if (elId >= maxId) maxId = elId + 1;
            if (Array.isArray(el.children)) fixElements(el.children);
        }
    };

    // Masters and slides share the ID space.
    for (const slide of [...(project.masters || []), ...(project.slides || [])]) {
        const rawSlideId = Number(slide.id);
        let slideId = Number.isInteger(rawSlideId) && rawSlideId > 0 ? rawSlideId : null;
        if (slideId === null || seenSlideIds.has(slideId)) {
            slideId = allocFreshId();
        }
        slide.id = slideId;
        seenSlideIds.add(slideId);
        if (slideId >= maxId) maxId = slideId + 1;
        fixElements(slide.elements);
    }

    project.nextId = maxId;
}

// ---------- serializer ----------

export function serializeGl(project) {
    const working = {
        ...project,
        slides: structuredClone(project.slides || []),
        masters: structuredClone(project.masters || []),
    };
    normalizeUniqueIds(working);
    projectLayouts = project.layouts || [];
    referencedIds = idsReferenced(working);

    const lines = [];
    lines.push('# Gluon slide project — saved by GluonSlides');
    lines.push('# Indented lines after an element (.text, .shape, .figure…) form its body.');

    const docType = getDocType(project.docType) || getDocType(DEFAULT_DOC_TYPE);
    if (!docType) throw new Error('No document type is registered (types/index.js)');
    const headerParams = {
        type: docType.name,
        // the Gluon format's edition (older files: version:): 5 only when the file needs it (flow), so a
        // file using nothing new still opens in the version before
        glversion: usesFlow(project) ? GL_FORMAT_VERSION : FLOW_EDITION - 1,
        width: project.slideWidth,
        height: project.slideHeight,
        grid: project.gridSize,
        darkmode: project.isDarkMode ? 'yes' : 'no',
        citestyle: project.citestyle || 'numeric',
        nextid: writtenNextId(project),
    };
    const headerArgs = working.projectName ? ` {${encodeBraceArg(working.projectName)}}` : '';
    const header = PROJECT_PARAMS
        .map(k => `${k}:${encodeParamValue(headerParams[k])}`)
        .join(' ');
    (project.imports || []).forEach(file => lines.push(`.import {${encodeBraceArg(file)}}`));
    // files of records, drawn by queries (core/query.js)
    (project.includes || []).forEach(file => lines.push(`.include {${encodeBraceArg(file)}}`));
    // Optional header values, written only when set (for \author, \date).
    const extra = PROJECT_TEXT_PARAMS.filter(k => project[k]).map(k => ` ${k}:${encodeParamValue(project[k])}`).join('')
        + (project.equations === 'text' ? ` ${EQUATIONS_PARAM}:text` : '')
        + (project.poweredBy ? ` ${POWERED_BY_PARAM}:yes` : '');
    lines.push(`.project${headerArgs} ${header}${extra}`);
    lines.push(...versionLines(project, encodeParamValue)); // its versions (a language, an audience…: core/gl/versions.js)

    lines.push(...themeLines(project, { rest: false })); // theme colors
    // Variables (core/variables.js): files, then values written here
    (project.varFiles || []).forEach(f => {
        const params = formatGlParams({ sync: f.sync === false ? 'no' : 'yes', original: f.original || '' });
        lines.push(`.vars {${encodeBraceArg(f.file)}}${params ? ' ' + params : ''}`);
    });
    // Variables written here: .name = expression (a value or a computation), one per line
    Object.entries(project.vars || {}).forEach(([name, value]) => {
        const expr = typeof value === 'string' ? value
            : Array.isArray(value) || (value && typeof value === 'object') ? JSON.stringify(value)
                : typeof value === 'boolean' ? (value ? 'True' : 'False') : String(value);
        const [first, ...more] = String(expr).split('\n');
        lines.push(`.${name} = ${first}`);
        more.forEach(l => lines.push(`\t${l}`));
    });
    lines.push(...themeLines(project, { palettePart: false })); // project-wide defaults, named styles

    // Layouts defined in the project file itself (others in layouts.gl, or built in).
    (project.layouts || []).filter(l => l.source === 'project').forEach(layout => {
        lines.push('');
        lines.push(...serializeLayout(layout, encodeParamValue));
    });

    // Macros defined in the project file itself (others live in imports).
    (project.macros || []).forEach(def => {
        lines.push('');
        lines.push(...serializeGlDefine(def));
    });

    // The document type's own blocks (for slides: the masters, then the slides).
    lines.push(...docType.write(working, {
        elements: serializeGlElements,
        braceArg: encodeBraceArg,
        param: encodeParamValue,
        indentBody: (text) => text.split('\n').map(indentBodyLine).join('\n'),
        withGlueSizes,
    }));

    referencedIds = new Set(); // (only while a project is written)
    return lines.join('\n') + '\n';
}

/**
 * Serializes a list of elements (directive line + indented body each)
 * to an array of lines. Used for slides and, recursively, by group
 * elements for their children.
 */
export function serializeGlElements(elements) {
    const list = elements || [];
    // a container's children are written nested under it, without on: (docs/flow.md)
    const glues = list.filter(el => el.type === 'glue');
    const parent = new Map();
    list.forEach(el => {
        if (!el.on || el.on === FLOW_ROOT || !glues.length) return;
        const g = findGlue(glues, el.on);
        if (g && g !== el) parent.set(el, g);
    });
    // hanging in a loop: written where they are, with their on:
    const inLoop = (el) => { const seen = new Set([el]); for (let g = parent.get(el); g; g = parent.get(g)) { if (seen.has(g)) return true; seen.add(g); } return false; };
    [...parent.keys()].filter(inLoop).forEach(el => parent.delete(el));
    const kids = new Map();
    parent.forEach((g, el) => { if (!kids.has(g)) kids.set(g, []); kids.get(g).push(el); });
    const write = (el, nested) => {
        const lines = elementLines(el, nested);
        (kids.get(el) || []).forEach(k => lines.push(indentGlBlock(write(k, true))));
        return lines;
    };
    return list.filter(el => !parent.has(el)).flatMap(el => write(el, false));
}

/** One element's lines: its directive, its body, what differs in each version. */
function elementLines(el, nested) {
    const lines = [serializeElementDirective(el, nested)];
    let body = serializeElementBody(el);
    // its own text's lines that would read as a version block: \::…
    if (body !== null) body = body.split('\n').map(l => (l.startsWith(BODY_INDENT) ? BODY_INDENT + escapeBlockLike(l.slice(BODY_INDENT.length)) : l)).join('\n');
    if (body !== null) lines.push(body);
    // what differs in each version (core/gl/versions.js), under its own text
    const blocks = versionBlockLines(el.versions, encodeParamValue);
    if (blocks.length) lines.push(blocks.map(l => (l === '' ? '' : BODY_INDENT + l)).join('\n'));
    return lines;
}

/** A component: `.function {name} width:W height:H`, its parameter line (":" alone for none), its elements, as lines. */
export function serializeGlDefine(def) {
    const head = def.flow
        ? `.function {${encodeBraceArg(def.name)}} flow${def.gap !== undefined ? ` gap:${encodeParamValue(def.gap)}` : ''}${def.padding !== undefined ? ` padding:${encodeParamValue(def.padding)}` : ''}`
        : `.function {${encodeBraceArg(def.name)}} width:${encodeParamValue(def.width)} height:${encodeParamValue(def.height)}`;
    // its parts: a flowing one's sized by its flow, unless they keep their own size
    const parts = def.flow ? withSizer((el, key) => !ownSize(el, key), () => serializeGlElements(def.children || [])) : serializeGlElements(def.children || []);
    // its parameters' line (none: no line; elements' lines start with a dot)
    const body = [...((def.params || []).length ? [`${functionParamLine(def)}:`] : []), ...parts];
    return [head, indentGlBlock(body)];
}

function withSizer(fn, write) {
    const before = sizedHere;
    sizedHere = fn;
    try { return write(); } finally { sizedHere = before; }
}

/** A macro library file (e.g. macros.gl): imports + definitions. */
export function serializeGlLibrary({ imports = [], macros = [], layouts = [], theme = null } = {}) {
    const lines = ['# Gluon macro library — saved by GluonSlides'];
    imports.forEach(file => lines.push(`.import {${encodeBraceArg(file)}}`));
    if (theme) lines.push(...themeLines(theme)); // its palette, defaults and styles
    layouts.forEach(layout => {
        lines.push('');
        lines.push(...serializeLayout(layout, encodeParamValue));
    });
    macros.forEach(def => {
        lines.push('');
        lines.push(...serializeGlDefine(def));
    });
    return lines.join('\n') + '\n';
}

/** Indents every non-empty line one level (for nested blocks). */
export function indentGlBlock(lines) {
    return lines.join('\n').split('\n').map(l => (l === '' ? '' : BODY_INDENT + l)).join('\n');
}

// While a slide is written: does an element take its size from its glue (core/layouts.js)?
let sizedHere = () => false;
// Which layout a slide names, when writing it (does a glue of its layout size an object?).
// The app sets it (core/layouts.js: the app's, the user's and the project's layouts);
// otherwise only the layouts written in the project file are known.
let layoutLookup = null;
export function setLayoutLookup(fn) {
    layoutLookup = fn;
}
let projectLayouts = [];
const findLayout = (name) => (layoutLookup && layoutLookup(name)) || projectLayouts.find(l => l.name === name) || null;

function withGlueSizes(slide, masters, write) {
    const before = sizedHere;
    sizedHere = (el, key) => sizedByGlue(el, slide, masters || [], findLayout, key);
    try { return write(); } finally { sizedHere = before; }
}

function serializeElementDirective(el, nested = false) {
    const spec = getElementGlSpec(el.type);
    // Elements inside macro definitions have a name but no project id.
    const head = [];
    // a component placed by flow, changed in nothing (no overrides, nothing added): no id (made when read)
    const bare = writtenBare(el);
    if (el.id !== undefined && el.id !== null && !bare) head.push(`id:${encodeParamValue(el.id)}`);
    if (el.name && !el._autoName) head.push(`name:${encodeParamValue(el.name)}`);
    if (el.style) head.push(`style:${encodeParamValue(el.style)}`);
    // Builds: the click at which the element appears (1 = from the start).
    if (Number(el.step) > 1) head.push(`step:${Math.round(Number(el.step))}`);
    // ...and the last step it is shown at (it disappears after it).
    if (Number(el.until) >= Math.max(1, Number(el.step) || 1)) head.push(`until:${Math.round(Number(el.until))}`);
    // Locked in the editor (can't be dragged); no effect on the slides.
    if (el.locked === 'yes') head.push('locked:yes');
    // Turned about its centre, in degrees (clockwise).
    // always quoted ("=…"), whatever it holds
    const formula = (key) => (el.formulas && el.formulas[key] ? `${key}:"${`=${el.formulas[key]}`.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"` : null);
    if (formula('rotate')) head.push(formula('rotate'));
    else if (Number(el.rotate)) head.push(`rotate:${Math.round(Number(el.rotate) * 10) / 10}`);
    // Opacity (0 to 1; 1 is not written) and a visibility condition (core/bindings.js).
    if (formula('opacity')) head.push(formula('opacity'));
    else if (el.opacity !== undefined && Number(el.opacity) < 1) head.push(`opacity:${Math.round(Number(el.opacity) * 100) / 100}`);
    if (formula('visible')) head.push(formula('visible'));
    // a link (core/links.js): another file, a place (#name), an address
    if (el.link) head.push(`link:${encodeParamValue(el.link)}`);
    // hanging from a glue (core/layouts.js): which (not written nested in its container, nor
    // for the slide's flow); its position is the glue's (not written)
    if (el.on && !nested && el.on !== FLOW_ROOT) head.push(`on:${encodeParamValue(el.on)}`);
    // sized by its glue: a picture keeps its proportions; its width / height aren't written
    const sizedW = Boolean(el.on) && sizedHere(el, 'width');
    const sizedH = Boolean(el.on) && sizedHere(el, 'height');
    if ((sizedW || sizedH) && !el._flowComp && Number(el.width) > 0 && Number(el.height) > 0 && LAYOUT_RATIO_TYPES.has(el.type)) head.push(`ratio:${Math.round(el.width / el.height * 1000) / 1000}`);
    const laidOut = (key) => el.on && !(el.formulas && el.formulas[key]) && (key === 'x' || key === 'y' || (sizedW && key === 'width') || (sizedH && key === 'height'));

    if (!spec.registered) {
        const raw = Object.keys(el)
            .filter(k => !['type', 'id', 'name', 'style', 'step', 'until', 'locked', 'rotate', 'opacity', 'formulas', 'on', 'ratio', 'link', 'ownSize'].includes(k) && !laidOut(k) && !k.startsWith('_') && el[k] !== undefined && el[k] !== null)
            .filter(k => !(typeof el[k] === 'string' && el[k].startsWith('data:')))
            .map(k => `${k}:${encodeParamValue(typeof el[k] === 'object' ? JSON.stringify(el[k]) : el[k])}`);
        return `.element.${el.type} ${[...head, ...raw].join(' ')}`.trimEnd();
    }

    const parts = head;
    const omitted = spec.omit ? spec.omit(el) : null;
    spec.props.forEach(key => {
        if (laidOut(key)) return;
        if (omitted && omitted.has(key) && !(el.formulas && el.formulas[key])) return;
        // a formula of the variables is written as it was typed (core/bindings.js)
        if (formula(key)) { parts.push(formula(key)); return; }
        const v = el[key];
        // shown at a later click: increment: written (else step: alone reads as the increment, above)
        if (key === 'increment' && (v === undefined || v === null || v === '') && Number(el.step) > 1) { parts.push('increment:any'); return; }
        if (v === undefined || v === null || v === '') return;
        if (typeof v === 'string' && v.startsWith('data:')) return;
        parts.push(`${key}:${encodeParamValue(v)}`);
    });
    // a component's arguments (title:Results), after its settings
    if (spec.args && el[spec.args]) Object.entries(el[spec.args]).forEach(([k, v]) => { if (v !== undefined && v !== null) parts.push(`${k}:${encodeParamValue(v)}`); });
    // by its type alone (.text …) when the reader takes it so; an unknown type keeps .element.
    const directive = spec.directive ? spec.directive(el) : shortElementTypes().includes(el.type) ? el.type : `element.${el.type}`;
    return `.${directive} ${parts.join(' ')}`.trimEnd();
}

function defaultSerializeBody(el, bodyProp) {
    if (!bodyProp) return null;
    const raw = String(el[bodyProp] ?? '');
    if (raw === '' || raw.startsWith('data:')) return null;
    return raw
        .split('\n')
        .map(indentBodyLine)
        .join('\n');
}

function serializeElementBody(el) {
    const spec = getElementGlSpec(el.type);
    if (!spec.body) return null;
    if (spec.serializeBody) {
        return spec.serializeBody(el, (targetEl) => defaultSerializeBody(targetEl, spec.body));
    }
    return defaultSerializeBody(el, spec.body);
}

// ---------- parser ----------

export function parseGl(text) {
    const project = {
        version: GL_FORMAT_VERSION,
        name: 'Untitled Project',
        slideWidth: 1920,
        slideHeight: 1080,
        gridSize: 20,
        isDarkMode: false,
        nextId: 1,
    };
    const rawLines = normalizeGlText(text).split('\n');
    refuseNewerEdition(rawLines);
    const docType = declaredDocType(rawLines);
    project.docType = docType.name;
    docType.start(project);
    // where the next .element lines go (a slide, a master…: set by the document type)
    const ctx = { project, container: null };
    const library = { imports: [], defines: [] };

    parseBlock(rawLines, 0, ({ kind, subtype, braceArg, params, lineNo, raw }) => {
        const libraryItem = handleLibraryDirective(library, { kind, braceArg, params, lineNo, raw });
        if (libraryItem !== undefined) {
            ctx.container = null; // elements after a .define need a new .slide
            return libraryItem;
        }
        if (kind === 'include') {
            // a file of records (.talk title:… date:…), drawn only by queries (core/query.js)
            if (!braceArg.value) throw new Error(`Line ${lineNo}: .include needs a file name, e.g. .include {entries.gl}`);
            (project.includes || (project.includes = [])).push(braceArg.value);
            ctx.container = null;
            return null;
        }
        if (kind === 'project') {
            applyProjectParams(project, braceArg.value, params);
            ctx.container = null;
            return null;
        }
        if (kind === 'version') {
            // a kind of alternative and its values (core/gl/versions.js)
            const v = readVersionLine(braceArg.value, params, lineNo);
            project.versions = project.versions || [];
            if (project.versions.some(o => o.name === v.name)) throw new Error(`Line ${lineNo}: .version {${v.name}} is declared twice`);
            project.versions.push(v);
            ctx.container = null;
            return null;
        }
        if (kind === 'vars') {
            if (braceArg.value) {
                project.varFiles = project.varFiles || [];
                project.varFiles.push({ file: braceArg.value, sync: params.sync !== 'no', original: params.original || '' });
            } else {
                // the older form .vars a:1 method:Adam: numbers, and texts (now quoted expressions)
                project.vars = project.vars || {};
                for (const [k, v] of Object.entries(params)) {
                    const n = Number(v);
                    project.vars[k] = v !== '' && Number.isFinite(n) ? n : `'${String(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
                }
            }
            ctx.container = null;
            return null;
        }
        if (kind === 'definition') {
            // .name = expression (core/variables.js): kept as written, computed when drawing
            project.vars = project.vars || {};
            const v = braceArg.value;
            project.vars[subtype] = v !== '' && /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(v) ? Number(v) : v; // a number: as a number
            ctx.container = null;
            return null;
        }
        if (kind === 'function') {
            ctx.container = null;
            return functionHolder(project, braceArg, lineNo);
        }
        if (readThemeDirective(project, { kind, subtype, braceArg, params, lineNo })) {
            ctx.container = null;
            return null;
        }
        if (docType.directives.includes(kind)) return docType.directive(ctx, { kind, subtype, braceArg, params, lineNo });
        if (docTypeDirectives().includes(kind)) {
            throw new Error(`Line ${lineNo}: .${kind} isn't part of a ${docType.label || docType.name} project`);
        }
        if (!ctx.container) {
            throw new Error(`Line ${lineNo}: .${kind === 'element' ? subtype : `${kind}.${subtype ?? '?'}`} appears before any .${docType.container || 'slide'}`);
        }
        const el = buildElementFromDirective(kind, subtype, params, lineNo);
        ctx.container.elements.push(el);
        return el;
    });
    project.imports = library.imports;
    project.includes = project.includes || [];
    project.macros = finishDefines(library.defines);
    project.layouts = finishLayouts(library.layouts, 'project');
    project.defaults = project.defaults || {};
    project.styles = project.styles || {};
    project.functions = project.functions || {};
    project.varFiles = project.varFiles || [];
    project.vars = project.vars || {};
    if (project.palette === undefined) project.palette = null; // project uses the starter palette
    if (project.markdown === undefined) project.markdown = null; // headings as browsers draw them (2 and 1.5 times)

    docType.finish(project, rawLines);
    project.versions = project.versions || [];
    // a block naming a version (or a value) the project doesn't declare
    checkVersions(project, [...(project.slides || []), ...(project.masters || []), ...((project.site && project.site.items) || [])]);

    // containers' children, nested in the file, hang from them (on:); objects with no position, from the flow
    const containers = [...(project.masters || []), ...(project.slides || [])];
    containers.forEach(s => { s.elements = flattenContainers(s.elements || [], true); });
    normalizeUniqueIds(project);
    containers.forEach(s => (s.elements || []).forEach(el => { if (el._onGlue) { el.on = glueRef(el._onGlue); delete el._onGlue; } }));
    return project;
}

/** Element types that go into the slide's flow when written with no position. */
const placedByFlow = (el) => {
    const lang = elementLang(el.type);
    if (!lang || el.type === 'animation' || (el.type === 'path' && (el.from || el.to))) return false;
    const props = Object.keys(lang.params || {});
    return props.includes('x') && props.includes('y') && el.x === undefined && el.y === undefined;
};

/**
 * A slide's elements as the model keeps them: a container's children
 * (read nested, _children) after it, hanging from it; at the top, an
 * object with no position (and not hanging from a glue) hangs from the
 * slide's flow (core/gl/glue.js FLOW_ROOT).
 */
function flattenContainers(list, top) {
    const out = [];
    list.forEach(el => {
        if (top && !el.on && placedByFlow(el)) el.on = FLOW_ROOT;
        out.push(el);
        if (!Array.isArray(el._children)) return;
        const kids = el._children;
        delete el._children;
        kids.forEach(k => { if (!k.on) k._onGlue = el; });
        out.push(...flattenContainers(kids, false));
    });
    return out;
}

/**
 * Parses a block that may only contain .element directives (a group's
 * body, already unindented one level). `lineOffset` keeps error line
 * numbers relative to the whole file.
 */
export function parseGlElements(text, lineOffset = 0) {
    const elements = [];
    parseBlock(String(text ?? '').split('\n'), lineOffset, ({ kind, subtype, params, lineNo }) => {
        if (kind !== 'element' && kind !== 'macro') {
            throw new Error(`Line ${lineNo}: .${kind} is not allowed inside an element body.`);
        }
        const el = buildElementFromDirective(kind, subtype, params, lineNo);
        elements.push(el);
        return el;
    });
    return elements;
}

/**
 * Parses a macro library file (only .import and .define allowed).
 * Returns { imports: [file], macros: [{ name, width, height, children }] }.
 */
export function parseGlLibrary(text, source = '') {
    const library = { imports: [], defines: [] };
    const theme = {};
    parseBlock(normalizeGlText(text).split('\n'), 0, ({ kind, subtype, braceArg, params, lineNo, raw }) => {
        if (kind === 'function' && !isComponentLine(params, raw)) return functionHolder(theme, braceArg, lineNo);
        if (readThemeDirective(theme, { kind, subtype, braceArg, params, lineNo })) return null;
        const item = handleLibraryDirective(library, { kind, braceArg, params, lineNo, raw });
        if (item === undefined) {
            throw new Error(`Line ${lineNo}: a library holds .import, .palette, .markdown, .defaults, .style, .function, .define and .layout only.`);
        }
        return item;
    });
    const hasTheme = Boolean(theme.palette || theme.styles || theme.defaults || theme.markdown || theme.functions);
    return {
        imports: library.imports, macros: finishDefines(library.defines), layouts: finishLayouts(library.layouts, source),
        // its theme (a shared look for several files): under the project's own (core/theme.js)
        theme: hasTheme ? { palette: theme.palette || null, styles: theme.styles || {}, defaults: theme.defaults || {}, ...(theme.markdown ? { markdown: theme.markdown } : {}), ...(theme.functions ? { functions: theme.functions } : {}) } : null,
    };
}

/**
 * The theme's lines, in a project file or a library: .palette,
 * .style.<type> {name}, .defaults.<type>, read into `target`'s palette,
 * styles and defaults. True when the line was one of them.
 */
function readThemeDirective(target, { kind, subtype, braceArg, params, lineNo }) {
    const typedParams = () => {
        const spec = getElementGlSpec(subtype);
        const typed = {};
        for (const [k, v] of Object.entries(params)) {
            const n = Number(v);
            typed[k] = spec.numericProps.has(k) && Number.isFinite(n) ? n : v;
        }
        return typed;
    };
    if (kind === 'palette') {
        target.palette = Object.entries(params).map(([name, color]) => ({ name, color }));
        return true;
    }
    if (kind === 'markdown') {
        target.markdown = { ...(target.markdown || {}), ...readMarkdownStyle(params, lineNo) };
        return true;
    }
    if (kind === 'style') {
        if (!subtype || !braceArg.value) {
            throw new Error(`Line ${lineNo}: .style needs a type and a name, e.g. .style.text {title} fontSize:60`);
        }
        target.styles = target.styles || {};
        target.styles[subtype] = { ...(target.styles[subtype] || {}), [braceArg.value]: typedParams() };
        return true;
    }
    if (kind === 'flow') {
        // the slide's flow (docs/flow.md): kept with the defaults, as .defaults of "flow"
        const typed = Object.fromEntries(Object.entries(params).map(([k, v]) => [k, k !== 'padding' && v !== '' && Number.isFinite(Number(v)) ? Number(v) : v]));
        target.defaults = { ...(target.defaults || {}), flow: { ...((target.defaults || {}).flow || {}), ...typed } };
        return true;
    }
    if (kind === 'defaults') {
        if (!subtype) throw new Error(`Line ${lineNo}: .defaults needs an element type, e.g. .defaults.text`);
        target.defaults = { ...(target.defaults || {}), [subtype]: { ...((target.defaults || {})[subtype] || {}), ...typedParams() } };
        return true;
    }
    return false;
}

/** A .markdown line's settings, checked: h1…h6 (times the text's size), color. */
function readMarkdownStyle(params, lineNo) {
    const out = {};
    for (const [k, v] of Object.entries(params)) {
        if (/^h[1-6]$/.test(k)) {
            const n = Number(v);
            if (!(n > 0)) throw new Error(`Line ${lineNo}: .markdown ${k}: is a size, times the text's font size (e.g. ${k}:1.5)`);
            out[k] = n;
        } else if (k === 'color') out.color = String(v);
        else throw new Error(`Line ${lineNo}: .markdown takes h1 … h6 (sizes, times the text's font size) and color, not ${k}`);
    }
    return out;
}

/** The theme's lines of `source` ({ palette, styles, defaults, markdown }), as read by readThemeDirective. */
function themeLines({ palette = null, styles = {}, defaults = {}, markdown = null, functions = {} } = {}, { palettePart = true, rest = true } = {}) {
    const lines = [];
    // Theme colors, e.g. .palette primary:#1d4ed8 accent:#f59e0b
    if (palettePart && Array.isArray(palette) && palette.length) {
        lines.push(`.palette ${formatGlParams(Object.fromEntries(palette.map(p => [p.name, p.color])))}`);
    }
    if (!rest) return lines;
    // Headings in Markdown, e.g. .markdown h1:1.6 h2:1.3 color:@primary
    if (markdown && Object.keys(markdown).length) lines.push(`.markdown ${formatGlParams(markdown)}`);
    // Style defaults, e.g. .defaults.text fontFamily:"EB Garamond"
    Object.keys(defaults || {}).sort().forEach(type => {
        const params = formatGlParams(defaults[type] || {});
        // the slide's flow: its own line
        if (params) lines.push(type === 'flow' ? `.flow ${params}` : `.defaults.${type} ${params}`);
    });
    // Named styles, e.g. .style.text {title} fontSize:64
    Object.keys(styles || {}).sort().forEach(type => {
        Object.entries(styles[type] || {}).forEach(([name, values]) => {
            const params = formatGlParams(values || {});
            lines.push(`.style.${type} {${encodeBraceArg(name)}}${params ? ' ' + params : ''}`);
        });
    });
    // Functions, e.g. .function {highlight} + "body:" + .style fontColor:@accent {.body}
    Object.entries(functions || {}).forEach(([name, fn]) => {
        lines.push(`.function {${encodeBraceArg(name)}}`);
        lines.push(`${BODY_INDENT}${functionParamLine(fn)}:`);
        if (fn.body) lines.push(fn.body.split('\n').map(indentBodyLine).join('\n'));
    });
    return lines;
}

export const FUNCTION_NAME_RE = /^[A-Za-z][\w-]*$/;
// a parameter: name, name=default (quoted if it has spaces), name? (optional: empty when not given)
const PARAM_TOKEN = String.raw`[A-Za-z_]\w*(?:\?|=(?:"(?:[^"\\\n]|\\.)*"|[^\s"]+))?`;
const FUNCTION_PARAMS_RE = new RegExp(String.raw`^[ \t]*((?:${PARAM_TOKEN}[ \t]+)*${PARAM_TOKEN})?[ \t]*:$`);

/** A function's text read: its first line the parameters ("a b=2 c?:", ":" for none), then its body. */
export function readFunctionText(text) {
    const lines = String(text ?? '').split('\n');
    while (lines.length && !lines[0].trim()) lines.shift();
    const head = lines.length ? FUNCTION_PARAMS_RE.exec(lines[0]) : null;
    if (head) lines.shift();
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    const params = [];
    const defaults = {};
    for (const m of ((head && head[1]) || '').matchAll(new RegExp(PARAM_TOKEN, 'g'))) {
        const [, name, mark, value] = /^([A-Za-z_]\w*)(\?|=([\s\S]*))?$/.exec(m[0]);
        params.push(name);
        if (mark === '?') defaults[name] = '';
        else if (mark) defaults[name] = value.startsWith('"') ? value.slice(1, -1).replace(/\\(.)/g, '$1') : value;
    }
    return { params, ...(Object.keys(defaults).length ? { defaults } : {}), body: lines.join('\n') };
}

/** A function's parameter line, without its ':' ("title color=#e0f2fe note?"). */
export function functionParamLine(fn) {
    const d = fn.defaults || {};
    return (fn.params || []).map(p => (!(p in d) ? p : d[p] === '' ? `${p}?` : `${p}=${/[\s"]/.test(d[p]) || d[p].endsWith(':') ? `"${d[p].replace(/["\\]/g, '\\$&')}"` : d[p]}`)).join(' ');
}

/** A .function block: its indented text read when it ends (into target.functions). */
function functionHolder(target, braceArg, lineNo) {
    const name = braceArg.value || '';
    if (!FUNCTION_NAME_RE.test(name)) {
        throw new Error(`Line ${lineNo}: .function needs a name of letters, digits, - or _, e.g. .function {highlight}`);
    }
    target.functions = target.functions || {};
    if (target.functions[name]) throw new Error(`Line ${lineNo}: .function {${name}} is declared twice`);
    target.functions[name] = { params: [], body: '' };
    return bodyText((text) => { target.functions[name] = readFunctionText(text); });
}

/**
 * .import / .define handling shared by project files and libraries.
 * Returns undefined for other directives, null for .import, and for
 * .define a holder whose indented body is parsed like a group's.
 */
const LAYOUT_TYPE = '__layout';
// laid-out elements that keep their proportions (core/layouts.js)
const LAYOUT_RATIO_TYPES = new Set(['figure', 'plot', 'shape', 'path', 'macro', 'group']);

/** A .layout block: its body (.glue lines) read when it ends (core/layouts.js). */
function layoutHolder(library, braceArg, params, lineNo) {
    if (!/^[A-Za-z][\w-]*$/.test(braceArg.value || '')) {
        throw new Error(`Line ${lineNo}: .layout needs a name of letters, digits, - or _, e.g. .layout {text-figure}`);
    }
    const holder = { type: LAYOUT_TYPE, name: braceArg.value, params, body: '' };
    (library.layouts || (library.layouts = [])).push(holder);
    return holder;
}

/** One line's {brace argument} and key:value parameters (a .glue line, for core/layouts.js). */
export function parseGlParamLine(rest) {
    const braceArg = extractBraceArg(rest);
    return { braceArg: braceArg.value, params: parseParams(rest.slice(braceArg.rawLength)) };
}

function finishLayouts(holders, source) {
    return (holders || []).flatMap(h => {
        const head = `.layout {${h.name}} ${Object.entries(h.params).map(([k, v]) => `${k}:${encodeParamValue(v)}`).join(' ')}`;
        return parseLayouts(`${head}\n${h.body}`, source, parseGlParamLine);
    });
}

function handleLibraryDirective(library, { kind, braceArg, params, lineNo, raw = '' }) {
    if (kind === 'layout') return layoutHolder(library, braceArg, params, lineNo);
    if (kind === 'import') {
        if (!braceArg.value) throw new Error(`Line ${lineNo}: .import needs a file name, e.g. .import {macros.gl}`);
        library.imports.push(braceArg.value);
        return null;
    }
    if (kind === 'function' && isComponentLine(params, raw)) {
        // a component: .function {card} width:600 height:400, its parameter line, then its elements;
        // .function {talk} flow: its elements laid out by flow, as wide as it is given (docs/flow.md)
        const name = braceArg.value || '';
        if (!/^[A-Za-z][\w-]*$/.test(name)) {
            throw new Error(`Line ${lineNo}: .function needs a name of letters, digits, - or _, e.g. .function {card} width:600 height:400`);
        }
        if (library.defines.some(d => d.name === name)) throw new Error(`Line ${lineNo}: .function {${name}} is declared twice`);
        const entry = { holder: { type: 'group', children: [] }, name, width: Number(params.width) || 0, height: Number(params.height) || 0 };
        if (isFlowLine(raw)) {
            entry.flow = true;
            if (params.gap !== undefined && params.gap !== '') entry.gap = Number(params.gap) || 0;
            if (params.padding !== undefined && params.padding !== '') entry.padding = String(params.padding);
        }
        library.defines.push(entry);
        return bodyText((text) => {
            const fn = readFunctionText(text);
            entry.params = fn.params;
            if (fn.defaults) entry.defaults = fn.defaults;
            entry.holder.children = fn.body.trim() ? parseGlElements(fn.body, lineNo) : [];
            if (entry.flow) entry.holder.children = flowParts(entry.holder.children);
        });
    }
    if (kind === 'define') {
        if (!/^[A-Za-z][\w-]*$/.test(braceArg.value || '')) {
            throw new Error(`Line ${lineNo}: .define needs a name of letters, digits, - or _, e.g. .define {card}`);
        }
        const holder = { type: 'group', children: [] };
        library.defines.push({
            holder,
            name: braceArg.value,
            width: Number(params.width) || 0,
            height: Number(params.height) || 0,
        });
        return holder;
    }
    return undefined;
}

function finishDefines(defines) {
    return defines.map(({ holder, name, width, height, params, defaults, flow, gap, padding }) => ({
        name,
        width: width || 100,
        height: height || 100,
        ...(flow ? { flow: true, ...(gap !== undefined ? { gap } : {}), ...(padding !== undefined ? { padding } : {}) } : {}),
        ...(params && params.length ? { params } : {}),
        ...(defaults ? { defaults } : {}),
        children: holder.children,
    }));
}

/** A .function line with a frame (width:, height:) or flow: a component of elements, not a function for words. */
function isComponentLine(params, raw = '') {
    return params.width !== undefined || params.height !== undefined || isFlowLine(raw);
}

/** .function {talk} flow: the word flow on the line. */
const isFlowLine = (raw) => /(^|\s)flow(?=\s|$)/.test(String(raw || ''));

/**
 * A flowing component's parts as the model keeps them: flat, a container's
 * parts hanging from it by its name (one made up when it has none, not
 * written), the others with no position in its flow.
 */
function flowParts(children) {
    const used = new Set(children.map(c => c.name).filter(Boolean));
    const nameIt = (el) => {
        if (el.type !== 'glue' || el.name) return;
        const base = el.wrap === 'yes' ? 'grid' : el.dir === 'right' ? 'row' : 'column';
        let n = 1;
        while (used.has(n === 1 ? base : `${base}${n}`)) n++;
        el.name = n === 1 ? base : `${base}${n}`;
        el._autoName = true;
        used.add(el.name);
    };
    const visit = (list) => list.forEach(el => { nameIt(el); if (Array.isArray(el._children)) visit(el._children); });
    visit(children);
    const flat = flattenContainers(children, true);
    flat.forEach(el => { if (el._onGlue) { el.on = el._onGlue.name; delete el._onGlue; } });
    return flat;
}

function buildElementFromDirective(kind, subtype, params, lineNo) {
    if (!subtype) {
        throw new Error(`Line ${lineNo}: Missing ${kind === 'macro' ? 'macro name' : 'element subtype'} on .${kind} directive.`);
    }
    if (kind === 'macro') {
        const el = buildElement('macro', params);
        el.ref = subtype;
        return el;
    }
    return buildElement(subtype, params);
}

/** Directive match for a line, but only at column 0 (indented = body). */
function matchTopLevelDirective(line) {
    if (/^[ \t]/.test(line)) return null;
    const clean = line.replace(/^\p{Cf}+/u, '');
    const m = clean.match(DIRECTIVE_RE());
    if (m) return m;
    // any other .name: a component placed (.card id:21 … as .macro.card id:21 …), its definition
    // perhaps in a library read later (none: a placeholder, core/macros.js)
    const other = /^\.([A-Za-z][\w-]*)(?=\s|$)/.exec(clean);
    return other && !DEFINITION_RE.test(clean) ? Object.assign([other[0], 'macro', other[1]], { index: 0 }) : null;
}

/**
 * Shared line loop: column-0 directives go to `onDirective`, which
 * returns the element that owns the following indented body lines
 * (or null). Body lines are unindented one level and handed to the
 * element's parseBody / body property when the block ends.
 */
function parseBlock(rawLines, lineOffset, onDirective) {
    let currentElement = null;
    let bodyLines = null;
    let bodyStartLine = 0;

    for (let i = 0; i < rawLines.length; i++) {
        const lineNo = i + 1 + lineOffset;
        const line = rawLines[i].replace(/\s+$/, '');
        const trimmedStart = line.replace(/^[\s\p{Cf}]+/u, '');

        if (!currentElement && trimmedStart.startsWith('#')) continue;

        // .name = expression (a variable); tab-indented lines after it continue it
        const def = !currentElement || !/^\s/.test(line) ? DEFINITION_RE.exec(line) : null;
        if (def && !/^\s/.test(line)) {
            flushBody(currentElement, bodyLines, bodyStartLine);
            let expr = def[2];
            for (;;) {
                // blank lines inside it are kept when an indented line follows them
                let j = i + 1;
                while (j < rawLines.length && !rawLines[j].trim()) j++;
                if (!(j < rawLines.length && /^\t/.test(rawLines[j]))) break;
                for (i += 1; i < j; i++) expr += '\n';
                expr += `\n${rawLines[i].replace(/^\t/, '').replace(/\s+$/, '')}`;
            }
            onDirective({ kind: 'definition', subtype: def[1], braceArg: { value: expr.trim(), rawLength: 0 }, params: {}, lineNo });
            currentElement = null;
            bodyLines = null;
            continue;
        }

        const dirMatch = matchTopLevelDirective(line);
        if (dirMatch) {
            flushBody(currentElement, bodyLines, bodyStartLine);
            const rest = line.replace(/^\p{Cf}+/u, '').slice(dirMatch[0].length);
            const braceArg = extractBraceArg(rest);
            const params = parseParams(rest.slice(braceArg.rawLength));
            let [, kind, subtype] = dirMatch;
            // .column / .row / .grid: a container (a glue as big as its content, docs/flow.md)
            if (CONTAINER_WORDS.includes(kind)) {
                if (subtype) throw new Error(`Line ${lineNo}: .${kind}.${subtype}: a container is .${kind}, with nothing after it`);
                const preset = CONTAINER_DIRECTIVES[kind];
                Object.assign(params, { size: params.size || 'content', ...preset, ...(kind === 'grid' ? { dir: params.dir || 'right' } : {}) });
                kind = 'element';
                subtype = 'glue';
            }
            // .text …: an element written by its type alone, read as .element.text …
            if (!LANGUAGE_DIRECTIVES.includes(kind) && shortElementTypes().includes(kind)) {
                if (subtype) throw new Error(`Line ${lineNo}: .${kind}.${subtype}: an element is .${kind} (or .element.${kind}), with nothing after it`);
                subtype = kind;
                kind = 'element';
            }
            currentElement = onDirective({ kind, subtype, braceArg, params, lineNo, raw: rest.slice(braceArg.rawLength) });
            bodyLines = currentElement ? [] : null;
            bodyStartLine = lineNo; // body lines start after this one
            continue;
        }

        if (line.trim() === '') {
            if (currentElement && bodyLines !== null && hasMoreBodyLines(rawLines, i + 1)) {
                bodyLines.push('');
            }
            continue;
        }

        if (!currentElement) {
            throw new Error(`Line ${lineNo}: Unexpected content before any element: "${line.slice(0, 60)}"`);
        }
        bodyLines.push(unindentBodyLine(line));
    }

    flushBody(currentElement, bodyLines, bodyStartLine);
}

function hasMoreBodyLines(rawLines, startIndex) {
    for (let j = startIndex; j < rawLines.length; j++) {
        const candidate = rawLines[j].replace(/\s+$/, '');
        if (candidate.trim() === '') continue;
        return !matchTopLevelDirective(candidate) && !DEFINITION_RE.test(candidate);
    }
    return false;
}

function flushBody(element, bodyLines, bodyStartLine = 0) {
    if (!element || !bodyLines) return;
    if (element.type === LAYOUT_TYPE) { element.body = bodyLines.join('\n'); return; }
    if (element.type === BODY_TEXT) { element.set(bodyLines.join('\n')); return; }
    // what differs in each version: ::name:value blocks under its own text (core/gl/versions.js)
    if (bodyLines.some(l => BLOCK_RE.test(l) || /^\\::/.test(l))) {
        const spec0 = getElementGlSpec(element.type);
        const typed = (rest) => {
            const raw = parseParams(rest);
            const out = {};
            for (const [k, v] of Object.entries(raw)) {
                const n = Number(v);
                out[k] = spec0.numericProps.has(k) && v !== '' && Number.isFinite(n) ? n : v;
            }
            return out;
        };
        const { base, versions } = splitVersionBlocks(bodyLines, bodyStartLine + 1, typed);
        bodyLines = base;
        if (versions.length) element.versions = versions;
    }
    let leading = 0;
    while (bodyLines.length && bodyLines[0] === '') {
        bodyLines.shift();
        leading++;
    }
    while (bodyLines.length && bodyLines[bodyLines.length - 1] === '') bodyLines.pop();

    const spec = getElementGlSpec(element.type);
    const joined = bodyLines.join('\n');

    if (spec.parseBody) {
        spec.parseBody(joined, element, { lineOffset: bodyStartLine + leading });
    } else if (spec.body) {
        element[spec.body] = joined;
    }
}

function extractBraceArg(rest) {
    rest = rest.replace(/^\s+/, '');
    if (!rest.startsWith('{')) return {value: '', rawLength: 0};
    let depth = 0;
    for (let i = 0; i < rest.length; i++) {
        const ch = rest[i];
        if (ch === '\\') {
            i++;
            continue;
        }
        if (ch === '{') depth++;
        else if (ch === '}') {
            depth--;
            if (depth === 0) {
                return {value: decodeBraceArg(rest.slice(1, i)), rawLength: i + 1};
            }
        }
    }
    throw new Error('Unterminated {argument} in directive line.');
}

function applyProjectParams(project, name, params) {
    if (name) project.name = name;
    // the Gluon format's edition: glversion (version: in older files)
    const edition = params.glversion !== undefined ? params.glversion : params.version;
    if (edition) project.version = Number(edition) || GL_FORMAT_VERSION;
    if (params.width) project.slideWidth = Number(params.width) || 1920;
    if (params.height) project.slideHeight = Number(params.height) || 1080;
    if (params.grid !== undefined) project.gridSize = Number(params.grid) || 0;
    if (params.darkmode !== undefined) project.isDarkMode = params.darkmode === 'yes';
    if (params.citestyle !== undefined) project.citestyle = params.citestyle === 'authoryear' ? 'authoryear' : 'numeric';
    if (params.nextid) project.nextId = Math.max(1, Number(params.nextid) || 1);
    PROJECT_TEXT_PARAMS.forEach(k => { if (params[k]) project[k] = params[k]; });
    if (params[EQUATIONS_PARAM] === 'text') project.equations = 'text';
    if (params[POWERED_BY_PARAM] === 'yes') project.poweredBy = true;
}

function buildElement(type, params) {
    const rawId = params.id !== undefined && params.id !== '' ? Number(params.id) : NaN;
    const el = {type, id: Number.isFinite(rawId) ? rawId : null};
    if (params.name) el.name = params.name;
    if (params.style) el.style = params.style;
    const step = Math.round(Number(params.step));
    if (step > 1) el.step = step;
    const until = Math.round(Number(params.until));
    if (until >= Math.max(1, step || 1)) el.until = until;
    if (params.locked === 'yes') el.locked = 'yes';
    if (params.link) el.link = String(params.link); // core/links.js
    if (params.on) el.on = params.on; // hangs from a glue (core/layouts.js)
    // laid out (no position, hanging from a glue, or a container): a width / height written is its own, kept
    const laid = (params.x === undefined && params.y === undefined) || params.on !== undefined || (type === 'glue' && params.size === 'content');
    const ownW = laid && params.width !== undefined && params.width !== '';
    const ownH = laid && params.height !== undefined && params.height !== '';
    if (ownW || ownH) el.ownSize = ownW && ownH ? 'both' : ownW ? 'width' : 'height';
    if (Number(params.ratio) > 0) el.ratio = Number(params.ratio); // its proportions, laid out
    // "=…": a formula of the variables (core/bindings.js); its value comes when drawing
    const isFormula = (v) => typeof v === 'string' && v.trim().startsWith('=');
    const keepFormula = (key, raw) => { el.formulas = { ...(el.formulas || {}), [key]: raw.trim().slice(1).trim() }; };
    if (isFormula(params.rotate)) keepFormula('rotate', params.rotate);
    else {
        const rotate = Number(params.rotate);
        if (rotate && Number.isFinite(rotate)) el.rotate = rotate;
    }
    if (isFormula(params.opacity)) keepFormula('opacity', params.opacity);
    else if (params.opacity !== undefined && Number.isFinite(Number(params.opacity))) el.opacity = Math.max(0, Math.min(1, Number(params.opacity)));
    if (isFormula(params.visible)) keepFormula('visible', params.visible);
    const spec = getElementGlSpec(type);

    const keysToRead = spec.registered ? spec.props : Object.keys(params).filter(k => !['id', 'name', 'style', 'step', 'until', 'locked', 'rotate', 'opacity', 'visible', 'link'].includes(k));
    keysToRead.forEach(key => {
        if (params[key] === undefined) return;
        const raw = params[key];
        if (spec.numericProps.has(key) && isFormula(raw)) {
            keepFormula(key, raw);
            el[key] = 0;
        } else if (COLOR_FORMULA_KEYS.includes(key) && isFormula(raw)) {
            keepFormula(key, raw); // a colour given by a formula (core/bindings.js): its value comes when drawing
        } else if (spec.numericProps.has(key)) {
            const num = Number(raw);
            // not a number: 0 (a size stays NaN: the type's default size is given it on loading, core/state.js repairGeometry)
            el[key] = Number.isFinite(num) ? num : (key === 'width' || key === 'height' ? NaN : 0);
        } else {
            el[key] = raw;
        }
    });
    // a slider's or number box's increment was step: before increment: (it read as both that and the
    // click it appears at): a file without increment: means the increment
    if (spec.registered && spec.props.includes('increment') && params.increment === undefined && params.step !== undefined) {
        el.increment = Number(params.step) || 0;
        delete el.step;
    }
    // its other settings (a component's arguments: title:Results), kept as they are
    if (spec.args) {
        const head = new Set(['id', 'name', 'style', 'step', 'until', 'locked', 'rotate', 'opacity', 'visible', 'link', 'on', 'ratio', 'ownSize', ...spec.props]);
        const rest = Object.fromEntries(Object.entries(params).filter(([k]) => !head.has(k)));
        if (Object.keys(rest).length) el[spec.args] = rest;
    }
    if (type === 'glue' && !el.size) el.size = 'fixed'; // a .glue line (older files): a fixed box
    if (spec.afterParse) spec.afterParse(el);
    return el;
}

export function looksLikeGl(content) {
    const lines = normalizeGlText(content).split('\n');
    for (const line of lines) {
        const t = line.trim();
        if (t === '' || t.startsWith('#')) continue;
        return !t.startsWith('{') && DIRECTIVE_RE().test(t);
    }
    return false;
}
// the built-in layouts, read with this file's parameter reader
