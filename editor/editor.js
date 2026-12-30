// ============================================================
// editor/editor.js — The editor: the canvas (the page being edited, its
// objects with their handles, groups entered, lines attached), the
// properties panel, adding and arranging objects. For any document type:
// what a type adds (slides: the slide list, masters, builds) comes from
// its editor parts through editor/docEditor.js (types/slides/editor/).
// ============================================================

import { syncMarkdownStyle } from '../core/markdownStyle.js';
import { renderVersionPickers, onVersionChosen } from './versionsUi.js';
import { updateAllConnectors } from '../core/connectors.js';
import { state, allocateElementId, applyDocumentSize } from '../core/state.js';
import { ElementRegistry } from '../core/registry.js';
import { applyFormulas } from '../core/bindings.js';
import { freeByHand, showLayoutGlues, hangNew, hangAdded, hangDrawn, keepSizeOnHang } from './layoutEditing.js';
import { glueRef } from '../core/gl/glue.js';
import { isFlow, setOwnSize } from '../core/gl/glue.js';
import { applyCommonBoxStyles, buildStaticElement } from '../core/render.js';
import { gridSteps, snapToGridPoint } from '../core/geometry.js';
import { isLocked } from '../core/arrange.js';
import { beginCitationPass } from '../core/citations.js';
import { invalidateNumbering } from '../core/fields.js';
import { initMarqueeSelection } from './marquee.js';
import { renderStepBar, stepForNew } from './stepView.js';
import './formatBar.js'; // bold / colour / highlight over selected words while editing text
import './textAutocomplete.js'; // \ and \cite{ suggestions while typing on the canvas
import './addHere.js'; // right-click → Add here: an object where the click was
import './pickUnder.js'; // an object under others: right-click → Select, Tab / Shift+Tab
import { renderAddElementToolbar } from './toolbar.js';
import { initDrawingTools, startTool } from './tools.js';
import { resetSelectedInstances } from './macroOps.js';
import { resetWorkingElement, ownMacro, getMacro } from '../core/macros.js';
import { builtinMacro } from '../core/builtinMacros.js';
import { colorField } from '../ui/colorPicker.js';
import { forDrawing, withoutStyle, projectStyle } from '../core/defaults.js';
import { createGroupFrame } from '../elements/group/group.js';
import { enterGroup, exitGroup, groupSelection, ungroupSelection, isEditingGroup } from './groupOps.js';
import { registerFieldKind } from '../elements/fields.js';
import { provideElementHost } from '../elements/host.js';
import { busy, placeholder, progressBar } from '../ui/busy.js';
import { goToVariable } from '../ui/goToVariable.js';
import { attachFormulaInput } from '../ui/formulaField.js';
import { askAndDownload } from '../ui/extraDownload.js';
import { markOutdated } from '../core/translations.js';
import { flashSaveIndicator } from '../editor-core/saving.js';
import { commit } from '../editor-core/edits.js';
import {
    session, getSelectedElementIndices, setSelectedElementIndices, setSelectedSlideIndices, activeElements, activeGroup,
    activeGroupPath, currentSlide,
} from '../editor-core/session.js';
import { getGridSvgDataUri, updateDimensionsCSS, syncSlideSizeSelect, syncGridSizeSelect } from './projectChrome.js';
import { pageHook } from './docEditor.js';
import { DEFAULT_DOC_TYPE, getDocType } from '../core/gl/doctypes.js';
import { EVENT, emit, on } from '../core/events.js';
import { lastTextAlign, renderPropertiesPanel } from './propertiesPanel.js';
import { attachDrawnLine, renderInteractiveElements } from './canvasHandles.js';
import { zoomFactor, placeZoomed, notZoomable, setRefit } from './zoom.js';
// what moved there, for the modules that import it from here
export { alignSelected, detachSelectedMacros, distributeSelected, makeMacroFromPanel, manageStyles, reorderSelected, styleFromSelected, toggleLockSelected } from './propertiesPanel.js';

