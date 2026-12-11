// ============================================================
// editor/editor.js — The editor: the canvas (the page being edited, its
// objects with their handles, groups entered, lines attached), the
// properties panel, adding and arranging objects. For any document type:
// what a type adds (slides: the slide list, masters, builds) comes from
// its editor parts through editor/docEditor.js (types/slides/editor/).
// ============================================================

import { syncMarkdownStyle } from '../core/markdownStyle.js';
import { versionView, liftVersionGeometry, settleVersionGeometry } from '../core/versionView.js';
import { renderVersionPickers, decorateVersion, decorateVersionFields, versionFieldClick, onVersionChosen } from './versionsUi.js';
import { visualBox } from '../core/arrange.js';
import { updateAllConnectors, updateConnectors, isConnector, parseEnd, findTarget, anchor, formatEnd } from '../core/connectors.js';
import { state, allocateElementId, applyDocumentSize } from '../core/state.js';

import { ElementRegistry } from '../core/registry.js';
import { applyFormulas, setFormula } from '../core/bindings.js';
import {
    beginGlueDrag, showGlues, hideGlues, finishGlueDrag, freeByHand, showLayoutGlues, hangNew,
    elementLayoutField, onLayoutPanel,
} from './layoutEditing.js';
import { enhanceFormulaFields } from '../ui/formulaField.js';
import { applyCommonBoxStyles, escapeHtml, buildStaticElement } from '../core/render.js';
import { startDragOrResize, updateResizeCursor, gridSteps, snapToGridPoint } from '../core/geometry.js';
import { alignElements, distributeElements, reorderElements, canReorder, setLocked, isLocked } from '../core/arrange.js';
import { saveAndExitTextEditing } from '../elements/text/text.js';
import { beginCitationPass } from '../core/citations.js';
import { elementStep } from '../core/steps.js';
import { invalidateNumbering } from '../core/fields.js';
import { initMarqueeSelection } from './marquee.js';
import './formatBar.js'; // bold / colour / highlight over selected words while editing text
import './textAutocomplete.js'; // \ and \cite{ suggestions while typing on the canvas
import './addHere.js'; // right-click → Add here: an object where the click was
import './pickUnder.js'; // an object under others: right-click → Select, Tab / Shift+Tab
import { renderAddElementToolbar } from './toolbar.js';
import { initDrawingTools, startTool } from './tools.js';
import { makeMacroFromSelection, detachSelected, resetSelectedInstances } from './macroOps.js';
import { resetWorkingElement, ownMacro, getMacro } from '../core/macros.js';
import { builtinMacro } from '../core/builtinMacros.js';
import { colorField } from '../ui/colorPicker.js';
import {
    withDefaults, forDrawing, withoutStyle, isStyleKey, inheritsKey, inheritedFrom,
    STYLE_KEYS, styleNames, getStyle, createStyle, projectStyle,
} from '../core/defaults.js';
import { createGroupFrame, groupScale } from '../elements/group/group.js';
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
    session, getSelectedElementIndices, setSelectedElementIndices, setSelectedSlideIndices,
    activeElements, activeGroup, activeGroupPath, currentSlide,
} from '../editor-core/session.js';
import { getGridSvgDataUri, updateDimensionsCSS, syncSlideSizeSelect, syncGridSizeSelect } from './projectChrome.js';
import { pageHook } from './docEditor.js';
import { linkBadge, followLink } from './links.js';
import { objectNames } from '../core/links.js';
import { DEFAULT_DOC_TYPE, getDocType } from '../core/gl/doctypes.js';
import { EVENT, emit, on } from '../core/events.js';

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
function insertNewElement(def, variantId, props, { layout = false, centre = null, corner = null, cascade = false, hangAt = null } = {}) {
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
    }
    delete el._dropped;
    elements.splice(at, 0, el);
    setSelectedElementIndices([at], at);
    setSelectedSlideIndices([session.currentSlideIndex]);
    commit({ redraw: 'all' });
}

/** What the Link field suggests: the places in this file (#name: its named objects). */
function linkSuggestions() {
    return [...objectNames(state)].sort().map(n => `#${n}`);
}

/** The alignment last chosen for a text (new texts start with it). */
let lastTextAlign = null;

