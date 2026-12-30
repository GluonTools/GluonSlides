// ============================================================
// ui/project.js — Project lifecycle: create, open, sample, go
// home; recents list; per-project files (macros.tex, .bib);
// project-level settings (dark mode, citation style).
// ============================================================

import { prepareTabFor, projectLoaded, setTabHooks, renderTabs } from './tabs.js';
import { clearBibPages } from '../core/bibPages.js';
import {
    state, pyApi, whenApiReady, parseTexMacros,
    serializeProject, deserializeProject,
    resetProjectState, DEFAULT_TEX_MACROS, applyProjectData, parseProjectContent,
} from '../core/state.js';
import { escapeHtml } from '../core/render.js';
import { setBibSource, CITATION_STYLES } from '../core/citations.js';
import { clearFigureCache, hydrateFigures } from '../elements/figure/figure.js';
import { renderEditor } from '../editor/editor.js';
import { loadImportedLibraries } from '../core/macros.js';
import { undeclaredInMacros } from '../core/gl/versions.js';
import { loadProjectFonts } from '../core/fonts.js';
import { tourOnFirstUse } from './tour.js';
import { markSaved, flushPendingSave, flashSaveIndicator } from '../editor-core/saving.js';
import { commit } from '../editor-core/edits.js';
import { resetHistory } from '../editor-core/history.js';
import { syncProjectChrome, syncThemeToggle } from '../editor/projectChrome.js';
import { resetSelection } from '../editor-core/session.js';
import { editorOf, docEditors } from '../editor/docEditor.js';
import { DEFAULT_DOC_TYPE, getDocType } from '../core/gl/doctypes.js';
import { EVENT, emit, on } from '../core/events.js';
import { manageRecent, renderStorage } from './homeManage.js';

/** Macro definitions shaped like slides, so their figures load too. */
/** Slides whose pictures are read before a project shows (the rest: in the background). */
const FIRST_PICTURES_SLIDES = 8;

function macroSlides() {
    return Object.values(state.macros || {}).map(m => ({ elements: m.children || [] }));
}

// ---------- Views ----------

export function showView(viewId) {
    document.querySelectorAll('.view').forEach(v => {
        const active = v.id === viewId;
        v.classList.toggle('active', active);
        v.style.display = active ? 'flex' : 'none';
    });
}

// ---------- Recents ----------

/** The recent projects (app-wide, shared by every tab): [{ name, path, type }]. */
let recentProjects = [];
/** Which recents are shown: 'all', or a document type's name. */
let recentFilter = 'all';
const typeOf = (name) => getDocType(name) || { name, label: name };

document.getElementById('recent-filters')?.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-filter]');
    if (!chip) return;
    recentFilter = chip.dataset.filter;
    document.querySelectorAll('#recent-filters [data-filter]').forEach(c => c.classList.toggle('active', c === chip));
    renderRecents();
});

