// ============================================================
// elements/columns/columns.js — Text in 2-4 columns: one box, each
// column edited like a text box (Markdown, math, lists, citations,
// ![](figures/x.png) images).
//
//   .columns id:12 x:100 y:200 width:1700 height:600 gap:40 divider:line
//   	.column width:60
//   	Left column, **Markdown** and $math$
//   	.column width:40 valign:center align:center
//   	Right column
//
// Column widths are relative (60/40 = 60% / 40% of the space left by the
// gaps). Double-click a column to edit it (Tab / Shift+Tab: next /
// previous column, Esc or a click outside: done); drag the handles on the
// dividers to change the widths.
// ============================================================

import { state, allocateElementId } from '../../core/state.js';
import { activeElements } from '../../editor-core/session.js';
import { clickedWord, selectWord } from '../clickedWord.js';
import { liveEdit, liveSource, liveStop } from '../../editor-core/liveText.js';
import { colorField } from '../host.js';
import { ElementRegistry } from '../../core/registry.js';
import { ColumnsLang, columnsOf } from './columns.lang.js';
import { ColumnsRender, buildColumns, shares } from './columns.render.js';
import { renderContext } from '../../core/renderContext.js';
import { escapeHtml } from '../../core/render.js';
import { fontOptions } from '../text/text.js';
import { commit } from '../../editor-core/edits.js';
import { EVENT, emit, on } from '../../core/events.js';

const PACK = { top: 'start', center: 'center', bottom: 'end' };

/**
 * Columns of text made a row of columns (docs/flow.md): the row where they
 * were, as wide; each column a container (its width its share), its text in
 * it with its alignment; the font and the look kept.
 */
export function flowColumnsOf(el, newId = allocateElementId) {
    const row = {
        type: 'glue', id: newId(), size: 'content', dir: 'right', gap: Number(el.gap) || 40,
        x: el.x, y: el.y, width: el.width, height: el.height, minHeight: el.height, ownSize: 'width',
        ...(el.on ? { on: el.on } : {}),
    };
    ['bg', 'borderCol', 'borderWidth', 'borderStyle'].forEach(k => { if (el[k] !== undefined) row[k] = el[k]; });
    const out = [row];
    columnsOf(el).forEach(c => {
        const col = { type: 'glue', id: newId(), size: 'content', dir: 'down', share: Number(c.width) || 1, on: String(row.id) };
        if (c.valign && c.valign !== 'top') col.pack = PACK[c.valign];
        const text = { type: 'text', id: newId(), on: String(col.id), content: c.content || '', textAlign: c.align || 'left' };
        ['fontSize', 'fontFamily', 'fontColor'].forEach(k => { if (el[k] !== undefined) text[k] = el[k]; });
        out.push(col, text);
    });
    return out;
}

function toFlowColumns(el) {
    const list = activeElements();
    const i = list.indexOf(el);
    if (i < 0) return;
    list.splice(i, 1, ...flowColumnsOf(el));
    commit({ redraw: 'all' });
}

const MIN_SHARE = 0.08;             // a column keeps at least 8% of the width

export { columnsOf };


function notifyContentChanged() {
    emit(EVENT.slideEdited);
}


/** Saves the column being edited and leaves editing. */
function commitColumn(domEl, el) {
    const editing = domEl.querySelector('.gl-column-editing');
    if (editing) {
        const i = Number(editing.dataset.column);
        const box = editing.querySelector('.gl-column-text');
        const text = liveSource(box).replace(/\n$/, '');
        liveStop(box);
        if (columnsOf(el)[i]) columnsOf(el)[i].content = text;
    }
    domEl.classList.remove('editing-mode');
    delete domEl.dataset.editingColumn;
    commit();
}

