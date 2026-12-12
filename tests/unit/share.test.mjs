// A project shared as a .zip (export/share.js planShare): what goes in, the
// paths rewritten, the links to originals removed (only local files) or
// made relative (relative paths). No path of the sender's computer is left
// in the texts in either mode.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadLanguages } from './helpers.mjs';

await loadLanguages();
const { planShare, fileRefs } = await import('../../export/share.js');
const { parseGl } = await import('../../core/gl/glformat.js');
const projectFromText = (text) => parseGl(text);

const ABS = '/home/me/talks/demo/talk.gl';
const TEXT = `.project {Demo} version:2 width:1920 height:1080 grid:20 nextid:80
.import {macros.gl}
.import {/home/me/common/theme.gl}
.vars {data/summary.json} sync:yes original:"/home/me/run/summary.json"
.slide {One} id:1
.element.figure id:2 x:0 y:0 width:400 height:300 filePath:figures/plot.png originalPath:/home/me/results/plot.png sync:yes
.element.figure id:3 x:0 y:0 width:400 height:300 filePath:"/home/me/Pictures/my logo.png"
.element.figure id:4 x:0 y:0 width:400 height:300 originalPath:/home/me/results/only.png
.element.table id:5 x:0 y:400 width:800 height:300
	.data {data/results.csv} sync:yes original:"/home/me/run/results.csv"
	| a | b |
	| 1 | 2 |
.element.plot id:6 x:0 y:0 width:800 height:600
	.points data:{data/run.csv} original:"/home/me/run/run.csv" x:step y:loss
.element.text id:7 x:0 y:0 width:400 height:100 link:/home/me/papers/paper.pdf
	The original: plot ![](figures/inline%20one.png)
.element.text id:8 x:0 y:0 width:400 height:100 link:other.gl#Results
	Next
`;
const OTHER = '/home/me/talks/demo/other.gl';
const OTHER_TEXT = `.project {Other} version:2 width:1920 height:1080 grid:20 nextid:10
.slide {Results} id:1
.element.figure id:2 x:0 y:0 width:400 height:300 filePath:figures/b.png originalPath:/home/me/results/b.png
`;
const LIB = '.define {badge}\n.element.figure id:1 x:0 y:0 width:10 height:10 filePath:/home/me/common/badge.png\n';

const docs = () => {
    const p = projectFromText(TEXT, { path: ABS });
    p._libraryImports = { '/home/me/common/theme.gl': ['/home/me/common/fonts.gl'] };
    return [
        { abs: ABS, text: TEXT, p, libraries: { 'macros.gl': '.define {m}\n', '/home/me/common/theme.gl': '.import {/home/me/common/fonts.gl}\n' }, extra: ['bibliography.bib'] },
        { abs: OTHER, text: OTHER_TEXT, p: projectFromText(OTHER_TEXT, { path: OTHER }), libraries: {} },
    ];
};

test('the files a project uses, as written', () => {
    const refs = fileRefs(docs()[0].p);
    ['figures/plot.png', '/home/me/Pictures/my logo.png', '/home/me/results/only.png', 'data/results.csv', 'data/run.csv',
        'figures/inline one.png', 'data/summary.json', 'macros.gl', '/home/me/common/theme.gl', '/home/me/common/fonts.gl']
        .forEach(f => assert.ok(refs.includes(f), f));
});

