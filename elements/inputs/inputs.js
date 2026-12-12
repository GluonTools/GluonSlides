// ============================================================
// elements/inputs/inputs.js — Inputs that set a variable, besides the
// slider (elements/slider): a checkbox (true / false), a number box, a
// text box and a choice from a list (one option, or several with
// multiple:yes). Like the slider they work on the canvas, while
// presenting and in an exported HTML (core/liveEngine.js), and what is
// chosen there doesn't change the file; `value` is where they start.
//
//   .element.checkbox  id:3 var:show_fit value:yes label:"Show the fit"
//   .element.numberbox id:4 var:n min:1 max:1000 increment:1 value:100 label:"Samples"
//   .element.textbox   id:5 var:method value:"Adam" label:"Optimiser"
//   .element.choice    id:6 var:opts options:"Adam, SGD, NGD" value:"Adam" multiple:no label:"Methods"
//   .element.choice    id:7 var:run source:data/runs.csv use:header original:"/home/me/exp/runs.csv"
//
// A choice may take its options from a file in the project (copied into
// data/ and followed when the original changes): a CSV's column names
// (use:header) or a column's values (use:column:optimizer), a JSON's keys
// (use:keys) or the keys of an object inside it (use:keys:runs.final);
// skip:"step" leaves some out (a plot's x column, say).
// ============================================================

import { state, pyApi } from '../../core/state.js';
import { dataTable, linkDataFile } from '../../core/plotData.js';
import { ElementRegistry } from '../../core/registry.js';
import { CheckboxLang, NumberboxLang, TextboxLang, ChoiceLang } from './inputs.lang.js';
import { CheckboxRender, NumberboxRender, TextboxRender, ChoiceRender } from './inputs.render.js';
import { escapeHtml } from '../../core/render.js';
import { colorField, redrawCanvas } from '../host.js';
import { bindSliders, liveUpdate } from '../../core/liveEngine.js';
import { allVariables, setLiveValue, choiceOptions, fileOptions } from '../../core/variables.js';
import { hasFormulas, liveApplyToCanvas } from '../../core/bindings.js';
import { session, activeElements } from '../../editor-core/session.js';
import { flashSaveIndicator } from '../../editor-core/saving.js';
import { commit } from '../../editor-core/edits.js';
import { EVENT, emit, on } from '../../core/events.js';

/**
 * The canvas redrawn. A control on it being typed in (focus moved to it
 * meanwhile) stays as it was: focused, with its text and selection.
 */
function redrawCanvasLater() {
    const focused = document.activeElement;
    const box = focused && focused.matches('[data-glinput]') && focused.closest('#slide-canvas [data-element-id]');
    const typing = box && focused.tagName === 'INPUT' && focused.type === 'text';
    const kept = typing ? { value: focused.value, start: focused.selectionStart, end: focused.selectionEnd } : null;
    redrawCanvas();
    if (!box) return;
    const again = document.querySelector(`#slide-canvas [data-element-id="${box.dataset.elementId}"] [data-glinput]`);
    if (!again || again === focused) return;
    again.focus();
    if (kept && again.type === 'text') {
        again.value = kept.value;
        again.setSelectionRange(kept.start, kept.end);
    }
}

/** On the canvas the control works: the variable follows (not saved); let go, the canvas redrawn. */
function bindOnCanvas(domEl, ctx) {
    const nodes = domEl.querySelectorAll('[data-glinput]');
    if (ctx.context !== 'canvas') return; // drawn disabled (inputs.render.js)
    bindSliders(domEl, {}, (name, v) => {
        setLiveValue(name, v);
        const canvas = document.getElementById('slide-canvas');
        liveUpdate(canvas, allVariables());
        if (hasFormulas()) liveApplyToCanvas(canvas, allVariables());
    });
    nodes.forEach(n => n.addEventListener('change', () => { if (hasFormulas()) requestAnimationFrame(redrawCanvasLater); }));
}

const field = (el, key, label, type = 'text', extra = '') => `
    <div class="prop-group">
        <label>${label}</label>
        <input type="${type}" class="prop-control" ${type === 'number' ? 'step="any"' : 'spellcheck="false"'} value="${escapeHtml(el[key] ?? '')}" data-prop="${key}" ${extra}>
    </div>`;
const commonFields = (el) => `
    <div class="prop-divider"></div>
    <div class="prop-row">${field(el, 'var', 'Variable', 'text', 'pattern="[A-Za-z_][A-Za-z0-9_]*"')}${field(el, 'label', 'Label')}</div>`;
