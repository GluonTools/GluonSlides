// The start screen's housekeeping (ui/homeManage.js): a recent project forgotten
// (its files stay) or its folder moved to the Trash after "are you sure?"; the downloaded
// components with the space each takes, each removable.
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + x : ''}`);
const errors = [];
const OUT_DIR = process.env.OUT_DIR || '/tmp';

const page = await browser.newPage({ viewport: { width: 1300, height: 900 } });
page.on('pageerror', e => errors.push(e.message));
await page.addInitScript(() => {
    const MB = 1024 * 1024;
    window.__calls = [];
    window.__recents = [
        { name: 'Thesis defence', path: '/home/me/talks/Thesis defence/Thesis defence.gl', type: 'slides' },
        { name: 'Lab meeting', path: '/home/me/talks/Lab meeting/Lab meeting.gl', type: 'slides' },
        { name: 'In documents', path: '/home/me/Documents/talk.gl', type: 'slides' },
    ];
    window.__extras = [
        { id: 'pymupdf', label: 'PDF import', detail: 'PyMuPDF', bytes: 65 * MB },
        { id: 'equations', label: 'Equations reader', detail: 'ONNX', bytes: 244 * MB },
        { id: 'translate-model:en_fr', label: 'Translation English → French', detail: 'model', bytes: 100 * MB },
    ];
    const ok = (o = {}) => Promise.resolve({ success: true, ...o });
    const drop = (p) => { window.__recents = window.__recents.filter(r => r.path !== p); };
    window.pywebview = { api: {
        get_startup_file: () => ok({ path: null }),
        get_recent_projects: () => ok({ projects: window.__recents.slice() }), add_recent_project: () => ok(),
        forget_recent_project: (p) => { window.__calls.push(['forget', p]); drop(p); return ok(); },
        project_delete_info: (p) => p.includes('Documents')
            ? ok({ success: false, error: 'The project is in /home/me/Documents, which is not the project\'s own folder: delete its file yourself.' })
            : ok({ folder: p.replace(/\/[^/]+$/, ''), files: 12, bytes: 3 * MB }),
        delete_project: (p) => { window.__calls.push(['delete', p]); drop(p); return ok(); },
        extras_usage: () => ok({ items: window.__extras.slice(), total: window.__extras.reduce((a, i) => a + i.bytes, 0) }),
        remove_extra: (id) => { window.__calls.push(['remove', id]); window.__extras = window.__extras.filter(i => i.id !== id); return ok(); },
        get_inspector_settings: () => ok({ settings: null }), save_inspector_settings: () => ok(),
        get_ui_prefs: () => ok({ prefs: {} }), set_ui_pref: () => ok(),
    } };
    window.dispatchEvent(new Event('pywebviewready'));
});
await page.goto(`${BASE_URL}/index.html`);
await page.waitForTimeout(900);

const names = () => page.$$eval('#project-list .project-item-name', ls => ls.map(l => l.textContent));
const calls = () => page.evaluate(() => window.__calls.splice(0));
const more = (name) => page.click(`#project-list .project-item:has-text("${name}") .project-item-more`);
const choose = async (label) => { await page.click(`#choice-modal button:text-is("${label}")`); await page.waitForTimeout(250); };

check('each recent has a ⋯ button', (await page.$$('#project-list .project-item-more')).length === 3);
check('the Import button shows the badges of the formats it imports', JSON.stringify(await page.$$eval('.import-talk-btn .format-icon', ss => ss.map(s => s.getAttribute('aria-label'))))
    === '["Beamer","Slidev","Quarkdown","PowerPoint","Keynote","PDF"]');

// forgotten: leaves the list, nothing deleted
await more('Lab meeting');
check('⋯ asks: forget or delete', await page.isVisible('#choice-modal') && (await page.textContent('#choice-modal')).includes('Forget'));
check('…a dialog, its primary button focused', await page.evaluate(() => document.querySelector('#choice-modal [role=dialog]') && document.activeElement?.textContent === 'Forget'));
await page.keyboard.press('Tab');
check('…Tab stays in it', await page.evaluate(() => !!document.activeElement?.closest('#choice-modal')));
check('the ⋯ and × buttons have names', await page.$eval('#project-list .project-item-more', b => b.getAttribute('aria-label')) === 'Forget or delete “Thesis defence”');
await choose('Forget');
check('forgotten: gone from the recents', JSON.stringify(await names()) === '["Thesis defence","In documents"]', JSON.stringify(await names()));
check('…and only forgotten', JSON.stringify(await calls()) === '[["forget","/home/me/talks/Lab meeting/Lab meeting.gl"]]');
check('…the editor did not open it', !(await page.isVisible('#editor-view.active')));

// deleted: asked again with its folder, files and size; Cancel keeps it
await more('Thesis defence');
await choose('Delete…');
const sure = await page.textContent('#choice-modal');
check('delete asks "are you sure?" with the folder, files and size, to the Trash', /Are you sure/.test(sure) && sure.includes('Trash') && sure.includes('/home/me/talks/Thesis defence') && sure.includes('12 files') && sure.includes('3 MB'), sure);
await page.screenshot({ path: `${OUT_DIR}/home-delete-confirm.png` });
await choose('Cancel');
check('…Cancel: nothing deleted', JSON.stringify(await calls()) === '[]' && (await names()).includes('Thesis defence'));
await more('Thesis defence');
await choose('Delete…');
await choose('Move to the Trash');
check('…Move to the Trash: deleted and gone from the list',
    JSON.stringify(await calls()) === '[["delete","/home/me/talks/Thesis defence/Thesis defence.gl"]]' && !(await names()).includes('Thesis defence'));

// a project not in its own folder: not deleted, why said, forgetting offered
await more('In documents');
await choose('Delete…');
check('a project not in its own folder: refused, why said', (await page.textContent('#choice-modal')).includes('not the project\'s own folder'));
await choose('OK');
check('…nothing done', JSON.stringify(await calls()) === '[]');

// the downloaded components: a bar each, its size, Remove (asked first)
await page.click('#storage-panel summary');
const rows = await page.$$eval('#storage-panel li', ls => ls.map(l => [l.querySelector('.storage-label').textContent, l.querySelector('.storage-size').textContent, l.querySelector('.storage-bar > div').style.width]));
check('the downloaded components listed with their sizes and bars',
    JSON.stringify(rows) === JSON.stringify([['PDF import', '65 MB', '27%'], ['Equations reader', '244 MB', '100%'], ['Translation English → French', '100 MB', '41%']]), JSON.stringify(rows));
check('…their total in the heading', (await page.textContent('#storage-panel summary')).includes('409 MB'));
await page.screenshot({ path: `${OUT_DIR}/home-storage.png` });
await page.click('#storage-panel [data-remove-extra="equations"]');
check('Remove asks first, saying what it frees', (await page.textContent('#choice-modal')).includes('frees 244 MB'));
await choose('Remove');
check('…removed and gone from the list', JSON.stringify(await calls()) === '[["remove","equations"]]'
    && !(await page.textContent('#storage-panel')).includes('Equations reader'));
check('…the panel stays open', await page.isVisible('#storage-panel li'));

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