function renderRecents(message = null) {
    const ul = document.getElementById('project-list');
    if (!ul) return;
    ul.innerHTML = '';
    if (message) {
        ul.innerHTML = `<li class="project-item project-item-message">${escapeHtml(message)}</li>`;
        return;
    }

    const all = recentProjects.filter(r => r && r.path);
    const recents = all.filter(r => recentFilter === 'all' || (r.type || DEFAULT_DOC_TYPE) === recentFilter);
    recents.forEach(r => {
        const type = r.type || DEFAULT_DOC_TYPE;
        const li = document.createElement('li');
        li.className = 'project-item';
        li.dataset.type = type;
        li.innerHTML = `<span><span class="doc-type-icon" title="${escapeHtml(typeOf(type).kind || type)}">${escapeHtml(typeOf(type).icon || '◇')}</span> <span class="project-item-name">${escapeHtml(r.name || 'Untitled')}</span></span>`
            + `<span class="project-item-path">${escapeHtml(r.path)}</span>`;
        li.addEventListener('click', () => openProjectByPath(r.path));
        // forget it, or move it to the Trash (ui/homeManage.js)
        const more = document.createElement('button');
        more.className = 'project-item-more';
        more.title = 'Forget or delete this project';
        more.setAttribute('aria-label', `Forget or delete “${r.name || 'Untitled'}”`);
        more.textContent = '⋯';
        more.addEventListener('click', (e) => { e.stopPropagation(); manageRecent(r, initRecents); });
        li.appendChild(more);
        ul.appendChild(li);
        // a site: the pages and talks it lists, under it
        (Array.isArray(r.pages) ? r.pages : []).forEach(pg => {
            if (!pg || !pg.path) return;
            const ptype = pg.type || DEFAULT_DOC_TYPE;
            const sub = document.createElement('li');
            sub.className = 'project-item project-item-page';
            sub.dataset.type = ptype;
            sub.innerHTML = `<span><span class="doc-type-icon" title="${escapeHtml(typeOf(ptype).kind || ptype)}">${escapeHtml(typeOf(ptype).icon || '◇')}</span> <span class="project-item-name">${escapeHtml(pg.name || 'Untitled')}</span>${pg.home ? ' <span class="project-item-home">home</span>' : ''}</span>`
                + `<span class="project-item-path">${escapeHtml(pg.path)}</span>`;
            sub.addEventListener('click', () => openProjectByPath(pg.path));
            ul.appendChild(sub);
        });
    });
    if (recents.length === 0) {
        const none = all.length && recentFilter !== 'all' ? `No recent ${typeOf(recentFilter).kind || recentFilter}s` : 'No recent projects found';
        ul.innerHTML = `<li class="project-item" style="cursor: default;">${none}</li>`;
    }
}

const RECENTS_QUICK_WAIT_MS = 3000;   // then show "No recent projects" meanwhile
const RECENTS_LONG_WAIT_MS = 60000;   // keep waiting for a slow bridge this long

/** get_recent_projects, retried a few times if the bridge hiccups. */
async function fetchRecents(api) {
    for (let attempt = 1; attempt <= 4; attempt++) {
        try {
            const res = await api.get_recent_projects();
            if (res && res.success && Array.isArray(res.projects)) return res.projects;
        } catch (e) {
            console.warn(`Could not load recent projects (attempt ${attempt}):`, e);
        }
        await new Promise(r => setTimeout(r, 250 * attempt));
    }
    return null;
}

/**
 * Shows the recent projects. Waits for the Python bridge, which may
 * become ready only after the page has started (see whenApiReady).
 */
export async function initRecents() {
    const hasList = recentProjects.length > 0;
    if (!hasList) renderRecents('Loading recent projects…');

    let api = await whenApiReady(RECENTS_QUICK_WAIT_MS);
    if (!api) {
        renderRecents(); // "No recent projects found" (e.g. browser preview)...
        api = await whenApiReady(RECENTS_LONG_WAIT_MS); // ...but a slow bridge still counts
        if (!api) return;
    }
    const projects = await fetchRecents(api);
    if (Array.isArray(projects)) recentProjects = projects;
    renderRecents();
    renderStorage();
}

/** A file of a tutorial (in its temporary folder, backend/api.py scratch_folder): not a recent. */
const isTutorialFile = (path) => /[/\\]gluon-tutorial-[^/\\]*[/\\]/.test(path);

function addRecent(name, path, type = DEFAULT_DOC_TYPE) {
    if (!path || isTutorialFile(path)) return;
    recentProjects = [{ name: name || 'Untitled', path, type }, ...recentProjects.filter(r => r && r.path !== path)]
        .slice(0, 10);
    const api = pyApi();
    if (api) {
        api.add_recent_project(name, path).then(initRecents).catch(renderRecents);
    } else {
        renderRecents();
    }
}

// ---------- Per-project side files ----------

async function saveMacrosFiles() {
    const api = pyApi();
    if (!api || !state.projectFolder) return;
    await api.save_text_file(state.projectFolder, 'macros.tex', state.rawTexMacros);
    await api.save_text_file(state.projectFolder, 'macros.json', JSON.stringify(state.projectMacros, null, 2));
}