// Colour fields in panels built from an element's schema (elements/fields.js): the colour picker.
registerFieldKind('color', ({ name, field, value, disabled }) =>
    colorField({ 'data-prop': name, ...(disabled ? { disabled: 'disabled' } : {}) }, value, { allowNone: field.allowNone !== false }));

// What elements' editing asks of the editor (elements/host.js).
provideElementHost({ colorField, redrawCanvas, busy, placeholder, progressBar, goToVariable, attachFormulaInput, askAndDownload });

// ---------- Toolbar (built from the registry, left-to-right) ----------

export function renderToolbarButtons() {
    const container = document.querySelector('.editor-toolbar');
    if (container) renderAddElementToolbar(container, addElement);
}

// ---------- Element lifecycle ----------

/**
 * Adds an element of `type`, optionally using one of its toolbar variants.
 * Where: `at` (a point on the canvas, right-click → Add here: its top-left
 * corner there, hung from the glue there if any); else in the middle of what
 * the canvas shows, free (the toolbar, the search box).
 */
export async function addElement(type, variantId = null, { at = null } = {}) {
    if (!currentSlide()) return;
    const def = ElementRegistry.get(type);
    if (!def) {
        console.error(`No element registered for type '${type}'`);
        return;
    }
    // Variants that are drawn (lines, curves, freehand) start a tool instead.
    if (startTool(type, variantId)) return;

    // Variants that ask first (a CSV file, pasted cells); null cancels.
    const variant = variantId && Array.isArray(def.variants) ? def.variants.find(v => v.id === variantId) : null;
    let picked = {};
    if (variant && typeof variant.pick === 'function') {
        picked = await variant.pick();
        if (!picked || !currentSlide()) return;
    }

    if (at) {
        insertNewElement(def, variantId, picked, { corner: at, hangAt: at });
        return;
    }
    const centre = viewCentre();
    if (centre) insertNewElement(def, variantId, picked, { centre });
    else insertNewElement(def, variantId, { x: 20, y: 20, ...picked }, { cascade: true }); // in a group being edited
}

/** The middle of what the canvas shows, in slide units (a long page: the part scrolled to); null inside a group. */
function viewCentre() {
    if (isEditingGroup()) return null;
    const canvas = document.getElementById('slide-canvas');
    if (!canvas || !canvas.offsetWidth) return { x: state.slideWidth / 2, y: state.slideHeight / 2 };
    const ws = document.getElementById('workspace-area') || canvas.parentElement;
    const c = canvas.getBoundingClientRect();
    const w = ws.getBoundingClientRect();
    const left = Math.max(c.left, w.left), right = Math.min(c.right, w.right);
    const top = Math.max(c.top, w.top), bottom = Math.min(c.bottom, w.bottom);
    const scale = c.width / canvas.offsetWidth || 1;
    if (right <= left || bottom <= top) return { x: state.slideWidth / 2, y: state.slideHeight / 2 };
    return { x: ((left + right) / 2 - c.left) / scale, y: ((top + bottom) / 2 - c.top) / scale };
}

/** A point on the canvas (screen x, y) in the units of what is being edited (the slide, or the group entered). */
export function canvasPoint(clientX, clientY) {
    const box = activeContainer();
    const r = box.getBoundingClientRect();
    const scale = r.width / (box.offsetWidth || 1) || 1;
    return { x: Math.round((clientX - r.left) / scale), y: Math.round((clientY - r.top) / scale) };
}

/**
 * Puts new element `el` at `centre` (its middle there) or `corner` (its
 * top-left), not exactly over another new one (+30, +30), on the slide (a
 * page grows downwards: only its top and sides). Not inside a group.
 */
