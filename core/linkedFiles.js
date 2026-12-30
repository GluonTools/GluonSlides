// ============================================================
// core/linkedFiles.js — Linked figures and tables follow their
// original files: an original that changed is copied into the project
// again (by the Python side), and what the project shows is updated.
// For any project (`p`): the editor runs these every few seconds for the
// open one (elements/figure, elements/table), a build once before
// compiling (core/project.js). Plot data files: core/plotData.js;
// variable files: core/variables.js.
// ============================================================

import { forEachElementDeep } from './state.js';
import { noteUntrusted } from './untrusted.js';

/** Every element of a project's slides and masters (and macro definitions with `macros`) matching `test`. */
function elementsOf(p, test, { macros = false } = {}) {
    const out = [];
    const lists = [
        ...(p.slides || []).map(s => s.elements),
        ...(p.masters || []).map(m => m.elements),
        ...(macros ? Object.values(p.macros || {}).map(m => m.children) : []),
    ];
    lists.forEach(list => forEachElementDeep(list || [], el => { if (test(el)) out.push(el); }));
    return out;
}

/** Figures copied from a file elsewhere (slides, masters, macro definitions). */
export const linkedFigures = (p) => elementsOf(p, el => el.type === 'figure', { macros: true });

/** Tables whose cells come from a CSV file (.data {file}). */
export const linkedTables = (p) => elementsOf(p, el => el.type === 'table' && el.data && el.data.src);

/**
 * Copies again the originals of linked figures that changed (those set
 * to follow theirs, sync:yes; every one with `force`). Returns the
 * updated ones: [{ filePath, data_uri }].
 */
export async function refreshLinkedFigures(p, api, { force = false } = {}) {
    if (!api || typeof api.refresh_linked_figures !== 'function' || !p.projectFolder) return [];
    const items = linkedFigures(p)
        .filter(el => (force || el.sync === 'yes') && el.originalPath && el.filePath && el.originalPath !== el.filePath)
        .map(el => ({ filePath: el.filePath, originalPath: el.originalPath }));
    if (!items.length) return [];
    const res = await api.refresh_linked_figures(p.projectFolder, items);
    noteUntrusted(p, res && res.untrusted);
    return (res && res.updated) || [];
}

/**
 * Reads again the CSV files of linked tables that changed (those that
 * follow theirs, sync not no; every one with `force`), copying changed
 * originals first; their cells are updated. Returns how many changed.
 */
export async function refreshLinkedTables(p, api, { force = false } = {}) {
    if (!api || typeof api.refresh_tables !== 'function' || !p.projectFolder) return 0;
    const tables = linkedTables(p).filter(t => force || t.data.sync !== 'no');
    if (!tables.length) return 0;
    const items = tables.map(t => ({ src: t.data.src, original: t.data.original || '', mtime: force ? 0 : (t._mtime || 0), rows: t.data.rows || null }));
    const res = await api.refresh_tables(p.projectFolder, items);
    noteUntrusted(p, res && res.untrusted);
    let changed = 0;
    ((res && res.updated) || []).forEach(u => {
        tables.filter(t => t.data.src === u.src).forEach(t => {
            const before = JSON.stringify(t.rows);
            t._mtime = u.mtime;
            t._total = u.total;
            // the backend answers per file: a table showing fewer rows keeps its count
            t.rows = t.data.rows ? u.rows.slice(0, t.data.rows) : u.rows;
            if (JSON.stringify(t.rows) !== before) changed++;
        });
    });
    return changed;
}