async function loadTexMacrosFromDisk() {
    const api = pyApi();
    const res = api && state.projectFolder
        ? await api.load_text_file(state.projectFolder, 'macros.tex').catch(() => null)
        : null;
    state.rawTexMacros = res && res.success ? res.content : DEFAULT_TEX_MACROS;
    state.projectMacros = parseTexMacros(state.rawTexMacros);
    if (api && state.projectFolder && !(res && res.success)) await saveMacrosFiles();
}

async function loadBibFromDisk() {
    const api = pyApi();
    const res = api && state.projectFolder
        ? await api.load_text_file(state.projectFolder, 'bibliography.bib').catch(() => null)
        : null;
    setBibSource(res && res.success ? res.content : '');
}

/** Applies new macros text and writes macros.tex/.json. */
export async function setMacros(text) {
    state.rawTexMacros = text;
    state.projectMacros = parseTexMacros(text);
    commit({ redraw: 'all' });
    await saveMacrosFiles();
}

/** Applies new BibTeX text and writes bibliography.bib. */
export async function setBibliography(text) {
    setBibSource(text);
    commit({ redraw: 'all' });
    const api = pyApi();
    if (api && state.projectFolder) {
        await api.save_text_file(state.projectFolder, 'bibliography.bib', state.rawBib);
    }
}

// ---------- Lifecycle ----------

/** Shows the editor for the project now in state, as "clean". */
function enterEditor() {
    loadProjectFonts(); // <project>/fonts/ (none for new/sample projects)
    resetSelection();
    markSaved();
    resetHistory();
    syncProjectChrome();
    // the previous project's caches, live values, source view… given up, its variable files read (core/events.js)
    emit(EVENT.projectShown, { reason: 'opened' });
    showView('editor-view');
    renderEditor();
    projectLoaded();
    tourOnFirstUse(); // the quick tour, the first time in the app
    // macros (an imported file's) naming versions this file doesn't declare: said (Project settings → Versions)
    const odd = undeclaredInMacros(state);
    if (odd.length) flashSaveIndicator(`${odd[0].source} uses ::${odd[0].name}:${odd[0].value}${odd.length > 1 ? ` (and ${odd.length - 1} more)` : ''}, not declared in this file: see Project settings → Versions`);
}

// Tabs (ui/tabs.js): a tab's project shown again (its history kept), or the start screen.
setTabHooks({
    enter() {
        clearBibPages();
        loadProjectFonts();
        syncProjectChrome();
        emit(EVENT.projectShown, { reason: 'tab' });
        showView('editor-view');
        renderEditor();
    },
    start() {
        showView('welcome-view');
        renderRecents();
        renderTabs();
    },
});

/**
 * Creates a project. With the Python API this asks for a parent folder,
 * creates `<folder>/<name>/<name>.gl` plus macros.tex and an empty
 * bibliography. Returns { success, error? }.
 */
export async function createProject(name, parent = null, docType = DEFAULT_DOC_TYPE) {
    await prepareTabFor();
    clearFigureCache();
    const api = await whenApiReady(RECENTS_QUICK_WAIT_MS);
    if (!api) {
        resetProjectState({ name: name || 'Untitled Project', docType, starter: true });
        enterEditor();
        return { success: true };
    }

    const res = await api.create_project(name, parent);
    if (!res || !res.success) return { success: false, error: res ? res.error : 'Creation failed' };

    // Reset *before* the first save so the new file never contains the
    // previously opened project.
    resetProjectState({ name: name || 'Untitled Project', path: res.path, folder: res.folder, docType, starter: true });
    await saveMacrosFiles();
    await api.save_text_file(state.projectFolder, 'bibliography.bib', '');

    const saveRes = await api.save_project_data(state.projectPath, serializeProject());
    if (!saveRes || !saveRes.success) return { success: false, error: saveRes ? saveRes.error : 'Save failed' };

    addRecent(state.projectName, state.projectPath, state.docType);
    enterEditor();
    return { success: true };
}

