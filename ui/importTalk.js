// ============================================================
// ui/importTalk.js — "Import talk…": a Beamer .tex, a Slidev slides.md (or a
// .zip of either), a Quarkdown .qd, a PowerPoint .pptx, a Keynote .key or a PDF becomes a new project.
// Files can be chosen (several at once: a talk split over many files),
// a folder, or dropped on the dialog; a compiled PDF among them (or next
// to the main file) is used to check the layout (groundtruth.py).
//
// The backend (backend/importers/) converts the file, copies figures into
// the new project folder and returns slides and elements; this module
// builds the project from them, writes the .gl, macros.tex and
// bibliography.bib, and opens it like any other project.
// ============================================================

import { moveBigDrawings } from '../core/drawings.js';
import { saveChangedLibraries } from '../core/macros.js';
import { builtinMacroNames } from '../core/builtinMacros.js';
import { state, whenApiReady, ensureIds, serializeProject, resetProjectState, parseTexMacros } from '../core/state.js';
import { openProjectByPath } from './project.js';
import { escapeHtml } from '../core/render.js';
import { formatIcon } from './formatIcons.js';
import { IMPORT_FORMATS, formatOf, formatOfPath, fileName, extOf, withoutExt } from './importFormats.js';
import { registerDropZone } from '../editor/fileDrop.js';
import { progressBar } from './busy.js';
import { prepareTabFor } from './tabs.js';
import { loadPrefs, defaultProjectFolder, rememberProjectFolder, pref, setPref } from '../core/prefs.js';
import { flashSaveIndicator } from '../editor-core/saving.js';
import { fitTextsToInk } from '../core/inkFit.js';
import { findRepeats, applyRepeats, nameProblem } from '../core/factoring.js';

/** import_talk with a progress bar in the dialog (the backend reports how far it is). */
function importWithProgress(api, source, folder, name, options) {
    return withProgress(api, 'Importing', () => api.import_talk(source, folder, name, options));
}

// The import running now: { cancelled } (Cancel in the dialog: its result is not opened but removed).
let running = null;

/** Runs `call` with the dialog's progress bar following the backend's progress (not once cancelled). */
async function withProgress(api, firstStage, call) {
    const status = $('import-status');
    const run = running;
    progressBar(status, { stage: firstStage });
    const poll = setInterval(async () => {
        if (typeof api.import_progress !== 'function' || (run && run.cancelled)) return;
        try {
            const p = await api.import_progress();
            if (p && p.success && p.stage && !(run && run.cancelled)) progressBar(status, p);
        } catch (e) { /* the bar just stays */ }
    }, 250);
    try {
        return await call();
    } finally {
        clearInterval(poll);
    }
}

const $ = (id) => document.getElementById(id);
let chosen = { sources: [], folder: '' };

function baseName(path) {
    return withoutExt(fileName(path)).replace(/[_]+/g, ' ').trim();
}

// a source's usual main file names (main.tex, slides.md…): not a name for the project, its folder's is
const MAIN_NAMES = new Set(IMPORT_FORMATS.flatMap(f => f.main || []));
const roleOf = (p) => formatOf(p)?.role || (extOf(p) ? '' : 'folder');

/** A name for the project: a deck, a zip or a folder, else the main-looking source file, else the first. */
function suggestedName(paths) {
    const pick = paths.find(p => ['deck', 'archive'].includes(roleOf(p))) || paths.find(p => roleOf(p) === 'folder')
        || paths.find(p => roleOf(p) === 'source' && MAIN_NAMES.has(baseName(p).toLowerCase()))
        || paths.find(p => roleOf(p) === 'source') || paths[0];
    const name = baseName(pick);
    return MAIN_NAMES.has(name.toLowerCase()) && pick.split(/[/\\]/).length > 1
        ? fileName(pick.slice(0, pick.length - fileName(pick).length)) || name  // its folder's name
        : name;
}

