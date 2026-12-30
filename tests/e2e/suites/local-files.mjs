// Only the project's folder is read (backend/sandbox.py; the page's side):
// originals outside it the backend answers as untrusted are asked about
// once per project (core/untrusted.js, ui/trustOriginals.js), followed
// only when the user says so; a query's file outside the folder says why
// it isn't read; 📄 Data file… copies one into data/ and the query follows
// its original like plot data (core/plotData.js).
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + JSON.stringify(x) : ''}`);
const app = (fn, arg) => page.evaluate(fn, arg);
let printed = false;
process.on('exit', () => { if (!printed) console.log(out.join('\n')); });

await page.addInitScript(() => {
    window.__calls = [];
    window.__setApi = () => {
        const ok = (o = {}) => Promise.resolve({ success: true, ...o });
        const log = (name, ...args) => window.__calls.push([name, ...args]);
        window.pywebview = { api: {
            load_text_file: () => Promise.resolve({ success: false, error: 'File not found' }),
            refresh_linked_figures: (f, items) => { log('figures', f, items); return ok({ updated: [], untrusted: ['/home/someone/plot.png'] }); },
            refresh_tables: (f, items) => { log('tables', f, items); return ok({ updated: [], untrusted: ['/home/someone/run.csv'] }); },
            trust_originals: (f, list) => { log('trust', f, list); return ok(); },
            read_plot_data: (f, file) => (file.startsWith('/')
                ? Promise.resolve({ success: false, error: `${file.split('/').pop()}: outside the project's folder. Only files in it are read: choose it with the panel's file button (Replace…, 📄 Data file…) to copy it in.` })
                : ok({ header: ['name', 'score'], rows: [['a', '1'], ['b', '2']], total: 2, mtime: 5 })),
            select_vars_file: () => ok({ path: '/home/me/exp/runs.csv' }),
            link_plot_data: (f, src) => { log('link', f, src); return ok({ relative_path: 'data/runs.csv', original: src, header: ['name', 'score'], rows: [['a', '1'], ['b', '2']], total: 2, mtime: 5 }); },
            refresh_plot_data: (f, items) => { log('plotdata', f, items); return ok({ updated: [], untrusted: [] }); },
        } };
    };
});
await page.goto(`${BASE_URL}/index.html`);
await page.waitForTimeout(300);
await app(async () => { await (await import('/ui/project.js')).openSampleProject(); });

const load = async (gl, folder) => {
    await app(async ([gl, folder]) => {
        window.__setApi();
        const { applyProjectData, parseProjectContent, state } = await import('/tests/e2e/page-api.js');
        applyProjectData(parseProjectContent(gl));
        state.projectFolder = folder;
        (await import('/tests/e2e/editor-api.js')).selectSlide(0);
    }, [gl, folder]);
    await page.waitForTimeout(200);
};

// ---------- a project received: its originals outside are asked about, once ----------
const RECEIVED = `.project {Received} glversion:5
.slide {One} id:1
.figure id:2 x:100 y:100 width:400 height:300 filePath:figures/plot.png originalPath:/home/someone/plot.png sync:yes
.table id:3 x:600 y:100 width:400 height:200
	.data {data/run.csv} sync:yes original:"/home/someone/run.csv"
	| a | b |