export async function openProjectByPath(path, content) {
    try {
        if (!content) {
            const api = await whenApiReady();
            if (!api) {
                alert('Could not open project: the app is not ready yet. Please try again.');
                return;
            }
            // opened by the user: its folder is one the app may read and write in (backend/sandbox.py)
            const res = await (api.open_project_at ? api.open_project_at(path) : api.load_project_at(path));
            if (!res || !res.success) {
                alert(`Could not open project: ${res ? res.error : 'Unknown error'}`);
                return;
            }
            content = res.content;
        }
        // Open already: its tab. Otherwise a new tab if a project is open.
        if (await prepareTabFor(path)) return;
        clearFigureCache();
        resetProjectState({ path, folder: path.replace(/[/\\][^/\\]+$/, '') });
        deserializeProject(content);

        await Promise.all([
            loadTexMacrosFromDisk(),
            loadBibFromDisk(),
            loadImportedLibraries(), // element macros from e.g. macros.gl
        ]);
        // the pictures of the masters and the first slides before showing; the others in the background
        await hydrateFigures([...state.slides, ...(state.masters || []), ...macroSlides()], state.projectFolder,
            { now: [...(state.masters || []), ...macroSlides(), ...state.slides.slice(0, FIRST_PICTURES_SLIDES)] });

        addRecent(state.projectName, path, state.docType);
        enterEditor();
    } catch (e) {
        alert(await entriesFileNote(path, content) || `Could not open project: ${e.message}`);
    }
}

/** A file of entries (no .project, only lines like .talk title:…) opened as a project: what to do instead, else null. */
async function entriesFileNote(path, content) {
    if (!content || /^\s*\.project\b/m.test(content)) return null;
    try {
        const { readRecords } = await import('../core/query.js');
        if (!readRecords(content).length) return null;
    } catch (e) {
        return null;
    }
    const name = String(path).split(/[\\/]/).pop();
    return `${name} is a file of entries, not a project: a page draws them with .include {${name}} and queries.\n\nOpen the page that includes it (in the CV example: CV.gl or web.gl), then Ctrl+click its .include line in the source view (</>) to edit the entries.`;
}

export async function openProjectFromFile() {
    // Pressed right after start: wait for the bridge instead of falling
    // back to the browser-preview sample.
    const api = await whenApiReady(RECENTS_QUICK_WAIT_MS);
    if (!api) {
        openSampleProject();
        return;
    }
    const res = await api.load_project();
    if (!res || !res.success) {
        if (res && res.error !== 'Cancelled') alert(`Could not open project: ${res.error}`);
        return;
    }
    await openProjectByPath(res.path, res.content);
}

export async function openSampleProject() {
    await prepareTabFor();
    clearFigureCache();
    resetProjectState({ name: 'Sample Presentation' });
    state.slides[0].title = 'Introduction';
    state.slides[0].elements.push({
        id: state.nextId++,
        type: 'text',
        x: 200, y: 200, width: 800, height: 160,
        content: 'Welcome to GluonSlides with **Markdown** and LaTeX: $E = mc^2$',
        fontSize: 42,
        fontFamily: 'sans-serif',
        fontColor: '#0f172a',
        textAlign: 'center',
        verticalAlign: 'center',
        bg: 'transparent',
        borderCol: 'transparent',
        borderWidth: 0,
        borderStyle: 'solid',
    });
    enterEditor();
}

/** "📊 Example: results that update" (ui/example.js): a project folder (asked for) with its data and script, opened. */
export async function openExampleProject(parent = null) {
    const api = await whenApiReady();
    if (!api || typeof api.create_example_project !== 'function') { flashSaveIndicator('The example needs the app (it writes a folder)'); return { success: false }; }
    const { exampleFiles } = await import('./example.js');
    const files = exampleFiles();
    const res = await api.create_example_project('Results that update', files, parent);
    if (!res || !res.success) {
        if (res && res.error) flashSaveIndicator(res.error);
        return { success: false, error: res && res.error };
    }
    await openProjectByPath(res.path, files['project.gl']);
    flashSaveIndicator('Example created: run make_results.py in its folder and watch the slides');
    return { success: true, path: res.path };
}

