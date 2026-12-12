// Slides copied, cut and pasted (Ctrl+C / X / V with no object selected),
// which the editor asks the slides type for (editor/docEditor.js
// copyPages / pastePages: types/slides/editor/pages.js); none of it while
// a master is edited; and finding an object (editor/navigate.js) on a
// slide or on a master (the type's places()).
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
.master {Plain} id:50
.text id:51 x:100 y:1000 width:600 height:60
	Footer
.slide {One} id:1
.text id:2 x:100 y:100 width:600 height:100
	One
.glue id:3 name:col x:100 y:300 width:600 height:500
.text id:4 on:col x:0 y:0 width:600 height:100
	Hangs
.slide {Two} id:5
.text id:6 x:100 y:100 width:600 height:100
	Two
`;
await page.addInitScript(({ DECK }) => {
    const files = { '/w/deck.gl': DECK };
    const ok = (o = {}) => Promise.resolve({ success: true, ...o });
    window.pywebview = { api: {
        get_recent_projects: () => ok({ projects: [] }), add_recent_project: () => ok(),
        get_inspector_settings: () => ok({ settings: null }), save_inspector_settings: () => ok(),
        save_project_data: (p, c) => { files[p] = c; return ok(); },
        load_project_at: (p) => files[p] ? ok({ path: p, content: files[p] }) : Promise.resolve({ success: false, error: 'nf' }),
        save_text_file: (d, n, c) => { files[`${d}/${n}`] = c; return ok({ path: `${d}/${n}` }); },
        load_text_file: () => Promise.resolve({ success: false, error: 'File not found' }),
        list_project_fonts: () => ok({ fonts: [] }), list_system_fonts: () => ok({ families: [] }),
    } };
}, { DECK });
await page.goto(`${BASE_URL}/index.html`);
await page.waitForTimeout(400);
await app(async () => { await (await import('/ui/project.js')).openProjectByPath('/w/deck.gl'); });
await page.waitForTimeout(500);

const st = () => app(async () => {
    const { state, session } = await import('/tests/e2e/page-api.js');
    return { titles: state.slides.map(s => s.title), ids: state.slides.map(s => s.id), current: session.currentSlideIndex, master: session.editingMasterIndex,
        second: state.slides[1] ? state.slides[1].elements.map(e => ({ id: e.id, on: e.on, name: e.name })) : null };
});

await page.click('#slides-thumb-list .thumb-container >> nth=0');
await page.waitForTimeout(100);
await page.keyboard.press('Control+c');
await page.keyboard.press('Control+v');
await page.waitForTimeout(300);
let s = await st();
check('Ctrl+C, Ctrl+V on a slide: a copy after it', JSON.stringify(s.titles) === '["One","One (Copy)","Two"]' && s.current === 1, JSON.stringify(s));
check('…with new ids (its objects too)', s.ids[1] !== 1 && !s.second.some(e => [2, 3, 4].includes(e.id)), JSON.stringify(s.second));
check('…what hung from its glue hangs from the copy', s.second.find(e => e.on) && s.second.find(e => e.on).on === 'col', JSON.stringify(s.second));
check('…said', /Slide pasted/.test(await page.textContent('#save-indicator')), await page.textContent('#save-indicator'));

await page.keyboard.press('Control+x');
await page.waitForTimeout(200);
s = await st();
check('Ctrl+X: the slide cut', JSON.stringify(s.titles) === '["One","Two"]', JSON.stringify(s.titles));

// editing a master: slides are not pasted
await app(async () => { await (await import('/tests/e2e/editor-api.js')).editMaster(0); });
await page.waitForTimeout(200);
await page.mouse.click(700, 750);
await page.keyboard.press('Control+v');
await page.waitForTimeout(300);
s = await st();
check('editing a master: Ctrl+V doesn\'t paste slides', JSON.stringify(s.titles) === '["One","Two"]' && s.master === 0, JSON.stringify(s));
await page.keyboard.press('Escape');
await page.waitForTimeout(100);

// finding objects: on a master, on a slide
const found = await app(async () => {
    const { revealElement } = await import('/editor/navigate.js');
    const { session } = await import('/tests/e2e/page-api.js');
    const a = revealElement(51);
    const onMaster = { master: session.editingMasterIndex, sel: session.selectedElementIndex };
    const b = revealElement(6);
    return { a, onMaster, b, master: session.editingMasterIndex, current: session.currentSlideIndex, sel: session.selectedElementIndex };
});
check('find: an object on a master opens the master, selected', found.a && found.onMaster.master === 0 && found.onMaster.sel === 0, JSON.stringify(found));
check('find: an object on a slide leaves the master, shows the slide, selected', found.b && found.master === null && found.current === 1 && found.sel === 0, JSON.stringify(found));

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
