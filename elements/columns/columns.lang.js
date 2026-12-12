// ============================================================
// elements/columns/columns.lang.js — Text in 2-4 columns in the
// language: each column a .column line and its Markdown. No state, no DOM.
//
//   .columns id:12 x:100 y:200 width:1700 height:600 gap:40 divider:line
//   	.column width:60
//   	Left column, **Markdown** and $math$
//   	.column width:40 valign:center align:center
//   	Right column
// ============================================================

import { registerElementLang, BOX, BOX_STYLE, TEXT_STYLE } from '../../core/gl/elements.js';

const VALIGN = ['top', 'center', 'bottom'];

/** The element's columns (two empty ones when it has none). */
export function columnsOf(el) {
    if (!Array.isArray(el.columns) || !el.columns.length) el.columns = [{ width: 50, content: '' }, { width: 50, content: '' }];
    return el.columns;
}

export const ColumnsLang = registerElementLang({
    type: 'columns',
    params: {
        ...BOX,
        gap: { kind: 'number', label: 'Gap', min: 0 },
        divider: { kind: 'choice', label: 'Divider', values: ['none', 'line'], labels: ['None', 'Line'], default: 'none' },
        ...TEXT_STYLE,
        ...BOX_STYLE,
    },
    body: 'columns',
    serializeBody(el) {
        const lines = [];
        columnsOf(el).forEach(c => {
            const params = [`width:${Math.round(Number(c.width) || 0)}`];
            if (c.valign && c.valign !== 'top') params.push(`valign:${c.valign}`);
            if (c.align && c.align !== 'left') params.push(`align:${c.align}`);
            lines.push(`\t.column ${params.join(' ')}`);
            String(c.content || '').split('\n').forEach(line => {
                if (line === '') lines.push('');
                // text starting with ".column" gets one more escape than other dot lines
                else if (/^\\*\.column\b/.test(line)) lines.push(`\t\\\\${line}`);
                else lines.push(`\t${/^\\*\./.test(line) ? '\\' : ''}${line}`);
            });
        });
        return lines.join('\n');
    },
    parseBody(text, el) {
        const cols = [];
        let current = null;
        text.split('\n').forEach(line => {
            const m = line.match(/^\.column\b(.*)$/);
            if (m) {
                current = { width: 0, content: '' };
                const lines = [];
                current._lines = lines;
                for (const [, k, v] of m[1].matchAll(/(\w+):(\S+)/g)) {
                    if (k === 'width') current.width = Number(v) || 0;
                    if (k === 'valign' && VALIGN.includes(v)) current.valign = v;
                    if (k === 'align' && ['left', 'center', 'right'].includes(v)) current.align = v;
                }
                cols.push(current);
                return;
            }
            if (!current) {  // text before any .column: the first column
                current = { width: 0, content: '', _lines: [] };
                cols.push(current);
            }
            // the file reader took one backslash off; the other was this escape (writer above)
            current._lines.push(line.replace(/^\\(\\*\.column\b)/, '$1'));
        });
        cols.forEach(c => {
            c.content = c._lines.join('\n').replace(/^\n+|\n+$/g, '');
            delete c._lines;
            if (!(c.width > 0)) c.width = Math.round(100 / cols.length);
        });
        el.columns = cols.length ? cols : [{ width: 50, content: '' }, { width: 50, content: '' }];
    },

    // In a version (::lang:fr): the columns' words; their widths and alignment stay the object's.
    versionBody(el) {
        const lines = [];
        columnsOf(el).forEach(c => {
            lines.push('.column');
            String(c.content || '').split('\n').forEach(line => lines.push(/^\\*\.column\b/.test(line) ? `\\${line}` : line));
        });
        return lines.join('\n');
    },
    // in a version only the words are its own: the rest of an edit (a column's width) goes to the object, shared
    shareFromVersion(value, el) {
        if (!Array.isArray(value) || !Array.isArray(el.columns)) return;
        value.forEach((c, i) => {
            if (!el.columns[i] || !c) return;
            Object.keys({ ...el.columns[i], ...c }).forEach(k => {
                if (k === 'content') return;
                if (c[k] === undefined) delete el.columns[i][k]; else el.columns[i][k] = c[k];
            });
        });
    },
    readVersionBody(text, out) {
        const read = {};
        ColumnsLang.parseBody(text, read);
        const own = Array.isArray(out.columns) ? out.columns : [];
        out.columns = read.columns.map((c, i) => (own[i] ? { ...own[i], content: c.content } : c));
    },

    texts: (el) => columnsOf(el).map(c => c.content || ''),

    defaults: ({ scale, dark }) => ({
        x: 0, y: 0,
        width: Math.round(1400 * scale),
        height: Math.round(400 * scale),
        gap: Math.round(48 * scale),
        columns: [{ width: 50, content: 'Left column' }, { width: 50, content: 'Right column' }],
        fontSize: Math.round(32 * scale),
        fontFamily: 'sans-serif',
        fontColor: dark ? '#f8fafc' : '#0f172a',
        bg: 'transparent',
        borderCol: 'transparent',
        borderWidth: 0,
        borderStyle: 'solid',
    }),
});