`;
await load(RECEIVED, '/p/received');
await app(async () => {
    const { state } = await import('/tests/e2e/page-api.js');
    const { refreshLinkedFigures, refreshLinkedTables } = await import('/core/linkedFiles.js');
    await refreshLinkedFigures(state, window.pywebview.api);
    await refreshLinkedTables(state, window.pywebview.api);
});
await page.waitForTimeout(600);
const asked = await app(() => {
    const m = document.getElementById('trust-originals-modal');
    return m ? { list: [...m.querySelectorAll('.trust-list li')].map(li => li.textContent), text: m.querySelector('.trust-text').textContent } : null;
});
check('originals outside the folder: one question listing them all', asked && JSON.stringify(asked.list) === JSON.stringify(['/home/someone/plot.png', '/home/someone/run.csv']), asked);
check('…naming the project', asked && /“received” copies 2 files from outside its folder/.test(asked.text), asked && asked.text);
check('…nothing trusted before the user answers', !(await app(() => window.__calls.some(c => c[0] === 'trust'))));
await page.click('#trust-originals-modal [data-trust="yes"]');
await page.waitForTimeout(300);
const trusted = await app(() => window.__calls.filter(c => c[0] === 'trust'));
check('Follow them: the backend told, for this project, those originals', trusted.length === 1 && trusted[0][1] === '/p/received' && trusted[0][2].length === 2, trusted);
check('…then refreshed at once', await app(() => window.__calls.filter(c => c[0] === 'tables').length >= 2));
await app(async () => {
    const { state } = await import('/tests/e2e/page-api.js');
    await (await import('/core/linkedFiles.js')).refreshLinkedFigures(state, window.pywebview.api);
});
await page.waitForTimeout(600);
check('asked once per project and session', !(await app(() => document.getElementById('trust-originals-modal'))));

// Not now: nothing trusted, the copies used as they are
await load(RECEIVED, '/p/other');
await app(async () => {
    window.__calls = [];
    const { state } = await import('/tests/e2e/page-api.js');
    await (await import('/core/linkedFiles.js')).refreshLinkedTables(state, window.pywebview.api);
});
await page.waitForTimeout(600);
check('another project: asked for its own', await app(() => Boolean(document.getElementById('trust-originals-modal'))));
await page.click('#trust-originals-modal [data-trust="no"]');
await page.waitForTimeout(200);
check('Not now: nothing trusted', !(await app(() => window.__calls.some(c => c[0] === 'trust'))));

// ---------- a query's file: outside the folder, not read, said why ----------
const QUERY = `.project {CV} type:page glversion:5 width:1200
.page {CV} id:1
.query id:3 from:/etc/secret.csv as:table
`;
await load(QUERY, '/p/cv');
await page.waitForTimeout(300);
const said = await app(() => document.querySelector('#slide-canvas .element-query .query-empty')?.textContent || '');
check('a query from a file outside: not read, the editor says why and what to do', /outside the project's folder/.test(said) && /Data file/.test(said), said);

// ---------- 📄 Data file…: copied into data/, followed ----------
await app(async () => { const m = await import('/tests/e2e/page-api.js'); m.setSelectedElementIndices([0], 0); (await import('/tests/e2e/editor-api.js')).renderEditor(); });
await page.waitForTimeout(150);
check('the query\'s panel has 📄 Data file…', await app(() => Boolean(document.querySelector('#properties-body [data-query-op="pick"]'))));
await page.click('#properties-body [data-query-op="pick"]');
await page.waitForTimeout(400);
const linked = await app(async () => {
    const { state, serializeProject } = await import('/tests/e2e/page-api.js');
    const { resolveQuery } = await import('/core/macros.js');
    const el = state.slides[0].elements[0];
    window.__calls = [];
    await (await import('/core/plotData.js')).refreshDataFiles(state, { all: true });
    return {
        from: el.from, original: el.original,
        rows: resolveQuery(el).children.map(c => c.rows)[0],
        line: serializeProject().split('\n').find(l => l.startsWith('.query')),
        refreshed: window.__calls.filter(c => c[0] === 'plotdata').map(c => c[2]),
        hint: document.querySelector('#properties-body')?.textContent.includes('Follows /home/me/exp/runs.csv'),
    };
});
check('the file copied into data/: the query reads the copy', linked.from === 'data/runs.csv' && JSON.stringify(linked.rows) === JSON.stringify([['name', 'score'], ['a', '1'], ['b', '2']]), linked);
check('…written with its original', /^\.query id:3 from:data\/runs\.csv as:table original:"?\/home\/me\/exp\/runs\.csv"?$/.test(linked.line), linked.line);
check('…followed like plot data (the copy refreshed from the original)', linked.refreshed.length === 1 && JSON.stringify(linked.refreshed[0].map(i => [i.src, i.original])) === JSON.stringify([['data/runs.csv', '/home/me/exp/runs.csv']]), linked.refreshed);
check('…the panel says what it follows', linked.hint, linked);

// ---------- every kind of linked file in one list (core/projectLinks.js: each element's links(el)) ----------
const ALL = `.project {All} glversion:5
.vars {data/v.json} sync:yes original:"/o/v.json"
.slide {One} id:1
.figure id:2 x:0 y:0 width:100 height:100 filePath:figures/f.png originalPath:/o/f.png sync:yes
.table id:3 x:0 y:200 width:400 height:200
	.data {data/t.csv} sync:yes original:"/o/t.csv"
	| a |
.plot id:4 x:500 y:0 width:400 height:300
	.line data:{data/p.csv} original:"/o/p.csv" x:a y:b
.path id:5 x:0 y:500 width:300 height:100 data:data/path.csv original:/o/path.csv
.choice id:6 var:c source:data/c.csv original:/o/c.csv x:0 y:700 width:400 height:70
.colorkey id:7 var:k source:data/k.csv original:/o/k.csv x:1000 y:0 width:300 height:200
.query id:8 from:data/q.csv original:/o/q.csv x:1000 y:400 width:600 height:300
`;
await load(ALL, '/p/all');
const all = await app(async () => {
    const { state } = await import('/tests/e2e/page-api.js');
    const { linkedCopies } = await import('/core/projectLinks.js');
    const { elementLangs } = await import('/core/gl/elements.js');
    window.__calls = [];
    await (await import('/core/plotData.js')).refreshDataFiles(state, { all: true });
    // a type with an original field must say its links (else a list misses it)
    const missing = [...elementLangs()].filter(l => l.params && (l.params.original || l.params.originalPath) && typeof l.links !== 'function').map(l => l.type);
    return {
        copies: linkedCopies(state).map(l => `${l.copy}<${l.original}`).sort(),
        data: (window.__calls.find(c => c[0] === 'plotdata') || [, , []])[2].map(i => `${i.src}<${i.original}`).sort(),
        missing,
    };
});
check('every linked copy known once: figure, table, plot layer, path, choice, colour key, query, variables',
    JSON.stringify(all.copies) === JSON.stringify(['data/c.csv</o/c.csv', 'data/k.csv</o/k.csv', 'data/p.csv</o/p.csv', 'data/path.csv</o/path.csv', 'data/q.csv</o/q.csv', 'data/t.csv</o/t.csv', 'data/v.json</o/v.json', 'figures/f.png</o/f.png']), all.copies);
check('…the data files refreshed from their originals, the colour key\'s and the query\'s too',
    JSON.stringify(all.data) === JSON.stringify(['data/c.csv</o/c.csv', 'data/k.csv</o/k.csv', 'data/p.csv</o/p.csv', 'data/path.csv</o/path.csv', 'data/q.csv</o/q.csv']), all.data);
check('every element type with an original says its links', all.missing.length === 0, all.missing);

check('no page errors', errors.length === 0, errors);
console.log(out.join('\n'));
printed = true;
await browser.close();
