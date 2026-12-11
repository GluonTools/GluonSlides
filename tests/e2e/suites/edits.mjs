// An edit committed (editor-core/edits.js): what changed found by comparing
// (each slide, master, setting), one undo step for a change and what is
// committed inside it, the redraw asked (a panel being typed in kept).
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + JSON.stringify(x) : ''}`);
const app = (fn, arg) => page.evaluate(fn, arg);

const GL = `.project {Edits} version:2 width:1920 height:1080 grid:0 nextid:80
.slide {One} id:1
.element.text id:2 x:100 y:100 width:800 height:100 fontSize:40
	First
.slide {Two} id:4
.element.text id:5 x:100 y:100 width:800 height:100 fontSize:40
	Second
.slide {Three} id:6
`;
await page.goto(`${BASE_URL}/index.html`);
await app(async (gl) => {
    await (await import('/ui/project.js')).openSampleProject();
    const { applyProjectData, parseProjectContent } = await import('/tests/e2e/page-api.js');
    applyProjectData(parseProjectContent(gl));
    const { EVENT, emit } = await import('/core/events.js');
    emit(EVENT.projectShown, { reason: 'opened' });
    (await import('/editor-core/history.js')).resetHistory();
    (await import('/tests/e2e/editor-api.js')).selectSlide(0);
    // what each commit told
    window.__edits = [];
    (await import('/core/events.js')).on(EVENT.edited, (d) => window.__edits.push(d));
}, GL);
await page.waitForTimeout(300);

const told = () => app(() => { const t = window.__edits; window.__edits = []; return t; });

// one object of one slide
let r = await app(async () => {
    const { state } = await import('/core/state.js');
    const { commit } = await import('/editor-core/edits.js');
    state.slides[1].elements[0].x = 300;
    commit();
});
let t = await told();
check('a commit tells what changed, found by comparing: that slide only', t.length === 1 && JSON.stringify(t[0].changed) === '["slide:4"]', t);
check('…and draws nothing unless asked', t[0] && t[0].redraw === 'none', t);

// a setting, and the order of the slides
await app(async () => {
    const { state } = await import('/core/state.js');
    const { commit } = await import('/editor-core/edits.js');
    state.gridSize = 40;
    commit();
    state.slides.reverse();
    commit();
});
t = await told();
check('a setting: its name', t[0] && JSON.stringify(t[0].changed) === '["gridSize"]', t);
check('slides reordered: the order, no slide\'s content', t[1] && JSON.stringify(t[1].changed) === '["order"]', t);
await app(async () => { const { state } = await import('/core/state.js'); state.slides.reverse(); (await import('/editor-core/edits.js')).commit(); });
await told();

// change(): what is committed inside it joins it, one undo step
r = await app(async () => {
    const { state } = await import('/core/state.js');
    const { change, commit } = await import('/editor-core/edits.js');
    const { session } = await import('/editor-core/session.js');
    const before = session.undoStack.length;
    change(() => {
        state.slides[0].elements[0].x = 111;
        commit({ redraw: 'canvas' }); // a helper committing on its own
        state.slides[2].name = 'Third';
        commit();
    }, { redraw: 'none' });
    return { steps: session.undoStack.length - before };
});
t = await told();
check('change(): the commits inside it joined: one undo step', r.steps === 1, r);
check('…told once, with every part it changed and the most any asked to draw', t.length === 1 && JSON.stringify(t[0].changed.sort()) === '["slide:1","slide:6"]' && t[0].redraw === 'canvas', t);

// a change that throws: what it wrote is still committed
r = await app(async () => {
    const { state } = await import('/core/state.js');
    const { change } = await import('/editor-core/edits.js');
    try { change(() => { state.slides[0].elements[0].x = 222; throw new Error('half done'); }); } catch (e) { /* expected */ }
    return state.slides[0].elements[0].x;
});
t = await told();
check('a change that throws half way: what it wrote is committed (undo and the file follow)', r === 222 && t.length === 1 && t[0].changed.includes('slide:1'), t);

// undo: not an edit; the next commit compares with the document undone
r = await app(async () => {
    const { undo } = await import('/editor-core/history.js');
    const { commit } = await import('/editor-core/edits.js');
    undo();
    commit();
});
t = await told();
check('after an undo, a commit with nothing new: nothing changed', t.length === 1 && t[0].changed.length === 0, t);

// the redraw asked: 'canvas' keeps the properties panel (a field being typed in), 'all' draws it again
r = await app(async () => {
    const { state } = await import('/core/state.js');
    const { commit } = await import('/editor-core/edits.js');
    const E = await import('/tests/e2e/editor-api.js');
    E.selectSlide(0);
    const { setSelectedElementIndices } = await import('/editor-core/session.js');
    setSelectedElementIndices([0], 0);
    E.renderEditor();
    const panel = () => document.querySelector('#properties-body')?.firstElementChild;
    const canvasNode = () => document.querySelector('#slide-canvas [data-element-id="2"]');
    const p0 = panel(); const c0 = canvasNode();
    state.slides[0].elements[0].x = 333;
    commit({ redraw: 'canvas' });
    const keptPanel = panel() === p0 && p0 !== undefined && p0 !== null;
    const redrawnCanvas = canvasNode() !== c0 && canvasNode().style.left.startsWith('333');
    const p1 = panel();
    state.slides[0].elements[0].x = 344;
    commit({ redraw: 'all' });
    return { keptPanel, redrawnCanvas, panelAgain: panel() !== p1, left: canvasNode().style.left };
});
check('redraw "canvas": the object drawn where it went, the properties panel kept', r.keptPanel && r.redrawnCanvas, r);
check('redraw "all": the panel drawn again too', r.panelAgain && r.left.startsWith('344'), r);

// an edit reaching more than the page edited (a master's object moved from the panel):
// the other pages' thumbnails follow, the panel kept
const MASTER = `.project {Masters} version:2 width:1920 height:1080 grid:0 nextid:80
.master {Footer} id:50
.element.shape id:51 x:100 y:900 width:600 height:100
.slide {One} id:1
.slide {Two} id:2
.slide {Three} id:3
`;
r = await app(async (gl) => {
    const { applyProjectData, parseProjectContent } = await import('/tests/e2e/page-api.js');
    applyProjectData(parseProjectContent(gl));
    const { EVENT, emit } = await import('/core/events.js');
    emit(EVENT.projectShown, { reason: 'opened' });
    const E = await import('/tests/e2e/editor-api.js');
    E.selectSlide(0);
    await new Promise(res => setTimeout(res, 300));
    const { session, setSelectedElementIndices } = await import('/editor-core/session.js');
    session.editingMasterIndex = 0;
    setSelectedElementIndices([0], 0);
    E.renderEditor();
    await new Promise(res => setTimeout(res, 200));
    const lefts = () => [...document.querySelectorAll('.thumb-container .thumb-canvas-scaler')].map(t => (t.innerHTML.match(/left:\s*([\d.]+)px/) || [])[1]);
    const before = lefts();
    const field = document.getElementById('prop-x');
    const panel = document.querySelector('#properties-body')?.firstElementChild;
    field.value = '700';
    field.dispatchEvent(new Event('input', { bubbles: true })); // typed: applied as it goes
    await new Promise(res => setTimeout(res, 300));
    const kept = document.querySelector('#properties-body')?.firstElementChild === panel;
    session.editingMasterIndex = null;
    return { before, after: lefts(), kept };
}, MASTER);
check('a master\'s object moved from the panel: every slide\'s thumbnail follows', r.before.every(l => l === '100') && r.after.length === 3 && r.after.every(l => l === '700'), r);
check('…the panel being typed in kept', r.kept, r);

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