function setSources(paths) {
    if (imported()) return; // (the talk is imported: the dialog shows what came of it)
    const fresh = paths.filter(p => p && !chosen.sources.includes(p));
    if (!fresh.length) return;
    chosen.sources = [...chosen.sources, ...fresh];
    if (!$('import-name').value.trim()) $('import-name').value = suggestedName(chosen.sources);
    $('import-error').textContent = '';
    refresh();
}

function refresh() {
    const list = $('import-source');
    list.innerHTML = chosen.sources.map((p, i) => `
        <li><span class="import-source-name" title="${escapeHtml(p)}">${formatIcon(formatOfPath(p)) || (/\.\w+$/.test(fileName(p)) ? '📄' : '📁')} <span class="import-source-file">${escapeHtml(fileName(p))}</span></span>
        <button class="import-source-remove" data-remove-source="${i}" title="Remove" aria-label="Remove ${escapeHtml(fileName(p))}">×</button></li>`).join('');
    const exts = chosen.sources.map(extOf);
    const formats = chosen.sources.map(formatOf);
    const roles = chosen.sources.map(roleOf);
    const onlyPdf = roles.length > 0 && roles.every(r => r === 'pdf');
    const source = roles.some(r => ['source', 'archive', 'folder'].includes(r));
    $('import-folder').textContent = chosen.folder || 'No folder selected';
    $('import-pdf-options').hidden = !onlyPdf;
    $('import-use-pdf-row').hidden = !(source || roles.includes('deck'));
    $('import-equations-row').hidden = !formats.some(f => f?.equationPictures);
    // a Keynote or PowerPoint deck alone: its other exports help
    const hasKey = exts.includes('key'), hasPptx = exts.includes('pptx'), hasPdf = exts.includes('pdf');
    const missing = hasKey ? [!hasPptx && 'its .pptx export', !hasPdf && 'its PDF export'].filter(Boolean)
        : hasPptx ? [!hasPdf && 'its PDF export', 'the Keynote .key (if it was made in Keynote)'].filter(Boolean) : [];
    $('import-more-hint').hidden = !missing.length;
    $('import-more-hint').textContent = missing.length ? `Tip: add ${missing.join(' and ')} if you have ${missing.length > 1 ? 'them' : 'it'}: all are used together.` : '';
    // references in the text: every talk but a Beamer one (it cites already)
    $('import-references-row').hidden = !formats.length || formats.every(f => f?.cites);
    const name = $('import-name').value.trim();
    if (!imported()) $('import-go').disabled = Boolean(running) || !(chosen.sources.length && chosen.folder && name);
}

/** "Or try an example": the bundled example talks (backend import_examples), one chosen replaces the files. */
let examples = [];
async function loadExamples(api) {
    const row = $('import-examples-row');
    if (!row || !api || typeof api.import_examples !== 'function') return;
    let res;
    try { res = await api.import_examples(); } catch (e) { res = null; }
    examples = (res && res.success && res.examples) || [];
    row.hidden = !examples.length;
    $('import-example-list').innerHTML = examples.map(x => `<button type="button" class="import-example" data-example="${escapeHtml(x.id)}" title="${escapeHtml(x.label)}">`
        + `${x.paths.map(p => formatIcon(formatOfPath(p), 16)).join('')} <span>${escapeHtml(x.label)}</span></button>`).join('');
}

document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-example]');
    const x = b && examples.find(ex => ex.id === b.dataset.example);
    if (!x || imported()) return;
    chosen.sources = [];
    $('import-name').value = x.name;
    setSources(x.paths);
    document.querySelectorAll('#import-example-list [data-example]').forEach(o => o.classList.toggle('active', o === b));
});

// the ticks changed by hand since the dialog opened (the defaults, coming later, leave them)
const touched = new Set();
document.addEventListener('change', (e) => {
    if (e.target && (e.target.id === 'import-equations' || e.target.id === 'import-references')) touched.add(e.target.id);
});

