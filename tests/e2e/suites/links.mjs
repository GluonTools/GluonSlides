// Links (core/links.js): link:… on any object and [words](target) in text.
// The .gl (read, written), the rules (what a target is, its exported
// address), the editor (the 🔗 badge, the panel's Link to, another file
// opened at the object named after #, a plain click on a link in text
// not leaving the app), the exported file following them, and the
// build's check of links leading nowhere.
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('dialog', d => { errors.push('dialog: ' + d.message()); d.dismiss(); });
const A = `.project {A} type:page width:1200
.page {A} id:1
.text id:2 name:intro x:60 y:40 width:1000 height:100
	# Intro
.text id:3 x:60 y:200 width:1000 height:100
	Read [the method](#later), the [results](b.gl#results) or [the web](https://example.org).
.shape id:4 x:60 y:400 width:300 height:200 link:b.gl#results
.text id:5 name:later x:60 y:2400 width:1000 height:100
	Later
`;
const B = `.project {B}
.slide {One} id:1
.text id:2 x:100 y:100 width:600 height:100
	One
.slide {Two} id:2
.text id:3 name:results x:100 y:100 width:600 height:100
	Results here
`;
await page.addInitScript(({ A, B }) => {
    const files = { '/p/Site/a.gl': A, '/p/Site/b.gl': B };
    window.__files = files;
    window.__opened = [];
    const ok = (o = {}) => Promise.resolve({ success: true, ...o });
    window.pywebview = { api: {
        get_recent_projects: () => ok({ projects: [] }), add_recent_project: () => ok(),
        get_inspector_settings: () => ok({ settings: null }), save_inspector_settings: () => ok(),
        save_project_data: (p, c) => { files[p] = c; return ok(); },
        load_project_at: (p) => files[p] ? ok({ path: p, content: files[p] }) : Promise.resolve({ success: false, error: 'nf' }),
        save_text_file: (d, n, c) => { files[`${d}/${n}`] = c; return ok(); },
        load_text_file: (d, n) => files[`${d}/${n}`] !== undefined ? ok({ content: files[`${d}/${n}`] }) : Promise.resolve({ success: false, error: 'File not found' }),
        list_project_fonts: () => ok({ fonts: [] }), list_system_fonts: () => ok({ families: [] }),
        open_url: (u) => { window.__opened.push(u); return ok(); },
    } };
}, { A, B });
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + x : ''}`);
const app = (fn, arg) => page.evaluate(fn, arg);
await page.goto(`${BASE_URL}/index.html`);
await page.waitForTimeout(400);

// ---------- the rules ----------
const rules = await app(async () => {
    const L = await import('/core/links.js');
    return {
        kinds: ['b.gl', 'b.gl#x', '#x', 'https://e.org', 'mailto:a@b.c', ''].map(t => (L.parseLink(t) || { kind: null }).kind),
        hrefs: ['b.gl', 'sub/b.gl#a b', '#x', 'https://e.org/a.gl', 'notes.pdf'].map(L.exportHref),
        paths: [L.resolveLinkPath('/p/Site', 'b.gl'), L.resolveLinkPath('/p/Site', '../Other/c.gl'), L.resolveLinkPath('/p/Site', './d.gl')],
        text: L.textLinks('See [a](b.gl) and ![fig](figures/x.png) and [c](#y "title").'),
    };
});
check('what a target is', JSON.stringify(rules.kinds) === '["file","file","anchor","url","url",null]', JSON.stringify(rules.kinds));
check('exported: a .gl\'s .html, the rest as written', JSON.stringify(rules.hrefs) === '["b.html","sub/b.html#a%20b","#x","https://e.org/a.gl","notes.pdf"]', JSON.stringify(rules.hrefs));
check('a file found from the linking file\'s folder', JSON.stringify(rules.paths) === '["/p/Site/b.gl","/p/Other/c.gl","/p/Site/d.gl"]', JSON.stringify(rules.paths));
check('links in a text (not its images)', JSON.stringify(rules.text) === '["b.gl","#y"]', JSON.stringify(rules.text));

// ---------- the format ----------
const fmt = await app(async () => {
    const { parseProjectContent, serializeProject, state } = await import('/tests/e2e/page-api.js');
    const p = parseProjectContent('.project {F}\n.slide {S} id:1\n.shape id:2 x:0 y:0 width:10 height:10 link:"https://e.org/a?b=1#c"\n.group id:3 x:0 y:0 width:10 height:10 link:b.gl\n\t.shape x:0 y:0 width:10 height:10\n');
    const els = p.slides[0].elements;
    const saved = { slides: state.slides };
    state.slides = p.slides;
    const gl = serializeProject();
    state.slides = saved.slides;
    return { links: els.map(e => e.link), lines: gl.split('\n').filter(l => /link:/.test(l)) };
});
check('.gl: link read on any object (a group too)', JSON.stringify(fmt.links) === '["https://e.org/a?b=1#c","b.gl"]', JSON.stringify(fmt.links));
const reread = await app(async (lines) => {
    const { parseProjectContent } = await import('/tests/e2e/page-api.js');
    return parseProjectContent(`.project {F}\n.slide {S} id:1\n${lines[0]}\n`).slides[0].elements[0].link;
}, fmt.lines);
check('.gl: written back (and read again the same)', fmt.lines.length === 2 && /link:b\.gl/.test(fmt.lines[1]) && reread === 'https://e.org/a?b=1#c', JSON.stringify([fmt.lines, reread]));

// ---------- the editor ----------
await app(async () => { await (await import('/ui/project.js')).openProjectByPath('/p/Site/a.gl'); });
await page.waitForTimeout(500);
const badges = await app(() => [...document.querySelectorAll('#slide-canvas .canvas-element')].map(n => Boolean(n.querySelector(':scope > .link-badge'))));
check('the canvas: a 🔗 on the linked object only', JSON.stringify(badges) === '[false,false,true,false]', JSON.stringify(badges));
await app(async () => { const m = await import('/tests/e2e/page-api.js'); m.setSelectedElementIndices([2], 2); (await import('/tests/e2e/editor-api.js')).renderEditor(); });
const field = await app(() => document.querySelector('#properties-body [data-prop="link"]')?.value);
check('the panel: Link to shows it', field === 'b.gl#results', String(field));
const suggested = await app(() => [...document.querySelectorAll('#link-targets option')].map(o => o.value));
check('…and suggests this file\'s named objects', JSON.stringify(suggested) === '["#intro","#later"]', JSON.stringify(suggested));
await page.fill('#properties-body [data-prop="link"]', '#later');
let link = await app(async () => (await import('/tests/e2e/page-api.js')).state.slides[0].elements[2].link);
check('typed: the link changes', link === '#later', String(link));
await page.fill('#properties-body [data-prop="link"]', '');
link = await app(async () => (await import('/tests/e2e/page-api.js')).state.slides[0].elements[2].link);
check('emptied: no link', link === undefined, String(link));
await page.fill('#properties-body [data-prop="link"]', 'b.gl#results');

// a place here: the panel's Open
await page.fill('#properties-body [data-prop="link"]', '#later');
await page.click('#properties-body [data-follow-link]');
await page.waitForTimeout(300);
const here = await app(async () => ({ sel: (await import('/tests/e2e/page-api.js')).session.selectedElementIndex, top: document.getElementById('workspace-area').scrollTop }));
check('#name: that object, selected and scrolled to', here.sel === 3 && here.top > 1000, JSON.stringify(here));
await app(async () => { const m = await import('/tests/e2e/page-api.js'); m.setSelectedElementIndices([2], 2); (await import('/tests/e2e/editor-api.js')).renderEditor(); });
await page.fill('#properties-body [data-prop="link"]', 'b.gl#results');

// a plain click on a link in a text: stays here
const before = page.url();
await page.click('#slide-canvas a[href^="https"]');
await page.waitForTimeout(200);
check('a plain click on a link in text: no leaving the app', page.url() === before && (await app(() => window.__opened.length)) === 0, page.url());
await page.click('#slide-canvas a[href^="https"]', { modifiers: ['Alt'] });
await page.waitForTimeout(200);
check('Alt+click: an address opens in the browser', JSON.stringify(await app(() => window.__opened)) === '["https://example.org"]', JSON.stringify(await app(() => window.__opened)));

// the badge: another file, opened at the named object
await page.click('#slide-canvas .link-badge');
await page.waitForTimeout(700);
const there = await app(async () => {
    const { state, session } = await import('/tests/e2e/page-api.js');
    return { path: state.projectPath, slide: session.currentSlideIndex, sel: session.selectedElementIndex, name: (state.slides[session.currentSlideIndex].elements[session.selectedElementIndex] || {}).name };
});
check('the 🔗: the other file opens (a tab) at the named object', there.path === '/p/Site/b.gl' && there.slide === 1 && there.name === 'results', JSON.stringify(there));
const saved = await app(() => window.__files['/p/Site/a.gl']);
check('…and the first file was saved with its link', /link:b\.gl#results/.test(saved), saved.split('\n').filter(l => l.includes('id:4')).join(''));

// ---------- the build's check ----------
const problems = await app(async () => {
    const L = await import('/core/links.js');
    const { projectFromText } = await import('/core/project.js');
    const p = projectFromText(`.project {C} type:page