function updateProp(propName, value) {
    // as shown in the version shown: words (and what a version gives) go to its block (core/versionView.js)
    const elements = activeElements().map(e => versionView(e));
    const indices = getSelectedElementIndices();
    if (indices.length === 0) return;
    if (propName === 'textAlign' && ['left', 'center', 'right'].includes(value)
        && indices.some(i => elements[i] && elements[i].type === 'text')) lastTextAlign = value;

    // "=…": a formula of the variables (core/bindings.js); "visible" is always a condition.
    const text = typeof value === 'string' ? value.trim() : '';
    if (text.startsWith('=') || propName === 'visible') {
        indices.forEach(idx => { if (elements[idx]) setFormula(elements[idx], propName, text.replace(/^=\s*/, '') || null); });
        commit({ redraw: 'canvas' });
        return;
    }
    // a position typed for an element placed by a layout: it becomes free (placed by hand)
    if (['x', 'y', 'width', 'height'].includes(propName)) freeByHand(indices.map(i => elements[i]), 'Position typed');
    // a plain value typed where a formula was: the formula goes
    indices.forEach(idx => { const e = elements[idx]; if (e && e.formulas && e.formulas[propName]) setFormula(e, propName, null); });
    if (propName === 'link') { // core/links.js: empty, none
        const target = String(value ?? '').trim();
        indices.forEach(idx => { const e = elements[idx]; if (!e) return; if (target) e.link = target; else delete e.link; });
        commit({ redraw: 'canvas' });
        return;
    }
    if (propName === 'opacity') {
        const o = Math.max(0, Math.min(1, Number(value)));
        indices.forEach(idx => { const e = elements[idx]; if (!e) return; if (value === '' || !(o < 1)) delete e.opacity; else e.opacity = o; });
        commit({ redraw: 'canvas' });
        return;
    }

    // Numeric if any selected element's type declares it numeric (its
    // .gl spec), or it is one of the common geometry/border props.
    const commonNumeric = ['x', 'y', 'width', 'height', 'fontSize', 'borderWidth', 'step', 'until', 'rotate'];
    const isNumeric = commonNumeric.includes(propName) || indices.some(idx => {
        const def = elements[idx] && ElementRegistry.get(elements[idx].type);
        return !!(def && def.gl && Array.isArray(def.gl.numericProps) && def.gl.numericProps.includes(propName));
    });
    const parsedVal = isNumeric ? Number(value) : value;

    // Proportion-locked elements: typing a width/height adjusts the other.
    if (propName === 'width' || propName === 'height') {
        indices.forEach(idx => {
            const e = elements[idx];
            if (!e || e.lockAspect !== 'yes' || !(parsedVal > 0) || !e.width || !e.height) return;
            if (propName === 'width') e.height = Math.round(e.height * (parsedVal / e.width) * 100) / 100;
            else e.width = Math.round(e.width * (parsedVal / e.height) * 100) / 100;
        });
    }

    const primaryIdx = (session.selectedElementIndex !== null && indices.includes(session.selectedElementIndex))
        ? session.selectedElementIndex
        : indices[0];
    const primaryEl = elements[primaryIdx];
    const prevVal = primaryEl ? primaryEl[propName] : undefined;

    if (propName === 'x' || propName === 'y') {
        const delta = Number(parsedVal) - Number(prevVal);
        indices.forEach(idx => {
            if (elements[idx]) {
                elements[idx][propName] = Number(elements[idx][propName]) + delta;
            }
        });
    } else {
        indices.forEach(idx => {
            if (!elements[idx]) return;
            // Step 1 (or empty) = visible from the start: not stored.
            if (propName === 'step' && !(parsedVal > 1)) delete elements[idx].step;
            // Rotation: kept between -180 and 180; none is not stored.
            else if (propName === 'rotate') {
                const a = ((Number(parsedVal) % 360) + 540) % 360 - 180;
                if (!a) delete elements[idx].rotate; else elements[idx].rotate = Math.round(a * 10) / 10;
            }
            // Disappears after: empty (or before it appears) = never.
            else if (propName === 'until' && !(parsedVal >= elementStep(elements[idx]))) delete elements[idx].until;
            else {
                const before = elements[idx][propName];
                elements[idx][propName] = (propName === 'step' || propName === 'until') ? Math.round(parsedVal) : parsedVal;
                // The element's own follow-up (e.g. a plot's example formula in the newly chosen language)
                const def = ElementRegistry.get(elements[idx].type);
                if (def && typeof def.propChanged === 'function') def.propChanged(elements[idx], propName, before);
            }
        });
    }

    commit({ redraw: 'canvas' });
}

/**
 * Marks style fields that come from the project defaults ("default")
 * and gives overridden ones a ↺ to go back to the default.
 */
/**
 * Puts a label's text in a span so it can shrink with an ellipsis,
 * keeping the label (and a tag / ↺ after it) on one line.
 */
function prepareLabel(label) {
    if (label.querySelector('.prop-label-text')) return;
    const span = document.createElement('span');
    span.className = 'prop-label-text';
    [...label.childNodes].filter(n => n.nodeType === Node.TEXT_NODE).forEach(n => span.appendChild(n));
    span.textContent = span.textContent.trim();
    span.title = span.textContent;
    label.prepend(span);
}

function markInheritedFields(panel, el) {
    panel.querySelectorAll('[data-prop]').forEach(control => {
        const key = control.dataset.prop;
        if (!isStyleKey(el.type, key)) return;
        const label = control.closest('.prop-group')?.querySelector('label');
        if (!label || label.querySelector('.prop-default-tag, .prop-reset')) return;
        prepareLabel(label);
        if (inheritsKey(el, key)) {
            // Where the value comes from: its style's name, or "default".
            const from = inheritedFrom(el, key);
            const title = from === 'default'
                ? 'From the project defaults (⚙ Project settings)'
                : `From the style "${from}"`;
            label.insertAdjacentHTML('beforeend',
                ` <span class="prop-default-tag${from === 'default' ? '' : ' from-style'}" title="${escapeHtml(title)}">${escapeHtml(from)}</span>`);
        } else {
            label.insertAdjacentHTML('beforeend',
                ` <button type="button" class="prop-reset" data-reset-prop="${key}" title="Use the project default">↺</button>`);
        }
    });
}

/** ↺ next to a field: the selected elements inherit that property again. */
function resetToDefault(key) {
    const elements = activeElements();
    getSelectedElementIndices().forEach(i => {
        if (elements[i]) delete elements[i][key];
    });
    commit({ redraw: 'all' });
}

/** Style picker for elements that have style properties. */
function styleSection(el) {
    if (!STYLE_KEYS[el.type]) return '';
    const names = styleNames(el.type);
    const current = el.style || '';
    const options = [`<option value="" ${current ? '' : 'selected'}>None (project defaults)</option>`,
        ...names.map(n => `<option value="${escapeHtml(n)}" ${n === current ? 'selected' : ''}>${escapeHtml(n)}</option>`)];
    if (current && !names.includes(current)) options.push(`<option value="${escapeHtml(current)}" selected>${escapeHtml(current)} (missing)</option>`);
    return `
        <div class="prop-group">
            <label>Style</label>
            <div class="prop-inline">
                <select class="prop-control" data-prop="style">${options.join('')}</select>
                <button class="btn btn-secondary" data-action="style-from-element"
                        title="New style from this element's look">＋</button>
                <button class="btn btn-secondary" data-action="manage-styles" title="Edit styles (Project settings)">✎</button>
            </div>
        </div>`;
}

/**
 * "＋" next to Style: a new style with the selected element's own style
 * values; the element then uses it (and stops storing those values).
 */
export function styleFromSelected() {
    const el = activeElements()[session.selectedElementIndex];
    if (!el || !STYLE_KEYS[el.type]) return false;
    const base = el.type === 'text' ? 'text-style' : `${el.type}-style`;
    let i = styleNames(el.type).length + 1;
    while (styleNames(el.type).includes(`${base}${i}`)) i++;
    const name = `${base}${i}`;
    const values = {};
    STYLE_KEYS[el.type].forEach(k => {
        if (el[k] !== undefined && el[k] !== '') {
            values[k] = el[k];
            delete el[k];
        }
    });
    // Values the element inherited from a previous style stay with it.
    const previous = el.style ? getStyle(el.type, el.style) : null;
    if (previous) Object.entries(previous).forEach(([k, v]) => { if (values[k] === undefined) values[k] = v; });
    createStyle(el.type, name, values);
    el.style = name;
    commit({ redraw: 'all' });
    emit(EVENT.openProjectSettings, { tab: 'styles', styleType: el.type, style: name });
    return true;
}