/** "📄 Example: a CV and a web page from one list" (ui/cvExample.js): a folder (asked for) with the entries, two pages and their themes; the CV opened. */
export async function openCvExampleProject(parent = null) {
    const api = await whenApiReady();
    if (!api || typeof api.create_example_project !== 'function') { flashSaveIndicator('The example needs the app (it writes a folder)'); return { success: false }; }
    const { cvExampleFiles } = await import('./cvExample.js');
    const files = cvExampleFiles();
    const res = await api.create_example_project('CV', files, parent);
    if (!res || !res.success) {
        if (res && res.error) flashSaveIndicator(res.error);
        return { success: false, error: res && res.error };
    }
    await openProjectByPath(res.path, files['project.gl']);
    flashSaveIndicator('Example created: your entries are in entries.gl; web.gl shows them as a web page');
    return { success: true, path: res.path };
}

/**
 * Type `type`'s tutorial (its editor's `tutorial` part: editor/docEditor.js;
 * types/<name>/tutorial.js), in a tab of its own, not saved anywhere: a
 * project in a temporary folder (in the app, so Export works and files
 * can be dropped), or files written in one and opened from there (a site).
 */
export async function openTutorial(type = DEFAULT_DOC_TYPE) {
    const t = editorOf(type).tutorial;
    if (!t) return;
    const api = pyApi();
    const canWrite = api && typeof api.scratch_folder === 'function';
    if (t.files) {
        if (!canWrite) { alert(`This tutorial needs the desktop app: it is made of files, written in a temporary folder.`); return; }
        const res = await api.scratch_folder(t.files);
        if (!res || !res.success) { alert(`Could not make the tutorial: ${res ? res.error : 'no folder'}`); return; }
        await openProjectByPath(`${res.folder}/${t.open}`, t.files[t.open]);
        if (t.opened) flashSaveIndicator(t.opened);
        return;
    }
    await prepareTabFor();
    clearFigureCache();
    let folder = null;
    if (canWrite && t.folderFiles) {
        const res = await api.scratch_folder(t.folderFiles);
        if (res && res.success) folder = res.folder;
    }
    resetProjectState({ name: t.name, folder });
    applyProjectData(parseProjectContent(t.text(folder)));
    if (t.bib) setBibSource(t.bib);
    inReadersLanguage();
    enterEditor();
}

/** The tutorial presentation (Help → Tutorial, the tests' example project). */
export const openTutorialProject = () => openTutorial(DEFAULT_DOC_TYPE);

/** The types that have a tutorial: [{ type, label, icon }], in the order they registered. */
export function tutorials() {
    return docEditors().filter(([, e]) => e.tutorial).map(([type, e]) => ({ type, label: e.tutorial.label, icon: e.tutorial.icon }));
}

/**
 * A scratch project for a "Show me how" tour (ui/tours.js) that needs
 * something your file doesn't have: one empty slide, in a tab of its
 * own, not saved; nothing of yours is touched.
 */
export async function openScratchProject(name = 'Show me how') {
    await prepareTabFor();
    clearFigureCache();
    resetProjectState({ name, folder: null });
    applyProjectData(parseProjectContent(`.project {${name.replace(/[{}]/g, '')}} glversion:2 width:1920 height:1080 grid:20\n.slide {Try it here} id:1\n`));
    enterEditor();
}

/** A tutorial shown in the computer's language when it has it (en, fr, es); the toolbar changes it. */
function inReadersLanguage() {
    const want = String(navigator.language || '').slice(0, 2).toLowerCase();
    const lang = (state.versions || []).find(v => v.name === 'lang');
    if (lang && lang.values.includes(want)) state._versionChoice = { ...(state._versionChoice || {}), lang: want };
}

export async function goToHome() {
    await flushPendingSave();
    showView('welcome-view');
    initRecents();
}

// ---------- Project-level settings ----------

export function toggleDarkMode() {
    state.isDarkMode = !state.isDarkMode;
    syncThemeToggle();
    commit({ redraw: 'all' });
}

export function changeCitestyle(value) {
    state.citestyle = CITATION_STYLES.includes(value) ? value : 'numeric';
    commit({ redraw: 'all' });
}
