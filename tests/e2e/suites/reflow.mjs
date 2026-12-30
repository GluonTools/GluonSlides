// A page laid out again for a phone (core/reflow.js, types/page/export.js):
// objects side by side one under the other, a glue going across a column
// (narrow:row keeps it, scaled), what a shape holds kept inside it, texts
// across the whole width; the exported page switching to it under 700 px
// (seen in a browser at phone and desktop widths); .page reflow:no; the
// panel's "On a phone" for the page and for a glue.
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

const GL = `.project {Reflow} type:page version:2 width:1200 height:600 nextid:40
.page {Reflow} id:1
.text id:2 x:60 y:40 width:1080 height:100 fontSize:48
	# A heading across the page
.shape id:3 x:60 y:200 width:340 height:200 bg:#3b82f6
.shape id:4 x:430 y:200 width:340 height:200 bg:#ef4444
.shape id:5 x:800 y:200 width:340 height:200 bg:#22c55e
.glue id:6 name:row x:60 y:460 width:1080 height:300 dir:right fit:fill
.text id:7 on:row x:60 y:460 width:340 height:300 fontSize:28
	A text in a row, with enough words that it wraps over a few lines when the row is a column on a phone.
.figure id:8 on:row x:430 y:460 width:400 height:300 bg:#f59e0b
.text id:9 on:row x:860 y:460 width:280 height:300 fontSize:28
	Another text in the row.
.glue id:10 name:icons x:60 y:820 width:1080 height:120 dir:right narrow:row
.shape id:11 on:icons x:60 y:820 width:120 height:120 bg:#a855f7
.shape id:12 on:icons x:240 y:820 width:120 height:120 bg:#a855f7
.shape id:13 x:60 y:1000 width:1080 height:300 bg:#e2e8f0
.text id:14 x:100 y:1040 width:500 height:200 fontSize:28
	A text on a card: it stays on it.
.shape id:15 x:700 y:1040 width:400 height:220 bg:#64748b
`;

await page.goto(`${BASE_URL}/index.html`);
await page.waitForTimeout(300);
await app(async (gl) => { await (await import('/ui/project.js')).openProjectByPath('/x/Reflow/Reflow.gl', gl); }, GL);
await page.waitForTimeout(600);

// ---------- the narrow layout ----------
const L = await app(async () => {
    const { state } = await import('/tests/e2e/page-api.js');
    const { narrowLayout } = await import('/core/reflow.js');
    const n = narrowLayout(state.slides[0], state);
    const vis = (id) => { const b = n.boxes.get(id); if (!b) return null; const k = b.scale || 1; return { x: b.x, y: b.y, w: b.width * k, h: b.height * k, scale: b.scale || 1 }; };
    return { width: n.width, height: n.height, boxes: Object.fromEntries([...n.boxes.keys()].map(id => [id, vis(id)])) };
});
const B = L.boxes;
const inWidth = Object.values(B).every(b => b.x >= 0 && b.x + b.w <= L.width + 0.5);
check('every object within the narrow page (600 wide)', L.width === 600 && inWidth, JSON.stringify(Object.entries(B).filter(([, b]) => b.x + b.w > L.width + 0.5)));
check('the heading: across the whole width (less the margins), measured again', B[2].x === 24 && Math.round(B[2].w) === 552 && B[2].h > 40, JSON.stringify(B[2]));
check('three shapes side by side: one under the other, left one first', B[3].y > B[2].y + B[2].h && B[4].y >= B[3].y + B[3].h && B[5].y >= B[4].y + B[4].h, JSON.stringify([B[3], B[4], B[5]]));
check('…kept at their own size when they fit (no scale), aligned alike (the row was centred: centred)', B[3].scale === 1 && Math.round(B[3].w) === 340 && B[3].x === B[4].x && B[4].x === B[5].x && Math.abs(B[3].x - (600 - 340) / 2) < 0.5, JSON.stringify([B[3], B[4], B[5]]));
check('a glue going across: a column (its texts the whole width, one under the other)', B[7].y < B[8].y && B[8].y < B[9].y && Math.round(B[7].w) === 552 && B[7].x === 24, JSON.stringify([B[6], B[7], B[8], B[9]]));
check('…the row\'s text measured at its new width (taller than in the row)', B[7].h > 60, JSON.stringify(B[7]));
check('…the glue as tall as its column', Math.abs(B[6].y + B[6].h - (B[9].y + B[9].h)) < 1, JSON.stringify([B[6], B[9]]));
check('narrow:row: the glue kept as it is (scaled down), side by side', Math.abs(B[11].y - B[12].y) < 0.5 && B[12].x > B[11].x + B[11].w && B[10].scale < 1, JSON.stringify([B[10], B[11], B[12]]));
check('a shape holding objects: they stay inside it, one under the other', B[14].y >= B[13].y && B[15].y > B[14].y + B[14].h - 1 && B[15].y + B[15].h <= B[13].y + B[13].h + 0.5 && B[14].x > B[13].x, JSON.stringify([B[13], B[14], B[15]]));
check('the page as tall as what it holds', Math.abs(L.height - (B[13].y + B[13].h + 24)) < 2, `${L.height}`);