function placeNewElement(el, { centre = null, corner = null, cascade = false }) {
    const w = Number(el.width) || 0, h = Number(el.height) || 0;
    if (centre) { el.x = Math.round(centre.x - w / 2); el.y = Math.round(centre.y - h / 2); }
    if (corner) {
        // on the grid, as when dragged (not inside a group)
        const { stepX, stepY } = gridSteps();
        el.x = isEditingGroup() ? corner.x : snapToGridPoint(corner.x, stepX);
        el.y = isEditingGroup() ? corner.y : snapToGridPoint(corner.y, stepY);
    }
    const others = activeElements();
    for (let i = 0; i < 20 && (centre || cascade) && others.some(o => Math.abs(Number(o.x) - el.x) < 1 && Math.abs(Number(o.y) - el.y) < 1); i++) {
        el.x += 30;
        el.y += 30;
    }
    const group = isEditingGroup() && activeGroup();
    if (group) { // inside the group's frame (a click outside it gives a point outside)
        const macro = group.type === 'macro' && getMacro(group.ref);
        const fw = Number(group.frameWidth) || (macro && macro.width) || Number(group.width) || w;
        const fh = Number(group.frameHeight) || (macro && macro.height) || Number(group.height) || h;
        el.x = Math.max(0, Math.min(el.x, fw - w));
        el.y = Math.max(0, Math.min(el.y, fh - h));
        return;
    }
    if (isEditingGroup()) return;
    const grows = !!(getDocType(state.docType) || {}).size; // a page: as tall as its content
    el.x = Math.max(0, Math.min(el.x, state.slideWidth - w));
    el.y = Math.max(0, grows ? el.y : Math.min(el.y, state.slideHeight - h));
}

/** Adds an element of `type` with `props` (e.g. a pasted image), selected; on a slide with a layout, in the slot under it. */
export function insertElement(type, props) {
    const def = ElementRegistry.get(type);
    if (!def || !currentSlide()) return;
    insertNewElement(def, null, { ...props, _dropped: props && props.x !== undefined }, { layout: true });
}

/**
 * Builds an element from defaults + variant preset + `props`, adds and
 * selects it. Placed at `centre` / `corner` (placeNewElement); hung from a
 * glue: `layout` (the slot under it, a pasted picture's), `hangAt` (the
 * glue at that point, if any).
 */
function insertNewElement(def, variantId, props, { layout = false, centre = null, corner = null, cascade = false, hangAt = null, drawn = false } = {}) {
    const variant = variantId && Array.isArray(def.variants)
        ? def.variants.find(v => v.id === variantId)
        : null;
    const preset = variant && typeof variant.preset === 'function'
        ? variant.preset(state.slideWidth / 1920, { dark: state.isDarkMode })
        : (variant && variant.preset) || {};

    const el = {
        // Style values are inherited from the project defaults unless the
        // variant sets them (e.g. a dot's fill).
        ...withoutStyle(def.type, def.defaults({})),
        ...preset,
        // Placed variants (e.g. a slide number) keep their own position.
        ...(variant && variant.placed ? Object.fromEntries(Object.entries(props).filter(([k]) => k !== 'x' && k !== 'y')) : props),
        id: allocateElementId(), // stable, monotonic, never reused
    };
    // A new text takes the alignment last chosen for a text, else the
    // project's default, else left (the built-in 'center' is kept only
    // for texts of older files that don't write theirs).
    if (def.type === 'text' && el.textAlign === undefined) {
        if (lastTextAlign) el.textAlign = lastTextAlign;
        else if (projectStyle('text').textAlign === undefined) el.textAlign = 'left';
    }

    if (!(variant && variant.placed) && (centre || corner || cascade)) placeNewElement(el, { centre, corner, cascade });

    const elements = activeElements();
    let at = elements.length;
    if (layout || hangAt) {
        // on a slide with glues (its layout's, its own, its master's): hung from one (editor/layoutEditing.js)
        const sel = elements[session.selectedElementIndex];
        const hang = hangNew(el, hangAt ? { at: hangAt } : { dropped: Boolean(props && props._dropped), selected: sel });
        if (hang) {
            el.on = hang.on;
            if (hang.after && elements.includes(hang.after)) at = elements.indexOf(hang.after) + 1;
        }
    } else if (!(variant && variant.placed)) {
        // into the container of what is selected, the container selected, the slide's flow
        // (docs/flow.md); drawn: the container it was drawn in
        const sel = elements[session.selectedElementIndex];
        const hang = drawn ? (el.type === 'path' ? null : hangDrawn(el)) : hangAdded(el, sel || null);
        if (hang) {
            el.on = hang.on;
            if (drawn && el.type === 'glue') { delete el.ownSize; if (isFlow(el)) setOwnSize(el, 'width'); }
            else if (!drawn) keepSizeOnHang(el);
            if (hang.after && elements.includes(hang.after)) at = elements.indexOf(hang.after) + 1;
        }
    }
    delete el._dropped;
    stepForNew(el); // at the step looked at (editor/stepView.js)
    elements.splice(at, 0, el);
    // what a variant brings with it (a row's columns and their texts): hanging from it, after it
    if (variant && typeof variant.children === 'function') elements.splice(at + 1, 0, ...childElements(variant.children(), el));
    setSelectedElementIndices([at], at);
    setSelectedSlideIndices([session.currentSlideIndex]);
    commit({ redraw: 'all' });
    return el;
}

