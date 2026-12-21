// The CV example (docs/flow.md, step 4; ui/cvExample.js): one list of
// entries (entries.gl) shown by two pages in two looks (cv-theme.gl,
// web-theme.gl), by queries; the CV printed on A4 sheets with no entry
// cut by a sheet's end (types/page/sheets.js breaks between a query's
// entries, a group's heading kept with its first entry).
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

// opens one of the example's pages from a folder of its files (more talks: `extra` lines added to entries.gl)
const open = (file, extra = '') => app(async ([file, extra]) => {
    const { cvExampleFiles } = await import('/ui/cvExample.js');
    const files = cvExampleFiles();
    files['entries.gl'] += extra;
    const text = file === 'CV.gl' ? files['project.gl'] : files[file];
    window.pywebview = { api: {
        load_text_file: (d, n) => Promise.resolve(files[n] !== undefined ? { success: true, content: files[n] } : { success: false, error: 'File not found' }),
    } };
    const { applyProjectData, parseProjectContent, state } = await import('/tests/e2e/page-api.js');
    applyProjectData(parseProjectContent(text));
    state.projectFolder = '/p/CV';
    await (await import('/core/macros.js')).loadImportedLibraries(state);
    (await import('/tests/e2e/editor-api.js')).selectSlide(0);
    await new Promise(r => setTimeout(r, 300));
    const { resolveQuery } = await import('/core/macros.js');
    const els = state.slides[0].elements;
    const q = (id) => resolveQuery(els.find(e => e.id === id));
    return {
        width: state.slideWidth, height: state.slideHeight, records: state._records.length,
        macros: Object.keys(state.macros).sort(), talkFrom: state.macros.talk && state.macros.talk.source,
        boxes: Object.fromEntries(els.map(e => [e.id, { y: e.y, h: e.height, w: e.width, on: e.on || null }])),
        parts: Object.fromEntries(els.filter(e => e.type === 'query').map(e => [e.id, q(e.id).children.map(c => ({ ref: c.ref, title: c.args && c.args.title, h: c.height }))])),
        drawn: document.querySelectorAll('#slide-canvas .element-query .element-macro').length,
    };
}, [file, extra]);

const cv = await open('CV.gl');
check('the CV: a page as wide as an A4 sheet, its theme\'s components, the entries read', cv.width === 794 && JSON.stringify(cv.macros) === '["degree","job","paper","talk"]' && cv.records === 12, cv);
check('…experience, the latest first; education; the selected papers; the talks', JSON.stringify(cv.parts[5].map(p => p.title)) === '["Researcher","PhD student","Research intern"]'
    && cv.parts[7].length === 2 && JSON.stringify(cv.parts[9].map(p => p.title)) === '["Documents that lay themselves out","Flowing components for slides"]' && cv.parts[11].length === 4, cv.parts);
check('…all in the page\'s flow, one under the other, as wide as the page less its margins', Object.values(cv.boxes).every(b => b.on === '@flow' && b.w === 794 - 128) && cv.boxes[5].y >= cv.boxes[4].y + cv.boxes[4].h && cv.boxes[12].y > cv.boxes[11].y, cv.boxes);
check('…a job without words shorter (its line hidden)', cv.parts[5][2].h < cv.parts[5][1].h, cv.parts[5]);
check('…drawn (3 + 2 + 2 + 4 entries)', cv.drawn === 11, cv.drawn);

const web = await open('web.gl');
check('the web page: the same entries in its own look (talks as cards, the selected ones)', web.width === 1200 && web.talkFrom === 'web-theme.gl' && web.parts[5].length === 2 && web.parts[7].length === 3 && web.parts[5][0].h > cv.parts[11][0].h, web.parts);

// ---------- printed: many talks, breaks between them ----------
const many = Array.from({ length: 40 }, (_, i) => `.talk title:"Talk number ${i + 1}" date:20${String(10 + (i % 15)).padStart(2, '0')}-0${1 + (i % 9)} venue:"Somewhere ${i + 1}"\n`).join('');
await open('CV.gl', many);
const html = await app(async () => (await import('/export/html.js')).getExportHtmlString());
const viewer = await browser.newPage({ viewport: { width: 800, height: 700 } });
viewer.on('pageerror', e => errors.push('export: ' + e.message));
await viewer.setContent(html);
await viewer.waitForTimeout(300);
await viewer.emulateMedia({ media: 'print' });
const sheets = await viewer.evaluate(() => {
    const p = document.getElementById('slide-0');
    const S = Math.round(794 * 297 / 210);
    const top = (n) => n.getBoundingClientRect().top - p.getBoundingClientRect().top;
    const entries = [...p.querySelectorAll('.gl-query-parts > *')].map(n => ({ top: top(n), bottom: top(n) + n.getBoundingClientRect().height }));
    const cut = entries.filter(b => Math.floor(b.top / S) !== Math.floor((b.bottom - 1) / S));
    return { height: p.offsetHeight, S, entries: entries.length, cut, sheets: Math.round(p.offsetHeight / S) };
});
check('printed: on A4 sheets, the CV now longer than one', sheets.height % sheets.S === 0 && sheets.sheets >= 2 && sheets.entries === 3 + 2 + 2 + 44, sheets);
check('…no entry cut by a sheet\'s end (the talks broken between)', sheets.cut.length === 0, sheets.cut);

check('no page errors', errors.length === 0, errors);
console.log(out.join('\n'));
printed = true;
await browser.close();
