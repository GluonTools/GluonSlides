// ============================================================
// core/project.js — A project as an object of its own: what the app
// keeps in `state` for the open project (core/state.js), built from a
// .gl file and the files beside it, without opening it. Drawing and
// exporting take such an object (their last parameter, `p`), so a
// project can be compiled while another is open, or with no editor at
// all (`gluonslides build`).
// ============================================================

import { pyApi, applyProjectData, parseProjectContent, parseTexMacros, DEFAULT_TEX_MACROS, forEachElementDeep, newProjectData } from './state.js';
import { serializeGl } from './gl/glformat.js';
import { parseBibtex } from './citations.js';
import { MD_IMAGE_RE, markdownTexts } from './draw.js';
import { loadImportedLibraries } from './macros.js';
import { syncVarFiles } from './variables.js';
import { projectFontFiles } from './fonts.js';
import { refreshLinkedFigures, refreshLinkedTables } from './linkedFiles.js';
import { refreshDataFiles } from './plotData.js';

/** A fresh, empty project (what resetProjectState gives the open one). */
export function emptyProject({ name = 'Untitled Project', path = null, folder = null } = {}) {
    const p = {
        projectName: name,
        projectPath: path,
        projectFolder: folder,
        nextId: 1,
        macros: {},
        layouts: [],
        imports: [],
        includes: [],
        defaults: {},
        styles: {},
        palette: null,
        markdown: null,
        versions: [],
        varFiles: [],
        vars: {},
        _loadedLibraries: {},
        _libraryImports: {},
        rawTexMacros: DEFAULT_TEX_MACROS,
        projectMacros: parseTexMacros(DEFAULT_TEX_MACROS),
        rawBib: '',
        bibEntries: {},
        _citationOrder: [],
        // what a compile is given besides the files' text
        images: new Map(),   // path -> URL (figures, Markdown images)
        fontFaces: [],       // the project's fonts/ (core/fonts.js)
    };
    applyProjectData({ slides: [], isDarkMode: false, citestyle: 'numeric', nextId: 1 }, p);
    return p;
}

/** A project from the text of its .gl file (or legacy JSON). Throws on invalid content. */
export function projectFromText(content, { path = null, folder = null } = {}) {
    const data = parseProjectContent(content);
    if (!data.name && !data.projectName) data.name = 'Untitled Project';
    const p = emptyProject({ path, folder: folder ?? (path ? path.replace(/[/\\][^/\\]+$/, '') : null) });
    applyProjectData(data, p);
    return p;
}

/** The .gl text of a new document of type `docType` (slides, page, site) named `name` (a site's New page / New talk). */
export function newProjectText(docType, name) {
    const p = emptyProject({ name });
    applyProjectData(newProjectData(docType, name, { starter: true }), p);
    return serializeGl({ ...p, projectName: name, macros: [], layouts: [] });
}

/** The project images its slides, masters and macros show (figures and Markdown images). */
function imagePaths(p) {
    const paths = new Set();
    const lists = [...(p.slides || []).map(s => s.elements), ...(p.masters || []).map(m => m.elements), ...Object.values(p.macros || {}).map(m => m.children)];
    lists.forEach(list => forEachElementDeep(list || [], el => {
        for (const text of markdownTexts(el)) {
            for (const m of String(text).matchAll(MD_IMAGE_RE)) {
                const path = decodeURIComponent(m[1]);
                if (!/^(data:|https?:|blob:|\/)/i.test(path)) paths.add(path);
            }
        }
        if (el.type === 'figure') {
            const key = el.filePath || el.originalPath || '';
            if (typeof el.src === 'string' && el.src) { if (key) p.images.set(key, el.src); delete el.src; }
            if (key) paths.add(key);
        }
    }));
    return [...paths].filter(path => !p.images.has(path));
}

/**
 * Linked files follow their originals, as in the app while the editor is
 * open: figures set to follow theirs and tables copied again when their
 * original changed (and the tables' cells read again), every plot data
 * file too. The copies in the project's folder are updated.
 */
export async function refreshLinkedFiles(p, api = pyApi()) {
    const figures = await refreshLinkedFigures(p, api);
    figures.forEach(u => p.images.set(u.filePath, u.data_uri));
    await refreshLinkedTables(p, api);
    await refreshDataFiles(p, { all: true });
}

/**
 * Reads the files a project uses besides its .gl (with the app's file
 * API): macros.tex, bibliography.bib, imported libraries, variable
 * files (from their originals when those changed), fonts and images.
 * With `refresh`, linked figures, tables and data files follow their
 * originals first (refreshLinkedFiles). Data files for plots are read as
 * they are drawn (core/plotData.js whenDataLoaded).
 */
export async function loadProjectFiles(p, api = pyApi(), { refresh = false } = {}) {
    const folder = p.projectFolder;
    const text = async (file) => {
        if (!api || !folder) return null;
        const res = await api.load_text_file(folder, file).catch(() => null);
        return res && res.success ? res.content : null;
    };
    p.rawTexMacros = (await text('macros.tex')) ?? DEFAULT_TEX_MACROS;
    p.projectMacros = parseTexMacros(p.rawTexMacros);
    p.rawBib = (await text('bibliography.bib')) ?? '';
    p.bibEntries = parseBibtex(p.rawBib);
    p._citationOrder = [];
    await loadImportedLibraries(p);
    await syncVarFiles({ force: true, project: p });
    if (refresh) await refreshLinkedFiles(p, api);
    p.fontFaces = await projectFontFiles(folder);
    await Promise.all(imagePaths(p).map(async (path) => {
        const res = api && typeof api.load_figure_data_uri === 'function'
            ? await api.load_figure_data_uri(folder || '', path).catch(() => null)
            : null;
        p.images.set(path, res && res.success && res.data_uri ? res.data_uri : path);
    }));
    return p;
}

/** The project in .gl file `path`, with its files (the app's file API; options: loadProjectFiles'). */
export async function loadProject(path, api = pyApi(), options = {}) {
    const res = await api.load_project_at(path);
    if (!res || !res.success) throw new Error(`could not open ${path}: ${res ? res.error : 'no answer'}`);
    return loadProjectFiles(projectFromText(res.content, { path }), api, options);
}