/** Elements from specs ({ type, …settings, children }), each hanging from `parent`, depth first. */
function childElements(specs, parent) {
    return (specs || []).flatMap(({ children, ...spec }) => {
        const def = ElementRegistry.get(spec.type);
        if (!def) return [];
        const node = { ...withoutStyle(spec.type, def.defaults({})), ...spec, id: allocateElementId(), on: glueRef(parent) };
        if (node.type === 'text' && node.textAlign === undefined) node.textAlign = lastTextAlign || 'left';
        return [node, ...childElements(children, node)];
    });
}

export function moveSelectedElementsByArrow(key, altKey = false) {
    const elements = activeElements();
    const indices = getSelectedElementIndices();
    if (indices.length === 0) return false;

    const { stepX, stepY } = gridSteps();
    const baseStepX = altKey ? 1 : (state.gridSize > 0 ? stepX : 10);
    const baseStepY = altKey ? 1 : (state.gridSize > 0 ? stepY : 10);

    let dx = 0;
    let dy = 0;
    if (key === 'ArrowLeft') dx = -baseStepX;
    else if (key === 'ArrowRight') dx = baseStepX;
    else if (key === 'ArrowUp') dy = -baseStepY;
    else if (key === 'ArrowDown') dy = baseStepY;
    else return false;

    // nudged by hand: out of the layout (a note offers it back)
    freeByHand(indices.map(i => elements[i]).filter(el => el && !isLocked(el)), 'Moved with the arrow keys');
    indices.forEach(idx => {
        const el = elements[idx];
        if (!el || isLocked(el)) return;
        let nextX = el.x + dx;
        let nextY = el.y + dy;
        if (!altKey && state.gridSize > 0) {
            nextX = snapToGridPoint(nextX, stepX);
            nextY = snapToGridPoint(nextY, stepY);
        }
        el.x = nextX;
        el.y = nextY;
    });

    commit({ redraw: 'panel' });
    return true;
}

export function deleteSelectedElements(showFlash = false) {
    const elements = activeElements();
    const indices = getSelectedElementIndices();
    if (indices.length === 0) return false;

    const toRemove = new Set(indices);
    // In place, so a group's children array keeps its identity.
    const kept = elements.filter((_, idx) => !toRemove.has(idx));
    elements.splice(0, elements.length, ...kept);
    setSelectedElementIndices([], null);
    commit({ redraw: 'all' });
    if (showFlash) {
        flashSaveIndicator(indices.length > 1 ? `${indices.length} objects removed ✓` : 'Object removed ✓');
    }
    return true;
}

// ---------- Canvas ----------

// ---------- Fitting the canvas and thumbnails to their space ----------

const FIT_MARGIN = 28;

