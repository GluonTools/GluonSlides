// ============================================================
// editor/propertiesPanel.js — The properties panel: what it shows for the
// selection (renderPropertiesPanel), a value typed or chosen in it
// (updateProp: formulas, positions, a version's words), styles, the macro
// and arrange sections and their buttons. editor/editor.js draws it with
// the rest (renderEditor) and re-exports what other modules call.
// ============================================================

import { versionView } from '../core/versionView.js';
import { decorateVersionFields, versionFieldClick } from './versionsUi.js';
import { state } from '../core/state.js';
import { ElementRegistry } from '../core/registry.js';
import { setFormula } from '../core/bindings.js';
import { freeByHand, elementLayoutField, onLayoutPanel } from './layoutEditing.js';
import { enhanceFormulaFields } from '../ui/formulaField.js';
import { escapeHtml } from '../core/render.js';
import {
    alignElements, distributeElements, reorderElements, canReorder, setLocked, isLocked,
} from '../core/arrange.js';
import { elementStep } from '../core/steps.js';
import { makeMacroFromSelection, detachSelected } from './macroOps.js';
import { colorField } from '../ui/colorPicker.js';
import {
    withDefaults, isStyleKey, inheritsKey, inheritedFrom, STYLE_KEYS, styleNames,
    getStyle, createStyle,
} from '../core/defaults.js';
import { placeholder } from '../ui/busy.js';
import { flashSaveIndicator } from '../editor-core/saving.js';
import { commit } from '../editor-core/edits.js';
import {
    session, getSelectedElementIndices, setSelectedElementIndices, activeElements, activeGroup, currentSlide,
} from '../editor-core/session.js';
import { pageHook } from './docEditor.js';
import { followLink } from './links.js';
import { objectNames } from '../core/links.js';
import { EVENT, emit, on } from '../core/events.js';
import { activeContainer } from './editor.js';

/** What the Link field suggests: the places in this file (#name: its named objects). */
function linkSuggestions() {
    return [...objectNames(state)].sort().map(n => `#${n}`);
}

/** The alignment last chosen for a text (new texts start with it). */
export let lastTextAlign = null;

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
    if (propName.startsWith('arg:')) { // a component's parameter on its instances (elements/macro/macro.js)
        const name = propName.slice(4);
        indices.forEach(idx => {
            const e = elements[idx];
            if (!e || e.type !== 'macro') return;
            e.args = { ...(e.args || {}) };
            if (String(value ?? '') === '') delete e.args[name]; else e.args[name] = value;
            if (!Object.keys(e.args).length) delete e.args;
        });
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
            <label>Make Component</label>
            <div class="prop-inline">
                <input type="text" id="make-macro-name" class="prop-control" placeholder="name, e.g. card" spellcheck="false">
                <button class="btn btn-secondary" data-action="make-macro">🧩 Create</button>
            </div>
            <div class="prop-error" id="make-macro-error"></div>
            <p class="prop-hint">Saves the selection to macros.gl as a component and replaces it with an instance (Components menu).</p>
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

// ---------- Properties panel ----------

/** Banner shown while editing a group or a macro instance/definition. */
function editingBanner(group) {
    let text;
    if (group.type === 'macro' && group._session === 'definition') {
        text = `Editing component <strong>${escapeHtml(group.ref)}</strong> — changes apply to <strong>every instance</strong>.`;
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
                <label>Name in component (used by ::name overrides)</label>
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
            <label>From component, named</label>
            <input type="text" class="prop-control prop-readonly" disabled value="::${escapeHtml(el._origin)}">
        </div>
        ${changed.length ? `
            <p class="prop-hint">Overridden here: ${changed.map(escapeHtml).join(', ')}</p>
            <button class="btn btn-secondary" data-action="reset-override" style="width: 100%;">↺ Reset to component</button>` : ''}`;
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

export function renderPropertiesPanel() {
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

    if (!def || (typeof def.boxStyle === 'function' ? def.boxStyle(el) : def.boxStyle !== false)) html += `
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