export function showImportModal() {
    touched.clear();
    loadPrefs().then(async () => {
        // on by default when the component is there (it was downloaded once)
        const api = await whenApiReady(3000);
        loadExamples(api);
        const has = api && typeof api.extras_installed === 'function' ? await api.extras_installed() : null;
        if (!touched.has('import-equations')) $('import-equations').checked = Boolean(pref('importEquations', Boolean(has && has.equations)));
        if (!touched.has('import-references')) $('import-references').checked = Boolean(pref('importReferences', false));
    });
    // Saved where projects were last created or imported (can be changed).
    chosen = { sources: [], folder: defaultProjectFolder() || '' };
    loadPrefs().then(() => {
        if (!chosen.folder && defaultProjectFolder()) {
            chosen.folder = defaultProjectFolder();
            refresh();
        }
    });
    $('import-name').value = '';
    $('import-error').textContent = '';
    $('import-warnings').innerHTML = '';
    $('import-status').textContent = '';
    // the dialog as new (not the "Open project" step of an import left before)
    setImported(null);
    refresh();
    if (running) waitForCancelled();
    $('import-modal').classList.add('show');
}

/** A cancelled import is still finishing in the background: Import waits for it. */
function waitForCancelled() {
    $('import-status').textContent = 'Stopping the previous import…';
    $('import-go').disabled = true;
}

export async function chooseImportSource() {
    const api = await whenApiReady(3000);
    if (!api) return;
    const res = typeof api.select_import_files === 'function' ? await api.select_import_files() : await api.select_import_file();
    if (res && res.success) setSources(res.paths || (res.path ? [res.path] : []));
}

export async function chooseImportSourceFolder() {
    const api = await whenApiReady(3000);
    if (!api || typeof api.select_import_folder !== 'function') return;
    const res = await api.select_import_folder();
    if (res && res.success) setSources(res.paths || []);
}

const importOpen = () => Boolean($('import-modal') && $('import-modal').classList.contains('show'));

// Files dropped on the window while this dialog is open are the talk to import.
registerDropZone(importOpen, (items) => {
    const paths = items.map(it => it.path).filter(Boolean);
    if (!paths.length) {
        $('import-error').textContent = 'Their location is unknown here: use “Choose Files...”.';
        return;
    }
    setSources(paths);
});

document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-remove-source]');
    if (!b || imported()) return;
    chosen.sources.splice(Number(b.dataset.removeSource), 1);
    refresh();
});

export async function chooseImportFolder() {
    const api = await whenApiReady(3000);
    if (!api) return;
    const res = await api.select_folder(chosen.folder || null); // opens where it is now
    if (res && res.success) {
        chosen.folder = res.path;
        refresh();
    }
}

export function onImportNameInput() {
    refresh();
}

/** Builds and saves the project from an import result; returns the .gl path. */
export async function buildImportedProject(api, result, name) {
    const p = result.project;
    resetProjectState({ name, path: result.path, folder: result.folder });
    state.slideWidth = p.width || state.slideWidth;
    state.slideHeight = p.height || state.slideHeight;
    if (p.author) state.author = p.author;
    if (p.date) state.date = p.date;
    if (p.citestyle) state.citestyle = p.citestyle; // references found in the text: cited author-year
    // Masters with nothing on them are dropped (and slides that named them show none).
    const masters = (p.masters || []).filter(m => (m.elements || []).length);
    const names = new Set(masters.map(m => m.name));
    state.masters = masters.map(m => ({ name: m.name, elements: m.elements }));
    state.slides = (p.slides || []).map(s => {
        const slide = { title: s.title || 'Slide', elements: s.elements || [] };
        if (s.section) slide.section = s.section;
        if (s.notes) slide.notes = s.notes;
        if (s.master && s.master !== 'none' && !names.has(s.master)) slide.master = 'none';
        else if (s.master && masters.length && s.master !== masters[0].name) slide.master = s.master;
        else if (s.master === 'none' && masters.length) slide.master = 'none';
        return slide;
    });
    // texts the talk's PDF showed: moved so that their words land where the PDF has them (core/inkFit.js)
    const fitted = await fitTextsToInk(state.slides);
    if (p.groundTruth) p.groundTruth.fitted = fitted;
    ensureIds();
    // big drawings (paths of more than 20 points) go to drawings.gl, each defined once (core/drawings.js)
    const { moved } = moveBigDrawings();
    if (moved) await saveChangedLibraries();
    if (p.macros) await api.save_text_file(result.folder, 'macros.tex', p.macros);
    await api.save_text_file(result.folder, 'bibliography.bib', p.bib || '');
    const saved = await api.save_project_data(result.path, serializeProject());
    if (!saved || !saved.success) throw new Error((saved && saved.error) || 'Could not save the project');
    return result.path;
}

