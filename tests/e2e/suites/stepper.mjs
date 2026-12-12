// A page's scroll stepper (elements/stepper, core/stepper.js, types/page/export.js):
// offered on pages only; a band with a mark per step on the canvas; the
// objects in it shown at their steps (Appears at step / Until step), and
// hidden again scrolling back, on the published page; its lines moving
// variables with the scrolling (in the editor too); pin:yes keeping what
// it holds on screen; on a phone (core/reflow.js).
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + x : ''}`);
const app = (fn, arg) => page.evaluate(fn, arg);

const GL = `.project {Stepper} type:page version:2 width:1200 height:600 nextid:50
.page {Stepper} id:1
.text id:2 x:60 y:40 width:1080 height:100 fontSize:40
	# Top
.stepper id:10 x:60 y:400 width:1080 height:2400 steps:3
	k: 0 -> 10
	n = step
.shape id:11 x:100 y:420 width:300 height:200 bg:#3b82f6
.shape id:12 x:100 y:420 width:300 height:200 bg:#ef4444 step:2 until:2
.shape id:13 x:100 y:420 width:300 height:200 bg:#22c55e step:3
.text id:14 x:500 y:420 width:600 height:100 fontSize:30
	k is .k[%.1f], step .n[%.0f]
.stepper id:20 x:60 y:3000 width:1080 height:2000 steps:2 pin:yes
.shape id:21 x:100 y:3020 width:400 height:300 bg:#a855f7
.shape id:22 x:600 y:3020 width:400 height:300 bg:#f59e0b step:2
.text id:23 x:60 y:6000 width:1080 height:100 fontSize:30
	End