function startEditing(domEl, el, i, word = null) {
    domEl.classList.add('editing-mode');
    domEl.dataset.editingColumn = String(i);
    buildColumns(domEl, el, renderContext('canvas'), { editing: i });
    const box = domEl.querySelector('.gl-column-editing .gl-column-text');
    if (!box) return;
    // its source, shown as it looks (editor-core/liveText.js)
    liveEdit(box, columnsOf(el)[i].content || '', (source) => { columnsOf(el)[i].content = source; commit(); });
    box.focus();
    selectWord(box, word); // the double-clicked word, else the caret at the end
    box.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            commitColumn(domEl, el);
            notifyContentChanged();
        } else if (e.key === 'Tab') {
            e.preventDefault();
            e.stopPropagation();
            commitColumn(domEl, el);
            const n = columnsOf(el).length;
            startEditing(domEl, el, (i + (e.shiftKey ? n - 1 : 1)) % n);
        }
    });
    box.addEventListener('blur', () => {
        // leaving for another column of this element is handled by startEditing
        setTimeout(() => {
            if (domEl.classList.contains('editing-mode') && !domEl.contains(document.activeElement)) {
                commitColumn(domEl, el);
                notifyContentChanged();
            }
        }, 0);
    });
}

/** Even widths for `n` columns, keeping existing text. */
function setColumnCount(el, n) {
    const cols = columnsOf(el);
    while (cols.length < n) cols.push({ width: 0, content: '' });
    if (cols.length > n) {
        // text of removed columns is kept, appended to the last remaining one
        const extra = cols.splice(n).map(c => c.content).filter(Boolean);
        if (extra.length) cols[n - 1].content = [cols[n - 1].content, ...extra].filter(Boolean).join('\n\n');
    }
    cols.forEach(c => { c.width = Math.round(100 / n); });
}

const PRESETS = { 2: [[50, 50], [60, 40], [40, 60], [70, 30], [30, 70]], 3: [[33, 34, 33], [25, 50, 25], [50, 25, 25]], 4: [[25, 25, 25, 25]] };

