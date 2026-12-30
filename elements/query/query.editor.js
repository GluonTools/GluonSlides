// ============================================================
// elements/query/query.editor.js — Editing a query: the toolbar entry
// and its panel (from query.lang.js).
// ============================================================

import { fieldControl, fieldRow } from '../fields.js';
import { QueryLang } from './query.lang.js';
import { pickDataFile } from '../dataFile.js';
import { escapeHtml } from '../../core/render.js';
import { session, activeElements } from '../../editor-core/session.js';
import { commit } from '../../editor-core/edits.js';

/** 📄 Data file…: a .csv / .json chosen, copied into data/ (followed when it changes), read by the query. */
let bound = false;
function bindPanel() {
    const panel = document.getElementById('properties-body');
    if (!panel || bound) return;
    bound = true;
    panel.addEventListener('click', async (e) => {
        if (!e.target.closest('[data-query-op="pick"]')) return;
        const el = activeElements()[session.selectedElementIndex];
        if (!el || el.type !== 'query') return;
        const res = await pickDataFile({ dialog: 'vars' });
        if (!res) return;
        el.from = res.relative_path;
        if (res.original) el.original = res.original; else delete el.original;
        commit({ redraw: 'all' });
    });
}

export const QueryEditor = {
    label: 'Add Query',
    icon: '🔎',
    category: 'glue',
    typeLabel: () => 'Query',

    properties(el) {
        const field = (name, opts) => fieldControl(QueryLang, name, el, opts);
        bindPanel();
        const fromFile = /\.(csv|tsv|json)$/i.test(String(el.from || ''));
        return `<div class="prop-divider"></div>
            ${field('from')}
            <div class="prop-group"><button type="button" class="btn btn-secondary" data-query-op="pick" title="A .csv or .json of records, copied into the project's data/ folder and followed when it changes">📄 Data file…</button>
            ${fromFile && el.original ? `<div class="prop-hint">Follows <code>${escapeHtml(el.original)}</code></div>` : ''}</div>
            ${field('where')}
            ${fieldRow(field('sort'), field('group'))}
            ${fieldRow(field('limit'), field('as'))}
            ${String(el.as || '') === 'table' ? field('columns') : ''}
            ${String(el.as || '') === 'list' ? field('format') : ''}
            ${fieldRow(field('gap'), field('padding'))}
            <p class="prop-hint">Records come from the files the project includes (<code>.include {entries.gl}</code>: lines like <code>.talk title:… date:…</code>), from <code>.bib</code> or from a .csv / .json file of the project (📄 Data file… copies one in). Each is drawn with the component named like its kind, one under the other.</p>`;
    },
};
