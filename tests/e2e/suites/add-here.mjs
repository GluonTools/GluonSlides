// Where new objects go (editor/editor.js addElement, editor/addHere.js):
// from the toolbar or the search box, in the middle of what the canvas
// shows, free (not hung, also on a slide with a layout), the next one a
// little lower, never off the slide; a page scrolled down: there, in view.
// Right-click → ＋ Add here: the toolbar's kinds, then their entries (←
// Back), or Search…; the object's top-left corner at the click, hung from
// the glue there if any. The Select list of overlapping objects at the end
// of the menu, more than three in their own scrolled list.
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('dialog', d => { errors.push('dialog: ' + d.message()); d.dismiss(); });
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + x : ''}`);
const app = (fn, arg) => page.evaluate(fn, arg);
let printed = false;
process.on('exit', () => { if (!printed) console.log(out.join('\n')); });
await page.addInitScript(() => {
    const ok = (o = {}) => Promise.resolve({ success: true, ...o });
    window.pywebview = { api: {
        get_recent_projects: () => ok({ projects: [] }), add_recent_project: () => ok(),
        get_inspector_settings: () => ok({ settings: null }), save_inspector_settings: () => ok(),
        scratch_folder: () => ok({ folder: '/tmp/gluon-tutorial-a' }),
        save_project_data: () => ok(), save_text_file: () => ok(), load_text_file: () => Promise.resolve({ success: false, error: 'File not found' }),
        list_project_fonts: () => ok({ fonts: [] }), list_system_fonts: () => ok({ families: [] }),
    } };
});
await page.goto(`${BASE_URL}/index.html`);
await page.waitForTimeout(400);

const GL = `.project {A} version:2 width:1920 height:1080

.slide {Results} id:1 layout:text-figure split:40
.text id:3 on:text content:"Adam converges faster than SGD on every run."

.slide {Glues} id:6
.glue id:20 name:row x:100 y:600 width:1700 height:300 dir:right gap:40 fit:none
.shape id:21 on:row width:400 height:200
`;
await app(async (gl) => {
    await (await import('/ui/project.js')).openSampleProject();
    const { applyProjectData, parseProjectContent, state } = await import('/tests/e2e/page-api.js');
    applyProjectData(parseProjectContent(gl));
    state.gridSize = 0;
    (await import('/tests/e2e/editor-api.js')).selectSlide(0);
}, GL);
await page.waitForTimeout(300);

/** The object just added (selected) on the slide or page shown. */
const newest = () => app(async () => {
    const { state, session } = await import('/tests/e2e/page-api.js');
    const e = state.slides[session.currentSlideIndex].elements[session.selectedElementIndex];
    return { id: e.id, type: e.type, x: e.x, y: e.y, w: e.width, h: e.height, on: e.on || null };
});
const count = () => app(async () => { const { state, session } = await import('/tests/e2e/page-api.js'); return state.slides[session.currentSlideIndex].elements.length; });
const addText = () => page.click('[data-category="text"] .toolbar-split-main');
/** The screen point of canvas point (x, y). */
const at = (x, y) => app(([x, y]) => {
    const c = document.getElementById('slide-canvas');
    const r = c.getBoundingClientRect();
    const s = r.width / c.offsetWidth;
    return [r.left + x * s, r.top + y * s];
}, [x, y]);
const menu = () => app(() => [...document.querySelectorAll('#gl-context-menu.open > *')].map(n => n.className === 'gl-menu-heading' ? `#${n.textContent}` : n.className === 'gl-menu-sep' ? '-' : n.textContent.trim()));
const clickItem = (text) => page.click(`#gl-context-menu.open button:has-text("${text}")`);

// ---------- the toolbar: the middle, free ----------
await addText();
await page.waitForTimeout(150);
let n = await newest();
check('toolbar, on a slide with a layout: a text in the middle, not hung', n.type === 'text' && Math.abs(n.x + n.w / 2 - 960) <= 1 && Math.abs(n.y + n.h / 2 - 540) <= 1 && !n.on, JSON.stringify(n));
await addText();
await page.waitForTimeout(150);
const n2 = await newest();
check('…another: a little lower and to the right, not over it', n2.x === n.x + 30 && n2.y === n.y + 30, JSON.stringify([n, n2]));

// a busy slide: still on it
await app(async () => {
    const { state } = await import('/tests/e2e/page-api.js');
    for (let i = 0; i < 25; i++) state.slides[0].elements.push({ id: 900 + i, type: 'shape', x: 10 * i, y: 10, width: 50, height: 50 });
    (await import('/tests/e2e/editor-api.js')).renderEditor();
});
await page.click('[data-category="shapes"] > .toolbar-btn');
await page.click('[data-category="shapes"] .toolbar-menu button:has-text("Rectangle")');
await page.waitForTimeout(150);
n = await newest();
check('a slide with many objects: the new one on it', n.x >= 0 && n.y >= 0 && n.x + n.w <= 1920 && n.y + n.h <= 1080, JSON.stringify(n));

