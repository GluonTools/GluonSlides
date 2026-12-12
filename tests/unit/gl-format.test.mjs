// The .gl format read and written without a browser (core/gl/glformat.js):
// what is written reads back the same, and writing is stable.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_DIR, loadLanguages } from './helpers.mjs';

await loadLanguages();
const { parseGl, serializeGl, parseGlParams, formatGlParams, looksLikeGl, GL_FORMAT_READS } = await import('../../core/gl/glformat.js');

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

test('elements written by their type alone (.text …) read as .element.text …', () => {
    const long = readFileSync(join(FIXTURES, 'everything.gl'), 'utf-8');
    const short = long.replace(/^\.element\.(?!macro\b)([\w-]+)/gm, '.$1');
    assert.notEqual(short, long);
    assert.deepEqual(parseGl(short), parseGl(long));
    // inside a group's body too, and a plot's .text layer stays a layer
    const text = '.project {S} version:2 width:1920 height:1080 grid:20 nextid:20\n.slide {A} id:1\n.group id:2 x:0 y:0 width:400 height:300\n\t.text id:3 x:0 y:0 width:100 height:50\n\t\tInside\n.plot id:4 x:0 y:0 width:800 height:600\n\t.text x:1 y:2\n\tA label\n';
    const p = parseGl(text);
    const [group, plot] = p.slides[0].elements;
    assert.equal(group.children[0].type, 'text');
    assert.equal(group.children[0].content, 'Inside');
    assert.equal(plot.type, 'plot');
    assert.match(plot.code, /^\.text x:1 y:2\nA label$/);
    assert.throws(() => parseGl('.project {S} version:2\n.slide {A} id:1\n.text.big id:2\n'), /\.text\.big: an element is \.text/);
});

test('the source view colours .text as an element directive, a plot\'s .text as a layer', async () => {
    const { scanGlLine } = await import('../../code-editor/tokenizer.js');
    const el = scanGlLine('.text id:3 x:0', false);
    assert.equal(el.tokens[0].type, 'directive-element');
    assert.equal(el.inElementBody, true);
    const layer = scanGlLine('\t.text x:1 y:2', true);
    assert.equal(layer.tokens.find(t => t.value === '.text').type, 'directive-struct');
});

test('a file of a newer edition is refused before it is read, saying to update', () => {
    const newer = `.project {N} glversion:${GL_FORMAT_READS + 1} width:1920 height:1080\n.slide {A} id:1\n.text id:2 x:0 y:0 width:10 height:10\n\tHi\n`;
    assert.throws(() => parseGl(newer), /written by a newer GluonSlides.*Please update/);
    // the editions it reads open (3: the short elements)
    assert.equal(parseGl(newer.replace(`glversion:${GL_FORMAT_READS + 1}`, 'glversion:3')).slides[0].elements[0].content, 'Hi');
    assert.equal(parseGl(newer.replace(`glversion:${GL_FORMAT_READS + 1}`, 'version:2')).slides[0].elements.length, 1);
});
