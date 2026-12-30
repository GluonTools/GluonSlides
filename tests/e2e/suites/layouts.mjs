// Glue and layouts (core/layouts.js, elements/glue/glue.js,
// editor/layoutEditing.js, docs/layouts.md): objects hanging from glues
// (on:), boxes and lines, rows and columns, nesting, the layouts (glues by
// reference), the panels (pictures, parameters, the title from the
// master, an object's glue), dragging (onto a glue: hangs there; outside:
// freed with a note; Alt: unchanged), typed positions free, new slides
// keep the layout, Make it this slide's own, layouts.gl, the export.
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
const GL = `.project {L} version:2 width:1920 height:1080

.slide {Results} id:1 layout:text-figure split:40
.text id:3 on:text content:"Adam converges faster than SGD on every run."
.shape id:4 on:figure ratio:1.333 bg:#93c5fd
.text id:5 x:1500 y:1000 width:300 height:50 content:"credit"

.slide {Glues} id:6
.glue id:20 name:row x:100 y:600 width:1700 height:300 dir:right gap:40 fit:none
.shape id:21 on:row width:400 height:200
.shape id:22 on:row width:200 height:200
.glue id:30 name:col x:100 y:100 width:900 height:450 dir:down align:start gap:10 fit:none
.text id:31 on:col width:800 height:80 content:"Type **markdown**"
.text id:32 on:col width:600 height:80 content:"Type more"
.glue id:40 name:outer x:1000 y:100 width:800 height:400 dir:right gap:0 fit:none
.glue id:41 name:left on:outer width:400 height:400 dir:down align:start fit:none
.glue id:42 name:right on:outer width:400 height:400 dir:down fit:none
.glue id:60 name:plain x:100 y:950 width:1000 height:120
.text id:61 on:plain width:300 height:40 content:"Constrained"
.shape id:43 on:right width:100 height:100
`;
await app(async (gl) => {
    await (await import('/ui/project.js')).openSampleProject();
    const { applyProjectData, parseProjectContent, state, session } = await import('/tests/e2e/page-api.js');
    applyProjectData(parseProjectContent(gl));
    state.gridSize = 0;
    (await import('/tests/e2e/editor-api.js')).selectSlide(0);
}, GL);
await page.waitForTimeout(300);

const els = (s = 0) => app(async (s) => Object.fromEntries((await import('/tests/e2e/page-api.js')).state.slides[s].elements.map(e => [e.id, { x: e.x, y: e.y, w: e.width, h: e.height, on: e.on || null }])), s);
const text = () => app(async () => (await import('/tests/e2e/page-api.js')).serializeProject());
// a layout's picture (under "Change the layout", opened first)
const pick = async (name) => {
    await app(() => document.querySelectorAll('details.layout-picker').forEach(d => { d.open = true; }));
    await page.click(`[data-layout-pick="${name}"]`);
};

// ---------- the app's layouts: layouts/default.gl ----------
const fromFile = await app(async () => {
    const L = await import('/core/layouts.js');
    const l = L.getLayout('text-figure');
    const res = await fetch('/layouts/default.gl');
    return { source: l && l.source, n: L.allLayouts().length, file: res.ok && (await res.text()).includes('.layout {text-figure}') };
});
check('the app\'s layouts are read from layouts/default.gl', fromFile.source === 'builtin' && fromFile.n === 11 && fromFile.file, fromFile);

// ---------- a layout's glues ----------
let e = await els();
check('on:text — the text in the layout\'s text glue (5% / 21%, 40% wide: split:40)', e[3].x === 96 && e[3].y === 227 && e[3].w === 768, e[3]);
check('on:figure — the shape in the figure glue, its proportions kept, centred', e[4].x > 900 && Math.abs(e[4].w / e[4].h - 1.333) < 0.02, e[4]);
check('the free one stays where it was written', e[5].x === 1500 && e[5].y === 1000 && !e[5].on, e[5]);
let gl = await text();
check('written back: layout:text-figure split:40; on: without x / y; the free one with them', /\.slide \{Results\} id:1 layout:text-figure split:40/.test(gl) && /\.text id:3 on:text\n/.test(gl) && /id:5[^\n]*x:1500/.test(gl), gl.split('\n').filter(l => /id:[345]\b|\{Results\}/.test(l)));

