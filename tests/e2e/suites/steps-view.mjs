// The step view (editor/stepView.js): the bar over the canvas (a segment
// per step and All, the steps looked at in yellow), ←/→ through the steps
// and on to the next slide, Ctrl+←/→ and Shift+click for a run of steps
// (all of them: All), the other steps' objects faint and clicked through,
// new objects at the step looked at, thumbnails with their step count;
// on a page, a scroll stepper's steps.
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + x : ''}`);
const app = (fn, arg) => page.evaluate(fn, arg);

const GL = `.project {Builds} version:2 width:1920 height:1080 nextid:40
.slide {Plain} id:1
.text id:2 x:100 y:100 width:800 height:100
	Nothing builds here
.slide {Three} id:10
.text id:11 x:100 y:100 width:800 height:100
	Always
.text id:12 x:100 y:300 width:800 height:300 until:1
	First
.text id:13 x:100 y:300 width:800 height:300 step:2 until:2
	Second
.text id:14 x:100 y:300 width:800 height:300 step:3
	Third
.slide {Two} id:20
.text id:21 x:100 y:100 width:800 height:100
	Base
.text id:22 x:100 y:300 width:800 height:100 step:2
	Later
`;

await page.goto(`${BASE_URL}/index.html`);
await app(async (gl) => { await (await import('/ui/project.js')).openProjectByPath('/x/B/B.gl', gl); }, GL);
await page.waitForTimeout(500);

const bar = () => app(() => {
    const b = document.getElementById('step-bar');
    return { hidden: b.hidden, segs: [...b.querySelectorAll('.step-seg')].map(s => s.dataset.step + (s.classList.contains('on') ? '*' : '')).join(' ') };
});
const clear = () => app(() => [...document.querySelectorAll('#slide-canvas .canvas-element')].filter(n => !n.classList.contains('step-faint')).map(n => n.textContent.trim()).join(' / '));
const where = () => app(async () => (await import('/tests/e2e/page-api.js')).session.currentSlideIndex);
const key = async (k) => { await page.keyboard.press(k); await page.waitForTimeout(120); };
const empty = async () => { // nothing selected, no field focused
    await app(async () => { document.activeElement && document.activeElement.blur(); (await import('/tests/e2e/page-api.js')).setSelectedElementIndices([], null); });
    await page.waitForTimeout(60);
};

// ---------- thumbnails ----------
const counts = await app(() => [...document.querySelectorAll('.thumb-container')].map(c => (c.querySelector('.thumb-steps') || {}).textContent || ''));
check('thumbnails: the step count of slides that build up', JSON.stringify(counts) === JSON.stringify(['', '3 steps', '2 steps']), JSON.stringify(counts));

// ---------- the bar ----------
check('a slide without builds: no bar', (await bar()).hidden);
await app(async () => (await import('/tests/e2e/editor-api.js')).selectSlide(1));
await page.waitForTimeout(150);
check('a slide with 3 steps: 1 2 3 and All (All marked)', JSON.stringify(await bar()) === JSON.stringify({ hidden: false, segs: '1 2 3 all*' }), JSON.stringify(await bar()));
await page.click('#step-bar .step-seg[data-step="2"]');
await page.waitForTimeout(120);
check('click 2: step 2 marked', (await bar()).segs === '1 2* 3 all', (await bar()).segs);
check('…its objects clear, the others faint', await clear() === 'Always / Second', await clear());
const through = await app(() => getComputedStyle([...document.querySelectorAll('#slide-canvas .canvas-element')].find(n => n.textContent.trim() === 'First')).pointerEvents);
check('…faint objects let clicks through (to what is under them)', through === 'none', through);
await page.click('#step-bar .step-seg[data-step="3"]', { modifiers: ['Shift'] });
await page.waitForTimeout(120);
check('Shift+click 3: steps 2–3', (await bar()).segs === '1 2* 3* all', (await bar()).segs);
check('…objects of either step clear', await clear() === 'Always / Second / Third', await clear());
await page.click('#step-bar .step-seg[data-step="1"]', { modifiers: ['Shift'] });
await page.waitForTimeout(120);
check('Shift+click 1 too: every step is All', (await bar()).segs === '1 2 3 all*', (await bar()).segs);

// ---------- keys ----------
await empty();
await key('ArrowLeft');
check('All, ←: the last step', (await bar()).segs === '1 2 3* all', (await bar()).segs);
await key('ArrowLeft');
await key('ArrowLeft');
check('←, ←: step 1', (await bar()).segs === '1* 2 3 all' && await clear() === 'Always / First', `${(await bar()).segs} | ${await clear()}`);
await key('Control+ArrowRight');
check('Ctrl+→: steps 1–2', (await bar()).segs === '1* 2* 3 all', (await bar()).segs);
await key('Control+ArrowRight');
check('Ctrl+→ again: every step, All', (await bar()).segs === '1 2 3 all*', (await bar()).segs);
await page.click('#step-bar .step-seg[data-step="3"]');
await page.waitForTimeout(100);
await empty();
await key('ArrowRight');
check('past the last step, →: the next slide at its first step', await where() === 2 && (await bar()).segs === '1* 2 all', `${await where()} ${(await bar()).segs}`);
await key('ArrowRight');
await key('ArrowRight');
check('the last slide, → past its last step: stays there', await where() === 2 && (await bar()).segs === '1 2* all', `${await where()} ${(await bar()).segs}`);
await key('ArrowLeft');
await key('ArrowLeft');
check('←: back to the previous slide at its last step', await where() === 1 && (await bar()).segs === '1 2 3* all', `${await where()} ${(await bar()).segs}`);
await key('ArrowUp');
check('↑: the previous slide, as before', await where() === 0, await where());
await key('ArrowRight');
check('a slide without builds, →: the next slide, at its first step', await where() === 1 && (await bar()).segs === '1* 2 3 all', `${await where()} ${(await bar()).segs}`);
await app(async () => (await import('/tests/e2e/editor-api.js')).selectSlide(2));
await app(async () => (await import('/tests/e2e/editor-api.js')).selectSlide(1));
await page.waitForTimeout(100);
check('a slide chosen in the list starts with All', (await bar()).segs === '1 2 3 all*', (await bar()).segs);

// ---------- new objects ----------
await page.click('#step-bar .step-seg[data-step="2"]');
await page.waitForTimeout(100);
const added = await app(async () => {
    await (await import('/tests/e2e/editor-api.js')).addElement('text');
    const { state, session } = await import('/tests/e2e/page-api.js');
    const els = state.slides[1].elements;
    return els[session.selectedElementIndex].step;
});
check('an object added at step 2 appears at step 2', added === 2, added);
const gl = await app(async () => (await import('/tests/e2e/page-api.js')).serializeProject());
check('…written step:2 (nothing else of the view in the file)', /\.text id:4\d step:2 /.test(gl), gl.split('\n').filter(l => /id:4\d/.test(l)).join(' | '));
await app(async () => (await import('/tests/e2e/page-api.js')).setSelectedElementIndices([], null));
await page.click('#step-bar .step-seg[data-step="all"]');
await page.waitForTimeout(100);
const addedAll = await app(async () => {
    await (await import('/tests/e2e/editor-api.js')).addElement('text');
    const { state, session } = await import('/tests/e2e/page-api.js');
    return state.slides[1].elements[session.selectedElementIndex].step ?? 1;
});
check('…with All: from the start', addedAll === 1, addedAll);

// ---------- a page: a scroll stepper's steps ----------
const PAGE = `.project {P} type:page version:2 width:1200 height:600 nextid:50
.page {P} id:1
.text id:2 x:60 y:40 width:1080 height:100
	Top
