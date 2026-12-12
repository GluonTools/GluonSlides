// Versions in the export (export/versions.js): one file with every value
// (an object that differs written once per variant, the others once),
// a menu per version at the top right; first shown: ?lang=, the last one
// chosen, the browser's language, else the default; the name a variable
// for formulas; one value ticked: fixed, no menu; a page's height and
// phone layout per version; PDF / presenting in the version shown; the
// HTML button asks which values (all ticked).
import { launchBrowser, BASE_URL } from '../helpers.mjs';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('dialog', d => { errors.push('dialog: ' + d.message()); d.dismiss(); });
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + x : ''}`);
const app = (fn, arg) => page.evaluate(fn, arg);

const DECK = `.project {Talk} glversion:2 width:1920 height:1080 nextid:20
.version {lang} label:Language values:en,fr
.slide {One} id:1
.text id:3 x:100 y:80 width:1200 height:120
	The model converges
	::lang:fr
		Le modèle converge
.text id:4 x:100 y:400 width:800 height:120
	Shared words
.shape id:5 x:10 y:10 width:100 height:100
	::lang:fr hidden:yes
.text id:6 x:100 y:600 width:800 height:120 visible:"=lang == 'fr'"
	Only in French
`;
const PAGE = `.project {Page} type:page glversion:2 width:1200 height:600 nextid:20
.version {lang} label:Language values:en,fr
.page {P} id:1
.text id:3 x:100 y:100 width:800 height:100
	Hello
	::lang:fr y:1500
		Bonjour
`;
await page.addInitScript(() => {
    window.__files = {};
    window.__opened = [];
    const ok = (o = {}) => Promise.resolve({ success: true, ...o });
    window.pywebview = { api: {
        get_recent_projects: () => ok({ projects: [] }), add_recent_project: () => ok(),
        get_inspector_settings: () => ok({ settings: null }), save_inspector_settings: () => ok(),
        save_project_data: (p, c) => { window.__files[p] = c; return ok(); },
        load_project_at: (p) => window.__files[p] ? ok({ path: p, content: window.__files[p] }) : Promise.resolve({ success: false, error: 'nf' }),
        save_text_file: (d, n, c) => { window.__files[`${d}/${n}`] = c; return ok({ path: `${d}/${n}` }); },
        load_text_file: (d, n) => window.__files[`${d}/${n}`] !== undefined ? ok({ content: window.__files[`${d}/${n}`] }) : Promise.resolve({ success: false, error: 'File not found' }),
        list_project_fonts: () => ok({ fonts: [] }), list_system_fonts: () => ok({ families: [] }),
        open_url: (u) => { window.__opened.push(u); return ok(); },
        open_file_with_system: (p) => { window.__opened.push(p); return ok(); },
    } };
});
const open = (path, gl) => app(async ([path, gl]) => { window.__files[path] = gl; await (await import('/ui/project.js')).openProjectByPath(path); }, [path, gl]);
const exportHtml = (opts) => app(async (opts) => (await import('/export/html.js')).getExportHtmlString(opts), opts);

await page.goto(`${BASE_URL}/index.html`);
await page.waitForTimeout(400);
await open('/w/talk.gl', DECK);
await page.waitForTimeout(400);

let html = await exportHtml({});
check('one file, every language: the differing text once per language, tagged', html.includes('data-glv="lang=en"') && html.includes('data-glv="lang=fr"') && html.includes('Le modèle converge') && html.includes('The model converges'), '');
check('…the shared text once', html.split('Shared words').length === 2, String(html.split('Shared words').length - 1));
check('…hidden:yes in French: only the English variant', /data-glv="lang=en"[^>]*data-glid="5"/.test(html) && !/data-glv="lang=fr"[^>]*data-glid="5"/.test(html), '');
check('…a menu at the top right: the languages in their own names', html.includes('<select data-glversion-pick="lang" aria-label="Language"') && html.includes('>English</option>') && html.includes('>Français</option>'), '');

// the file in a browser
const dir = mkdtempSync(join(tmpdir(), 'gl-versions-'));
const file = join(dir, 'talk.html');
writeFileSync(file, html);
const viewer = await browser.newPage({ viewport: { width: 1280, height: 720 }, locale: 'en-US' });
viewer.on('pageerror', e => errors.push('viewer: ' + e.message));
const seen = () => viewer.evaluate(() => {
    const vis = (id) => [...document.querySelectorAll(`#slide-0 [data-glid="${id}"]`)].filter(n => getComputedStyle(n).display !== 'none').map(n => n.textContent.trim());
    return { title: vis(3).join('|'), shape: vis(5).length, onlyFr: vis(6).join('|'), lang: document.documentElement.lang };
});
await viewer.goto(pathToFileURL(file).href);
await viewer.waitForTimeout(500);
let s = await seen();
check('opened in an English browser: English (the French variant not shown)', s.title === 'The model converges' && s.shape === 1 && s.lang === 'en', JSON.stringify(s));
check('…lang a variable: visible:"=lang == \'fr\'" hidden', s.onlyFr === '', JSON.stringify(s));
await viewer.selectOption('[data-glversion-pick="lang"]', 'fr');
await viewer.waitForTimeout(300);
s = await seen();
check('French chosen in the menu: French, the shape hidden there, <html lang="fr">', s.title === 'Le modèle converge' && s.shape === 0 && s.lang === 'fr', JSON.stringify(s));
check('…the formula on lang follows', s.onlyFr === 'Only in French', JSON.stringify(s));
await viewer.reload();
await viewer.waitForTimeout(400);
s = await seen();
check('opened again: the language last chosen', s.title === 'Le modèle converge', JSON.stringify(s));
await viewer.evaluate(() => localStorage.clear());
await viewer.goto(pathToFileURL(file).href + '?lang=fr');
await viewer.waitForTimeout(400);
check('?lang=fr in the address: French', (await seen()).title === 'Le modèle converge', '');
await viewer.close();
const french = await browser.newPage({ locale: 'fr-FR' });
await french.goto(pathToFileURL(file).href);
await french.waitForTimeout(400);
const frTitle = await french.evaluate(() => [...document.querySelectorAll('#slide-0 [data-glid="3"]')].filter(n => getComputedStyle(n).display !== 'none').map(n => n.textContent.trim()).join('|'));
check('a French browser: French first', frTitle === 'Le modèle converge', frTitle);
await french.close();

