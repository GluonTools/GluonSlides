// Queries (docs/flow.md, step 3; core/query.js): records read from an
// included file, filtered, sorted, grouped and cut; .include written back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadLanguages } from './helpers.mjs';

await loadLanguages();
const { parseGl, serializeGl } = await import('../../core/gl/glformat.js');
const { readRecords, queryRecords, queryShape } = await import('../../core/query.js');

const ENTRIES = `.talk title:"Flow layouts" date:2024-05 venue:JFLA tags:"selected, layout"
\tHow boxes find their place.
.talk title:"Gluon in class" date:2023-11 venue:Lyon
.talk title:"Plots that move" date:2025-02 venue:Paris tags:selected
.paper title:"A format for slides" year:2022 venue:DocEng
`;

const project = () => ({ _records: readRecords(ENTRIES, 'entries.gl'), bibEntries: {
    knuth84: { type: 'article', author: 'Knuth, Donald', title: 'Literate Programming', year: '1984', journal: 'The Computer Journal' },
    lamport94: { type: 'book', author: 'Lamport, Leslie', title: 'LaTeX', year: '1994', publisher: 'Addison-Wesley' },
} });

const titles = (r) => r.records.map(x => x.values.title);

test('query: an included file\'s lines are records (kind, fields, words)', () => {
    const recs = readRecords(ENTRIES, 'entries.gl');
    assert.equal(recs.length, 4);
    assert.deepEqual(recs.map(r => r.kind), ['talk', 'talk', 'talk', 'paper']);
    assert.equal(recs[0].fields.venue, 'JFLA');
    assert.equal(recs[0].text, 'How boxes find their place.');
});

test('query: from a kind, where (tags a list), sort (- the latest first), limit', () => {
    const p = project();
    assert.deepEqual(titles(queryRecords({ from: 'talk' }, p)), ['Flow layouts', 'Gluon in class', 'Plots that move']);
    assert.deepEqual(titles(queryRecords({ from: 'talk', sort: '-date' }, p)), ['Plots that move', 'Flow layouts', 'Gluon in class']);
    assert.deepEqual(titles(queryRecords({ from: 'talk', where: "'selected' in tags", sort: 'date' }, p)), ['Flow layouts', 'Plots that move']);
    assert.deepEqual(titles(queryRecords({ from: 'talk', sort: '-date', limit: 2 }, p)), ['Plots that move', 'Flow layouts']);
    assert.deepEqual(titles(queryRecords({ from: 'paper', where: 'year >= 2020' }, p)), ['A format for slides']);
    assert.deepEqual(titles(queryRecords({ from: 'paper', where: 'year < 2020' }, p)), []);
});

test('query: group sorts by its field first and marks each record', () => {
    const r = queryRecords({ from: 'talk', group: 'venue', sort: 'title' }, project());
    assert.deepEqual(r.records.map(x => x.group), ['JFLA', 'Lyon', 'Paris']);
});

test('query: the bibliography (from:.bib), its entries with their key and a reference', () => {
    const r = queryRecords({ from: '.bib', sort: '-year' }, project());
    assert.deepEqual(r.records.map(x => x.values.key), ['lamport94', 'knuth84']);
    assert.match(r.records[1].rec.text, /Knuth, D\. \(1984\)\. \*Literate Programming\*/);
});

test('query: mistakes are said (no source, a formula that does not read)', () => {
    assert.ok(queryRecords({}, project()).error);
    assert.ok(queryRecords({ from: 'talk', where: "year >= (" }, project()).error);
    assert.deepEqual(queryRecords({ from: 'nothing' }, project()).records, []);
});

test('query: drawn as the component named like the kind, else as asked, else a list or a table', () => {
    const getMacro = (n) => (n === 'talk' ? { name: 'talk', flow: true } : null);
    assert.equal(queryShape({ from: 'talk' }, {}, getMacro), 'talk');
    assert.equal(queryShape({ from: 'paper' }, {}, getMacro), 'list');
    assert.equal(queryShape({ from: 'data/runs.csv' }, {}, getMacro), 'table');
    assert.equal(queryShape({ from: 'talk', as: 'table' }, {}, getMacro), 'table');
});

test('query: .include and .query written back the same, in edition 5', () => {
    const text = `.project {CV} type:page glversion:5 width:1240 height:1754 grid:20 darkmode:no citestyle:numeric nextid:3
.include {entries.gl}
.page
.query id:1 x:96 y:64 width:1000 height:400 from:talk where:"'selected' in tags" sort:-date limit:5
`;
    const p = parseGl(text);
    assert.deepEqual(p.includes, ['entries.gl']);
    const q = p.slides[0].elements[0];
    assert.equal(q.type, 'query');
    assert.equal(q.where, "'selected' in tags");
    const once = serializeGl({ ...p, projectName: p.name });
    assert.match(once, /\n\.include \{entries\.gl\}\n/);
    assert.match(once, /glversion:5/);
    assert.match(once, /\.query id:1 .*from:talk where:"'selected' in tags" sort:-date limit:5/);
    assert.equal(serializeGl({ ...parseGl(once), projectName: p.name }), once);
});