/** "✎" next to Style: the Styles tab for this element's type/style. */
export function manageStyles() {
    const el = activeElements()[session.selectedElementIndex];
    if (!el) return false;
    emit(EVENT.openProjectSettings, { tab: 'styles', styleType: el.type, style: el.style || null });
    return true;
}

/** "Make macro" field shown under any selection. */
function makeMacroSection() {
    return `
        <div class="prop-divider"></div>
        <div class="prop-group">
            <label>Make Macro</label>
            <div class="prop-inline">
                <input type="text" id="make-macro-name" class="prop-control" placeholder="name, e.g. card" spellcheck="false">
                <button class="btn btn-secondary" data-action="make-macro">🧩 Create</button>
            </div>
            <div class="prop-error" id="make-macro-error"></div>
            <p class="prop-hint">Saves the selection to macros.gl and replaces it with a reusable instance (Macros menu).</p>
        </div>`;
}

/** Make-macro button / Enter in its name field. */
export async function makeMacroFromPanel() {
    const input = document.getElementById('make-macro-name');
    const res = await makeMacroFromSelection(input ? input.value : '');
    if (!res.success) {
        const err = document.getElementById('make-macro-error');
        if (err) err.textContent = res.error;
        return false;
    }
    return true;
}

export function detachSelectedMacros() {
    return detachSelected();
}

// ---------- Properties panel events ----------
// Controls in the panel HTML carry data-prop="<property>"; buttons that
// run element-specific code carry data-element-action="<action>" (with
// an optional data-arg) and are dispatched through the element's
// `actions` (see core/registry.js). No inline handlers, no globals.

const propertiesPanel = document.getElementById('properties-body');

function onPropertyControl(e) {
    const control = e.target;
    if (!control.dataset || !control.dataset.prop) return;
    // Dropdowns, checkboxes and color fields apply on change (then the
    // panel is redrawn, since they can enable/disable other fields);
    // text/number inputs apply live while typing.
    const isChoice = control.tagName === 'SELECT' || control.type === 'checkbox' || control.classList.contains('color-field');
    if (e.type !== (isChoice ? 'change' : 'input')) return;
    const value = control.type === 'checkbox' ? (control.checked ? 'yes' : 'no') : control.value;
    updateProp(control.dataset.prop, value);
    if (isChoice) {
        renderPropertiesPanel();
    } else {
        // Inside a macro: refresh "Overridden here" without stealing focus.
        const info = document.getElementById('macro-child-info');
        const group = activeGroup();
        const el = activeElements()[session.selectedElementIndex];
        if (info && group && el) info.innerHTML = macroChildInfo(group, el);
        // The field now overrides the project default: show its ↺.
        if (el && isStyleKey(el.type, control.dataset.prop)) {
            const label = control.closest('.prop-group')?.querySelector('label');
            if (label && !label.querySelector('.prop-reset')) {
                prepareLabel(label);
                label.querySelector('.prop-default-tag')?.remove();
                label.insertAdjacentHTML('beforeend',
                    ` <button type="button" class="prop-reset" data-reset-prop="${control.dataset.prop}" title="Use the project default">↺</button>`);
            }
        }
    }
}
propertiesPanel.addEventListener('input', onPropertyControl);
propertiesPanel.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.id === 'make-macro-name') {
        e.preventDefault();
        makeMacroFromPanel();
    }
});
propertiesPanel.addEventListener('change', onPropertyControl);
// An object's glue (editor/layoutEditing.js: hang from, free it); the rest is the document type's (slides: the layout).
['change', 'click'].forEach(type => propertiesPanel.addEventListener(type, (e) => {
    if (type === 'click' && e.target.tagName === 'SELECT') return;
    const el = session.selectedElementIndex !== null ? activeElements()[session.selectedElementIndex] : null;
    if (onLayoutPanel(e, el) || pageHook('panelEvent', e, el)) {
        commit({ redraw: 'all' });
    }
}));

propertiesPanel.addEventListener('click', (e) => {
    // 🌐 / ↺ on a field: its value for the version shown only, or shared again (editor/versionsUi.js)
    const vEl = session.selectedElementIndex !== null ? activeElements()[session.selectedElementIndex] : null;
    if (vEl && versionFieldClick(e, vEl)) { commit({ redraw: 'all' }); return; }
    const follow = e.target.closest('[data-follow-link]');
    if (follow) {
        const target = propertiesPanel.querySelector('[data-prop="link"]')?.value;
        if (target && target.trim()) followLink(target.trim());
        return;
    }
    const reset = e.target.closest('[data-reset-prop]');
    if (reset) {
        resetToDefault(reset.dataset.resetProp);
        return;
    }
    const btn = e.target.closest('[data-element-action]');
    if (!btn) return;
    const elIndex = session.selectedElementIndex;
    const el = elIndex !== null ? activeElements()[elIndex] : null;
    if (!el) return;
    const result = ElementRegistry.callAction(el.type, btn.dataset.elementAction, elIndex, btn.dataset.arg, el);
    // Synchronous actions edit `el` directly; async ones save themselves.
    if (!(result instanceof Promise)) {
        commit({ redraw: 'all' });
    }
});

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
    if (pageHook('fitCanvas', ws, canvas)) return; // the type's own (a page: fits the width, scrolls)
    const s = Math.max(0.05, Math.min(1.5, Math.min((ws.clientWidth - 2 * FIT_MARGIN) / state.slideWidth,
        (ws.clientHeight - 2 * FIT_MARGIN) / state.slideHeight)));
    canvas.style.setProperty('--canvas-scale', String(s));
    canvas.style.left = `${Math.round((ws.clientWidth - state.slideWidth * s) / 2)}px`;
    canvas.style.top = `${Math.round((ws.clientHeight - state.slideHeight * s) / 2)}px`;
}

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