// one value ticked: fixed, no menu
html = await exportHtml({ versions: { lang: ['fr'] } });
check('only French ticked: French only, no menu, <html lang="fr">', html.includes('Le modèle converge') && !html.includes('The model converges') && !html.includes('data-glversion-pick') && !html.includes('data-glv=') && html.includes('<html lang="fr"'), '');
// PDF / presenting: the version shown in the editor
await page.selectOption('.version-picker[data-version="lang"]', 'fr');
await page.waitForTimeout(200);
html = await exportHtml({ versions: 'shown' });
check('the version shown (PDF, presenting): French only', html.includes('Le modèle converge') && !html.includes('The model converges'), '');
const pdf = await app(async () => {
    let printed = '';
    window.pywebview.api.print_html_text_to_pdf = (folder, name, h) => { printed = h; return Promise.resolve({ success: true, path: `${folder}/${name}` }); };
    await (await import('/export/pdf.js')).exportProjectPdf();
    return { fr: printed.includes('Le modèle converge'), en: printed.includes('The model converges') };
});
check('…PDF printed in it', pdf.fr && !pdf.en, JSON.stringify(pdf));

// the HTML button: which values
await page.click('[data-action="export-html"]');
await page.waitForTimeout(200);
const ticks = await app(() => [...document.querySelectorAll('[data-export-value="lang"]')].map(i => `${i.value}:${i.checked}`));
check('HTML: asks which languages, all ticked', JSON.stringify(ticks) === '["en:true","fr:true"]', JSON.stringify(ticks));
await page.uncheck('[data-export-value="lang"][value="fr"]');
await page.click('[data-export-go="one"]');
await page.waitForTimeout(800);
const written = await app(() => window.__files['/w/talk.html'] || '');
check('…French unticked: the file in English only', written.includes('The model converges') && !written.includes('Le modèle converge'), written.slice(0, 80));
await page.click('[data-action="export-html"]');
await page.waitForTimeout(200);
const kept = await app(() => [...document.querySelectorAll('[data-export-value="lang"]')].map(i => `${i.value}:${i.checked}`));
check('…the ticks kept for next time', JSON.stringify(kept) === '["en:true","fr:false"]', JSON.stringify(kept));
await page.click('[data-export-cancel]');

// a page: its height and phone layout per language
await open('/w/page.gl', PAGE);
await page.waitForTimeout(400);
html = await exportHtml({});
const pfile = join(dir, 'page.html');
writeFileSync(pfile, html);
const pv = await browser.newPage({ viewport: { width: 1280, height: 720 }, locale: 'en-US' });
pv.on('pageerror', e => errors.push('page viewer: ' + e.message));
await pv.goto(pathToFileURL(pfile).href);
await pv.waitForTimeout(500);
const tall = () => pv.evaluate(() => Math.round(document.getElementById('gl-page-frame').getBoundingClientRect().height));
const en = await tall();
await pv.selectOption('[data-glversion-pick="lang"]', 'fr');
await pv.waitForTimeout(300);
const fr = await tall();
check('a page: as tall as its content in each language', fr > en + 500, `${en} → ${fr}`);
await pv.setViewportSize({ width: 390, height: 800 });
await pv.waitForTimeout(300);
const narrow = await pv.evaluate(() => {
    const vis = [...document.querySelectorAll('#slide-0 [data-glid="3"]')].filter(n => getComputedStyle(n).display !== 'none');
    return { n: vis.length, text: vis.map(n => n.textContent.trim()).join('|'), narrow: document.getElementById('slide-0').classList.contains('gl-narrow') };
});
check('…on a phone: laid out for it in French', narrow.n === 1 && narrow.text === 'Bonjour' && narrow.narrow, JSON.stringify(narrow));
check('…its phone layout scoped by language', /html\[data-glversion="lang=fr"\] \.gl-page\.gl-narrow > \[data-glid="3"\]/.test(html) && /html\[data-glversion="lang=en"\] \.gl-page\.gl-narrow/.test(html), '');
await pv.close();
rmSync(dir, { recursive: true, force: true });

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
