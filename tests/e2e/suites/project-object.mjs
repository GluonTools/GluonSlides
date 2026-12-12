// A project compiled from its object (core/project.js) while another is
// open: drawing and exporting take the project they draw (their last
// parameter), so the export of B built with project A open is the export
// of B opened in the app, and A is left as it was. A and B clash on
// purpose: the same palette, style, macro, variable and TeX macro names
// with other values, another slide size, dark mode, another bibliography.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { launchBrowser, BASE_URL, REPO_DIR } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + x : ''}`);
const app = (fn, arg) => page.evaluate(fn, arg);

const DECK = join(REPO_DIR, 'tests', 'golden', 'decks', 'features');
const files = {
    '/p/B/B.gl': readFileSync(join(DECK, 'features.gl'), 'utf-8'),
    '/p/B/bibliography.bib': readFileSync(join(DECK, 'bibliography.bib'), 'utf-8'),
    '/p/B/macros.tex': String.raw`\newcommand{\R}{\mathbb{R}}`,
    '/p/B/data/runs.csv': readFileSync(join(DECK, 'data', 'runs.csv'), 'utf-8'),
    '/p/A/A.gl': `.project {Alpha} version:2 width:1280 height:960 darkmode:yes citestyle:authoryear nextid:20 author:"Someone Else"
.palette primary:#dc2626 accent:#16a34a muted:#a855f7
.vars alpha:7 mu:2
.style.text {title} fontSize:20 fontColor:@accent textAlign:right
.define {badge} width:100 height:100
\t.shape name:frame x:0 y:0 width:100 height:100 bg:@muted
.slide {Alpha one} id:1
.text id:2 style:title x:100 y:100 width:800 height:200
\tAlpha \\var{alpha} $\\R$ \\cite{other2020}
.macro.badge id:3 x:100 y:400 width:300 height:300
.text id:4 x:500 y:400 width:600 height:300
\t\\printbibliography
`,
    '/p/A/bibliography.bib': '@book{other2020, author = {Other, Ann}, title = {Another Book}, publisher = {Elsewhere}, year = 2020}',
    '/p/A/macros.tex': String.raw`\newcommand{\R}{\mathcal{R}}`,
};

await page.addInitScript((files) => {
    const ok = (o = {}) => Promise.resolve({ success: true, ...o });
    const csv = (text) => {
        const lines = text.trim().split(/\r?\n/).map(l => l.split(','));
        const rows = lines.slice(1).map(r => r.map(v => (v !== '' && Number.isFinite(Number(v)) ? Number(v) : v)));
        return { header: lines[0], rows, total: rows.length, mtime: 1 };
    };
    window.pywebview = { api: {
        load_project_at: (p) => (files[p] ? ok({ content: files[p] }) : Promise.resolve({ success: false, error: 'no such file' })),
        save_project_data: () => ok(),
        load_text_file: (folder, f) => (files[`${folder}/${f}`] !== undefined ? ok({ content: files[`${folder}/${f}`] }) : Promise.resolve({ success: false })),
        save_text_file: () => ok(),
        read_plot_data: (folder, f) => (files[`${folder}/${f}`] !== undefined ? ok(csv(files[`${folder}/${f}`])) : Promise.resolve({ success: false, error: 'missing' })),
        refresh_plot_data: () => ok({ updated: [] }),
        refresh_vars: () => ok({ updated: [] }),
        load_figure_data_uri: (folder, f) => ok({ data_uri: `data:image/png;base64,${btoa(folder + '/' + f)}` }),
        get_recent_projects: () => ok({ projects: [] }), add_recent_project: () => ok(),
        get_inspector_settings: () => ok({ settings: null }), save_inspector_settings: () => ok(),
        list_project_fonts: () => ok({ fonts: [] }), list_system_fonts: () => ok({ families: [] }),
        system_font_faces: () => ok({ fonts: [] }),
        read_clipboard: () => ok(), set_clipboard_text: () => ok(),
    } };
    window.dispatchEvent(new Event('pywebviewready'));
}, files);
await page.goto(`${BASE_URL}/index.html`);
await page.waitForTimeout(400);

const open = (p) => app(async (p) => (await import('/ui/project.js')).openProjectByPath(p), p);
/** The open project's export, once its data files are read (and drawn again with them). */
const exportOpen = () => app(async () => {
    const { getExportHtmlString } = await import('/export/html.js');
    const { whenDataLoaded } = await import('/core/plotData.js');
    await getExportHtmlString();
    await whenDataLoaded();
    return getExportHtmlString();
});
/** Project `path` built as an object and exported, whatever is open. */
const compile = (path) => app(async (path) => {
    const { loadProject } = await import('/core/project.js');
    const { getExportHtmlString } = await import('/export/html.js');
    const { whenDataLoaded } = await import('/core/plotData.js');
    const p = await loadProject(path);
    await getExportHtmlString({}, p);
    await whenDataLoaded();
    return getExportHtmlString({}, p);
}, path);
const openName = () => app(async () => (await import('/core/state.js')).state.projectName);

// SVG marker ids count the paths drawn in the page so far (elements/path): not the project's
const same = (a, b) => a.replace(/gl-m\d+-/g, 'gl-m-') === b.replace(/gl-m\d+-/g, 'gl-m-');
// a line per tag, for a readable first difference
const lines = (html) => html.replace(/gl-m\d+-/g, 'gl-m-').replace(/></g, '>\n<').split('\n');
function firstDifference(a, b) {
    const x = lines(a), y = lines(b);
    const i = x.findIndex((l, k) => l !== y[k]);
    return i < 0 ? (x.length === y.length ? '' : `lengths ${x.length} / ${y.length}`) : `line ${i}: ${x[i].slice(0, 200)}  ≠  ${String(y[i]).slice(0, 200)}`;
}

await open('/p/B/B.gl');
await page.waitForTimeout(300);
const openedB = await exportOpen();
check('B opened and exported', (await openName()) === 'Features' && openedB.includes('Badge') && openedB.includes('Knuth'));

await open('/p/A/A.gl');
await page.waitForTimeout(300);
check('A open', (await openName()) === 'Alpha');
const openedA = await exportOpen();

const compiledB = await compile('/p/B/B.gl');
check('B compiled from its object while A is open: the export of B opened', same(compiledB, openedB), firstDifference(compiledB, openedB));
check('…nothing of A in it', ['Alpha', 'Another Book', 'Someone Else', '#a855f7'].every(s => !compiledB.includes(s)), ['Alpha', 'Another Book', 'Someone Else', '#a855f7'].filter(s => compiledB.includes(s)).join(', '));

check('A still open, unchanged', (await openName()) === 'Alpha');
const againA = await exportOpen();
check('A exports as before', same(againA, openedA), firstDifference(againA, openedA));
check('the canvas still draws A', await page.$eval('#slide-canvas', n => n.textContent.includes('Alpha')).catch(() => false));

const compiledA = await compile('/p/A/A.gl');
check('A compiled from its object: its export opened', same(compiledA, openedA), firstDifference(compiledA, openedA));

check('no page errors', errors.length === 0, errors.join(' | '));
console.log(out.join('\n'));
await browser.close();