test('only local files: the links to originals removed, outside files copied in, no full path left', () => {
    const plan = planShare(docs(), { mode: 'local' });
    const talk = plan.texts['talk/talk.gl'];
    assert.ok(talk, Object.keys(plan.texts).join(', '));
    assert.doesNotMatch(talk, /\/home\/me/);
    assert.doesNotMatch(talk, /\soriginal(Path)?:\S/); // "The original: plot" is a text's words
    assert.match(talk, /filePath:figures\/plot\.png/);
    assert.match(talk, /filePath:"?figures\/my_logo\.png/); // copied in
    assert.match(talk, /id:4 .*filePath:figures\/only\.png/); // shown from its original: that file is its file now
    assert.match(talk, /\.import \{shared\/theme\.gl\}/);
    assert.match(talk, /link:other\.gl#Results/);
    assert.doesNotMatch(talk, /id:7 .*link:/);
    assert.match(talk, /The original: plot/); // a text's words are not parameters
    assert.match(plan.texts['talk/shared/theme.gl'], /\.import \{shared\/fonts\.gl\}/);
    assert.ok(plan.texts['talk/other.gl'] && !/\/home\/me/.test(plan.texts['talk/other.gl']));
    const zip = Object.fromEntries(plan.files.map(f => [f.zip, f.from]));
    assert.equal(zip['talk/figures/my_logo.png'], '/home/me/Pictures/my logo.png');
    assert.equal(zip['talk/figures/only.png'], '/home/me/results/only.png');
    assert.equal(zip['talk/shared/fonts.gl'], '/home/me/common/fonts.gl');
    assert.equal(zip['talk/figures/inline one.png'], '/home/me/talks/demo/figures/inline one.png');
    assert.equal(zip['talk/bibliography.bib'], '/home/me/talks/demo/bibliography.bib');
    assert.ok(!zip['talk/talk.gl'] && !zip['talk/shared/theme.gl'], 'texts are written from the plan');
    const gone = plan.removed.map(r => r.path).sort();
    assert.deepEqual(gone, ['/home/me/papers/paper.pdf', '/home/me/results/b.png', '/home/me/results/plot.png', '/home/me/run/results.csv', '/home/me/run/run.csv', '/home/me/run/summary.json']);
});

test('relative paths: the links kept, relative to the .gl', () => {
    const plan = planShare(docs(), { mode: 'relative' });
    const talk = plan.texts['talk/talk.gl'];
    assert.doesNotMatch(talk, /\/home\/me/);
    assert.match(talk, /originalPath:\.\.\/\.\.\/results\/plot\.png/);
    assert.match(talk, /\.data \{data\/results\.csv\} sync:yes original:\.\.\/\.\.\/run\/results\.csv/);
    assert.match(talk, /\.points data:\{data\/run\.csv\} original:\.\.\/\.\.\/run\/run\.csv/);
    assert.match(talk, /\.vars \{data\/summary\.json\} sync:yes original:\.\.\/\.\.\/run\/summary\.json/);
    assert.match(talk, /id:7 .*link:\.\.\/\.\.\/papers\/paper\.pdf/);
    assert.equal(plan.removed.length, 0);
    assert.equal(plan.relinked.length, 6);
});

test('the zip reads back: every text a project, the same slides', () => {
    const plan = planShare(docs(), { mode: 'local' });
    const p = projectFromText(plan.texts['talk/talk.gl'], { path: '/tmp/x/talk/talk.gl' });
    assert.equal(p.slides.length, 1);
    assert.equal(p.slides[0].elements.length, 7);
    const fig = p.slides[0].elements.find(e => e.id === 2);
    assert.equal(fig.filePath, 'figures/plot.png');
    assert.equal(fig.originalPath || '', '');
});

test('Windows paths: another drive cannot be relative, so it is removed', () => {
    const text = '.project {W} version:2 width:1920 height:1080 grid:20 nextid:9\n.slide {A} id:1\n.element.figure id:2 x:0 y:0 width:4 height:3 filePath:figures/a.png originalPath:"D:\\\\data\\\\a.png"\n';
    const p = projectFromText(text, { path: 'C:/talks/w.gl' });
    const plan = planShare([{ abs: 'C:\\talks\\w.gl', text, p }], { mode: 'relative' });
    assert.doesNotMatch(plan.texts['w/w.gl'], /originalPath/);
    assert.equal(plan.removed.length, 1);
});

test('relative paths: a link only reachable from the top of the disk is removed (it would be the whole path)', () => {
    const text = '.project {T} version:2 width:1920 height:1080 grid:20 nextid:9\n.slide {A} id:1\n.element.figure id:2 x:0 y:0 width:4 height:3 filePath:figures/a.png originalPath:/data/exp/a.png\n';
    const plan = planShare([{ abs: '/home/me/t/t.gl', text, p: projectFromText(text) }], { mode: 'relative' });
    assert.doesNotMatch(plan.texts['t/t.gl'], /originalPath/);
    assert.deepEqual(plan.removed.map(r => r.why), ['no relative path']);
});