// ---------- the exported page: in a browser, at a phone's and a desktop's width ----------
const html = await app(async () => (await import('/export/html.js')).getExportHtmlString());
check('the export carries the narrow layout (its CSS)', /\.gl-page\.gl-narrow > \[data-glid="7"\]/.test(html) && /var NW = 600/.test(html), '');
const tmp = mkdtempSync(join(tmpdir(), 'gl-reflow-'));
writeFileSync(join(tmp, 'page.html'), html);
const v = await browser.newPage({ viewport: { width: 390, height: 800 } });
v.on('pageerror', e => errors.push('export: ' + e.message));
await v.goto('file://' + join(tmp, 'page.html'));
await v.waitForTimeout(400);
const geo = () => v.evaluate(() => {
    const r = (id) => { const b = document.querySelector(`[data-glid="${id}"]`).getBoundingClientRect(); return { x: Math.round(b.left), y: Math.round(b.top + scrollY), w: Math.round(b.width), h: Math.round(b.height) }; };
    return { narrow: document.getElementById('slide-0').classList.contains('gl-narrow'), docW: document.documentElement.scrollWidth, s3: r(3), s4: r(4), t7: r(7), f8: r(8), heading: r(2) };
});
const phone = await geo();
check('on a phone (390 px): the narrow layout, nothing wider than the screen', phone.narrow && phone.docW <= 390, JSON.stringify(phone));
check('…the shapes one under the other', phone.s4.y >= phone.s3.y + phone.s3.h - 1 && Math.abs(phone.s4.x - phone.s3.x) < 2, JSON.stringify([phone.s3, phone.s4]));
check('…the text larger than the page scaled down would show it (fills the width)', phone.t7.w > 340 && phone.heading.w > 340, JSON.stringify([phone.t7, phone.heading]));
check('…a figure shown at its narrow size (scaled)', phone.f8.w <= 390 && phone.f8.y > phone.t7.y, JSON.stringify(phone.f8));
await v.setViewportSize({ width: 1300, height: 800 });
await v.waitForTimeout(300);
const wide = await geo();
check('on a desktop: the page as it is (the shapes side by side)', !wide.narrow && Math.abs(wide.s3.y - wide.s4.y) < 2 && wide.s4.x > wide.s3.x + wide.s3.w, JSON.stringify([wide.s3, wide.s4]));
await v.setViewportSize({ width: 390, height: 800 });
await v.waitForTimeout(300);
check('back to a phone: switched again', (await geo()).narrow, '');
await v.close();

// ---------- reflow:no; the file; the panel ----------
await app(async () => { const m = await import('/tests/e2e/page-api.js'); m.setSelectedElementIndices([], null); (await import('/tests/e2e/editor-api.js')).renderEditor(); });
const options = await app(() => [...(document.querySelector('#properties-body [data-page-reflow]')?.options || [])].map(o => o.value));
check('the panel (nothing selected): On a phone, laid out again or as it is', JSON.stringify(options) === '["yes","no"]', JSON.stringify(options));
await page.selectOption('#properties-body [data-page-reflow]', 'no');
await page.waitForTimeout(200);
const off = await app(async () => {
    const m = await import('/tests/e2e/page-api.js');
    const gl = m.serializeProject();
    const html = await (await import('/export/html.js')).getExportHtmlString();
    return { gl: gl.match(/^\.page .*$/m)[0], css: /gl-narrow >/.test(html), nw: (html.match(/var NW = (\d+)/) || [])[1] };
});
check('"As it is": .page … reflow:no written', off.gl === '.page {Reflow} id:1 reflow:no', off.gl);
check('…the export has no narrow layout (scaled down as before)', !off.css && off.nw === '0', JSON.stringify(off));
await page.selectOption('#properties-body [data-page-reflow]', 'yes');
await page.waitForTimeout(200);
const back = await app(async () => (await import('/tests/e2e/page-api.js')).serializeProject().match(/^\.page .*$/m)[0]);
check('back to "Laid out again": nothing written (the default)', back === '.page {Reflow} id:1', back);
const glueLines = await app(async () => (await import('/tests/e2e/page-api.js')).serializeProject().split('\n').filter(l => /^\.(column|row|grid)\b/.test(l)));
check('a glue: narrow:row written, the default (a column) not', /narrow:row/.test(glueLines[1] || '') && !/narrow:/.test(glueLines[0] || ''), JSON.stringify(glueLines));
const bad = await app(async () => { try { (await import('/tests/e2e/page-api.js')).parseProjectContent('.project {X} type:page\n.page {X} id:1 reflow:maybe\n'); return 'parsed'; } catch (e) { return e.message; } });
check('reflow: other than yes / no: an error that says so', /reflow: is yes or no/.test(bad), bad);
// the glue's field, on a page only
await app(async () => { const m = await import('/tests/e2e/page-api.js'); m.setSelectedElementIndices([4], 4); (await import('/tests/e2e/editor-api.js')).renderEditor(); });
const glueField = await app(() => [...(document.querySelector('#properties-body select[data-prop="narrow"]')?.options || [])].map(o => o.value));
check('a glue on a page: On a phone (a column / as it is)', JSON.stringify(glueField) === '["column","row"]', JSON.stringify(glueField));

rmSync(tmp, { recursive: true, force: true });
console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
