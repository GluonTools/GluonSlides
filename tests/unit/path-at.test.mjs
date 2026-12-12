// The file path under the cursor in the source view (editor/inspector/pathAt.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pathAt, insideProject } from '../../editor/inspector/pathAt.js';

const at = (line, word) => pathAt(line, line.indexOf(word) + 1);

test('a parameter\'s value: the path, not the key', () => {
    const line = '.element.figure id:5 x:10 filePath:figures/plot.png originalPath:/home/me/res/plot.png';
    assert.equal(at(line, 'figures'), 'figures/plot.png');
    assert.equal(at(line, 'filePath'), 'figures/plot.png');
    assert.equal(at(line, '/home'), '/home/me/res/plot.png');
});

test('a quoted path with spaces; a braced name', () => {
    assert.equal(at('originalPath:"/home/me/my results/a b.png" x:1', 'results'), '/home/me/my results/a b.png');
    assert.equal(at('.points data:{data/run 1.csv} x:step', 'data/'), null); // braces end at the space: not a whole path
    assert.equal(at('.points data:{data/run.csv} x:step', 'run'), 'data/run.csv');
    assert.equal(at('.import {macros.gl}', 'macros'), 'macros.gl');
});

test('what is not a path: words, numbers, URLs, values without an extension', () => {
    assert.equal(at('.element.text id:2 x:100 fontSize:40', 'fontSize'), null);
    assert.equal(at('opacity:0.5', '0.5'), null);
    assert.equal(at('link:https://example.org/a.html', 'example'), null);
    assert.equal(at('\tHello world', 'world'), null);
    assert.equal(at('.slide {One} id:1', 'slide'), null);
    assert.equal(at('.element.figure id:5', 'element'), null);
    assert.equal(at('.import {../shared/macros.gl}', 'shared'), '../shared/macros.gl');
});

test('inside the project: relative and never going up', () => {
    assert.ok(insideProject('figures/plot.png'));
    assert.ok(insideProject('macros.gl'));
    assert.ok(!insideProject('../shared/macros.gl'));
    assert.ok(!insideProject('/home/me/plot.png'));
    assert.ok(!insideProject('C:\\Users\\me\\plot.png'));
    assert.ok(!insideProject('~/plot.png'));
});
