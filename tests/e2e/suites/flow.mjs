// Flow (docs/flow.md, core/layouts.js, core/gl/glformat.js): .column /
// .row / .grid as big as their content, their children nested in the
// file; objects with no position in the slide's flow (.flow from the
// theme, a master's body); a page growing with its flow; writing it back;
// resizing a child keeps its width; the right-click menu.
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

await page.goto(`${BASE_URL}/index.html`);
await page.waitForTimeout(300);
await app(async () => { await (await import('/ui/project.js')).openSampleProject(); });

const load = async (gl, slide = 0) => {
    await app(async ([gl, slide]) => {
        const { applyProjectData, parseProjectContent, state } = await import('/tests/e2e/page-api.js');
        applyProjectData(parseProjectContent(gl));
        state.gridSize = 0;
        (await import('/tests/e2e/editor-api.js')).selectSlide(slide);
    }, [gl, slide]);
    await page.waitForTimeout(250);
};
const els = (s = 0) => app(async (s) => Object.fromEntries((await import('/tests/e2e/page-api.js')).state.slides[s].elements.map(e => [e.id, { x: e.x, y: e.y, w: e.width, h: e.height, on: e.on || null, own: e.ownSize || null }])), s);
const text = () => app(async () => (await import('/tests/e2e/page-api.js')).serializeProject());
const near = (a, b, d = 1) => Math.abs(a - b) <= d;

// ---------- the slide's flow, and containers ----------
const GL = `.project {F} type:slides glversion:5 width:1920 height:1080

.slide {Results} id:1
.text id:2
	# Results
.shape id:3 width:400 height:200
.column id:10 x:100 y:700 width:800 padding:20 gap:10
	.text id:11
		A text as wide as the column.
	.row id:12 gap:24
		.text id:13
			Left
		.text id:14
			Right
	.grid id:15 cols:2 gap:24
		.shape id:16 width:100 height:100
		.shape id:17 width:100 height:100
		.shape id:18 width:100 height:100
.text id:30 x:1500 y:1000 width:300 height:50
	Data: run 42
`;
await load(GL);
let e = await els();
check('no position: in the slide\'s flow (on:@flow), from the theme\'s padding (200 96 64 96)', e[2].on === '@flow' && e[2].x === 96 && e[2].y === 200 && e[2].w === 1728, e[2]);
check('…one under the other, 28 apart; its own size kept', e[3].on === '@flow' && e[3].x === 96 && e[3].y === e[2].y + e[2].h + 28 && e[3].w === 400 && e[3].h === 200 && e[3].own === 'both', e[3]);
check('a container placed by hand: at its x / y, its width written, as tall as its content', e[10].x === 100 && e[10].y === 700 && e[10].w === 800 && e[10].on === null, e[10]);
check('its children hang from it (on: its id); a text as wide as the column less its padding', e[11].on === '10' && e[11].x === 120 && e[11].y === 720 && e[11].w === 760, e[11]);
check('a row in it: below the text, 10 apart; the texts share its width', e[12].y === e[11].y + e[11].h + 10 && e[13].w === 368 && e[14].w === 368 && e[13].x === 120 && e[14].x === 120 + 368 + 24, { r: e[12], a: e[13], b: e[14] });
check('a grid: 2 columns, each shape centred in its cell, row after row', e[16].x === 120 + 134 && e[17].x === 120 + 392 + 134 && e[18].x === e[16].x && e[18].y === e[16].y + 100 + 24, { a: e[16], b: e[17], c: e[18] });
check('the column as tall as its content (its padding included)', e[10].h === (e[15].y + e[15].h + 20) - 700, { col: e[10], grid: e[15] });
check('a free object stays where it was written', e[30].x === 1500 && e[30].y === 1000 && e[30].on === null, e[30]);