const styleFields = (el) => `
    <div class="prop-row">
        <div class="prop-group"><label>Text size</label><input type="number" class="prop-control" min="6" value="${Number(el.fontSize) || 28}" data-prop="fontSize"></div>
        <div class="prop-group"><label>Colour</label>${colorField({ 'data-prop': 'accent' }, el.accent || '#2563eb', { allowNone: false })}</div>
    </div>`;
const hint = (el, what) => `<p class="prop-hint">${what} In formulas <code>${escapeHtml(el.var || 'x')}</code>, in text <code>.${escapeHtml(el.var || 'x')}</code>. Using it on the canvas or while presenting doesn't change the file; <em>Starts at</em> does.</p>`;

// ---------- checkbox ----------

ElementRegistry.register({
    lang: CheckboxLang, label: 'Add Checkbox', icon: '☑️', className: CheckboxRender.className, category: 'interactive',
    renderDom(domEl, el, ctx) { CheckboxRender.renderDom(domEl, el, ctx); bindOnCanvas(domEl, ctx); },
    exportStyle: CheckboxRender.exportStyle,
    exportInner: CheckboxRender.exportInner,
    properties: (el) => `${commonFields(el)}
        <label class="prop-check"><input type="checkbox" data-prop="value" ${el.value === 'yes' ? 'checked' : ''}> Starts ticked</label>
        ${styleFields(el)}
        ${hint(el, 'True or false: in formulas <code>True</code> / <code>False</code> (1 / 0), e.g. <em>Visible when</em> <code>' + escapeHtml(el.var || 'show') + '</code>; in text true / false, or your own words: <code>.' + escapeHtml(el.var || 'show') + '[on|off]</code>.')}`,
});

// ---------- number box ----------

ElementRegistry.register({
    lang: NumberboxLang, label: 'Add Number box', icon: '🔢', className: NumberboxRender.className, category: 'interactive',
    renderDom(domEl, el, ctx) { NumberboxRender.renderDom(domEl, el, ctx); bindOnCanvas(domEl, ctx); },
    exportStyle: NumberboxRender.exportStyle,
    exportInner: NumberboxRender.exportInner,
    properties: (el) => `${commonFields(el)}
        <div class="prop-row">${field(el, 'min', 'From', 'number', 'placeholder="none"')}${field(el, 'max', 'To', 'number', 'placeholder="none"')}</div>
        <div class="prop-row">${field(el, 'step', 'Step', 'number', 'placeholder="any"')}${field(el, 'value', 'Starts at', 'number')}</div>
        ${styleFields(el)}${hint(el, 'A number typed in (kept inside From…To).')}`,
});

// ---------- text box ----------

ElementRegistry.register({
    lang: TextboxLang, label: 'Add Text box', icon: '🔤', className: TextboxRender.className, category: 'interactive',
    renderDom(domEl, el, ctx) { TextboxRender.renderDom(domEl, el, ctx); bindOnCanvas(domEl, ctx); },
    exportStyle: TextboxRender.exportStyle,
    exportInner: TextboxRender.exportInner,
    properties: (el) => `${commonFields(el)}
        <div class="prop-row">${field(el, 'value', 'Starts with')}</div>
        ${styleFields(el)}${hint(el, 'A text typed in; in formulas compare it: <code>' + escapeHtml(el.var || 'name') + " == 'Adam'</code>.")}`,
});

// ---------- choice ----------

// ---------- a choice's options from a file (source:data/run.csv use:header) ----------

/** What "Take" offers for the file: [[use, label]] (a CSV: its header, a column's values; a JSON: its keys, an object's keys inside). */
function usesOf(el) {
    const t = el.source ? dataTable(el.source) : null;
    if (!t || t.error) return [];
    if (t.json !== undefined) {
        const out = [['keys', Array.isArray(t.json) ? 'its items' : 'its keys']];
        const walk = (node, path, depth) => {
            if (!node || typeof node !== 'object' || Array.isArray(node) || depth > 3) return;
            Object.entries(node).forEach(([k, v]) => {
                if (v && typeof v === 'object') {
                    const at = path ? `${path}.${k}` : k;
                    out.push([`keys:${at}`, Array.isArray(v) ? `the items of ${at}` : `the keys of ${at}`]);
                    walk(v, at, depth + 1);
                }
            });
        };
        walk(t.json, '', 0);
        return out.slice(0, 60);
    }
    return [['header', 'the column names'], ...(t.header || []).map(h => [`column:${h}`, `the values of ${h}`])];
}

