// Help on a line of the .gl file (ui/glDocs.js): each directive finds its
// section of docs/gluon-format.md, so a renamed heading is caught here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { docSection, sectionByAnchor, directiveAt, slug } from '../../ui/glDocs.js';

const md = readFileSync(new URL('../../docs/gluon-format.md', import.meta.url), 'utf-8');
const heading = (name, opts) => (docSection(md, name, opts) || {}).heading;

test('every directive and element type has its section', () => {
    for (const n of ['project', 'import', 'include', 'palette', 'markdown', 'version', 'function', 'master', 'section', 'slide', 'layout', 'notes', 'page']) {
        assert.equal(heading(n), `.${n}`, n);
    }
    for (const n of ['text', 'shape', 'figure', 'path', 'columns', 'table', 'group', 'plot', 'slider', 'button', 'colorkey', 'query', 'animation', 'stepper']) {
        assert.ok(heading(n) && heading(n).split(/[ ,]/)[0] === n, `${n}: ${heading(n)}`);
    }
    for (const n of ['checkbox', 'numberbox', 'textbox', 'choice']) assert.equal(heading(n), 'checkbox, numberbox, textbox, choice');
    for (const n of ['row', 'column', 'grid', 'glue']) assert.equal(heading(n), 'column, row, grid (flow containers; glue)');
    assert.equal(heading('style.text'), '.style.<type>');
    assert.equal(heading('defaults.figure'), '.defaults.<type>');
    assert.equal(heading('vars'), 'Variables');
    assert.equal(heading('site'), 'Site');
});

test('a line under another: its parent\'s section; an instance: the instances\'', () => {
    assert.equal(heading('line', { parent: 'plot' }), 'plot');
    assert.equal(heading('data', { parent: 'table' }), 'table');
    assert.equal(heading('talk', { instance: true }), 'component instance');
    assert.equal(docSection(md, 'nothing'), null);
});

test('a section ends at the next heading of its level; anchors as GitHub makes them', () => {
    const q = docSection(md, 'query');
    assert.match(q.markdown, /^### query\n/);
    assert.doesNotMatch(q.markdown, /### animation/);
    assert.equal(q.slug, 'query');
    assert.equal(slug('checkbox, numberbox, textbox, choice'), 'checkbox-numberbox-textbox-choice');
    assert.equal(slug('`.style.<type>`'), 'styletype');
    assert.equal(sectionByAnchor(md, 'include').heading, '.include');
});

test('what a right-click is on: the directive, the parameter under the cursor', () => {
    const line = ".query id:3 from:talk where:\"date > 2020\" sort:-date";
    assert.deepEqual(directiveAt(line, line.indexOf('where') + 2), { name: 'query', param: 'where' });
    assert.deepEqual(directiveAt(line, line.indexOf('2020')), { name: 'query', param: 'where' });
    assert.deepEqual(directiveAt(line, 2), { name: 'query', param: '' });
    assert.deepEqual(directiveAt('\t.line data:{a.csv} x:a', 3), { name: 'line', param: '' });
    assert.equal(directiveAt('\tSome text', 3), null);
});
