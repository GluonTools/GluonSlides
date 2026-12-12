// ============================================================
// elements/table/table.js — Tables: cells with Markdown and math, a
// header row, borders (none / horizontal, as in papers / all), striped
// rows, and per row / column / cell: bold, italic, colour, background,
// alignment, and a number format for columns. A CSV can be imported
// once, or linked: the table then follows the file (data/<name>.csv, a
// copy kept up to date from the original, like linked figures).
//
//   .table id:30 x:100 y:300 width:1200 height:400 header:yes borders:horizontal
//   	.data {data/results.csv} sync:yes original:"/home/me/run/results.csv"
//   	.widths 40,30,30
//   	.row 1 bold:yes bg:#eeeeee
//   	.col 3 align:right format:%.2e
//   	.cell 2,3 color:#cc0000
//   	| Method | Iterations | Error |
//   	| NGD | 120 | 0.00123 |
//
// Rows and columns count from 1. The cells are always written (also for
// a linked table: the .gl stays complete; a | in a cell is \|, a line
// break <br>). Canvas: double-click a cell to edit it (Tab / Shift+Tab,
// Enter: next cell / previous / below; Esc or a click outside: done); a
// click picks the cell the panel styles; handles on the top edge change
// column widths. Pasting cells copied from a spreadsheet makes a table.
// ============================================================

import { linkedCopies } from '../../core/projectLinks.js';
import { refreshLinkedTables } from '../../core/linkedFiles.js';
import { state, pyApi, forEachElementDeep } from '../../core/state.js';
import { clickedWord, selectWord } from '../clickedWord.js';
import { liveEdit, liveSource, liveStop } from '../../editor-core/liveText.js';
import { colorField } from '../host.js';
import { ElementRegistry } from '../../core/registry.js';
import { TableLang, STYLE_KEYS, splitRow, rowsOf, stylesOf } from './table.lang.js';
import { TableRender, buildTable, colCount, shares, findStyle, cellStyle, formatNumber } from './table.render.js';
import { renderContext } from '../../core/renderContext.js';
import { escapeHtml } from '../../core/render.js';
import { styleNames } from '../../core/defaults.js';
import { fontOptions } from '../text/text.js';
import { busy } from '../host.js';
import { flashSaveIndicator } from '../../editor-core/saving.js';
import { commit } from '../../editor-core/edits.js';
import { EVENT, emit, on } from '../../core/events.js';

// A big CSV shows its first rows (header included): a slide can't show
// thousands, and drawing them would freeze the app. `rows:N` on .data.
export { splitRow, rowsOf, formatNumber };
export const DEFAULT_CSV_ROWS = 20;
const MIN_SHARE = 0.05;

// Transient (not saved): the cell the panel styles, per table id; and what it styles.
const activeCell = new Map();
let styleScope = 'cell';
let panelTable = null;

function notifyContentChanged() {
    emit(EVENT.slideEdited);
}

// ---------- styles ----------

function setStyle(el, scope, index, key, value) {
    let s = findStyle(el, scope, index);
    if (!s) {
        s = { scope, index, props: {} };
        stylesOf(el).push(s);
    }
    if (value === '' || value === null || value === undefined) delete s.props[key];
    else s.props[key] = value;
    if (!Object.keys(s.props).length) el.styles = stylesOf(el).filter(x => x !== s);
}

/** Shifts style indices when rows / columns are inserted (+1) or removed (-1). */
function shiftStyles(el, axis, at, delta) {
    el.styles = stylesOf(el).filter(s => {
        const idx = s.scope === 'cell' ? s.index[axis === 'row' ? 0 : 1] : s.scope === axis ? s.index : null;
        if (idx === null) return true;
        if (delta < 0 && idx === at) return false;
        if (idx >= at + (delta > 0 ? 0 : 1)) {
            if (s.scope === 'cell') s.index[axis === 'row' ? 0 : 1] += delta;
            else s.index += delta;
        }
        return true;
    });
}

// ---------- editing cells ----------

function commitCell(domEl, el) {
    const cell = domEl.querySelector('.gl-cell-editing');
    if (cell) {
        const r = Number(cell.dataset.r) - 1;
        const c = Number(cell.dataset.c) - 1;
        if (rowsOf(el)[r]) el.rows[r][c] = liveSource(cell).replace(/\n$/, '');
        liveStop(cell);
    }
    domEl.classList.remove('editing-mode');
    delete domEl.dataset.editingCell;
    commit();
}

