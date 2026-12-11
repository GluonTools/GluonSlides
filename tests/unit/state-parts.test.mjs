// The document in parts (core/state.js snapshotParts), what an edit's commit
// compares to find what changed (editor-core/edits.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadLanguages } from './helpers.mjs';

await loadLanguages();
const { state, snapshotParts, applyProjectData } = await import('../../core/state.js');
const { parseGl } = await import('../../core/gl/glformat.js');

applyProjectData(parseGl(`.project {Parts} version:2 width:1920 height:1080 grid:20 nextid:80
.master {Footer} id:50
.slide {One} id:1
.element.text id:2 x:100 y:100 width:800 height:100
	First
.slide {Two} id:3
`));

const changed = (before, after) => [...new Set([...before.keys(), ...after.keys()])].filter(k => before.get(k) !== after.get(k)).sort();

test('each slide and master by its id, their order, each setting by its name', () => {
    const parts = snapshotParts();
    ['slide:1', 'slide:3', 'master:50', 'order', 'gridSize', 'palette', 'macros'].forEach(k => assert.ok(parts.has(k), k));
});

test('an object moved: only its slide differs', () => {
    const before = snapshotParts();
    state.slides[0].elements[0].x = 300;
    assert.deepEqual(changed(before, snapshotParts()), ['slide:1']);
});

test('slides reordered: only the order differs', () => {
    const before = snapshotParts();
    state.slides.reverse();
    const after = snapshotParts();
    state.slides.reverse();
    assert.deepEqual(changed(before, after), ['order']);
});

test('a setting: its name; a slide added: it and the order', () => {
    let before = snapshotParts();
    state.gridSize = 40;
    assert.deepEqual(changed(before, snapshotParts()), ['gridSize']);
    before = snapshotParts();
    state.slides.push({ id: 9, name: 'Three', elements: [] });
    assert.deepEqual(changed(before, snapshotParts()), ['order', 'slide:9']);
    state.slides.pop();
});

test('nothing changed: no part differs', () => {
    assert.deepEqual(changed(snapshotParts(), snapshotParts()), []);
});
