// ============================================================
// core/query.js — What a .query shows (docs/flow.md, step 3): records
// from a source, filtered, sorted, grouped and cut, drawn one under the
// other as instances of a component, a table or a list.
//
//   .include {entries.gl}              records: lines like .talk title:… date:…
//   .query from:talk where:"'selected' in tags" sort:-date limit:5
//   .query from:talk group:year as:talk
//   .query from:.bib sort:-year        the project's bibliography, as a list
//   .query from:data/runs.csv as:table columns:"name, score"
//
// A record is { kind, fields, text }: an included line's component name,
// its settings and its words; a .bib entry (kind bib, key and fields); a
// row of a .csv or an object of a .json. Numbers read as numbers; tags is
// a list (comma separated). where is a formula (core/liveEngine.js) over
// the record's fields and the project's variables.
//
// The result is laid out like a component that flows (core/layouts.js
// layoutComponent): queryParts gives { macro: { flow, gap, padding },
// children } as resolveInstance does for an instance.
// ============================================================

import { state } from './state.js';
import { ElementRegistry } from './registry.js';
import { compileFormula } from './liveEngine.js';
import { dataTable } from './plotData.js';
import { decodeLatex, formatFullReference } from './citations.js';
import { substituteParams } from './inlineCalls.js';
import { parseGlElements } from './gl/glformat.js';
import { FLOW_ROOT } from './gl/glue.js';

// the project's variables, for where: (core/variables.js sets it: it needs the page, this module doesn't)
let variablesOf = () => ({});
export function setQueryVariables(fn) {
    variablesOf = fn;
}

/** The records of an included file's text: its component lines ({ kind, fields, text }). */
export function readRecords(text, source = '') {
    const els = parseGlElements(text, 0);
    const other = els.find(el => el.type !== 'macro');
    if (other) throw new Error(`An included file holds entries (.talk title:… date:…), not .${other.type}`);
    return els
        .map(el => ({ kind: el.ref, fields: { ...(el.args || {}) }, ...(el.text ? { text: el.text } : {}), source }));
}

const NUMBER_RE = /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i;
const typed = (v) => (typeof v === 'string' && NUMBER_RE.test(v.trim()) ? Number(v) : v);

/** A record's fields as a formula sees them: numbers as numbers, tags as a list, its words as text. */
function env(rec) {
    const out = {};
    for (const [k, v] of Object.entries(rec.fields)) {
        out[k] = k === 'tags' ? String(v).split(',').map(s => s.trim()).filter(Boolean) : typed(v);
    }
    if (rec.text !== undefined && out.text === undefined) out.text = rec.text;
    out.kind = rec.kind;
    return out;
}

/** The source's records: { records } or { loading } or { error }. */
function sourceRecords(from, p) {
    const src = String(from || '').trim();
    if (!src) return { error: 'Say where the records come from: from:talk (a kind of record), from:.bib, from:data.csv' };
    if (src === '.bib') {
        const entries = p.bibEntries || {};
        return {
            records: Object.entries(entries).map(([key, e]) => {
                const fields = { key, type: e.type };
                for (const [k, v] of Object.entries(e)) if (k !== 'type') fields[k] = decodeLatex(String(v));
                return { kind: 'bib', fields, text: formatFullReference(key, e) };
            }),
        };
    }
    if (/\.(csv|tsv|json)$/i.test(src)) {
        const t = dataTable(src, p);
        if (!t) return { loading: true };
        if (t.error) return { error: t.error }; // not there, or outside the project's folder (backend/sandbox.py)
        if (t.json !== undefined) {
            const list = Array.isArray(t.json) ? t.json : Array.isArray(t.json && t.json.records) ? t.json.records : null;
            if (!list) return { error: `${src} holds no list of records` };
            return { records: list.filter(o => o && typeof o === 'object').map(o => ({ kind: 'data', fields: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Array.isArray(v) ? v.join(', ') : String(v ?? '')])) })) };
        }
        const header = (t.header || []).map(String);
        return { records: (t.rows || []).map(r => ({ kind: 'data', fields: Object.fromEntries(header.map((h, i) => [h, String(r[i] ?? '')])) })) };
    }
    if (!/^[A-Za-z][\w-]*$/.test(src)) return { error: `from:${src} — a kind of record (talk), .bib, or a .csv / .json file` };
    return { records: (p._records || []).filter(r => r.kind === src) };
}

/** Compares two values: numbers as numbers, the rest as words (empty last). */
function compare(a, b) {
    const ea = a === undefined || a === '', eb = b === undefined || b === '';
    if (ea || eb) return ea === eb ? 0 : ea ? 1 : -1;
    if (typeof a === 'number' && typeof b === 'number') return a - b;
    return String(a).localeCompare(String(b), undefined, { numeric: true });
}

/**
 * The records query `el` shows, in order: { records: [{ rec, values, group }] }
 * or { error } / { loading }.
 */
