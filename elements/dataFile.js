// ============================================================
// elements/dataFile.js — An element's 📄 button for a data file (a
// plot's layer, a path's points, a choice's or a colour key's options,
// a query's records): the file chosen in a dialog, copied into data/
// (core/plotData.js linkDataFile: followed when it changes, like a
// figure), or what went wrong said. The element then writes the copy's
// path and `original`, each in its own field (its lang's links(el)).
// ============================================================

import { pyApi } from '../core/state.js';
import { linkDataFile } from '../core/plotData.js';
import { flashSaveIndicator } from '../editor-core/saving.js';

/**
 * A data file chosen and copied in: { relative_path, original, header, rows, total }
 * or null (cancelled, or the reason shown). dialog: 'table' (CSV/TSV) or 'vars' (JSON/CSV).
 */
export async function pickDataFile({ dialog = 'table' } = {}) {
    const api = pyApi();
    const ask = dialog === 'vars' ? 'select_vars_file' : 'select_table_file';
    if (!api || typeof api[ask] !== 'function') { flashSaveIndicator('Data files need the app'); return null; }
    const picked = await api[ask]();
    if (!picked || !picked.success || !picked.path) return null;
    const res = await linkDataFile(picked.path);
    if (!res || !res.success) { flashSaveIndicator((res && res.error) || 'The file could not be read'); return null; }
    return res;
}