.page {C} id:1
.shape id:2 x:0 y:0 width:10 height:10 link:b.gl#results
.shape id:3 x:0 y:0 width:10 height:10 link:b.gl#nothing
.shape id:4 x:0 y:0 width:10 height:10 link:gone.gl
.text id:5 x:0 y:0 width:10 height:10
	[x](#nobody) [y](https://e.org)
`, { path: '/p/Site/c.gl' });
    return L.checkLinks(p, { readFile: async (f) => window.__files[f] ?? null, parse: (t, f) => projectFromText(t, { path: f }) });
});
check('build: links leading nowhere reported, the good ones not', problems.length === 3
    && problems.some(x => /b\.gl#nothing: b\.gl has no object named "nothing"/.test(x))
    && problems.some(x => /gone\.gl: no such file/.test(x))
    && problems.some(x => /#nobody: no object is named "nobody"/.test(x)), JSON.stringify(problems));

// ---------- the exported file ----------
await app(async () => { await (await import('/ui/project.js')).openProjectByPath('/p/Site/a.gl'); });
await page.waitForTimeout(500);
const html = await app(async () => (await import('/export/html.js')).getExportHtmlString());
check('export: the object points to the .html, at the name', /data-gl-link="b\.html#results"/.test(html) && /data-gl-name="later"/.test(html), (html.match(/data-gl-link="[^"]*"/) || [''])[0]);
check('export: links in text too (an address in a new tab)', /href="b\.html#results"/.test(html) && /href="https:\/\/example\.org"[^>]*target="_blank"/.test(html.replace(/target="_blank" rel="noopener" href/, 'href')) || /target="_blank"[^>]*href="https:\/\/example\.org"|href="https:\/\/example\.org"[^>]*target="_blank"/.test(html), '');
const dir = mkdtempSync(join(tmpdir(), 'gl-links-'));
writeFileSync(join(dir, 'a.html'), html);
writeFileSync(join(dir, 'b.html'), '<!DOCTYPE html><title>B</title><p>B</p>');
const viewer = await browser.newPage({ viewport: { width: 900, height: 700 } });
viewer.on('pageerror', e => errors.push('export: ' + e.message));
await viewer.goto(`file://${join(dir, 'a.html')}`);
await viewer.waitForTimeout(300);
await viewer.click('a[href="#later"]');
await viewer.waitForTimeout(800);
const scrolled = await viewer.evaluate(() => window.scrollY);
check('export: a link to #name scrolls there', scrolled > 500, String(scrolled));
await viewer.evaluate(() => window.scrollTo(0, 0));
await viewer.waitForTimeout(300);
await viewer.click('[data-gl-link]');
await viewer.waitForTimeout(500);
check('export: a click on the linked object opens the other page', /\/b\.html#results$/.test(viewer.url()), viewer.url());
await viewer.goto(`file://${join(dir, 'a.html')}#later`);
await viewer.waitForTimeout(800);
check('export: opened with #name, it starts there', (await viewer.evaluate(() => window.scrollY)) > 500, String(await viewer.evaluate(() => window.scrollY)));
await viewer.close();
rmSync(dir, { recursive: true, force: true });

// slides: #name shows its slide (and the click doesn't also advance)
await app(async () => {
    await (await import('/ui/project.js')).openProjectByPath('/p/Site/b.gl');
    const { state } = await import('/tests/e2e/page-api.js');
    state.slides[0].elements.push({ id: 90, type: 'text', x: 100, y: 400, width: 600, height: 100, content: 'Go to [the results](#results)' });
});
await page.waitForTimeout(400);
const deck = await app(async () => (await import('/export/html.js')).getExportHtmlString());
const show = await browser.newPage({ viewport: { width: 1000, height: 700 } });
show.on('pageerror', e => errors.push('deck: ' + e.message));
await show.setContent(deck);
await show.waitForFunction(() => window.GluonViewer);
await show.click('a[href="#results"]');
await show.waitForTimeout(300);
const pos = await show.evaluate(() => window.GluonViewer.position().slide);
check('slides: a link to #name shows that object\'s slide', pos === 1, String(pos));
await show.close();

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
