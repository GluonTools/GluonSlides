// Zooming into the slide (editor/zoom.js): Ctrl + wheel around the pointer, the
// keys (Ctrl + = / - / 0), the control, the workspace scrolling when zoomed,
// Space + drag and the middle button moving around, objects dragged and selected
// at any zoom, the window's own zoom never taking Ctrl + wheel, another slide size
// fitting again, a page not zoomed.
import { launchBrowser, BASE_URL, OUT_DIR } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
await page.addInitScript(() => {
    const ok = (o = {}) => Promise.resolve({ success: true, ...o });
    window.pywebview = { api: {
        get_recent_projects: () => ok({ projects: [] }), add_recent_project: () => ok(),
        get_inspector_settings: () => ok({ settings: null }), save_inspector_settings: () => ok(),
        save_project_data: () => ok(), load_text_file: () => Promise.resolve({ success: false }), save_text_file: () => ok(),
        create_project: (n) => ok({ path: `/p/${n}.gl`, folder: '/p' }),
    } };
});
await page.goto(`${BASE_URL}/index.html`);
await page.waitForTimeout(400);
await page.evaluate(async () => {
    await (await import('/ui/project.js')).createProject('Z');
    const { state, allocateElementId } = await import('/tests/e2e/page-api.js');
    const mk = (x, y) => ({ id: allocateElementId(), type: 'shape', x, y, width: 40, height: 40, bg: '#38f', borderCol: '#000', borderWidth: 0, borderStyle: 'solid' });
    state.slides[0].elements.push(mk(900, 500), mk(950, 500), mk(100, 100));
    (await import('/editor/editor.js')).renderEditor();
});
await page.waitForTimeout(200);

