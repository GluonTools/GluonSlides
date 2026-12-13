// The built-in Powered by macro (core/builtinMacros.js): in every project's
// Macros menu, never written to the project's files; placed with its link
// to the repository; its pictures in the light or dark version by the
// background behind it (core/backdrop.js: tone auto / light / dark), on the
// canvas and in the exported file; a project's own macro of that name wins.
import { launchBrowser, BASE_URL } from '../helpers.mjs';
const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error' && !m.text().includes('404')) errors.push('console: ' + m.text()); });
page.on('dialog', d => { errors.push('dialog: ' + d.message()); d.dismiss(); });
await page.addInitScript(() => {
    const files = {};
    window.__files = files;
    const ok = (o = {}) => Promise.resolve({ success: true, ...o });
    window.pywebview = { api: {
        get_recent_projects: () => ok({ projects: [] }), add_recent_project: () => ok(),
        get_inspector_settings: () => ok({ settings: null }), save_inspector_settings: () => ok(),
        create_project: (n) => ok({ path: `/p/${n}/${n}.gl`, folder: `/p/${n}` }),
        save_project_data: (p, c) => { files[p] = c; return ok(); },
        load_project_at: (p) => files[p] ? ok({ path: p, content: files[p] }) : Promise.resolve({ success: false, error: 'nf' }),
        save_text_file: (d, n, c) => { files[`${d}/${n}`] = c; return ok(); },
        load_text_file: (d, n) => files[`${d}/${n}`] !== undefined ? ok({ content: files[`${d}/${n}`] }) : Promise.resolve({ success: false, error: 'File not found' }),
        load_figure_data_uri: () => Promise.resolve({ success: false, error: 'nf' }),
    } };
});
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + x : ''}`);
const app = (fn, arg) => page.evaluate(fn, arg);
await page.goto(`${BASE_URL}/index.html`);
await page.waitForTimeout(400);

/** The canvas's pictures: their asset names (the images compared whole). */
const shown = () => app(async () => {
    const { BUILTIN_ASSETS } = await import('/core/builtinAssets.js');
    const name = (src) => Object.entries(BUILTIN_ASSETS).find(([, v]) => v === src)?.[0] || (src ? 'other' : 'none');
    return [...document.querySelectorAll('#slide-canvas img')].map(i => name(i.getAttribute('src')));
});
const render = () => app(async () => { (await import('/editor/editor.js')).renderEditor(); });

// a project, the macro in the menu
await app(async () => { await (await import('/ui/project.js')).createProject('Deck'); });
const menu = await app(async () => {
    const { ElementRegistry } = await import('/core/registry.js');
    const v = ElementRegistry.get('macro').variants.find(x => x.id === 'powered-by');
    return v ? v.preset() : null;
});
check('powered-by is in every project\'s Macros menu', menu && menu.ref === 'powered-by', JSON.stringify(menu));
check('placed with its link to the repository', menu && menu.link === 'https://github.com/agussomacal/GluonSlides');
const label = await app(async () => {
    const { getMacro } = await import('/core/macros.js');
    const t = getMacro('powered-by').children.find(c => c.name === 'label');
    const { inVersion } = await import('/core/gl/versions.js');
    const { bodySpec } = await import('/core/versionView.js');
    return ['fr', 'es'].map(lang => inVersion(t, { lang }, bodySpec('text')).content.trim());
});
check('"Powered by" in French and Spanish', label.join('|') === 'Propulsé par|Hecho con', label.join('|'));

// a new presentation: a blank slide, then Powered by in the middle of the second
const fresh = await app(async () => {
    const { state } = await import('/tests/e2e/page-api.js');
    return JSON.parse(JSON.stringify(state.slides));
});
const centred = fresh[1] && fresh[1].elements[0];
check('a new presentation: a blank first slide', fresh.length === 2 && fresh[0].elements.length === 0, String(fresh.length));
check('…and Powered by in the middle of the second, with its link', centred && centred.type === 'macro' && centred.ref === 'powered-by'
    && centred.x + centred.width / 2 === 960 && centred.y + centred.height / 2 === 540 && /GluonSlides$/.test(centred.link), JSON.stringify(centred));
const sample = await app(async () => { await (await import('/ui/project.js')).openSampleProject(); return (await import('/tests/e2e/page-api.js')).state.slides.length; });
check('the sample project: no Powered by slide', sample === 1, String(sample));
await app(async () => { await (await import('/ui/project.js')).createProject('Deck'); (await import('/tests/e2e/page-api.js')).state.slides.splice(1); });

// placed on a white slide: the light drawings
await app(async (preset) => {
    const m = await import('/tests/e2e/page-api.js');
    m.state.slides[0].elements.push({ id: m.allocateElementId(), type: 'macro', x: 1300, y: 760, ...preset });
    (await import('/editor/editor.js')).renderEditor();
}, menu);
await page.waitForTimeout(300);
let imgs = await shown();
check('on a white slide: the black-ink icon and name', imgs.join(',') === 'icon,wordmark', imgs.join(','));

// a dark shape behind it (drawn before it): the white-ink drawings
await app(async () => {
    const m = await import('/tests/e2e/page-api.js');
    m.state.slides[0].elements.unshift({ id: m.allocateElementId(), type: 'shape', kind: 'rect', x: 0, y: 0, width: 1920, height: 1080, bg: '#0f172a', borderWidth: 0 });
});
await render(); await page.waitForTimeout(200);
imgs = await shown();
check('on a dark shape: the white-ink icon and name', imgs.join(',') === 'icon-dark,wordmark-dark', imgs.join(','));

// a light box between the dark shape and it: light again (the topmost opaque fill under its centre)
await app(async () => {
    const m = await import('/tests/e2e/page-api.js');
    m.state.slides[0].elements.splice(1, 0, { id: m.allocateElementId(), type: 'text', content: '', x: 1200, y: 700, width: 700, height: 360, bg: '#fef3c7', borderWidth: 0 });
});
await render(); await page.waitForTimeout(200);
imgs = await shown();
check('a light text box over the dark shape, under it: light', imgs.join(',') === 'icon,wordmark', imgs.join(','));

// a light box ABOVE it (drawn after it) does not count
await app(async () => {
    const m = await import('/tests/e2e/page-api.js');
    const els = m.state.slides[0].elements;
    const box = els.splice(1, 1)[0];
    els.push(box);
});
await render(); await page.waitForTimeout(200);
imgs = await shown();
check('what is drawn over it does not count: dark', imgs.join(',') === 'icon-dark,wordmark-dark', imgs.join(','));

// tone said on the instance wins
await app(async () => {
    const m = await import('/tests/e2e/page-api.js');
    m.state.slides[0].elements.find(e => e.type === 'macro').tone = 'light';
});
await render(); await page.waitForTimeout(200);
imgs = await shown();
check('tone:light on the instance: light, whatever is behind', imgs.join(',') === 'icon,wordmark', imgs.join(','));

// the file: the instance with its link and tone; no definition, no library file
const gl = await app(async () => (await import('/tests/e2e/page-api.js')).serializeProject());
check('saved as an instance with its link and tone', /\n\.powered-by [^\n]*link:https:\/\/github\.com\/agussomacal\/GluonSlides/.test(gl) && /\n\.powered-by [^\n]*tone:light/.test(gl), gl.split('\n').find(l => l.startsWith('.powered-by')));
check('its definition is not written into the project', !gl.includes('.define {powered-by}') && !gl.includes('gluon:'));
await app(async () => { const m = await import('/tests/e2e/page-api.js'); m.commit(); await m.flushPendingSave(); });
const written = await app(() => Object.keys(window.__files));
check('no library file written for it', !written.some(f => f.endsWith('macros.gl')), written.join(','));

// exported: the dark drawings embedded (tone back to auto), clickable
await app(async () => {
    const m = await import('/tests/e2e/page-api.js');
    delete m.state.slides[0].elements.find(e => e.type === 'macro').tone;
});
const html = await app(async () => (await import('/export/html.js')).getExportHtmlString());
const darkIcon = await app(async () => (await import('/core/builtinAssets.js')).BUILTIN_ASSETS['icon-dark']);
const lightIcon = await app(async () => (await import('/core/builtinAssets.js')).BUILTIN_ASSETS.icon);
check('export: the dark icon embedded, not the light one', html.includes(darkIcon) && !html.includes(lightIcon));
check('export: the instance links to the repository', /data-gl-link="https:\/\/github\.com\/agussomacal\/GluonSlides"/.test(html));
check('export: no gluon: path left', !html.includes('gluon:'));

// night mode, nothing behind: dark
await app(async () => {
    const m = await import('/tests/e2e/page-api.js');
    m.state.slides[0].elements = m.state.slides[0].elements.filter(e => e.type === 'macro');
    m.state.isDarkMode = true;
});
await render(); await page.waitForTimeout(200);
imgs = await shown();
check('night mode, nothing behind it: dark', imgs.join(',') === 'icon-dark,wordmark-dark', imgs.join(','));

// a dark background on the master: dark on a light page
await app(async () => {
    const m = await import('/tests/e2e/page-api.js');
    m.state.isDarkMode = false;
    m.state.masters = [{ id: m.allocateElementId(), name: 'Default', elements: [{ id: m.allocateElementId(), type: 'shape', kind: 'rect', x: 0, y: 0, width: 1920, height: 1080, bg: '#1e3a8a', borderWidth: 0 }] }];
});
await render(); await page.waitForTimeout(200);
imgs = await shown();
check('a dark background on the master: dark', imgs.join(',') === 'icon-dark,wordmark-dark', imgs.join(','));

// read back from its text
const reread = await app(async () => {
    const m = await import('/tests/e2e/page-api.js');
    const text = m.serializeProject();
    const p = m.parseProjectContent(text);
    const inst = p.slides[0].elements.find(e => e.type === 'macro');
    return inst ? { ref: inst.ref, link: inst.link } : null;
});
check('read back: the instance and its link', reread && reread.ref === 'powered-by' && reread.link.includes('GluonSlides'), JSON.stringify(reread));

// a project's own macro of that name replaces the app's
await app(async () => {
    const m = await import('/tests/e2e/page-api.js');
    m.state.masters = [];
    m.state.macros['powered-by'] = { name: 'powered-by', width: 100, height: 50, source: 'project', children: [{ type: 'text', name: 'mine', x: 0, y: 0, width: 100, height: 50, content: 'Mine' }] };
});
await render(); await page.waitForTimeout(200);
const mine = await app(() => [...document.querySelectorAll('#slide-canvas img')].length === 0 && document.querySelector('#slide-canvas').textContent.includes('Mine'));
check('a project macro called powered-by is used instead', mine);

// a page: Powered by under it, small, when exported (on for a new page; Project settings)
await app(async () => { await (await import('/ui/project.js')).createProject('Notes', null, 'page'); });
const pageGl = await app(async () => (await import('/tests/e2e/page-api.js')).serializeProject());
check('a new page: poweredby:yes in its file', /^\.project[^\n]* poweredby:yes/m.test(pageGl), pageGl.split('\n').find(l => l.startsWith('.project')));
let pageHtml = await app(async () => (await import('/export/html.js')).getExportHtmlString());
const small = await app(async () => (await import('/core/builtinAssets.js')).BUILTIN_ASSETS['icon-small']);
check('the page exported: the footnote, linked, with the small icon', /<footer class="gl-powered-by"><a href="https:\/\/github\.com\/agussomacal\/GluonSlides"/.test(pageHtml) && pageHtml.includes(small) && !pageHtml.includes(lightIcon));
check('…"Powered by" in the reader\'s language', /data-gl-tr="\{&quot;fr&quot;:&quot;Propulsé par&quot;/.test(pageHtml));
await app(async () => (await import('/ui/projectSettings.js')).openProjectSettings('presentation'));
await page.waitForTimeout(200);
const box = await page.$('[data-project-check="poweredBy"]');
check('Project settings of a page: the Powered by box, ticked', !!box && await box.isChecked());
if (box) await box.uncheck();
await page.waitForTimeout(100);
pageHtml = await app(async () => (await import('/export/html.js')).getExportHtmlString());
check('unticked: no footnote, not in the file', !pageHtml.includes('gl-powered-by') && !(await app(async () => (await import('/tests/e2e/page-api.js')).serializeProject())).includes('poweredby'));
await page.keyboard.press('Escape');
const siteNavOn = await app(async () => {
    const { siteNav } = await import('/types/site/site.js');
    return [siteNav({ site: { items: [] }, poweredBy: true }, 'a.gl').poweredBy, siteNav({ site: { items: [] } }, 'a.gl').poweredBy];
});
check('a site passes its own to its pages', siteNavOn.join() === 'true,false', siteNavOn.join());
const withSite = await app(async () => {
    const { state } = await import('/tests/e2e/page-api.js');
    const { getExportHtmlString } = await import('/export/html.js');
    state.poweredBy = true; // the page's own on, the site's off: the site decides
    const off = await getExportHtmlString({ site: { title: 'S', sections: [], tabs: [], poweredBy: false } });
    state.poweredBy = false;
    const on = await getExportHtmlString({ site: { title: 'S', sections: [], tabs: [], poweredBy: true } });
    return [off.includes('gl-powered-by'), on.includes('gl-powered-by')];
});
check('a page exported with its site: the site\'s setting decides', withSite.join() === 'false,true', withSite.join());

// Edit definition on the built-in: a copy in the project changes, never the app's own
await app(async () => { await (await import('/ui/project.js')).createProject('Deck3'); });
await page.waitForTimeout(200);
const copied = await app(async () => {
    const s = await import('/editor-core/session.js');
    const ed = await import('/editor/editor.js');
    const { state, serializeProject } = await import('/tests/e2e/page-api.js');
    const { builtinMacro } = await import('/core/builtinMacros.js');
    s.session.currentSlideIndex = 1; ed.renderEditor();
    s.setSelectedElementIndices([0], 0);
    ed.editSelectedDefinition();
    s.activeElements().splice(0, 1); // the label deleted
    (await import('/editor-core/edits.js')).commit();
    ed.renderEditor();
    return { own: state.macros['powered-by'] && state.macros['powered-by'].children.length, app: builtinMacro('powered-by').children.length, saved: /^\.function \{powered-by\} width/m.test(serializeProject()) };
});
await page.keyboard.press('Escape');
check('Edit definition of Powered by: a copy in the project, saved with it; the app\'s own unchanged', copied.own === 2 && copied.app === 3 && copied.saved, JSON.stringify(copied));
await app(async () => { await (await import('/ui/project.js')).createProject('Deck4'); });
const freshMacro = await app(async () => (await import('/core/macros.js')).getMacro('powered-by').children.length);
check('…another project: the app\'s own', freshMacro === 3, freshMacro);
const made = await app(async () => {
    const s = await import('/editor-core/session.js');
    const { state } = await import('/tests/e2e/page-api.js');
    s.session.currentSlideIndex = 0;
    state.slides[0].elements.push({ id: 900, type: 'shape', x: 10, y: 10, width: 100, height: 100 });
    (await import('/editor/editor.js')).renderEditor();
    s.setSelectedElementIndices([state.slides[0].elements.length - 1], state.slides[0].elements.length - 1);
    return (await import('/editor/macroOps.js')).makeMacroFromSelection('powered-by');
});
check('a macro of the project named powered-by can be made (it replaces the app\'s)', made && made.success, JSON.stringify(made));

// detached: the pictures follow what is behind them again (no _tone kept)
const detached = await app(async () => {
    const { detachSelected } = await import('/editor/macroOps.js');
    const s = await import('/editor-core/session.js');
    const { state } = await import('/tests/e2e/page-api.js');
    const { builtinInstance } = await import('/core/builtinMacros.js');
    delete state.macros['powered-by'];
    state.slides[0].elements = [builtinInstance('powered-by', 1920, 1080)];
    state.slides[0].elements[0].id = 901;
    (await import('/editor/editor.js')).renderEditor();
    s.setSelectedElementIndices([0], 0);
    detachSelected();
    const keys = [];
    const walk = (els) => els.forEach(e => { keys.push(...Object.keys(e).filter(k => k.startsWith('_'))); if (e.children) walk(e.children); });
    walk(state.slides[0].elements);
    return [state.slides[0].elements[0].type, keys.join()];
});
check('detached Powered by: a group, no session keys (_tone) kept', detached[0] === 'group' && !detached[1].includes('_tone'), JSON.stringify(detached));

check('no errors', errors.length === 0, errors.join(' | '));
console.log(out.join('\n'));
await browser.close();