let gl = await text();
check('written back: nothing about positions in the flow; children nested, without on:', /\n\.text id:2\n\t# Results\n\.shape id:3 width:400 height:200\n/.test(gl) && /\n\.column id:10 x:100 y:700 width:800 gap:10 padding:20\n\t\.text id:11\n\t\tA text as wide/.test(gl) && /\n\t\.row id:12 gap:24\n\t\t\.text id:13\n\t\t\tLeft\n/.test(gl) && /\n\t\.grid id:15 gap:24 cols:2\n\t\t\.shape id:16 width:100 height:100\n/.test(gl) && !/\son:/.test(gl), gl.split('\n').filter(l => /^\t*\.(text|shape|column|row|grid) /.test(l)));
check('edition 5 written', /glversion:5\b/.test(gl), gl.split('\n')[2]);
const again = await app(async (gl) => { const { parseProjectContent, applyProjectData, serializeProject } = await import('/tests/e2e/page-api.js'); applyProjectData(parseProjectContent(gl)); return serializeProject(); }, gl);
check('read again: written the same', again === gl);
await load(GL);

// a longer text pushes what follows down
const before = (await els())[3].y;
await app(async () => {
    const { state } = await import('/tests/e2e/page-api.js');
    state.slides[0].elements.find(x => x.id === 2).content = '# Results\n\nAnd a second paragraph, and a third:\n\nSo the shape goes down.';
    (await import('/tests/e2e/editor-api.js')).selectSlide(0);
});
await page.waitForTimeout(200);
e = await els();
check('a text grows: what follows it in the flow goes down', e[3].y > before + 60 && e[3].y === e[2].y + e[2].h + 28, { before, now: e[3].y });

// resizing a child of a container keeps its width (not freed)
const resized = await app(async () => {
    const { state, serializeProject } = await import('/tests/e2e/page-api.js');
    const el = state.slides[0].elements.find(x => x.id === 13);
    el.width = 200;
    const m = await import('/editor/layoutEditing.js');
    m.finishGlueDrag([el], { resized: true });
    (await import('/tests/e2e/editor-api.js')).selectSlide(0);
    await new Promise(r => setTimeout(r, 150));
    return { on: el.on, own: el.ownSize, w: el.width, other: state.slides[0].elements.find(x => x.id === 14).width, line: serializeProject().split('\n').find(l => /id:13\b/.test(l)) };
});
check('resized in a container: still in it, its width kept and written; the other takes the rest', resized.on === '12' && resized.own === 'width' && resized.w === 200 && resized.other === 760 - 200 - 24 && /^\t\t\.text id:13 width:200$/.test(resized.line), resized);

// the right-click menu offers the slide's flow (it is used here)
const menu = await app(async () => {
    const { state } = await import('/tests/e2e/page-api.js');
    const m = await import('/editor/layoutEditing.js');
    return m.glueMenuItems(state.slides[0].elements.find(x => x.id === 30)).map(i => i.label);
});
check('right-click on a free object: Hang from the slide\'s flow, from the containers', menu.includes("Hang from the slide's flow") && menu.includes('Hang from glue 10'), menu);

// many containers: one "Hang from…" entry, their list in a menu of its own (the menu stays short)
const box30 = await app(() => { const r = document.querySelector('#slide-canvas [data-element-id="30"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
await page.mouse.click(box30.x, box30.y, { button: 'right' });
await page.waitForTimeout(150);
const shown = await app(() => [...document.querySelectorAll('#gl-context-menu.open button')].map(b => b.textContent.trim()));
check('right-click with more than 3 containers: one "Hang from…" entry, Go to Gluon file still there', shown.filter(t => /Hang from/.test(t)).length === 1 && shown.some(t => /Hang from… \(\d+ containers\)/.test(t)) && shown.some(t => /Go to Gluon file/.test(t)), shown);
await app(() => [...document.querySelectorAll('#gl-context-menu.open button')].find(b => /Hang from…/.test(b.textContent)).click());
await page.waitForTimeout(150);
const sub = await app(() => ({ heading: document.querySelector('#gl-context-menu.open .gl-menu-heading')?.textContent, items: [...document.querySelectorAll('#gl-context-menu.open button')].map(b => b.textContent.trim()), scroll: document.getElementById('gl-context-menu').classList.contains('scroll') }));
check('…it opens the containers\' list (scrolled when long)', sub.heading === 'Hang from' && sub.items.length === menu.length && sub.items.some(t => /glue 10/.test(t)) && sub.scroll, sub);
await app(() => [...document.querySelectorAll('#gl-context-menu.open button')].find(b => /glue 10/.test(b.textContent)).click());
await page.waitForTimeout(200);
check('…one chosen: it hangs from it', (await els())[30].on === '10', (await els())[30]);

// ---------- .flow in the theme; old .glue lines ----------
await load(`.project {F} type:slides glversion:5 width:1920 height:1080
.flow padding:"100 50" gap:10 align:center

.slide {A} id:1
.shape id:2 width:400 height:100
.shape id:3 width:200 height:100
.glue id:20 name:old x:100 y:900 width:600 height:100 dir:right gap:0 fit:none
.shape id:21 on:old width:100 height:50
`);
e = await els();
check('.flow: its padding, gap and alignment (centred)', e[2].y === 100 && e[2].x === 760 && e[3].y === 210 && e[3].x === 860, { a: e[2], b: e[3] });
check('an old .glue: a fixed box, as before', e[21].x === 100 && e[21].y === 925, e[21]);
gl = await text();
check('…written as .row … size:fixed, what hangs from it nested; .flow written back', /\n\.row id:20 name:old x:100 y:900 width:600 height:100 size:fixed gap:0 fit:none\n\t\.shape id:21 width:100 height:50\n/.test(gl) && /\n\.flow padding:"100 50" gap:10 align:center\n/.test(gl), gl.split('\n').filter(l => /^\.flow|id:2[01]\b/.test(l)));

// ---------- a master's body is the flow ----------
await load(`.project {F} type:slides glversion:5 width:1920 height:1080
.master {M} id:90
.column id:91 name:body x:300 y:400 width:1000 height:500 size:fixed align:start

.slide {A} id:1
.text id:2
	In the master's body.
`);
e = await els();
check('a master with a container named body: the slide\'s flow goes in it', e[2].on === '@flow' && e[2].x === 300 && e[2].y === 400 && e[2].w === 1000, e[2]);

// ---------- a page grows with its flow ----------
const pageRes = await app(async () => {
    const { parseProjectContent, applyProjectData, state } = await import('/tests/e2e/page-api.js');
    const texts = Array.from({ length: 12 }, (_, i) => `.text\n\tParagraph ${i + 1}: some words to fill the line.`).join('\n');
    applyProjectData(parseProjectContent(`.project {P} type:page glversion:5 width:1200\n.page {P} id:1\n${texts}\n`));
    (await import('/tests/e2e/editor-api.js')).selectSlide(0);
    await new Promise(r => setTimeout(r, 200));
    const list = state.slides[0].elements;
    const { pageHeight } = await import('/types/page/lang.js');
    return { first: { x: list[0].x, y: list[0].y, w: list[0].width }, last: list[11].y + list[11].height, h: pageHeight(state) };
});
check('a page: its flow from 64 96, as wide as the page less its padding', pageRes.first.x === 96 && pageRes.first.y === 64 && pageRes.first.w === 1008, pageRes.first);
check('…the page as tall as its content', pageRes.h === pageRes.last && pageRes.h > 600, pageRes);

// ---------- adding objects: into the container of what is selected, the container selected, the flow ----------
await load(GL);
const adds = await app(async () => {
    const { state, setSelectedElementIndices } = await import('/tests/e2e/page-api.js');
    const ed = await import('/editor/editor.js');
    const list = () => state.slides[0].elements;
    const pick = (id) => { const i = list().findIndex(x => x.id === id); setSelectedElementIndices([i], i); };
    const out = {};
    const add = async (type) => { const ids = new Set(list().map(x => x.id)); await ed.addElement(type); return list().find(x => !ids.has(x.id)); };
    pick(13);
    let el = await add('text');
    out.afterSelected = { on: el.on, next: list()[list().indexOf(el) - 1].id };
    pick(15);
    el = await add('shape');
    const sh = list().filter(x => x.on === '15');
    out.inSelected = { on: el.on, last: sh[sh.length - 1] === el };
    setSelectedElementIndices([], null);
    el = await add('text');
    const roots = list().filter(x => x.on === '@flow');
    out.inFlow = { on: el.on, lastOfFlow: roots[roots.length - 1] === el };
    return out;
});
check('added with an object in a row selected: right after it, in the row', adds.afterSelected.on === '12' && adds.afterSelected.next === 13, adds.afterSelected);
check('added with a container selected: at its end', adds.inSelected.on === '15' && adds.inSelected.last, adds.inSelected);
check('added with nothing selected on a slide using the flow: at the end of the flow', adds.inFlow.on === '@flow', adds.inFlow);
const empty = await app(async () => {
    const { parseProjectContent, applyProjectData, state } = await import('/tests/e2e/page-api.js');
    applyProjectData(parseProjectContent('.project {E}\n.slide {A} id:1\n.row id:5 x:100 y:100 width:800 height:300\n'));
    (await import('/tests/e2e/editor-api.js')).selectSlide(0);
    await new Promise(r => setTimeout(r, 200));
    const g = state.slides[0].elements[0];
    return { h: g.height, empty: g._empty, hint: !!document.querySelector('#slide-canvas .glue-empty') };
});
check('an empty container keeps the height drawn, with a hint saying what to do', empty.h === 300 && empty.empty && empty.hint, empty);

// ---------- hung by hand: its size kept; a drawn container at least as tall as drawn ----------
const kept = await app(async () => {
    const { parseProjectContent, applyProjectData, state, setSelectedElementIndices } = await import('/tests/e2e/page-api.js');
    applyProjectData(parseProjectContent('.project {K}\n.slide {A} id:1\n.column id:5 x:100 y:100 width:1200 minHeight:500\n'));
    (await import('/tests/e2e/editor-api.js')).selectSlide(0);
    const list = () => state.slides[0].elements;
    setSelectedElementIndices([0], 0);
    const ed = await import('/editor/editor.js');
    const ids = new Set(list().map(x => x.id));
    await ed.addElement('shape');
    const sh = list().find(x => !ids.has(x.id));
    const size = { w: sh.width, h: sh.height };
    await new Promise(r => setTimeout(r, 150));
    // the shape added is selected: the next one goes after it, in the column
    const ids2 = new Set(list().map(x => x.id));
    await ed.addElement('text');
    const tx = list().find(x => !ids2.has(x.id));
    await new Promise(r => setTimeout(r, 150));
    return { size, now: { w: sh.width, h: sh.height }, own: sh.ownSize, on: sh.on, col: list()[0].height, txOn: tx.on, txW: tx.width };
});
check('a shape added in a column keeps its size (its own, written)', kept.on === '5' && kept.own === 'both' && kept.now.w === kept.size.w && kept.now.h === kept.size.h, kept);
check('the column stays as tall as drawn (minHeight) and the next one added goes in it too; a text takes its width', kept.col === 500 && kept.txOn === '5' && kept.txW === 1200, kept);

// ---------- a grid: rows, columns, order ----------
await load(`.project {G} type:slides glversion:5 width:1920 height:1080
.slide {A} id:1
.grid id:5 x:100 y:100 width:900 rows:2 dir:down gap:0
	.shape id:6 width:100 height:100
	.shape id:7 width:100 height:100
	.shape id:8 width:100 height:100
	.shape id:9 width:100 height:100
.grid id:20 x:100 y:500 width:900 cols:2 rows:3 gap:0
	.shape id:21 width:100 height:100
`);
e = await els();
check('a grid with rows:2, column after column (dir:down): 1 2 down the first column, 3 4 the second', e[6].y === 100 && e[7].y === 200 && e[7].x === e[6].x && e[8].y === 100 && e[8].x > e[6].x && e[9].y === 200, { a: e[6], b: e[7], c: e[8], d: e[9] });
gl = await text();
check('…written .grid … rows:2 dir:down; a grid with cols and rows keeps both', /\.grid id:5 x:100 y:100 width:900 dir:down gap:0 rows:2\n/.test(gl) && /\.grid id:20 x:100 y:500 width:900 gap:0 cols:2 rows:3\n/.test(gl), gl.split('\n').filter(l => /\.grid/.test(l)));

// ---------- columns of text: a row of columns ----------
const cols = await app(async () => {
    const { parseProjectContent, applyProjectData, state, setSelectedElementIndices } = await import('/tests/e2e/page-api.js');
    applyProjectData(parseProjectContent('.project {C}\n.slide {A} id:1\n'));
    (await import('/tests/e2e/editor-api.js')).selectSlide(0);
    setSelectedElementIndices([], null);
    await (await import('/editor/editor.js')).addElement('glue', 'columns-60-40');
    await new Promise(r => setTimeout(r, 200));
    const list = state.slides[0].elements;
    const [row, c1, t1, c2, t2] = list;
    return { types: list.map(x => x.type), shares: [c1.share, c2.share], ons: [c1.on, t1.on, c2.on, t2.on].join(','), ids: [row.id, c1.id, c2.id].join(','), ratio: c1.width / c2.width, heights: [c1.height, c2.height], texts: [t1.content, t2.content] };
});
check('Text → Two columns, wide left: a row of two columns (shares 60 / 40), each with its text', cols.types.join(',') === 'glue,glue,text,glue,text' && cols.shares.join(',') === '60,40' && Math.abs(cols.ratio - 1.5) < 0.02 && cols.texts.join('|') === 'Left column|Right column', cols);
check('…the columns as tall as the row', cols.heights[0] === cols.heights[1], cols.heights);
const conv = await app(async () => {
    const { flowColumnsOf } = await import('/elements/columns/columns.js');
    let n = 100;
    const out = flowColumnsOf({ type: 'columns', id: 1, x: 10, y: 20, width: 1000, height: 300, gap: 30, fontSize: 28, columns: [{ width: 60, content: 'A', valign: 'center' }, { width: 40, content: 'B', align: 'right' }] }, () => n++);
    return out.map(x => [x.type, x.on || '', x.share || '', x.pack || '', x.textAlign || '', x.fontSize || ''].join(':'));
});
check('columns of an older file made a row of columns (right-click): shares, vertical alignment, text alignment and size kept', JSON.stringify(conv) === JSON.stringify(['glue:::::', 'glue:100:60:center::', 'text:101:::left:28', 'glue:100:40:::', 'text:103:::right:28']), conv);

// ---------- a container's look ----------
await load(`.project {L} type:slides glversion:5 width:1920 height:1080
.slide {A} id:1
.column id:5 x:100 y:100 width:800 padding:24 bg:#fef3c7 borderCol:#f59e0b borderWidth:2 radius:12
	.text id:6
		In a box
`);
const look = await app(async () => {
    const html = await (await import('/export/html.js')).getExportHtmlString();
    const m = await import('/tests/e2e/page-api.js');
    return { canvas: !!document.querySelector('#slide-canvas .element-glue .glue-look'), exported: /glue-look[^>]*background-color:#fef3c7/.test(html) && /border-radius:12px/.test(html), line: m.serializeProject().split('\n').find(l => /id:5\b/.test(l)) };
});
check('a container with a background and a border: drawn behind its objects, in the editor and the export; written', look.canvas && look.exported && /bg:#fef3c7 borderCol:#f59e0b borderWidth:2 radius:12/.test(look.line), look);

// ---------- components that flow (step 2) ----------
const TALKS = `.project {W} type:page glversion:5 width:1200
.function {talk} flow gap:8
	title date venue? slides?:
	.row
		.text
			**.title**
		.text width:200 textAlign:right
			.date
	.text
		.venue
	.button link:.slides
		Slides
.page {W} id:1
.talk title:"Nice talk" date:2026-05 venue:"ENPC" slides:talks/nice.gl
.talk title:"Other" date:2025-01
`;
const comp = await app(async (gl) => {
    const { parseProjectContent, applyProjectData, state, serializeProject } = await import('/tests/e2e/page-api.js');
    applyProjectData(parseProjectContent(gl));
    (await import('/tests/e2e/editor-api.js')).selectSlide(0);
    await new Promise(r => setTimeout(r, 250));
    const [a, b] = state.slides[0].elements;
    const { resolveInstance } = await import('/core/macros.js');
    const ra = resolveInstance(a), rb = resolveInstance(b);
    const part = (r, type) => r.children.filter(c => c.type === type);
    const { enterGroup } = await import('/editor/groupOps.js');
    return {
        a: { x: a.x, y: a.y, w: a.width, h: a.height }, b: { x: b.x, y: b.y, w: b.width, h: b.height },
        aParts: ra.children.map(c => c.type), bParts: rb.children.map(c => c.type),
        link: (part(ra, 'button')[0] || {}).link,
        date: part(ra, 'text').find(c => c.content === '2026-05'),
        flowHeight: ra.flowHeight,
        drawn: document.querySelectorAll('#slide-canvas .element-macro').length,
        written: serializeProject().split('\n').filter(l => /^\.talk/.test(l)),
        entered: enterGroup(a.id),
    };
}, TALKS);
check('components that flow: one under the other in the page\'s flow, as wide as it', comp.a.x === 96 && comp.a.y === 64 && comp.a.w === 1008 && comp.b.w === 1008 && comp.b.y === comp.a.y + comp.a.h + 28, comp);
check('…each as tall as its parts: the second, without venue or slides, shorter', comp.a.h === comp.flowHeight && comp.b.h < comp.a.h, { a: comp.a, b: comp.b });
check('a part whose parameter is empty is hidden (no venue, no Slides button)', comp.aParts.filter(t => t === 'button').length === 1 && !comp.bParts.includes('button') && comp.bParts.filter(t => t === 'text').length === 2, { a: comp.aParts, b: comp.bParts });
check('a parameter in a link: the button opens the talk\'s slides', comp.link === 'talks/nice.gl', comp.link);
check('a row in it: the date 200 wide at the right of the title', comp.date && comp.date.width === 200 && comp.date.x === 1008 - 200, comp.date);
check('written as bare lines: no id, no position', JSON.stringify(comp.written) === JSON.stringify(['.talk title:"Nice talk" date:2026-05 venue:ENPC slides:talks/nice.gl', '.talk title:Other date:2025-01']), comp.written);
check('drawn; not opened for editing in place (its definition is edited)', comp.drawn === 2 && comp.entered === false, comp);

// ---------- Add → Flow; the panel ----------
const added = await app(async () => {
    const { ElementRegistry } = await import('/core/registry.js');
    const def = ElementRegistry.get('glue');
    const g = def.fromPoints([[100, 100], [900, 300]], 'flow-grid');
    const f = def.fromPoints([[100, 100], [900, 300]], 'row');
    return { g, f, variants: def.variants.map(v => v.id), label: def.typeLabel(g) };
});
check('Add → Flow: Column, Row, Grid (as big as their content: the width drawn kept), and the fixed boxes', JSON.stringify(added.variants) === '["flow-column","flow-row","flow-grid","columns-2","columns-60-40","columns-3","column","row"]' && added.g.size === 'content' && added.g.minHeight === 200 && added.g.wrap === 'yes' && added.g.ownSize === 'width' && added.g.width === 800 && added.f.size === 'fixed' && added.label === 'Grid', added);
await load(GL);
const panel = await app(async () => {
    const { state, setSelectedElementIndices } = await import('/tests/e2e/page-api.js');
    const i = state.slides[0].elements.findIndex(x => x.id === 15);
    setSelectedElementIndices([i], i);
    (await import('/tests/e2e/editor-api.js')).renderEditor();
    await new Promise(r => setTimeout(r, 150));
    const body = document.getElementById('properties-body');
    return { size: body.querySelector('[data-prop="size"]')?.value, padding: !!body.querySelector('[data-prop="padding"]'), cols: body.querySelector('[data-prop="cols"]')?.value, fit: !!body.querySelector('[data-prop="fit"]') };
});
check('the panel of a grid: Size (its content), Padding, Columns; no "Objects\' size"', panel.size === 'content' && panel.padding && panel.cols === '2' && !panel.fit, panel);

// ---------- dragging between columns; a row's number of columns; a grid's widths ----------
const COLS = `.project {C} type:slides glversion:5 width:1920 height:1080
.slide {C} id:1
.row id:2 x:100 y:200 width:1600 gap:40
	.column id:3 share:50
		.text id:4
			Left
	.column id:5 share:50
		.text id:6
			Right
.grid id:7 x:100 y:700 width:1000 cols:2 gap:20
	.text id:8
		A
	.text id:9
		B
	.text id:10
		C
`;
await load(COLS);
const drag = await app(async () => {
    const { state, renderEditor } = await import('/tests/e2e/page-api.js').then(async m => ({ ...m, renderEditor: (await import('/tests/e2e/editor-api.js')).renderEditor }));
    const { ElementRegistry } = await import('/core/registry.js');
    const { applyFormulas } = await import('/core/bindings.js');
    const def = ElementRegistry.get('glue');
    const els = state.slides[0].elements;
    const e = (id) => els.find(x => x.id === id);
    const before = def.handles(e(2)).map(h => h.x);
    def.dragHandle(e(2), 'd0', 100 + 1000); // the boundary moved to 1000 from the row's left
    applyFormulas();
    const row = { s3: e(3).share, s5: e(5).share, w3: e(3).width, w5: e(5).width, x5: e(5).x };
    const gh = def.handles(e(7)).map(h => h.id);
    def.dragHandle(e(7), 'c0', 100 + 700);
    applyFormulas();
    const grid = { widths: e(7).widths, w8: e(8).width, w9: e(9).width, x9: e(9).x, c10: e(10).x };
    // a row's columns: 3 (one added, empty), then 1 (what the others held moved into the first)
    def.actions.setColumns(null, 3, e(2));
    applyFormulas();
    const three = els.filter(x => x.on === '2').map(x => x.id);
    def.actions.setColumns(null, 1, e(2));
    applyFormulas();
    const one = { kids: els.filter(x => x.on === '2').map(x => x.id), right: e(6).on, gone: !e(5) };
    const fresh = def.fromPoints([[0, 0], [800, 300]], 'flow-grid');
    return { before, row, gh, grid, three, one, freshCols: fresh.cols };
});
check('a row of columns: a handle between them; dragged, their shares follow (the widths as drawn)', drag.before.length === 1 && near(drag.row.w3, 1000 - 20, 2) && near(drag.row.w5, 1600 - 40 - 980, 2) && drag.row.s3 === 980 && drag.row.s5 === 580, drag.row);
check('a grid: a handle between its columns; dragged, widths: says their shares', JSON.stringify(drag.gh) === '["c0"]' && drag.grid.widths === '690,290' && near(drag.grid.w8, 690, 1) && near(drag.grid.w9, 290, 1) && near(drag.grid.x9, 100 + 690 + 20, 1), drag.grid);
check('a row\'s Columns: 3 adds an empty column; 1 keeps the first, what the others held moved into it', drag.three.length === 3 && JSON.stringify(drag.one.kids) === '[3]' && drag.one.right === '3' && drag.one.gone, drag);
check('a grid drawn starts with its columns said (2)', drag.freshCols === 2, drag.freshCols);
const gridLine = (await text()).split('\n').find(l => /^\.grid id:7/.test(l));
check('a grid\'s widths written', /widths:690,290/.test(gridLine), gridLine);
// with the mouse: the row selected, its handle dragged on the canvas
await load(COLS);
const handleAt = await app(async () => {
    const { state, setSelectedElementIndices } = await import('/tests/e2e/page-api.js');
    const i = state.slides[0].elements.findIndex(x => x.id === 2);
    setSelectedElementIndices([i], i);
    (await import('/tests/e2e/editor-api.js')).renderEditor();
    await new Promise(r => setTimeout(r, 150));
    const h = document.querySelector('#slide-canvas .el-handle-divider');
    const b = h && h.getBoundingClientRect();
    return b ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : null;
});
if (handleAt) {
    await page.mouse.move(handleAt.x, handleAt.y);
    await page.mouse.down();
    for (let k = 1; k <= 5; k++) await page.mouse.move(handleAt.x + k * 30, handleAt.y);
    await page.mouse.up();
    await page.waitForTimeout(200);
}
const moused = await app(async () => {
    const { state } = await import('/tests/e2e/page-api.js');
    const e = (id) => state.slides[0].elements.find(x => x.id === id);
    return { s3: e(3).share, s5: e(5).share, w3: e(3).width, w5: e(5).width, handle: !!document.querySelector('#slide-canvas .el-handle-divider') };
});
check('…with the mouse: the handle dragged right, the left column wider, the right narrower, the handle still there', handleAt && moused.w3 > moused.w5 + 50 && moused.s3 > moused.s5 && moused.handle, moused);

check('no page errors', errors.length === 0, errors);
console.log(out.join('\n'));
printed = true;
await browser.close();