const ColumnsElement = {
    lang: ColumnsLang, // what it is in a .gl file: columns.lang.js
    label: 'Add Columns',
    icon: '▥',
    className: ColumnsRender.className,
    category: 'text', // the Text ▾ menu

    // added as a row of columns now (elements/glue/glue.js, docs/flow.md); this one is read and can become one
    variants: [],
    contextMenu: [
        { icon: '⫶', label: 'Make it a row of columns', run: (el) => toFlowColumns(el) },
    ],

    // Drawing: columns.render.js; on the canvas, a column edited in place.
    renderDom(domEl, el, ctx) {
        if (ctx.context === 'canvas') {
            domEl.ondblclick = (e) => {
                e.stopPropagation();
                const col = e.target.closest('.gl-column');
                const i = col ? Number(col.dataset.column) : 0;
                if (domEl.classList.contains('editing-mode')) {
                    // a double-click in the column being edited selects a word
                    if (domEl.dataset.editingColumn === String(i)) return;
                    commitColumn(domEl, el);
                }
                startEditing(domEl, el, i, clickedWord(col || domEl, e));
            };
            const editing = domEl.dataset.editingColumn;
            if (domEl.classList.contains('editing-mode') && editing !== undefined) {
                ColumnsRender.renderDom(domEl, el, ctx);
                startEditing(domEl, el, Number(editing));
                return;
            }
        }
        ColumnsRender.renderDom(domEl, el, ctx);
    },

    /** The editor commits an edit in progress (a click elsewhere). */
    commitEditing(domEl, el) {
        commitColumn(domEl, el);
        notifyContentChanged();
    },

    // Divider handles: drag to change the widths.
    handles(el) {
        const f = shares(el);
        const out = [];
        let acc = 0;
        const gap = Number(el.gap) || 0;
        const usable = el.width - gap * (f.length - 1);
        for (let i = 0; i < f.length - 1; i++) {
            acc += f[i];
            out.push({ id: `d${i}`, kind: 'divider', x: usable * acc + gap * (i + 0.5), y: el.height / 2 });
        }
        return out;
    },

    dragHandle(el, id, px) {
        const i = Number(id.slice(1));
        const cols = columnsOf(el);
        const f = shares(el);
        const gap = Number(el.gap) || 0;
        const usable = el.width - gap * (f.length - 1);
        const local = (px - el.x - gap * (i + 0.5)) / (usable || 1); // boundary as a share of the usable width
        const before = f.slice(0, i).reduce((s, v) => s + v, 0);
        const pair = f[i] + f[i + 1];
        const left = Math.max(MIN_SHARE, Math.min(pair - MIN_SHARE, local - before));
        f[i] = left;
        f[i + 1] = pair - left;
        cols.forEach((c, k) => { c.width = Math.round(f[k] * 1000) / 10; });
    },

    actions: {
        setCount(elIndex, n, el) {
            setColumnCount(el, Number(n));
        },
        preset(elIndex, widths, el) {
            const w = widths.split(',').map(Number);
            setColumnCount(el, w.length);
            columnsOf(el).forEach((c, i) => { c.width = w[i]; });
        },
        colAlign(elIndex, arg, el) {
            const [i, key, value] = arg.split(':');
            const c = columnsOf(el)[Number(i)];
            if (c) c[key] = value;
        },
    },

    exportInner: ColumnsRender.exportInner,

    properties(el) {
        const cols = columnsOf(el);
        const n = cols.length;
        const widths = cols.map(c => Math.round(Number(c.width) || 0)).join(',');
        const presetBtns = (PRESETS[n] || []).map(p => {
            const v = p.join(',');
            return `<button type="button" class="btn btn-secondary arrange-btn${v === widths ? ' active' : ''}" data-element-action="preset" data-arg="${v}" title="Widths ${p.join(' / ')}">${p.join('/')}</button>`;
        }).join('');
        const colRows = cols.map((c, i) => `
            <div class="column-row">
                <span class="column-label">${i + 1}</span>
                ${['left', 'center', 'right'].map(a => `<button type="button" class="btn btn-secondary arrange-btn${(c.align || 'left') === a ? ' active' : ''}" data-element-action="colAlign" data-arg="${i}:align:${a}" title="Align ${a}">${{ left: '⇤', center: '↔', right: '⇥' }[a]}</button>`).join('')}
                ${['top', 'center', 'bottom'].map(v => `<button type="button" class="btn btn-secondary arrange-btn${(c.valign || 'top') === v ? ' active' : ''}" data-element-action="colAlign" data-arg="${i}:valign:${v}" title="Vertical: ${v}">${{ top: '⤒', center: '↕', bottom: '⤓' }[v]}</button>`).join('')}
            </div>`).join('');
        return `
            <div class="prop-divider"></div>
            <div class="prop-group">
                <label>Columns</label>
                <div class="arrange-row">
                    ${[2, 3, 4].map(k => `<button type="button" class="btn btn-secondary arrange-btn${k === n ? ' active' : ''}" data-element-action="setCount" data-arg="${k}">${k}</button>`).join('')}
                </div>
            </div>
            ${presetBtns ? `<div class="prop-group"><label>Widths (drag the handles on the dividers too)</label><div class="arrange-row">${presetBtns}</div></div>` : ''}
            <div class="prop-row">
                <div class="prop-group">
                    <label>Gap</label>
                    <input type="number" class="prop-control" min="0" value="${Number(el.gap) || 0}" data-prop="gap">
                </div>
                <div class="prop-group">
                    <label>Divider</label>
                    <select class="prop-control" data-prop="divider">
                        <option value="none" ${el.divider !== 'line' ? 'selected' : ''}>None</option>
                        <option value="line" ${el.divider === 'line' ? 'selected' : ''}>Line</option>
                    </select>
                </div>
            </div>
            <div class="prop-group">
                <label>Each column: alignment</label>
                ${colRows}
            </div>
            <p class="prop-hint">Double-click a column to edit it; <strong>Tab</strong> goes to the next one. Images: <code>![](figures/plot.png)</code>.</p>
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

ElementRegistry.register(ColumnsElement);