// the search box: the same
await app(async () => (await import('/ui/palette.js')).openPalette('ellipse'));
await page.waitForTimeout(150);
const before = await count();
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
n = await newest();
check('Ctrl+K → an ellipse: in the middle too', (await count()) === before + 1 && n.type === 'shape' && Math.abs(n.x + n.w / 2 - 960) <= 31 && Math.abs(n.y + n.h / 2 - 540) <= 31, JSON.stringify(n));

// ---------- right-click → Add here ----------
await app(async () => {
    const { state } = await import('/tests/e2e/page-api.js');
    state.slides[0].elements = state.slides[0].elements.filter(e => e.id === 3);
    (await import('/tests/e2e/editor-api.js')).selectSlide(1);
});
await page.waitForTimeout(200);
let [x, y] = await at(300, 200);
await page.mouse.click(x, y, { button: 'right' });
await page.waitForTimeout(150);
let items = await menu();
check('right-click on the canvas: ＋ Add here first', items[0] === '＋Add here ▸', JSON.stringify(items));
await clickItem('Add here');
await page.waitForTimeout(100);
items = await menu();
check('…the toolbar\'s kinds, then Search', items[0] === '#Add here' && ['📝Text ▸', '⬛Shapes ▸', '📈Plots ▸', '🎚️Interactive ▸'].every(t => items.includes(t)) && items.at(-1) === '🔍Search… (what to add)', JSON.stringify(items));
await clickItem('Shapes ▸');
await page.waitForTimeout(100);
items = await menu();
check('…a kind: its entries, ← Back', items[0] === '←Back' && items[1] === '#Shapes' && items.some(t => /Rectangle/.test(t)) && items.some(t => /Circle/.test(t)), JSON.stringify(items));
await clickItem('Back');
await page.waitForTimeout(100);
check('…Back: the kinds again', (await menu())[0] === '#Add here');
await clickItem('Shapes ▸');
await page.waitForTimeout(100);
await page.click('#gl-context-menu.open button:text-is("⬛Rectangle"), #gl-context-menu.open button:has-text("Rectangle") >> nth=0');
await page.waitForTimeout(200);
n = await newest();
check('…Rectangle: its top-left corner where the click was, free', n.type === 'shape' && Math.abs(n.x - 300) <= 2 && Math.abs(n.y - 200) <= 2 && !n.on, JSON.stringify(n));
check('…the menu closed', !(await app(() => !!document.querySelector('#gl-context-menu.open'))));

// with a grid: its corner on the grid
await app(async () => { (await import('/tests/e2e/page-api.js')).state.gridSize = 20; });
[x, y] = await at(303, 413);
await page.mouse.click(x, y, { button: 'right' });
await page.waitForTimeout(150);
await clickItem('Add here');
await page.waitForTimeout(100);
await clickItem('Shapes ▸');
await page.waitForTimeout(100);
await page.click('#gl-context-menu.open button:has-text("Rectangle") >> nth=0');
await page.waitForTimeout(200);
n = await newest();
check('…with a grid: the corner on it', n.x === 300 && n.y === 420, JSON.stringify(n));
await app(async () => { (await import('/tests/e2e/page-api.js')).state.gridSize = 0; });

// inside a glue: hung there
[x, y] = await at(1500, 750);
await page.mouse.click(x, y, { button: 'right' });
await page.waitForTimeout(150);
await clickItem('Add here');
await page.waitForTimeout(100);
await clickItem('Text ▸');
await page.waitForTimeout(100);
await page.click('#gl-context-menu.open button:has-text("Text Box")');
await page.waitForTimeout(200);
n = await newest();
check('right-click inside a glue → Add here: hung from it', n.type === 'text' && n.on === 'row', JSON.stringify(n));

// Search…: only what can be added, placed at the click
[x, y] = await at(200, 120);
await page.mouse.click(x, y, { button: 'right' });
await page.waitForTimeout(150);
await clickItem('Add here');
await page.waitForTimeout(100);
await clickItem('Search');
await page.waitForTimeout(200);
await page.keyboard.type('slider');
await page.waitForTimeout(150);
const kinds = await app(() => [...document.querySelectorAll('.palette-item .palette-kind')].map(k => k.textContent));
check('…Search: only things to add', kinds.length > 0 && kinds.every(k => k === 'Add' || k === 'Component'), JSON.stringify(kinds));
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
n = await newest();
check('…the one chosen at the click', n.type === 'slider' && Math.abs(n.x - 200) <= 2 && Math.abs(n.y - 120) <= 2, JSON.stringify(n));
await app(async () => (await import('/ui/palette.js')).openPalette('present'));
await page.waitForTimeout(150);
const normal = await app(() => [...document.querySelectorAll('.palette-item .palette-kind')].map(k => k.textContent));
check('…the box opened again by itself: everything', normal.some(k => k !== 'Add' && k !== 'Component'), JSON.stringify(normal));
await page.keyboard.press('Escape');
await page.waitForTimeout(100);

