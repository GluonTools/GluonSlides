// Help (ui/help.js, ui/tour.js, types/slides/tutorial.js, core/shortcuts.js): the
// tutorial presentation opens (from the start screen's Tutorial menu)
// and is a valid project; the ? menu (a tutorial per kind of file); the
// keyboard shortcuts dialog changes a shortcut (and the key works, the
// old one doesn't, a key taken from another command moves); the tour
// walks through and stops; Ctrl+E shows the .gl file.
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + x : ''}`);
const app = (fn, arg) => page.evaluate(fn, arg);
const shot = (name) => page.screenshot({ path: `tests/e2e/output/help-${name}.png` });

await page.goto(`${BASE_URL}/index.html`);
await page.waitForTimeout(300);

// ---------- the tutorial, from the start screen ----------
await page.click('[data-action="help"][data-arg="tutorial-menu"]');
await page.waitForTimeout(150);
const tutorialChoices = await app(() => [...document.querySelectorAll('#gl-context-menu.open button')].map(b => b.textContent.trim()));
check('the start screen\'s Tutorial: one for each kind of file', JSON.stringify(tutorialChoices) === JSON.stringify(['▭Slides: a presentation', '▯A page', '⧉A site']), JSON.stringify(tutorialChoices));
await page.click('#gl-context-menu.open button:has-text("Slides: a presentation")');
await page.waitForTimeout(400);
const tut = await app(async () => {
    const { state, session } = await import('/tests/e2e/page-api.js');
    const all = state.slides.flatMap(s => s.elements);
    return {
        name: state.projectName, slides: state.slides.map(s => s.title), path: state.projectPath,
        masters: state.masters.length, connector: all.find(e => e.type === 'path'),
        notes: state.slides.find(s => s.title === 'Builds').notes || '',
        types: [...new Set(all.map(e => e.type))].sort().join(','),
        hint: (all.find(e => e.id === 23) || {}).content,
        paragraphs: document.querySelectorAll('#slides-thumb-list p').length,
        editor: document.getElementById('editor-view').classList.contains('active'),
    };
});
check('the tutorial opens in the editor', tut.editor && tut.name === 'GluonSlides tutorial', JSON.stringify(tut.name));
check('…its slides', tut.slides.length === 18 && tut.slides[0] === 'Welcome' && tut.slides.includes('Your data') && tut.slides.includes('Try it: drop a file') && tut.slides.includes('Things that follow') && ['Layouts', 'Rows and columns', 'References', 'Reusable pieces'].every(t => tut.slides.includes(t)) && tut.slides.includes('Languages') && tut.slides[17] === 'Next steps', JSON.stringify(tut.slides));
check('…not saved anywhere', !tut.path);
check('…a master, notes, and every kind of object', tut.masters === 1 && tut.notes.includes('Speaker notes') && tut.types === 'checkbox,colorkey,columns,figure,glue,group,macro,path,plot,shape,slider,table,text', tut.types);
check('…the connector attached by name', tut.connector && tut.connector.from === '{Data}@right' && tut.connector.to === '{Model}@left' && tut.connector.width > 300, JSON.stringify(tut.connector));
check('…blank lines between paragraphs kept', /highlights\.\n\nTyping/.test(tut.hint || ''), JSON.stringify(tut.hint));
const tutPlot = await app(async () => {
    const { state, session } = await import('/tests/e2e/page-api.js');
    (await import('/tests/e2e/editor-api.js')).selectSlide(state.slides.findIndex(s => s.title === 'Interactive'));
    await new Promise(r => setTimeout(r, 150));
    const svg = document.querySelector('#slide-canvas .element-plot svg.gl-plot-svg');
    return svg ? { errors: [...svg.querySelectorAll('g[fill="#dc2626"] text')].map(t => t.textContent), bars: svg.querySelectorAll('svg.gl-plot-area rect').length } : null;
});
check('…its plot draws (histogram and curves), no error', tutPlot && !tutPlot.errors.length && tutPlot.bars > 20, JSON.stringify(tutPlot));
const tutData = await app(async () => {
    const { state, session } = await import('/tests/e2e/page-api.js');
    (await import('/tests/e2e/editor-api.js')).selectSlide(state.slides.findIndex(s => s.title === 'Your data'));
    await new Promise(r => setTimeout(r, 200));
    const lines = [...document.querySelectorAll('#slide-canvas .element-plot svg path[stroke-linejoin]')].map(p => p.getAttribute('stroke'));
    const swatches = [...document.querySelectorAll('#slide-canvas .element-colorkey .gl-key-swatch')].map(sw => sw.style.background);
    const next = /Next slide:/.test(document.querySelector('#slide-canvas').textContent);
    return { lines, keys: swatches.length, next };
});
check('"Your data": a line per run in the colour key\'s colours, pointing to the Try it slide', tutData.lines.length === 3 && new Set(tutData.lines).size === 3 && tutData.keys === 3 && tutData.next, JSON.stringify(tutData));
const tutFollow = await app(async () => {
    const { state, session } = await import('/tests/e2e/page-api.js');
    (await import('/tests/e2e/editor-api.js')).selectSlide(state.slides.findIndex(s => s.title === 'Things that follow'));
    await new Promise(r => setTimeout(r, 200));
    const box = state.slides.find(s => s.title === 'Things that follow').elements.find(e => e.id === 124);
    const arrow = state.slides.find(s => s.title === 'Things that follow').elements.find(e => e.id === 126);
    return { x: box.x, bg: box.bg, arrowX: arrow.x, errors: box._formulaErrors || null };
});
check('"Things that follow": the box placed and coloured by t (0.3), the arrow attached', tutFollow.x === 345 && /^#[0-9a-f]{6}$/.test(tutFollow.bg) && !tutFollow.errors && Math.abs(tutFollow.arrowX - 585) < 2, JSON.stringify(tutFollow));
const tutMore = await app(async () => {
    const { state, session } = await import('/tests/e2e/page-api.js');
    const ed = await import('/tests/e2e/editor-api.js');
    const go = async (t) => { ed.selectSlide(state.slides.findIndex(s => s.title === t)); await new Promise(r => setTimeout(r, 250)); };
    const canvas = () => document.querySelector('#slide-canvas').textContent.replace(/\s+/g, ' ');
    await go('Layouts');
    const lay = state.slides[session.currentSlideIndex];
    const hung = lay.elements.filter(e => e.on).map(e => `${e.on}:${e.x > 900 ? 'right' : 'left'}`);
    await go('Rows and columns');
    const row = state.slides[session.currentSlideIndex].elements.filter(e => e.on === '147').map(e => e.x);
    await go('References');
    const refs = canvas();
    await go('Reusable pieces');
    const badges = [...document.querySelectorAll('#slide-canvas .element-macro')].map(m => m.textContent.trim());
    return { layout: lay.layout, hung, row, refs, badges };
});
check('"Layouts": a layout, the text in its left glue and the plot in its right one', tutMore.layout === 'text-figure' && JSON.stringify(tutMore.hung) === '["text:left","text:left","figure:right"]', JSON.stringify(tutMore));
check('"Rows and columns": three shapes spread along the row (in a column), in order', tutMore.row.length === 3 && tutMore.row[0] === 100 && tutMore.row[0] < tutMore.row[1] && tutMore.row[1] < tutMore.row[2], JSON.stringify(tutMore.row));
check('"References": the citations resolve from the tutorial\'s bibliography', /Cauchy \[1\]/.test(tutMore.refs) && /Kingma & Ba \[3\]/.test(tutMore.refs) && /Natural Gradient Works Efficiently/.test(tutMore.refs) && !/\[\?/.test(tutMore.refs), tutMore.refs.slice(0, 300));
check('"Reusable pieces": two instances of a macro, one with its own text', JSON.stringify(tutMore.badges) === '["Badge","Mine"]', JSON.stringify(tutMore.badges));
await app(async () => (await import('/tests/e2e/editor-api.js')).selectSlide(0));
check('no tour by itself in a browser', !(await page.$('.tour-layer')));
await shot('tutorial');

// ---------- the ? menu ----------
await page.click('#help-menu [data-help-toggle]');
await page.waitForTimeout(100);
const items = await app(() => [...document.querySelectorAll('#help-menu .toolbar-menu [data-help]')].map(b => b.dataset.help));
check('the ? menu', await page.isVisible('#help-menu .toolbar-menu') && items.join() === 'tour,howto,tutorial,tutorial-page,tutorial-site,shortcuts,glfile,format,guide', items.join());
const inWindow = await app(() => { const r = document.querySelector('#help-menu .toolbar-menu').getBoundingClientRect(); return r.right <= window.innerWidth && r.left >= 0; });
check('…inside the window', inWindow);
await shot('menu');

// ---------- the tour ----------
await page.click('#help-menu [data-help="tour"]');
await page.waitForTimeout(200);
check('the tour starts', await page.isVisible('.tour-card') && (await page.textContent('.tour-title')) === 'Welcome to GluonSlides');
await page.click('[data-tour="next"]');
await page.waitForTimeout(300);
const spot = await app(() => {
    const s = document.querySelector('.tour-spot').getBoundingClientRect();
    const t = document.querySelector('#slides-thumb-list').getBoundingClientRect();
    return Math.abs(s.left - (t.left - 6)) < 2 && Math.abs(s.width - (t.width + 12)) < 2;
});
check('…lights up the slides list', spot && (await page.textContent('.tour-title')) === 'Your slides');
await shot('tour');
let n = 0;
while (await page.$('.tour-layer') && n < 20) { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(60); n += 1; }
check('…→ goes through all the steps to the end', !(await page.$('.tour-layer')) && n === 8, String(n));
await page.click('#help-menu [data-help-toggle]');
await page.click('#help-menu [data-help="tour"]');
await page.keyboard.press('Escape');
check('…Esc stops it', !(await page.$('.tour-layer')));

// ---------- keyboard shortcuts ----------
const selectTwo = () => app(async () => {
    const { state, setSelectedElementIndices, session } = await import('/tests/e2e/page-api.js');
    state.slides = [{ id: 1, title: 'S', elements: [
        { type: 'shape', id: 5, x: 100, y: 100, width: 200, height: 100, bg: '#93c5fd' },
        { type: 'shape', id: 6, x: 400, y: 100, width: 200, height: 100, bg: '#fca5a5' },
    ] }];
    state.masters = [];
    (await import('/tests/e2e/editor-api.js')).selectSlide(0);
    setSelectedElementIndices([0, 1], 0);
    (await import('/tests/e2e/editor-api.js')).renderEditor();
    document.activeElement && document.activeElement.blur && document.activeElement.blur();
});
const groups = () => app(async () => (await import('/tests/e2e/page-api.js')).state.slides[0].elements.filter(e => e.type === 'group').length);

await page.keyboard.press('Control+/');
await page.waitForTimeout(150);
check('Ctrl+/ opens the shortcuts', await page.isVisible('#shortcuts-modal .shortcuts-modal'));
const groupRow = '#shortcuts-modal [data-record="group"]';
check('…Group is Ctrl+G', (await page.textContent(groupRow)).includes('Ctrl+G'));
await page.click(groupRow);
await page.keyboard.press('Control+k');
await page.waitForTimeout(100);
check('…changed to Ctrl+K', (await page.textContent(groupRow)).includes('Ctrl+K') && await page.isVisible('#shortcuts-modal [data-reset="group"]'));
await page.keyboard.press('Escape');
check('…Esc closes it', !(await page.isVisible('#shortcuts-modal .shortcuts-modal')));

await selectTwo();
await page.keyboard.press('Control+g');
await page.waitForTimeout(100);
check('the old keys do nothing', await groups() === 0);
await page.keyboard.press('Control+k');
await page.waitForTimeout(150);
check('the new keys group', await groups() === 1);

// a key taken from another command moves
await page.keyboard.press('F1');
await page.waitForTimeout(100);
await page.click('#shortcuts-modal [data-record="lock"]');
await page.keyboard.press('Control+k');
await page.waitForTimeout(100);
const note = await page.textContent('.shortcuts-note');
check('a key another command has: moves, with a note', note.includes('was used by Group') && (await page.textContent(groupRow)).includes('none'), note);
await page.click('#shortcuts-modal [data-reset-all]');
check('Reset all', (await page.textContent(groupRow)).includes('Ctrl+G') && !(await page.textContent('#shortcuts-modal [data-record="lock"]')).includes('Ctrl+K'));
const kept = await app(() => JSON.parse(localStorage.getItem('gluonslides.prefs') || '{}').shortcuts);
check('…kept in the preferences', kept && Object.keys(kept).length === 0, JSON.stringify(kept));
await page.keyboard.press('Escape');

// the panes' buttons say their keys
check('pane buttons show the shortcut', (await page.getAttribute('[data-arg="slides"].pane-btn', 'title')).includes('Ctrl+Alt+1'));

// ---------- Ctrl+E: the .gl file ----------
await page.mouse.click(5, 880);
await page.keyboard.press('Control+e');
await page.waitForTimeout(300);
const open = await app(() => document.querySelector('#gl-inspector-drawer')?.classList.contains('open'));
check('Ctrl+E shows the .gl file', open);
await shot('glfile');
await app(() => document.activeElement && document.activeElement.blur());
await page.keyboard.press('Control+e');
await page.waitForTimeout(200);
check('…and hides it again', !(await app(() => document.querySelector('#gl-inspector-drawer')?.classList.contains('open'))));

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