/** Scales the canvas to fit the workspace (window size, panes shown or hidden). */
export function fitCanvas() {
    const ws = document.getElementById('workspace-area');
    const canvas = document.getElementById('slide-canvas');
    if (!ws || !canvas || !ws.clientWidth) return;
    if (pageHook('fitCanvas', ws, canvas)) { notZoomable(ws); return; } // the type's own (a page: fits the width, scrolls)
    // fitted (the zoom's 100 %), times the zoom (editor/zoom.js); scrolled when it no longer fits
    const fit = Math.max(0.05, Math.min(1.5, Math.min((ws.clientWidth - 2 * FIT_MARGIN) / state.slideWidth,
        (ws.clientHeight - 2 * FIT_MARGIN) / state.slideHeight)));
    const s = fit * zoomFactor();
    canvas.style.setProperty('--canvas-scale', String(s));
    placeZoomed(ws, canvas, state.slideWidth, state.slideHeight, s, FIT_MARGIN);
}
setRefit(fitCanvas);

let fitObserver = null;
function watchSizes() {
    if (fitObserver || typeof ResizeObserver === 'undefined') return;
    fitObserver = new ResizeObserver(() => { fitCanvas(); pageHook('fitSidebar'); });
    ['workspace-area', 'slides-thumb-list'].forEach(id => { const n = document.getElementById(id); if (n) fitObserver.observe(n); });
}

/** Redraws the slide and its thumbnail only (the panel keeps its focus, e.g. while typing a formula). */
export function redrawCanvas() {
    renderCanvas();
    pageHook('refreshCurrentPage');
}

export function renderCanvas() {
    applyFormulas(); // formula-driven settings (core/bindings.js) for the variables now
    applyDocumentSize(); // a page: as tall as its content (moved further down while dragging, say)
    updateAllConnectors(); // a moved / turned shape: its lines follow
    watchSizes();
    pageHook('beforeCanvas');
    renderStepBar(); // the toolbar's step bar (editor/stepView.js)
    const canvas = document.getElementById('slide-canvas');
    canvas.innerHTML = '';

    gridSteps();

    // The slide's size, always (a stale size stayed when the grid was off).
    canvas.style.width = `${state.slideWidth}px`;
    canvas.style.height = `${state.slideHeight}px`;
    if (state.gridSize > 0) {
        canvas.style.backgroundImage = getGridSvgDataUri(state.slideWidth, state.slideHeight, state.gridSize, state.isDarkMode);
        canvas.style.backgroundSize = '100% 100%';
        canvas.style.backgroundPosition = '0px 0px';
    } else {
        canvas.style.backgroundImage = 'none';
    }
    fitCanvas();

    const slide = currentSlide(); // the page being edited (a slide, or the master being edited)
    // drawn with it, not editable (slides: its master underneath)
    pageHook('decorateCanvas', canvas, slide);
    if (!slide) return;

    // Elements along the path to the edited group are drawn as open
    // shells; the edited group's children are interactive; everything
    // else is drawn static and dimmed.
    renderLevel(canvas, slide.elements, activeGroupPath(), 0);
    showLayoutGlues(canvas); // the layout's glues, faint; empty ones with ＋ buttons (editor/layoutEditing.js)
}

/** The DOM container holding the interactive elements (canvas or group frame). */
export function activeContainer() {
    return document.querySelector('.group-entered > .group-frame') || document.getElementById('slide-canvas');
}

function renderLevel(container, elements, path, depth) {
    if (depth === path.length) {
        renderInteractiveElements(container, elements);
        return;
    }
    const open = path[depth];
    elements.forEach(el => {
        if (el !== open) {
            container.appendChild(buildStaticElement(el, 'canvas-element outside-group'));
            return;
        }
        const shell = document.createElement('div');
        shell.className = 'canvas-element element-group group-entered';
        applyCommonBoxStyles(shell, forDrawing(el));
        const frame = createGroupFrame(el);
        shell.appendChild(frame);
        container.appendChild(shell);
        renderLevel(frame, el.children, path, depth + 1);
    });
}