.stepper id:10 x:60 y:200 width:1080 height:1600 steps:3
.shape id:11 x:100 y:220 width:300 height:200 bg:#3b82f6
.shape id:12 x:100 y:220 width:300 height:200 bg:#ef4444 step:2 until:2
.shape id:13 x:100 y:220 width:300 height:200 bg:#22c55e step:3
`;
await app(async (gl) => { await (await import('/ui/project.js')).openProjectByPath('/x/P/P.gl', gl); }, PAGE);
await page.waitForTimeout(500);
check('a page with one scroll stepper: the bar shows its 3 steps', JSON.stringify(await bar()) === JSON.stringify({ hidden: false, segs: '1 2 3 all*' }), JSON.stringify(await bar()));
await page.click('#step-bar .step-seg[data-step="2"]');
await page.waitForTimeout(120);
const faint = await app(() => [...document.querySelectorAll('#slide-canvas .canvas-element')].map(n => (n.classList.contains('step-faint') ? 'f' : '-')).join(''));
check('step 2: the stepper\'s other objects faint; the rest of the page clear', faint === '----f', faint);
await empty();
await key('ArrowRight');
await key('ArrowRight');
check('→ at the stepper\'s last step: stays there (no next page)', (await bar()).segs === '1 2 3* all', (await bar()).segs);

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
