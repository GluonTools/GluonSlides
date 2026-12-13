// One-file export (export/bundle.js): a page and every .gl it links to
// (and what those link to) in one HTML file. Built in the app from
// projects in memory, then opened in a browser from disk: a click on a
// link shows the other file inside it, the address says which (#b),
// Back works, a deck from a link has ← Back and Esc goes back, a link
// to a file that isn't there is reported (at export and when clicked),
// big shared blocks are kept once, no paths of this computer inside.
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1300, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + x : ''}`);

const A = `.project {A} type:page width:1200
.page {Page A} id:1
.text id:2 name:top x:60 y:40 width:1000 height:100
	# Page A
.text id:3 x:60 y:200 width:1000 height:100
	Go [to B](sub/b.gl), [to the deck](deck.gl#second), [nowhere](missing.gl), [out](https://example.org).
`;
const B = `.project {B} type:page width:1200
.page {Page B} id:1
.text id:2 x:60 y:40 width:1000 height:100
	# Page B
.text id:3 x:60 y:200 width:1000 height:100
	Back [to A](../a.gl#top).
`;
const DECK = `.project {Deck}
.slide {One} id:1
.text id:2 x:100 y:100 width:600 height:100
	Slide one
.slide {Two} id:2
.text id:3 name:second x:100 y:100 width:600 height:100
	Slide two
`;

await page.goto(`${BASE_URL}/index.html`);
await page.waitForTimeout(400);
const built = await page.evaluate(async ({ A, B, DECK }) => {
    const { projectFromText } = await import('/core/project.js');
    const { buildBundle } = await import('/export/bundle.js');
    const { getExportHtmlString } = await import('/export/html.js');
    const texts = { '/home/me/w/a.gl': A, '/home/me/w/sub/b.gl': B, '/home/me/w/deck.gl': DECK };
    const load = async (path) => {
        if (!texts[path]) throw new Error('not there');
        return projectFromText(texts[path], { path });
    };
    const entry = await load('/home/me/w/a.gl');
    const res = await buildBundle(entry, { load });
    const alone = await Promise.all(Object.keys(texts).map(async p => (await getExportHtmlString({}, await load(p))).length));
    const single = await buildBundle(await load('/home/me/w/deck.gl'), { load });
    return { ...res, alone: alone.reduce((a, b) => a + b, 0), single: { files: single.files.length, plain: /GluonViewer/.test(single.html) && !/gl-docs/.test(single.html) } };
}, { A, B, DECK });
check('the files: the page, what it links to, what those link to', built.files.map(f => `${f.key}:${f.file}`).join() === 'a:a.gl,b:sub/b.gl,deck:deck.gl', JSON.stringify(built.files));
check('a link to a file that isn\'t there: reported', built.warnings.some(w => /missing\.gl is not there/.test(w)), JSON.stringify(built.warnings));
check('shared blocks kept once: smaller than the files apart', built.html.length < built.alone * 0.6, `${built.html.length} vs ${built.alone}`);
check('no paths of this computer inside', !built.html.includes('/home/me'), '');
check('a file linking to nothing: its own export, no frame around it', built.single.files === 1 && built.single.plain, JSON.stringify(built.single));

const dir = mkdtempSync(join(tmpdir(), 'gl-bundle-'));
const file = join(dir, 'a.html');
writeFileSync(file, built.html);
const url = pathToFileURL(file).href;
const viewer = await browser.newPage({ viewport: { width: 1300, height: 900 } });
viewer.on('pageerror', e => errors.push('bundle: ' + e.message));
viewer.on('popup', p => p.close());
await viewer.goto(url);
await viewer.waitForTimeout(600);
const frame = () => viewer.frameLocator('#gl-frame');
const shown = () => viewer.evaluate(() => window.GluonBundle.current());
const frameText = () => frame().locator('body').innerText();

check('opens on the page', await shown() === 'a' && /Page A/.test(await frameText()) && await viewer.title() === 'Page A', await shown());
await frame().locator('a', { hasText: 'to B' }).click();
await viewer.waitForTimeout(500);
check('a link: the other page, inside the same file', await shown() === 'b' && /Page B/.test(await frameText()), await shown());
check('…the address says which', new URL(viewer.url()).hash === '#b', viewer.url());
await frame().locator('a', { hasText: 'to A' }).click();
await viewer.waitForTimeout(500);
check('a link back (../a.gl#top, from a folder below)', await shown() === 'a' && new URL(viewer.url()).hash === '#a/top', viewer.url());
await viewer.goBack();
await viewer.waitForTimeout(500);
check('the browser\'s Back: the previous page', await shown() === 'b', await shown());
await viewer.goBack();
await viewer.waitForTimeout(500);
check('…and again: the first', await shown() === 'a', await shown());

await frame().locator('a', { hasText: 'to the deck' }).click();
await viewer.waitForTimeout(800);
const deck = await viewer.evaluate(() => {
    const doc = document.getElementById('gl-frame').contentDocument;
    const active = doc.querySelector('.slide.active');
    return { id: active && active.id, back: !document.getElementById('gl-back').hidden };
});
check('a deck from a link: its slides, at the named object\'s slide', await shown() === 'deck' && deck.id === 'slide-1', JSON.stringify(deck));
check('…with ← Back', deck.back, '');
await frame().locator('body').press('Escape');
await viewer.waitForTimeout(600);
check('Esc in the deck: back to the page', await shown() === 'a', await shown());

await frame().locator('a', { hasText: 'nowhere' }).click();
await viewer.waitForTimeout(300);
check('a link to a file that isn\'t there: said, the page stays', await shown() === 'a' && /Not in this file: missing\.gl/.test(await viewer.locator('#gl-note').textContent()), await viewer.locator('#gl-note').textContent());

await viewer.goto(`${url}#b`);
await viewer.reload();
await viewer.waitForTimeout(600);
check('opened at #b: starts there', await shown() === 'b', await shown());
await viewer.close();
rmSync(dir, { recursive: true, force: true });

// ---------- in the app: ▶ Preview, and Export HTML's choice ----------
const ed = await browser.newPage({ viewport: { width: 1300, height: 900 } });
ed.on('pageerror', e => errors.push('app: ' + e.message));
ed.on('dialog', d => { errors.push('dialog: ' + d.message()); d.dismiss(); });
await ed.addInitScript(({ A, B, DECK }) => {
    const files = { '/w/a.gl': A, '/w/sub/b.gl': B, '/w/deck.gl': DECK };
    window.__files = files;
    window.__opened = [];
    const ok = (o = {}) => Promise.resolve({ success: true, ...o });
    window.pywebview = { api: {
        get_recent_projects: () => ok({ projects: [] }), add_recent_project: () => ok(),
        get_inspector_settings: () => ok({ settings: null }), save_inspector_settings: () => ok(),
        save_project_data: (p, c) => { files[p] = c; return ok(); },
        load_project_at: (p) => files[p] ? ok({ path: p, content: files[p] }) : Promise.resolve({ success: false, error: 'nf' }),
        save_text_file: (d, n, c) => { files[`${d}/${n}`] = c; return ok({ path: `${d}/${n}` }); },
        load_text_file: (d, n) => files[`${d}/${n}`] !== undefined ? ok({ content: files[`${d}/${n}`] }) : Promise.resolve({ success: false, error: 'File not found' }),
        list_project_fonts: () => ok({ fonts: [] }), list_system_fonts: () => ok({ families: [] }),
        open_url: (u) => { window.__opened.push(u); return ok(); },
        open_file_with_system: (p) => { window.__opened.push(p); return ok(); },
    } };
}, { A, B, DECK });
await ed.goto(`${BASE_URL}/index.html`);
await ed.waitForTimeout(400);
await ed.evaluate(async () => { await (await import('/ui/project.js')).openProjectByPath('/w/a.gl'); });
await ed.waitForTimeout(500);
check('a page: ▶ Preview in the toolbar, not Present', await ed.locator('.preview-btn').isVisible() && !(await ed.locator('.present-btn:not(.preview-btn)').isVisible()), '');
// an edit not saved yet shows in the preview
await ed.evaluate(async () => {
    const { state } = await import('/tests/e2e/page-api.js');
    state.slides[0].elements[0].content = '# Page A, edited';
});
await ed.click('.preview-btn');
await ed.waitForTimeout(1200);
const inner = () => ed.frameLocator('#preview-overlay .preview-frame').frameLocator('#gl-frame');
check('Preview: the page as exported, with the edit not saved yet', /Page A, edited/.test(await inner().locator('body').innerText()), '');
check('…nothing written', !(await ed.evaluate(() => Object.keys(window.__files).some(f => f.endsWith('.html')))), '');
await inner().locator('a', { hasText: 'to B' }).click();
await ed.waitForTimeout(600);
check('Preview: a link to another page works inside it', /Page B/.test(await inner().locator('body').innerText()), '');
await ed.click('#preview-overlay [data-preview-width="phone"]');
const w = await ed.evaluate(() => document.querySelector('#preview-overlay .preview-frame').getBoundingClientRect().width);
check('Preview: seen at a phone\'s width', Math.round(w) === 390, String(w));
await inner().locator('a', { hasText: 'to A' }).click();
await ed.waitForTimeout(500);
await inner().locator('a', { hasText: 'out' }).click();
await ed.waitForTimeout(300);
check('Preview: an address outside opens in the browser', JSON.stringify(await ed.evaluate(() => window.__opened)) === '["https://example.org"]', JSON.stringify(await ed.evaluate(() => window.__opened)));
await inner().locator('body').press('Escape');
await ed.waitForTimeout(300);
check('Esc: back to the editor', await ed.locator('#preview-overlay').count() === 0, '');

// PDF of a page: A4 sheets (page.mjs), printed from its export; its .html left as it is
const printedPdf = await ed.evaluate(async () => {
    let call = null;
    window.pywebview.api.print_html_text_to_pdf = (folder, name, html) => { call = { folder, name, page: /class="slide gl-page"/.test(html), bundle: /id="gl-docs"/.test(html) }; return Promise.resolve({ success: true, path: `${folder}/${name}` }); };
    const before = Object.keys(window.__files).filter(f => f.endsWith('.html')).length;
    const res = await (await import('/export/pdf.js')).exportProjectPdf();
    return { call, ok: res.ok, html: Object.keys(window.__files).filter(f => f.endsWith('.html')).length - before };
});
check('PDF of a page: named after its .gl, printed from the page alone, no .html written', JSON.stringify(printedPdf) === JSON.stringify({ call: { folder: '/w', name: 'a.pdf', page: true, bundle: false }, ok: true, html: 0 }), JSON.stringify(printedPdf));

await ed.click('[data-action="export-html"]');
await ed.waitForTimeout(200);
const choice = await ed.evaluate(() => [...document.querySelectorAll('#gl-context-menu.open button')].map(b => b.textContent.trim()));
check('Export HTML of a page: one file, or a folder of files', JSON.stringify(choice) === JSON.stringify(['📄One file (to share)', '🗂A folder of files (to put online)']), JSON.stringify(choice));
await ed.keyboard.press('Escape');
await ed.close();

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
