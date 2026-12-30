// A file someone sends can't run script: values written in a .gl (a
// container's background and border, an included file's name, an object's
// background) reach HTML only escaped: on the canvas, in the source view's
// tabs, presenting and in the exported file.
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + x : ''}`);
const app = (fn, arg) => page.evaluate(fn, arg);

const BAD = '<img src=x onerror="window.__pwned=(window.__pwned||0)+1">';
const GL = `.project {Bad} version:2 width:1920 height:1080 nextid:20
.include {${BAD}}
.slide {One} id:1
.column id:2 x:100 y:100 width:800 height:400 bg:"red\\">${BAD}" borderWidth:2 borderCol:"blue\\">${BAD}"
.shape id:3 x:1000 y:100 width:300 height:300 bg:"red\\">${BAD}"
`;

await page.goto(`${BASE_URL}/index.html`);
await app(async (gl) => { await (await import('/ui/project.js')).openProjectByPath('/x/Bad/Bad.gl', gl); }, GL);
await page.waitForTimeout(600);
const parsed = await app(async () => (await import('/tests/e2e/page-api.js')).state.slides[0].elements.map(e => String(e.bg || '')));
check('the file is read as written (the values are there)', parsed.some(v => v.includes('onerror')), JSON.stringify(parsed));

await page.mouse.click(5, 880);
await page.keyboard.press('Control+e');
await page.waitForTimeout(400);
const tabs = await app(() => [...document.querySelectorAll('.gl-inspector-tabs [data-file]')].map(b => b.dataset.file));
check('source view: the included file\'s tab shows its name as text', tabs.some(f => f.includes('onerror')), JSON.stringify(tabs));

const html = await app(async () => (await import('/export/html.js')).getExportHtmlString());
const viewer = await browser.newPage({ viewport: { width: 1000, height: 700 } });
viewer.on('pageerror', e => errors.push('export: ' + e.message));
await viewer.setContent(html);
await viewer.waitForTimeout(500);

const pwned = await app(() => window.__pwned || 0);
check('editor: nothing ran (canvas, source view)', pwned === 0, pwned);
check('editor: no injected picture', await app(() => document.querySelectorAll('img[src="x"]').length) === 0);
check('exported file: nothing ran', (await viewer.evaluate(() => window.__pwned || 0)) === 0);
check('exported file: no injected picture', (await viewer.evaluate(() => document.querySelectorAll('img[src="x"]').length)) === 0);

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.filter(e => !/Failed to load|net::/.test(e)).join('\n') || '(none)'));
await browser.close();