/** One repeat as offered after an import: its name to change, what it stands for, how often. */
function repeatRow(r, i) {
    const places = `${r.count} place${r.count > 1 ? 's' : ''}`;
    const name = `<input class="import-repeat-name" data-repeat-name="${i}" value="${escapeHtml(r.name)}" size="${Math.max(6, r.name.length + 1)}" spellcheck="false" aria-label="Name">`;
    const sample = escapeHtml(String(r.sample).slice(0, 30));
    let what;
    if (r.kind === 'macro') {
        what = `<code>\\${name}{…}</code> for <code>{\\color{${escapeHtml(r.colour)}}…}</code> in equations, a macro in macros.tex`;
    } else if (r.kind === 'style') {
        const settings = Object.entries(r.params).map(([k, v]) => `${k}:${v}`).join(' ');
        what = `<code>.${name} {…}</code>, a text style (${escapeHtml(settings)}), for words such as “${sample}”`;
    } else {
        const params = [r.changing.includes(true) ? 'its words' : '', r.coloured >= 0 ? 'its colour (color:)' : ''].filter(Boolean).join(' and ');
        what = `<code>.${name}</code>, a component: a shape and what's in it (${r.parts - 1} object${r.parts > 2 ? 's' : ''}), ${params} changing${sample ? `, such as “${sample}”` : ''}`;
    }
    return `<li><input type="checkbox" data-repeat="${i}" checked aria-label="Make it the project's own"> <span>${what} — ${places} <span class="import-repeat-problem" data-repeat-problem="${i}"></span></span></li>`;
}

/** True when KaTeX already has the command \name (a macro can't take its name). */
function isTexCommand(name) {
    if (!window.katex) return false;
    try { window.katex.renderToString(`\\${name}`, { throwOnError: true }); return true; } catch (e) { return !/Undefined control sequence/.test(e.message); }
}

/** The names as typed: each ticked one checked (shown next to it); Open project only when all can be. */
function checkRepeatNames(repeats, taken) {
    const box = (i) => document.querySelector(`#import-warnings [data-repeat="${i}"]`);
    const ticked = repeats.filter((_r, i) => box(i)?.checked);
    let ok = true;
    repeats.forEach((r, i) => {
        const field = document.querySelector(`#import-warnings [data-repeat-name="${i}"]`);
        if (field) r.name = field.value.trim();
        const problem = box(i)?.checked ? nameProblem(r, r.name, state, ticked, { macros: taken, names: builtinMacroNames(), isTexCommand }) : '';
        const shown = document.querySelector(`#import-warnings [data-repeat-problem="${i}"]`);
        if (shown) shown.textContent = problem ? `(${problem})` : '';
        field?.classList.toggle('invalid', Boolean(problem));
        if (problem) ok = false;
    });
    $('import-go').disabled = !ok;
    return ok;
}