// ---------- glue elements: a row, a line, nesting ----------
await app(async () => (await import('/tests/e2e/editor-api.js')).selectSlide(1));
await page.waitForTimeout(150);
e = await els(1);
check('a row glue: side by side, from the left, 40 apart, centred across', e[21].x === 100 && e[22].x === 540 && e[21].y === 650 && e[22].y === 650, { a: e[21], b: e[22] });
check('a column glue, their own size: texts 800 and 600 wide, one under the other, left', e[31].w === 800 && e[32].w === 600 && e[31].x === 100 && e[32].x === 100 && e[31].y === 100 && e[32].y === 190, { a: e[31], b: e[32] });
check('nested: the two column glues share the row glue, the shape in the right one', e[41].x === 1000 && e[42].x === 1400 && e[43].x === 1400 + 150 && e[43].y === 100, { l: e[41], r: e[42], s: e[43] });
gl = await text();
check('glues written: .row … size:fixed gap:40; a nested glue under its glue: its size, no x / y, no on:', /\.row id:20 name:row x:100 y:600 width:1700 height:300 size:fixed gap:40 fit:none\n/.test(gl) && /\n\t\.column id:41 name:left width:400 height:400 size:fixed align:start fit:none\n/.test(gl), gl.split('\n').filter(l => /id:(20|41)\b/.test(l)));
check('a glue says nothing: constrained (the default) — the text as wide as the glue, nested under it, its size not written', e[61].w === 1000 && e[61].x === 100 && /\n\t\.text id:61\n/.test(gl), { e61: e[61], line: gl.split('\n').find(l => /id:61/.test(l)) });
check('their own size (fit:none): written (width / height), not x / y', /\n\t\.text id:31 width:800 height:80/.test(gl) && /\n\t\.text id:32 width:600 height:80/.test(gl), gl.split('\n').filter(l => /text id:3[12]/.test(l)));
const reread = await app(async (gl) => {
    const { parseProjectContent, applyProjectData, state, serializeProject, session } = await import('/tests/e2e/page-api.js');
    applyProjectData(parseProjectContent(gl));
    (await import('/tests/e2e/editor-api.js')).selectSlide(1);
    const el = (id) => state.slides[1].elements.find(x => x.id === id);
    return { w: [el(31).width, el(32).width], y: [el(31).y, el(32).y], same: serializeProject() === gl };
}, gl);
check('…closed and opened again: the same widths and places, the same file', reread.w.join() === '800,600' && reread.y.join() === '100,190' && reread.same, reread);
check('a glue sizing them (built-in layouts: constrained): their size not written', /\.text id:3 on:text\n/.test(gl), gl.split('\n').find(l => /text id:3\b/.test(l)));
const glueShown = await app(() => {
    const n = document.querySelector('#slide-canvas [data-element-id="20"]');
    return { tag: n && n.querySelector('.glue-tag')?.textContent, thumb: [...document.querySelectorAll('.thumb-container')][1]?.querySelector('.element-glue')?.style.display };
});
check('on the canvas: a dashed glue with its arrow and name; hidden in the thumbnail', glueShown.tag === '→ row' && glueShown.thumb === 'none', glueShown);
// the glue's panel changes how it arranges
await app(async () => { const { state, setSelectedElementIndices, session } = await import('/tests/e2e/page-api.js'); const i = state.slides[1].elements.findIndex(x => x.id === 20); setSelectedElementIndices([i], i); (await import('/tests/e2e/editor-api.js')).renderEditor(); });
await page.waitForTimeout(150);
await page.selectOption('#properties-body select[data-prop="pack"]', 'end');
await page.waitForTimeout(150);
e = await els(1);
check('glue panel: Along it → At the right: packed to the right end', e[22].x + e[22].w === 1800 && e[21].x === 1800 - 200 - 40 - 400, { a: e[21], b: e[22] });
await page.selectOption('#properties-body select[data-prop="dir"]', 'down');
await page.waitForTimeout(150);
e = await els(1);
check('…Direction → Down: one under the other', e[22].y > e[21].y && e[21].x !== e[22].x - 440, { a: e[21], b: e[22] });

// ---------- the slide's panel ----------
await app(async () => { const { setSelectedElementIndices } = await import('/tests/e2e/page-api.js'); setSelectedElementIndices([], null); (await import('/tests/e2e/editor-api.js')).selectSlide(0); });
await page.waitForTimeout(150);
const panel = await app(() => ({
    cards: [...document.querySelectorAll('[data-layout-pick]')].map(b => b.dataset.layoutPick),
    on: document.querySelector('.layout-card.on')?.dataset.layoutPick,
    previews: document.querySelectorAll('.layout-card svg.layout-preview rect.lp-glue').length,
    split: document.querySelector('[data-layout-param="split"]')?.value,
    space: document.querySelector('[data-layout-param="space"]')?.placeholder,
    titleBtn: Boolean(document.querySelector('[data-layout-op="master-title"]')),
}));
check('slide panel: a picture per layout (and None), text-figure chosen', ['', 'title', 'section', 'title-content', 'text-figure', 'two-columns', 'figure', 'two-figures', 'grid', 'comparison', 'rows'].every(n => panel.cards.includes(n)) && panel.on === 'text-figure' && panel.previews > 10, panel);
check('…its parameters: split 40 (this slide), space empty (the layout\'s 3)', panel.split === '40' && panel.space === '3', panel);
check('…no title on the master: "＋ Put the slide title on the master"', panel.titleBtn, panel);
await page.click('[data-layout-op="master-title"]');
await page.waitForTimeout(150);
const master = await app(async () => { const { state, session } = await import('/tests/e2e/page-api.js'); return { n: state.masters.length, title: state.masters[0] && state.masters[0].elements.map(x => x.content), btn: Boolean(document.querySelector('[data-layout-op="master-title"]')) }; });
check('…clicked: a master with a \\slidetitle text; the button gone', master.n === 1 && master.title.includes('\\slidetitle') && !master.btn, master);
await page.fill('[data-layout-param="split"]', '60');
await page.press('[data-layout-param="split"]', 'Tab');
await page.waitForTimeout(150);
e = await els();
check('split 60: the text glue 60% wide', e[3].w === 1152, e[3]);
await pick('figure-text');
await page.waitForTimeout(150);
e = await els();
check('picture figure-text: the shape on the left, the text on the right (same glue names); the slide\'s split dropped', e[4].x < 600 && e[3].x > 1000, { e3: e[3], e4: e[4] });
await pick('two-columns');
await page.waitForTimeout(150);
e = await els();
check('two-columns (no text / figure glues): each goes to the first glue that takes it', e[3].on === 'left' && e[4].on === 'left', { e3: e[3], e4: e[4] });
await pick('text-figure');
await page.waitForTimeout(150);
e = await els();
check('back to text-figure: the text in text, the shape in figure', e[3].on === 'text' && e[4].on === 'figure', { e3: e[3].on, e4: e[4].on });

