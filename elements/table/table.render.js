// ============================================================
// elements/table/table.render.js — Drawing a table: its cells' Markdown
// with their styles and number formats. Only the render context
// (core/draw.js).
// ============================================================

import { rowsOf, stylesOf } from './table.lang.js';

export function colCount(el) {
    return rowsOf(el)[0].length;
}

export function shares(el) {
    const n = colCount(el);
    const w = Array.isArray(el.widths) && el.widths.length === n ? el.widths.map(Number) : Array(n).fill(1);
    const total = w.reduce((s, v) => s + (v > 0 ? v : 1), 0) || 1;
    return w.map(v => (v > 0 ? v : 1) / total);
}

export function findStyle(el, scope, index) {
    const key = JSON.stringify(index);
    return stylesOf(el).find(s => s.scope === scope && JSON.stringify(s.index) === key);
}

/** Effective style of a cell (1-based r, c): column < row < cell. */
export function cellStyle(el, r, c) {
    const out = {};
    const apply = (s) => { if (s) Object.assign(out, s.props); };
    apply(findStyle(el, 'col', c));
    apply(findStyle(el, 'row', r));
    apply(findStyle(el, 'cell', [r, c]));
    return out;
}


// ---------- number formats: %.2f  %.3e  %.4g  %d  %.1%% ----------

export function formatNumber(text, fmt) {
    const raw = String(text ?? '').trim();
    if (!fmt || raw === '' || !/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(raw)) return text;
    const v = Number(raw);
    const m = String(fmt).match(/^%(\.(\d+))?([fegd%])$/);
    if (!m) return text;
    const p = m[2] !== undefined ? Number(m[2]) : 2;
    switch (m[3]) {
        case 'f': return v.toFixed(p);
        case 'e': return v.toExponential(p);
        case 'g': return String(Number(v.toPrecision(Math.max(1, p))));
        case 'd': return String(Math.round(v));
        case '%': return `${(v * 100).toFixed(p)}%`;
        default: return text;
    }
}


/**
 * The table's DOM in domEl. editing: [r, c] of the cell typed in (shown as
 * written); active: [r, c] of the cell the panel styles (on the canvas).
 */
export function buildTable(domEl, el, rx, { editing = null, active = null } = {}) {
    const rows = rowsOf(el);
    const table = document.createElement('table');
    table.className = `gl-table borders-${el.borders || 'horizontal'}${el.stripes === 'yes' ? ' stripes' : ''}`;
    // Colours may be theme colours (@primary, @accent/40): resolved to CSS
    table.style.setProperty('--rule', rx.color(el.ruleColor || el.fontColor || '#0f172a'));
    table.style.setProperty('--header-bg', rx.color(el.headerBg || 'transparent'));
    const colgroup = document.createElement('colgroup');
    shares(el).forEach(f => {
        const col = document.createElement('col');
        col.style.width = `${(f * 100).toFixed(2)}%`;
        colgroup.appendChild(col);
    });
    table.appendChild(colgroup);
    const body = document.createElement('tbody');
    rows.forEach((row, ri) => {
        const tr = document.createElement('tr');
        const isHeader = el.header !== 'no' && ri === 0;
        if (isHeader) tr.className = 'gl-table-header';
        row.forEach((text, ci) => {
            const cell = document.createElement(isHeader ? 'th' : 'td');
            cell.dataset.r = String(ri + 1);
            cell.dataset.c = String(ci + 1);
            const st = cellStyle(el, ri + 1, ci + 1);
            // a text style first (style:important), the part's own settings over it
            if (st.style && rx.wordStyle) cell.style.cssText += rx.wordStyle(st.style);
            if (st.bold === 'yes') cell.style.fontWeight = '700';
            else if (st.bold === 'no') cell.style.fontWeight = '400';
            if (st.italic === 'yes') cell.style.fontStyle = 'italic';
            if (st.color) cell.style.color = rx.color(st.color);
            if (st.bg) cell.style.background = rx.color(st.bg);
            if (st.align) cell.style.textAlign = st.align;
            if (active && active[0] === ri + 1 && active[1] === ci + 1) cell.classList.add('gl-cell-active');
            if (editing && editing[0] === ri + 1 && editing[1] === ci + 1) {
                cell.contentEditable = 'true';
                cell.classList.add('gl-cell-editing');
                cell.innerText = text;
            } else {
                const shown = formatNumber(text, cellStyle(el, ri + 1, ci + 1).format);
                try {
                    rx.markdown(cell, shown);
                } catch (err) {
                    cell.textContent = shown;
                }
            }
            tr.appendChild(cell);
        });
        body.appendChild(tr);
    });
    table.appendChild(body);
    domEl.replaceChildren(table);
    return table;
}


export const TableRender = {
    className: 'element-table', // the box's class (text-styles.css)
    renderDom(domEl, el, { rx, active = null }) {
        domEl.style.fontSize = `${el.fontSize}px`;
        domEl.style.fontFamily = rx.font(el.fontFamily);
        domEl.style.color = el.fontColor;
        buildTable(domEl, el, rx, { active });
    },

    exportInner(el, { rx }) {
        const div = document.createElement('div');
        buildTable(div, el, rx);
        return div.innerHTML;
    },
};
