// Components (a .function with a frame: core/gl/glformat.js): read and
// written, placed as .card … (any other .name at a line's start), their
// arguments and words; .define / .macro.card still read and written anew.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadLanguages } from './helpers.mjs';
await loadLanguages();
const { parseGl, serializeGl, GL_FORMAT_VERSION } = await import('../../core/gl/glformat.js');

const GL = `.project {C} width:1920 height:1080 nextid:30
.function {card} width:600 height:400
	title color=#e0f2fe note?:
	.shape name:frame x:0 y:0 width:600 height:400 bg:.color
	.text name:title x:30 y:20 width:540 height:80 fontSize:40
		\\.title
.slide {One} id:1
.card id:20 x:100 y:100 width:600 height:400 title:Results
.card id:21 x:800 y:100 width:900 height:600 color:#fee2e2
	This year's results
	\\\\.not an override
	::note hidden:yes
	.text id:22 x:10 y:10 width:200 height:40
		Only here
`;

test('a component: its frame, parameters and elements', () => {
    const p = parseGl(GL);
    const card = p.macros.find(m => m.name === 'card');
    assert.deepEqual([card.width, card.height, card.params, card.defaults], [600, 400, ['title', 'color', 'note'], { color: '#e0f2fe', note: '' }]);
    assert.deepEqual(card.children.map(c => [c.type, c.name]), [['shape', 'frame'], ['text', 'title']]);
    assert.equal(card.children[0].bg, '.color');
    assert.equal(card.children[1].content, '.title');
});

test('placed as .card …: its arguments, its words, overrides and extra elements', () => {
    const [a, b] = parseGl(GL).slides[0].elements;
    assert.deepEqual([a.type, a.ref, a.args], ['macro', 'card', { title: 'Results' }]);
    assert.deepEqual([b.ref, b.args, b.text], ['card', { color: '#fee2e2' }, "This year's results\n.not an override"]);
    assert.deepEqual(b.overrides, [{ target: 'note', props: { hidden: 'yes' } }]);
    assert.deepEqual(b.extras.map(e => [e.type, e.content]), [['text', 'Only here']]);
});