function editCell(domEl, el, r, c, word = null) {
    if (el.data && el.data.src) {
        flashSaveIndicator(`Linked to ${el.data.src}: edit the file, or Unlink the table`);
        return;
    }
    activeCell.set(el.id, [r, c]);
    domEl.classList.add('editing-mode');
    domEl.dataset.editingCell = `${r},${c}`;
    buildTable(domEl, el, renderContext('canvas'), { editing: [r, c], active: activeCell.get(el.id) });
    const cell = domEl.querySelector('.gl-cell-editing');
    if (!cell) return;
    const rows = rowsOf(el);
    const move = (dr, dc, grow) => {
        commitCell(domEl, el);
        let nr = r + dr;
        let nc = c + dc;
        const ncols = colCount(el);
        if (nc > ncols) { nc = 1; nr += 1; }
        if (nc < 1) { nc = ncols; nr -= 1; }
        if (nr > rows.length) {
            if (!grow) { notifyContentChanged(); return; }
            rows.push(Array(ncols).fill(''));
        }
        if (nr < 1) nr = 1;
        editCell(domEl, el, nr, nc);
    };
    cell.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            commitCell(domEl, el);
            notifyContentChanged();
        } else if (e.key === 'Tab') {
            e.preventDefault();
            e.stopPropagation();
            move(0, e.shiftKey ? -1 : 1, !e.shiftKey);
        } else if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            e.stopPropagation();
            move(1, 0, false);
        }
    });
    cell.addEventListener('blur', () => {
        setTimeout(() => {
            if (domEl.classList.contains('editing-mode') && !domEl.contains(document.activeElement)) {
                commitCell(domEl, el);
                notifyContentChanged();
            }
        }, 0);
    });
    // its source, shown as it looks (editor-core/liveText.js); after the keys above (Enter: the next row)
    liveEdit(cell, (rows[r - 1] && rows[r - 1][c - 1]) || '', (source) => { rows[r - 1][c - 1] = source; commit(); });
    cell.focus();
    selectWord(cell, word); // the double-clicked word, else the caret at the end
}

// ---------- rows and columns ----------

function addRow(el, after) {
    const rows = rowsOf(el);
    rows.splice(after, 0, Array(colCount(el)).fill(''));
    shiftStyles(el, 'row', after + 1, +1);
}

function addCol(el, after) {
    rowsOf(el).forEach(r => r.splice(after, 0, ''));
    if (Array.isArray(el.widths) && el.widths.length === colCount(el) - 1) {
        el.widths.splice(after, 0, Math.round(100 / colCount(el)));
    }
    shiftStyles(el, 'col', after + 1, +1);
}

function deleteRow(el, r) {
    const rows = rowsOf(el);
    if (rows.length <= 1) return;
    rows.splice(r - 1, 1);
    shiftStyles(el, 'row', r, -1);
}

function deleteCol(el, c) {
    if (colCount(el) <= 1) return;
    rowsOf(el).forEach(r => r.splice(c - 1, 1));
    if (Array.isArray(el.widths)) el.widths.splice(c - 1, 1);
    shiftStyles(el, 'col', c, -1);
}

// ---------- .gl ----------

// ---------- CSV ----------

async function chooseCsv() {
    const api = pyApi();
    if (!api || typeof api.select_table_file !== 'function') return null;
    const res = await api.select_table_file();
    return res && res.success ? res.path : null;
}

function sizeToFit(el) {
    // keep the box; a new table from a file gets room for its rows
    const rows = rowsOf(el).length;
    const want = Math.round(rows * (Number(el.fontSize) || 28) * 1.9);
    if (want > el.height) el.height = Math.min(want, state.slideHeight - el.y);
}

let syncBusy = false;

/** Re-reads linked CSVs that changed (force: all of them). */
export async function syncLinkedTables({ force = false } = {}) {
    if (syncBusy) return 0;
    syncBusy = true;
    try {
        const changed = await refreshLinkedTables(state, pyApi(), { force }); // core/linkedFiles.js
        if (changed) {
            commit({ redraw: 'panel' });
        }
        return changed;
    } finally {
        syncBusy = false;
    }
}

