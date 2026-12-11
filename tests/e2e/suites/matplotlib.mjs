// Plots written with matplotlib and numpy (elements/plot/plot.mpl.js, lang:matplotlib):
// the calls become layers, numpy arrays compute element-wise, the draws are
// the same each time, unsupported things and unsafe names are said with their
// line; the plot draws on the canvas (title, legend), follows a slider, has a
// script editor in its panel, keeps its text in the .gl, and works in the
// exported HTML.
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + JSON.stringify(x) : ''}`);
const app = (fn, arg) => page.evaluate(fn, arg);

await page.goto(`${BASE_URL}/index.html`);
await page.waitForTimeout(300);

// ---------- the reader ----------
const SCRIPT = `import numpy as np
import matplotlib.pyplot as plt

x = np.linspace(-5, 5, num=400)
fig, ax = plt.subplots()
ax.hist(np.random.normal(mu, 1, 2000), bins=40, density=True, alpha=0.4, label='samples')
ax.plot(x, np.exp(-(x - mu)**2 / 2) / np.sqrt(2*np.pi), 'C0', lw=2, label=r'$\\mathcal{N}(\\mu, 1)$')
ax.axvline(mu, ls='--', color='k')
for k in range(2):
    ax.plot(x, 0.1 * np.sin(x + k), label=f'k = {k}')
