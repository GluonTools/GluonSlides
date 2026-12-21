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

// ---------- Add → Flow; the panel ----------
const added = await app(async () => {
    const { ElementRegistry } = await import('/core/registry.js');
    const def = ElementRegistry.get('glue');
    const g = def.fromPoints([[100, 100], [900, 300]], 'flow-grid');
    const f = def.fromPoints([[100, 100], [900, 300]], 'row');
    return { g, f, variants: def.variants.map(v => v.id), label: def.typeLabel(g) };
});
check('Add → Flow: Column, Row, Grid (as big as their content: the width drawn kept), and the fixed boxes', JSON.stringify(added.variants) === '["flow-column","flow-row","flow-grid","column","row"]' && added.g.size === 'content' && added.g.wrap === 'yes' && added.g.ownSize === 'width' && added.g.width === 800 && added.f.size === 'fixed' && added.label === 'Grid', added);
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

check('no page errors', errors.length === 0, errors);
console.log(out.join('\n'));
printed = true;
await browser.close();
