// Variables written as .name = expression (core/variables.js,
// core/liveEngine.js evaluateDefinitions): values and computations,
// reactive; records ({adam: 0.91}) as dotted names, keys(), res[pick];
// .name in text (only existing variables; data.csv, \.name and unknown
// words stay text); the "did you mean res[pick]?" hint; the file round
// trip; Project settings → Variables; the exported HTML.
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + JSON.stringify(x) : ''}`);
const app = (fn, arg) => page.evaluate(fn, arg);

await page.goto(`${BASE_URL}/index.html`);
await page.waitForTimeout(300);

const GL = `.project {Defs} version:2 width:1920 height:1080
.alpha = 0.05
.method = 'Adam'
.res = {adam: 0.91, sgd: 0.85}
.cfg.lr = 0.01
.err_pct = err * 100
.best = max(res)
.names = keys(res)
.total = err
	+ alpha
.loop_a = loop_b + 1
.loop_b = loop_a
.vars legacy:3 who:Ada

.slide {S} id:1
.element.numberbox id:2 var:err value:0.012 x:100 y:900 width:400 height:70
.element.choice id:3 var:pick options:"adam, sgd" value:adam x:600 y:900 width:400 height:70
.element.text id:4 x:100 y:100 width:1700 height:80 fontSize:36
	Accuracy .res[pick][%.2f] with .method; error .err_pct[%.1f]%, best .best
.element.text id:5 x:100 y:250 width:1700 height:80 fontSize:36
	Keep data.csv, the .gl file, \\.method as written; keys: .names; $a = .alpha$
.element.shape id:6 x:"=res.pick" y:400 width:100 height:100
`;
await app(async (gl) => {
    await (await import('/ui/project.js')).openSampleProject();
    const { applyProjectData, parseProjectContent, state } = await import('/core/state.js');
    applyProjectData(parseProjectContent(gl));
    state.gridSize = 0;
    (await import('/tests/e2e/editor-api.js')).selectSlide(0);
}, GL);
await page.waitForTimeout(400);

const vars = await app(async () => {
    const V = await import('/core/variables.js');
    const { state } = await import('/core/state.js');
    const v = V.allVariables();
    return { written: state.vars, alpha: v.alpha, method: v.method, adam: v['res.adam'], lr: v['cfg.lr'], cfg: v.cfg, err_pct: v.err_pct, best: v.best, names: v.names, total: v.total, legacy: v.legacy, who: v.who, errors: V.definitionErrors() };
});
check('.alpha = 0.05, .method = \'Adam\': a number and a text', vars.alpha === 0.05 && vars.method === 'Adam', vars);
check('.res = {adam: 0.91, …}: a record, also res.adam; .cfg.lr = 0.01: cfg is a record', vars.adam === 0.91 && vars.lr === 0.01 && JSON.stringify(vars.cfg) === '{"lr":0.01}', vars);
check('computed: err_pct = err * 100 (err from the number box), best = max(res), names = keys(res)', Math.abs(vars.err_pct - 1.2) < 1e-9 && vars.best === 0.91 && JSON.stringify(vars.names) === '["adam","sgd"]', vars);
check('an expression continued on a tab-indented line', Math.abs(vars.total - 0.062) < 1e-9, vars.total);
check('the older .vars a:1 who:Ada still read (a number, a text)', vars.legacy === 3 && vars.who === 'Ada', [vars.legacy, vars.who]);
check('a cycle: flagged on both', /a cycle/.test(vars.errors.loop_a || '') && /a cycle/.test(vars.errors.loop_b || ''), vars.errors);

const text = (id) => app((id) => document.querySelector(`#slide-canvas [data-element-id="${id}"]`).textContent.replace(/\s+/g, ' ').trim(), id);
check('text: .res[pick][%.2f], .method, .err_pct[%.1f], .best', (await text(4)) === 'Accuracy 0.91 with Adam; error 1.2%, best 0.91', await text(4));
const t5 = await text(5);
check('…data.csv, an unknown .gl, \\.method stay as written; .names a list; .alpha in math', t5.startsWith('Keep data.csv, the .gl file, .method as written; keys: adam, sgd;') && t5.includes('0.05'), t5);
const unknown = await app(() => [...document.querySelectorAll('#slide-canvas [data-element-id="5"] .gl-var-unknown')].map(s => s.textContent));
check('…an unknown .word faintly marked in the editor (.gl)', JSON.stringify(unknown) === '[".gl"]', unknown);
const hint = await app(async () => (await import('/core/state.js')).state.slides[0].elements.find(e => e.id === 6)._formulaErrors);
check('x:"=res.pick": unknown, with the hint (did you mean res[pick]?)', hint && /did you mean res\[pick\]/.test(hint.x), hint);