// ---------- an object's panel ----------
const select = (id) => app(async (id) => {
    const { state, setSelectedElementIndices, session } = await import('/tests/e2e/page-api.js');
    const i = state.slides[session.currentSlideIndex].elements.findIndex(x => x.id === id);
    setSelectedElementIndices([i], i);
    (await import('/tests/e2e/editor-api.js')).renderEditor();
}, id);
await select(3);
await page.waitForTimeout(150);
const status = await app(() => ({ label: document.querySelector('.layout-status label')?.textContent, glues: [...document.querySelectorAll('[data-layout-op="hang"] option')].map(o => o.value), value: document.querySelector('[data-layout-op="hang"]')?.value }));
check('a hanging text: "Hangs from" text, the glues listed', /Hangs from/.test(status.label) && status.value === 'text' && status.glues.includes('figure'), status);
await page.selectOption('[data-layout-op="hang"]', 'figure');
await page.waitForTimeout(150);
e = await els();
check('Hangs from → figure: the text and the shape in the figure glue', e[3].on === 'figure' && e[3].x > 900, e[3]);
await page.click('[data-layout-op="free"]');
await page.waitForTimeout(150);
e = await els();
const freeLabel = await app(() => document.querySelector('.layout-status')?.textContent.replace(/\s+/g, ' ').trim());
check('Free it: free, where it was; the panel says so', !e[3].on && e[3].x > 900 && /Free \(placed by hand\)/.test(freeLabel), { e3: e[3], freeLabel });
gl = await text();
check('…written with its x / y', /id:3[^\n]*\bx:\d/.test(gl));
await page.selectOption('[data-layout-op="hang"]', 'text');
await page.waitForTimeout(150);
check('Hang it from… text: hanging again', (await els())[3].on === 'text');

// typing a position: freed, with the note
await page.fill('#prop-x', '1300');
await page.press('#prop-x', 'Tab');
await page.waitForTimeout(150);
e = await els();
const note1 = await app(() => document.querySelector('.layout-note')?.textContent.replace(/\s+/g, ' ').trim());
check('typing X: freed at 1300, a note "Position typed … Hang it again"', !e[3].on && e[3].x === 1300 && /Position typed/.test(note1) && /Hang it again/.test(note1), { e3: e[3], note1 });
await page.click('.layout-note [data-layout-back]');
await page.waitForTimeout(150);
check('…the note\'s button: hanging from text again', (await els())[3].on === 'text');

// ---------- dragging ----------
const toScreen = (sx, sy) => app(([sx, sy]) => {
    const c = document.getElementById('slide-canvas').getBoundingClientRect();
    const k = c.width / 1920;
    return [c.left + sx * k, c.top + sy * k];
}, [sx, sy]);
const centreOf = async (id) => { const v = (await els())[id]; return toScreen(v.x + v.w / 2, v.y + v.h / 2); };
const drag = async (id, to, { alt = false } = {}) => {
    const [px, py] = await centreOf(id);
    const [tx, ty] = await toScreen(...to);
    if (alt) await page.keyboard.down('Alt');
    await page.mouse.move(px, py); await page.mouse.down();
    await page.mouse.move((px + tx) / 2, (py + ty) / 2, { steps: 4 });
    await page.mouse.move(tx, ty, { steps: 4 });
    const during = await app(() => ({ glues: document.querySelectorAll('#slide-canvas .layout-slot').length, on: document.querySelector('#slide-canvas .layout-slot.on span')?.textContent, hint: document.querySelector('.layout-free-hint')?.textContent }));
    await page.mouse.up();
    if (alt) await page.keyboard.up('Alt');
    await page.waitForTimeout(200);
    return during;
};
await select(4);
let during = await drag(4, [400, 700]);
e = await els();
check('while dragging: the glues shown, the one under it highlighted', during.glues === 2 && during.on === '↓ text', during);
check('dropped on the text glue: it hangs there now (on:text)', e[4].on === 'text' && e[4].x < 900, e[4]);
check('…the glues hidden after the drop', !(await app(() => document.querySelector('#slide-canvas .layout-slots'))));
during = await drag(4, [1700, 1050]);
e = await els();
const note2 = await app(() => document.querySelector('.layout-note')?.textContent.replace(/\s+/g, ' ').trim());
check('dragged outside every glue: the hint says free…', /free/.test(during.hint || ''), during);
check('…dropped: freed where it was dropped, the note', !e[4].on && e[4].x > 1100 && /Dropped outside the glues/.test(note2), { e4: e[4], note2 });
during = await drag(4, [1400, 600]);
e = await els();
check('a free object dropped on a glue: it hangs from it (figure)', e[4].on === 'figure', { e4: e[4], during });
await drag(4, [1700, 1050], { alt: true });
e = await els();
check('Alt held, dropped outside: still hanging (back in its glue)', e[4].on === 'figure' && e[4].x < 1700, e[4]);