export function queryRecords(el, p = state) {
    const got = sourceRecords(el.from, p);
    if (!got.records) return got;
    let rows = got.records.map(rec => ({ rec, values: env(rec) }));
    const where = String(el.where || '').trim();
    if (where) {
        const f = compileFormula(where);
        if (f.error) return { error: `where: ${f.error.message}` };
        const vars = (() => { try { return variablesOf(p) || {}; } catch (e) { return {}; } })();
        try {
            rows = rows.filter(r => {
                // a field a record doesn't have: empty (tags: no tags)
                const blanks = Object.fromEntries((f.names || []).map(n => [n, n === 'tags' ? [] : '']));
                const v = f.exec(Object.assign(Object.create(null), blanks, vars, r.values));
                return Array.isArray(v) ? v.length > 0 : Boolean(v);
            });
        } catch (e) {
            return { error: `where: ${e.message}` };
        }
    }
    // sort:-date,title  (- : the largest first)
    const keys = String(el.sort || '').split(',').map(s => s.trim()).filter(Boolean)
        .map(s => (s.startsWith('-') ? { k: s.slice(1), dir: -1 } : { k: s.replace(/^\+/, ''), dir: 1 }));
    const group = String(el.group || '').trim();
    if (group && !keys.some(k => k.k === group)) keys.unshift({ k: group, dir: 1 });
    if (keys.length) {
        rows = rows.map((r, i) => ({ ...r, i })).sort((a, b) => {
            for (const { k, dir } of keys) {
                const c = compare(a.values[k], b.values[k]);
                if (c) return c * dir;
            }
            return a.i - b.i;
        });
    }
    const limit = Number(el.limit);
    if (limit > 0) rows = rows.slice(0, Math.round(limit));
    if (group) rows.forEach(r => { r.group = r.values[group] === undefined ? '' : String(r.values[group]); });
    return { records: rows };
}

/** What a query's records are drawn as: as:, else the component named like the kind, else a list. */
export function queryShape(el, p = state, getMacro = () => null) {
    const as = String(el.as || '').trim();
    if (as) return as;
    const from = String(el.from || '').trim();
    if (/^[A-Za-z][\w-]*$/.test(from) && getMacro(from, p)) return from;
    return /\.(csv|tsv|json)$/i.test(from) ? 'table' : 'list';
}

const newOf = (type, props) => ({ ...ElementRegistry.get(type).defaults(), ...props });

const asArg = (v) => (Array.isArray(v) ? v.join(', ') : String(v ?? ''));

/**
 * The parts query `el` shows ({ macro, children, error, loading, count }):
 * `macro` is how they are laid out (a component that flows: its gap, its padding).
 */
export function queryParts(el, p = state, getMacro = () => null) {
    const macro = { flow: true, gap: el.gap !== undefined && el.gap !== '' ? Number(el.gap) : 16, padding: el.padding || 0, width: 100, height: 100 };
    const out = { macro, children: [], error: null };
    const res = queryRecords(el, p);
    if (res.error) return { ...out, error: res.error };
    if (res.loading) return { ...out, loading: true };
    const rows = res.records;
    out.count = rows.length;
    const shape = queryShape(el, p, getMacro);
    const children = [];
    const heading = (g) => newOf('text', { content: `### ${g}`, name: undefined });
    if (shape === 'table') {
        const cols = String(el.columns || '').split(',').map(s => s.trim()).filter(Boolean);
        const names = cols.length ? cols : [...new Set(rows.flatMap(r => Object.keys(r.rec.fields)))];
        const cell = (r, c) => asArg(r.rec.fields[c] ?? (c === 'text' ? r.rec.text : ''));
        const tableOf = (list) => newOf('table', { rows: [names, ...list.map(r => names.map(c => cell(r, c)))], colWidths: undefined });
        if (el.group) groups(rows).forEach(([g, list]) => children.push(heading(g), tableOf(list)));
        else if (rows.length) children.push(tableOf(rows));
    } else if (shape === 'list') {
        const format = el.format ? String(el.format) : null;
        const line = (r) => `- ${format ? substituteParams(format, Object.fromEntries(Object.entries(r.values).map(([k, v]) => [k, asArg(v)]))) : r.rec.kind === 'bib' ? r.rec.text : asArg(r.values.title ?? r.rec.text ?? '')}`;
        const listOf = (list) => newOf('text', { content: list.map(line).join('\n') });
        if (el.group) groups(rows).forEach(([g, list]) => children.push(heading(g), listOf(list)));
        else if (rows.length) children.push(listOf(rows));
    } else {
        if (!getMacro(shape, p)) return { ...out, error: `No component "${shape}" to draw the records with` };
        const inst = (r) => ({
            type: 'macro', ref: shape, x: 0, y: 0, width: 100, height: 100, overrides: [], extras: [],
            args: Object.fromEntries(Object.entries(r.rec.fields).map(([k, v]) => [k, asArg(v)])),
            ...(r.rec.text !== undefined ? { text: r.rec.text } : {}),
        });
        let last;
        rows.forEach(r => {
            if (el.group && r.group !== last) { children.push(heading(r.group)); last = r.group; }
            children.push(inst(r));
        });
    }
    // no ids, no names: they are the query's, drawn only
    children.forEach(c => { delete c.id; if (!c.name) delete c.name; c.on = FLOW_ROOT; delete c.ownSize; });
    out.children = children;
    return out;
}

/** Rows in their groups, in order: [[value, rows]]. */
function groups(rows) {
    const out = [];
    rows.forEach(r => {
        const last = out[out.length - 1];
        if (last && last[0] === r.group) last[1].push(r);
        else out.push([r.group, [r]]);
    });
    return out;
}