export async function confirmImport() {
    const api = await whenApiReady(3000);
    if (!api) return;
    const name = $('import-name').value.trim();
    const pdfMode = (document.querySelector('input[name="import-pdf-mode"]:checked') || {}).value || 'editable';
    const usePdf = $('import-use-pdf').checked;
    const equations = !$('import-equations-row').hidden && $('import-equations').checked;
    setPref('importEquations', $('import-equations').checked);
    const lookupReferences = !$('import-references-row').hidden && $('import-references').checked;
    setPref('importReferences', $('import-references').checked);
    const source = chosen.sources.length === 1 ? chosen.sources[0] : chosen.sources;
    $('import-error').textContent = '';
    $('import-status').textContent = 'Importing…';
    $('import-go').disabled = true;
    const run = { cancelled: false };
    running = run;
    // cancelled while it ran: what it made is removed, nothing opened
    const dropCancelled = async (res) => {
        if (res && res.success && res.folder && res.path && typeof api.discard_import === 'function') await api.discard_import(res.folder, res.path);
    };
    try {
        const options = { pdfMode, usePdf, equations, lookupReferences };
        let res = await importWithProgress(api, source, chosen.folder, name, options);
        if (run.cancelled) { await dropCancelled(res); return; }
        // Extra components (PDF reading, equations), downloaded once each: asked first.
        for (let tries = 0; res && !res.success && res.needs_extra && tries < 3; tries++) {
            $('import-status').textContent = '';
            if (!await askDownloadExtra(api, res)) {
                if (res.needs_extra === 'equations') {
                    options.equations = false; // imported without reading the equations
                } else {
                    $('import-error').textContent = 'PDF import needs the extra component; nothing was imported.';
                    refresh();
                    return;
                }
            }
            if (run.cancelled) return;
            $('import-status').textContent = 'Importing…';
            res = await importWithProgress(api, source, chosen.folder, name, options);
            if (run.cancelled) { await dropCancelled(res); return; }
        }
        if (!res || !res.success) throw new Error((res && res.error) || 'Import failed');
        rememberProjectFolder(chosen.folder);
        await prepareTabFor(); // the import becomes a project of its own tab
        const path = await buildImportedProject(api, res, name);
        const warnings = res.project.warnings || [];
        $('import-status').textContent = '';
        const gt = res.project.groundTruth;
        const opened = async () => {
            await openProjectByPath(path);
            if (gt) flashSaveIndicator(`Layout checked against ${gt.pdf} ✓ (${gt.slides} slides${gt.fitted ? `, ${gt.fitted} texts placed as there` : ''})`);
        };
        // what repeats in the talk, offered as the project's own macros, text styles and components (core/factoring.js)
        const taken = Object.keys(parseTexMacros(res.project.macros || ''));
        const repeats = findRepeats(state, { macros: taken, names: builtinMacroNames() });
        if (warnings.length || repeats.length) {
            // Show what to check (and what repeats), then open on "Open project".
            $('import-warnings').innerHTML = `<p>Imported ${res.project.slides.length} slides.${warnings.length ? ' Worth checking:' : ''}</p>`
                + (warnings.length ? `<ul>${warnings.slice(0, 12).map(w => `<li>${escapeHtml(w)}</li>`).join('')}${warnings.length > 12 ? `<li>… and ${warnings.length - 12} more</li>` : ''}</ul>` : '')
                + (repeats.length ? `<p>Used again and again in the talk: make them the project's own (the ticked ones, when it opens; the names can be changed).</p><ul class="import-repeats">${repeats.map(repeatRow).join('')}</ul>` : '');
            const recheck = () => checkRepeatNames(repeats, taken);
            $('import-warnings').querySelectorAll('[data-repeat], [data-repeat-name]').forEach(n => n.addEventListener(n.type === 'checkbox' ? 'change' : 'input', recheck));
            // Open project: the ticked repeats applied, then opened; closing the dialog opens it as imported
            const open = async ({ withRepeats = true } = {}) => {
                if (withRepeats && !checkRepeatNames(repeats, taken)) return false; // a name to change first
                const ticked = repeats.filter((_r, i) => document.querySelector(`#import-warnings [data-repeat="${i}"]`)?.checked);
                if (withRepeats && ticked.length) {
                    const macros = applyRepeats(state, ticked);
                    ensureIds();
                    if (macros) await api.save_text_file(res.folder, 'macros.tex', `${String(res.project.macros || '').trimEnd()}\n${macros}\n`.trimStart());
                    await api.save_project_data(path, serializeProject());
                }
                closeImport();
                await opened();
                return true;
            };
            setImported(open);
            return;
        }
        closeImport();
        await opened();
    } catch (e) {
        if (run.cancelled) return;
        $('import-status').textContent = '';
        $('import-error').textContent = e.message;
        refresh();
    } finally {
        if (running === run) running = null;
        // the dialog opened again meanwhile: ready for the new import
        if (run.cancelled && $('import-modal').classList.contains('show')) { $('import-status').textContent = ''; refresh(); }
    }
}