// the arrow keys: freed
await select(4);
await app(() => document.activeElement && document.activeElement.blur());
await page.keyboard.press('ArrowRight');
await page.waitForTimeout(150);
check('nudged with an arrow key: freed', !(await els())[4].on);
await app(async () => { const s = (await import('/tests/e2e/page-api.js')).state.slides[0]; s.elements.find(x => x.id === 4).on = 'figure'; (await import('/tests/e2e/editor-api.js')).renderEditor(); });

// ---------- empty glues, adding into them ----------
await app(async () => {
    const { state, setSelectedElementIndices, session } = await import('/tests/e2e/page-api.js');
    state.slides[0].elements = state.slides[0].elements.filter(x => x.id !== 4);
    setSelectedElementIndices([], null);
    (await import('/tests/e2e/editor-api.js')).renderEditor();
});
await page.waitForTimeout(150);
const empty = await app(() => [...document.querySelectorAll('#slide-canvas .layout-empty.empty')].map(n => [n.querySelector('.layout-empty-name').textContent, [...n.querySelectorAll('button')].map(b => b.dataset.slotAdd)]));
check('an empty glue: faint, with what it takes (＋ Figure)', empty.length === 1 && empty[0][0] === '↓ figure' && empty[0][1].includes('figure'), empty);
await page.click('#slide-canvas .layout-empty [data-slot-add="figure"]');
await page.waitForTimeout(250);
const added = await app(async () => { const s = (await import('/tests/e2e/page-api.js')).state.slides[0]; const n = s.elements[s.elements.length - 1]; return { type: n.type, on: n.on, x: n.x }; });
check('＋ Figure: a figure hanging from that glue', added.type === 'figure' && added.on === 'figure' && added.x > 900, added);
check('…no empty glue left', !(await app(() => document.querySelector('#slide-canvas .layout-empty.empty'))));
// a new text from the toolbar: in the text glue, after the selected text
await select(3);
await app(async () => (await import('/tests/e2e/editor-api.js')).insertElement('text', {}));
await page.waitForTimeout(150);
const order = await app(async () => (await import('/tests/e2e/page-api.js')).state.slides[0].elements.map(x => `${x.id}:${x.type}:${x.on || '-'}`));
const at3 = order.findIndex(o => o.startsWith('3:'));
check('a new text: hangs from the selected text\'s glue, just after it', /^\d+:text:text$/.test(order[at3 + 1] || '') && !order[at3 + 1].startsWith('3:'), order);

// ---------- a slide without a layout ----------
await app(async () => {
    const { state, session } = await import('/tests/e2e/page-api.js');
    state.slides.push({ id: 50, title: 'Plain', elements: [{ type: 'shape', id: 51, x: 100, y: 100, width: 200, height: 150 }, { type: 'text', id: 52, x: 100, y: 800, width: 600, height: 80, content: 'Hello' }] });
    (await import('/tests/e2e/editor-api.js')).selectSlide(2);
});
await page.waitForTimeout(150);
await pick('text-figure');
await page.waitForTimeout(150);
let s2 = await app(async () => (await import('/tests/e2e/page-api.js')).state.slides[2].elements.map(x => [x.on, x.x]));
check('a layout for a slide that had none: its objects hang from its glues', s2[0][0] === 'figure' && s2[1][0] === 'text' && s2[1][1] === 96, s2);
await pick('');
await page.waitForTimeout(150);
s2 = await app(async () => { const s = (await import('/tests/e2e/page-api.js')).state.slides[2]; return { layout: s.layout, el: s.elements.map(x => [x.on || null, x.x]) }; });
check('None: its objects stay where they are, free', !s2.layout && s2.el.every(x => x[0] === null) && s2.el[1][1] === 96, s2);

// ---------- Make it this slide's own ----------
await pick('two-columns');
await page.waitForTimeout(150);
const beforeOwn = await els(2);
await page.click('[data-layout-op="own"]');
await page.waitForTimeout(150);
const own = await app(async () => { const s = (await import('/tests/e2e/page-api.js')).state.slides[2]; return { layout: s.layout, glues: s.elements.filter(x => x.type === 'glue').map(g => [g.name, g.x, g.width]) }; });
const afterOwn = await els(2);
check('Make it this slide\'s own: the glues on the slide, no layout, nothing moved', !own.layout && own.glues.length === 2 && Math.abs(afterOwn[51].x - beforeOwn[51].x) <= 1 && Math.abs(afterOwn[52].y - beforeOwn[52].y) <= 2, { own, b: beforeOwn[51], a: afterOwn[51] });

