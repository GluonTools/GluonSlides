// Theme libraries (core/theme.js): a library (.import {theme.gl}) holds a
// palette, style defaults and named styles shared by several files (a
// page and a deck); the project's own win, are the only ones written in
// its file, and a library's style edited in the app is saved in the
// library.
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('dialog', d => { errors.push('dialog: ' + d.message()); d.dismiss(); });
await page.addInitScript(() => {
    const files = {
        '/p/Site/theme.gl': '.palette primary:#112233 accent:#445566\n.defaults.text fontFamily:"Georgia" fontColor:@primary\n.style.text {title} fontSize:64 fontColor:@accent\n',
        '/p/Site/a.gl': '.project {A} type:page width:1200\n.import {theme.gl}\n.palette accent:#ff0000\n.page {A} id:1\n.element.text id:2 x:0 y:0 width:600 height:100 style:title\n\tHello\n.element.text id:3 x:0 y:200 width:600 height:100\n\tPlain\n',
        '/p/Site/b.gl': '.project {B}\n.import {theme.gl}\n.slide {One} id:1\n.element.text id:2 x:0 y:0 width:600 height:100 style:title\n\tTitle\n',
    };
    window.__files = files;
    const ok = (o = {}) => Promise.resolve({ success: true, ...o });
    window.pywebview = { api: {
        get_recent_projects: () => ok({ projects: [] }), add_recent_project: () => ok(),
        get_inspector_settings: () => ok({ settings: null }), save_inspector_settings: () => ok(),
        save_project_data: (p, c) => { files[p] = c; return ok(); },
        load_project_at: (p) => files[p] ? ok({ path: p, content: files[p] }) : Promise.resolve({ success: false, error: 'nf' }),
        save_text_file: (d, n, c) => { files[`${d}/${n}`] = c; return ok(); },
        load_text_file: (d, n) => files[`${d}/${n}`] !== undefined ? ok({ content: files[`${d}/${n}`] }) : Promise.resolve({ success: false, error: 'File not found' }),
        list_project_fonts: () => ok({ fonts: [] }), list_system_fonts: () => ok({ families: [] }),
    } };
});
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + x : ''}`);
await page.goto(`${BASE_URL}/index.html`);
await page.waitForTimeout(400);

const open = (path) => page.evaluate(async (p) => { await (await import('/ui/project.js')).openProjectByPath(p); }, path);
const look = () => page.evaluate(async () => {
    const { palette } = await import('/core/colors.js');
    const D = await import('/core/defaults.js');
    const { state, serializeProject } = await import('/tests/e2e/page-api.js');
    const nodes = [...document.querySelectorAll('#slide-canvas .canvas-element')];
    const textStyle = (n) => { const t = n.querySelector('.text-content, .canvas-text, [class*="text"]') || n; const cs = getComputedStyle(t); return [cs.fontSize, cs.color, cs.fontFamily]; };
    return {
        type: state.docType,
        palette: Object.fromEntries(palette().map(c => [c.name, c.color])),
        textDefault: D.projectStyle('text'),
        title: D.getStyle('text', 'title'),
        names: D.styleNames('text'),
        drawn: nodes.map(textStyle),
        gl: serializeProject(),
    };
});

// ---------- a page importing the theme ----------
await open('/p/Site/a.gl');
await page.waitForTimeout(500);
let a = await look();
check('the library: parsed (palette, defaults, styles allowed in a library)', a.type === 'page' && a.title && a.title.fontSize === 64, JSON.stringify(a.title));
check('palette: the library\'s colours, the project\'s own winning by name', a.palette.primary === '#112233' && a.palette.accent === '#ff0000', JSON.stringify(a.palette));
check('defaults and named styles from the library', a.textDefault.fontFamily === 'Georgia' && a.names.includes('title'), JSON.stringify([a.textDefault, a.names]));
check('drawn with them: the title 64px in the project\'s accent; plain text in the theme\'s font and primary',
    a.drawn[0][0] === '64px' && a.drawn[0][1] === 'rgb(255, 0, 0)' && /Georgia/.test(a.drawn[1][2]) && a.drawn[1][1] === 'rgb(17, 34, 51)', JSON.stringify(a.drawn));
const lines = a.gl.split('\n').filter(l => l.startsWith('.palette') || l.startsWith('.style') || l.startsWith('.defaults') || l.startsWith('.import'));
check('its file writes its own only (and the import)', JSON.stringify(lines) === JSON.stringify(['.import {theme.gl}', '.palette accent:#ff0000']), JSON.stringify(lines));

// a library's style: not renamed or deleted from the project; edited, saved in the library
const kept = await page.evaluate(async () => {
    const D = await import('/core/defaults.js');
    D.deleteStyle('text', 'title');
    return [D.renameStyle('text', 'title', 'heading'), Boolean(D.getStyle('text', 'title'))];
});
check('a library\'s style is not deleted or renamed from a project', JSON.stringify(kept) === '[false,true]', JSON.stringify(kept));
await page.evaluate(async () => {
    const D = await import('/core/defaults.js');
    D.setStyleValue('text', 'title', 'fontSize', 70);
    const m = await import('/tests/e2e/page-api.js');
    m.commit();
    await m.flushPendingSave();
});
const files = await page.evaluate(() => ({ ...window.__files }));
check('edited, the library\'s style is saved in the library (its palette and defaults kept)',
    /\.style\.text \{title\} fontSize:70/.test(files['/p/Site/theme.gl']) && /^\.palette primary:#112233 accent:#445566$/m.test(files['/p/Site/theme.gl']) && /^\.defaults\.text /m.test(files['/p/Site/theme.gl']),
    files['/p/Site/theme.gl']);
check('…and not in the project file', !/\.style/.test(files['/p/Site/a.gl'] || ''), (files['/p/Site/a.gl'] || '').split('\n').filter(l => l.startsWith('.')).join(' | '));

// ---------- a deck importing the same theme ----------
await open('/p/Site/b.gl');
await page.waitForTimeout(500);
const b = await look();
check('another file (slides) shares the theme, with the edit', b.type === 'slides' && b.title && b.title.fontSize === 70 && b.palette.accent === '#445566', JSON.stringify([b.title, b.palette]));
check('the page\'s own colour doesn\'t reach the deck', b.drawn[0][1] === 'rgb(68, 85, 102)', JSON.stringify(b.drawn));

// ---------- the library's own lines ----------
const bad = await page.evaluate(async () => {
    const { parseGlLibrary } = await import('/core/gl/glformat.js');
    try { parseGlLibrary('.slide {X} id:1\n'); return 'parsed'; } catch (e) { return e.message; }
});
check('a library refuses a slide, naming what it can hold', /\.palette, \.markdown, \.defaults, \.style/.test(bad), bad);
const round = await page.evaluate(async () => {
    const { parseGlLibrary, serializeGlLibrary } = await import('/core/gl/glformat.js');
    const lib = parseGlLibrary('.palette a:#010203\n.defaults.shape bg:@a\n.style.text {t} fontSize:12\n');
    return serializeGlLibrary(lib);
});
check('a theme library writes back what it read', /^\.palette a:#010203$/m.test(round) && /^\.defaults\.shape bg:@a$/m.test(round) && /^\.style\.text \{t\} fontSize:12$/m.test(round), round);

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
