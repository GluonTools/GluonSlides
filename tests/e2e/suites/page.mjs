// The page document type (types/page/): a long page that scrolls. The
// start screen's "New page", the .gl (.project … type:page, one .page),
// its height following its content, the editor's parts (the minimap, the outline,
// a canvas that fits the width and scrolls, "Appears when scrolled into
// view", new objects where it is scrolled to), the exported HTML (fits
// the reader's width, reveals on scrolling) and recents by type.
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + x : ''}`);
const app = (fn, arg) => page.evaluate(fn, arg);

const GL = `.project {Results explained} type:page version:2 width:1200 height:600 nextid:20
.page {Results explained} id:1
.text id:2 x:60 y:40 width:1080 height:120
	# Results explained
.text id:3 x:60 y:200 width:1080 height:200
	Some words.
.text id:4 x:60 y:1500 width:1080 height:100
	## Further down
.text id:5 x:60 y:1700 width:1080 height:300 step:2
	Appears when scrolled to.
`;

// ---------- start screen: a new page ----------
await page.goto(`${BASE_URL}/index.html`);
const newButtons = await app(() => [...document.querySelectorAll('#welcome-view [data-action="new-project"]')].map(b => b.dataset.arg));
check('start screen: New slides and New page', JSON.stringify(newButtons) === '["slides","page","site"]', JSON.stringify(newButtons));
await page.click('#welcome-view [data-action="new-project"][data-arg="page"]');
const title = await app(() => document.getElementById('new-project-title').textContent);
check('the new-project window says what it makes', title === 'New Page', title);
await page.fill('#new-project-name', 'My post');
await page.click('#new-project-create-btn');
// no bridge (a browser): made after waiting for one a moment
await page.waitForFunction(() => !document.getElementById('new-project-modal').classList.contains('show'), null, { timeout: 8000 });
await page.waitForTimeout(200);
const created = await app(async () => {
    const { state } = await import('/tests/e2e/page-api.js');
    return { type: state.docType, width: state.slideWidth, pages: state.slides.length, body: document.body.dataset.docType,
        heading: document.querySelector('.sidebar-header h3').textContent,
        present: getComputedStyle(document.querySelector('.present-btn')).display };
});
check('New page: a page document, 1200 wide, one page', created.type === 'page' && created.width === 1200 && created.pages === 1, JSON.stringify(created));
check('the editor shows a page (no Present, a page title)', created.body === 'page' && created.present === 'none' && created.heading === 'Page title', JSON.stringify(created));
const newGl = await app(async () => (await import('/tests/e2e/page-api.js')).serializeProject());
check('its .gl: type:page and one .page', /^\.project [^\n]*type:page/m.test(newGl) && /^\.page \{My post\} id:1$/m.test(newGl) && !/^\.slide/m.test(newGl), newGl.split('\n').filter(l => l.startsWith('.')).join(' | '));

// an empty page: room to scroll down anyway, more as you scroll
const empty = async () => page.evaluate(() => {
    const ws = document.getElementById('workspace-area'), canvas = document.getElementById('slide-canvas');
    return { canvasH: canvas.offsetHeight, scrollH: ws.scrollHeight, clientH: ws.clientHeight,
        marker: document.querySelector('.page-end-marker')?.style.top };
});
const e1 = await empty();
check('an empty page: the canvas goes a screen further, it scrolls', e1.scrollH > e1.clientH + 200 && e1.canvasH > 600 && e1.marker === '600px', JSON.stringify(e1));
await app(() => { const ws = document.getElementById('workspace-area'); ws.scrollTop = ws.scrollHeight; });
await page.waitForTimeout(300);
const e2 = await empty();
check('scrolled to the bottom: room for more', e2.canvasH > e1.canvasH && e2.scrollH > e1.scrollH, `${e1.canvasH} -> ${e2.canvasH}`);

// ---------- a page opened ----------
await app(async (gl) => { await (await import('/ui/project.js')).openProjectByPath('/x/Results/Results.gl', gl); }, GL);
await page.waitForTimeout(500);
const opened = await app(async () => {
    const { state } = await import('/tests/e2e/page-api.js');
    return { type: state.docType, h: state.slideHeight, n: state.slides[0].elements.length };
});
check('opened: as tall as its content (the lowest bottom)', opened.type === 'page' && opened.h === 2000 && opened.n === 4, JSON.stringify(opened));
const outline = await app(() => [...document.querySelectorAll('.page-outline-item')].map(b => b.textContent.trim()));
check('the sidebar: the outline of its headings', JSON.stringify(outline) === '["Results explained","Further down"]', JSON.stringify(outline));
const fit = await app(() => {
    const ws = document.getElementById('workspace-area'), canvas = document.getElementById('slide-canvas');
    const s = Number(canvas.style.getPropertyValue('--canvas-scale'));
    return { s, wsW: ws.clientWidth, scrolls: ws.scrollHeight > ws.clientHeight + 100, overflow: getComputedStyle(ws).overflowY };
});
check('the canvas fits the width and scrolls down', Math.abs(fit.s * 1200 - (fit.wsW - 56)) < 2 && fit.scrolls && fit.overflow === 'auto', JSON.stringify(fit));
await page.click('.page-outline-item >> nth=1');
await page.waitForTimeout(200);
const went = await app(async () => ({ top: document.getElementById('workspace-area').scrollTop, sel: (await import('/tests/e2e/page-api.js')).session.selectedElementIndex }));
check('an outline item selects its heading and scrolls to it', went.sel === 2 && went.top > 500, JSON.stringify(went));
// the minimap: the whole page small over the outline, a frame on the part shown; click and drag go there
const mm = () => app(() => {
    const box = document.querySelector('#slides-thumb-list .page-minimap');
    if (!box) return null;
    const f = box.querySelector('.page-minimap-frame');
    const ws = document.getElementById('workspace-area');
    const r = box.getBoundingClientRect();
    return { objects: box.querySelectorAll('.page-minimap-scaler > .thumb-element').length, scale: Number(box.dataset.scale), h: r.height, w: r.width,
        x: r.left, y: r.top, list: document.getElementById('slides-thumb-list').clientHeight, before: box.nextElementSibling && box.nextElementSibling.className,
        frameTop: parseFloat(f.style.top), frameH: parseFloat(f.style.height), scroll: ws.scrollTop, canvasScale: Number(document.getElementById('slide-canvas').style.getPropertyValue('--canvas-scale')) };
});
let m = await mm();
check('the sidebar: a minimap of the whole page, over the outline', m && m.objects === 4 && m.before === 'page-outline', JSON.stringify(m));
const tones = await app(() => { const b = document.querySelector('#slides-thumb-list .page-minimap'); return [getComputedStyle(b).backgroundColor, getComputedStyle(b.querySelector('.page-minimap-scaler')).backgroundColor]; });
check('…the page drawn on its colour, the room around it greyed', tones[0] !== tones[1], JSON.stringify(tones));
check('…a long page fits (at most 60% of the sidebar\'s height)', m && Math.abs(m.h - 2000 * m.scale) < 2 && m.h <= m.list * 0.6 + 1, JSON.stringify(m));
check('…the frame on the part shown (scrolled to the heading)', m && Math.abs(m.frameTop - (m.scroll - 28) / m.canvasScale * m.scale) < 2 && m.frameH > 10, JSON.stringify(m));
await page.mouse.click(m.x + m.w / 2, m.y + 2);
await page.waitForTimeout(150);
const top0 = (await mm()).scroll;
check('a click at its top: the canvas scrolled to the top', top0 === 0, String(top0));
await page.mouse.move(m.x + m.w / 2, m.y + 2);
await page.mouse.down();
await page.mouse.move(m.x + m.w / 2, m.y + m.h * 0.8, { steps: 5 });
const dragged = await mm();
await page.mouse.up();
const shownH = await app(() => document.getElementById('workspace-area').clientHeight) / dragged.canvasScale;
const wanted = 28 + (m.h * 0.8 / dragged.scale - shownH / 2) * dragged.canvasScale; // the point under the pointer in the middle
check('a drag: the canvas follows (the point dragged to in the middle), the frame too', Math.abs(dragged.scroll - wanted) < 6 && Math.abs(dragged.frameTop - (dragged.scroll - 28) / dragged.canvasScale * dragged.scale) < 2, JSON.stringify({ wanted, ...dragged }));
await app(async () => {
    const { state } = await import('/tests/e2e/page-api.js');
    state.slides[0].elements[1].y = 900;
    (await import('/editor/docEditor.js')).pageHook('refreshCurrentPage');
});
const moved = await app(() => document.querySelectorAll('#slides-thumb-list .page-minimap .thumb-element')[1].style.top);
check('an edit on the canvas: the minimap redrawn', moved === '900px', moved);
await app(async () => { const { state } = await import('/tests/e2e/page-api.js'); state.slides[0].elements[1].y = 200; (await import('/tests/e2e/editor-api.js')).renderEditor(); });
const marker = await app(() => document.querySelector('.page-end-marker')?.style.top);
check('the canvas marks where the exported page ends', marker === '2000px', marker);

// ---------- reveals ----------
const badge = await app(() => [...document.querySelectorAll('#slide-canvas .canvas-element')].map(n => n.dataset.stepLabel || ''));
check('on the canvas: a mark on what appears when scrolled to', JSON.stringify(badge) === '["","","","↓"]', JSON.stringify(badge));
await app(async () => { const m = await import('/tests/e2e/page-api.js'); m.setSelectedElementIndices([1], 1); (await import('/tests/e2e/editor-api.js')).renderEditor(); });
const field = await app(() => { const s = document.querySelector('#properties-body select[data-prop="step"]'); return s ? [...s.options].map(o => o.textContent) : null; });
check('the panel: "On the page" with the two choices', JSON.stringify(field) === '["Always shown","Appears when scrolled into view"]', JSON.stringify(field));
await page.selectOption('#properties-body select[data-prop="step"]', '2');
const stepped = await app(async () => (await import('/tests/e2e/page-api.js')).state.slides[0].elements[1].step);
check('choosing "Appears when scrolled into view": step 2', stepped === 2, String(stepped));
await page.selectOption('#properties-body select[data-prop="step"]', '1');
const unstepped = await app(async () => (await import('/tests/e2e/page-api.js')).state.slides[0].elements[1].step);
check('back to "Always shown": no step stored', unstepped === undefined, String(unstepped));

// ---------- growing, adding ----------
await page.fill('#prop-y', '2600');
const grown = await app(async () => (await import('/tests/e2e/page-api.js')).state.slideHeight);
check('moving an object lower makes the page taller', grown === 2600 + 200, String(grown));
const added = await app(async () => {
    const ws = document.getElementById('workspace-area');
    ws.scrollTop = 1000;
    const scale = Number(document.getElementById('slide-canvas').style.getPropertyValue('--canvas-scale'));
    await (await import('/tests/e2e/editor-api.js')).addElement('shape');
    const { state, session } = await import('/tests/e2e/page-api.js');
    const el = state.slides[0].elements[session.selectedElementIndex];
    return { y: el.y, h: el.height, seenTop: (1000 - 28) / scale, seenBottom: (1000 - 28 + ws.clientHeight) / scale };
});
check('a new object goes in the middle of the part of the page shown', Math.abs(added.y + added.h / 2 - (added.seenTop + added.seenBottom) / 2) < 30, JSON.stringify(added));

// ---------- export ----------
// the "Further down" heading across where an A4 sheet as wide as the page ends (1697): the PDF moves it to the next sheet
await app(async () => { const { state } = await import('/core/state.js'); const el = state.slides[0].elements.find(e => e.id === 4); el.y = 1650; });
const html = await app(async () => (await import('/export/html.js')).getExportHtmlString());
check('export: ends at the lowest object', /id="slide-0"[^>]*height: 2800px/.test(html), (html.match(/id="slide-0"[^>]*/) || [''])[0]);
check('export: one page, no slide viewer', /class="slide gl-page"/.test(html) && !/GluonViewer = \{ slide/.test(html) && !/nav-hint/.test(html), html.length);
const viewer = await browser.newPage({ viewport: { width: 800, height: 700 } }); // wider than a phone (under 700 px it is laid out again: reflow.mjs)
viewer.on('pageerror', e => errors.push('export: ' + e.message));
await viewer.setContent(html);
await viewer.waitForTimeout(300);
const narrow = await viewer.evaluate(() => {
    const p = document.getElementById('slide-0');
    return { scale: p.getBoundingClientRect().width / 1200, scrollW: document.documentElement.scrollWidth, hidden: [...p.querySelectorAll('.gl-unrevealed')].length,
        opacity: [...p.querySelectorAll('.gl-unrevealed')].map(n => getComputedStyle(n).opacity).join() };
});
check('export: scaled to a narrower window, no sideways scrolling', Math.abs(narrow.scale - 800 / 1200) < 0.05 && narrow.scrollW <= 800, JSON.stringify(narrow));
check('export: what appears on scrolling waits, hidden from the start (no flash)', narrow.hidden === 1 && narrow.opacity === '0', JSON.stringify(narrow));
await viewer.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await viewer.waitForTimeout(500);
const revealed = await viewer.evaluate(() => document.querySelectorAll('#slide-0 .gl-unrevealed').length);
check('export: scrolled to, it appears', revealed === 0, String(revealed));
// printed (its PDF): A4 sheets as wide as the page, no object cut by a sheet's end (types/page/sheets.js)
await viewer.emulateMedia({ media: 'print' });
const sheets = await viewer.evaluate(() => {
    const p = document.getElementById('slide-0');
    const S = Math.round(1200 * 297 / 210);
    const boxes = [...p.children].filter(n => n.dataset.glid).map(n => ({ top: n.offsetTop, bottom: n.offsetTop + n.offsetHeight }));
    const moved = [...p.children].filter(n => n.dataset.glid && Math.abs(n.offsetTop - parseFloat(n.style.top)) > 1).length;
    return { height: p.offsetHeight, S, moved, cut: boxes.filter(b => b.bottom - b.top <= S && Math.floor(b.top / S) !== Math.floor((b.bottom - 1) / S)) };
});
check('PDF of a page: A4 sheets, the page as tall as its sheets', sheets.height > 0 && sheets.height % sheets.S === 0, JSON.stringify(sheets));
check('…no object cut by a sheet\'s end: those it would cut moved to the next sheet', sheets.cut.length === 0 && sheets.moved > 0, JSON.stringify(sheets));
const pdf = await viewer.pdf({ preferCSSPageSize: true, printBackground: true });
const pdfPages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
check('…printed: one PDF page per sheet', pdfPages === sheets.height / sheets.S, `${pdfPages} pages, ${sheets.height / sheets.S} sheets`);
await viewer.close();

// ---------- source view: .page offered in a page only ----------
const offered = await app(async () => {
    const { completionsAt, contextAt } = await import('/code-editor/providers.js');
    await import('/editor/inspector/providers/index.js');
    const doc = (text) => { const lines = text.split('\n'); return { getLine: (i) => lines[i], lineCount: () => lines.length, getValue: () => text }; };
    const at = (text) => { const d = doc(text); const n = d.lineCount() - 1; const r = completionsAt(contextAt(d, n, d.getLine(n).length)); return r ? r.list.map(c => c.text) : []; };
    return { page: at('.project {P} type:page\n.pa'), slides: at('.project {S}\n.pa'), slideInPage: at('.project {P} type:page\n.sl') };
});
check('source view: .page offered in a page, not in slides', offered.page.includes('.page {') && !offered.slides.includes('.page {') && !offered.slideInPage.includes('.slide {'), JSON.stringify(offered));

// ---------- back to slides ----------
await app(async () => { await (await import('/ui/project.js')).openSampleProject(); });
await page.waitForTimeout(400);
const back = await app(() => ({ body: document.body.dataset.docType, heading: document.querySelector('.sidebar-header h3').textContent, present: getComputedStyle(document.querySelector('.present-btn')).display }));
check('a slides project after it: the slides editor again', back.body === 'slides' && back.heading === 'Slide Name' && back.present !== 'none', JSON.stringify(back));
await page.close();

// ---------- recents: their type, filtered ----------
const start = await browser.newPage({ viewport: { width: 1300, height: 850 } });
start.on('pageerror', e => errors.push('start: ' + e.message));
await start.addInitScript(() => {
    const ok = (o = {}) => Promise.resolve({ success: true, ...o });
    window.pywebview = { api: {
        get_recent_projects: () => ok({ projects: [{ name: 'Deck', path: '/p/Deck.gl', type: 'slides' }, { name: 'Post', path: '/p/Post.gl', type: 'page' }, { name: 'Old', path: '/p/Old.gl' }] }),
        add_recent_project: () => ok(), get_inspector_settings: () => ok({ settings: null }), save_inspector_settings: () => ok(),
        list_project_fonts: () => ok({ fonts: [] }), list_system_fonts: () => ok({ families: [] }), load_text_file: () => Promise.resolve({ success: false }),
    } };
});
await start.goto(`${BASE_URL}/index.html`);
await start.waitForTimeout(600);
const listed = () => start.evaluate(() => [...document.querySelectorAll('#project-list .project-item')].map(li => `${li.dataset.type}:${li.querySelector('.doc-type-icon').textContent} ${li.querySelector('.project-item-name').textContent}`));
const all = await listed();
check('recents: each with its type icon', JSON.stringify(all) === JSON.stringify(['slides:▭ Deck', 'page:▯ Post', 'slides:▭ Old']), JSON.stringify(all));
await start.click('#recent-filters [data-filter="page"]');
const pages = await listed();
check('recents: filtered to pages', JSON.stringify(pages) === JSON.stringify(['page:▯ Post']), JSON.stringify(pages));
await start.click('#recent-filters [data-filter="slides"]');
const slides = await listed();
check('recents: filtered to slides', JSON.stringify(slides) === JSON.stringify(['slides:▭ Deck', 'slides:▭ Old']), JSON.stringify(slides));

// ---------- the source view: the caret on an object's line goes to it on the page ----------
const src = await browser.newPage({ viewport: { width: 1400, height: 900 } });
src.on('pageerror', e => errors.push('source: ' + e.message));
await src.goto(`${BASE_URL}/index.html`);
await src.waitForTimeout(400);
{
const page = src;
const app = (fn, arg) => src.evaluate(fn, arg);
await app(async () => { await (await import('/ui/project.js')).openTutorial('page'); });
await page.waitForTimeout(500);
await app(async () => (await import('/editor/inspector/index.js')).openGlInspector());
await page.waitForTimeout(400);
const seen = (id) => app((id) => {
    const r = document.querySelector(`#slide-canvas [data-element-id="${id}"]`).getBoundingClientRect();
    const v = document.getElementById('workspace-area').getBoundingClientRect();
    return r.bottom > v.top && r.top < v.bottom;
}, id);
const caretOn = (head) => app((head) => {
    const cm = document.querySelector('.gl-code-editor .CodeMirror').CodeMirror;
    const line = cm.getValue().split('\n').findIndex(l => l.startsWith(head));
    cm.focus();
    cm.setCursor({ line, ch: 0 });
}, head);
const offBefore = !(await seen(81));
await caretOn('.button id:81 ');
await page.waitForTimeout(400);
const sel = await app(async () => { const { state, session } = await import('/tests/e2e/page-api.js'); return state.slides[0].elements[session.selectedElementIndices[0]]?.id; });
check('a page, the caret on an object\'s line in the source: it is selected and scrolled into view', offBefore && sel === 81 && await seen(81), JSON.stringify({ offBefore, sel }));
const top = await app(() => document.getElementById('workspace-area').scrollTop);
await caretOn('.text id:80 ');
await page.waitForTimeout(300);
check('…one already in view: the page stays where it is', (await app(() => document.getElementById('workspace-area').scrollTop)) === top && await seen(80), '');
await caretOn('.text id:2 ');
await page.waitForTimeout(300);
check('…and back up to the first', await seen(2), '');
}

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
