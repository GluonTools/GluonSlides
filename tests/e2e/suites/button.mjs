// The button element (elements/button/): its .gl (read and written
// back), added from the Interactive menu, drawn on the canvas with its
// label, its panel (Label, Shape), and exported: a focusable role=button
// with its link, the hover / pressed looks in the file, and Enter on it
// following the link (in a deck: the named object's slide, not the next
// step).
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('dialog', d => { errors.push('dialog: ' + d.message()); d.dismiss(); });
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + x : ''}`);
const app = (fn, arg) => page.evaluate(fn, arg);

const DECK = `.project {Deck}
.slide {One} id:1
.button id:2 x:100 y:100 width:420 height:110 shape:pill link:#third
	Go to **three**
.slide {Two} id:3
.text id:4 x:100 y:100 width:600 height:100
	Two
.slide {Three} id:5
.text id:6 name:third x:100 y:100 width:600 height:100
	Three
`;
await page.addInitScript(({ DECK }) => {
    const files = { '/w/deck.gl': DECK };
    window.__files = files;
    const ok = (o = {}) => Promise.resolve({ success: true, ...o });
    window.pywebview = { api: {
        get_recent_projects: () => ok({ projects: [] }), add_recent_project: () => ok(),
        get_inspector_settings: () => ok({ settings: null }), save_inspector_settings: () => ok(),
        save_project_data: (p, c) => { files[p] = c; return ok(); },
        load_project_at: (p) => files[p] ? ok({ path: p, content: files[p] }) : Promise.resolve({ success: false, error: 'nf' }),
        save_text_file: (d, n, c) => { files[`${d}/${n}`] = c; return ok({ path: `${d}/${n}` }); },
        load_text_file: (d, n) => files[`${d}/${n}`] !== undefined ? ok({ content: files[`${d}/${n}`] }) : Promise.resolve({ success: false, error: 'File not found' }),
        list_project_fonts: () => ok({ fonts: [] }), list_system_fonts: () => ok({ families: [] }),
    } };
}, { DECK });
await page.goto(`${BASE_URL}/index.html`);
await page.waitForTimeout(400);

// ---------- the .gl ----------
const fmt = await app(async (DECK) => {
    const { parseProjectContent, serializeProject, state } = await import('/tests/e2e/page-api.js');
    const p = parseProjectContent(DECK);
    const b = p.slides[0].elements[0];
    const saved = state.slides;
    state.slides = p.slides;
    const gl = serializeProject();
    state.slides = saved;
    return { b: { type: b.type, shape: b.shape, link: b.link, content: b.content }, line: gl.split('\n').find(l => l.startsWith('.button')), body: gl.split('\n')[gl.split('\n').findIndex(l => l.startsWith('.button')) + 1] };
}, DECK);
check('.gl: read (shape, link, its label as the body)', JSON.stringify(fmt.b) === JSON.stringify({ type: 'button', shape: 'pill', link: '#third', content: 'Go to **three**' }), JSON.stringify(fmt.b));
check('.gl: written back', /^\.button id:2 .*shape:pill/.test(fmt.line) && /link:#third/.test(fmt.line) && fmt.body === '\tGo to **three**', JSON.stringify([fmt.line, fmt.body]));

// ---------- the editor ----------
await app(async () => { await (await import('/ui/project.js')).openProjectByPath('/w/deck.gl'); });
await page.waitForTimeout(500);
await page.click('[data-category="interactive"] > .toolbar-btn, [data-category="interactive"] .toolbar-split-caret');
const entry = page.locator('[data-category="interactive"] .toolbar-menu button', { hasText: /^\s*🔘\s*Button\s*$/ });
check('Interactive menu: 🔘 Button', await entry.count() === 1, '');
await entry.click();
await page.waitForTimeout(200);
const added = await app(async () => { const els = (await import('/tests/e2e/page-api.js')).state.slides[0].elements; return JSON.parse(JSON.stringify(els[els.length - 1])); });
check('added: a button, labelled Button', added.type === 'button' && added.content === 'Button', JSON.stringify(added));
const drawn = await app((id) => { const n = document.querySelector(`#slide-canvas [data-element-id="${id}"] .gl-button`); return n && { text: n.textContent.trim(), tab: n.hasAttribute('tabindex') }; }, added.id);
check('drawn on the canvas with its label (not a Tab stop in the editor)', drawn && drawn.text === 'Button' && !drawn.tab, JSON.stringify(drawn));
const label = page.locator('#properties-panel [data-prop="content"], .properties-sidebar [data-prop="content"]').first();
check('its panel: Label, Shape, and where a click goes', await label.count() === 1 && await page.locator('.properties-sidebar [data-prop="shape"]').count() === 1 && /What a click does/.test(await page.locator('.properties-sidebar').innerText()), '');
await label.fill('Next part');
await page.waitForTimeout(300);
check('the label edited: the button shows it', await app((id) => document.querySelector(`#slide-canvas [data-element-id="${id}"] .gl-button`).textContent.trim(), added.id) === 'Next part', '');
await app(async () => { const { state } = await import('/tests/e2e/page-api.js'); state.slides[0].elements.pop(); });

// ---------- exported ----------
const html = await app(async () => (await import('/export/html.js')).getExportHtmlString());
const markup = (html.match(/<div[^>]*data-gl-link="#third"[^>]*>[\s\S]*?<\/span><\/div>/) || [''])[0];
check('exported: focusable, a button for screen readers, with its link', /role="button" tabindex="0"/.test(markup) && /class="gl-button"/.test(markup), markup.slice(0, 300));
check('exported: hover and pressed looks in the file', /\.gl-button:hover/.test(html) && /\.gl-button:active/.test(html), '');

const dir = mkdtempSync(join(tmpdir(), 'gl-button-'));
writeFileSync(join(dir, 'deck.html'), html);
const viewer = await browser.newPage({ viewport: { width: 1400, height: 900 } });
viewer.on('pageerror', e => errors.push('export: ' + e.message));
await viewer.goto(pathToFileURL(join(dir, 'deck.html')).href);
await viewer.waitForTimeout(500);
await viewer.focus('.slide.active .gl-button');
await viewer.keyboard.press('Enter');
await viewer.waitForTimeout(400);
check('Enter on the button: its link (the named object\'s slide, not the next)', await viewer.evaluate(() => document.querySelector('.slide.active').id) === 'slide-2', await viewer.evaluate(() => document.querySelector('.slide.active').id));
await viewer.close();
rmSync(dir, { recursive: true, force: true });

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