const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + x : ''}`);
const view = () => page.evaluate(() => {
    const ws = document.getElementById('workspace-area');
    const r = document.getElementById('slide-canvas').getBoundingClientRect();
    return { s: r.width / 1920, left: r.left, top: r.top, zoomed: ws.classList.contains('zoomed'), scrollW: ws.scrollWidth, clientW: ws.clientWidth,
        scrollL: ws.scrollLeft, scrollT: ws.scrollTop, label: document.querySelector('#zoom-control [data-zoom="fit"]').textContent,
        control: getComputedStyle(document.getElementById('zoom-control')).display !== 'none' };
});
const toClient = async (x, y) => { const v = await view(); return [v.left + x * v.s, v.top + y * v.s]; };
const toSlide = async (cx, cy) => { const v = await view(); return [(cx - v.left) / v.s, (cy - v.top) / v.s]; };
const els = () => page.evaluate(async () => (await import('/tests/e2e/page-api.js')).state.slides[0].elements.map(e => [e.x, e.y]));

const fitted = await view();
check('fitted at first: 100 %, the control shown, nothing to scroll', fitted.label === '100 %' && fitted.control && !fitted.zoomed && fitted.scrollW <= fitted.clientW, JSON.stringify(fitted));

// Ctrl + wheel over the two close squares: zoomed around the pointer
const [px, py] = await toClient(945, 520);
await page.mouse.move(px, py);
await page.keyboard.down('Control');
for (let i = 0; i < 5; i++) { await page.mouse.wheel(0, -100); await page.waitForTimeout(30); }
await page.keyboard.up('Control');
await page.waitForTimeout(150);
const zoomed = await view();
const [sx, sy] = await toSlide(px, py);
check('Ctrl + wheel zooms in', zoomed.s > fitted.s * 2 && parseInt(zoomed.label, 10) > 200, `${fitted.s} -> ${zoomed.s} (${zoomed.label})`);
// (while the slide is still shorter than the view it stays centred that way: a few units of drift then)
check('…around the pointer: the same point of the slide under it', Math.abs(sx - 945) < 3 && Math.abs(sy - 520) < 12, `${sx.toFixed(1)}, ${sy.toFixed(1)}`);
check('…the workspace scrolls', zoomed.zoomed && zoomed.scrollW > zoomed.clientW && zoomed.scrollL > 0, JSON.stringify(zoomed));
check('the window\'s own zoom untouched', await page.evaluate(() => window.visualViewport ? window.visualViewport.scale === 1 : true));
await page.screenshot({ path: `${OUT_DIR}/zoom-in.png` });

// editing at that zoom: a drag moves by the slide's distance, a click selects
const [ax, ay] = await toClient(970, 520);
await page.mouse.move(ax, ay);
await page.keyboard.down('Alt'); // (placed freely: no grid, no guides)
await page.mouse.down();
await page.mouse.move(ax + 40 * zoomed.s, ay + 20 * zoomed.s, { steps: 5 });
await page.mouse.up();
await page.keyboard.up('Alt');
await page.waitForTimeout(150);
const moved = (await els())[1];
check('zoomed, a drag moves the object by the slide\'s distance (not the screen\'s)', Math.abs(moved[0] - 990) <= 1 && Math.abs(moved[1] - 520) <= 1, JSON.stringify(moved));
const [bx, by] = await toClient(920, 520);
await page.mouse.click(bx, by);
await page.waitForTimeout(100);
check('…a click selects the one under it', JSON.stringify(await page.evaluate(async () => (await import('/tests/e2e/page-api.js')).getSelectedElementIndices())) === '[0]');
const handle = await page.evaluate(() => { const h = document.querySelector('#slide-canvas .resize-handle, #slide-canvas [class*="handle"]'); return h ? h.getBoundingClientRect().width : null; });
check('…its handles keep their size on screen', handle === null || (handle > 6 && handle < 20), String(handle));

// Space + drag and the middle button move around
await page.mouse.click(5, 5); // (focus on the page, nothing typed into)
const before = await view();
const mid = await page.evaluate(() => { const r = document.getElementById('workspace-area').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
await page.keyboard.down('Space');
await page.mouse.move(mid[0], mid[1]);
await page.mouse.down();
await page.mouse.move(mid[0] + 120, mid[1] + 80, { steps: 4 });
await page.mouse.up();
await page.keyboard.up('Space');
await page.waitForTimeout(100);
const panned = await view();
check('Space + drag moves the view (nothing moved on the slide)', Math.abs((before.scrollL - panned.scrollL) - 120) < 3 && Math.abs((before.scrollT - panned.scrollT) - 80) < 3
    && JSON.stringify(await els()) === JSON.stringify([[900, 500], [990, 520], [100, 100]]), `${before.scrollL},${before.scrollT} -> ${panned.scrollL},${panned.scrollT}`);
await page.mouse.move(mid[0], mid[1]);
await page.mouse.down({ button: 'middle' });
await page.mouse.move(mid[0] - 60, mid[1] - 40, { steps: 4 });
await page.mouse.up({ button: 'middle' });
await page.waitForTimeout(100);
const middle = await view();
check('…the middle button too', Math.abs((middle.scrollL - panned.scrollL) - 60) < 3 && Math.abs((middle.scrollT - panned.scrollT) - 40) < 3, `${panned.scrollL} -> ${middle.scrollL}`);

// the keys and the control
await page.keyboard.press('Control+0');
await page.waitForTimeout(100);
const back = await view();
check('Ctrl + 0 fits again: 100 %, nothing to scroll', back.label === '100 %' && !back.zoomed && Math.abs(back.s - fitted.s) < 1e-6 && !(await page.$('#workspace-area .zoom-sizer')));
await page.keyboard.press('Control+Equal');
await page.waitForTimeout(100);
check('Ctrl + = zooms in a step', (await view()).label === '125 %', (await view()).label);
await page.keyboard.press('Control+Minus');
await page.keyboard.press('Control+Minus');
await page.waitForTimeout(100);
check('Ctrl + - zooms out (under 100 % too)', (await view()).label === '80 %', (await view()).label);
await page.click('#zoom-control [data-zoom="in"]');
await page.click('#zoom-control [data-zoom="in"]');
check('the control\'s + zooms in', (await view()).label === '125 %', (await view()).label);
await page.click('#zoom-control [data-zoom="fit"]');
check('…and its % fits', (await view()).label === '100 %');

// Ctrl + wheel elsewhere: no zoom of the slide, and never the window's
const panel = await page.$('.properties-sidebar');
const pb = await panel.boundingBox();
const prevented = await page.evaluate(([x, y]) => {
    const ev = new WheelEvent('wheel', { deltaY: -100, ctrlKey: true, clientX: x, clientY: y, bubbles: true, cancelable: true });
    document.elementFromPoint(x, y).dispatchEvent(ev);
    return ev.defaultPrevented;
}, [pb.x + pb.width / 2, pb.y + 200]);
check('Ctrl + wheel over the panel: the window not zoomed, the slide neither', prevented && (await view()).label === '100 %');

// another slide size fits again; a page has no zoom
await page.keyboard.press('Control+Equal');
await page.evaluate(async () => {
    const { state } = await import('/tests/e2e/page-api.js');
    state.slideWidth = 1280; state.slideHeight = 960;
    (await import('/editor/editor.js')).renderEditor();
});
await page.waitForTimeout(100);
check('another slide size: fitted again', (await view()).label === '100 %');
await page.evaluate(async () => {
    const { state } = await import('/tests/e2e/page-api.js');
    state.slideWidth = 1920; state.slideHeight = 1080;
    (await import('/editor/editor.js')).renderEditor();
});
await page.evaluate(async () => (await import('/ui/project.js')).createProject('P', 'page'));
await page.waitForTimeout(400);
check('a page: no zoom control (it fits its width and scrolls)', await page.evaluate(() => document.body.dataset.docType) !== 'page' || !(await view()).control);

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
