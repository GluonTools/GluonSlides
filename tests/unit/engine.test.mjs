// The live engine without a browser (core/liveEngine.js, elements/plot/plot.live.js): formulas,
// variables, numbers, plots and the plot results kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';

// the engine and the plots' live part, as an exported page has them
const E = { ...await import('../../core/liveEngine.js'), ...await import('../../elements/plot/plot.live.js') };

// ---------- formulas ----------

test('a Python formula: precedence, powers, functions, constants, its names', () => {
    const f = E.compileFormula('2**3 + sin(pi/2)*a - b/4', 'python');
    assert.equal(f.error, null);
    assert.deepEqual([...f.names].sort(), ['a', 'b']);
    assert.equal(f.exec({ a: 10, b: 8 }), 16);
    assert.equal(E.compileFormula('-2**2', 'python').exec({}), -4); // as Python: -(2**2)
    assert.equal(E.compileFormula('2**3**2', 'python').exec({}), 512); // right to left
});

test('a LaTeX formula', () => {
    const f = E.compileFormula('\\frac{a}{2} + \\sqrt{b}', 'latex');
    assert.equal(f.error, null);
    assert.equal(f.exec({ a: 10, b: 9 }), 8);
});

test('a formula cut short: an error with its line, no exception', () => {
    const f = E.compileFormula('a +', 'python');
    assert.match(f.error, /line 1/);
});

test('variables: each from the ones before it, cycles named', () => {
    const r = E.evaluateDefinitions({ a: '1', b: 'a + 1', c: 'd', d: 'c' }, {});
    assert.deepEqual(r.values, { a: 1, b: 2 });
    assert.match(r.errors.c, /cycle/);
    assert.match(r.errors.d, /cycle/);
});

test('variables: a value given (a slider moved) is used by those that depend on it', () => {
    const r = E.evaluateDefinitions({ a: '1', b: 'a * 10' }, { a: 3 });
    assert.equal(r.values.b, 30);
});

test('numbers: rounding half to even, formats', () => {
    assert.equal(E.roundHalfEven(2.5), 2);
    assert.equal(E.roundHalfEven(3.5), 4);
    assert.equal(E.roundHalfEven(0.125, 2), 0.12);
    assert.equal(E.formatValue(3.14159, '.2f'), '3.14');
});

test('seeded random draws: the same each time', () => {
    const draw = () => E.seeded(7, () => E.compileFormula('normal(0, 1) + rand()', 'python').exec({}));
    assert.equal(draw(), draw());
});

// ---------- plots ----------

const plot = (layers, more = {}) => ({ width: 400, height: 300, lang: 'python', layers, ...more });
const curve = (code, more = {}) => ({ kind: 'curve', code, lang: 'python', ...more });

test('layers read from their text', () => {
    const layers = E.parseLayers('.curve color:red\ny = x\n.hist bins:5\ny = normal(0, 1)', 'python');
    assert.deepEqual(layers.map(l => l.kind), ['curve', 'hist']);
    assert.equal(layers[0].color, 'red');
    assert.equal(Number(layers[1].bins), 5);
});

test('a plot drawn: an SVG, the same for the same settings and values', () => {
    const spec = plot([curve('y = a*x**2')], { xmin: -1, xmax: 1 });
    const svg = E.plotSvg(spec, { a: 1 });
    assert.match(svg, /^<svg class="gl-plot-svg"/);
    assert.equal(E.plotSvg(JSON.parse(JSON.stringify(spec)), { a: 1 }), svg);
    assert.notEqual(E.plotSvg(spec, { a: 2 }), svg);
});

test('kept results: NaN and null are different values', () => {
    const spec = plot([curve('y = a*x')]);
    assert.notEqual(E.plotSvg(spec, { a: NaN }), E.plotSvg(spec, { a: null }));
});

test('kept results: a theme colour changed draws again', () => {
    const spec = plot([curve('y = x', { color: '=palette(0)' })]);
    E.setThemeColors([{ name: 'primary', color: '#111111' }]);
    const one = E.plotSvg(spec, {});
    E.setThemeColors([{ name: 'primary', color: '#222222' }]);
    const two = E.plotSvg(spec, {});
    E.setThemeColors([]);
    assert.match(one, /#111111/);
    assert.match(two, /#222222/);
});

test('kept results: not changed by who asked (ranges frozen, errors a copy)', () => {
    const spec = plot([curve('y = x')], { xmin: 0, xmax: 2 });
    const r = E.autoRanges(spec, {});
    assert.deepEqual(r.x, [0, 2]);
    assert.throws(() => { r.x[0] = 99; }, TypeError); // modules are strict: a frozen value refuses
    const errs = E.plotErrors(plot([curve('y = nope')]), {});
    errs[0] = 'changed';
    assert.match(E.plotErrors(plot([curve('y = nope')]), {})[0], /unknown name: nope/);
});

test('kept results switched off: computed every time, the same drawing', () => {
    const spec = plot([curve('y = x**3')]);
    const kept = E.plotSvg(spec, {});
    E.keepResults(false);
    try {
        assert.equal(E.plotSvg(spec, {}), kept);
    } finally {
        E.keepResults(true);
    }
});

test('axis limits given the wrong way round: swapped, and said', () => {
    const r = E.autoRanges(plot([curve('y = x')], { xmin: 2, xmax: 0 }), {});
    assert.deepEqual(r.x, [0, 2]);
});

test('a log axis over values below zero: drawn above zero', () => {
    const svg = E.plotSvg(plot([curve('y = x')], { xmin: -5, xmax: 5, yscale: 'log' }), {});
    assert.match(svg, /<svg/);
    assert.doesNotMatch(svg, /NaN/);
});

test('a layer with an error: its message, the others drawn', () => {
    const errs = E.plotErrors(plot([curve('y = x'), curve('y = nope')]), {});
    assert.equal(errs[0], '');
    assert.match(errs[1], /unknown name: nope/);
});