// ---------- Select: at the end; more than three, a list of its own ----------
await app(async () => {
    const { state } = await import('/tests/e2e/page-api.js');
    state.slides[1].elements = [1, 2, 3].map(i => ({ id: 70 + i, type: 'shape', name: `Card ${i}`, x: 1000 + i * 10, y: 100 + i * 10, width: 300, height: 200 }));
    (await import('/tests/e2e/editor-api.js')).renderEditor();
});
await page.waitForTimeout(150);
[x, y] = await at(1150, 200);
await page.mouse.click(x, y, { button: 'right' });
await page.waitForTimeout(150);
items = await menu();
check('three objects stacked: Select at the end of the menu, listed', JSON.stringify(items.slice(-4)) === JSON.stringify(['#Select', '▣Card 3', '▢Card 2', '▢Card 1']) && items[0] === '📄Go to Gluon file' && items.includes('＋Add here ▸'), JSON.stringify(items));
await page.keyboard.press('Escape');
await app(async () => {
    const { state } = await import('/tests/e2e/page-api.js');
    state.slides[1].elements.push(...[4, 5, 6, 7, 8].map(i => ({ id: 70 + i, type: 'shape', name: `Card ${i}`, x: 1000 + i * 10, y: 100 + i * 10, width: 300, height: 200 })));
    (await import('/tests/e2e/editor-api.js')).renderEditor();
});
await page.waitForTimeout(150);
await page.mouse.click(x, y, { button: 'right' });
await page.waitForTimeout(150);
items = await menu();
check('eight: one entry at the end, Select among 8 overlapping objects', items.at(-1) === '⧉Select among 8 overlapping objects ▸' && !items.includes('#Select'), JSON.stringify(items));
await clickItem('Select among');
await page.waitForTimeout(150);
items = await menu();
const scrolled = await app(() => { const m = document.querySelector('#gl-context-menu.open'); return m.classList.contains('scroll') && getComputedStyle(m).overflowY === 'auto'; });
check('…its list, top first, in a scrolled menu', items[0] === '#8 objects here, the top one first' && items[1] === '▣Card 8' && items.at(-1) === '▢Card 1' && scrolled, JSON.stringify(items));
await clickItem('Card 2');
await page.waitForTimeout(150);
const sel = await app(async () => { const { activeElements, getSelectedElementIndices } = await import('/editor-core/session.js'); return getSelectedElementIndices().map(i => activeElements()[i].name); });
check('…choosing one selects it', JSON.stringify(sel) === '["Card 2"]', JSON.stringify(sel));

// ---------- a page scrolled down: in view ----------
await app(async () => (await import('/ui/project.js')).openTutorial('page'));
await page.waitForTimeout(700);
await app(() => { document.getElementById('workspace-area').scrollTop = 1500; });
await page.waitForTimeout(200);
await addText();
await page.waitForTimeout(300);
n = await newest();
const seen = await app((id) => {
    const node = document.querySelector(`#slide-canvas > [data-element-id="${id}"]`);
    const r = node.getBoundingClientRect();
    const w = document.getElementById('workspace-area').getBoundingClientRect();
    return r.top >= w.top && r.bottom <= w.bottom && r.left >= w.left && r.right <= w.right;
}, n.id);
check('a page scrolled down: the new text where you look, free', seen && !n.on, JSON.stringify(n));

// ---------- a group entered: kept inside its frame ----------
const inGroup = await app(async () => {
    await (await import('/ui/project.js')).openSampleProject();
    const { state } = await import('/tests/e2e/page-api.js');
    state.slides[0].elements = [{ id: 70, type: 'group', x: 100, y: 100, width: 400, height: 200, frameWidth: 400, frameHeight: 200,
        children: [{ id: 71, type: 'shape', x: 0, y: 0, width: 100, height: 100 }] }];
    const ed = await import('/editor/editor.js');
    (await import('/editor/groupOps.js')).enterGroup(70);
    ed.renderEditor();
    ed.addElement('shape', null, { at: { x: -300, y: 900 } }); // a click outside the group
    const { activeElements } = await import('/editor-core/session.js');
    const el = activeElements().at(-1);
    return { n: activeElements().length, x: el.x, y: el.y, w: el.width, h: el.height };
});
check('a group entered, a click outside it: the object inside its frame', inGroup.n === 2 && inGroup.x >= 0 && inGroup.y >= 0 && inGroup.x + inGroup.w <= 400 + 0.5 && inGroup.y + inGroup.h <= Math.max(200, inGroup.h) + 0.5, JSON.stringify(inGroup));
await page.keyboard.press('Escape');

check('no errors', errors.length === 0, errors.join(' | '));
printed = true;
console.log(out.join('\n'));
await browser.close();