function renderCanvas() {
    applyFormulas(); // formula-driven settings (core/bindings.js) for the variables now
    applyDocumentSize(); // a page: as tall as its content (moved further down while dragging, say)
    updateAllConnectors(); // a moved / turned shape: its lines follow
    watchSizes();
    pageHook('beforeCanvas');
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

// ---------- Element handles (path points / corners) ----------

/**
 * Draws the element's handles (def.handles) and wires dragging them
 * (def.dragHandle). Double-clicking a point handle removes the point.
 */
function appendHandles(container, domEl, el, def, elIndex) {
    const rect = container.getBoundingClientRect();
    const unit = (container.offsetWidth || 1) / (rect.width || 1); // container units per screen px

    const paint = () => {
        domEl.querySelectorAll('.el-handle').forEach(h => h.remove());
        def.handles(el).forEach(h => {
            const node = document.createElement('div');
            node.className = `el-handle el-handle-${h.kind}`;
            node.dataset.handle = h.id;
            node.style.left = `${h.x}px`;
            node.style.top = `${h.y}px`;
            node.style.setProperty('--handle-size', `${12 * unit}px`);
            node.addEventListener('mousedown', (e) => startHandleDrag(e, h.id));
            if (h.kind === 'point' && typeof def.removePoint === 'function') {
                node.addEventListener('dblclick', (e) => {
                    e.stopPropagation();
                    if (def.removePoint(el, Number(h.id.slice(1)))) {
                        commit({ redraw: 'all' });
                    }
                });
            }
            domEl.appendChild(node);
        });
    };

    const repaint = () => {
        const view = forDrawing(el);
        applyCommonBoxStyles(domEl, view);
        def.renderDom(domEl, view, { context: 'canvas', elIndex });
        paint();
    };

    function startHandleDrag(e, id) {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const start = { x: el.x, y: el.y, width: el.width, height: el.height };
        const { stepX, stepY } = gridSteps();
        let moved = false;
        // A line's end can be attached to a shape: dropped on one of its anchors.
        const endKey = el.type === 'path' && el.closed !== 'yes' ? lineEndKey(el, id) : null;
        let snap = null;
        const onMove = (m) => {
            const r = container.getBoundingClientRect();
            let px = Math.round((m.clientX - r.left) * ((container.offsetWidth || 1) / (r.width || 1)));
            let py = Math.round((m.clientY - r.top) * ((container.offsetHeight || 1) / (r.height || 1)));
            if (!m.altKey && !m.shiftKey && state.gridSize > 0) {
                px = snapToGridPoint(px, stepX);
                py = snapToGridPoint(py, stepY);
            }
            if (endKey && !m.altKey) {
                snap = anchorUnder(activeElements(), el, px, py, container);
                if (snap) [px, py] = snap.point;
            } else {
                snap = null;
                clearAnchorDots(container);
            }
            moved = true;
            def.dragHandle(el, id, px, py, { shiftKey: m.shiftKey, start });
            repaint();
        };
        const onUp = () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
            clearAnchorDots(container);
            if (moved && endKey) {
                if (snap) el[endKey] = formatEnd(snap.target, snap.side, activeElements());
                else delete el[endKey];
                if (!el.from && !el.to) delete el.route;
            }
            if (moved) {
                commit({ redraw: 'all' });
            }
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
    }

    paint();
}

/**
 * What a drag can line up with (core/geometry.js smart guides): the other
 * objects at this level, the master's objects on a slide, and the
 * slide (or group frame) itself.
 */
function guideTargets(container, elements, movingIndices) {
    const moving = new Set(movingIndices);
    const targets = elements.filter((el, i) => !moving.has(i) && el.hidden !== 'yes');
    if (!activeGroup()) targets.push(...(pageHook('guideExtras') || []));
    return {
        targets: targets.map(el => visualBox(el)), // turned elements: the box they cover
        frame: { width: container.offsetWidth || state.slideWidth, height: container.offsetHeight || state.slideHeight },
    };
}

// ---------- Rotating ----------

/** Dragging the round handle: the element turns about its centre (paths: their points). */
function startRotate(e, el, domEl, container) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const r = domEl.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const isPath = el.type === 'path';
    const startAngle = Math.atan2(e.clientY - cy, e.clientX - cx) * 180 / Math.PI;
    const startRot = Number(el.rotate) || 0;
    const startPts = isPath ? (el.points || []).map(([fx, fy]) => [el.x + fx * el.width, el.y + fy * el.height]) : null;
    let moved = false;
    const onMove = (m) => {
        const now = Math.atan2(m.clientY - cy, m.clientX - cx) * 180 / Math.PI;
        let a = startRot + (now - startAngle);
        if (m.shiftKey) a = Math.round(a / 15) * 15;
        else {
            const right = Math.round(a / 90) * 90;
            if (Math.abs(a - right) < 3) a = right; // square angles stick
        }
        a = ((a % 360) + 540) % 360 - 180;
        moved = true;
        if (isPath) {
            // a line turns its points about the box's centre
            const ox = el.x + el.width / 2;
            const oy = el.y + el.height / 2;
            const t = (a - startRot) * Math.PI / 180;
            const pts = startPts.map(([x, y]) => [ox + (x - ox) * Math.cos(t) - (y - oy) * Math.sin(t), oy + (x - ox) * Math.sin(t) + (y - oy) * Math.cos(t)]);
            const def = ElementRegistry.get('path');
            const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
            const x0 = Math.min(...xs), y0 = Math.min(...ys);
            const w = Math.max(1, Math.max(...xs) - x0), h = Math.max(1, Math.max(...ys) - y0);
            Object.assign(el, { x: x0, y: y0, width: w, height: h, points: pts.map(([x, y]) => [(x - x0) / w, (y - y0) / h]) });
            applyCommonBoxStyles(domEl, forDrawing(el));
            def.renderDom(domEl, forDrawing(el), { context: 'canvas', elIndex: -1 });
        } else {
            el.rotate = Math.round(a * 10) / 10;
            domEl.style.transform = el.rotate ? `rotate(${el.rotate}deg)` : '';
            refreshConnectorsLive(container, activeElements());
        }
        const field = document.querySelector('[data-prop="rotate"]');
        if (field) field.value = isPath ? '' : el.rotate;
    };
    const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        if (!moved) return;
        if (!isPath && !el.rotate) delete el.rotate;
        commit({ redraw: 'all' });
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
}

// ---------- Attaching lines to shapes (core/connectors.js) ----------

const ANCHOR_SIDES = ['top', 'right', 'bottom', 'left', 'center'];

/** 'from' / 'to' when handle `id` is the first / last point of an open path. */
function lineEndKey(el, id) {
    if (!/^p\d+$/.test(id)) return null;
    const i = Number(id.slice(1));
    const n = (el.points || []).length;
    return i === 0 ? 'from' : (i === n - 1 ? 'to' : null);
}