// ---------- Element-module notifications (no import cycles) ----------
/** The page edited drawn again: the canvas, the properties panel, its thumbnail. */
function drawPage() {
    beginCitationPass();   // content may have gained/lost \cite markers
    renderCanvas();
    renderPropertiesPanel();
    pageHook('refreshCurrentPage');
}
on(EVENT.slideEdited, drawPage);
on(EVENT.thumbnailStale, () => {
    pageHook('refreshCurrentPage');
});
// files read (data, figures, variable files): anything may look different. Drawn a moment
// later: after the caches have heard it too (core/render.js, the thumbnails), once for a burst
let filesReadTimer = null;
on(EVENT.filesRead, () => {
    clearTimeout(filesReadTimer);
    filesReadTimer = setTimeout(() => {
        if (document.getElementById('slide-canvas') && document.getElementById('editor-view')?.classList.contains('active')) renderEditor();
    }, 0);
});

// ---------- Groups ----------

on(EVENT.enterGroup, (d) => {
    enterGroup(d.id, d.mode || 'instance');
    renderEditor();
});

/** Ctrl+G / button: group the selection. */
export function groupSelected() {
    return groupSelection();
}

/** Ctrl+Shift+G / button: ungroup selected groups. */
export function ungroupSelected() {
    return ungroupSelection();
}

/** Enters the selected group (properties-panel button). */
export function enterSelectedGroup() {
    const el = activeElements()[session.selectedElementIndex];
    if (!el || (el.type !== 'group' && el.type !== 'macro')) return false;
    enterGroup(el.id);
    renderEditor();
    return true;
}

/** Edits the selected instance's macro definition (all instances follow). */
export function editSelectedDefinition() {
    const el = activeElements()[session.selectedElementIndex];
    if (!el || el.type !== 'macro') return false;
    const builtin = !(state.macros && state.macros[el.ref]) && builtinMacro(el.ref);
    if (builtin) { // the app's own: changed in a copy kept in this project
        ownMacro(el.ref);
        commit();
        flashSaveIndicator(`${el.ref} comes with the app: your changes go to a copy in this project`);
    }
    enterGroup(el.id, 'definition');
    renderEditor();
    return true;
}

/** "Reset to macro": drops this instance's override of the selected element. */
export function resetSelectedOverride() {
    const group = activeGroup();
    const el = activeElements()[session.selectedElementIndex];
    if (!group || group.type !== 'macro' || !el || !el._origin) return false;
    resetWorkingElement(group, el._origin);
    commit({ redraw: 'all' }); // the sync drops the override
    return true;
}

export function resetSelectedInstance() {
    return resetSelectedInstances();
}

/** Opens the macro's definition in the .gl inspector. */
export function gotoSelectedDefinition() {
    const el = activeElements()[session.selectedElementIndex];
    const group = activeGroup();
    const ref = el && el.type === 'macro' ? el.ref : (group && group.type === 'macro' ? group.ref : null);
    if (!ref) return false;
    emit(EVENT.openMacroDefinition, { name: ref });
    return true;
}

/** Esc / "Done": leave the group being edited. */
export function leaveGroup() {
    if (!exitGroup()) return false;
    renderEditor();
    return true;
}

// Drawing tools for lines, curves and freehand strokes.
initDrawingTools({
    workspace: document.getElementById('workspace-area'),
    getContainer: activeContainer,
    onCreate(type, variantId, props) {
        const made = insertNewElement(ElementRegistry.get(type), variantId, props, { drawn: true });
        const elements = activeElements();
        if (made && made.type === 'path') {
            attachDrawnLine(made, elements);
            renderEditor();
        }
    },
});

// Drag on empty canvas space to select every element the box touches.
initMarqueeSelection({
    workspace: document.getElementById('workspace-area'),
    canvas: document.getElementById('slide-canvas'),
    getContainer: activeContainer,
    onSelect(indices) {
        const primary = indices.length ? indices[indices.length - 1] : null;
        setSelectedElementIndices(indices, primary);
        setSelectedSlideIndices([session.currentSlideIndex]);
        renderCanvas();
        renderPropertiesPanel();
        pageHook('selectionChanged');
    },
});

