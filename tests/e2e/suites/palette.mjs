// The Ctrl+K box (ui/palette.js, ui/paletteSources.js, core/fuzzy.js) and
// the "Show me how" tours (ui/tours.js, ui/tour.js): the ranking (the
// title, then what else a thing is called, then letters in order); the
// box opens from Ctrl+K and from the field at the top right, finds
// objects to add, tours, commands, places, slides, named objects and
// variables, and runs them; what you pick often comes first. Every
// tour runs to its end with something lit up at each step and leaves
// the file as it was; a tour needing an object the file doesn't have
// opens a scratch project (yours untouched); a page's tour opens a page.
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { launchBrowser, BASE_URL, REPO_DIR } from '../helpers.mjs';

const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + x : ''}`);
const errors = [];

// ---------- the ranking (Node) ----------
const { rank, score } = await import(pathToFileURL(join(REPO_DIR, 'core/fuzzy.js')).href);
const items = [
    { title: 'Text box' }, { title: 'Two columns', keywords: ['text'] }, { title: 'Table', keywords: ['grid', 'csv'] },
    { title: 'Find in the project' }, { title: 'Context menu' }, { title: 'Présentation' },
];
const titles = (q) => rank(q, items).map(i => i.title);
check('ranking: the title first, then what else it is called', JSON.stringify(titles('text')) === '["Text box","Two columns","Context menu"]', JSON.stringify(titles('text')));
check('…a keyword finds it ("grid": Table)', titles('grid')[0] === 'Table', JSON.stringify(titles('grid')));
check('…letters in order ("colm": Two columns)', titles('colm')[0] === 'Two columns', JSON.stringify(titles('colm')));
check('…several words: each must match', JSON.stringify(titles('find project')) === '["Find in the project"]' && titles('find grid').length === 0, JSON.stringify(titles('find project')));
check('…case and accents don\'t count', titles('PRESENTATION')[0] === 'Présentation', JSON.stringify(titles('PRESENTATION')));
check('…nothing typed: all, the most used first', rank('', [{ title: 'a' }, { title: 'b', boost: 5 }])[0].title === 'b' && score('', { title: 'x' }) > 0, '');

// ---------- the app ----------
const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('dialog', d => { errors.push('dialog: ' + d.message()); d.dismiss(); });
const app = (fn, arg) => page.evaluate(fn, arg);
await page.goto(`${BASE_URL}/index.html`);
await page.waitForTimeout(400);
await app(async () => { await (await import('/ui/project.js')).openTutorialProject(); });
await page.waitForTimeout(500);
const list = (q) => app(async (q) => (await import('/ui/palette.js')).paletteEntries(q).slice(0, 6).map(e => `${e.kind}: ${e.title}`), q);
const serialize = () => app(async () => (await import('/tests/e2e/page-api.js')).serializeProject());

const field = await app(() => { const f = document.getElementById('palette-field'); const r = f.getBoundingClientRect(); return { shown: r.width > 0, top: r.top, right: window.innerWidth - r.right, keys: f.querySelector('kbd').textContent }; });
check('the field at the top right, in the tab bar, with its shortcut', field.shown && field.top < 10 && field.right < 20 && /K/.test(field.keys), JSON.stringify(field));
await page.keyboard.press('Control+k');
await page.waitForTimeout(150);
check('Ctrl+K opens the box, the cursor in it', await app(() => document.querySelector('#palette.show') && document.activeElement === document.querySelector('.palette-input')), '');
await page.keyboard.press('Escape');
await page.waitForTimeout(100);
check('…Esc closes it', await app(() => !document.querySelector('#palette.show')), '');
await page.click('#palette-field');
await page.waitForTimeout(150);
check('…and so does a click on the field', await app(() => !!document.querySelector('#palette.show')), '');
await page.keyboard.press('Escape');

// what it finds
let l = await list('grid');
check('"grid": a grid (Flow), then the tables to add', /^Add: Grid/.test(l[0]) && /^Add: Table/.test(l[1]), JSON.stringify(l));
l = await list('how lang');
check('"how …": only the tours ("how lang": Languages and translations)', JSON.stringify(l) === '["Show me how: Languages and translations"]', JSON.stringify(l));
l = await list('present');
check('"present": the command, then its tour', l[0] === 'Command: Present' && l.some(x => /Show me how: Presenting/.test(x)), JSON.stringify(l));
l = await list('builds');
check('a slide by its name ("builds")', l[0] === 'Slide: Builds', JSON.stringify(l));
l = await list('Model');
check('a named object ("Model")', l[0] === 'Object: Model', JSON.stringify(l));
l = await list('sigma');
check('a variable ("sigma")', l[0] === 'Variable: sigma', JSON.stringify(l));
l = await list('styles');
check('a place (Project settings → Styles) and the tour on styles', l.includes('Open: Project settings → Styles') && l.some(x => /Show me how: Styles/.test(x)), JSON.stringify(l));
l = await list('badge');
check('the project\'s macros, to place one', l.some(x => x === 'Component: badge'), JSON.stringify(l));
l = await list('group');
check('commands that need a selection only when there is one', !l.includes('Command: Group'), JSON.stringify(l));

// running them
const pick = async (q, title) => {
    await page.keyboard.press('Control+k');
    await page.waitForTimeout(100);
    await page.keyboard.type(q);
    await page.waitForTimeout(150);
    const i = await app((t) => [...document.querySelectorAll('.palette-item .palette-title')].findIndex(n => n.textContent === t), title);
    for (let k = 0; k < i; k++) await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
};
const where = () => app(async () => {
    const { state, session } = await import('/tests/e2e/page-api.js');
    const s = state.slides[session.currentSlideIndex];
    const el = s.elements[session.selectedElementIndices[0]];
    return { slide: s.title, type: el && el.type, name: el && el.name, var: el && el.var, count: s.elements.length };
});
await pick('builds', 'Builds');
let w = await where();
check('Enter on a slide: goes there', w.slide === 'Builds', JSON.stringify(w));
const before = w.count;
await pick('two col', 'Two columns');
w = await where();
check('Enter on an object to add: added and selected, as from the toolbar (two columns: a row, its two columns and their texts)', w.type === 'glue' && w.count === before + 5, JSON.stringify(w));
await app(async () => (await import('/editor-core/history.js')).undo && (await import('/editor-core/history.js')).undo());
await pick('Model', 'Model');
w = await where();
check('…on a named object: its slide, it (here: the group holding it) selected', w.slide === 'Objects' && (w.name === 'Model' || w.type === 'group'), JSON.stringify(w));
await pick('sigma', 'sigma');
w = await where();
check('…on a variable: the input that sets it, selected', w.slide === 'Interactive' && w.type === 'slider' && w.var === 'sigma', JSON.stringify(w));
await pick('night', 'Night mode (dark / light)');
const dark = await app(async () => (await import('/tests/e2e/page-api.js')).state.isDarkMode);
check('…on a command (a button\'s: night mode)', dark === true, String(dark));
await pick('night', 'Night mode (dark / light)');
await pick('gl file', 'Show / hide the .gl file (source)');
const inspector = await app(() => !!document.querySelector('#gl-inspector-drawer.open'));
check('…on a shortcut\'s command (Ctrl+E: the .gl file), by its keys', inspector, '');
await pick('gl file', 'Show / hide the .gl file (source)');
const first = await list('');
check('what is picked often comes first, with nothing typed', first.slice(0, 3).includes('Command: Night mode (dark / light)'), JSON.stringify(first.slice(0, 4)));

// ---------- every tour ----------
const tourIds = await app(async () => (await import('/ui/tours.js')).allTours().map(t => t.id));
check('the tours: the quick one, Show me how\'s, and those elements bring', ['overview', 'languages', 'styles', 'macros', 'builds', 'masters', 'follow', 'linked-files', 'bibliography', 'export', 'presenting', 'source', 'table', 'plot', 'page'].every(t => tourIds.includes(t)), tourIds.join(','));
const saved = await serialize();
const broken = [];
for (const id of tourIds.filter(t => t !== 'page')) {
    await app(async (id) => (await import('/ui/tours.js')).startTourById(id), id);
    await page.waitForTimeout(350);
    const steps = await app(async (id) => (await import('/ui/tours.js')).tourSteps(id).map(s => !!s.target), id);
    for (let i = 0; i < steps.length; i++) {
        const r = await app(() => ({ w: document.querySelector('.tour-spot').getBoundingClientRect().width, t: document.querySelector('.tour-title').textContent }));
        if (steps[i] && !(r.w > 0)) broken.push(`${id}: ${r.t}`);
        await page.click('[data-tour="next"]');
        await page.waitForTimeout(300);
    }
    if (await app(() => !!document.querySelector('.tour-layer'))) broken.push(`${id}: did not end`);
}
check('every tour runs to its end, something lit up at each step (a UI change that breaks one fails here)', broken.length === 0, JSON.stringify(broken));
const after = await serialize();
const tabs = await app(() => document.querySelectorAll('.project-tab').length);
check('…and the file is as it was (a tour shows, never changes), no scratch tab needed', after === saved && tabs === 1, `${after === saved} ${tabs}`);
check('…nothing left open by them (menus, dialogs)', await app(() => !document.querySelector('.toolbar-dropdown.open, #project-settings-modal.show, #gl-context-menu.open')), '');

// Back does again what a step needs
await app(async () => (await import('/ui/tours.js')).startTourById('languages'));
await page.waitForTimeout(300);
for (let i = 0; i < 3; i++) { await page.click('[data-tour="next"]'); await page.waitForTimeout(300); }
const closedAt3 = await app(() => !document.querySelector('#project-settings-modal.show'));
await page.click('[data-tour="back"]');
await page.waitForTimeout(350);
const back = await app(() => ({ settings: !!document.querySelector('#project-settings-modal.show'), title: document.querySelector('.tour-title').textContent }));
check('Back: what the step needs is opened again (languages: the settings)', closedAt3 && back.settings && back.title === 'Adding a language', JSON.stringify(back));
await page.keyboard.press('Escape');
await app(async () => (await import('/ui/projectSettings.js')).closeProjectSettings());

// (c): a file without a table
await app(async () => {
    const { state } = await import('/tests/e2e/page-api.js');
    state.slides.forEach(s => { s.elements = s.elements.filter(e => e.type !== 'table'); });
});
const mine = await serialize();
await app(async () => (await import('/ui/tours.js')).startTourById('table'));
await page.waitForTimeout(600);
const scratch = await app(async () => {
    const { state, session } = await import('/tests/e2e/page-api.js');
    const el = state.slides[0].elements[session.selectedElementIndices[0]];
    return { tabs: document.querySelectorAll('.project-tab').length, name: state.projectName, path: state.projectPath, selected: el && el.type, lit: document.querySelector('.tour-spot').getBoundingClientRect().width > 0 };
});
check('a tour needing a table, in a file without one: a scratch project with a table, in a tab of its own', scratch.tabs === 2 && /^Show me how/.test(scratch.name) && !scratch.path && scratch.selected === 'table' && scratch.lit, JSON.stringify(scratch));
await page.keyboard.press('Escape');
await app(async () => (await import('/ui/tabs.js')).switchTab(0));
await page.waitForTimeout(400);
check('…your file untouched', (await serialize()) === mine, '');

// a page's tour from slides: a page
await app(async () => (await import('/ui/tours.js')).startTourById('page'));
await page.waitForTimeout(700);
const pg = await app(async () => ({ type: (await import('/tests/e2e/page-api.js')).state.docType, lit: document.querySelector('.tour-spot').getBoundingClientRect().width > 0 }));
check('a page\'s tour from a presentation: opens a page to show it on', pg.type === 'page' && pg.lit, JSON.stringify(pg));
await page.keyboard.press('Escape');

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