/** The shape under (px, py) and its anchor nearest to it ({ target, side, point }), dots shown. */
function anchorUnder(elements, self, px, py, container) {
    const slack = 24 * ((container.offsetWidth || 1) / (container.getBoundingClientRect().width || 1)) / 2;
    let best = null;
    for (const el of elements) {
        if (el === self || el.type === 'path' || isLocked(el)) continue;
        const box = findTarget(elements, { id: el.id, side: 'auto' });
        if (!box || px < box.x - slack || px > box.x + box.width + slack || py < box.y - slack || py > box.y + box.height + slack) continue;
        for (const side of ANCHOR_SIDES) {
            const a = anchor(box, side);
            const d = Math.hypot(a.point[0] - px, a.point[1] - py);
            if (!best || d < best.d) best = { target: el, box, side, point: a.point, d };
        }
    }
    showAnchorDots(container, best);
    return best;
}

function clearAnchorDots(container) {
    container.querySelectorAll(':scope > .anchor-dot').forEach(n => n.remove());
}

function showAnchorDots(container, best) {
    clearAnchorDots(container);
    if (!best) return;
    const unit = (container.offsetWidth || 1) / (container.getBoundingClientRect().width || 1);
    ANCHOR_SIDES.forEach(side => {
        const [x, y] = anchor(best.box, side).point;
        const dot = document.createElement('div');
        dot.className = `anchor-dot${side === best.side ? ' active' : ''}`;
        dot.style.left = `${x}px`;
        dot.style.top = `${y}px`;
        dot.style.setProperty('--ui-unit', String(unit));
        container.appendChild(dot);
    });
}

/** A line just drawn: ends that start or stop on a shape attach to it (side facing the other end). */
export function attachDrawnLine(el, elements) {
    if (el.type !== 'path' || el.closed === 'yes' || (el.points || []).length !== 2) return;
    const pts = el.points.map(([fx, fy]) => [el.x + fx * el.width, el.y + fy * el.height]);
    ['from', 'to'].forEach((key, i) => {
        const [px, py] = pts[i];
        const hit = [...elements].reverse().find(t => t !== el && t.type !== 'path' && !isLocked(t)
            && px >= t.x && px <= t.x + t.width && py >= t.y && py <= t.y + t.height);
        if (hit) el[key] = formatEnd(hit, 'auto', elements);
    });
    if (el.from || el.to) updateConnectors(elements);
}

/** While dragging: connectors attached to what moves are redrawn at once. */
function refreshConnectorsLive(container, elements) {
    updateConnectors(elements).forEach(conn => {
        const node = container.querySelector(`:scope > [data-element-id="${conn.id}"]`);
        const def = ElementRegistry.get('path');
        if (!node || !def) return;
        const view = forDrawing(conn);
        applyCommonBoxStyles(node, view);
        def.renderDom(node, view, { context: 'canvas', elIndex: elements.indexOf(conn) });
    });
}

/** A connector dragged away from its shapes: its ends come loose (unless they moved with it). */
function detachMovedConnector(el, elements) {
    const moved = new Set(getSelectedElementIndices().map(i => elements[i]).filter(Boolean));
    for (const key of ['from', 'to']) {
        const end = parseEnd(el[key]);
        const target = end && findTarget(elements, end, el);
        if (end && !(target && moved.has(target.el))) delete el[key];
    }
}

function renderInteractiveElements(container, elements) {
    const selectedSet = new Set(getSelectedElementIndices());
    // Canvas units per screen pixel, so UI marks (step badges) keep their size.
    const rect = container.getBoundingClientRect();
    container.style.setProperty('--ui-unit', String((container.offsetWidth || 1) / (rect.width || 1)));
    const renderedItems = [];

    elements.forEach((el, elIndex) => {
        const def = ElementRegistry.get(el.type);
        const domEl = document.createElement('div');
        domEl.className = `canvas-element ${def ? def.className : 'element-shape'}`;
        domEl.dataset.elementId = String(el.id);
        if (selectedSet.has(elIndex)) {
            domEl.classList.add('selected');
        }
        if (!activeGroup()) pageHook('decorateElement', el, domEl); // slides: its steps
        decorateVersion(el, domEl); // what differs in the version shown; words not translated yet
        const locked = isLocked(el);
        if (locked) domEl.classList.add('locked');

        // Drawn with defaults/style filled in and colors resolved;
        // geometry edits use `el`.
        const view = forDrawing(el);
        applyCommonBoxStyles(domEl, view);

        if (def) {
            def.renderDom(domEl, view, { context: 'canvas', elIndex });
        }

        // Elements with handles (paths) are reshaped with those, not box edges.
        const boxResize = !def || def.boxResize !== false;
        if (!locked && def && typeof def.handles === 'function' && selectedSet.size === 1 && selectedSet.has(elIndex)) {
            appendHandles(container, domEl, el, def, elIndex);
        }

        // A round handle above a single selected element turns it (paths: their points).
        if (!locked && selectedSet.size === 1 && selectedSet.has(elIndex) && !domEl.classList.contains('editing-mode')) {
            const knob = document.createElement('div');
            knob.className = 'rotate-handle';
            knob.title = 'Drag to rotate (Shift: 15° steps)';
            knob.addEventListener('mousedown', (e) => startRotate(e, el, domEl, container));
            domEl.appendChild(knob);
        }

        renderedItems.push({ el, domEl, elIndex });

        domEl.onmousemove = (e) => {
            if (domEl.classList.contains('editing-mode') || !boxResize) return;
            if (locked) { domEl.style.cursor = 'default'; return; }
            updateResizeCursor(domEl, el, e);
        };

        const dragCallbacks = {
            onGeometryChanged() {
                showGlues(el); // the glues while it moves (editor/layoutEditing.js)
                refreshConnectorsLive(container, elements);
                if (el.type === 'group') {
                    // Rescale the contents live while the group is resized.
                    const frame = container.querySelector(`:scope > [data-element-id="${el.id}"] > .group-frame`);
                    const { sx, sy } = groupScale(el);
                    if (frame) frame.style.transform = `scale(${sx}, ${sy})`;
                }
                const xInput = document.getElementById('prop-x');
                const yInput = document.getElementById('prop-y');
                if (xInput) xInput.value = Math.round(el.x);
                if (yInput) yInput.value = Math.round(el.y);
            },
            onFinish(hasDragged, isResizing) {
                settleVersionGeometry(); // a version's own position / size back into it (core/versionView.js)
                hideGlues();
                // hung from the glue it was dropped on, or freed (dropped outside, resized)
                if (hasDragged) finishGlueDrag(getSelectedElementIndices().map(i => elements[i]).filter(Boolean).concat(getSelectedElementIndices().length ? [] : [el]), { resized: isResizing });
                else finishGlueDrag([]);
                // A connector moved on its own (not with its shapes) comes loose.
                if (hasDragged && !isResizing && isConnector(el)) detachMovedConnector(el, elements);
                if (hasDragged) commit({ redraw: 'all' });
                else renderPropertiesPanel();
            },
        };

        domEl.onmousedown = (e) => {
            if (domEl.classList.contains('editing-mode')) return;
            if (e.button !== 0) return;
            // An input's control (a slider's knob, a checkbox…) of a selected input works it, not the
            // element; not selected, or with Shift held, the press reaches here and moves it (style.css)
            if (!e.shiftKey && domEl.classList.contains('selected') && e.target.closest && e.target.closest('input[data-glslider], [data-glinput]')) return;
            // Locked: no dragging. The press goes on to the canvas, so a drag
            // selects with a rectangle; a click selects it (see the click handler).
            if (locked) return;
            e.stopPropagation();

            const multiToggle = e.ctrlKey || e.metaKey;
            let currentSelected = getSelectedElementIndices();

            if (multiToggle) {
                if (currentSelected.includes(elIndex)) {
                    currentSelected = currentSelected.filter(i => i !== elIndex);
                    const nextPrimary = currentSelected.length > 0 ? currentSelected[currentSelected.length - 1] : null;
                    setSelectedElementIndices(currentSelected, nextPrimary);
                } else {
                    setSelectedElementIndices([...currentSelected, elIndex], elIndex);
                }
                renderCanvas();
                renderPropertiesPanel();
                return;
            }

            if (!currentSelected.includes(elIndex)) {
                setSelectedElementIndices([elIndex], elIndex);
                renderCanvas();
                renderPropertiesPanel();
                const freshDom = activeContainer().querySelector(`:scope > [data-element-id="${el.id}"]`);
                if (!freshDom) return;
                beginGlueDrag(el); // what each moved object hangs from / is over (editor/layoutEditing.js)
                liftVersionGeometry([el]);
                startDragOrResize(freshDom, el, e, dragCallbacks, null, { allowResize: boxResize, guides: guideTargets(container, elements, [elIndex]) });
                return;
            }

            session.selectedElementIndex = elIndex;
            const groupItems = renderedItems
                .filter(item => getSelectedElementIndices().includes(item.elIndex))
                .map(item => ({ el: item.el, domEl: item.domEl }));

            beginGlueDrag(el);
            liftVersionGeometry(groupItems.map(item => item.el));
            startDragOrResize(domEl, el, e, dragCallbacks, groupItems, { allowResize: boxResize, guides: guideTargets(container, elements, getSelectedElementIndices()) });
        };

        if (el.link) domEl.appendChild(linkBadge(el)); // 🔗: a click follows it (editor/links.js)
        container.appendChild(domEl);
    });
}