function syncToolbarSelectsNow() {
    const gridSel = document.getElementById('grid-size-select');
    if (gridSel) {
        gridSel.value = String(state.gridSize ?? 20);
    }
    const sizeSel = document.getElementById('global-slide-size');
    if (sizeSel) {
        const key = `${state.slideWidth}x${state.slideHeight}`;
        sizeSel.value = ['1920x1080', '960x540', '1280x960'].includes(key) ? key : 'custom';
    }
}

onVersionChosen(() => renderEditor()); // another version shown: redrawn

/** The page being edited as a part of the document (core/state.js snapshotParts); none for a master (drawn on other pages). */
function editedPart() {
    const m = session.editingMasterIndex;
    if (m !== null && m !== undefined && state.masters[m]) return '';
    const slide = state.slides[session.currentSlideIndex];
    return slide ? `slide:${slide.id ?? `#${session.currentSlideIndex}`}` : '';
}

/** The other pages drawn again where what they show changed (the sidebar, in place; its thumbnails keyed). */
function drawOtherPages() {
    applyFormulas();
    updateAllConnectors();
    invalidateNumbering();
    const sidebar = document.getElementById('slides-thumb-list');
    if (sidebar && pageHook('keepsSidebar')) pageHook('renderSidebar', sidebar);
}

// an edit committed (editor-core/edits.js): drawn again as much as it asked, and,
// when it reached more than the page edited (a master, a setting, another page),
// the other pages too, the panel kept (what changed is compared, not said)
on(EVENT.edited, ({ redraw, changed }) => {
    if (redraw === 'all') { renderEditor(); return; }
    if (redraw === 'panel') drawPage();
    else if (redraw === 'canvas') { renderCanvas(); pageHook('refreshCurrentPage'); }
    const here = editedPart();
    if ((changed || []).some(part => part !== here)) drawOtherPages();
});

export function renderEditor() {
    applyFormulas(); // glues and formulas place objects before the thumbnails are drawn (core/bindings.js)
    updateAllConnectors(); // lines attached to shapes follow them (core/connectors.js)
    beginCitationPass();
    invalidateNumbering(); // slides may have changed: recount \slidenumber
    document.body.dataset.docType = state.docType || DEFAULT_DOC_TYPE; // style.css: what each type shows
    if (!state._baseWords) markOutdated(state); // opened, undone: the default's words as they are now (core/translations.js)
    syncMarkdownStyle(); // the project's headings (.markdown)
    renderVersionPickers(); // the version shown (editor/versionsUi.js)
    updateDimensionsCSS();
    renderToolbarButtons();
    syncGridSizeSelect();
    syncSlideSizeSelect();
    syncToolbarSelectsNow();

    // the sidebar: the document type's (slides: thumbnails and sections, types/slides/editor/)
    const sidebar = document.getElementById('slides-thumb-list');
    if (!pageHook('keepsSidebar')) sidebar.innerHTML = ''; // a type that updates it in place keeps it
    pageHook('renderSidebar', sidebar);

    renderCanvas();
    renderPropertiesPanel();
    syncToolbarSelectsNow();

    // Lets other views (e.g. the .gl inspector) follow every re-render
    // without wrapping this function.
    emit(EVENT.rendered);
}

// Shift held: the inputs on the canvas (sliders, checkboxes, boxes, choices) can be moved
// even when selected, instead of working (style.css: body.gl-shift-held).
(() => {
    const set = (on) => document.body && document.body.classList.toggle('gl-shift-held', on);
    window.addEventListener('keydown', (e) => { if (e.key === 'Shift') set(true); }, true);
    window.addEventListener('keyup', (e) => { if (e.key === 'Shift') set(false); }, true);
    window.addEventListener('blur', () => set(false));
})();
