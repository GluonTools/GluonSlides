// ============================================================
// elements/figure/toLatex.js — "Convert to LaTeX": a picture of an
// equation read back to an editable `$\displaystyle …$` text box
// (backend/importers/equations.py, the optional equation component).
// Offered on pictures from the right-click menu and the figure's panel,
// for the ones the import didn't convert (it only converts readings the
// model is sure of; here the user asked, so an unsure reading is used
// too, with a word to check it). The picture stays in figures/; undo
// brings it back.
// ============================================================

import { state, pyApi, findElementPath } from '../../core/state.js';
import { busy, askAndDownload } from '../host.js';
import { flashSaveIndicator } from '../../editor-core/saving.js';
import { commit } from '../../editor-core/edits.js';
import { currentSlide } from '../../editor-core/session.js';
import { EVENT, emit, on } from '../../core/events.js';
import { fitTextsToInk } from '../../core/inkFit.js';

const RASTER = /\.(png|jpe?g|gif|webp|bmp)$/i;

/** Whether `el` is a picture the reader can try. */
export function canReadEquation(el) {
    return Boolean(el && el.type === 'figure' && RASTER.test(el.filePath || ''));
}

/** The array holding element `id` on the slide being edited. */
function containerOf(id) {
    const slide = currentSlide();
    const path = findElementPath(slide, id);
    if (!path) return null;
    return path.length ? path[path.length - 1].children : slide.elements;
}

/** Reads the picture `el` and puts the LaTeX text box in its place. */
export async function convertFigureToLatex(el) {
    const api = pyApi();
    if (!api || typeof api.read_equation !== 'function' || !canReadEquation(el)) return false;
    const id = el.id;
    const read = () => busy('Reading the equation…', api.read_equation(state.projectFolder || '', el));
    let res = await read();
    if (res && !res.success && res.needs_extra === 'equations') {
        if (!await askAndDownload(api, { name: 'equations', title: 'Convert to LaTeX', message: res.extra_message || 'Reading equations needs an extra component. Download it now?' })) return false;
        res = await read();
    }
    if (!res || !res.success) {
        flashSaveIndicator(`Convert to LaTeX: ${(res && res.error) || 'failed'}`);
        return false;
    }
    // The element may have moved (into a group) or gone while it was read.
    const container = containerOf(id);
    const index = container ? container.findIndex(e => e.id === id) : -1;
    if (index < 0) return false;
    const old = container[index];
    const text = { ...res.element, id, x: old.x, y: old.y, width: old.width, height: old.height };
    ['step', 'until', 'rotate', 'locked'].forEach(key => {
        if (old[key] !== undefined) text[key] = old[key];
        else delete text[key];
    });
    if (old.name) text.name = old.name;
    // the typeset equation sized and placed on the picture's ink (core/inkFit.js)
    if (text.ink) await fitTextsToInk([{ elements: [text] }]);
    container[index] = text;
    commit({ redraw: 'panel' });
    flashSaveIndicator(res.unsure ? 'Converted to LaTeX: the model was unsure, check it' : 'Converted to LaTeX ✓');
    return true;
}
