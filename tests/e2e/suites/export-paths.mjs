// An exported HTML file names no path of the computer it was made on:
// pictures and data are embedded, so the links to originals (a figure's
// originalPath, a choice's, a plot layer's or a table's original) and the
// folders of the project's copies are left out.
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + JSON.stringify(x) : ''}`);
const app = (fn, arg) => page.evaluate(fn, arg);

await page.addInitScript(() => {
    const ok = (o = {}) => Promise.resolve({ success: true, ...o });
    const RUNS = { header: ['step', 'loss'], rows: [['1', '0.9'], ['2', '0.5']], total: 2, mtime: 1 };
    window.pywebview = { api: {
        read_plot_data: (folder, path) => (path === 'data/runs.csv' ? ok(RUNS) : Promise.resolve({ success: false, error: 'no' })),
        refresh_plot_data: () => ok({ updated: [] }),
        refresh_linked_tables: () => ok({ updated: [] }),
        refresh_linked_figures: () => ok({ updated: [] }),
        load_figure_data_uri: () => ok({ data_uri: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' }),
        get_recent_projects: () => ok({ projects: [] }),
        get_inspector_settings: () => ok({ settings: null }),
        save_inspector_settings: () => ok(),
        list_project_fonts: () => ok({ fonts: [] }),
        list_system_fonts: () => ok({ families: [] }),
        save_project_data: () => ok(),
        save_text_file: () => ok(),
        load_text_file: () => Promise.resolve({ success: false }),
    } };
});
await page.goto(`${BASE_URL}/index.html`);
await app(async () => {
    await (await import('/ui/project.js')).openSampleProject();
    const { state } = await import('/tests/e2e/page-api.js');
    state.projectFolder = '/home/me/talk';
    state.projectPath = '/home/me/talk/talk.gl';
    state.slides = [{ id: 1, title: 'P', elements: [
        { type: 'figure', id: 2, x: 100, y: 100, width: 300, height: 200, filePath: 'figures/plot.png', originalPath: '/home/me/exp/plot.png', sync: 'yes' },
        { type: 'choice', id: 3, x: 100, y: 950, width: 500, height: 70, var: 'col', source: 'data/runs.csv', use: 'header', options: '', value: 'loss', original: '/home/me/exp/runs.csv' },
        { type: 'plot', id: 4, x: 500, y: 100, width: 800, height: 500, lang: 'python', code: '.line data:{data/runs.csv} original:"/home/me/exp/runs.csv" x:step y:loss' },
        { type: 'table', id: 5, x: 100, y: 650, width: 600, height: 200, data: { src: 'data/runs.csv', sync: 'yes', original: '/home/me/exp/runs.csv' }, rows: [['step', 'loss'], ['1', '0.9']] },
    ] }];
    state.nextId = 10;
    (await import('/tests/e2e/editor-api.js')).selectSlide(0);
});
await page.waitForTimeout(600);

const html = await app(async () => (await import('/export/html.js')).getExportHtmlString({ localAssets: true }));
const around = (re) => { const m = re.exec(html); return m ? html.slice(Math.max(0, m.index - 80), m.index + 60) : ''; };
check('the plot is drawn in the export (its rows embedded)', /data-gl-plot/.test(html) && /0\.9/.test(html));
check('no full path of this computer', !/\/home\/me/.test(html), around(/\/home\/me/));
check('no folder of the project either (figures/…, data/…)', !/(figures|data)\/(plot\.png|runs\.csv)/.test(html), around(/(figures|data)\/(plot\.png|runs\.csv)/));

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