function sourceFields(el) {
    if (!el.source) {
        return `${field(el, 'options', 'Options (separated by commas)')}
        <button type="button" class="btn btn-secondary" data-choice-op="pick" title="A CSV (its column names, or a column's values) or a JSON (its keys), followed when your script rewrites it">📄 Options from a file…</button>`;
    }
    const r = fileOptions(el);
    const uses = usesOf(el);
    const use = el.use || (uses[0] && uses[0][0]) || '';
    const info = r.loading ? '<span class="prop-hint">reading…</span>'
        : r.error ? `<span class="prop-error">${escapeHtml(r.error)}</span>`
            : `<span class="prop-hint">${r.options.length} option${r.options.length === 1 ? '' : 's'}: ${escapeHtml(r.options.slice(0, 6).join(', '))}${r.options.length > 6 ? ', …' : ''}</span>`;
    return `<div class="prop-group"><label>Options from</label>
            <div class="layer-file"><code>${escapeHtml(el.source)}</code>
            <button type="button" class="btn btn-secondary" data-choice-op="pick">Choose…</button>
            <button type="button" class="prop-reset" data-choice-op="clear" title="Write the options instead">✕</button></div></div>
        ${uses.length ? `<div class="prop-group"><label>Take</label><select class="prop-control" data-prop="use">${uses.map(([u, t]) => `<option value="${escapeHtml(u)}" ${u === use ? 'selected' : ''}>${escapeHtml(t)}</option>`).join('')}</select></div>` : ''}
        <div class="prop-group">${info}</div>`;
}

let choicePanel = false;
function initChoicePanel() {
    const panel = document.getElementById('properties-body');
    if (!panel || choicePanel) return;
    choicePanel = true;
    panel.addEventListener('click', async (e) => {
        const op = e.target.closest('[data-choice-op]');
        if (!op) return;
        const el = activeElements()[session.selectedElementIndex];
        if (!el || el.type !== 'choice') return;
        if (op.dataset.choiceOp === 'clear') {
            el.options = choiceOptions(el).join(', '); // the options it had, now written
            delete el.source; delete el.use; delete el.original;
        } else {
            const api = pyApi();
            if (!api || typeof api.select_vars_file !== 'function') { flashSaveIndicator('Files need the app'); return; }
            const picked = await api.select_vars_file();
            if (!picked || !picked.success || !picked.path) return;
            const res = await linkDataFile(picked.path);
            if (!res || !res.success) { flashSaveIndicator((res && res.error) || 'The file could not be read'); return; }
            el.source = res.relative_path;
            el.original = res.original;
            delete el.use;
        }
        commit({ redraw: 'panel' });
    });
}

/** The options a file gave are kept written too (the file says what it last gave; an export without it reads them). */
function keepFileOptions(el) {
    if (!el.source) return;
    const r = fileOptions(el);
    if (!r.loading && !r.error) el.options = choiceOptions(el).join(', ');
}

ElementRegistry.register({
    lang: ChoiceLang, label: 'Add Choice', icon: '📋', className: ChoiceRender.className, category: 'interactive',
    renderDom(domEl, el, ctx) { keepFileOptions(el); ChoiceRender.renderDom(domEl, el, ctx); bindOnCanvas(domEl, ctx); },
    exportStyle: ChoiceRender.exportStyle,
    exportInner: ChoiceRender.exportInner,
    // several options: the list grows to show them
    propChanged(el, prop) {
        if (prop === 'multiple' && el.multiple === 'yes') el.height = Math.max(el.height, Math.round((Number(el.fontSize) || 28) * 1.5 * Math.min(8, Math.max(2, choiceOptions(el).length)) + (el.label ? (Number(el.fontSize) || 28) * 1.4 : 0)));
    },
    properties: (el) => `${(initChoicePanel(), '')}${commonFields(el)}
        ${sourceFields(el)}
        <div class="prop-row">${field(el, 'value', el.multiple === 'yes' ? 'Starts with (commas)' : 'Starts with')}</div>
        <label class="prop-check"><input type="checkbox" data-prop="multiple" ${el.multiple === 'yes' ? 'checked' : ''}> Several at once (Ctrl+click in the list)</label>
        ${styleFields(el)}
        ${hint(el, el.multiple === 'yes' ? 'The options chosen, a list: in formulas <code>\'B\' in ' + escapeHtml(el.var || 'choice') + '</code>; in text they are listed.' : 'The option chosen, a text: in formulas <code>' + escapeHtml(el.var || 'choice') + " == 'B'</code>.")}`,
});