// ---------- a new slide: the layout of the one it follows ----------
await app(async () => { const ed = await import('/tests/e2e/editor-api.js'); ed.selectSlide(0); ed.addSlide(0); });
await page.waitForTimeout(150);
const newSlide = await app(async () => { const { state, session } = await import('/tests/e2e/page-api.js'); return { layout: state.slides[session.currentSlideIndex].layout, empty: document.querySelectorAll('#slide-canvas .layout-empty.empty').length }; });
check('a new slide after a text-figure slide: text-figure, its 2 glues empty', newSlide.layout === 'text-figure' && newSlide.empty === 2, newSlide);
// a title layout with the master's title: offered to drop the master
await pick('title');
await page.waitForTimeout(150);
const noMaster = await app(() => Boolean(document.querySelector('[data-layout-op="no-master"]')));
await page.click('[data-layout-op="no-master"]').catch(() => {});
await page.waitForTimeout(150);
const nm = await app(async () => { const { state, session } = await import('/tests/e2e/page-api.js'); return state.slides[session.currentSlideIndex].master; });
check('title layout under a master showing the title: "No master for this slide" → master:none', noMaster && nm === 'none', { noMaster, nm });
await app(async () => { const { state, session } = await import('/tests/e2e/page-api.js'); const ed = await import('/tests/e2e/editor-api.js'); ed.addSlide(session.currentSlideIndex); });
await page.waitForTimeout(100);
const afterTitle = await app(async () => { const { state, session } = await import('/tests/e2e/page-api.js'); return state.slides[session.currentSlideIndex].layout; });
check('a new slide after a title slide: title and content', afterTitle === 'title-content', afterTitle);

// ---------- layouts.gl and a master's layouts ----------
const LIB = `.layout {quote} label:"A big quote" margin:10
	.glue {quote} x:"=margin" y:30 width:"=100 - 2*margin" height:50 dir:down align:center pack:center accepts:text
`;
const lib = await app(async (LIB) => {
    const { applyLibraryText, libraryText } = await import('/core/macros.js');
    applyLibraryText('layouts.gl', LIB);
    const { getLayout } = await import('/core/layouts.js');
    const l = getLayout('quote');
    return { label: l && l.label, glues: l && l.glues.map(s => s.name), params: l && l.params, back: libraryText('layouts.gl') };
}, LIB);
check('layouts.gl: a layout of its own (quote, margin:10)', lib.label === 'A big quote' && JSON.stringify(lib.glues) === '["quote"]' && lib.params.margin === 10, lib);
check('…written back the same', lib.back.includes('.layout {quote} label:"A big quote" margin:10') && lib.back.includes('\t.glue {quote} x:"=margin" y:30 width:"=100 - 2*margin" height:50 dir:down align:center pack:center accepts:text'), lib.back);
const offered = await app(async () => {
    const { state, session } = await import('/tests/e2e/page-api.js');
    const ed = await import('/tests/e2e/editor-api.js');
    ed.selectSlide(0);
    ed.editMaster();
    await new Promise(r => setTimeout(r, 100));
    const box = (n) => document.querySelector(`[data-master-layout="${n}"]`);
    box('quote').click();
    box('title').click();
    await new Promise(r => setTimeout(r, 50));
    const layouts = state.masters[session.editingMasterIndex].layouts;
    session.editingMasterIndex = null;
    ed.selectSlide(0);
    await new Promise(r => setTimeout(r, 50));
    const groups = [...document.querySelectorAll('.layout-group-label')].map(g => g.textContent);
    const first = [...document.querySelectorAll('.layout-cards')][0];
    return { layouts, groups, first: first ? [...first.querySelectorAll('[data-layout-pick]')].map(b => b.dataset.layoutPick) : [] };
});
check('a master offering title and quote: layouts:…; the slide\'s pictures: the master\'s first', /quote/.test(offered.layouts) && /title/.test(offered.layouts) && offered.groups.length === 2 && offered.first.includes('quote') && offered.first.includes('title') && !offered.first.includes('grid'), offered);
gl = await text();
check('…written: .master … layouts:…', /\.master \{[^}]+\} id:\S+ layouts:/.test(gl), gl.split('\n').find(l => l.startsWith('.master')));

// a slide using the library's layout, with its parameter
await app(async () => {
    const { state, session } = await import('/tests/e2e/page-api.js');
    state.slides[2].layout = 'quote';
    state.slides[2].layoutParams = { margin: 20 };
    state.slides[2].elements = [{ type: 'text', id: 90, content: 'To be or not to be', on: 'quote', fontSize: 60 }];
    (await import('/tests/e2e/editor-api.js')).selectSlide(2);
});
await page.waitForTimeout(150);
const q = await app(async () => (await import('/tests/e2e/page-api.js')).state.slides[2].elements.map(x => [x.x, x.width]));
check('quote margin:20: the quote 20% in, 60% wide', q[0][0] === 384 && q[0][1] === 1152, q);

