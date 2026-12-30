// The source view's right-click menu (editor/inspector/index.js fileMenu,
// pathAt.js): on a file path, Open it (a file of the project only) and
// Open its folder; anywhere, the folder of the file shown.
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
    window.__opened = [];
    window.pywebview = { api: {
        open_project_file: (folder, rel) => { window.__opened.push(`file ${rel}`); return ok(); },
        open_containing_folder: (folder, path) => { window.__opened.push(`folder ${path}`); return ok(); },
        load_figure_data_uri: () => ok({ data_uri: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' }),
        refresh_linked_figures: () => ok({ updated: [] }),
        get_recent_projects: () => ok({ projects: [] }),
        get_inspector_settings: () => ok({ settings: null }),
        save_inspector_settings: () => ok(),
        list_project_fonts: () => ok({ fonts: [] }),
        list_system_fonts: () => ok({ families: [] }),
        list_project_files: () => ok({ files: [] }),
        save_project_data: () => ok(),
        save_text_file: () => ok(),
        load_text_file: () => Promise.resolve({ success: false }),
    } };
});
await page.goto(`${BASE_URL}/index.html`);
await app(async () => {
    await (await import('/ui/project.js')).openSampleProject();
    const { state } = await import('/tests/e2e/page-api.js');
    state.projectFolder = '/home/me/talk';
    state.projectPath = '/home/me/talk/talk.gl';
    state.slides = [{ id: 1, title: 'One', elements: [
        { type: 'figure', id: 2, x: 100, y: 100, width: 400, height: 300, filePath: 'figures/plot.png', originalPath: '/home/me/exp/plot.png', sync: 'yes' },
    ] }];
    state.nextId = 10;
    (await import('/tests/e2e/editor-api.js')).selectSlide(0);
    const m = await import('/editor/inspector/index.js');
    if (!m.isGlInspectorOpen()) m.toggleGlInspector();
});
await page.waitForTimeout(400);

/** Right-clicks the source view on `word` of the first line holding it; the menu's labels. */
const rightClick = async (word) => {
    const at = await app((w) => {
        const cm = document.querySelector('.gl-code-editor .CodeMirror').CodeMirror;
        for (let line = 0; line < cm.lineCount(); line++) {
            const ch = cm.getLine(line).indexOf(w);
            if (ch < 0) continue;
            cm.scrollIntoView({ line, ch }, 100);
            const c = cm.charCoords({ line, ch: ch + 2 }, 'window');
            return { x: c.left + 1, y: (c.top + c.bottom) / 2 };
        }
        return null;
    }, word);
    if (!at) return { at, items: [] };
    await page.mouse.click(at.x, at.y, { button: 'right' });
    await page.waitForTimeout(150);
    const items = await app(() => [...document.querySelectorAll('#gl-context-menu button')].filter(b => b.offsetParent).map(b => b.textContent.trim()));
    return { at, items };
};
const pick = async (label) => {
    await app((l) => [...document.querySelectorAll('#gl-context-menu button')].find(b => b.textContent.includes(l)).click(), label);
    await page.waitForTimeout(100);
    return app(() => window.__opened.splice(0));
};

let r = await rightClick('figures/plot.png');
check('right-click on a file of the project: Open it, Open its folder, and the .gl\'s folder', r.items.some(t => t.includes('Open figures/plot.png')) && r.items.some(t => t.includes('folder of figures/plot.png')) && r.items.some(t => t.includes('talk.gl')), r);
check('…Open: the file, through the project', JSON.stringify(await pick('Open figures/plot.png')) === '["file figures/plot.png"]');
await rightClick('figures/plot.png');
check('…Open its folder', JSON.stringify(await pick('folder of figures/plot.png')) === '["folder figures/plot.png"]');

r = await rightClick('/home/me/exp/plot.png');
check('on an original outside the project: its folder only, never the file (a shared file may name anything)', r.items.some(t => t.includes('folder of /home/me/exp/plot.png')) && !r.items.some(t => t.startsWith('↗')), r);
check('…its folder opened', JSON.stringify(await pick('folder of /home/me/exp/plot.png')) === '["folder /home/me/exp/plot.png"]');

r = await rightClick('.slide');
check('elsewhere: help on the line, then only the .gl file\'s folder', r.items.length === 2 && /Help: \.slide/.test(r.items[0]) && r.items[1].includes('talk.gl'), r);
check('…the project folder opened', JSON.stringify(await pick('talk.gl')) === '["folder ."]');

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
