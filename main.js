// ============================================================
// main.js — Entry module. Wires index.html controls to their
// handlers and starts the app. Logic lives in:
//   ui/project.js         project lifecycle, recents, project settings
//   ui/modals.js          new-project / macros / bibliography dialogs
//   editor/editor.js      the editor (canvas, properties); types/slides/editor/ its slide parts
//   editor/inspector/     .gl source inspector
//   export/               HTML / PDF export
//   ui/present.js         Present mode (present/viewer.js is the slide show)
//   ui/help.js            the ? menu: tour, tutorial, keyboard shortcuts
//   ui/palette.js         the Ctrl+K box (ui/paletteSources.js: what it finds; ui/tours.js: Show me how)
// ============================================================

import { whenApiReady } from './core/state.js';
import { loadLayoutLibraries } from './core/layouts.js';
import { startAutosave, flushPendingSave } from './editor-core/saving.js';
import { bindMarkDirtyAndRender, changeGridSize, changeSlideSizePreset, syncProjectChrome } from './editor/projectChrome.js';
import { initKeyboardShortcuts } from './editor/clipboard.js';
import { initZoom } from './editor/zoom.js';
import { initStyledSelects } from './ui/selectMenu.js';
import { fillFormatIcons } from './ui/formatIcons.js';
import { loadSystemFonts } from './core/fonts.js';
import { openProjectSettings } from './ui/projectSettings.js';
import { openProjectFiles, startFilesBadge } from './ui/projectFiles.js';
import { initColorPicker, enableColorFormulas } from './ui/colorPicker.js';
import { evaluateColor } from './core/bindings.js';
import { allVariables } from './core/variables.js';
import { attachFormulaInput } from './ui/formulaField.js';

// Side-effectful import: each element module self-registers.
import './elements/index.js';
import './types/index.js'; // the document types (.project … type:slides)
import './types/exports.js'; // how each is exported (export/doctypes.js)
import { startFigureSync } from './elements/figure/figure.js';
import { initFileDrop } from './editor/fileDrop.js';
import { startTableSync } from './elements/table/table.js';
import { initPanes, togglePane } from './ui/panes.js';
import { loadPrefs } from './core/prefs.js';
import { initUpdateNotice } from './ui/updateNotice.js';
import { initHelpMenu, runHelp } from './ui/help.js';
import './ui/find.js'; // Ctrl+F: find in the project
import { initPalette } from './ui/palette.js'; // Ctrl+K: find anything, do it, show me how
import { initPaletteSources } from './ui/paletteSources.js';
import { startVarSync } from './core/variables.js';
import { startPlotDataSync } from './core/plotData.js';
import { initTrustOriginals } from './ui/trustOriginals.js';
import {
    showImportModal, chooseImportSource, chooseImportSourceFolder, chooseImportFolder,
    confirmImport, importGo, onImportNameInput,
} from './ui/importTalk.js';

import {
    renderEditor, groupSelected, ungroupSelected, enterSelectedGroup, leaveGroup,
    makeMacroFromPanel, detachSelectedMacros, editSelectedDefinition, resetSelectedOverride,
    resetSelectedInstance, gotoSelectedDefinition, styleFromSelected, manageStyles,
    insertElement,
    alignSelected, distributeSelected, reorderSelected,
} from './editor/editor.js';
import './types/slides/editor/index.js'; // the slides type's editor parts (editor/docEditor.js)
import './types/page/editor/index.js'; // the page type's editor parts
import './types/site/editor/index.js'; // the site type's editor parts
import { renameCurrentSlide } from './types/slides/editor/slideList.js';
import { editMaster, newMaster, leaveMaster, deleteEditedMaster } from './types/slides/editor/masters.js';
import { initGlInspector } from './editor/inspector/index.js';
import { exportHtmlChoice, exportPdfChoice } from './ui/exportMenu.js';
import { openShareZip } from './ui/shareZip.js';
import { openTranslations } from './editor/translations.js';
import { startPresentation } from './ui/present.js';
import { startPreview } from './ui/preview.js';
import {
    initRecents, openProjectFromFile, openProjectByPath, goToHome, toggleDarkMode, changeCitestyle,
} from './ui/project.js';
import {
    showNewProjectModal, validateNewProjectForm, chooseNewProjectFolder, confirmCreateProject,
    openMacrosModal, saveMacros, openBibModal, saveBib, closeModal,
} from './ui/modals.js';
import { EVENT, emit, on } from './core/events.js';

// ---------- index.html wiring ----------
// Buttons carry data-action="name" (optionally data-arg); selects and
// inputs carry data-change / data-input. One delegated listener each.