// Cancel while importing: the import is marked cancelled (the backend finishes it; it is then removed)
document.addEventListener('click', (e) => {
    if (!e.target.closest || !e.target.closest('#import-modal [data-action="close-modal"]')) return;
    // closed at the "Open project" step: the talk is imported (its tab made, its files written), so it opens as imported
    const open = openAfter;
    if (open && !opening) {
        e.stopPropagation();
        opening = true;
        Promise.resolve(open({ withRepeats: false })).catch(err => console.error(err)).finally(() => { opening = false; });
        return;
    }
    if (running && !running.cancelled) {
        running.cancelled = true;
        const extra = $('import-extra');
        if (extra && !extra.hidden) extra.querySelector('[data-extra="no"]')?.click(); // a question pending: no
    }
}, true);

function closeImport() {
    $('import-modal').classList.remove('show');
    setImported(null);
}

// After an import with things to check: the project opener (Open project applies the ticked repeats);
// meanwhile the files can't be changed, the talk being imported already
let openAfter = null;
let opening = false;
const imported = () => Boolean(openAfter);

function setImported(open) {
    openAfter = open;
    $('import-modal').classList.toggle('import-done', Boolean(open));
    $('import-go').textContent = open ? 'Open project' : 'Import';
    $('import-go').disabled = false;
    const close = document.querySelector('#import-modal [data-action="close-modal"]');
    if (close) {
        close.textContent = open ? 'Close' : 'Cancel';
        close.title = open ? 'Opens the project as imported (the repeats not applied)' : '';
    }
}

/** The dialog's button: Import, or, once imported, Open project (once: not again while it opens). */
export async function importGo() {
    if (!openAfter) return confirmImport();
    if (opening) return;
    opening = true;
    $('import-go').disabled = true;
    let done;
    try {
        done = await openAfter();
    } catch (e) {
        $('import-error').textContent = e.message || String(e);
    } finally {
        opening = false;
        // failed: again; a name to change first (false): the names' check says when
        if (openAfter && done !== false) $('import-go').disabled = false;
    }
}

/** Asks before downloading the PDF component; downloads it. */
async function askDownloadExtra(api, res) {
    const box = $('import-extra');
    box.hidden = false;
    box.querySelector('.import-extra-text').textContent = res.extra_message || 'PDF import needs an extra component. Download it now?';
    const answer = await new Promise(resolve => {
        box.querySelector('[data-extra="yes"]').onclick = () => resolve(true);
        box.querySelector('[data-extra="no"]').onclick = () => resolve(false);
    });
    box.hidden = true;
    if (!answer) return false;
    // About 25 MB: the bar shows the megabytes as they come.
    const got = await withProgress(api, res.needs_extra === 'equations' ? 'Downloading the equation component' : 'Downloading the PDF component',
        () => api.install_extra(res.needs_extra));
    $('import-status').textContent = '';
    if (!got || !got.success) {
        $('import-error').textContent = (got && got.error) || 'Download failed';
        return false;
    }
    return true;
}
