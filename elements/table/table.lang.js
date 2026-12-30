// ============================================================
// elements/table/table.lang.js — The table element in the language:
// rows of cells (| a | b |), column widths, cell / row / column styles
// and a linked CSV file, written as its indented body. No state, no DOM.
//
//   .table x:100 y:200 width:1000 height:320 header:yes borders:horizontal
//   	.data {data/runs.csv} sync:yes rows:20
//   	.widths 2,1,1
//   	.col 2 align:right format:.2f
//   	.row 1 style:important        (a text style: its settings on words)
//   	| Run | Loss | Time |
// ============================================================

import { registerElementLang, BOX, BOX_STYLE, TEXT_STYLE } from '../../core/gl/elements.js';

/** What a cell, row or column style may set. */
export const STYLE_KEYS = ['style', 'bold', 'italic', 'color', 'bg', 'align', 'format'];

export function quote(v) {
    return /[\s"]/.test(v) ? `"${String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"` : v;
}

export function params(text) {
    const out = {};
    for (const m of text.matchAll(/(\w+):(?:"((?:\\.|[^"\\])*)"|(\S+))/g)) {
        out[m[1]] = m[2] !== undefined ? m[2].replace(/\\(.)/g, '$1') : m[3];
    }
    return out;
}

function encodeCell(text) {
    return String(text ?? '').replace(/\|/g, '\\|').replace(/\n/g, '<br>');
}

function decodeCell(text) {
    return text.replace(/\\\|/g, '|').replace(/<br\s*\/?>/gi, '\n').trim();
}

export function splitRow(line) {
    let s = line.trim();
    if (s.startsWith('|')) s = s.slice(1);
    if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
    return s.split(/(?<!\\)\|/).map(decodeCell);
}

export function rowsOf(el) {
    if (!Array.isArray(el.rows) || !el.rows.length) el.rows = [['']];
    // padded in place: editors keep a reference to this array
    const n = Math.max(...el.rows.map(r => r.length));
    el.rows.forEach(r => { while (r.length < n) r.push(''); });
    return el.rows;
}

export function stylesOf(el) {
    if (!Array.isArray(el.styles)) el.styles = [];
    return el.styles;
}


export const TableLang = registerElementLang({
    type: 'table',
    params: {
        ...BOX,
        header: { kind: 'yesno', label: 'Header row', default: 'yes' },
        borders: { kind: 'choice', label: 'Borders', values: ['horizontal', 'all', 'none'], labels: ['Horizontal', 'All', 'None'], default: 'horizontal' },
        stripes: { kind: 'yesno', label: 'Striped rows', default: 'no' },
        headerBg: { kind: 'color', label: 'Header background' },
        ruleColor: { kind: 'color', label: 'Rule colour' },
        ...TEXT_STYLE,
        ...BOX_STYLE,
    },
    body: 'rows',
    serializeBody(el) {
        const lines = [];
        if (el.data && el.data.src) {
            const extra = [`sync:${el.data.sync === 'no' ? 'no' : 'yes'}`];
            if (el.data.original) extra.push(`original:${quote(el.data.original)}`);
            if (el.data.rows) extra.push(`rows:${el.data.rows}`);
            lines.push(`\t.data {${el.data.src}} ${extra.join(' ')}`);
        }
        if (Array.isArray(el.widths) && el.widths.length) lines.push(`\t.widths ${el.widths.map(w => Math.round(Number(w) * 10) / 10).join(',')}`);
        stylesOf(el).forEach(s => {
            const idx = s.scope === 'cell' ? s.index.join(',') : String(s.index);
            const props = STYLE_KEYS.filter(k => s.props[k] !== undefined).map(k => `${k}:${quote(s.props[k])}`);
            if (props.length) lines.push(`\t.${s.scope} ${idx} ${props.join(' ')}`);
        });
        rowsOf(el).forEach(r => lines.push(`\t| ${r.map(encodeCell).join(' | ')} |`));
        return lines.join('\n');
    },
    parseBody(text, el) {
        const rows = [];
        const styles = [];
        text.split('\n').forEach(line => {
            const t = line.trim();
            let m;
            if ((m = t.match(/^\.data\s*\{([^}]*)\}(.*)$/))) {
                const p = params(m[2]);
                el.data = { src: m[1].trim(), sync: p.sync === 'no' ? 'no' : 'yes' };
                if (p.original) el.data.original = p.original;
                if (Number(p.rows) > 0) el.data.rows = Math.round(Number(p.rows));
            } else if ((m = t.match(/^\.widths\s+([\d.,\s]+)$/))) {
                el.widths = m[1].split(',').map(Number).filter(v => v > 0);
            } else if ((m = t.match(/^\.(row|col|cell)\s+(\d+)(?:\s*,\s*(\d+))?(.*)$/))) {
                const index = m[1] === 'cell' ? [Number(m[2]), Number(m[3] || 1)] : Number(m[2]);
                const p = params(m[4]);
                const props = {};
                STYLE_KEYS.forEach(k => { if (p[k] !== undefined) props[k] = p[k]; });
                if (Object.keys(props).length) styles.push({ scope: m[1], index, props });
            } else if (t.startsWith('|')) {
                rows.push(splitRow(t));
            }
        });
        el.rows = rows.length ? rows : [['']];
        if (styles.length) el.styles = styles;
    },
    // In a version (::lang:fr): the cells' words only (widths, styles, a linked file: the object's).
    versionBody: (el) => rowsOf(el).map(r => `| ${r.map(encodeCell).join(' | ')} |`).join('\n'),
    files: (el) => (el.data && el.data.src ? [el.data.src] : []),
    links: (el) => (el.data && el.data.src ? [{ copy: el.data.src, original: el.data.original || '', kind: 'table', follow: el.data.sync !== 'no' }] : []),
    texts: (el) => rowsOf(el).flat(),

    defaults: ({ scale, dark }) => ({
        x: 0, y: 0,
        width: Math.round(1000 * scale),
        height: Math.round(320 * scale),
        rows: [['Column 1', 'Column 2', 'Column 3'], ['', '', ''], ['', '', '']],
        header: 'yes',
        borders: 'horizontal',
        stripes: 'no',
        fontSize: Math.round(28 * scale),
        fontFamily: 'sans-serif',
        fontColor: dark ? '#f8fafc' : '#0f172a',
        bg: 'transparent',
        borderCol: 'transparent',
        borderWidth: 0,
        borderStyle: 'solid',
    }),
});