const clickActions = {
    'new-project': (type) => showNewProjectModal(type),
    'open-project': openProjectFromFile,
    'choose-project-folder': chooseNewProjectFolder,
    'import-talk': showImportModal,
    'toggle-pane': togglePane,
    'import-choose-source': chooseImportSource,
    'import-choose-source-folder': chooseImportSourceFolder,
    'import-choose-folder': chooseImportFolder,
    'import-go': importGo,
    'create-project': confirmCreateProject,
    'close-modal': (id) => closeModal(id),
    'open-macros': openMacrosModal,
    'open-project-settings': openProjectSettings,
    'open-project-files': openProjectFiles,
    'open-translations': openTranslations,
    'open-example': () => import('./ui/project.js').then(m => m.openExampleProject()),
    'open-cv-example': () => import('./ui/project.js').then(m => m.openCvExampleProject()),
    'save-macros': saveMacros,
    'open-bib': openBibModal,
    'save-bib': saveBib,
    'toggle-dark-mode': toggleDarkMode,
    'export-html': exportHtmlChoice,
    'export-pdf': exportPdfChoice,
    'share-zip': openShareZip,
    'present': () => startPresentation(),
    'preview': () => startPreview(),
    'help': (arg) => runHelp(arg),
    'present-presenter': () => startPresentation({ presenter: true }),
    'go-home': goToHome,
    'group-selection': groupSelected,
    'ungroup': ungroupSelected,
    'enter-group': enterSelectedGroup,
    'exit-group': leaveGroup,
    'make-macro': makeMacroFromPanel,
    'detach-macro': detachSelectedMacros,
    'edit-macro-definition': editSelectedDefinition,
    'goto-macro-definition': gotoSelectedDefinition,
    'reset-override': resetSelectedOverride,
    'reset-instance': resetSelectedInstance,
    'style-from-element': styleFromSelected,
    'manage-styles': manageStyles,
    'edit-master': editMaster,
    'new-master': newMaster,
    'exit-master': leaveMaster,
    'delete-master': deleteEditedMaster,
    'align': alignSelected,
    'distribute': distributeSelected,
    'reorder': reorderSelected,
};

const valueActions = {
    'validate-new-project': validateNewProjectForm,
    'import-name': onImportNameInput,
    'rename-slide': renameCurrentSlide,
    'change-citestyle': changeCitestyle,
    'change-grid-size': changeGridSize,
    'change-slide-size': changeSlideSizePreset,
};

function runValueAction(attr) {
    return (e) => {
        const name = e.target.dataset && e.target.dataset[attr];
        if (name && valueActions[name]) valueActions[name](e.target.value);
    };
}

// the Ctrl+K box runs the same actions as the buttons
initPaletteSources({ runAction: (name, arg) => clickActions[name] && clickActions[name](arg) });
initPalette();

document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn || !clickActions[btn.dataset.action]) return;
    clickActions[btn.dataset.action](btn.dataset.arg);
});
// The mouse wheel anywhere over the toolbar (or the project tabs) scrolls it
// sideways when it doesn't fit, not only over its scrollbar.
document.addEventListener('wheel', (e) => {
    if (e.ctrlKey || e.target.closest('.toolbar-menu, .select-menu')) return;
    const bar = e.target.closest('.editor-toolbar, .project-tabs');
    if (!bar || bar.scrollWidth <= bar.clientWidth) return;
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (!d) return;
    bar.scrollLeft += e.deltaMode === 1 ? d * 16 : d;
    e.preventDefault();
}, { passive: false });
document.addEventListener('input', runValueAction('input'));
document.addEventListener('change', runValueAction('change'));

// ---------- Startup ----------

initGlInspector();
initStyledSelects();
fillFormatIcons(); // the badges of the formats a talk can be imported from (start screen, import dialog)
initColorPicker();
enableColorFormulas({ evaluateColor, allVariables, attachFormulaInput }); // colours that follow a variable (ƒ in the picker)
on(EVENT.openProjectSettings, (detail) => {
    const d = detail || {};
    openProjectSettings(d.tab, { styleType: d.styleType, style: d.style });
});
bindMarkDirtyAndRender(renderEditor);
syncProjectChrome();
startAutosave();
initKeyboardShortcuts();
initZoom();

// Best effort only: the window may close before an async save finishes;
// autosave (every few seconds) is the real safety net.
window.addEventListener('beforeunload', flushPendingSave);

// The Python bridge may become ready only after this module runs
// (pywebview adds its functions asynchronously): both wait for it.
startFigureSync(); // linked figures follow their original files
startTableSync(); // linked tables follow their CSV files
startFilesBadge(); // 🗂 Project files: how many could be cleaned up
startVarSync(); // variable files (\var{…}, plots) follow theirs
startPlotDataSync(); // data files of plots follow theirs
initTrustOriginals(); // originals outside a project: followed once the user allows it (ui/trustOriginals.js)
initFileDrop((type, props) => insertElement(type, props)); // images and CSV files dropped on the window
initRecents();
loadPrefs(); // the interface's saved choices (core/prefs.js)
initPanes(); // hidden side panes (remembered)
initUpdateNotice(); // "a new version is available" (backend/updates.py)
initHelpMenu(); // the ? menu: tour, tutorial, shortcuts, docs
// Slide layouts: the app's (layouts/default.gl) now, the user's own when the backend is there (core/layouts.js)
const layoutsLoaded = loadLayoutLibraries();
whenApiReady(60000).then(async api => {
    if (!api) return;
    layoutsLoaded.then(() => loadLayoutLibraries(api)).then(() => { if (document.getElementById('slide-canvas')) import('./editor/editor.js').then(m => m.renderEditor()).catch(() => {}); });
    loadSystemFonts(); // "This computer" section of the font list
    // Started by double-clicking a .gl file: open that project.
    if (typeof api.get_startup_file === 'function') {
        const res = await api.get_startup_file();
        if (res && res.path) openProjectByPath(res.path);
    }
});

// Startup finished (app.py --smoke-test checks this on built apps).
window.gluonStarted = true;
