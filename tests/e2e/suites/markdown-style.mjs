// Headings in Markdown (core/markdownStyle.js): as browsers draw them
// (# 2, ## 1.5 times the font size) unless .markdown says otherwise; the
// line read and written, from a library too (under the project's own);
// in the editor, the export, and Project settings → Defaults → Headings.
// Lines indented by spaces are words, not code.
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + x : ''}`);
const app = (fn, arg) => page.evaluate(fn, arg);

const GL = (md) => `.project {Headings} type:page version:2 width:1200 height:600 nextid:10
${md}
.page {One} id:1
.text id:2 x:100 y:100 width:1200 height:600 fontSize:40 textAlign:left verticalAlign:top
	# Big
	## Smaller
	Body
`;
const open = (gl) => app(async (gl) => { await (await import('/ui/project.js')).openProjectByPath('/x/H/H.gl', gl); }, gl);
const sizes = () => app(() => {
    const t = document.querySelector('#slide-canvas [data-id="2"], #slide-canvas .element-text');
    const px = (sel) => { const n = t && t.querySelector(sel); return n ? Math.round(parseFloat(getComputedStyle(n).fontSize)) : null; };
    const h1 = t && t.querySelector('h1');
    return { h1: px('h1'), h2: px('h2'), color: h1 ? getComputedStyle(h1).color : null };
});

await page.goto(`${BASE_URL}/index.html`);
await page.waitForTimeout(300);

await open(GL(''));
await page.waitForTimeout(500);
let s = await sizes();
check('nothing set: # twice the font size, ## one and a half (as browsers draw them)', s.h1 === 80 && s.h2 === 60, JSON.stringify(s));

await open(GL('.markdown h1:1.25 h2:1.1 color:#ff0000'));
await page.waitForTimeout(500);
s = await sizes();
check('.markdown h1:1.25 h2:1.1: headings at those sizes', s.h1 === 50 && s.h2 === 44, JSON.stringify(s));
check('…color: their colour', s.color === 'rgb(255, 0, 0)', JSON.stringify(s));
const written = await app(async () => (await import('/tests/e2e/page-api.js')).serializeProject().split('\n').filter(l => l.startsWith('.markdown')));
check('the line written again', JSON.stringify(written) === '[".markdown h1:1.25 h2:1.1 color:#ff0000"]', JSON.stringify(written));
const html = await app(async () => (await import('/export/html.js')).getExportHtmlString());
check('the export carries it', html.includes(':is(.element-text, .element-columns, .element-table, .element-button) h1{font-size:1.25em;color:#ff0000}'), '');

// a library's .markdown, under the project's own
const lib = await app(async () => {
    const { parseGlLibrary } = await import('/core/gl/glformat.js');
    const { setLibraryTheme } = await import('/core/theme.js');
    const { state } = await import('/tests/e2e/page-api.js');
    const { markdownStyle } = await import('/core/markdownStyle.js');
    const parsed = parseGlLibrary('.markdown h1:1.5 h3:1.2 color:@accent\n');
    setLibraryTheme(state, 'theme.gl', parsed.theme);
    const merged = markdownStyle(state);
    const { serializeGlLibrary } = await import('/core/gl/glformat.js');
    return { merged, back: serializeGlLibrary({ theme: parsed.theme }).split('\n').filter(l => l.startsWith('.markdown')) };
});
check('a library\'s .markdown: under the project\'s (h1, color the project\'s; h3 the library\'s)', lib.merged.h1 === 1.25 && lib.merged.h3 === 1.2 && lib.merged.color === '#ff0000', JSON.stringify(lib.merged));
check('…written back in the library', JSON.stringify(lib.back) === '[".markdown h1:1.5 h3:1.2 color:@accent"]', JSON.stringify(lib.back));

const bad = await app(async () => {
    const { parseProjectContent } = await import('/tests/e2e/page-api.js');
    const msg = (t) => { try { parseProjectContent(t); return 'parsed'; } catch (e) { return e.message; } };
    return [msg('.project {X}\n.markdown h7:2\n'), msg('.project {X}\n.markdown h1:big\n')];
});
check('a setting it doesn\'t take, a size that isn\'t one: errors that say so', /takes h1 … h6/.test(bad[0]) && /h1: is a size/.test(bad[1]), JSON.stringify(bad));

// Project settings → Defaults → Headings
await open(GL(''));
await page.waitForTimeout(400);
await app(async () => (await import('/ui/projectSettings.js')).openProjectSettings('defaults'));
await page.waitForTimeout(200);
const field = await app(() => { const f = document.querySelector('[data-md-field="h1"]'); return f ? { value: f.value, placeholder: f.placeholder } : null; });
check('Project settings → Defaults: the headings (empty: the default shown)', field && field.value === '' && field.placeholder === '2', JSON.stringify(field));
await page.fill('[data-md-field="h1"]', '1.5');
await page.waitForTimeout(300);
s = await sizes();
const after = await app(async () => (await import('/tests/e2e/page-api.js')).serializeProject().split('\n').filter(l => l.startsWith('.markdown')));
check('…a size typed: the heading follows, the line written', s.h1 === 60 && JSON.stringify(after) === '[".markdown h1:1.5"]', JSON.stringify([s, after]));
await app(async () => (await import('/ui/projectSettings.js')).openProjectSettings('defaults'));
await page.click('[data-md-unset="h1"]');
await page.waitForTimeout(300);
s = await sizes();
const cleared = await app(async () => (await import('/tests/e2e/page-api.js')).serializeProject().split('\n').filter(l => l.startsWith('.markdown')));
check('…↺: back to the default, nothing written', s.h1 === 80 && cleared.length === 0, JSON.stringify([s, cleared]));

// Lines indented by spaces are words, not a block of code (as in the box while typing); ``` … ``` is code
const indented = await app(async () => {
    const { buildStaticElement } = await import('/core/render.js');
    const el = buildStaticElement({ type: 'text', id: 99, x: 0, y: 0, width: 800, height: 300, fontSize: 30,
        content: 'Ex.\n      Finding\n\n      **Faster** results\n\n```\n**kept**\n```' });
    document.body.appendChild(el);
    const r = { strong: [...el.querySelectorAll('strong')].map(n => n.textContent), pre: [...el.querySelectorAll('pre')].map(n => n.textContent.trim()) };
    el.remove();
    return r;
});
check('lines indented by four spaces are words (their **bold** drawn), not code; ``` stays code',
    JSON.stringify(indented) === JSON.stringify({ strong: ['Faster'], pre: ['**kept**'] }), JSON.stringify(indented));

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