let syncTimer = null;

export function startTableSync(intervalMs = 3000) {
    if (syncTimer) return;
    const tick = () => {
        const editor = document.getElementById('editor-view');
        if (editor && editor.classList.contains('active') && !document.hidden) syncLinkedTables();
    };
    syncTimer = setInterval(tick, intervalMs);
    window.addEventListener('focus', tick);
}

/** Cells of pasted text: tab-separated (a spreadsheet), a Markdown table,
 *  or CSV (comma or semicolon, with "quoted, cells"). [] when empty. */
export function parseCellsText(text) {
    const t = String(text || '').replace(/^﻿/, '').replace(/\r\n?/g, '\n').replace(/\n+$/, '');
    if (!t.trim()) return [];
    const lines = t.split('\n');
    let rows;
    if (lines.every(l => /^\s*\|.*\|\s*$/.test(l))) {
        rows = lines.filter(l => !/^\s*\|[\s:|-]+\|\s*$/.test(l)).map(l => splitRow(l.trim()));
    } else {
        const first = lines.slice(0, 20).join('\n');
        const count = (ch) => (first.match(new RegExp(ch, 'g')) || []).length;
        const delim = count('\t') ? '\t' : count(';') > count(',') ? ';' : ',';
        rows = [];
        let row = [], cell = '', quoted = false;
        for (let i = 0; i < t.length; i++) {
            const ch = t[i];
            if (quoted) {
                if (ch === '"' && t[i + 1] === '"') { cell += '"'; i++; }
                else if (ch === '"') quoted = false;
                else cell += ch;
            } else if (ch === '"' && cell === '') quoted = true;
            else if (ch === delim) { row.push(cell); cell = ''; }
            else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
            else cell += ch;
        }
        row.push(cell);
        rows.push(row);
        rows = rows.map(r => r.map(c => c.trim()));
    }
    const n = Math.max(...rows.map(r => r.length));
    return rows.map(r => [...r, ...Array(n - r.length).fill('')]);
}

/** Props for a new table holding `rows`: the box grows to fit them. */
export function propsForRows(rows, extra = {}) {
    const scale = state.slideWidth / 1920;
    const cols = rows.length ? rows[0].length : 1;
    const fontSize = Math.round(28 * scale);
    return {
        rows,
        width: Math.round(Math.min(state.slideWidth * 0.85, Math.max(1000 * scale, cols * 200 * scale))),
        height: Math.round(Math.min(state.slideHeight * 0.8, Math.max(120 * scale, rows.length * fontSize * 1.9))),
        ...extra,
    };
}

/**
 * Props for a table made from a CSV file. Linked (copied into data/,
 * following the original) when the project is saved; otherwise the
 * cells are imported once. null if the file can't be read.
 */
export async function tablePropsFromCsv(path) {
    const api = pyApi();
    if (!api || !path) return null;
    if (state.projectFolder && typeof api.link_table_file === 'function') {
        const res = await busy(`Reading ${path.split(/[/\\]/).pop()}…`, api.link_table_file(state.projectFolder, path, DEFAULT_CSV_ROWS, linkedCopies()));
        if (res && res.success) {
            const partial = res.total > res.rows.length;
            flashSaveIndicator(partial ? `Linked to ${res.relative_path}: its first ${res.rows.length} of ${res.total} rows (more in the panel)` : `Linked to ${res.relative_path} ✓`);
            return propsForRows(res.rows, {
                data: { src: res.relative_path, sync: 'yes', original: res.original, ...(partial ? { rows: res.rows.length } : {}) },
                _mtime: res.mtime, _total: res.total,
            });
        }
    }
    const res = await busy(`Reading ${path.split(/[/\\]/).pop()}…`, api.read_table_file(state.projectFolder || '', path, DEFAULT_CSV_ROWS));
    if (!res || !res.success) {
        flashSaveIndicator(`Could not read ${path}${res && res.error ? ': ' + res.error : ''}`);
        return null;
    }
    flashSaveIndicator(res.total > res.rows.length
        ? `Imported the first ${res.rows.length} of ${res.total} rows (save the project to link the table to the file)`
        : 'Imported (save the project to link the table to the file)');
    return propsForRows(res.rows);
}

