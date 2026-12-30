// The source view's help and navigation: right-click → ❓ Help on a line
// shows its directive's section of docs/gluon-format.md in a panel
// (ui/glHelp.js, ui/glDocs.js), the parameter under the cursor
// highlighted, a layer's under its plot; Ctrl+click on a query's
// from:talk goes to the component drawing them, on a data file offers to
// open it or its folders (editor/inspector/index.js).
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + JSON.stringify(x) : ''}`);
const app = (fn, arg) => page.evaluate(fn, arg);
let printed = false;
process.on('exit', () => { if (!printed) console.log(out.join('\n')); });

await page.addInitScript(() => {
    window.__files = { '/p/cv/entries.gl': '.talk title:"Flow layouts" date:2024-05\n' };
    window.__opened = [];
    window.__setApi = () => {
        const ok = (o = {}) => Promise.resolve({ success: true, ...o });
        window.pywebview = { api: {
            load_text_file: (d, n) => (window.__files[`${d}/${n}`] !== undefined ? ok({ content: window.__files[`${d}/${n}`] }) : Promise.resolve({ success: false, error: 'File not found' })),
            read_plot_data: () => ok({ header: ['a', 'b'], rows: [['1', '2']], total: 1, mtime: 1 }),
            open_containing_folder: (f, p) => { window.__opened.push(['folder', p]); return ok(); },
            open_project_file: (f, p) => { window.__opened.push(['file', p]); return ok(); },
            open_url: (u) => { window.__opened.push(['url', u]); return ok(); },
        } };
    };
});
await page.goto(`${BASE_URL}/index.html`);
await page.waitForTimeout(300);
await app(async () => { await (await import('/ui/project.js')).openSampleProject(); });

const GL = `.project {CV} type:page glversion:5 width:1200
.include {entries.gl}
.function {talk} flow gap:4
	title date venue?:
	.text
		**.title**
.page {CV} id:1
.query id:3 from:talk where:"date > 2020" sort:-date
.query id:4 from:data/runs.csv as:table original:/home/me/exp/runs.csv
.plot id:5 x:0 y:0 width:400 height:300
	.line data:{data/runs.csv} x:a y:b
`;
await app(async (gl) => {
    window.__setApi();
    const { applyProjectData, parseProjectContent, state } = await import('/tests/e2e/page-api.js');
    applyProjectData(parseProjectContent(gl));
    state.projectFolder = '/p/cv';
    await (await import('/core/macros.js')).loadIncludedRecords(state);
    (await import('/tests/e2e/editor-api.js')).selectSlide(0);
    const m = await import('/editor/inspector/index.js');
    if (!m.isGlInspectorOpen()) m.toggleGlInspector();
}, GL);
await page.waitForTimeout(400);

/** Screen point of the first `word` on the line starting with `start` in the source view. */
const at = (start, word, offset = 1) => app(async ([start, word, offset]) => {
    const cm = document.querySelector('.gl-code-editor .CodeMirror').CodeMirror;
    const line = cm.getValue().split('\n').findIndex(l => l.startsWith(start));
    const ch = cm.getLine(line).indexOf(word) + offset;
    cm.scrollIntoView({ line, ch }, 80);
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); // scrolled and drawn
    const c = cm.charCoords({ line, ch }, 'window');
    return { x: c.left + 1, y: (c.top + c.bottom) / 2 };
}, [start, word, offset]);
const menu = () => app(() => [...document.querySelectorAll('#gl-context-menu.open button')].map(b => b.textContent.trim()));
const clickMenu = (label) => app((label) => [...document.querySelectorAll('#gl-context-menu.open button')].find(b => b.textContent.includes(label))?.click(), label);

// ---------- right-click → Help ----------
let p = await at('.query id:3', 'where');
await page.mouse.click(p.x, p.y, { button: 'right' });
await page.waitForTimeout(150);
const items = await menu();
check('right-click on a query\'s where: Help on it, first', /Help: \.query — where:/.test(items[0] || ''), items);
await clickMenu('Help: .query');
await page.waitForTimeout(400);
const panel = await app(() => {
    const p = document.getElementById('gl-help-panel');
    return p && {
        title: p.querySelector('.gl-help-title').textContent,
        here: p.querySelector('.gl-help-here-doc').textContent,
        row: p.querySelector('tr.gl-help-here')?.textContent || '',
        text: p.querySelector('.gl-help-body').textContent,
        tables: p.querySelectorAll('.gl-help-body table').length,
    };
});
check('the panel: the query\'s section of the format, rendered', panel && panel.title === 'query' && /Draws records one under the other/.test(panel.text) && panel.tables >= 1, panel);
check('…the parameter under the cursor highlighted, its short description on top', panel && /^\s*where/.test(panel.row) && /^where: Where — a formula/.test(panel.here), panel);
await app(() => document.querySelector('#gl-help-panel .gl-help-online').click());
await page.waitForTimeout(100);
check('…its section online, from the panel\'s link', (await app(() => window.__opened.at(-1))).join(' ') === 'url https://github.com/GluonTools/GluonSlides/blob/main/docs/gluon-format.md#query');
// a link inside the section: that section in the panel
await app(() => [...document.querySelectorAll('#gl-help-panel .gl-help-body a')].find(a => a.getAttribute('href') === '#include')?.click());
await page.waitForTimeout(200);
check('a link in it (#include): that section in the panel', await app(() => document.querySelector('#gl-help-panel .gl-help-title').textContent) === '.include');

// a plot's layer: the plot's section
p = await at('\t.line', 'line');
await page.mouse.click(p.x, p.y, { button: 'right' });
await page.waitForTimeout(150);
check('a plot\'s layer: Help on .line', (await menu()).some(t => /Help: \.line/.test(t)), await menu());
await clickMenu('Help: .line');
await page.waitForTimeout(300);
check('…the plot\'s section (the line has none of its own)', await app(() => document.querySelector('#gl-help-panel .gl-help-title').textContent) === 'plot');
await page.keyboard.press('Escape');
await page.waitForTimeout(100);
check('Esc closes the help, the source view stays open', !(await app(() => document.getElementById('gl-help-panel'))) && await app(async () => (await import('/editor/inspector/index.js')).isGlInspectorOpen()));

// ---------- Ctrl+click on a query ----------
p = await at('.query id:3', 'talk');
await page.keyboard.down('Control');
await page.mouse.click(p.x, p.y);
await page.keyboard.up('Control');
await page.waitForTimeout(400);
const jumped = await app(() => {
    const cm = document.querySelector('.gl-code-editor .CodeMirror').CodeMirror;
    return cm.getLine(cm.getCursor().line);
});
check('Ctrl+click on from:talk: the component drawing them', jumped.startsWith('.function {talk}'), jumped);

p = await at('.query id:4', 'runs.csv');
await page.keyboard.down('Control');
await page.mouse.click(p.x, p.y);
await page.keyboard.up('Control');
await page.waitForTimeout(300);
const fileItems = await menu();
check('Ctrl+click on a query\'s data file: open it, its folder, its original\'s folder',
    fileItems.some(t => /Open data\/runs\.csv/.test(t)) && fileItems.some(t => /Open the folder of data\/runs\.csv/.test(t)) && fileItems.some(t => /folder of its original \(runs\.csv\)/.test(t)), fileItems);
await clickMenu('folder of its original');
await page.waitForTimeout(100);
check('…its original\'s folder opened (a folder only)', (await app(() => window.__opened.at(-1))).join(' ') === 'folder /home/me/exp/runs.csv');

check('no page errors', errors.length === 0, errors);
console.log(out.join('\n'));
printed = true;
await browser.close();