ax.fill_between(x, 0, np.exp(-x**2), where=np.abs(x) < 1, alpha=0.2)
ax.set_xlabel('$x$'); ax.set_xlim(-5, 5)
ax.legend()
plt.title(f"mu = {mu:.2f}")`;
const reader = await app(async (script) => {
    const M = await import('/elements/plot/plot.mpl.js');
    const run = (code, vars = {}) => { try { const r = M.runMatplotlib(code, vars); return { kinds: r.layers.map(l => l.kind), settings: r.settings, layers: r.layers }; } catch (e) { return { error: `line ${e.line}: ${e.message}` }; } };
    const a = run(script, { mu: 0.5 });
    const b = run(script, { mu: 0.5 });
    const c = run(script, { mu: 1.5 });
    const meanOf = (r) => { const v = r.layers[0].table.rows.map(q => q[0]); return v.reduce((s, q) => s + q, 0) / v.length; };
    return {
        kinds: a.kinds, settings: a.settings,
        curveAt: a.layers[1].table.rows[200], same: JSON.stringify(a.layers[0].table.rows) === JSON.stringify(b.layers[0].table.rows),
        shift: meanOf(c) - meanOf(a), colours: [a.layers[1].color, a.layers[3].color, a.layers[2].color],
        filled: a.layers[5].table.rows.filter(q => Number.isFinite(q[1])).length,
        grid: run('X, Y = np.meshgrid(np.linspace(-2, 2, 50), np.linspace(-1, 1, 30))\nZ = np.exp(-(X**2 + Y**2))\nplt.pcolormesh(X, Y, Z, cmap="magma")\nplt.colorbar()\nplt.contour(X, Y, Z, levels=[0.5])\nplt.quiver(X[::5, ::5], Y[::5, ::5], -Y[::5, ::5], X[::5, ::5])'),
        fillKw: run('plt.fill_between([1, 6], [0.2, 0.2], color="r", alpha=0.5)'),
        misc: run('d = [1, 2, 3]\nsq = [v**2 for v in d if v > 1]\nplt.bar(["A", "B"], sq, color="tab:orange")\nplt.scatter(np.arange(5), np.arange(5)**2, s=36, c="r")\nplt.errorbar([1, 2], [3, 4], yerr=[0.1, 0.2], fmt="o")\nplt.yscale("log"); plt.axis("off"); plt.grid(True)'),
        errors: [
            run('plt.plot(x)'), run('y = np.foo(3)'), run('plt.twinx()'), run('for i in range(3):\nplt.plot([1, 2])'),
            run('__import__("os")'), run('a = ().__class__'), run('np.constructor("return 1")()'), run('import os'),
            run('np.linspace(0, 1, nums=3)'), run('while True:\n    pass'),
        ].map(r => r.error),
    };
}, SCRIPT);
check('calls become layers, in order', JSON.stringify(reader.kinds) === '["hist","line","vline","line","line","fill"]', reader.kinds);
check('settings: label, x range, legend, title with an f-string', reader.settings.xlabel === '$x$' && reader.settings.xmin === -5 && reader.settings.legend === 'yes' && reader.settings.title === 'mu = 0.50' && reader.settings.grid === 'no', reader.settings);
check('numpy element-wise: the Gaussian at x = 0.0125', Math.abs(reader.curveAt[1] - Math.exp(-((0.012531 - 0.5) ** 2) / 2) / Math.sqrt(2 * Math.PI)) < 1e-4, reader.curveAt);
check('the same draws every time; mu shifts them by exactly mu', reader.same && Math.abs(reader.shift - 1) < 1e-9, reader.shift);
check('colours: C0, the cycle, k', reader.colours[0] === '#1f77b4' && reader.colours[1] === '#ff7f0e' && reader.colours[2] === '#000000', reader.colours);
check('fill_between where=: only |x| < 1', reader.filled === 80, reader.filled);
check('fill_between(x, y1, color=…): the bottom is 0 and the keywords are kept', !reader.fillKw.error && JSON.stringify(reader.fillKw.layers[0].table.rows) === '[[1,0.2,0],[6,0.2,0]]' && reader.fillKw.layers[0].opacity === 0.5 && reader.fillKw.layers[0].color === '#d62728', reader.fillKw.error || reader.fillKw.layers);
check('2D: pcolormesh (+ colorbar), contour at a level, quiver of slices', JSON.stringify(reader.grid.kinds) === '["heatmap","contour","quiver"]' && reader.grid.layers[0].colorbar === 'yes' && reader.grid.layers[0].colormap === 'magma' && reader.grid.layers[1].at === '0.5' && reader.grid.layers[2].arrowsData.length === 60, reader.grid.error || reader.grid.kinds);
check('lists, comprehensions, bar, scatter, errorbar, log, axis off, grid', JSON.stringify(reader.misc.kinds) === '["bar","points","points"]' && reader.misc.settings.yscale === 'log' && reader.misc.settings.axes === 'none' && reader.misc.settings.grid === 'yes', reader.misc.error || reader.misc);
const [e1, e2, e3, e4, e5, e6, e7, e8, e9, e10] = reader.errors;
check('unknown names, functions and calls are said with their line', e1 === 'line 1: unknown name: x' && e2 === 'line 1: np has no .foo' && e3.includes('twinx (not supported yet)'), [e1, e2, e3]);
check('a missing indentation is said', e4 === 'line 2: expected an indented block after “:”', e4);
check('no way out: __import__, __class__, constructor, import os', e5.includes('unknown name: __import__') && e6.includes('.__class__ isn\'t available') && e7.includes('no .constructor') && e8.includes('only numpy, math and matplotlib.pyplot'), [e5, e6, e7, e8]);
check('a wrong keyword argument, and while (not supported)', e9.includes('nums= isn\'t supported') && e10.includes('while isn\'t supported'), [e9, e10]);

// ---------- Python details found by a scan ----------
const py = await app(async () => {
    const M = await import('/elements/plot/plot.mpl.js');
    const L = { ...await import('/core/liveEngine.js'), ...await import('/elements/plot/plot.live.js') };
    const title = (expr) => { try { return M.runMatplotlib(`plt.title(${expr})`).settings.title; } catch (e) { return 'ERR ' + e.message; } };
    const run = (code) => { try { return M.runMatplotlib(code); } catch (e) { return { error: e.message }; } };
    const cases = {
        'f"{7:03d}"': '007', 'f"{3.5:+.1f}"': '+3.5', 'f"{1500:.2e}"': '1.50e+03', 'f"{2:>5}"': '    2', 'f"{\'a\':*^5}"': '**a**',
        'f"{1234567:,}"': '1,234,567', 'f"{-4:05d}"': '-0004', 'f"{True}"': 'True', 'str(True)': 'True', 'str(None)': 'None',
        '"a # b")  # a comment\nplt.title("a # b"': 'a # b', 'str(1 < 2 < 3)': 'True', 'str(3 > 2 > 2.5)': 'False',
        'str(round(2.5))': '2', 'str(round(3.14159, 2))': '3.14', 'str(math.factorial(5) == 120)': 'True',
        'str(np.array([10, 20, 30])[[2, 0]])': '[30 10]', 'str(np.array([10, 20, 30])[np.array([1, 2, 3]) > 1])': '[20 30]',
        'str(np.array([10, 20, 30])[[True, False, True]])': '[10 30]', 'str(3 * [0])': '[0, 0, 0]', 'str(0 == None)': 'False',
    };
    const got = Object.fromEntries(Object.keys(cases).map(k => [k, title(k)]));
    const kw = run('plt.axhline(y=2)\nplt.bar(x=[1, 2], height=[3, 4])\nplt.ylim(bottom=0)\nplt.plot([1, 2], [1, 2], ls="none", marker="o")\nplt.errorbar([1, 2], [1, 2], [0.1, 0.2])\nk = 5\nk %= 3\nplt.xlabel(f"{k}")');
    const hist = run('plt.hist([0.5, 1.5, 1.5, 2.5], bins=4, range=(0, 4), density=True)');
    const svg = L.plotSvg({ type: 'plot', width: 600, height: 400, lang: 'matplotlib', script: 'x = np.linspace(0, 10, 200)\ny = np.sin(x)\nplt.fill_between(x, y, where=y > 0)' }, {});
    const fill = svg.match(/<path d="([^"]*)" fill="[^"]*" fill-opacity/);
    return {
        cases, got, maxEmpty: title('str(max([]))'), exp: L.formatValue(1500, '%.2e'),
        kw: kw.error || { kinds: kw.layers.map(l => l.kind), hline: kw.layers[0].y, bars: kw.layers[1].table.rows, ymin: kw.settings.ymin, ymax: kw.settings.ymax, line: kw.layers[2].kind, err: kw.layers[3].table.rows, k: kw.settings.xlabel },
        hist: hist.error || hist.layers[0],
        regions: fill ? fill[1].split('M').length - 1 : 0,
    };
});
const wrong = Object.keys(py.cases).filter(k => py.got[k] !== py.cases[k]);
check('Python: format specs, True/None, # in strings, chained comparisons, round, factorial, index lists and masks, 3*[0], 0 == None', !wrong.length, wrong.map(k => `${k} -> ${py.got[k]}`));
check('max([]) is an error; %.2e has a two-digit exponent', py.maxEmpty.startsWith('ERR') && py.exp === '1.50e+03', [py.maxEmpty, py.exp]);
check('keywords: axhline(y=), bar(x=, height=), ylim(bottom=) alone, ls="none", errorbar(x, y, yerr), %=', typeof py.kw === 'object' && py.kw.hline === 2 && JSON.stringify(py.kw.bars) === '[["1",3],["2",4]]' && py.kw.ymin === 0 && py.kw.ymax === undefined && py.kw.line === 'points' && py.kw.k === '2', py.kw);
check('hist(range=, density=True) keeps its range', typeof py.hist === 'object' && py.hist.from === 0 && py.hist.to === 4 && py.hist.density === 'yes', py.hist);
check('fill_between(where=) with two regions draws two, not the gap between', py.regions === 2, py.regions);

// ---------- on the canvas ----------
await app(async (code) => {
    await (await import('/ui/project.js')).openSampleProject();
    const { state, setSelectedElementIndices } = await import('/tests/e2e/page-api.js');
    state.gridSize = 0;
    state.slides = [{ id: 1, title: 'P', elements: [
        { type: 'slider', id: 2, x: 100, y: 950, width: 600, height: 70, var: 'mu', min: -3, max: 3, step: 0.1, value: 0.5 },
        { type: 'plot', id: 3, x: 100, y: 60, width: 1200, height: 860, lang: 'matplotlib', code },
    ] }];
    (await import('/tests/e2e/editor-api.js')).selectSlide(0);
    setSelectedElementIndices([1], 1);
    (await import('/tests/e2e/editor-api.js')).renderEditor();
}, SCRIPT);
await page.waitForTimeout(400);
const canvas = await app(() => {
    const p = document.querySelector('#slide-canvas [data-element-id="3"]');
    const svg = p.querySelector('svg.gl-plot-svg');
    return {
        rects: svg.querySelectorAll('svg.gl-plot-area rect').length, paths: svg.querySelectorAll('svg.gl-plot-area path').length,
        errors: [...svg.querySelectorAll('g[fill="#dc2626"] text')].map(t => t.textContent),
        title: p.querySelector('.gl-plot-title')?.textContent, legend: p.querySelector('.gl-plot-legend')?.textContent || '',
        xlabel: !!p.querySelector('.gl-plot-label .katex'),
    };
});
check('drawn: histogram bars, lines, area; no error', canvas.rects >= 20 && canvas.paths >= 5 && !canvas.errors.length, canvas);
check('…title, legend (legend() called) and the x label', canvas.title.trim() === 'mu = 0.50' && canvas.legend.includes('samples') && canvas.legend.includes('k = 1') && canvas.xlabel, canvas);
await page.screenshot({ path: 'tests/e2e/output/matplotlib-editor.png' });
const before = await app(() => document.querySelector('#slide-canvas [data-element-id="3"] svg svg.gl-plot-area').innerHTML);
await app(() => { const i = document.querySelector('#slide-canvas [data-element-id="2"] input'); i.value = '-1'; i.dispatchEvent(new Event('input', { bubbles: true })); });
await page.waitForTimeout(150);
check('a slider re-reads the script', before !== await app(() => document.querySelector('#slide-canvas [data-element-id="3"] svg svg.gl-plot-area').innerHTML));

// ---------- the panel ----------
const panel = await app(() => ({
    langs: [...document.querySelectorAll('#properties-body select[data-prop="lang"] option')].map(o => o.value),
    editor: !!document.querySelector('[data-plot-script] .CodeMirror'), cards: document.querySelectorAll('[data-layer-card]').length,
    kw: [...document.querySelectorAll('[data-plot-script] .cm-gl-fkw')].map(t => t.textContent).slice(0, 3),
}));
check('the panel: Written as … matplotlib; a script editor, not cards', panel.langs.includes('matplotlib') && panel.editor && panel.cards === 0, panel);
check('…coloured (keywords)', panel.kw.includes('import'), panel.kw);
// the panel drawn twice in a row (as when a slide is redrawn): still one script editor
const twice = await app(async () => {
    const { renderEditor } = await import('/tests/e2e/editor-api.js');
    renderEditor(); renderEditor();
    await new Promise(r => setTimeout(r, 100));
    return document.querySelectorAll('[data-plot-script] .CodeMirror').length;
});
check('the panel drawn twice: one script editor, not two', twice === 1, twice);
await page.click('[data-plot-script] .CodeMirror');
await page.keyboard.press('Control+End');
await page.keyboard.press('Enter');
await page.keyboard.type('plt.twinx()', { delay: 10 });
await page.waitForTimeout(500);
const err = await app(() => ({ msg: document.querySelector('[data-script-error]').textContent, marked: document.querySelectorAll('[data-plot-script] .plot-formula-error').length }));
check('typing: written back, an unsupported call said and its line marked', err.msg.includes('twinx') && err.marked === 1 && (await app(async () => (await import('/tests/e2e/page-api.js')).state.slides[0].elements[1].code)).includes('plt.twinx('), err);
for (let k = 0; k < 11; k++) await page.keyboard.press('Backspace');
await page.keyboard.type('np.lin', { delay: 30 });
await page.waitForTimeout(300);
const hints = await app(() => [...document.querySelectorAll('.CodeMirror-hints li')].map(li => li.textContent));
check('suggestions after np.', hints.some(h => h.includes('linspace')), hints);
await page.keyboard.press('Escape');

// ---------- the .gl keeps the script as written ----------
const round = await app(async () => {
    const { serializeProject, parseProjectContent } = await import('/tests/e2e/page-api.js');
    const text = serializeProject();
    const back = parseProjectContent(text).slides[0].elements.find(e => e.type === 'plot');
    const { state } = await import('/tests/e2e/page-api.js');
    return { same: back.code === state.slides[0].elements[1].code, lang: back.lang, loop: text.includes('\tfor k in range(2):\n\t    ax.plot(') };
});
check('.gl: lang:matplotlib, the script as typed (indented loop)', round.same && round.lang === 'matplotlib' && round.loop, round);

// switching an example plot to matplotlib gives the matplotlib example
await app(async () => {
    const { state, setSelectedElementIndices } = await import('/tests/e2e/page-api.js');
    state.slides[0].elements[1].code = state.slides[0].elements[1].code.replace(/\nnp\.lin$/, '');
    (await import('/tests/e2e/editor-api.js')).addElement('plot');
});
await page.waitForTimeout(200);
await page.selectOption('#properties-body select[data-prop="lang"]', 'matplotlib');
await page.waitForTimeout(300);
const ex = await app(async () => { const { state } = await import('/tests/e2e/page-api.js'); const p = state.slides[0].elements.filter(e => e.type === 'plot').pop(); return { lang: p.lang, code: p.code }; });
check('a new plot switched to matplotlib: the matplotlib example', ex.lang === 'matplotlib' && ex.code.includes('np.linspace'), ex);

// ---------- the exported HTML ----------
const html = await app(async () => (await import('/export/html.js')).getExportHtmlString({ localAssets: true }));
check('export: the reader inlined (once)', html.includes('function runMatplotlib') && (html.match(/function runMatplotlib/g) || []).length === 1);
const exp = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const expErrors = [];
exp.on('pageerror', e => expErrors.push(e.message));
await exp.goto(`${BASE_URL}/index.html`);
await exp.setContent(html);
await exp.waitForTimeout(300);
const moved = await exp.evaluate(() => {
    const g = () => document.querySelector('.slide.active [data-gl-plot] svg svg.gl-plot-area').innerHTML;
    const before = g();
    const input = document.querySelector('.slide.active input[data-glslider="mu"]');
    input.value = '2';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return { moved: before !== g(), errors: [...document.querySelector('.slide.active [data-gl-plot] svg').querySelectorAll('g[fill="#dc2626"] text')].map(t => t.textContent) };
});
check('export: the matplotlib plot follows the slider', moved.moved && !moved.errors.length, moved);
check('export: no script errors', !expErrors.length, expErrors.join(' | '));
await exp.close();

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
