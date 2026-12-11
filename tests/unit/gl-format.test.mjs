// The .gl format read and written without a browser (core/gl/glformat.js):
// what is written reads back the same, and writing is stable.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_DIR, loadLanguages } from './helpers.mjs';

await loadLanguages();
const { parseGl, serializeGl, parseGlParams, formatGlParams, looksLikeGl } = await import('../../core/gl/glformat.js');

const FIXTURES = join(REPO_DIR, 'tests', 'e2e', 'fixtures');
const fixtures = readdirSync(FIXTURES).filter(f => f.endsWith('.gl'));

// the reader gives the project's name as `name`, the writer takes `projectName`
const writable = (p) => ({ ...p, projectName: p.name });

for (const f of fixtures) {
    const text = readFileSync(join(FIXTURES, f), 'utf-8');

    test(`${f}: written, then read and written again, the same text`, () => {
        const once = serializeGl(writable(parseGl(text)));
        const twice = serializeGl(writable(parseGl(once)));
        assert.equal(twice, once);
    });

    test(`${f}: what is written reads back as what was read (once written: defaults filled in)`, () => {
        const read = parseGl(serializeGl(writable(parseGl(text))));
        assert.deepEqual(JSON.parse(JSON.stringify(parseGl(serializeGl(writable(read))))), JSON.parse(JSON.stringify(read)));
    });
}

test('everything.gl: its slides and objects read', () => {
    const p = parseGl(readFileSync(join(FIXTURES, 'everything.gl'), 'utf-8'));
    assert.equal(p.name, 'Everything');
    assert.ok(p.slides.length >= 2);
    assert.ok(p.slides.some(s => (s.elements || []).length > 0));
    assert.ok(p.masters.length >= 1);
});

test('parameters: values with spaces, quotes, formulas and unicode written and read back', () => {
    const values = {
        name: 'title', label: 'a "quoted" word', note: 'two words', x: 120, opacity: 0.5,
        visible: '=step > 2 and mu != 0', color: '@primary/80', greek: 'μ ± σ', path: 'figures/my plot (1).png',
    };
    const back = parseGlParams(formatGlParams(values));
    Object.entries(values).forEach(([k, v]) => assert.equal(String(back[k]), String(v), k));
});

test('parameters: an empty value is not written (not set)', () => {
    assert.equal(parseGlParams(formatGlParams({ a: 1, b: '' })).b, undefined);
});

test('a .gl text is recognised; other text is not', () => {
    assert.ok(looksLikeGl('.project {A} version:2\n.slide {One} id:1\n'));
    assert.ok(!looksLikeGl('{"slides": []}'));
    assert.ok(!looksLikeGl('Just some notes'));
});

test('a file of a type this version cannot read: said, not read as something else', () => {
    assert.throws(() => parseGl('.project {X} version:2 type:no-such-type\n'), /no-such-type/);
});
