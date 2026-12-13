// ============================================================
// ui/tours.js — "Show me how": short tours, one task each (adding a
// language, styles, macros…), run in the spotlight (ui/tour.js)
// and found by typing in the Ctrl+K box (ui/palette.js). The quick
// tour is one of them ('overview').
//
// A tour is data: { id, title, keywords, docTypes, needs, steps }.
//   docTypes  the kinds of file it is about (none: any)
//   needs     an object it shows things on: a type ('table'), or '*'
//             (any object). One on the slide shown is selected, else
//             one on another slide; a file without any opens a scratch
//             project with one (ui/project.js openScratchProject):
//             a tour never adds to your file.
//   steps     [{ do, target, around, title, text }] (ui/tour.js); `do`
//             names what to open first, from ACTIONS below:
//               settings:<tab> / settings:close   Project settings
//               menu:<category> / menu:close      a toolbar ▾ menu
//               context / context:close           the right-click menu on the object
//               translations / translations:close
//               deselect / select                 the slide's panel / the object's
// An element can bring its own tour: `tour` on what it registers
// (core/registry.js), with `needs` its type; a document type its
// tours: its editor's `tours` part (editor/docEditor.js; types/<name>/
// editor/tours.js), docTypes [its name].
//
//   allTours()            every tour, for the current kind of file first
//   startTourById(id)     runs it (false: no such tour)
// ============================================================

import { ElementRegistry } from '../core/registry.js';
import { state } from '../core/state.js';
import { keysFor, display } from '../core/shortcuts.js';
import { session, setSelectedElementIndices } from '../editor-core/session.js';
import { renderEditor, insertElement } from '../editor/editor.js';
import { pageHook, docEditors, editorOf } from '../editor/docEditor.js';
import { DEFAULT_DOC_TYPE } from '../core/gl/doctypes.js';
import { runTour } from './tour.js';

const key = (id) => (keysFor(id)[0] ? display(keysFor(id)[0]) : 'no shortcut');
const docType = () => state.docType || DEFAULT_DOC_TYPE;
const editorOpen = () => document.getElementById('editor-view')?.classList.contains('active');

// ---------- the tours ----------