/** The "From pasted cells" dialog: resolves to rows, or null. */
async function askPastedCells() {
    let initial = '';
    try {
        const api = pyApi();
        const clip = api && typeof api.read_clipboard === 'function' ? await api.read_clipboard() : null;
        if (clip && typeof clip.text === 'string' && /[\t,;|]/.test(clip.text)) initial = clip.text;
    } catch (e) { /* no clipboard: an empty box */ }
    return new Promise((resolve) => {
        const back = document.createElement('div');
        back.className = 'modal-backdrop show';
        back.id = 'table-paste-modal';
        back.innerHTML = `
            <div class="modal" style="width: 560px;">
                <h3>Table from pasted cells</h3>
                <p class="prop-hint">Paste cells copied from a spreadsheet, a CSV or a Markdown table.</p>
                <textarea class="prop-control table-paste-text" rows="10" spellcheck="false"
                    placeholder="Method&#9;Iterations&#9;Error&#10;NGD&#9;120&#9;0.00123"></textarea>
                <label class="prop-check"><input type="checkbox" class="table-paste-header" checked> The first row is a header</label>
                <div class="prop-hint table-paste-status"></div>
                <div class="modal-actions">
                    <button class="btn btn-secondary" data-paste="cancel">Cancel</button>
                    <button class="btn btn-primary" data-paste="ok">Create table</button>
                </div>
            </div>`;
        document.body.appendChild(back);
        const area = back.querySelector('.table-paste-text');
        const status = back.querySelector('.table-paste-status');
        const ok = back.querySelector('[data-paste="ok"]');
        area.value = initial;
        const update = () => {
            const rows = parseCellsText(area.value);
            ok.disabled = !rows.length;
            status.textContent = rows.length ? `${rows.length} row${rows.length > 1 ? 's' : ''} × ${rows[0].length} column${rows[0].length > 1 ? 's' : ''}` : 'Nothing pasted yet';
        };
        const done = (value) => {
            back.remove();
            window.removeEventListener('keydown', onKey, true);
            resolve(value);
        };
        const onKey = (e) => {
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(null); }
        };
        area.addEventListener('input', update);
        back.addEventListener('click', (e) => {
            const b = e.target.closest('[data-paste]');
            if (e.target === back || (b && b.dataset.paste === 'cancel')) done(null);
            else if (b && b.dataset.paste === 'ok' && !ok.disabled) {
                done({ rows: parseCellsText(area.value), header: back.querySelector('.table-paste-header').checked ? 'yes' : 'no' });
            }
        });
        window.addEventListener('keydown', onKey, true);
        update();
        area.focus();
    });
}

/** Rows × columns for a drawn box (about 320 × 100 px cells at 1920 wide:
 *  the usual 1000 × 320 box is 3 × 3). */
function gridForBox(w, h) {
    const scale = state.slideWidth / 1920;
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    return { rows: clamp(Math.round(h / (100 * scale)), 1, 40), cols: clamp(Math.round(w / (320 * scale)), 1, 12) };
}

/** Cells from text copied in a spreadsheet (tab-separated rows), or null. */
export function rowsFromClipboardText(text) {
    const lines = String(text || '').replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
    if (lines.length < 2 || !lines.every(l => l.includes('\t'))) return null;
    const rows = lines.map(l => l.split('\t'));
    const n = rows[0].length;
    if (n < 2 || !rows.every(r => r.length === n)) return null;
    return rows;
}

// ---------- the panel's colour / format fields (change events) ----------

document.addEventListener('change', (e) => {
    const t = e.target;
    if (!panelTable || !t.dataset) return;
    const el = panelTable;
    if (t.dataset.tableStyle) {
        const [r, c] = activeCell.get(el.id) || [1, 1];
        const index = styleScope === 'row' ? r : styleScope === 'col' ? c : [r, c];
        setStyle(el, styleScope, index, t.dataset.tableStyle, t.value === 'transparent' ? '' : t.value);
    } else if (t.dataset.tableRows !== undefined) {
        const n = Math.max(1, Math.round(Number(t.value) || 0));
        if (!el.data) return;
        el.data.rows = n;
        commit();
        syncLinkedTables({ force: true }).then(() => notifyContentChanged());
        return;
    } else if (t.dataset.tableFormat !== undefined) {
        const [, c] = activeCell.get(el.id) || [1, 1];
        setStyle(el, 'col', c, 'format', t.value.trim());
    } else if (t.dataset.tableScope) {
        styleScope = t.value;
    } else {
        return;
    }
    commit({ redraw: 'panel' });
});