`;

await page.goto(`${BASE_URL}/index.html`);
await page.waitForTimeout(300);

// ---------- slides: not offered ----------
await app(async () => { await (await import('/ui/project.js')).openProjectByPath('/x/D/D.gl', '.project {D} version:2\n.slide {One} id:1\n'); });
await page.waitForTimeout(400);
const onSlides = await app(() => [...document.querySelectorAll('.editor-toolbar .toolbar-menu button')].some(b => /Scroll stepper/.test(b.textContent)));
check('slides: no scroll stepper in the toolbar (they have clicks)', !onSlides, '');

await app(async (gl) => { await (await import('/ui/project.js')).openProjectByPath('/x/S/S.gl', gl); }, GL);
await page.waitForTimeout(600);
const onPage = await app(() => [...document.querySelectorAll('.editor-toolbar .toolbar-menu button')].some(b => /Scroll stepper/.test(b.textContent)));
check('a page: Interactive ▾ → Scroll stepper', onPage, '');

// ---------- the file ----------
const file = await app(async () => (await import('/tests/e2e/page-api.js')).serializeProject().split('\n').filter(l => /stepper|^\t(k:|n =)/.test(l)));
check('written back as read: steps, pin, its lines', JSON.stringify(file) === JSON.stringify(['.stepper id:10 x:60 y:400 width:1080 height:2400 steps:3', '\tk: 0 -> 10', '\tn = step', '.stepper id:20 x:60 y:3000 width:1080 height:2000 steps:2 pin:yes']), JSON.stringify(file));

// ---------- the canvas ----------
const band = await app(() => {
    const b = document.querySelector('#slide-canvas .element-stepper');
    const s12 = document.querySelector('#slide-canvas [data-id="12"]') || [...document.querySelectorAll('#slide-canvas .canvas-element')].find(n => n.dataset.stepLabel === '2–2');
    return { marks: b ? b.querySelectorAll('.stepper-mark').length : 0, tag: b ? b.querySelector('.stepper-tag').textContent : '',
        labels: [...document.querySelectorAll('#slide-canvas [data-step-label]')].map(n => n.dataset.stepLabel).sort() };
});
check('on the canvas: a band with a mark per step, a tag saying what it moves', band.marks === 3 && /3 steps/.test(band.tag) && /k: 0 → 10/.test(band.tag), JSON.stringify(band));
check('…the objects in it marked with their steps', JSON.stringify(band.labels) === '["2","2–2","3"]', JSON.stringify(band.labels));
const thumbs = await app(() => document.querySelectorAll('#slides-thumb-list .element-stepper').length === 0 || [...document.querySelectorAll('#slides-thumb-list .element-stepper')].every(n => n.style.display === 'none'));
check('…not drawn in the minimap', thumbs, '');

// the panel of an object in it: Appears at step / Until step
await app(async () => { const m = await import('/tests/e2e/page-api.js'); const i = m.state.slides[0].elements.findIndex(e => e.id === 13); m.setSelectedElementIndices([i], i); (await import('/tests/e2e/editor-api.js')).renderEditor(); });
const fields = await app(() => ({ step: [...(document.querySelector('#properties-body select[data-prop="step"]')?.options || [])].map(o => o.value + (o.selected ? '*' : '')),
    until: [...(document.querySelector('#properties-body [data-page-until]')?.options || [])].map(o => o.value + (o.selected ? '*' : '')) }));
check('an object in it: Appears at step (1 … its steps), Until step (the end, or a later step)', JSON.stringify(fields) === JSON.stringify({ step: ['1', '2', '3*'], until: ['*', '3'] }), JSON.stringify(fields));
await page.selectOption('#properties-body select[data-prop="step"]', '2');
await page.waitForTimeout(150);
await page.selectOption('#properties-body [data-page-until]', '2');
await page.waitForTimeout(150);
const line13 = await app(async () => (await import('/tests/e2e/page-api.js')).serializeProject().split('\n').find(l => / id:13 /.test(l)));
check('…set in the panel: step:2 until:2 written', / step:2/.test(line13) && / until:2/.test(line13), line13);
await page.selectOption('#properties-body [data-page-until]', '');
await page.selectOption('#properties-body select[data-prop="step"]', '3');
await page.waitForTimeout(150);
const back13 = await app(async () => (await import('/tests/e2e/page-api.js')).serializeProject().split('\n').find(l => / id:13 /.test(l)));
check('…"the end": until gone', / step:3/.test(back13) && !/until/.test(back13), back13);

// the stepper's panel
await app(async () => { const m = await import('/tests/e2e/page-api.js'); const i = m.state.slides[0].elements.findIndex(e => e.id === 10); m.setSelectedElementIndices([i], i); (await import('/tests/e2e/editor-api.js')).renderEditor(); });
const sp = await app(() => ({ steps: document.querySelector('#properties-body [data-prop="steps"]')?.value, tracks: document.querySelector('#properties-body [data-prop="tracks"]')?.value, hint: [...document.querySelectorAll('#properties-body .prop-hint')].map(n => n.textContent).find(t => /holds/.test(t)) || '' }));
check('the stepper\'s panel: steps, its lines, what it holds', sp.steps === '3' && sp.tracks === 'k: 0 -> 10\nn = step' && /holds 4 objects/.test(sp.hint), JSON.stringify(sp));
await page.evaluate(() => { const r = document.querySelector('#properties-body [data-stepper-scrub]'); r.value = '0.5'; r.dispatchEvent(new Event('input', { bubbles: true })); });
await page.waitForTimeout(150);
const scrub = await app(() => ({ at: document.querySelector('[data-stepper-at]').textContent, shown: document.querySelector('#slide-canvas .gl-var')?.textContent }));
check('…dragging its scrubber: the values there, on the canvas too', /step 2/.test(scrub.at) && /k = 5/.test(scrub.at) && scrub.shown === '5.0', JSON.stringify(scrub));

// the canvas scrolled: its variables follow (the middle of the window at 3/4 of it)
await app(async () => { const m = await import('/tests/e2e/page-api.js'); m.setSelectedElementIndices([], null); (await import('/tests/e2e/editor-api.js')).renderEditor(); });
const scrolled = await app(async () => {
    const ws = document.getElementById('workspace-area');
    const s = Number(document.getElementById('slide-canvas').style.getPropertyValue('--canvas-scale'));
    ws.scrollTop = 28 + (400 + 2400 * 0.75) * s - ws.clientHeight / 2;
    ws.dispatchEvent(new Event('scroll'));
    await new Promise(r => setTimeout(r, 100));
    return document.querySelector('#slide-canvas .gl-var')?.textContent;
});
check('scrolling the canvas: the stepper\'s variables follow (k = 7.5 at three quarters)', scrolled === '7.5', scrolled);

// ---------- the published page ----------
const html = await app(async () => (await import('/export/html.js')).getExportHtmlString());
check('exported: the stepper an invisible box, its objects marked with it and their steps', /data-glstepper=/.test(html) && /data-glin="10" data-gls="2" data-glu="2"/.test(html) && /data-glin="20" data-gls="2"/.test(html), '');
const tmp = mkdtempSync(join(tmpdir(), 'gl-stepper-'));
writeFileSync(join(tmp, 'page.html'), html);
const v = await browser.newPage({ viewport: { width: 1200, height: 800 } });
v.on('pageerror', e => errors.push('export: ' + e.message));
await v.goto('file://' + join(tmp, 'page.html'));
await v.waitForTimeout(400);
// the page at 1200 is its own size: the middle of the window (400) at page y = scrollY + 400
const at = async (y) => { await v.evaluate((y) => window.scrollTo(0, y), y); await v.waitForTimeout(250); return v.evaluate(() => {
    const off = (id) => document.querySelector(`[data-glid="${id}"]`).classList.contains('gl-step-off');
    const r = (id) => Math.round(document.querySelector(`[data-glid="${id}"]`).getBoundingClientRect().top);
    return { s11: off(11), s12: off(12), s13: off(13), s22: off(22), text: document.querySelector('[data-glid="14"]').textContent.trim(), top21: r(21) };
}); };
let st = await at(400 + 2400 * 0.1 - 400);
check('step 1: only what is there from the start', !st.s11 && st.s12 && st.s13, JSON.stringify(st));
check('…its variables there (k = 1 at a tenth, step 1)', /k is 1\.0, step 1/.test(st.text), st.text);
st = await at(400 + 2400 * 0.5 - 400);
check('step 2: step:2 until:2 shown', st.s12 === false && st.s13 === true, JSON.stringify(st));
check('…k = 5, step 2', /k is 5\.0, step 2/.test(st.text), st.text);
st = await at(400 + 2400 * 0.9 - 400);
check('step 3: until:2 hidden again, step:3 shown', st.s12 === true && st.s13 === false && /step 3/.test(st.text), JSON.stringify(st));
st = await at(400 + 2400 * 0.2 - 400);
check('scrolling back: hidden again (step 1)', st.s12 && st.s13 && /step 1/.test(st.text), JSON.stringify(st));
// pinned: what it holds stays at the top of the window while the band scrolls by
st = await at(3000 + 500);
const p1 = st.top21;
st = await at(3000 + 1200);
check('pin:yes: what it holds stays on screen while scrolling through it', Math.abs(st.top21 - p1) < 3 && Math.abs(st.top21 - 20) < 3, JSON.stringify([p1, st.top21]));
check('…and its steps go by (step 2 of 2 past the middle)', st.s22 === false, JSON.stringify(st));
st = await at(3000 + 2300);
check('…let go at the band\'s end (scrolls away with it)', st.top21 < 0, JSON.stringify(st));

// on a phone: a pinned stepper scaled down as it is, an unpinned one laid out
const L = await app(async () => {
    const { state } = await import('/tests/e2e/page-api.js');
    const { narrowLayout } = await import('/core/reflow.js');
    const n = narrowLayout(state.slides[0], state);
    const b = (id) => n.boxes.get(id);
    return { s10: b(10), s11: b(11), s14: b(14), s20: b(20), s21: b(21), s22: b(22) };
});
check('on a phone: an unpinned stepper lays out what it holds (the text under the shapes, the whole width)', L.s14.y > L.s11.y && Math.round(L.s14.width) === 552 && L.s14.y >= L.s10.y && L.s14.y + L.s14.height <= L.s10.y + L.s10.height + 1, JSON.stringify([L.s10, L.s11, L.s14]));
check('…a pinned one scaled down as it is (side by side kept)', Math.abs(L.s21.y - L.s22.y) < 0.5 && L.s21.scale < 1 && L.s22.x > L.s21.x, JSON.stringify([L.s20, L.s21, L.s22]));
await v.setViewportSize({ width: 390, height: 800 });
await v.waitForTimeout(300);
const ph = await v.evaluate(() => ({ narrow: document.getElementById('slide-0').classList.contains('gl-narrow'), w: document.documentElement.scrollWidth }));
check('…the exported page on a phone: laid out, nothing wider than the screen', ph.narrow && ph.w <= 390, JSON.stringify(ph));
await v.close();
rmSync(tmp, { recursive: true, force: true });

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