const TOURS = [
    {
        id: 'overview', title: 'Quick tour of the window', keywords: ['tour', 'start', 'window', 'overview', 'beginner', 'introduction'],
        steps: () => [
            { title: 'Welcome to GluonSlides', text: 'A quick look around the window: about a minute. Esc stops the tour at any time; Help (?) at the top right starts it again.' },
            { target: '#slides-thumb-list', title: 'Your slides', text: 'Click a slide to edit it, drag to reorder, right-click for more. ↑ / ↓ change slide when nothing is selected. With nothing selected, the panel on the right shows the slide: its section, master slide and speaker notes.' },
            { target: '#editor-toolbar', title: 'Adding things', text: 'Text (its ▾: columns and tables), fields such as the slide number, shapes, lines and arrows, pictures and your components. Pictures can also be dropped on the window or pasted with Ctrl+V.' },
            { target: '#slide-canvas', title: 'The slide', text: 'Drag to move, handles to resize, the round handle to turn. Double-click a text to write in it: Markdown, $math$ and LaTeX commands such as \\textcolor; selecting words shows a small format bar. Drag a line\'s end onto a shape to attach it.' },
            { target: '.properties-sidebar', title: 'Properties', text: 'Everything about the selected object: position, style, colours, at which step it appears when presenting (builds), and aligning, layers and locking.' },
            { target: '.present-btn', title: 'Presenting', text: `▶ Present (or ${key('presentStart')} from the start) shows the slides full screen; the presenter view adds your notes, the next slide and a timer. HTML and PDF exports are at the bottom left.` },
            { target: '.sidebar-footer', title: 'The project', text: 'Project settings (default fonts and colours, theme colours, styles, slide size, languages), the bibliography, LaTeX macros, night mode.' },
            { target: '#palette-field', title: 'Find anything: Ctrl+K', text: `Type what you want: an object to add ("table"), something to do ("present", "group"), a slide, a named object, a variable, or how to do something ("how languages"). ${key('palette')} opens it from anywhere.` },
            { target: '#help-menu', title: 'Text underneath', text: `Every project is a readable text file, the .gl file: ${key('glFile')} shows it next to the slide, and editing it changes the slide. Help (?) has the tutorials, the keyboard shortcuts (${key('shortcuts')}, all changeable) and the format's reference.` },
        ],
    },
    {
        id: 'languages', title: 'Languages and translations', keywords: ['language', 'translate', 'translation', 'versions', 'french', 'spanish', 'audience', 'multilingual', 'langue', 'idioma'],
        steps: () => [
            { do: 'settings:close', target: '.sidebar-btn[data-action="open-project-settings"]', title: 'Languages and versions', text: 'A file can hold several languages, or audiences (general, expert). They start in Project settings, at the bottom left.' },
            { do: 'settings:versions', target: '#project-settings-modal .settings-tab[data-tab="versions"]', title: 'Project settings → Versions', text: 'The Versions tab declares them: languages, and any other kind of version, such as an audience.' },
            { target: ['#project-settings-modal [data-lang-add]', '#project-settings-modal [data-new-value="lang"]'], around: '.prop-inline', title: 'Adding a language', text: 'Choose the language the file is written in and one to add, then ＋ Language. With languages already there, pick another and ＋ Add. The first value is the default.' },
            { do: 'settings:close', target: ['#version-pickers', '#editor-toolbar'], title: 'The language shown', text: 'Once there, a selector in the toolbar chooses the language shown and edited: what you type goes to it, and what isn\'t translated yet shows the default\'s words.' },
            { target: ['#translations-btn', '.sidebar-footer'], title: '🌐 Translations', text: 'Every text in each language in one table: what is missing, Translate (offline, on your computer) for a whole column, ✓ to accept a machine translation, a CSV for a translator.' },
        ],
    },
    {
        id: 'styles', title: 'Styles: the same look on many objects', keywords: ['style', 'font', 'colour', 'color', 'theme', 'look', 'format', 'title style'], needs: 'text',
        steps: () => [
            { target: '.properties-sidebar [data-prop="style"]', around: '.prop-group', title: 'A text\'s style', text: 'A style is a named set of settings (size, font, colour…): every object with it follows when the style changes. Pick one here for the selected text.' },
            { target: '.properties-sidebar [data-action="style-from-element"]', title: 'A style from this object', text: 'Set a text as you like, then make a style of it: the other texts can take it.' },
            { do: 'settings:styles', target: '#project-settings-modal .settings-tab[data-tab="styles"]', title: 'Project settings → Styles', text: 'All the styles, changed in one place; the Defaults and Colors tabs set what objects without a style use, and the theme colours (@primary, @accent…).' },
            { do: 'settings:close', target: '.sidebar-btn[data-action="open-project-settings"]', title: 'Reaching them again', text: 'Project settings, at the bottom left.' },
        ],
    },
    {
        id: 'macros', title: 'Components: reusable pieces', keywords: ['macro', 'reuse', 'component', 'template', 'instance', 'library', 'define'], needs: '*',
        steps: () => [
            { target: '.properties-sidebar [data-action="make-macro"]', title: 'Make Component', text: 'Select one or several objects, then Make Component: they become a piece you can place again. Each copy (an instance) follows the component\'s definition.' },
            { do: 'menu:macros', target: '.toolbar-dropdown[data-category="macros"].open .toolbar-menu', title: 'Placing one', text: 'Components ▾ in the toolbar lists the project\'s components, drawn small: click one to add an instance.' },
            { do: 'menu:close', target: '#slide-canvas', title: 'One instance, or all', text: 'Select an instance: Edit definition (in its panel) changes them all. Double-click it to change only this one: its own text or colour.' },
            { target: '.sidebar-btn[data-action="open-project-files"]', title: 'Where they live', text: 'Components are kept in macros.gl, a library the project imports: 🗂 Project files → Libraries opens it, as text.' },
        ],
    },
    {
        id: 'follow', title: 'Making something follow a variable', keywords: ['variable', 'slider', 'interactive', 'follow', 'formula', 'bind', 'animate', 'checkbox', 'dynamic'], needs: '*',
        steps: () => [
            { do: 'menu:interactive', target: '.toolbar-dropdown[data-category="interactive"].open .toolbar-menu', title: 'Inputs set variables', text: 'Sliders, checkboxes, number and text boxes, choices and animations each set a variable, here, while presenting and in the exported HTML.' },
            { do: ['menu:close', 'context'], target: '#gl-context-menu.open', title: 'Follow a variable…', text: 'Right-click any object → Follow a variable…: its position, size, opacity, colour or visibility follows a formula, such as x = 150 + 650*t.' },
            { do: 'context:close', target: '.sidebar-btn[data-action="open-project-settings"]', title: 'Values from your results', text: 'Project settings → Variables lists them, and links a JSON or CSV file your script writes: the slides follow when it changes. In a text, .name shows a variable\'s value.' },
        ],
    },
    {
        id: 'linked-files', title: 'Figures and tables that follow your files', keywords: ['figure', 'image', 'picture', 'csv', 'data', 'link', 'sync', 'update', 'reload', 'results', 'file'],
        steps: () => [
            { target: ['#editor-toolbar [data-type="figure"]', '#editor-toolbar'], title: 'A figure from a file', text: 'Figure (or dropping a picture on the window) copies it into the project\'s figures/ folder and keeps following the original: when your script redraws the plot, the slide updates.' },
            { do: 'menu:text', target: '.toolbar-dropdown[data-category="text"].open .toolbar-menu', title: 'A table from a CSV', text: 'Text ▾ → Table from a CSV file: the table follows the file, copied into data/. Dropping a CSV on the window offers a table, a plot or a choice.' },
            { do: 'menu:close', target: '.sidebar-btn[data-action="open-project-files"]', title: 'Your files', text: '🗂 Project files shows the figures and data of the project, what uses each, which are linked, and cleans up the rest.' },
        ],
    },
    {
        id: 'bibliography', title: 'Citations and a bibliography', keywords: ['cite', 'citation', 'bibliography', 'bibtex', 'reference', 'zotero', 'bib'],
        steps: () => [
            { target: '.sidebar-btn[data-action="open-bib"]', title: 'The BibTeX entries', text: 'Paste them from Zotero, Google Scholar or a journal: they are saved as bibliography.bib next to the .gl file.' },
            { target: '#citestyle-select', title: 'Numbered or author–year', text: 'How citations look: [1], or (Cauchy, 1847).' },
            { target: '#slide-canvas', title: 'Citing', text: 'In a text, typing \\cite{ lists the entries. A text holding \\printbibliography lists what the slides cite, continued on the next slides when long.' },
        ],
    },
    {
        id: 'export', title: 'Exporting: HTML and PDF', keywords: ['export', 'html', 'pdf', 'share', 'publish', 'print', 'save as', 'web'],
        steps: () => [
            { target: '[data-action="export-html"]', title: 'HTML', text: 'One file that plays in any browser, with the fonts, the interactive parts and the pages it links to inside; or a folder of files to put online.' },
            { target: '[data-action="export-pdf"]', title: 'PDF', text: 'A vector PDF, one page per build step (for a page: A4 sheets, no object cut at a sheet\'s end).' },
            { target: ['#version-pickers', '[data-action="export-html"]'], title: 'With languages', text: 'A file in several languages exports them all, with a selector in the reader\'s language; the dialog chooses which.' },
        ],
    },
    {
        id: 'source', title: 'The .gl file underneath', keywords: ['source', 'text', 'code', 'gl file', 'git', 'edit text', 'format', 'raw'],
        steps: () => [
            { target: '#help-menu', title: 'Everything is text', text: `A project is one readable text file, saved as you work: ${key('glFile')} shows it next to the slide. Change a number there and the slide follows; move the object and the text follows.` },
            { target: '#slide-canvas', title: 'From an object to its line', text: 'Right-click an object → Go to Gluon file: the source opens at its line. Help → Gluon format reference describes every line.' },
        ],
    },
];