// Canvas background click clears element selection so slide is active.
// While editing a group, clicking outside it leaves the group.
document.getElementById('slide-canvas').addEventListener('click', (e) => {
    const inEnteredGroup = e.target.closest('.group-entered');
    if (isEditingGroup() && !inEnteredGroup) {
        exitGroup();
        renderEditor();
        return;
    }
    // A click on a locked object selects it (it can't be dragged).
    const lockedNode = e.target.closest('.canvas-element.locked[data-element-id]');
    if (lockedNode && lockedNode.parentElement === activeContainer()) {
        const idx = activeElements().findIndex(x => String(x.id) === lockedNode.dataset.elementId);
        if (idx >= 0) {
            const additive = e.ctrlKey || e.metaKey;
            const current = getSelectedElementIndices();
            setSelectedElementIndices(additive ? [...new Set([...current, idx])] : [idx], idx);
            renderCanvas();
            renderPropertiesPanel();
        }
        return;
    }
    if (e.target.id === 'slide-canvas' || (inEnteredGroup && !e.target.closest('[data-element-id]'))) {
        setSelectedElementIndices([], null);
        setSelectedSlideIndices([session.currentSlideIndex]);
        renderCanvas();
        renderPropertiesPanel();
        pageHook('selectionChanged');
    }
});

// Clicking outside an editing text box commits it.
window.addEventListener('click', (e) => {
    const editingEl = document.querySelector('.canvas-element.editing-mode');
    // The format bar and the suggestion list belong to the editing.
    if (e.target.closest && e.target.closest('.format-bar, .cite-menu')) return;
    if (editingEl && !editingEl.contains(e.target)) {
        const el = session.selectedElementIndex !== null ? activeElements()[session.selectedElementIndex] : null;
        if (!el) return;
        // Elements with their own editing (columns, tables) commit themselves.
        const def = ElementRegistry.get(el.type);
        if (def && typeof def.commitEditing === 'function') def.commitEditing(editingEl, el);
        else saveAndExitTextEditing(editingEl, el);
    }
});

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

// ---------- Properties panel ----------

/** Banner shown while editing a group or a macro instance/definition. */
function editingBanner(group) {
    let text;
    if (group.type === 'macro' && group._session === 'definition') {
        text = `Editing macro <strong>${escapeHtml(group.ref)}</strong> — changes apply to <strong>every instance</strong>.`;
    } else if (group.type === 'macro') {
        text = `Editing this instance of <strong>${escapeHtml(group.ref)}</strong> — changes are saved as overrides; other instances are unaffected.`;
    } else {
        text = `Editing group <strong>#${group.id}</strong> — positions are relative to the group.`;
    }
    return `
        <div class="group-banner${group.type === 'macro' ? ' macro-banner' : ''}">
            <span>${text}</span>
            <button class="btn btn-secondary" data-action="exit-group">Done (Esc)</button>
        </div>`;
}

/**
 * While editing a macro: which definition element the selected one is
 * (its name, used by ::name overrides) and what this instance changes.
 */
function macroChildSection(group, el) {
    if (!group || group.type !== 'macro') return '';
    return `<div id="macro-child-info">${macroChildInfo(group, el)}</div>`;
}

function macroChildInfo(group, el) {
    if (group._session === 'definition') {
        return `
            <div class="prop-group">
                <label>Name in macro (used by ::name overrides)</label>
                <input type="text" class="prop-control" value="${escapeHtml(el.name || '')}" data-prop="name" spellcheck="false">
            </div>`;
    }
    if (!el._origin) {
        return `<p class="prop-hint">Extra element — only in this instance.</p>`;
    }
    const o = (group.overrides || []).find(x => x.target === el._origin);
    const changed = o ? [...Object.keys(o.props || {}), ...(o.body !== undefined ? ['text'] : [])] : [];
    return `
        <div class="prop-group">
            <label>From macro, named</label>
            <input type="text" class="prop-control prop-readonly" disabled value="::${escapeHtml(el._origin)}">
        </div>
        ${changed.length ? `
            <p class="prop-hint">Overridden here: ${changed.map(escapeHtml).join(', ')}</p>
            <button class="btn btn-secondary" data-action="reset-override" style="width: 100%;">↺ Reset to macro</button>` : ''}`;
}

