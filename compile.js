// ============================================================
// compile.js — A project to HTML without the editor: what
// compile.html runs for `gluonslides build` (backend/build.py). It loads
// only the model (core/), the elements' languages and drawing
// (elements/drawing.js) and the export: the project is built as an
// object (core/project.js), drawn and exported, as File > Export HTML
// exports it in the app.
// ============================================================

// the model first, as main.js does (its modules import each other: state.js starts them)
import { pyApi } from './core/state.js';
import './types/index.js'; // the document types (.project … type:slides)
import './elements/drawing.js';
import { loadLayoutLibraries } from './core/layouts.js';
import { loadProject, projectFromText } from './core/project.js';
import { checkLinks } from './core/links.js';
import { undeclaredInMacros } from './core/gl/versions.js';
import { docExport } from './export/doctypes.js';
import './types/exports.js'; // how each document type is exported (export/doctypes.js)
import { buildBundle } from './export/bundle.js';
import { resolveLinkPath } from './core/links.js';
import { whenDataLoaded } from './core/plotData.js';
import { installFontFaces, fontExportWarning } from './core/fonts.js';
import { missingCitationKeys } from './core/citations.js';
import { getExportHtmlString } from './export/html.js';
import { takeUntrusted } from './core/untrusted.js';

/** The page's fonts loaded (built-in, the project's, KaTeX's): text is measured as it will show. */
async function fontsLoaded() {
    if (!document.fonts) return;
    await Promise.all([...document.fonts].map(f => f.load().catch(() => null)));
    await document.fonts.ready;
}

/** Ready to export: its fonts loaded, its plots' data files read (drawn once to start reading them). */
async function prepareForExport(p, options = {}) {
    installFontFaces(p);
    await fontsLoaded();
    await getExportHtmlString(options, p);
    await whenDataLoaded();
}

/**
 * The project in .gl file `path` as one HTML file: { html, warnings },
 * with every file it links to (a site: its pages; export/bundle.js).
 * `files`: a folder of files instead: this file alone (a site: its pages
 * in one folder, { folder, files: [{ file, path, html }], warnings }).
 * `api`: the app's file API (window.pywebview.api; the build's bridge).
 */
export async function compileProject(path, api = pyApi(), options = {}, { files = false } = {}) {
    await loadLayoutLibraries(api); // the app's layouts and the user's
    // linked figures, tables and data files follow their originals first, as in the app
    const p = await loadProject(path, api, { refresh: true });
    if (files && docExport(p.docType).folder) return compileFolder(p, api); // a site: all its pages in a folder
    if (!files) {
        const here = resolveLinkPath('', path);
        const bundle = await buildBundle(p, {
            load: (file) => (file === here ? p : loadProject(file, api, { refresh: true })),
            prepare: (q) => prepareForExport(q, options),
            exportOptions: options,
        });
        const warnings = [...bundle.warnings];
        const fonts = fontExportWarning();
        if (fonts) warnings.push(`fonts: ${fonts}`);
        const missing = missingCitationKeys(p);
        if (missing.length) warnings.push(`citations not in the bibliography: ${missing.join(', ')}`);
        return { html: bundle.html, warnings, bundled: bundle.files.length, holds: bundle.files.map(f => f.file) };
    }
    await prepareForExport(p, options);
    const html = await getExportHtmlString(options, p);
    const warnings = [];
    const fonts = fontExportWarning();
    if (fonts) warnings.push(`fonts: ${fonts}`);
    const missing = missingCitationKeys(p);
    if (missing.length) warnings.push(`citations not in the bibliography: ${missing.join(', ')}`);
    // links to files that aren't there, to places no object is named (core/links.js)
    const broken = await checkLinks(p, {
        readFile: (file) => readFileWith(api, file),
        parse: (text, file) => projectFromText(text, { path: file }),
    });
    broken.forEach(w => warnings.push(`link: ${w}`));
    undeclaredInMacros(p).forEach(f => warnings.push(`versions: ${f.source}, macro ${f.macro}: ::${f.name}:${f.value} — the file declares no ${f.missing === 'version' ? `version “${f.name}”` : `value “${f.value}” of ${f.name}`}`));
    return { html, warnings };
}

/** A text file's content through the file API (null: not there). */
async function readFileWith(api, file) {
    const cut = file.lastIndexOf('/');
    try {
        const res = await api.load_text_file(file.slice(0, cut) || '/', file.slice(cut + 1));
        return res && res.success ? res.content : null;
    } catch (e) { return null; }
}

/** A type exported as a folder of files (a site: its pages, with its menu): { folder, files: [{ file, path, html }], warnings }. */
async function compileFolder(project, api) {
    const { folder, files, warnings } = await docExport(project.docType).folder(project, {
        load: (path) => loadProject(path, api, { refresh: true }),
        prepare: (p) => prepareForExport(p),
        readFile: (file) => readFileWith(api, file),
        parse: (text, file) => projectFromText(text, { path: file }),
    });
    const fonts = fontExportWarning();
    if (fonts) warnings.push(`fonts: ${fonts}`);
    return { folder, files, warnings };
}

// Started by the build (window.__gluonBuild, ui/headless-bridge.js): compile its project and post the result.
const build = window.__gluonBuild;
if (build) {
    compileProject(build.path, pyApi(), {}, { files: Boolean(build.files) })
        .then(result => {
            // originals outside the project not followed (backend/sandbox.py): said, the copies used
            const outside = takeUntrusted();
            if (outside.length) {
                result.warnings = [...(result.warnings || []), `not followed, outside the project's folder (open the project in the app and allow them, or build with --trust-originals): ${outside.join(', ')}`];
            }
            return build.post('/__build/result', result);
        })
        .catch(e => build.post('/__build/error', (e && e.stack) || String(e)));
}