/** Every tour: the built-in ones and those elements bring; for the kind of file open first. */
export function allTours() {
    const fromElements = ElementRegistry.types().filter(def => def.tour).map(def => ({ ...def.tour, id: def.tour.id || def.type, needs: def.tour.needs || def.type, element: def.type }));
    const fromTypes = docEditors().flatMap(([type, e]) => (e.tours || []).map(t => ({ docTypes: [type], ...t })));
    const all = [...TOURS, ...fromTypes, ...fromElements];
    const here = docType();
    return [...all.filter(t => !t.docTypes || t.docTypes.includes(here)), ...all.filter(t => t.docTypes && !t.docTypes.includes(here))];
}

// ---------- what steps open ----------

/** The object the tour shows things on (its slide and id), kept to select it again. */
let subject = null;

function selectSubject() {
    if (!subject) return;
    if (session.currentSlideIndex !== subject.page) pageHook('goToPage', subject.page);
    const els = state.slides[subject.page] ? state.slides[subject.page].elements : [];
    const i = els.findIndex(e => e.id === subject.id);
    if (i < 0) return;
    setSelectedElementIndices([i], i);
    renderEditor();
}

const settings = () => import('./projectSettings.js');

function closeMenus() {
    document.querySelectorAll('.toolbar-dropdown.open').forEach(d => d.classList.remove('open'));
}