// a choice and the number box change: the computed values and the text follow
await page.click('#slide-canvas [data-element-id="3"]', { position: { x: 3, y: 3 } });
await page.waitForTimeout(150);
await page.selectOption('#slide-canvas [data-element-id="3"] select', 'sgd');
await page.waitForTimeout(150);
await app(async () => {
    const V = await import('/core/variables.js');
    V.setLiveValue('err', 0.05);
    ({ ...await import('/core/liveEngine.js'), ...await import('/elements/plot/plot.live.js') }).liveUpdate(document.getElementById('slide-canvas'), V.allVariables());
});
await page.waitForTimeout(150);
check('sgd picked, err 0.05: the text follows (live)', (await text(4)) === 'Accuracy 0.85 with Adam; error 5.0%, best 0.91', await text(4));

// the file
const saved = await app(async () => { (await import('/core/variables.js')).resetLiveValues(); return (await import('/core/state.js')).serializeProject(); });
check('written back as .name = expression, a continuation tab-indented', saved.includes(".alpha = 0.05\n.method = 'Adam'\n.res = {adam: 0.91, sgd: 0.85}") && saved.includes('.total = err\n\t+ alpha') && saved.includes(".who = 'Ada'"), saved.split('\n').filter(l => /^(\.[a-z_.]+ =|\t\+)/.test(l)));
const again = await app(async (s) => (await import('/core/state.js')).parseProjectContent(s).vars, saved);
check('…read back the same', again.alpha === 0.05 && again.err_pct === 'err * 100' && again.total === 'err\n+ alpha', again);

// Project settings → Variables
await app(async () => (await import('/ui/projectSettings.js')).openProjectSettings('variables'));
await page.waitForTimeout(200);
const rows = await app(() => [...document.querySelectorAll('.var-row')].map(r => `${r.querySelector('[data-var-rename]').value} = ${r.querySelector('[data-var-value]').value} | ${r.querySelector('.var-now').textContent.trim()}`));
check('Variables: rows name = expression, with the value now or the error', rows.includes('err_pct = err * 100 | = 1.2') && rows.some(r => r.startsWith('loop_a = loop_b + 1 | a cycle')), rows);
const setRow = async (name, value) => {
    await page.fill(`.var-row[data-var-name="${name}"] [data-var-value]`, value);
    await page.press(`.var-row[data-var-name="${name}"] [data-var-value]`, 'Tab');
    await page.waitForTimeout(150);
    return app(async (n) => (await import('/core/state.js')).state.vars[n], name);
};
check('typing plain words: a text, quoted for you (Adam -> \'Adam\')', (await setRow('method', 'SGD')) === "'SGD'");
check('typing a computation: kept (err * 2)', (await setRow('alpha', 'err * 2')) === 'err * 2');
check('typing a number: a number', (await setRow('alpha', '0.1')) === 0.1);
await app(() => document.querySelector('[data-settings-action="close"]')?.click());

// the exported HTML: a computed variable follows the number box there
const html = await app(async () => (await import('/export/html.js')).getExportHtmlString({ localAssets: true }));
const exp = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const expErrors = [];
exp.on('pageerror', x => expErrors.push(x.message));
await exp.goto(`${BASE_URL}/index.html`);
await exp.setContent(html);
await exp.waitForTimeout(300);
const expText = () => exp.evaluate(() => [...document.querySelectorAll('.slide.active .el')].map(n => n.textContent.replace(/\s+/g, ' ').trim()).find(t => t.startsWith('Accuracy')));
check('export: the text at the start', (await expText()) === 'Accuracy 0.91 with SGD; error 1.2%, best 0.91', await expText());
await exp.fill('.slide.active [data-glinput="err"]', '0.2');
await exp.press('.slide.active [data-glinput="err"]', 'Enter');
await exp.selectOption('.slide.active [data-glinput="pick"]', 'sgd');
await exp.waitForTimeout(150);
check('export: err and pick changed: err_pct computed again, res[pick] follows', (await expText()) === 'Accuracy 0.85 with SGD; error 20.0%, best 0.91', await expText());
check('export: no page errors', expErrors.length === 0, expErrors);
await exp.close();

// the scanner itself
const scan = await app(async () => {
    const V = await import('/core/variables.js');
    const seen = [];
    V.replaceDotVariables('a .x.y[pick].z[%.2f] b .w. c (.v) e.g. .5 www.site.org', (n, f) => { seen.push(`${n}|${f}`); return null; });
    return { seen, open: ['type .na', 'e.g.', '(.', 'x.y'].map(t => Boolean(V.OPEN_DOT_RE.exec(t))) };
});
check('the scanner: a path with picks and a format; a trailing dot not part of it; not after letters or before digits', JSON.stringify(scan.seen) === '["x.y[pick].z|%.2f","w|","v|"]', scan.seen);
check('suggestions after an isolated dot only', JSON.stringify(scan.open) === '[true,false,true,false]', scan.open);

check('no page errors', errors.length === 0, errors);
console.log(out.join('\n'));
await browser.close();