// ---------- the element ----------

const TableElement = {
    lang: TableLang, // what it is in a .gl file: table.lang.js
    label: 'Add Table',
    icon: '▦',
    className: TableRender.className,
    category: 'text', // the Text ▾ menu

    // Text ▾: draw the box (its grid follows the size), or start from a
    // CSV file (linked) or from pasted cells.
    variants: [
        { id: 'draw', label: 'Table (draw it)', icon: '▦', create: 'box', preset: () => ({}) },
        {
            id: 'csv', label: 'Table from a CSV file…', icon: '📄', preset: () => ({}),
            async pick() {
                return tablePropsFromCsv(await chooseCsv());
            },
        },
        {
            id: 'paste', label: 'Table from pasted cells…', icon: '📋', preset: () => ({}),
            async pick() {
                const got = await askPastedCells();
                return got && propsForRows(got.rows, { header: got.header });
            },
        },
    ],

    boxGuides: gridForBox,

    /** A drawn box: a grid sized to it, with a header row. */
    fromPoints([a, b]) {
        const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]);
        const width = Math.abs(b[0] - a[0]), height = Math.abs(b[1] - a[1]);
        const { rows, cols } = gridForBox(width, height);
        const cells = Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => (r === 0 ? `Column ${c + 1}` : '')));
        return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height), rows: cells };
    },

    renderDom(domEl, el, ctx) {
        // Drawing: table.render.js; on the canvas, cells edited in place and the panel's cell.
        if (ctx.context === 'canvas') {
            domEl.ondblclick = (e) => {
                e.stopPropagation();
                const cell = e.target.closest('td, th');
                if (!cell) return;
                if (domEl.classList.contains('editing-mode')) {
                    // a double-click in the cell being edited selects a word
                    if (cell.classList.contains('gl-cell-editing')) return;
                    commitCell(domEl, el);
                }
                editCell(domEl, el, Number(cell.dataset.r), Number(cell.dataset.c), clickedWord(cell, e));
            };
            domEl.addEventListener('click', (e) => {
                const cell = e.target.closest('td, th');
                if (!cell || domEl.classList.contains('editing-mode')) return;
                const rc = [Number(cell.dataset.r), Number(cell.dataset.c)];
                const prev = activeCell.get(el.id);
                if (prev && prev[0] === rc[0] && prev[1] === rc[1]) return;
                activeCell.set(el.id, rc);
                notifyContentChanged();  // the panel shows that cell
            });
            const editing = domEl.dataset.editingCell;
            if (domEl.classList.contains('editing-mode') && editing) {
                const [r, c] = editing.split(',').map(Number);
                TableRender.renderDom(domEl, el, ctx); // the font
                editCell(domEl, el, r, c);
                return;
            }
        }
        TableRender.renderDom(domEl, el, { ...ctx, active: ctx.context === 'canvas' ? activeCell.get(el.id) : null });
    },

    commitEditing(domEl, el) {
        commitCell(domEl, el);
        notifyContentChanged();
    },

    // Column borders on the top edge: drag to change widths.
    handles(el) {
        const f = shares(el);
        const out = [];
        let acc = 0;
        for (let i = 0; i < f.length - 1; i++) {
            acc += f[i];
            out.push({ id: `w${i}`, kind: 'divider', x: el.width * acc, y: 0 });
        }
        return out;
    },

    dragHandle(el, id, px) {
        const i = Number(id.slice(1));
        const f = shares(el);
        const local = (px - el.x) / (el.width || 1);
        const before = f.slice(0, i).reduce((s, v) => s + v, 0);
        const pair = f[i] + f[i + 1];
        const left = Math.max(MIN_SHARE, Math.min(pair - MIN_SHARE, local - before));
        f[i] = left;
        f[i + 1] = pair - left;
        el.widths = f.map(v => Math.round(v * 1000) / 10);
    },

    actions: {
        addRow(elIndex, where, el) {
            const [r] = activeCell.get(el.id) || [rowsOf(el).length, 1];
            addRow(el, where === 'above' ? r - 1 : r);
            activeCell.set(el.id, [where === 'above' ? r : r + 1, (activeCell.get(el.id) || [1, 1])[1]]);
        },
        addCol(elIndex, where, el) {
            const [r, c] = activeCell.get(el.id) || [1, colCount(el)];
            addCol(el, where === 'left' ? c - 1 : c);
            activeCell.set(el.id, [r, where === 'left' ? c : c + 1]);
        },
        deleteRow(elIndex, arg, el) {
            const [r, c] = activeCell.get(el.id) || [rowsOf(el).length, 1];
            deleteRow(el, r);
            activeCell.set(el.id, [Math.min(r, rowsOf(el).length), c]);
        },
        deleteCol(elIndex, arg, el) {
            const [r, c] = activeCell.get(el.id) || [1, colCount(el)];
            deleteCol(el, c);
            activeCell.set(el.id, [r, Math.min(c, colCount(el))]);
        },
        toggle(elIndex, key, el) {
            const [r, c] = activeCell.get(el.id) || [1, 1];
            const index = styleScope === 'row' ? r : styleScope === 'col' ? c : [r, c];
            const current = cellStyle(el, r, c)[key];
            setStyle(el, styleScope, index, key, current === 'yes' ? '' : 'yes');
        },
        align(elIndex, value, el) {
            const [r, c] = activeCell.get(el.id) || [1, 1];
            const index = styleScope === 'row' ? r : styleScope === 'col' ? c : [r, c];
            setStyle(el, styleScope, index, 'align', value);
        },
        clearStyle(elIndex, arg, el) {
            const [r, c] = activeCell.get(el.id) || [1, 1];
            const index = styleScope === 'row' ? r : styleScope === 'col' ? c : [r, c];
            const s = findStyle(el, styleScope, index);
            if (s) el.styles = stylesOf(el).filter(x => x !== s);
        },
        evenWidths(elIndex, arg, el) {
            delete el.widths;
        },
        async importCsv(elIndex, arg, el) {
            const path = await chooseCsv();
            if (!path) return;
            const res = await busy('Reading the file…', pyApi().read_table_file(state.projectFolder || '', path, DEFAULT_CSV_ROWS));
            if (!res || !res.success) { flashSaveIndicator(`Could not read ${path}: ${res && res.error}`); return; }
            el.rows = res.rows;
            delete el.widths;
            delete el.data;
            sizeToFit(el);
            commit({ redraw: 'panel' });
            flashSaveIndicator(res.total > res.rows.length ? `The first ${res.rows.length} of ${res.total} rows imported ✓` : `${res.rows.length} rows imported ✓`);
        },
        async linkCsv(elIndex, arg, el) {
            const path = await chooseCsv();
            if (!path) return;
            const res = await busy('Reading the file…', pyApi().link_table_file(state.projectFolder || '', path, DEFAULT_CSV_ROWS, linkedCopies()));
            if (!res || !res.success) { flashSaveIndicator(res && res.error ? res.error : 'Could not link the file'); return; }
            el.rows = res.rows;
            el.data = { src: res.relative_path, sync: 'yes', original: res.original, ...(res.total > res.rows.length ? { rows: res.rows.length } : {}) };
            el._mtime = res.mtime;
            el._total = res.total;
            delete el.widths;
            sizeToFit(el);
            commit({ redraw: 'panel' });
            flashSaveIndicator(`Linked to ${res.relative_path} ✓`);
        },
        async refresh() {
            const n = await syncLinkedTables({ force: true });
            flashSaveIndicator(n ? 'Table updated ✓' : 'Already up to date');
        },
        unlink(elIndex, arg, el) {
            delete el.data;
            delete el._mtime;
            flashSaveIndicator('Unlinked: the cells are now part of the slide');
        },
        toggleSync(elIndex, arg, el) {
            if (el.data) el.data.sync = el.data.sync === 'no' ? 'yes' : 'no';
        },
    },

    exportInner: TableRender.exportInner,

    properties(el) {
        panelTable = el;
        const [r, c] = activeCell.get(el.id) || [1, 1];
        const st = cellStyle(el, r, c);
        const linked = el.data && el.data.src;
        const colFormat = (findStyle(el, 'col', c) || { props: {} }).props.format || '';
        const scopeName = { cell: `cell ${r},${c}`, row: `row ${r}`, col: `column ${c}` }[styleScope];
        const btn = (action, arg, text, title, active = false) =>
            `<button type="button" class="btn btn-secondary arrange-btn${active ? ' active' : ''}" data-element-action="${action}" data-arg="${arg}" title="${title}">${text}</button>`;
        return `
            <div class="prop-divider"></div>
            <div class="prop-row">
                <div class="prop-group">
                    <label>Header row</label>
                    <select class="prop-control" data-prop="header">
                        <option value="yes" ${el.header !== 'no' ? 'selected' : ''}>Yes</option>
                        <option value="no" ${el.header === 'no' ? 'selected' : ''}>No</option>
                    </select>
                </div>
                <div class="prop-group">
                    <label>Borders</label>
                    <select class="prop-control" data-prop="borders">
                        <option value="horizontal" ${(el.borders || 'horizontal') === 'horizontal' ? 'selected' : ''}>Horizontal</option>
                        <option value="all" ${el.borders === 'all' ? 'selected' : ''}>All</option>
                        <option value="none" ${el.borders === 'none' ? 'selected' : ''}>None</option>
                    </select>
                </div>
            </div>
            <label class="prop-check"><input type="checkbox" data-prop="stripes" ${el.stripes === 'yes' ? 'checked' : ''}> Striped rows</label>
            <div class="prop-row">
                <div class="prop-group">
                    <label>Header background</label>
                    ${colorField({ 'data-prop': 'headerBg' }, el.headerBg || 'transparent')}
                </div>
                <div class="prop-group">
                    <label>Lines</label>
                    ${colorField({ 'data-prop': 'ruleColor' }, el.ruleColor || el.fontColor || '#0f172a', { allowNone: false })}
                </div>
            </div>
            <div class="prop-divider"></div>
            <div class="prop-group">
                <label>Rows and columns (at cell ${r},${c})</label>
                <div class="arrange-row">
                    ${btn('addRow', 'above', '+ Row ↑', 'Insert a row above')}${btn('addRow', 'below', '+ Row ↓', 'Insert a row below')}
                    ${btn('addCol', 'left', '+ Col ←', 'Insert a column to the left')}${btn('addCol', 'right', '+ Col →', 'Insert a column to the right')}
                </div>
                <div class="arrange-row" style="margin-top:4px">
                    ${btn('deleteRow', '', '− Row', 'Delete this row')}${btn('deleteCol', '', '− Column', 'Delete this column')}${btn('evenWidths', '', 'Even widths', 'All columns the same width')}
                </div>
            </div>
            <div class="prop-group">
                <label>Style the</label>
                <select class="prop-control" data-table-scope="1">
                    <option value="cell" ${styleScope === 'cell' ? 'selected' : ''}>Cell (${r},${c})</option>
                    <option value="row" ${styleScope === 'row' ? 'selected' : ''}>Row ${r}</option>
                    <option value="col" ${styleScope === 'col' ? 'selected' : ''}>Column ${c}</option>
                </select>
                <div class="arrange-row" style="margin-top:4px">
                    ${btn('toggle', 'bold', '<strong>B</strong>', `Bold (${scopeName})`, st.bold === 'yes')}
                    ${btn('toggle', 'italic', '<em>I</em>', `Italic (${scopeName})`, st.italic === 'yes')}
                    ${btn('align', 'left', '⇤', 'Align left', st.align === 'left')}${btn('align', 'center', '↔', 'Centre', st.align === 'center')}${btn('align', 'right', '⇥', 'Align right', st.align === 'right')}
                    ${btn('clearStyle', '', '✕', `Clear the style of the ${scopeName}`)}
                </div>
            </div>
            ${styleNames('text').length ? `
            <div class="prop-group">
                <label title="A text style of the project (Project settings → Styles): its font, size, colour… on the ${scopeName}">Text style</label>
                <select class="prop-control" data-table-style="style">
                    <option value="">none</option>
                    ${styleNames('text').map(n => `<option value="${escapeHtml(n)}" ${st.style === n ? 'selected' : ''}>${escapeHtml(n)}</option>`).join('')}
                </select>
            </div>` : ''}
            <div class="prop-row">
                <div class="prop-group">
                    <label>Text colour</label>
                    ${colorField({ 'data-table-style': 'color' }, st.color || 'transparent')}
                </div>
                <div class="prop-group">
                    <label>Background</label>
                    ${colorField({ 'data-table-style': 'bg' }, st.bg || 'transparent')}
                </div>
            </div>
            <div class="prop-group">
                <label>Numbers in column ${c}</label>
                <input type="text" class="prop-control" data-table-format="1" value="${escapeHtml(colFormat)}" placeholder="%.2f  %.3e  %.1%  %d">
            </div>
            <div class="prop-divider"></div>
            <div class="prop-group">
                <label>Data</label>
                ${linked ? `
                    <p class="prop-hint">🔗 Linked to <code>${escapeHtml(el.data.src)}</code>${el.data.original ? ` (from ${escapeHtml(el.data.original)})` : ''}: the cells follow the file; style them here.</p>
                    <label class="prop-check"><input type="checkbox" data-element-action="toggleSync" ${el.data.sync !== 'no' ? 'checked' : ''}> Update when the file changes</label>
                    <div class="prop-inline" title="How many rows of the file the table shows (the header included)">
                        <span class="prop-hint">Rows from the file</span>
                        <input type="number" min="1" step="1" class="prop-control" data-table-rows="1" value="${el.data.rows || rowsOf(el).length}" style="width: 6em">
                        <span class="prop-hint">${el._total ? `of ${el._total}` : ''}</span>
                    </div>
                    <div class="arrange-row">${btn('refresh', '', '↻ Reload', 'Read the file again')}${btn('unlink', '', 'Unlink', 'Keep the cells; stop following the file')}</div>`
                : `<div class="arrange-row">${btn('importCsv', '', 'Import CSV…', 'Copy the cells of a CSV file into the table')}${btn('linkCsv', '', 'Link CSV…', 'The table follows a CSV file (copied into data/, updated when the original changes)')}</div>`}
            </div>
            <p class="prop-hint">Double-click a cell to edit it; <strong>Tab</strong> / <strong>Enter</strong>: next cell / below. A click picks the cell styled here. Paste cells from a spreadsheet to make a table.</p>
            <div class="prop-divider"></div>
            <div class="prop-group">
                <label>Font Family</label>
                <select class="prop-control" data-prop="fontFamily">${fontOptions(el.fontFamily || 'sans-serif')}</select>
            </div>
            <div class="prop-row">
                <div class="prop-group">
                    <label>Font Size</label>
                    <input type="number" class="prop-control" value="${el.fontSize}" data-prop="fontSize">
                </div>
                <div class="prop-group">
                    <label>Text Color</label>
                    ${colorField({ 'data-prop': 'fontColor' }, el.fontColor, { allowNone: false })}
                </div>
            </div>`;
    },
};