const ACTIONS = {
    settings: async (tab) => {
        if (tab === 'close') return (await settings()).closeProjectSettings();
        (await settings()).openProjectSettings(tab);
    },
    menu: async (category) => {
        closeMenus();
        if (category === 'close') return;
        const d = document.querySelector(`#editor-toolbar .toolbar-dropdown[data-category="${category}"]`);
        const btn = d && (d.querySelector('.toolbar-split-caret') || d.querySelector('.toolbar-btn'));
        if (btn) btn.click();
    },
    context: async (arg) => {
        const menu = document.getElementById('gl-context-menu');
        if (arg === 'close') { if (menu) menu.classList.remove('open'); return; }
        selectSubject();
        const node = subject && document.querySelector(`#slide-canvas [data-element-id="${subject.id}"]`);
        if (!node) return;
        const r = node.getBoundingClientRect();
        node.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
    },
    translations: async (arg) => {
        if (arg === 'close') { document.getElementById('translations-modal')?.classList.remove('show'); return; }
        (await import('../editor/translations.js')).openTranslations();
    },
    deselect: async () => {
        setSelectedElementIndices([], null);
        renderEditor();
    },
    select: async () => selectSubject(),
};

/** Carries out a step's `do` ('settings:styles', 'menu:close'…). */
async function act(what) {
    const [name, arg] = String(what).split(':');
    if (ACTIONS[name]) await ACTIONS[name](arg);
}

// ---------- starting one ----------

/** An object of `type` ('*': any) on the slide shown, else on another: { page, id }, or null. */
function findSubject(type) {
    const match = (e) => (type === '*' || e.type === type) && !e.locked;
    const pages = state.slides.map((s, i) => i);
    const first = session.currentSlideIndex || 0;
    for (const page of [first, ...pages.filter(i => i !== first)]) {
        const el = (state.slides[page] && state.slides[page].elements || []).find(match);
        if (el) return { page, id: el.id };
    }
    return null;
}

/** Runs tour `id`; false when there is none. */
export async function startTourById(id) {
    const tour = allTours().find(t => t.id === id);
    if (!tour) return false;
    subject = null;
    // a tour shows the editor: without a file open (or one of another kind than it is about), a scratch one
    const project = await import('./project.js');
    if (tour.docTypes && !tour.docTypes.includes(editorOpen() ? docType() : 'none')) {
        // a file of that kind to show it on: its tutorial (a project, not files), else an empty one
        const t = editorOf(tour.docTypes[0]).tutorial;
        if (t && !t.files) await project.openTutorial(tour.docTypes[0]);
        else await project.openScratchProject(`Show me how: ${tour.title}`);
    } else if (!editorOpen()) {
        await project.openScratchProject(`Show me how: ${tour.title}`);
    }
    if (tour.needs) {
        subject = findSubject(tour.needs);
        if (!subject) {
            // nothing of the kind in your file: a scratch project with one (yours is left alone)
            await project.openScratchProject(`Show me how: ${tour.title}`);
            insertElement(tour.needs === '*' ? 'shape' : tour.needs, { x: 300, y: 300 });
            const els = state.slides[0].elements;
            subject = els.length ? { page: 0, id: els[els.length - 1].id } : null;
        }
        selectSubject();
    }
    runTour(tour.steps(), { act, onEnd: () => { closeMenus(); ACTIONS.context('close'); } });
    return true;
}

/** Each tour's steps (for the test that runs them all). */
export function tourSteps(id) {
    const tour = allTours().find(t => t.id === id);
    return tour ? tour.steps() : null;
}