// ---------- Arrange: align, distribute, layers, lock (core/arrange.js) ----------

/** Small align icons: a guide line and two bars lined up on it. */
function alignIcon(mode) {
    const horizontal = ['left', 'center', 'right'].includes(mode);
    // Bars (long, short) as [x, y, w, h] in a 16×16 box, and the guide line.
    const bars = {
        left: [[2, 3, 11, 4], [2, 9, 7, 4]], center: [[2.5, 3, 11, 4], [4.5, 9, 7, 4]], right: [[3, 3, 11, 4], [7, 9, 7, 4]],
        top: [[3, 2, 4, 11], [9, 2, 4, 7]], middle: [[3, 2.5, 4, 11], [9, 4.5, 4, 7]], bottom: [[3, 3, 4, 11], [9, 7, 4, 7]],
    }[mode];
    const at = { left: 1.5, center: 8, right: 14.5, top: 1.5, middle: 8, bottom: 14.5 }[mode];
    const line = horizontal ? `<line x1="${at}" y1="0.5" x2="${at}" y2="15.5"/>` : `<line x1="0.5" y1="${at}" x2="15.5" y2="${at}"/>`;
    return `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">${bars.map(([x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1" fill="currentColor" opacity="0.75"/>`).join('')}<g stroke="currentColor" stroke-width="1.2">${line}</g></svg>`;
}

const ALIGN_BUTTONS = [
    ['left', 'Align left edges'], ['center', 'Align centres (horizontally)'], ['right', 'Align right edges'],
    ['top', 'Align top edges'], ['middle', 'Align middles (vertically)'], ['bottom', 'Align bottom edges'],
];
const ORDER_BUTTONS = [
    ['front', 'To front', 'Bring to front (Ctrl+Shift+])'], ['forward', 'Forward', 'Bring forward (Ctrl+])'],
    ['backward', 'Backward', 'Send backward (Ctrl+[)'], ['back', 'To back', 'Send to back (Ctrl+Shift+[)'],
];

function arrangeSection(indices) {
    const elements = activeElements();
    const several = indices.length > 1;
    const allLocked = indices.every(i => isLocked(elements[i]));
    const where = several ? 'to each other' : (activeGroup() ? 'in the group' : 'on the slide');
    const btn = (action, arg, text, title, disabled = false) =>
        `<button type="button" class="btn btn-secondary arrange-btn" data-action="${action}" data-arg="${arg}" title="${title}" ${disabled ? 'disabled' : ''}>${text}</button>`;
    return `
        <div class="prop-divider"></div>
        <div class="prop-group arrange-section">
            <label>Align ${where}</label>
            <div class="arrange-row">${ALIGN_BUTTONS.map(([m, t]) => btn('align', m, alignIcon(m), t, allLocked)).join('')}</div>
            ${indices.length >= 3 ? `
            <label>Distribute evenly</label>
            <div class="arrange-row">
                ${btn('distribute', 'x', 'Horizontally', 'Equal gaps from left to right')}
                ${btn('distribute', 'y', 'Vertically', 'Equal gaps from top to bottom')}
            </div>` : ''}
            <label>Layer</label>
            <div class="arrange-row">${ORDER_BUTTONS.map(([op, text, t]) => btn('reorder', op, text, t, !canReorder(elements, indices, op))).join('')}</div>
            <label class="prop-check arrange-lock" title="A locked object can't be moved or resized; dragging on it selects with a rectangle">
                <input type="checkbox" data-arrange-lock ${allLocked ? 'checked' : ''}>
                🔒 Lock position (Ctrl+Shift+L)
            </label>
        </div>`;
}

function afterArrange(message) {
    commit({ redraw: 'panel' });
    if (message) flashSaveIndicator(message);
}

export function alignSelected(mode) {
    const indices = getSelectedElementIndices();
    if (!indices.length) return false;
    const container = activeContainer();
    const frame = { width: container.offsetWidth || state.slideWidth, height: container.offsetHeight || state.slideHeight };
    alignElements(activeElements(), indices, mode, frame);
    afterArrange();
    return true;
}

export function distributeSelected(axis) {
    const indices = getSelectedElementIndices();
    if (indices.length < 3) return false;
    distributeElements(activeElements(), indices, axis);
    afterArrange();
    return true;
}

export function reorderSelected(op) {
    const indices = getSelectedElementIndices();
    if (!indices.length || !canReorder(activeElements(), indices, op)) return false;
    const primary = activeElements()[session.selectedElementIndex];
    const next = reorderElements(activeElements(), indices, op);
    setSelectedElementIndices(next, primary ? activeElements().indexOf(primary) : next[next.length - 1]);
    afterArrange();
    return true;
}

/** Locks the selection, or unlocks it if it is all locked already (or `locked` given). */
export function toggleLockSelected(locked = null) {
    const indices = getSelectedElementIndices();
    if (!indices.length) return false;
    const lock = locked === null ? !indices.every(i => isLocked(activeElements()[i])) : locked;
    setLocked(activeElements(), indices, lock);
    afterArrange(lock ? 'Locked 🔒' : 'Unlocked');
    return true;
}

propertiesPanel.addEventListener('change', (e) => {
    if (e.target.matches && e.target.matches('[data-arrange-lock]')) toggleLockSelected(e.target.checked);
});

function renderPropertiesPanel() {
    const panelBody = document.getElementById('properties-body');
    const slide = currentSlide();
    const elements = activeElements();
    const selectedIndices = getSelectedElementIndices();
    const group = activeGroup();
    const groupBanner = (pageHook('panelBanner') || '') + (group ? editingBanner(group) : '');

    if (selectedIndices.length === 0 || !slide) {
        const below = group ? '' : (pageHook('panelPage', slide) || '');
        panelBody.innerHTML = groupBanner + `<div class="no-selection">Select an object on the canvas to inspect and customize its properties. Drag on empty space to select several.</div>`
            + below;
        return;
    }

    if (selectedIndices.length > 1) {
        const firstEl = withDefaults(elements[selectedIndices[0]]);
        panelBody.innerHTML = groupBanner + `
            <div class="prop-group">
                <label>Selection</label>
                <input type="text" class="prop-control prop-readonly" value="${selectedIndices.length} objects selected" disabled>
            </div>
            <p class="prop-hint">
                Drag or use <strong>Arrow keys</strong> to move all ${selectedIndices.length} objects together, <strong>Ctrl+X / Ctrl+C / Ctrl+V</strong> to cut/copy/paste, or <strong>Delete</strong> to remove.
            </p>
            <button class="btn btn-secondary" data-action="group-selection" style="width: 100%;">🗂️ Group (Ctrl+G)</button>
            ${arrangeSection(selectedIndices)}
            <div class="prop-divider"></div>
            <div class="prop-group">
                <label>Background Color (All Selected)</label>
                ${colorField({ 'data-prop': 'bg' }, firstEl.bg)}
            </div>
            <div class="prop-row">
                <div class="prop-group">
                    <label>Border</label>
                    ${colorField({ 'data-prop': 'borderCol' }, firstEl.borderCol)}
                </div>
                <div class="prop-group">
                    <label>Thickness</label>
                    <input type="number" class="prop-control" min="0" max="20" value="${firstEl.borderWidth}" data-prop="borderWidth">
                </div>
            </div>
        ` + makeMacroSection();
        return;
    }

    const activeIdx = selectedIndices[0];
    const rawEl = elements[activeIdx];
    const el = withDefaults(versionView(rawEl)); // shows inherited values, in the version shown
    const sessionInfo = macroChildSection(group, rawEl);
    const def = ElementRegistry.get(el.type);
    const typeLabel = def && typeof def.typeLabel === 'function'
        ? def.typeLabel(el)
        : (def ? def.label.replace(/^Add\s+/i, '') : el.type);

    let html = groupBanner + sessionInfo + `
        <div class="prop-group">
            <label>Object Type</label>
            <input type="text" class="prop-control prop-readonly" value="${escapeHtml(typeLabel)}" disabled>
        </div>
        ${styleSection(rawEl)}
        ${group ? '' : (pageHook('panelElement', rawEl) || '')}
        ${group ? '' : elementLayoutField(rawEl)}
        <div class="prop-row">
            <div class="prop-group">
                <label>X Position</label>
                <input type="number" id="prop-x" class="prop-control" value="${Math.round(el.x)}" data-prop="x">
            </div>
            <div class="prop-group">
                <label>Y Position</label>
                <input type="number" id="prop-y" class="prop-control" value="${Math.round(el.y)}" data-prop="y">
            </div>
        </div>
        <div class="prop-row">
            <div class="prop-group">
                <label>Width</label>
                <input type="number" class="prop-control" value="${Math.round(el.width)}" data-prop="width">
            </div>
            <div class="prop-group">
                <label>Height</label>
                <input type="number" class="prop-control" value="${Math.round(el.height)}" data-prop="height">
            </div>
        </div>
        ${el.type === 'path' ? '' : `
        <div class="prop-row">
            <div class="prop-group">
                <label title="Turn it about its centre (drag the round handle above it; Shift: 15° steps)">Rotation (°)</label>
                <input type="number" class="prop-control" step="1" value="${Math.round((Number(el.rotate) || 0) * 10) / 10}" data-prop="rotate">
            </div>
            <div class="prop-group">
                <label title="0 (invisible) to 1 (solid)">Opacity</label>
                <input type="number" class="prop-control" min="0" max="1" step="0.05" value="${el.opacity !== undefined ? el.opacity : 1}" data-prop="opacity">
            </div>
        </div>`}
        <div class="prop-group">
            <label title="A condition on the variables, e.g. mu > 0 (empty: always shown)">Visible when</label>
            <input type="text" class="prop-control" value="${escapeHtml((rawEl.formulas && rawEl.formulas.visible) || '')}" placeholder="always (e.g. mu > 0)" spellcheck="false" data-prop="visible" data-formula-only>
        </div>
        <div class="prop-group">
            <label title="Clicking it goes there (in the exported file; here: its 🔗). Another file (method.gl), a place in it (method.gl#results: the object named results), a place here (#results) or an address (https://…)">Link to</label>
            <div class="prop-inline">
                <input type="text" class="prop-control" value="${escapeHtml(rawEl.link || '')}" placeholder="none (e.g. method.gl, #results, https://…)" spellcheck="false" data-prop="link" list="link-targets">
                <button type="button" class="sidebar-btn" data-follow-link title="Go there">Open ↗</button>
            </div>
            <datalist id="link-targets">${linkSuggestions().map(t => `<option value="${escapeHtml(t)}">`).join('')}</datalist>
        </div>
    `;

    html += arrangeSection([activeIdx]);

    if (def) {
        html += def.properties(el, activeIdx);
    }

    if (!def || def.boxStyle !== false) html += `
        <div class="prop-divider"></div>
        <div class="prop-group">
            <label>Background Color</label>
            ${colorField({ 'data-prop': 'bg' }, el.bg)}
        </div>
        <div class="prop-row">
            <div class="prop-group">
                <label>Border</label>
                ${colorField({ 'data-prop': 'borderCol' }, el.borderCol)}
            </div>
            <div class="prop-group">
                <label>Thickness</label>
                <input type="number" class="prop-control" min="0" max="20" value="${el.borderWidth}" data-prop="borderWidth">
            </div>
        </div>
        <div class="prop-group">
            <label>Border Style</label>
            <select class="prop-control" data-prop="borderStyle">
                <option value="solid" ${el.borderStyle === 'solid' ? 'selected' : ''}>Solid</option>
                <option value="dashed" ${el.borderStyle === 'dashed' ? 'selected' : ''}>Dashed</option>
                <option value="dotted" ${el.borderStyle === 'dotted' ? 'selected' : ''}>Dotted</option>
                <option value="none" ${el.borderStyle === 'none' ? 'selected' : ''}>None</option>
            </select>
        </div>
    `;

    panelBody.innerHTML = html + makeMacroSection();
    markInheritedFields(panelBody, rawEl);
    enhanceFormulaFields(panelBody, rawEl); // "=…" in number fields: formulas of the variables
    decorateVersionFields(panelBody, rawEl); // a version's own values tagged; 🌐 (only in this version)
}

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
        insertNewElement(ElementRegistry.get(type), variantId, props);
        const elements = activeElements();
        const made = elements[elements.length - 1];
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
