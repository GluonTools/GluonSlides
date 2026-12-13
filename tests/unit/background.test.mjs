// core/background.js: a bg's gradient read and written; theme colours as its stops.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isGradient, parseGradient, formatGradient, mapGradientColors, gradientColors, bgCss } from '../../core/background.js';

test('a linear gradient read and written back', () => {
    const s = 'linear-gradient(90deg, #e69138 0%, #990000 100%)';
    const g = parseGradient(s);
    assert.deepEqual(g, { kind: 'linear', angle: 90, stops: [{ color: '#e69138', at: 0 }, { color: '#990000', at: 100 }] });
    assert.equal(formatGradient(g), s);
});

test('directions, stops without places, rgb() stops and radial', () => {
    assert.equal(parseGradient('linear-gradient(to right, red, blue)').angle, 90);
    assert.deepEqual(parseGradient('linear-gradient(#000, #111, #222)').stops.map(s => s.at), [0, 50, 100]);
    assert.equal(parseGradient('linear-gradient(0deg, rgba(1, 2, 3, 0.5) 10%, #fff 90%)').stops[0].color, 'rgba(1, 2, 3, 0.5)');
    const r = parseGradient('radial-gradient(circle, @accent 0%, @accent/40 100%)');
    assert.equal(r.kind, 'radial');
    assert.deepEqual(r.stops.map(s => s.color), ['@accent', '@accent/40']);
    assert.equal(formatGradient(r), 'radial-gradient(circle, @accent 0%, @accent/40 100%)');
});

test('theme colours resolved through the stops; nothing that ends the CSS declaration', () => {
    const out = mapGradientColors('linear-gradient(90deg, @accent 0%, #fff 100%)', c => (c === '@accent' ? '#123456' : c));
    assert.equal(out, 'linear-gradient(90deg, #123456 0%, #fff 100%)');
    assert.ok(isGradient('linear-gradient(90deg, @accent/40 0%, #fff 100%)'));
    assert.ok(!isGradient('linear-gradient(90deg, red 0%, blue 100%);color:red'));
    assert.ok(!isGradient('linear-gradient(90deg, url(x) 0%, red 100%)'));
    assert.equal(bgCss('#fff'), 'background-color:#fff;');
    assert.equal(parseGradient('#fff'), null);
});

test('a repeating gradient keeps its writing, its theme colours resolved and found', () => {
    const s = 'repeating-linear-gradient(45deg, @accent 0px, @accent 10px, #fff 10px, #fff 20px)';
    assert.ok(isGradient(s));
    assert.equal(parseGradient(s), null);
    assert.equal(mapGradientColors(s, c => (c === '@accent' ? '#123456' : c)),
        'repeating-linear-gradient(45deg, #123456 0px, #123456 10px, #fff 10px, #fff 20px)');
    assert.deepEqual(gradientColors(s), ['@accent', '@accent']);
    assert.deepEqual(gradientColors('linear-gradient(90deg, @a/40 0%, #fff 100%)'), ['@a/40', '#fff']);
});
