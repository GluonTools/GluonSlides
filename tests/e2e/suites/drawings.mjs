// Big drawings and paths from files (core/drawings.js, elements/path):
// a path of more than 20 points moves to drawings.gl as a definition
// (the same drawing defined once), the slide keeps an instance; 🗂
// Project files offers it; a path drawn from two columns of a CSV, fitted
// to its box, y up, followed like plot data.
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + JSON.stringify(x) : ''}`);
const app = (fn, arg) => page.evaluate(fn, arg);

await page.addInitScript(() => {
    const ok = (o = {}) => Promise.resolve({ success: true, ...o });
    window.__saved = {};
    window.__outline = { header: ['t', 'x', 'y'], rows: [['0', '0', '0'], ['1', '2', '0'], ['2', '2', '1'], ['3', '0', '1']], total: 4, mtime: 1 };
    window.pywebview = { api: {
        read_plot_data: (folder, path) => (path === 'data/outline.csv' ? ok(window.__outline) : Promise.resolve({ success: false, error: 'no file' })),
        refresh_plot_data: (folder, items) => ok({ updated: items.filter(i => i.src === 'data/outline.csv' && i.mtime !== window.__outline.mtime).map(i => ({ src: i.src, success: true, ...window.__outline })) }),
        select_table_file: () => ok({ path: '/home/me/exp/outline.csv' }),
        link_plot_data: (folder, src) => ok({ relative_path: 'data/outline.csv', original: src, ...window.__outline }),
        save_text_file: (folder, name, text) => { window.__saved[name] = text; return ok(); },
        list_project_files: () => ok({ files: [] }),
        list_project_trash: () => ok({ entries: [] }),
        get_recent_projects: () => ok({ projects: [] }),
        get_inspector_settings: () => ok({ settings: null }),
        save_inspector_settings: () => ok(),
        list_project_fonts: () => ok({ fonts: [] }),
        list_system_fonts: () => ok({ families: [] }),
        save_project_data: () => ok(),
        load_text_file: () => Promise.resolve({ success: false }),
    } };
});
await page.goto(`${BASE_URL}/index.html`);
await app(async () => {
    await (await import('/ui/project.js')).openSampleProject();
    const { state } = await import('/tests/e2e/page-api.js');
    state.projectFolder = '/home/me/talk';
    state.gridSize = 0;
    const big = (x) => ({ type: 'path', x, y: 100, width: 300, height: 200, stroke: '#123456', strokeWidth: 3, closed: 'yes', fill: '#abcdef', points: Array.from({ length: 30 }, (_, i) => [0.5 + 0.5 * Math.cos(i / 30 * 6.283), 0.5 + 0.5 * Math.sin(i / 30 * 6.283)]) });
    state.slides = [
        { id: 1, title: 'A', elements: [{ ...big(100), id: 2 }, { type: 'path', id: 3, x: 600, y: 100, width: 200, height: 100, points: [[0, 0], [1, 1], [0, 1]] }] },
        { id: 4, title: 'B', elements: [{ ...big(900), id: 5, width: 600, height: 400, step: 2 }] },
    ];
    state.nextId = 10;
    (await import('/tests/e2e/editor-api.js')).selectSlide(0);
});
await page.waitForTimeout(200);

// ---------- 🗂 Project files: move big drawings ----------
await page.click('[data-action="open-project-files"]');
await page.waitForTimeout(250);
const btn = await app(() => document.querySelector('[data-pf-drawings]')?.textContent.trim());
check('Project files offers to move the big drawings (2 paths over 20 points)', btn === '🧹 Move 2 big drawings to drawings.gl', btn);
await page.click('[data-pf-drawings]');
await page.waitForTimeout(300);
const moved = await app(async () => {
    const { state } = await import('/tests/e2e/page-api.js');
    return {
        s1: state.slides[0].elements.map(e => e.type + (e.ref ? `:${e.ref}` : '')),
        s2: state.slides[1].elements.map(e => ({ type: e.type, ref: e.ref, width: e.width, step: e.step })),
        defs: Object.values(state.macros).filter(m => m.source === 'drawings.gl').map(m => ({ name: m.name, kids: m.children.length, points: m.children[0].points.length })),
        imports: state.imports,
    };
});
check('…each becomes an instance; the small path stays a path', JSON.stringify(moved.s1) === '["macro:drawing-1","path"]', moved.s1);
check('…the same drawing at another size, with its step: the same definition', moved.s2[0].type === 'macro' && moved.s2[0].ref === 'drawing-1' && moved.s2[0].width === 600 && moved.s2[0].step === 2, moved.s2);
check('…defined once in drawings.gl, imported by the project', moved.defs.length === 1 && moved.defs[0].points === 30 && moved.imports.includes('drawings.gl'), moved);
const lib = await app(() => window.__saved['drawings.gl'] || '');
check('…drawings.gl written: .define {drawing-1} with its outline', /\.define \{drawing-1\} width:300 height:200/.test(lib) && /\.path name:outline/.test(lib), lib.slice(0, 160));
const gl = await app(async () => (await import('/tests/e2e/page-api.js')).serializeProject());
check('…the slide keeps one line: .macro.drawing-1 … (no points)', /\.import \{drawings\.gl\}/.test(gl) && /\.macro\.drawing-1 id:2 x:100 y:100 width:300 height:200/.test(gl) && !/0\.9\d+ 0\.\d+\n\t0\.9/.test(gl), gl.split('\n').filter(l => /drawing|import/.test(l)));
await app(() => document.querySelector('[data-pf-close]')?.click());
await page.waitForTimeout(150);
const drawn = await app(() => Boolean(document.querySelector('#slide-canvas [data-element-id="2"] svg path')));
check('…and it still draws', drawn);

// ---------- a path from a CSV ----------
await app(async () => {
    const { state, setSelectedElementIndices } = await import('/tests/e2e/page-api.js');
    state.slides[0].elements.push({ type: 'path', id: 20, x: 200, y: 500, width: 400, height: 100, stroke: '#000', strokeWidth: 2, points: [[0, 0], [1, 1]] });
    setSelectedElementIndices([2], 2);
    (await import('/tests/e2e/editor-api.js')).renderEditor();
});
await page.waitForTimeout(200);
await page.click('#properties-body [data-path-op="link"]');
await page.waitForTimeout(400);
const linked = await app(async () => {
    const el = (await import('/tests/e2e/page-api.js')).state.slides[0].elements.find(e => e.id === 20);
    return { data: el.data, original: el.original, height: el.height, d: document.querySelector('#slide-canvas [data-element-id="20"] svg path')?.getAttribute('d'), info: document.querySelector('#properties-body .layer-file .prop-hint')?.textContent };
});
check('📄 Points from a CSV file…: linked (copied, followed), the box in the proportions of its first two numeric columns (t: 3, x: 2)', linked.data === 'data/outline.csv' && linked.original === '/home/me/exp/outline.csv' && linked.height === 267 && linked.info === '4 points', linked);
check('…drawn from those columns, fitted to the box, y up', linked.d === 'M0,267 L133.33,0 L266.67,0 L400,267', linked.d);
await page.selectOption('#properties-body select[data-prop="xcol"]', 'x');
await page.selectOption('#properties-body select[data-prop="ycol"]', 'y');
await page.waitForTimeout(200);
const d2 = await app(() => document.querySelector('#slide-canvas [data-element-id="20"] svg path')?.getAttribute('d'));
check('…x and y columns: a rectangle, y up (the first point at the bottom left)', d2 === 'M0,267 L400,267 L400,0 L0,0', d2);
const glPath = await app(async () => (await import('/tests/e2e/page-api.js')).serializeProject().split('\n').filter(l => l.includes('id:20')));
check('…in the file: data:… xcol:x ycol:y, no list of points', glPath.length === 1 && /data:data\/outline\.csv/.test(glPath[0]) && /xcol:x ycol:y/.test(glPath[0]), glPath);
// the file rewritten: the path follows
await app(() => { window.__outline = { header: ['t', 'x', 'y'], rows: [['0', '0', '0'], ['1', '1', '1'], ['2', '2', '0']], total: 3, mtime: 2 }; });
await page.waitForTimeout(3600);
const d3 = await app(() => document.querySelector('#slide-canvas [data-element-id="20"] svg path')?.getAttribute('d'));
check('…the file rewritten: the path follows (a triangle)', d3 === 'M0,267 L200,0 L400,267', d3);
await page.click('#properties-body [data-path-op="unlink"]');
await page.waitForTimeout(200);
const unlinked = await app(async () => { const el = (await import('/tests/e2e/page-api.js')).state.slides[0].elements.find(e => e.id === 20); return { data: el.data, points: el.points }; });
check('✕: its points kept as they are, without the file', unlinked.data === undefined && JSON.stringify(unlinked.points) === '[[0,1],[0.5,0],[1,1]]', unlinked);

check('no page errors', errors.length === 0, errors);
console.log(out.join('\n'));
await browser.close();
