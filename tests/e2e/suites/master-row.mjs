// A row on a master: its Columns (its panel) and its column handles work on
// the master being edited, not on the slide shown (elements/glue/glue.js).
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + x : ''}`);
const app = (fn, arg) => page.evaluate(fn, arg);

const GL = `.project {M} version:2 width:1920 height:1080 nextid:40
.master {Main} id:50
.row id:51 x:100 y:100 width:1600 gap:20
	.column id:52 share:50
		.text id:53
			Left
	.column id:54 share:50
		.text id:55
			Right
.slide {One} id:1 master:Main
.text id:2 x:100 y:700 width:800 height:100
	The slide's own
`;
await page.goto(`${BASE_URL}/index.html`);
await app(async (gl) => { await (await import('/ui/project.js')).openProjectByPath('/x/M/M.gl', gl); }, GL);
await page.waitForTimeout(500);
const r = await app(async () => {
    const { state, session } = await import('/tests/e2e/page-api.js');
    const { ElementRegistry } = await import('/core/registry.js');
    const { renderEditor } = await import('/tests/e2e/editor-api.js');
    session.editingMasterIndex = 0;
    renderEditor();
    const master = state.masters[0];
    const row = master.elements.find(e => e.id === 51);
    const def = ElementRegistry.get('glue');
    const handles = def.handles(row).length;
    def.actions.setColumns(null, 3, row);
    return {
        handles,
        masterCols: master.elements.filter(e => e.on === '51').length,
        slide: state.slides[0].elements.map(e => e.type),
    };
});
check('a master\'s row: its column handle shows', r.handles === 1, r.handles);
check('Columns 3 on a master\'s row: a column added on the master', r.masterCols === 3, r.masterCols);
check('…and nothing put on the slide', JSON.stringify(r.slide) === '["text"]', JSON.stringify(r.slide));

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
