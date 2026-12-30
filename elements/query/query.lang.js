// ============================================================
// elements/query/query.lang.js — A query in the language (docs/flow.md,
// step 3): records drawn one under the other. No state, no DOM
// (core/query.js reads the records, core/layouts.js lays them out).
//
//   .query from:talk where:"'selected' in tags" sort:-date limit:5
//   .query from:talk group:year             a heading per year
//   .query from:.bib sort:-year             the bibliography, as a list
//   .query from:data/runs.csv as:table columns:"name, score" original:"/home/me/exp/runs.csv"
//
// A file is read in the project's folder only: 📄 Data file… copies one into
// data/ (like a figure), which follows its original (core/plotData.js).
// from: a kind of record (the lines of the files the project includes,
// .include {entries.gl}), .bib (the project's), a .csv or .json file;
// as: a component (by default the one named like the kind), table or
// list (format:".title, .venue" for its lines).
// ============================================================

import { registerElementLang, BOX } from '../../core/gl/elements.js';

export const QueryLang = registerElementLang({
    type: 'query',
    params: {
        ...BOX,
        from: { kind: 'text', label: 'From', doc: 'a kind of record (talk: the lines .talk … of the included files), .bib, or a .csv / .json file' },
        where: { kind: 'text', label: 'Where', doc: "a formula over the record's fields: year >= 2020 and 'selected' in tags" },
        sort: { kind: 'text', label: 'Sort by', doc: 'fields, comma separated; -date: the latest first' },
        group: { kind: 'text', label: 'Group by', doc: 'a field: a heading for each of its values' },
        limit: { kind: 'number', label: 'At most', min: 0 },
        as: { kind: 'text', label: 'Drawn as', doc: 'a component, table or list (default: the component named like the kind, else a list)' },
        columns: { kind: 'text', label: 'Columns', doc: 'as:table: the fields shown, comma separated' },
        format: { kind: 'text', label: 'Line', doc: 'as:list: each line, the fields by name: **.title**, .venue' },
        gap: { kind: 'number', label: 'Gap', min: 0, default: 16 },
        padding: { kind: 'text', label: 'Padding', doc: 'pixels, or "top right bottom left"' },
        // from: a file: its copy in data/ (a file of the project), following this one
        original: { kind: 'file', label: 'Original file' },
    },
    body: null,
    files: (el) => (/\.(csv|tsv|json)$/i.test(String(el.from || '')) ? [String(el.from)] : []),
    links: (el) => (/\.(csv|tsv|json)$/i.test(String(el.from || '')) ? [{ copy: String(el.from), original: el.original || '', kind: 'data', follow: true }] : []),

    defaults: ({ scale }) => ({
        x: Math.round(96 * scale), y: Math.round(200 * scale),
        width: Math.round(1200 * scale), height: Math.round(400 * scale),
        from: '', gap: 16,
    }),
});