test('written back in the same form (edition 4: no flow used), and read again the same', () => {
    const p = parseGl(GL);
    const out = serializeGl(p);
    assert.equal(GL_FORMAT_VERSION, 5);
    assert.match(out, /glversion:4/);
    assert.match(out, /\.function \{card\} width:600 height:400\n\ttitle color=#e0f2fe note\?:\n\t\.shape name:frame x:0 y:0 width:600 height:400 bg:\.color\n/);
    assert.match(out, /\n\.card id:20 x:100 y:100 width:600 height:400 title:Results\n/);
    assert.match(out, /\n\.card id:21 [^\n]*color:#fee2e2\n\tThis year's results\n\t\\\\\.not an override\n\t::note hidden:yes\n/);
    const again = parseGl(out);
    assert.deepEqual(again.macros, p.macros);
    assert.deepEqual(again.slides[0].elements, p.slides[0].elements);
});

test('.define and .macro.card (edition 2 and 3) read, written as a component', () => {
    const old = parseGl('.project {O} version:2\n.define {box} width:100 height:50\n\t.shape name:s x:0 y:0 width:100 height:50\n.slide {S} id:1\n.macro.box id:2 x:0 y:0 width:100 height:50\n');
    const out = serializeGl(old);
    assert.match(out, /\.function \{box\} width:100 height:50\n\t\.shape name:s/);
    assert.match(out, /\n\.box id:2 x:0 y:0 width:100 height:50\n/);
    assert.deepEqual(parseGl(out).slides[0].elements, old.slides[0].elements);
});

test('a component named like a word of the format is placed as .macro.name; an unknown name is a component', () => {
    const p = parseGl('.project {N}\n.function {slide} width:10 height:10\n\t:\n.slide {S} id:1\n.macro.slide id:2 x:0 y:0 width:10 height:10\n.nothing id:3 x:0 y:0 width:10 height:10\n');
    assert.deepEqual(p.slides[0].elements.map(e => e.ref), ['slide', 'nothing']);
    const out = serializeGl(p);
    assert.match(out, /\n\.macro\.slide id:2 /);
    assert.match(out, /\n\.nothing id:3 /);
});

test('the source view: an instance line is an element with a body; Ctrl+click names its component', async () => {
    const { scanGlLine } = await import('../../code-editor/tokenizer.js');
    const line = scanGlLine('.card id:21 x:0 title:Results', false);
    assert.equal(line.tokens[0].type, 'directive-element');
    assert.equal(line.inElementBody, true);
    assert.equal(scanGlLine('.slide {One} id:1', false).tokens[0].type, 'directive-struct');
    const { definitionRefAt, instanceNameOf } = await import('../../editor/inspector/glNavigation.js');
    assert.deepEqual(definitionRefAt('.card id:21 x:0', 2), { kind: 'macro', name: 'card' });
    assert.deepEqual(definitionRefAt('.macro.slide id:3', 4), { kind: 'macro', name: 'slide' });
    assert.equal(definitionRefAt('.text id:3', 2), null);
    assert.equal(instanceNameOf('.function {card} width:10'), null);
});

test('Ctrl+click on a link in the source view: where it leads', async () => {
    const { definitionRefAt } = await import('../../editor/inspector/glNavigation.js');
    const line = '.shape id:4 x:0 y:0 width:10 height:10 link:talk.gl#results';
    assert.deepEqual(definitionRefAt(line, line.length - 3), { kind: 'link', name: 'talk.gl#results' });
    assert.deepEqual(definitionRefAt('.text id:5 link:"my page.gl"', 20), { kind: 'link', name: 'my page.gl' });
    assert.deepEqual(definitionRefAt('\tSee [the method](https://example.org) here', 25), { kind: 'link', name: 'https://example.org' });
    assert.equal(definitionRefAt(line, 3), null);
});

test('Ctrl+click on a query and on files: the kind of entry, the bibliography, a file to open', async () => {
    const { definitionRefAt } = await import('../../editor/inspector/glNavigation.js');
    const q = ".query id:3 from:talk where:\"'selected' in tags\" as:card";
    assert.deepEqual(definitionRefAt(q, q.indexOf('talk') + 1), { kind: 'record', name: 'talk' });
    assert.deepEqual(definitionRefAt(q, q.indexOf('card') + 1), { kind: 'record', name: 'card' });
    assert.deepEqual(definitionRefAt('.query id:4 from:.bib sort:-year', 18), { kind: 'bib' });
    assert.equal(definitionRefAt('.query id:5 from:talk as:table', 27), null);
    const d = '.query id:6 from:data/runs.csv original:/home/me/runs.csv';
    assert.deepEqual(definitionRefAt(d, 20), { kind: 'path', name: 'data/runs.csv', line: d });
    const f = '.figure id:2 filePath:figures/plot.png originalPath:/home/me/plot.png sync:yes';
    assert.deepEqual(definitionRefAt(f, 25), { kind: 'path', name: 'figures/plot.png', line: f });
    assert.deepEqual(definitionRefAt('\t.data {data/t.csv} sync:yes', 10), { kind: 'path', name: 'data/t.csv', line: '\t.data {data/t.csv} sync:yes' });
    assert.equal(definitionRefAt('\tSee results.csv in the text', 8), null); // words of a text: not a file to open
});

test('components that flow: one a line is attached to keeps its id (the line finds it again)', () => {
    const gl = `.project {C} version:2 width:1920 height:1080 nextid:30
.function {talk} flow
\ttitle:
\t.text
\t\t.title
.slide {S} id:1
.column id:2 x:100 y:100 width:800
\t.talk id:3 title:A
\t.talk id:4 title:B
.path id:5 from:3@right to:9@left x:0 y:0 width:10 height:10
`;
    const out = serializeGl(parseGl(gl));
    assert.match(out, /\.talk id:3 title:A/);   // attached: kept
    assert.match(out, /\n\t\.talk title:B/);     // not attached: bare as before
    assert.equal(serializeGl(parseGl(out)), out); // reads back the same
});
