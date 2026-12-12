// Elements written by their type alone (.text … as .element.text …,
// core/gl/glformat.js shortElementTypes): a talk written so opens, and
// the source view finds and colours its elements as the long form's.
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
    window.pywebview = { api: {
        get_recent_projects: () => ok({ projects: [] }),
        get_inspector_settings: () => ok({ settings: null }),
        save_inspector_settings: () => ok(),
        list_project_fonts: () => ok({ fonts: [] }),
        list_system_fonts: () => ok({ families: [] }),
        save_project_data: () => ok(),
        save_text_file: () => ok(),
        load_text_file: () => Promise.resolve({ success: false }),
    } };
});
await page.goto(`${BASE_URL}/index.html`);
const TEXT = '.project {Short} version:2 width:1920 height:1080 grid:20 nextid:20\n.slide {One} id:1\n.shape id:2 x:100 y:100 width:400 height:300 bg:#e0f2fe\n.text id:3 x:600 y:100 width:800 height:200\n\tHello\n';
const r = await app(async (text) => {
    await (await import('/ui/project.js')).openSampleProject();
    const { state, applyProjectData } = await import('/core/state.js');
    const { parseGl } = await import('/core/gl/glformat.js');
    applyProjectData(parseGl(text));
    (await import('/tests/e2e/editor-api.js')).selectSlide(0);
    const nav = await import('/editor/inspector/glNavigation.js');
    return {
        types: state.slides[0].elements.map(e => e.type),
        content: state.slides[0].elements[1].content,
        line: nav.findGlTargetLine(text, { elementId: 3 }),
        at: nav.findTargetAtLine(text, 3),
        drawn: Boolean(document.querySelector('#slide-canvas [data-element-id="3"]')),
    };
}, TEXT);
check('a talk in the short form opens: a shape and a text, drawn', JSON.stringify(r.types) === '["shape","text"]' && r.content === 'Hello' && r.drawn, r);
check('Go to Gluon file finds the .text line', r.line === 3, r.line);
check('…and the line under the cursor is that object', r.at && String(r.at.elementId) === '3', r.at);

const colour = await app(async () => {
    const m = await import('/editor/inspector/index.js');
    if (!m.isGlInspectorOpen()) m.toggleGlInspector();
    await new Promise(res => setTimeout(res, 300));
    const cm = document.querySelector('.gl-code-editor .CodeMirror').CodeMirror;
    cm.setValue('.slide {One} id:1\n.text id:3 x:0\n\tHello');
    return cm.getTokenTypeAt({ line: 1, ch: 2 });
});
check('the source view colours .text as an element directive', /directive-element/.test(colour || ''), colour);

// a file of a newer edition: refused, saying to update (nothing half read)
const refused = await app(async () => {
    const said = [];
    window.alert = (m) => said.push(String(m));
    const { state } = await import('/core/state.js');
    const before = state.projectName;
    await (await import('/ui/project.js')).openProjectByPath('/home/me/new/talk.gl', '.project {From the future} glversion:9 width:1920 height:1080\n.slide {A} id:1\n.text id:2 x:0 y:0 width:10 height:10\n\tHi\n');
    return { said, name: state.projectName, before };
});
check('a file written by a newer GluonSlides: refused, with a message saying to update', refused.said.length === 1 && /newer GluonSlides.*update/i.test(refused.said[0]) && refused.name !== 'From the future', refused);

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