// "Show me how" (ui/tours.js): run on a table of the file (or of a scratch project)
TableElement.tour = {
    title: 'Tables: cells, rows, styles and a CSV', keywords: ['table', 'cell', 'row', 'column', 'csv', 'spreadsheet', 'grid', 'excel'],
    steps: () => [
        { do: 'select', target: '#slide-canvas .selected', title: 'A table', text: 'Double-click a cell to write in it (Tab: next cell, Enter: the cell below, Esc: done). A click picks the cell the panel works on. Drag the handles on its top edge to change the column widths.' },
        { target: '.properties-sidebar [data-element-action="addRow"]', around: '.prop-group', title: 'Rows and columns', text: 'Added and removed around the cell picked.' },
        { target: '.properties-sidebar [data-table-scope]', around: '.prop-group', title: 'Styling a cell, its row or its column', text: 'Bold, italics, alignment, colours, and a number format for a column (%.2f, %.1%).' },
        { target: ['.properties-sidebar [data-element-action="linkCsv"]', '.properties-sidebar [data-element-action="refresh"]'], around: '.arrange-row', title: 'From a CSV file', text: 'Link CSV makes the table follow a file your script writes; Import CSV copies its cells once. Pasting cells from a spreadsheet makes a table too.' },
    ],
};

ElementRegistry.register(TableElement);
