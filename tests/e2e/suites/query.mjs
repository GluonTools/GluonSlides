// Queries (docs/flow.md, step 3; core/query.js, elements/query/): records
// from an included file (.include {entries.gl}) drawn by .query as
// instances of the component named like their kind, filtered, sorted,
// grouped, cut; the bibliography as a list; a table; in the page's flow;
// exported; what nothing found says.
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

const ENTRIES = `.talk title:"Flow layouts" date:2024-05 venue:JFLA tags:"selected, layout"
.talk title:"Gluon in class" date:2023-11 venue:Lyon
.talk title:"Plots that move" date:2025-02 venue:Paris tags:selected
.paper title:"A format for slides" year:2022 venue:DocEng
`;
await page.addInitScript((ENTRIES) => {
    window.__files = { '/p/cv/entries.gl': ENTRIES };
    window.__setApi = () => {
        const ok = (o = {}) => Promise.resolve({ success: true, ...o });
        window.pywebview = { api: {
            load_text_file: (d, n) => (window.__files[`${d}/${n}`] !== undefined ? ok({ content: window.__files[`${d}/${n}`] }) : Promise.resolve({ success: false, error: 'File not found' })),
        } };
    };
}, ENTRIES);
await page.goto(`${BASE_URL}/index.html`);
await page.waitForTimeout(300);
await app(async () => { await (await import('/ui/project.js')).openSampleProject(); });

const CV = `.project {CV} type:page glversion:5 width:1200
.include {entries.gl}
.function {talk} flow gap:4
	title date venue?:
	.row
		.text
			**.title**
		.text width:200 textAlign:right
			.date
	.text
		.venue
.page {CV} id:1
.text id:2
	## Selected talks
.query id:3 from:talk where:"'selected' in tags" sort:-date
.text id:4
	## All talks, by year
.query id:5 from:talk sort:-date limit:2
.query id:6 from:paper
.query id:7 from:talk where:"venue == 'Nowhere'"
`;
const load = async (gl) => {
    await app(async (gl) => {
        window.__setApi();
        const { applyProjectData, parseProjectContent, state } = await import('/tests/e2e/page-api.js');
        applyProjectData(parseProjectContent(gl));
        state.projectFolder = '/p/cv';
        await (await import('/core/macros.js')).loadIncludedRecords(state);
        (await import('/tests/e2e/editor-api.js')).selectSlide(0);
    }, gl);
    await page.waitForTimeout(300);
};
await load(CV);

const r = await app(async () => {
    const { state, serializeProject } = await import('/tests/e2e/page-api.js');
    const { resolveQuery } = await import('/core/macros.js');
    const el = (id) => state.slides[0].elements.find(e => e.id === id);
    const box = (e) => ({ x: e.x, y: e.y, w: e.width, h: e.height, on: e.on || null });
    const parts = (id) => resolveQuery(el(id));
    const titles = (id) => parts(id).children.filter(c => c.type === 'macro').map(c => c.args.title);
    return {
        records: state._records.length,
        q3: box(el(3)), q5: box(el(5)), t2: box(el(2)), t4: box(el(4)),
        sel: titles(3), lim: titles(5),
        p3: parts(3).children.map(c => ({ y: c.y, h: c.height, w: c.width })),
        paper: parts(6).children.map(c => ({ type: c.type, content: c.content })),
        empty: { n: parts(7).children.length, h: el(7).height },
        drawn: document.querySelectorAll('#slide-canvas .element-query .element-macro').length,
        said: document.querySelector('#slide-canvas .element-query .query-empty')?.textContent || '',
        written: serializeProject().split('\n').filter(l => /^\.(query|include)/.test(l)),
    };
});
check('the included file read: its four lines are records', r.records === 4, r.records);
check('where and sort: the selected talks, the latest first', JSON.stringify(r.sel) === '["Plots that move","Flow layouts"]', r.sel);
check('limit: the two latest talks', JSON.stringify(r.lim) === '["Plots that move","Flow layouts"]', r.lim);
check('a query in the page\'s flow: as wide as it, under the heading, as tall as its records', r.q3.on === '@flow' && r.q3.w === 1008 && r.q3.y > r.t2.y + r.t2.h - 1 && r.t4.y >= r.q3.y + r.q3.h, r);
check('…its records one under the other, as wide as it, 16 apart', r.p3.length === 2 && r.p3[0].y === 0 && r.p3[1].y === r.p3[0].h + 16 && r.p3[0].w === 1008 && r.q3.h === r.p3[1].y + r.p3[1].h, r.p3);
check('drawn with the component named like the kind (2 + 2 instances)', r.drawn === 4, r.drawn);
check('no component of the kind: a list of their titles', r.paper.length === 1 && r.paper[0].type === 'text' && r.paper[0].content === '- A format for slides', r.paper);
check('nothing found: no parts, room to say so in the editor', r.empty.n === 0 && r.empty.h >= 40 && /Nothing found in talk/.test(r.said), r);
check('written: .include, then the queries with no position (in the flow)', r.written[0] === '.include {entries.gl}' && r.written.includes(".query id:3 from:talk where:\"'selected' in tags\" sort:-date") && r.written.includes('.query id:5 from:talk sort:-date limit:2'), r.written);

