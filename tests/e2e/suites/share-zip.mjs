// 📦 Share as a zip (ui/shareZip.js, export/share.js): the button and its
// dialog, what is sent to be written (the .gl texts without a path of this
// computer, outside files copied in, a linked .gl too, fonts/), the links
// to originals removed (only local files, the default) or made relative,
// and the report.
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + JSON.stringify(x) : ''}`);
const app = (fn, arg) => page.evaluate(fn, arg);

await page.addInitScript(() => {
    const ok = (o = {}) => Promise.resolve({ success: true, ...o });
    window.__zips = [];
    window.__opened = [];
    const other = '.project {Other} version:2 width:1920 height:1080 grid:20 nextid:9\n.slide {Results} id:1\n.element.figure id:2 x:0 y:0 width:4 height:3 filePath:figures/b.png originalPath:/home/me/exp/b.png\n';
    window.pywebview = { api: {
        save_share_zip: (files, texts, folders, name, start) => { window.__zips.push({ files, texts, folders, name, start }); return ok({ path: `/home/me/out/${name}`, written: 9, missing: ['talk/macros.tex', 'talk/figures/gone.png'] }); },
        open_containing_folder: (folder, path) => { window.__opened.push(path); return ok(); },
        load_project_at: (path) => (path === '/home/me/talk/other.gl' ? ok({ content: other }) : Promise.resolve({ success: false, error: 'no' })),
        load_text_file: (folder, file) => (file === '/home/me/common/theme.gl' ? ok({ content: '.palette\n' }) : Promise.resolve({ success: false })),
        list_project_files: (folder, text) => ok({ files: [{ path: 'data/read-by-script.csv', named: true }, { path: 'data/unused.csv', named: false }] }),
        load_figure_data_uri: () => ok({ data_uri: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' }),
        refresh_linked_figures: () => ok({ updated: [] }),
        get_recent_projects: () => ok({ projects: [] }),
        get_inspector_settings: () => ok({ settings: null }),
        save_inspector_settings: () => ok(),
        list_project_fonts: () => ok({ fonts: [] }),
        list_system_fonts: () => ok({ families: [] }),
        save_project_data: () => ok(),
        save_text_file: () => ok(),
    } };
});
await page.goto(`${BASE_URL}/index.html`);
await app(async () => {
    await (await import('/ui/project.js')).openSampleProject();
    const { state } = await import('/tests/e2e/page-api.js');
    state.projectFolder = '/home/me/talk';
    state.projectPath = '/home/me/talk/talk.gl';
    state.imports = ['/home/me/common/theme.gl'];
    state.slides = [{ id: 1, title: 'One', elements: [
        { type: 'figure', id: 2, x: 100, y: 100, width: 400, height: 300, filePath: 'figures/plot.png', originalPath: '/home/me/exp/plot.png', sync: 'yes' },
        { type: 'figure', id: 3, x: 100, y: 500, width: 400, height: 300, filePath: '/home/me/Pictures/logo.png' },
        { type: 'text', id: 4, x: 600, y: 100, width: 400, height: 100, content: 'Results', link: 'other.gl#Results' },
    ] }];
    state.nextId = 10;
    (await import('/tests/e2e/editor-api.js')).selectSlide(0);
});
await page.waitForTimeout(300);

const button = await app(() => {
    const b = document.querySelector('[data-action="share-zip"]');
    const row = b && b.parentElement.getBoundingClientRect();
    const r = b && b.getBoundingClientRect();
    return b ? { shown: Boolean(b.offsetParent), fits: r.right <= row.right + 1 && r.width > 30 } : null;
});
check('a Zip button next to HTML and PDF, fitting the row', button && button.shown && button.fits, button);

await page.click('[data-action="share-zip"]');
await page.waitForTimeout(150);
const dialog = await app(() => {
    const m = document.getElementById('share-zip-modal');
    return { shown: m && m.classList.contains('show'), checked: m && (m.querySelector('[data-share-mode]:checked') || {}).dataset?.shareMode, options: m ? m.querySelectorAll('[data-share-mode]').length : 0 };
});
check('the dialog: two choices, only local files ticked first', dialog.shown && dialog.options === 2 && dialog.checked === 'local', dialog);

const save = async () => {
    try { await page.click('[data-share-go]', { timeout: 3000 }); } catch (e) { return null; }
    for (let i = 0; i < 50 && !(await app(() => window.__zips.length)); i++) await page.waitForTimeout(100);
    await page.waitForTimeout(200);
    return app(() => window.__zips.shift());
};

let zip = await save();
const all = zip ? Object.values(zip.texts).join('\n') : '';
check('only local files: the zip named after the talk, saved from its folder', zip && zip.name === 'talk.zip' && zip.start === '/home/me/talk', zip && { name: zip.name, start: zip.start });
check('…the project, the .gl it links to and the outside library written as texts', zip && ['talk/talk.gl', 'talk/other.gl', 'talk/shared/theme.gl'].every(k => k in zip.texts), zip && Object.keys(zip.texts));
check('…no path of this computer in them', zip && !/\/home\/me/.test(all), all);
check('…the outside picture copied in and its path rewritten', zip && zip.files.some(f => f.zip === 'talk/figures/logo.png' && f.from === '/home/me/Pictures/logo.png') && /filePath:"?figures\/logo\.png/.test(zip.texts['talk/talk.gl']));
check('…files the texts name taken, unused ones not; fonts/ whole', zip && zip.files.some(f => f.zip === 'talk/data/read-by-script.csv') && !zip.files.some(f => f.zip.includes('unused')) && zip.folders.some(f => f.zip === 'talk/fonts'), zip && zip.files.map(f => f.zip));
const report = await app(() => document.getElementById('share-zip-modal').innerText);
check('the report: the links removed, the file not found (not macros.tex, taken only when there)', /Links to originals removed \(2\)/i.test(report) && /figures\/gone\.png/.test(report) && !/macros\.tex/.test(report), report);
await page.click('[data-share-folder]');
await page.waitForTimeout(100);
check('…Open containing folder: the zip\'s', JSON.stringify(await app(() => window.__opened)) === '["/home/me/out/talk.zip"]');
await page.click('[data-share-close]');

await page.click('[data-action="share-zip"]');
await page.waitForTimeout(150);
await page.click('[data-share-mode="relative"]');
zip = await save();
check('relative paths: the links kept, relative to the .gl', zip && /originalPath:"?\.\.\/exp\/plot\.png/.test(zip.texts['talk/talk.gl']) && /originalPath:"?\.\.\/exp\/b\.png/.test(zip.texts['talk/other.gl']), zip && zip.texts['talk/talk.gl']);
check('…and still no full path', zip && !/\/home\/me/.test(Object.values(zip.texts).join('\n')));
await page.click('[data-share-close]');

const palette = await app(() => fetch('/ui/paletteSources.js').then(r => r.text()).then(t => t.includes("'Share as a zip'")));
check('Ctrl+K offers Share as a zip', palette);

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