// ---------- right-click: hang from a glue, free it; add a slide after ----------
await app(async () => (await import('/tests/e2e/editor-api.js')).selectSlide(0));
await page.waitForTimeout(150);
const rightClick = async (sel) => {
    // on that node itself (hanging objects may sit over one another's corners)
    await page.locator(sel).dispatchEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 300 });
    await page.waitForTimeout(100);
    return app(() => [...document.querySelectorAll('#gl-context-menu.open button')].map(b => b.textContent.trim()));
};
let menu = await rightClick('#slide-canvas [data-element-id="3"]');
check('right-click a hanging text: Hang from figure (layout), Free it', menu.some(t => /Hang from figure \(layout\)/.test(t)) && menu.some(t => /Free it \(hangs from text/.test(t)), menu);
await app((t) => [...document.querySelectorAll('#gl-context-menu.open button')].find(b => b.textContent.includes(t)).click(), 'Free it');
await page.waitForTimeout(150);
check('…Free it: free', !(await els())[3].on);
menu = await rightClick('#slide-canvas [data-element-id="3"]');
check('right-click it free: Hang from text, Hang from figure; no Free it', menu.some(t => /Hang from text/.test(t)) && !menu.some(t => /Free it/.test(t)), menu);
await app((t) => [...document.querySelectorAll('#gl-context-menu.open button')].find(b => b.textContent.includes(t)).click(), 'Hang from text');
await page.waitForTimeout(150);
check('…Hang from text: hanging again', (await els())[3].on === 'text');
const nSlides = await app(async () => (await import('/tests/e2e/page-api.js')).state.slides.length);
menu = await rightClick('.thumb-container >> nth=0');
check('right-click a slide\'s thumbnail: Add a slide after this one', menu.some(t => /Add a slide after this one/.test(t)), menu);
await app((t) => [...document.querySelectorAll('#gl-context-menu.open button')].find(b => b.textContent.includes(t)).click(), 'Add a slide after this one');
await page.waitForTimeout(200);
const added2 = await app(async () => { const { state, session } = await import('/tests/e2e/page-api.js'); return { n: state.slides.length, at: session.currentSlideIndex, layout: state.slides[1].layout, empty: state.slides[1].elements.length }; });
check('…a new slide right after it (2nd), its layout', added2.n === nSlides + 1 && added2.at === 1 && added2.layout === 'text-figure' && added2.empty === 0, added2);

// ---------- editing a layout, saving it (layouts.gl), a new one ----------
await app(async () => (await import('/tests/e2e/editor-api.js')).selectSlide(0));
await page.waitForTimeout(150);
await page.click('[data-layout-op="edit"]');
await page.waitForTimeout(150);
const editingNow = await app(async () => { const s = (await import('/tests/e2e/page-api.js')).state.slides[0]; return { layout: s.layout, glues: s.elements.filter(x => x.type === 'glue').map(g => [g.name, g.width]), banner: document.querySelector('.layout-editing label')?.textContent }; });
check('✎ Edit this layout: its glues on the slide, the panel says so', !editingNow.layout && editingNow.glues.length === 2 && /Editing the layout/.test(editingNow.banner || ''), editingNow);
await app(async () => { const s = (await import('/tests/e2e/page-api.js')).state.slides[0]; const g = s.elements.find(x => x.type === 'glue' && x.name === 'figure'); g.width -= 192; (await import('/tests/e2e/editor-api.js')).renderEditor(); });
await page.click('[data-layout-op="save-edit"]');
await page.waitForTimeout(300);
const saved = await app(async () => {
    const { state, session } = await import('/tests/e2e/page-api.js');
    const { getLayout } = await import('/core/layouts.js');
    const l = getLayout('text-figure');
    const s = state.slides[0];
    return { source: l.source, text: l.glues.find(g => g.name === 'text').width, figure: l.glues.find(g => g.name === 'figure').width, layout: s.layout, own: s.elements.filter(x => x.type === 'glue').length, imports: state.imports, other: state.slides[1].layout };
});
check('Save the layout: in layouts.gl; the unchanged glue keeps its formula (=split), the narrowed one in percent', saved.source === 'layouts.gl' && saved.text === '=split' && saved.figure === 32 && saved.imports.includes('layouts.gl'), saved);
check('…the slide uses it again, no glues of its own', saved.layout === 'text-figure' && saved.own === 0, saved);
const lib2 = await app(async () => (await import('/core/macros.js')).libraryText('layouts.gl'));
check('…layouts.gl holds it', lib2.includes('.layout {text-figure}') && lib2.includes('.glue {figure} x:"=5 + split + space" y:21 width:32') && lib2.indexOf('.glue {text}') < lib2.indexOf('.glue {figure}'), lib2);
// a new one from a slide's own glues
await app(async () => { const ed = await import('/tests/e2e/editor-api.js'); ed.selectSlide(0); });
await page.click('[data-layout-op="edit"]');
await page.waitForTimeout(150);
await page.fill('#layout-new-name', 'my-split');
await page.click('[data-layout-op="save-new"]');
await page.waitForTimeout(300);
const mine = await app(async () => { const { getLayout } = await import('/core/layouts.js'); const l = getLayout('my-split'); return { l: l && l.glues.map(g => g.name), source: l && l.source, slide: (await import('/tests/e2e/page-api.js')).state.slides[0].layout, pick: Boolean(document.querySelector('[data-layout-pick="my-split"]')) }; });
check('Save as new (my-split): a layout of its own, the slide uses it, a picture for it', JSON.stringify(mine.l) === '["text","figure"]' && mine.source === 'layouts.gl' && mine.slide === 'my-split' && mine.pick, mine);
// for all my projects: My layouts (the settings folder)
await page.click('[data-layout-op="edit"]');
await page.waitForTimeout(150);
await page.fill('#layout-new-name', 'everywhere');
await page.selectOption('#layout-save-where', 'user');
await page.click('[data-layout-op="save-new"]');
await page.waitForTimeout(300);
const userL = await app(async () => {
    const L = await import('/core/layouts.js');
    await new Promise(r => setTimeout(r, 50));
    document.querySelectorAll('details.layout-picker').forEach(d => { d.open = true; });
    const card = document.querySelector('[data-layout-pick="everywhere"]');
    return { origin: L.layoutOrigin(L.getLayout('everywhere')), mine: L.getUserLayouts().map(l => l.name), inProject: (await import('/tests/e2e/page-api.js')).state.layouts.some(l => l.name === 'everywhere'), tag: card && card.querySelector('.layout-origin')?.textContent, text: (await import('/core/macros.js')).libraryText(L.USER_LAYOUTS) };
});
check('Save for all my projects: in My layouts (not the project), a card marked "mine"', userL.origin === 'user' && userL.mine.includes('everywhere') && !userL.inProject && userL.tag === 'mine' && userL.text.includes('.layout {everywhere}'), userL);
await page.click('[data-layout-op="open-user-library"]');
await page.waitForTimeout(300);
const userTab = await app(() => document.querySelector('[data-file="~/layouts.gl"].active')?.textContent);
check('✎ My layouts: the source editor on them (My layouts (all projects))', userTab === 'My layouts (all projects)', userTab);
await app(async () => (await import('/editor/inspector/index.js')).closeGlInspector());
await app(async () => { const { state, session } = await import('/tests/e2e/page-api.js'); state.slides[0].layout = 'my-split'; (await import('/tests/e2e/editor-api.js')).selectSlide(0); });
await page.waitForTimeout(100);

// Cancel gives up
await page.click('[data-layout-op="edit"]');
await page.waitForTimeout(150);
await page.click('[data-layout-op="cancel-edit"]');
await page.waitForTimeout(150);
const cancelled = await app(async () => { const s = (await import('/tests/e2e/page-api.js')).state.slides[0]; return { layout: s.layout, glues: s.elements.filter(x => x.type === 'glue').length }; });
check('Cancel: the layout as it was, no glues left on the slide', cancelled.layout === 'my-split' && cancelled.glues === 0, cancelled);
// ✎ Open layouts.gl: the source editor on it
await page.click('[data-layout-op="open-library"]');
await page.waitForTimeout(300);
const insp = await app(() => ({ open: document.querySelector('.gl-inspector')?.classList.contains('open') ?? Boolean(document.querySelector('.open [data-file="layouts.gl"]')), tab: document.querySelector('[data-file="layouts.gl"].active')?.textContent }));
check('✎ Open layouts.gl: the source editor, on layouts.gl', insp.tab === 'layouts.gl', insp);
await app(async () => (await import('/editor/inspector/index.js')).closeGlInspector());

// ---------- the export ----------
const html = await app(async () => (await import('/export/html.js')).getExportHtmlString({ notes: false }));
check('the export: hanging objects at their places', /data-glid="90" style="position: absolute; left:384px; top:\d+px;width:1152px;/.test(html), html.match(/data-glid="90"[^>]{0,120}/)?.[0]);
check('…glues not shown', /data-glid="20"[^>]*display:none/.test(html), html.match(/data-glid="20"[^>]{0,300}/)?.[0]);

// ---------- Fixed: losses and mix-ups found by a scan ----------
const load = (gl) => app(async (gl) => {
    await (await import('/ui/project.js')).createProject('Scan');
    const { state, parseProjectContent, applyProjectData, session } = await import('/tests/e2e/page-api.js');
    applyProjectData(parseProjectContent(gl));
    const ed = await import('/tests/e2e/editor-api.js');
    ed.selectSlide(0);
    ed.renderEditor();
}, gl);
const glNow = () => app(async () => (await import('/tests/e2e/page-api.js')).serializeProject());
const slideNow = () => app(async () => JSON.parse(JSON.stringify((await import('/tests/e2e/page-api.js')).state.slides[0], (k, v) => (k.startsWith('_') ? undefined : v))));

// a layout that isn't loaded keeps what hangs from it (and shows it)
await load(`.project {S} version:2 width:1920 height:1080\n.slide {A} id:1 layout:notloaded\n.text id:3 on:text content:"hello"\n`);
let sl = await slideNow();
const kept = await glNow();
check('a layout not loaded: its objects keep on: (saved), shown in a column meanwhile', /\.text id:3 on:text/.test(kept) && sl.elements[0].x > 0 && sl.elements[0].width > 100, { line: kept.split('\n').find(l => l.includes('id:3')), el: sl.elements[0] });

// grouping hanging objects: the group places them (their positions are saved)
await load(`.project {S} version:2 width:1920 height:1080\n.slide {A} id:1\n.glue id:20 name:col x:100 y:100 width:800 height:600\n.text id:21 on:col content:"one"\n.text id:22 on:col content:"two"\n`);
await app(async () => {
    const { setSelectedElementIndices } = await import('/tests/e2e/page-api.js');
    setSelectedElementIndices([1, 2], 2);
    (await import('/tests/e2e/editor-api.js')).groupSelected();
});
const grouped = await glNow();
check('grouping hanging objects: freed, their positions written in the group', !/^\t\.text[^\n]*on:col/m.test(grouped) && /^\t\.text id:21 x:\d/m.test(grouped), grouped.split('\n').filter(l => l.includes('id:2')).join(' | '));

// Edit this layout → Save as new: the new layout has the parameters its formulas use
await load(`.project {S} version:2 width:1920 height:1080\n.slide {A} id:1 layout:text-figure split:40\n.text id:3 on:text content:"words words words"\n.shape id:4 on:figure ratio:1.5\n`);
await app(async () => document.querySelector('[data-layout-op="edit"]').click());
await page.waitForTimeout(150);
const asNew = await app(async () => {
    const { state, session } = await import('/tests/e2e/page-api.js');
    const err = await (await import('/types/slides/editor/layouts.js')).saveAsLayout(state.slides[0], 'mine');
    (await import('/tests/e2e/editor-api.js')).renderEditor();
    const { getLayout } = await import('/core/layouts.js');
    const s = state.slides[0];
    return { err, params: getLayout('mine')?.params, layout: s.layout, split: s.layoutParams?.split, text: s.elements.find(e => e.id === 3).width, fig: s.elements.find(e => e.id === 4).width };
});
check('Save as new: the new layout keeps the parameters (split, space) and the slide its values', !asNew.err && asNew.params && asNew.params.split !== undefined && asNew.params.space !== undefined && asNew.layout === 'mine' && Number(asNew.split) === 40 && asNew.text > 500 && asNew.fig > 500, asNew);

// the slide's own glues stay its own: not saved into the layout; Cancel removes only glues drawn meanwhile
await load(`.project {S} version:2 width:1920 height:1080\n.slide {A} id:1 layout:title-content\n.glue id:30 name:extra x:1500 y:900 width:300 height:100\n.text id:31 on:body content:"body"\n`);
await app(async () => document.querySelector('[data-layout-op="edit"]').click());
await page.waitForTimeout(150);
await app(async () => {
    const { state, allocateElementId, session } = await import('/tests/e2e/page-api.js');
    state.slides[0].elements.push({ type: 'glue', id: allocateElementId(), name: 'drawn', x: 100, y: 900, width: 300, height: 100 });
    (await import('/tests/e2e/editor-api.js')).renderEditor();
});
await app(async () => document.querySelector('[data-layout-op="cancel-edit"]').click());
await page.waitForTimeout(150);
sl = await slideNow();
check('Cancel: the glue drawn meanwhile goes, the slide\'s own glue stays', sl.layout === 'title-content' && JSON.stringify(sl.elements.filter(e => e.type === 'glue').map(e => e.name)) === '["extra"]', sl.elements.map(e => e.name || e.id));
await app(async () => document.querySelector('[data-layout-op="edit"]').click());
await page.waitForTimeout(150);
const savedTC = await app(async () => {
    const { state, session } = await import('/tests/e2e/page-api.js');
    const err = await (await import('/types/slides/editor/layouts.js')).saveAsLayout(state.slides[0], 'title-content');
    const { getLayout } = await import('/core/layouts.js');
    return { err, glues: getLayout('title-content').glues.map(g => g.name), own: state.slides[0].elements.filter(e => e.type === 'glue').map(e => e.name) };
});
check('Save: the layout gets its own glues, not the slide\'s (which stays on the slide)', !savedTC.err && JSON.stringify(savedTC.glues) === '["body"]' && JSON.stringify(savedTC.own) === '["extra"]', savedTC);

// pasting glues with what hangs from them: the copies hang from the pasted glues
await load(`.project {S} version:2 width:1920 height:1080\n.slide {A} id:1\n.glue id:20 x:100 y:100 width:800 height:300\n.text id:21 on:20 content:"a"\n.glue id:22 name:row x:100 y:500 width:800 height:300 dir:right\n.text id:23 on:row content:"b"\n`);
await app(async () => { const { setSelectedElementIndices } = await import('/tests/e2e/page-api.js'); setSelectedElementIndices([0, 1, 2, 3], 3); document.activeElement?.blur?.(); });
await page.keyboard.press('Control+c');
await page.keyboard.press('Control+v');
await page.waitForTimeout(300);
sl = await slideNow();
const pasted = sl.elements.slice(4);
const pg = pasted.filter(e => e.type === 'glue'), pt = pasted.filter(e => e.type === 'text');
check('paste: the copies hang from the pasted glues (id remapped, a taken name renamed)', pasted.length === 4 && pt[0].on === String(pg[0].id) && pg[1].name === 'row2' && pt[1].on === 'row2' && sl.elements[1].on === '20' && sl.elements[3].on === 'row', pasted.map(e => `${e.type}:${e.id}:${e.name || ''}:${e.on || ''}`));

check('no page errors', errors.length === 0, errors);
console.log(out.join('\n'));
printed = true;
await browser.close();