// ---------- grouped; the bibliography; a table; exported ----------
const MORE = `.project {CV} type:page glversion:5 width:1200
.include {entries.gl}
.page {CV} id:1
.query id:3 from:talk group:venue sort:title as:list format:"**.title** (.date)"
.query id:4 from:.bib sort:-year
.query id:5 from:talk as:table columns:"title, venue" sort:date
`;
await load(MORE);
const m = await app(async () => {
    const { state } = await import('/tests/e2e/page-api.js');
    const { parseBibtex } = await import('/core/citations.js');
    state.bibEntries = parseBibtex(`@article{knuth84, author={Knuth, Donald}, title={Literate Programming}, year={1984}, journal={The Computer Journal}}
@book{lamport94, author={Lamport, Leslie}, title={{\\LaTeX}}, year={1994}, publisher={Addison-Wesley}}`);
    (await import('/tests/e2e/editor-api.js')).renderEditor();
    await new Promise(r => setTimeout(r, 200));
    const { resolveQuery } = await import('/core/macros.js');
    const el = (id) => state.slides[0].elements.find(e => e.id === id);
    const { exportElementMarkup } = await import('/core/render.js');
    return {
        grouped: resolveQuery(el(3)).children.map(c => c.content),
        bib: resolveQuery(el(4)).children.map(c => c.content),
        table: resolveQuery(el(5)).children.map(c => c.rows),
        html: exportElementMarkup(el(3)),
    };
});
check('group: a heading per venue, a list under each (format: the fields by name)', JSON.stringify(m.grouped) === JSON.stringify(['### JFLA', '- **Flow layouts** (2024-05)', '### Lyon', '- **Gluon in class** (2023-11)', '### Paris', '- **Plots that move** (2025-02)']), m.grouped);
check('from:.bib: the references, the latest first', m.bib.length === 1 && /^- Lamport, L\. \(1994\)/.test(m.bib[0]) && /\n- Knuth, D\. \(1984\)/.test(m.bib[0]), m.bib);
check('as:table: the columns asked, a row per record', JSON.stringify(m.table) === JSON.stringify([[['title', 'venue'], ['Gluon in class', 'Lyon'], ['Flow layouts', 'JFLA'], ['Plots that move', 'Paris']]]), m.table);
check('exported: its parts in the HTML', /Flow layouts/.test(m.html) && /JFLA/.test(m.html), m.html.slice(0, 200));

// ---------- the included file: Ctrl+click on .include opens it, its text as written, applied ----------
await load(CV);
const inc = await app(async () => {
    const { definitionRefAt } = await import('/editor/inspector/glNavigation.js');
    const ref = definitionRefAt('.include {entries.gl}', 3);
    const ins = await import('/editor/inspector/index.js');
    await ins.openLibraryFile('entries.gl');
    await new Promise(r => setTimeout(r, 200));
    const { state } = await import('/tests/e2e/page-api.js');
    const tab = document.querySelector('.gl-inspector-tabs [data-file="entries.gl"]');
    const shown = window.__files['/p/cv/entries.gl'];
    const imported = (state.imports || []).includes('entries.gl');
    const ok = await ins.applyInspectorText(shown + '.talk title:"A new talk" date:2026-01 venue:Here tags:selected\n');
    const { resolveQuery } = await import('/core/macros.js');
    const sel = resolveQuery(state.slides[0].elements.find(e => e.id === 3)).children.map(c => c.args.title);
    const bad = await ins.applyInspectorText('.text\n\tnot an entry\n');
    return { ref, tab: !!tab, imported, ok, sel, bad, kept: state._includedTexts['entries.gl'].endsWith('tags:selected\n') };
});
check('Ctrl+click on .include {entries.gl}: the file named', inc.ref && inc.ref.kind === 'file' && inc.ref.name === 'entries.gl', inc.ref);
check('…opened in a tab of its own (not imported as a library)', inc.tab && !inc.imported, inc);
check('…applied: the queries show the new entry', inc.ok === true && inc.sel[0] === 'A new talk', inc.sel);
check('…a line that is not an entry refused, nothing changed', inc.bad === false && inc.kept, inc);
const note = await app(async () => {
    const msgs = [];
    window.alert = (m) => msgs.push(m);
    await (await import('/ui/project.js')).openProjectByPath('/p/cv/entries.gl', window.__files['/p/cv/entries.gl']);
    return msgs[0] || '';
});
check('entries.gl opened as a project: said what it is and what to open', /is a file of entries, not a project/.test(note) && /Ctrl\+click/.test(note), note);

check('no page errors', errors.length === 0, errors);
console.log(out.join('\n'));
printed = true;
await browser.close();
