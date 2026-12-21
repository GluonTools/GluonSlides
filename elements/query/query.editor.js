// ============================================================
// elements/query/query.editor.js — Editing a query: the toolbar entry
// and its panel (from query.lang.js).
// ============================================================

import { fieldControl, fieldRow } from '../fields.js';
import { QueryLang } from './query.lang.js';

export const QueryEditor = {
    label: 'Add Query',
    icon: '🔎',
    category: 'glue',
    typeLabel: () => 'Query',

    properties(el) {
        const field = (name, opts) => fieldControl(QueryLang, name, el, opts);
        return `<div class="prop-divider"></div>
            ${field('from')}
            ${field('where')}
            ${fieldRow(field('sort'), field('group'))}
            ${fieldRow(field('limit'), field('as'))}
            ${String(el.as || '') === 'table' ? field('columns') : ''}
            ${String(el.as || '') === 'list' ? field('format') : ''}
            ${fieldRow(field('gap'), field('padding'))}
            <p class="prop-hint">Records come from the files the project includes (<code>.include {entries.gl}</code>: lines like <code>.talk title:… date:…</code>), from <code>.bib</code> or from a .csv / .json file. Each is drawn with the component named like its kind, one under the other.</p>`;
    },
};
