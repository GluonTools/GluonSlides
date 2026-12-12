// The site document type (types/site/): a list tying pages and talks
// together. Its .gl (.home, .section, .entry), the menu's rules
// (types/site/site.js: addresses from each page, previous / next), the editor
// (New site, its pages listed and opened, Add a page…, ×), the app's
// Export HTML of the whole site (a folder next to it, site_html/, with
// every page side by side and the links rewired; the menu, a deck without), and `app.py build site.gl` (the real build).
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launchBrowser, BASE_URL, REPO_DIR, chromePath } from '../helpers.mjs';

const SITE = `.project {Lab notes} type:site
.home {index.gl}
.section {Results}
.entry {method.gl} title:"How we measured"
.entry {results.gl}
.section {Talks}
.entry {talks/talk.gl}
`;
const INDEX = `.project {Home} type:page width:1200
.page {Welcome} id:1
.text id:2 x:60 y:40 width:1000 height:100
	# Welcome
`;
const METHOD = `.project {Method} type:page width:1200
.page {The method} id:1
.text id:2 x:60 y:40 width:1000 height:100
	# Method, see [the results](results.gl)
`;
const RESULTS = `.project {Results} type:page width:1200
.page {Results} id:1
.text id:2 x:60 y:40 width:1000 height:100
	# Results
`;
const TALK = `.project {The talk}
.slide {One} id:1
.text id:2 x:100 y:100 width:600 height:100
	Talk
.text id:3 x:100 y:500 width:600 height:100
	See [the method](../method.gl)
`;

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
const alerts = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('dialog', d => { alerts.push(d.message()); d.dismiss(); });
await page.addInitScript((f) => {
    const files = {
        '/p/S/site.gl': f.SITE, '/p/S/index.gl': f.INDEX, '/p/S/method.gl': f.METHOD,
        '/p/S/results.gl': f.RESULTS, '/p/S/talks/talk.gl': f.TALK, '/p/S/extra.gl': f.RESULTS, '/p/S/edit.gl': f.SITE,
    };
    window.__files = files;
    window.__systemOpened = [];
    const ok = (o = {}) => Promise.resolve({ success: true, ...o });
    window.pywebview = { api: {
        get_recent_projects: () => ok({ projects: [] }), add_recent_project: () => ok(),
        get_inspector_settings: () => ok({ settings: null }), save_inspector_settings: () => ok(),
        create_project: (n) => ok({ path: `/p/${n}/${n}.gl`, folder: `/p/${n}` }),
        select_folder: () => ok({ path: '/p' }),
        save_project_data: (p, c) => { files[p] = c; return ok(); },
        load_project_at: (p) => files[p] ? ok({ path: p, content: files[p] }) : Promise.resolve({ success: false, error: 'nf' }),
        load_project: () => ok({ path: '/p/S/extra.gl', content: files['/p/S/extra.gl'] }),
        save_text_file: (d, n, c) => { files[`${d}/${n}`] = c; return ok({ path: `${d}/${n}` }); },
        load_text_file: (d, n) => files[`${d}/${n}`] !== undefined ? ok({ content: files[`${d}/${n}`] }) : Promise.resolve({ success: false, error: 'File not found' }),
        list_project_fonts: () => ok({ fonts: [] }), list_system_fonts: () => ok({ families: [] }),
        open_file_with_system: (p) => { window.__systemOpened.push(p); return ok(); },
        set_clipboard_text: (t) => { window.__clipboard = t; return ok(); },
    } };
}, { SITE, INDEX, METHOD, RESULTS, TALK });
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + x : ''}`);
const app = (fn, arg) => page.evaluate(fn, arg);
await page.goto(`${BASE_URL}/index.html`);
await page.waitForTimeout(400);

// ---------- the rules ----------
const rules = await app(async () => {
    const S = await import('/types/site/site.js');
    const { parseProjectContent } = await import('/tests/e2e/page-api.js');
    const site = parseProjectContent(window.__files['/p/S/site.gl']);
    const titleOf = (f) => ({ 'results.gl': 'Results' })[f] || null;
    const nav = S.siteNav({ ...site, projectName: 'Lab notes', site: { ...site.site, menu: { place: 'side' } } }, 'talks/talk.gl', titleOf);
    const top = S.siteNav({ ...site, projectName: 'Lab notes' }, 'method.gl', titleOf);
    // a group of one page is a tab with the group's name; pages outside groups are tabs
    const mixed = S.siteNav({ projectName: 'M', site: { items: [{ kind: 'home', file: 'i.gl' }, { kind: 'entry', file: 'a.gl' }, { kind: 'section', name: 'Solo' }, { kind: 'entry', file: 'b.gl', title: 'Bee' }, { kind: 'section', name: '' }, { kind: 'entry', file: 'c.gl' }] } }, 'b.gl');
    const parsed = (text) => { try { return parseProjectContent(text).site.menu; } catch (e) { return e.message; } };
    return {
        site: site.site,
        nav,
        top: { place: top.place, tabs: top.tabs.map(t => (t.entries ? { group: t.title, entries: t.entries.map(e => e.title), current: t.current } : { tab: t.title })), prev: top.prev, next: top.next },
        mixed: mixed.tabs.map(t => (t.entries ? `[${t.title}]` : `${t.title}${t.current ? '*' : ''}`)),
        menus: [parsed('.project {S} type:site\n.menu place:side\n.home {i.gl}\n'), parsed('.project {S} type:site\n.home {i.gl}\n'), parsed('.project {S} type:site\n.menu place:left\n')],
        rel: [S.relativeHref('a.html', 'b.html'), S.relativeHref('talks/t.html', 'index.html'), S.relativeHref('index.html', 'talks/t.html')],
        siteRel: [S.siteRelative('/p/S', '/p/S/talks/t.gl'), S.siteRelative('/p/S', '/p/Other/x.gl')],
        // pages in folders next to the site's (the site at /p/SIte lists ../Page/Page.gl)
        sibling: (() => {
            const sib = { projectFolder: '/p/SIte', projectName: 'Site', site: { menu: { place: 'side' }, items: [{ kind: 'home', file: '../Page/Page.gl' }, { kind: 'entry', file: 'Teaching.gl' }, { kind: 'entry', file: '../Talk/talk.gl' }] } };
            const fromHome = S.siteNav(sib, '../Page/Page.gl');
            const fromTeaching = S.siteNav(sib, 'Teaching.gl');
            return [fromHome.sections[0].entries.map(e => e.href), fromTeaching.home.href, fromTeaching.sections[0].entries.map(e => e.href), S.siteNav(sib, '../Talk/talk.gl').prev.href];
        })(),
    };
});
check('.gl: its lines in order (home, sections, entries); the menu on top by default', JSON.stringify(rules.site) === JSON.stringify({ menu: { place: 'top' }, items: [{ kind: 'home', file: 'index.gl' }, { kind: 'section', name: 'Results' }, { kind: 'entry', file: 'method.gl', title: 'How we measured' }, { kind: 'entry', file: 'results.gl' }, { kind: 'section', name: 'Talks' }, { kind: 'entry', file: 'talks/talk.gl' }] }), JSON.stringify(rules.site));
const ops = await app(async () => {
    const S = await import('/types/site/site.js');
    const fresh = () => ({ items: [{ kind: 'home', file: 'i.gl' }, { kind: 'section', name: 'A' }, { kind: 'entry', file: 'a.gl' }, { kind: 'section', name: 'B' }, { kind: 'entry', file: 'b.gl' }] });
    const files = (s) => s.items.map(i => i.file || `[${i.name}]`).join(' ');
    const a = fresh(); S.moveItem(a, 3, 1);           // section B (with b.gl) before A
    const b = fresh(); S.moveItem(b, 4, 2);           // b.gl into A
    const c = fresh(); S.setHome(c, 2);               // a.gl home, i.gl an entry where it is
    const d = fresh(); S.moveToSection(d, 2, 'B');    // a.gl to the end of B
    const e = fresh(); S.moveToSection(e, 4, '');     // b.gl out of the sections
    return [files(a), files(b), c.items.map(i => i.kind).join(), files(d), files(e), S.siteFiles(c).map(f => f.file).join(' ')];
});
check('editing the list: a section moves with its pages; a page into a section; home; out of the sections',
    JSON.stringify(ops) === JSON.stringify(['i.gl [B] b.gl [A] a.gl', 'i.gl [A] b.gl a.gl [B]', 'entry,section,home,section,entry', 'i.gl [A] [B] b.gl a.gl', 'i.gl b.gl [A] a.gl [B]', 'a.gl i.gl b.gl']), JSON.stringify(ops));
check('.menu place:side read; none written: top; a wrong place refused', rules.menus[0].place === 'side' && rules.menus[1].place === 'top' && /top, side or none/.test(rules.menus[2]), JSON.stringify(rules.menus));
check('tabs on top: a group of two or more pages is a dropdown, marked when one of its pages is shown', JSON.stringify(rules.top.tabs) === JSON.stringify([{ group: 'Results', entries: ['How we measured', 'Results'], current: true }, { tab: 'Talks' }]), JSON.stringify(rules.top.tabs));
check('tabs on top: no previous / next', rules.top.prev === null && rules.top.next === null, '');
check('tabs on top: pages outside groups are tabs; a group of one page, a tab with the group\'s name', JSON.stringify(rules.mixed) === '["a","Solo*","c"]', JSON.stringify(rules.mixed));
check('the side menu: from a page in a folder, addresses lead back up', rules.nav.home.href === '../index.html' && rules.nav.sections[0].entries[0].href === '../method.html' && rules.nav.sections[1].entries[0].current, JSON.stringify(rules.nav));
check('the menu: titles from the entry, else the page, else the file', JSON.stringify(rules.nav.sections.flatMap(s => s.entries.map(e => e.title))) === '["How we measured","Results","talk"]', JSON.stringify(rules.nav.sections));
check('the menu: previous / next in the site\'s order (home first)', rules.nav.prev.href === '../results.html' && rules.nav.next === null, JSON.stringify([rules.nav.prev, rules.nav.next]));
check('the menu: pages in folders next to the site\'s', JSON.stringify(rules.sibling) === JSON.stringify([['../SIte/Teaching.html', '../Talk/talk.html'], '../Page/Page.html', ['Teaching.html', '../Talk/talk.html'], '../SIte/Teaching.html']), JSON.stringify(rules.sibling));
check('addresses between files', JSON.stringify(rules.rel) === '["b.html","../index.html","talks/t.html"]' && JSON.stringify(rules.siteRel) === '["talks/t.gl","../Other/x.gl"]', JSON.stringify([rules.rel, rules.siteRel]));
const written = await app(async () => {
    const { parseProjectContent, state, serializeProject, applyProjectData } = await import('/tests/e2e/page-api.js');
    const p = {};
    applyProjectData(parseProjectContent(window.__files['/p/S/site.gl']), p);
    const keep = { site: state.site, docType: state.docType, slides: state.slides };
    Object.assign(state, { site: p.site, docType: 'site', slides: [] });
    const gl = serializeProject();
    Object.assign(state, keep);
    return gl.split('\n').filter(l => /^\.(home|section|entry)/.test(l));
});
check('.gl: written back as read', JSON.stringify(written) === JSON.stringify(SITE.split('\n').filter(l => /^\.(home|section|entry)/.test(l))), JSON.stringify(written));

// ---------- the editor ----------
const newButtons = await app(() => [...document.querySelectorAll('#welcome-view [data-action="new-project"]')].map(b => b.dataset.arg));
check('start screen: New site', newButtons.includes('site'), JSON.stringify(newButtons));
await page.click('#welcome-view [data-action="new-project"][data-arg="site"]');
await page.fill('#new-project-name', 'Fresh');
await page.click('#new-project-modal [data-action="choose-project-folder"]');
await page.waitForTimeout(200);
await page.click('#new-project-create-btn');
await page.waitForTimeout(600);
const fresh = await app(async () => {
    const { state } = await import('/tests/e2e/page-api.js');
    return { type: state.docType, site: state.site, body: document.body.dataset.docType, canvas: getComputedStyle(document.getElementById('slide-canvas')).display,
        overview: document.querySelector('.site-overview')?.textContent.includes('No pages yet'), file: window.__files['/p/Fresh/Fresh.gl'] };
});
check('New site: a site file, no canvas, its (empty) list shown', fresh.type === 'site' && fresh.body === 'site' && fresh.canvas === 'none' && fresh.overview && /type:site/.test(fresh.file || ''), JSON.stringify({ ...fresh, file: undefined }));

// editing a copy of the site (edit.gl)
const st = () => app(async () => JSON.parse(JSON.stringify((await import('/tests/e2e/page-api.js')).state.site.items)));
const files = (items) => items.map(i => (i.kind === 'section' ? `[${i.name}]` : `${i.kind === 'home' ? '⌂' : ''}${i.file}`)).join(' ');
const card = (i) => `.site-overview .site-item[data-index="${i}"]`;
await app(async () => { await (await import('/ui/project.js')).openProjectByPath('/p/S/edit.gl'); });
await page.waitForTimeout(600);
const cards = await app(() => [...document.querySelectorAll('.site-overview .site-item')].map(c => c.textContent.replace(/\s+/g, ' ').trim()));
check('the cards: its lines in order, each file\'s kind read from it', cards.length === 6 && /^▯ index\.gl Home$/.test(cards[0]) && cards[1] === 'Results' && /^▯ How we measured method\.gl$/.test(cards[2]) && /^▭ talks\/talk\.gl$/.test(cards[5]), JSON.stringify(cards));
const side = await app(() => document.querySelectorAll('#slides-thumb-list .site-item').length);
check('the sidebar lists them too', side === 6, String(side));

// click: selected, its properties
await page.click(card(2));
await page.waitForTimeout(150);
const props = await app(() => ({ title: document.querySelector('[data-site-prop="title"]')?.value, kind: document.querySelector('[data-site-prop="kind"]')?.value, section: document.querySelector('[data-site-prop="section"]')?.value, selected: document.querySelector('.site-overview .selected')?.dataset.index }));
check('click: selected; the pane shows its title, role and section', JSON.stringify(props) === '{"title":"How we measured","kind":"entry","section":"Results","selected":"2"}', JSON.stringify(props));
await page.fill('[data-site-prop="title"]', 'Our method');
check('the title in the menu: typed', (await st())[2].title === 'Our method', JSON.stringify((await st())[2]));
await page.selectOption('[data-site-prop="section"]', 'Talks');
check('the section: chosen in the pane (moved to its end)', files(await st()) === '⌂index.gl [Results] results.gl [Talks] talks/talk.gl method.gl', files(await st()));
await page.selectOption('[data-site-prop="kind"]', 'home');
check('the role: made the home page (the old one an entry)', files(await st()) === 'index.gl [Results] results.gl [Talks] talks/talk.gl ⌂method.gl', files(await st()));

// drag: a page, then a section with its pages
const drag = async (from, to, below = false) => {
    const a = await page.locator(card(from)).boundingBox(), b = await page.locator(card(to)).boundingBox();
    await page.mouse.move(a.x + 20, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(a.x + 20, a.y + a.height / 2 + 12, { steps: 3 });
    await page.mouse.move(b.x + 20, below ? b.y + b.height - 2 : b.y + 3, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(200);
};
await drag(5, 0);
check('drag: a page moved (dropped before another)', files(await st()) === '⌂method.gl index.gl [Results] results.gl [Talks] talks/talk.gl', files(await st()));
await drag(4, 2);
check('drag: a section moves with its pages', files(await st()) === '⌂method.gl index.gl [Talks] talks/talk.gl [Results] results.gl', files(await st()));

// right-click: the menu
await page.click(card(3), { button: 'right' });
await page.waitForTimeout(150);
const menu = await app(() => [...document.querySelectorAll('#gl-context-menu.open button')].map(b => b.textContent.trim()));
check('right-click: Open, home page, move to a group, copy link, remove', JSON.stringify(menu) === JSON.stringify(['↗Open', '⌂Make it the home page', '→Move to “Results”', '→Move out of its group', '🔗Copy link', '×Remove from the site (the file stays)']), JSON.stringify(menu));
await page.click('#gl-context-menu.open button:has-text("Move to “Results”")');
await page.waitForTimeout(150);
check('…Move to a section', files(await st()) === '⌂method.gl index.gl [Talks] [Results] results.gl talks/talk.gl', files(await st()));

// ＋ Section: named in place
await page.click('.site-overview [data-site-section]');
await page.waitForTimeout(150);
await page.fill('.site-overview .site-rename', 'Notes');
await page.press('.site-overview .site-rename', 'Enter');
await page.waitForTimeout(150);
check('＋ Section: added, named in place (kept with no pages yet)', files(await st()).endsWith('[Notes]'), files(await st()));

// New page: a .gl next to the site's, added after the selected card
await page.click('.site-overview [data-site-new="page"]');
await page.fill('#site-new-name', 'Field notes');
await page.press('#site-new-name', 'Enter');
await page.waitForTimeout(400);
const made = await app(() => window.__files['/p/S/Field_notes.gl'] || '');
check('New page: Field_notes.gl, a page, next to the site\'s file', /type:page/.test(made) && /^\.page \{Field notes\}/m.test(made), made.split('\n').filter(l => l.startsWith('.')).join(' | '));
check('…added in the last section (after the selected card)', files(await st()).endsWith('[Notes] Field_notes.gl'), files(await st()));
await page.click('.site-overview [data-site-new="slides"]');
await page.fill('#site-new-name', 'Field notes');
await page.click('[data-site-create]');
await page.waitForTimeout(300);
check('New talk with a name taken: said, nothing written', /exists already/.test(await app(() => document.getElementById('site-new-error')?.textContent || '')), await app(() => document.getElementById('site-new-error')?.textContent || ''));
await page.click('[data-site-cancel]');

// remove (the file stays)
const notesIndex = (await st()).findIndex(i => i.file === 'Field_notes.gl');
await page.click(card(notesIndex), { button: 'right' });
await page.click('#gl-context-menu.open button:has-text("Remove from the site")');
await page.waitForTimeout(150);
check('Remove from the site: out of the list, the file kept', !(await st()).some(i => i.file === 'Field_notes.gl') && Boolean(await app(() => window.__files['/p/S/Field_notes.gl'])), files(await st()));

// double-click: opens it (a tab)
await page.dblclick(card(0));
await page.waitForTimeout(500);
check('double-click: the file opens', await app(async () => (await import('/tests/e2e/page-api.js')).state.projectPath) === '/p/S/method.gl', '');

// ---------- links by copying ----------
// a site's card: Copy link; pasted on an object of another page
await app(async () => { await (await import('/ui/project.js')).openProjectByPath('/p/S/edit.gl'); });
await page.waitForTimeout(400);
const resultsCard = (await st()).findIndex(i => i.file === 'results.gl');
await page.click(card(resultsCard), { button: 'right' });
await page.click('#gl-context-menu.open button:has-text("Copy link")');
await page.waitForTimeout(150);
check('Copy link: the file\'s path on the system clipboard', await app(() => window.__clipboard) === '/p/S/results.gl', String(await app(() => window.__clipboard)));
await app(async () => { await (await import('/ui/project.js')).openProjectByPath('/p/S/talks/talk.gl'); });
await page.waitForTimeout(500);
await page.click('#slide-canvas .canvas-element', { button: 'right' });
const pasteItems = await app(() => [...document.querySelectorAll('#gl-context-menu.open button')].map(b => b.textContent.trim()));
check('right-click an object: Copy link to it, Paste link (worked out from this file)', pasteItems.includes('🔗Copy link to this object') && pasteItems.includes('📎Paste link (../results.gl)'), JSON.stringify(pasteItems));
await page.click('#gl-context-menu.open button:has-text("Paste link")');
await page.waitForTimeout(150);
check('Paste link: the object\'s link', await app(async () => (await import('/tests/e2e/page-api.js')).state.slides[0].elements[0].link) === '../results.gl', '');

// an object: Copy link to it (named first); pasted as a button or a text elsewhere, and into a text being typed
await page.click('#slide-canvas .canvas-element', { button: 'right' });
await page.click('#gl-context-menu.open button:has-text("Copy link to this object")');
await page.waitForTimeout(150);
const named = await app(async () => (await import('/tests/e2e/page-api.js')).state.slides[0].elements[0].name);
check('Copy link to this object: named from its text (links go to names)', named === 'talk' && await app(() => window.__clipboard) === '/p/S/talks/talk.gl#talk', `${named} ${await app(() => window.__clipboard)}`);
await app(async () => { await (await import('/ui/project.js')).openProjectByPath('/p/S/index.gl'); });
await page.waitForTimeout(500);
const box = await page.locator('#slide-canvas').boundingBox();
await page.mouse.click(box.x + box.width * 0.7, box.y + 300, { button: 'right' });
const canvasItems = await app(() => [...document.querySelectorAll('#gl-context-menu.open button')].map(b => b.textContent.trim()));
check('right-click the canvas: Paste link as a button or as a text', canvasItems.includes('🔘Paste link as a button (talks/talk.gl#talk)') && canvasItems.includes('📎Paste link as a text (talks/talk.gl#talk)'), JSON.stringify(canvasItems));
await page.click('#gl-context-menu.open button:has-text("Paste link as a button")');
await page.waitForTimeout(200);
const lastEl = () => app(async () => { const els = (await import('/tests/e2e/page-api.js')).state.slides[0].elements; const b = els[els.length - 1]; return { link: b.link, content: b.content, type: b.type }; });
const button = await lastEl();
check('Paste link as a button: a button going there', JSON.stringify(button) === JSON.stringify({ link: 'talks/talk.gl#talk', content: 'Talk', type: 'button' }), JSON.stringify(button));
await page.mouse.click(box.x + box.width * 0.3, box.y + 500, { button: 'right' });
await page.click('#gl-context-menu.open button:has-text("Paste link as a text")');
await page.waitForTimeout(200);
const asText = await lastEl();
check('Paste link as a text: a text with [title](target)', JSON.stringify(asText) === JSON.stringify({ content: '[Talk](talks/talk.gl#talk)', type: 'text' }), JSON.stringify(asText));
const typed = await app(() => {
    const host = document.createElement('div');
    host.contentEditable = 'true';
    document.getElementById('slide-canvas').appendChild(host);
    host.focus();
    const data = new DataTransfer();
    data.setData('text/plain', window.__clipboard);
    host.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    const text = host.textContent;
    host.remove();
    return text;
});
check('Ctrl+V while typing in a text: [title](target)', typed === '[Talk](talks/talk.gl#talk)', typed);

// a tab: right-click → Copy link to this file
await page.click('#project-tabs .project-tab.active', { button: 'right' });
const tabMenu = await app(() => [...document.querySelectorAll('#gl-context-menu.open button')].map(b => b.textContent.trim()));
check('right-click a tab: Copy link to this file', tabMenu[0] === '🔗Copy link to this file', JSON.stringify(tabMenu));
await page.click('#gl-context-menu.open button:has-text("Copy link to this file")');
await page.waitForTimeout(150);
check('…its path copied', await app(() => window.__clipboard) === '/p/S/index.gl', String(await app(() => window.__clipboard)));

await app(async () => { await (await import('/ui/project.js')).openProjectByPath('/p/S/site.gl'); });
await page.waitForTimeout(500);

// ---------- no PDF for a site; ▶ Preview from the selected page ----------
check('a site: no PDF export (its pages have theirs)', !(await page.locator('[data-action="export-pdf"]').isVisible()) && await page.locator('[data-action="export-html"]').isVisible(), '');
const resultsAt = (await st()).findIndex(i => i.file === 'results.gl');
await page.click(card(resultsAt));
await page.waitForTimeout(150);
await page.click('.preview-btn');
await page.waitForTimeout(1500);
const previewText = await page.frameLocator('#preview-overlay .preview-frame').frameLocator('#gl-frame').locator('body').innerText().catch(e => e.message);
check('▶ Preview of a site: starts at the selected page', /Results/.test(previewText) && !/Welcome/.test(previewText.split('\n').slice(1).join(' ')), previewText.slice(0, 200));
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
await page.locator('#preview-overlay .preview-close').click({ timeout: 1000 }).catch(() => {});
check('…Esc: back to the site', await page.locator('#preview-overlay').count() === 0, '');

// ---------- the app's Export HTML: the whole site, as a folder of files ----------
await app(async () => { await (await import('/export/index.js')).projectExportHtml({ files: true }); });
await page.waitForTimeout(300);
const out_ = await app(() => ({ ...window.__files }));
check('Export HTML says what it did', JSON.stringify(alerts) === JSON.stringify(['4 pages exported to the folder site_html (next to the site\'s file): index.html, method.html, results.html, talk.html.']), JSON.stringify(alerts));
const exported = ['index.html', 'method.html', 'results.html', 'talk.html'].map(f => `/p/S/site_html/${f}`);
check('Export HTML of a site: one folder, site_html, every file side by side', exported.every(f => typeof out_[f] === 'string') && !('/p/S/method.html' in out_) && !('/p/S/talks/talk.html' in out_), Object.keys(out_).filter(f => f.endsWith('.html')).join(', '));
const method = out_['/p/S/site_html/method.html'] || '';
const talk = out_['/p/S/site_html/talk.html'] || '';
check('a page: the menu, its own entry marked', /class="gl-site-nav"/.test(method) && /class="current" href="method\.html" aria-current="page">How we measured/.test(method) && /class="gl-site-title" href="index\.html">Lab notes/.test(method), (method.match(/<header class="gl-site-nav">.*?<\/header>/s) || [''])[0].slice(0, 400));
check('tabs on top: the group a dropdown with its pages, marked; no previous / next', /<div class="gl-site-drop current"><button type="button" class="gl-site-tab"[^>]*>Results/.test(method) && /class="gl-site-menu"><a class="current" href="method\.html"/.test(method) && /class="gl-site-tab" href="talk\.html"[^>]*>Talks/.test(method) && !/<footer class="gl-site-pager"/.test(method), (method.match(/<header class="gl-site-nav">.*?<\/header>/s) || [''])[0].slice(0, 600));
check('a talk: the slide viewer, no menu', !/class="gl-site-nav"/.test(talk) && /GluonViewer/.test(talk), '');
check('a talk of the site: a corner link back to its home page (in the folder)', /class="gl-site-home" href="index\.html"[^>]*>⌂ Lab notes/.test(talk), (talk.match(/<a class="gl-site-home"[^>]*>/) || [''])[0]);
check('a talk from a subfolder: its link to a page rewired to the folder (../method.gl -> method.html)', /href="method\.html"/.test(talk) && !/\.\.\/method\.html/.test(talk), (talk.match(/href="[^"]*method[^"]*"/g) || []).join(' '));
check('links between pages point to the .html', /href="results\.html"/.test(method), '');
check('the home page opened afterwards', JSON.stringify(await app(() => window.__systemOpened)) === '["/p/S/site_html/index.html"]', JSON.stringify(await app(() => window.__systemOpened)));

// the menu as a list on the side (set in the site's pane, nothing selected): previous / next
await page.keyboard.press('Escape');
await page.waitForTimeout(100);
await page.selectOption('.properties-sidebar [data-site-prop="menu"]', 'side');
await page.waitForTimeout(200);
check('the pane sets the menu: written in the file', await app(async () => (await import('/tests/e2e/page-api.js')).serializeProject().includes('.menu place:side')), '');
await app(async () => { await (await import('/export/index.js')).projectExportHtml({ files: true }); });
await page.waitForTimeout(300);
const sideOut = await app(() => ({ method: window.__files['/p/S/site_html/method.html'] || '', index: window.__files['/p/S/site_html/index.html'] || '' }));
check('the side menu: a list with the groups as headings, its own page marked', /<aside class="gl-site-side">/.test(sideOut.method) && /class="gl-site-section">Results<\/div><a class="current" href="method\.html"/.test(sideOut.method) && !/<header class="gl-site-nav"/.test(sideOut.method), (sideOut.method.match(/<aside class="gl-site-side">.*?<\/aside>/s) || [''])[0].slice(0, 400));
check('the side menu: previous and next', /class="prev" href="index\.html">← Welcome/.test(sideOut.method) && /class="next" href="results\.html">Results →/.test(sideOut.method), (sideOut.method.match(/<footer class="gl-site-pager">.*?<\/footer>/s) || [''])[0]);
check('the side menu: the home page has no previous', !/class="prev"/.test(sideOut.index) && /class="next" href="method\.html"/.test(sideOut.index), '');
// in a browser: the dropdown opens on hover and on focus; on a phone ☰; the side list beside the page
{
    const tmp = mkdtempSync(join(tmpdir(), 'gl-menu-'));
    writeFileSync(join(tmp, 'top.html'), method);
    writeFileSync(join(tmp, 'side.html'), sideOut.method);
    const v = await browser.newPage({ viewport: { width: 1300, height: 800 } });
    await v.goto('file://' + join(tmp, 'top.html'));
    await v.waitForTimeout(300);
    const shown = () => v.locator('.gl-site-drop .gl-site-menu').isVisible();
    const closed = !(await shown());
    await v.hover('.gl-site-drop .gl-site-tab');
    const onHover = await shown();
    await v.mouse.move(600, 600);
    await v.focus('.gl-site-drop .gl-site-tab');
    const onFocus = await shown();
    check('in a browser: the dropdown closed, opened on hover and when focused (Tab)', closed && onHover && onFocus, JSON.stringify([closed, onHover, onFocus]));
    await v.setViewportSize({ width: 420, height: 800 });
    await v.waitForTimeout(200);
    const narrow = [await v.locator('.gl-site-burger').isVisible(), await v.locator('.gl-site-nav nav').isVisible()];
    await v.click('.gl-site-burger');
    narrow.push(await v.locator('.gl-site-nav nav').isVisible());
    check('on a phone: ☰, the tabs open with it', JSON.stringify(narrow) === '[true,false,true]', JSON.stringify(narrow));
    await v.setViewportSize({ width: 1300, height: 800 });
    await v.goto('file://' + join(tmp, 'side.html'));
    await v.waitForTimeout(300);
    const geo = await v.evaluate(() => ({ side: document.querySelector('.gl-site-side').getBoundingClientRect().width, page: document.getElementById('gl-page-frame').getBoundingClientRect().left }));
    check('the side list beside the page (the page fits what is left)', geo.side === 240 && geo.page >= 240, JSON.stringify(geo));
    await v.close();
    rmSync(tmp, { recursive: true, force: true });
}
await page.selectOption('.properties-sidebar [data-site-prop="menu"]', 'none');
await page.waitForTimeout(200);
await app(async () => { await (await import('/export/index.js')).projectExportHtml({ files: true }); });
await page.waitForTimeout(300);
const noneOut = await app(() => window.__files['/p/S/site_html/method.html'] || '');
check('no menu: none on the pages', !/gl-site-nav|gl-site-side|gl-site-pager/.test(noneOut.replace(/<style>[\s\S]*?<\/style>/g, '')), '');
await page.selectOption('.properties-sidebar [data-site-prop="menu"]', 'top');
await page.waitForTimeout(200);

// ---------- the app's Export HTML: the whole site in one file ----------
alerts.length = 0;
await app(() => { window.__systemOpened = []; });
await app(async () => { await (await import('/export/index.js')).projectExportHtml(); });
await page.waitForTimeout(300);
const one = await app(() => window.__files['/p/S/site.html'] || '');
const oneDocs = JSON.parse(((one.match(/<script type="application\/json" id="gl-docs">([\s\S]*?)<\/script>/) || [])[1]) || '[]');
check('Export HTML of a site: one file, site.html, holding its pages', oneDocs.map(d => d.file).join() === 'index.gl,method.gl,results.gl,talks/talk.gl', oneDocs.map(d => d.file).join());
check('…each with the menu (the deck without)', /class="gl-site-nav"/.test(oneDocs[1] && oneDocs[1].html) && !/class="gl-site-nav"/.test(oneDocs[3] && oneDocs[3].html), '');
check('…it says what it holds, and opens it', /^site\.html: 4 files in one \(index\.gl, method\.gl, results\.gl, talks\/talk\.gl\)/.test(alerts[0] || '') && JSON.stringify(await app(() => window.__systemOpened)) === '["/p/S/site.html"]', JSON.stringify([alerts, await app(() => window.__systemOpened)]));

// a page exported alone: named after its .gl
await app(async () => { await (await import('/ui/project.js')).openProjectByPath('/p/S/method.gl'); });
await page.waitForTimeout(400);
const name = await app(async () => (await import('/export/index.js')).exportFileName());
check('a file exported alone: named after its .gl (links find it)', name === 'method.html', name);
await page.close();

// ---------- the real build: app.py build site.gl ----------
const PYTHON = process.env.PYTHON || join(REPO_DIR, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const dir = mkdtempSync(join(tmpdir(), 'gl-site-'));
mkdirSync(join(dir, 'talks'));
Object.entries({ 'site.gl': SITE, 'index.gl': INDEX, 'method.gl': METHOD.replace('results.gl)', 'results.gl) and [nothing](gone.gl)'), 'results.gl': RESULTS, 'talks/talk.gl': TALK })
    .forEach(([f, t]) => writeFileSync(join(dir, f), t));
const res = spawnSync(PYTHON, [join(REPO_DIR, 'app.py'), 'build', join(dir, 'site.gl'), '--files', '--browser', chromePath()], { encoding: 'utf-8', timeout: 240000 });
const built = ['index.html', 'method.html', 'results.html', 'talk.html'].map(f => existsSync(join(dir, 'site_html', f)));
check('build --files: every page of the site in site_html/', res.status === 0 && built.every(Boolean), `${res.status} ${JSON.stringify(built)} ${(res.stderr || '').slice(0, 300)}`);
check('build: with the menu', existsSync(join(dir, 'site_html', 'results.html')) && /class="current" href="results\.html"/.test(readFileSync(join(dir, 'site_html', 'results.html'), 'utf-8')), '');
check('build --files: nothing written next to the .gl files', !existsSync(join(dir, 'method.html')) && !existsSync(join(dir, 'talks', 'talk.html')), '');
check('build --files: a broken link in a page reported', /warning: method\.gl: link: .*gone\.gl: no such file/.test(res.stderr || ''), (res.stderr || '').slice(0, 400));
const resOne = spawnSync(PYTHON, [join(REPO_DIR, 'app.py'), 'build', join(dir, 'site.gl'), '--browser', chromePath()], { encoding: 'utf-8', timeout: 240000 });
const siteHtml = existsSync(join(dir, 'site.html')) ? readFileSync(join(dir, 'site.html'), 'utf-8') : '';
check('build: one file by default (site.html, with its pages)', resOne.status === 0 && /id="gl-docs"/.test(siteHtml) && /talks\/talk\.gl/.test(siteHtml), `${resOne.status} ${(resOne.stderr || '').slice(0, 300)}`);
check('build: no paths of this computer in it', !siteHtml.includes(dir), '');
check('build: a link to a file that isn\'t there reported', /warning: method\.gl, the page: gone\.gl is not there/.test(resOne.stderr || ''), (resOne.stderr || '').slice(0, 400));
rmSync(dir, { recursive: true, force: true });

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
