// ============================================================
// elements/colorkey/colorkey.js — A colour key: keys (the runs of a
// file, a choice's options, written ones) each with a colour, that plots
// and objects share, so a run has the same colour everywhere.
//
//   .element.colorkey id:30 var:runcol source:data/runs.csv use:column:run x:1500 y:100 width:300 height:200
//   	adam: @primary
//   	sgd
//
// Its variable: runcol.adam = '#2563eb' (each key's colour: runcol[run] in
// formulas, colors:runcol on a plot layer with group:), runcol.shown = the
// keys on (all at the start). The keys come from a file (source / use /
// skip, as a choice's options), or are written (keys:"adam, sgd"), or are
// the lines of its body. The body gives the order (a key alone takes the
// theme colour of its place) and colours set by hand. On the slide it is
// a legend: a click on a key turns it off and on while presenting
// (clickable:no: not), or nothing (legend:no: a chip in the editor only).
// only:"=pick" lists just the keys a choice picked (the others hidden).
// ============================================================

import { state, pyApi, forEachElementDeep } from '../../core/state.js';
import { ElementRegistry } from '../../core/registry.js';
import { ColorkeyLang } from './colorkey.lang.js'; // what it is in a .gl file
import { ColorkeyRender } from './colorkey.render.js';
import { escapeHtml } from '../../core/render.js';
import { bindSliders, liveUpdate } from '../../core/liveEngine.js';
import { allVariables, setLiveValue, colorKeyEntries, parseColorLines } from '../../core/variables.js';
import { hasFormulas, liveApplyToCanvas } from '../../core/bindings.js';
import { colorField, redrawCanvas } from '../host.js';
import { dataTable, linkDataFile } from '../../core/plotData.js';
import { flashSaveIndicator } from '../../editor-core/saving.js';
import { commit } from '../../editor-core/edits.js';
import { session, activeElements } from '../../editor-core/session.js';
import { EVENT, emit, on } from '../../core/events.js';

function freshName(base) {
    const used = new Set(Object.keys(allVariables()).map(n => n.split('.')[0]));
    forEachElementDeep((state.slides || []).flatMap(s => s.elements || []), el => { if (el.var) used.add(el.var); });
    if (!used.has(base)) return base;
    let i = 2;
    while (used.has(`${base}${i}`)) i++;
    return `${base}${i}`;
}

function redrawLater() {
    redrawCanvas();
}

// ---------- the panel ----------

function selected() {
    const el = activeElements()[session.selectedElementIndex];
    return el && el.type === 'colorkey' ? el : null;
}

/** Writes the body: the order of `entries`, the colours set by hand. */
function writeEntries(el, entries) {
    el.entries = entries.map(e => (e.written ? `${e.key}: ${e.written}` : e.key)).join('\n');
}

let panelReady = false;
function initPanel() {
    const panel = document.getElementById('properties-body');
    if (!panel || panelReady) return;
    panelReady = true;
    const changed = () => { commit({ redraw: 'panel' }); };
    panel.addEventListener('click', async (e) => {
        const op = e.target.closest('[data-ck-op]');
        const el = selected();
        if (!op || !el) return;
        const entries = colorKeyEntries(el);
        const i = Number(op.dataset.i);
        switch (op.dataset.ckOp) {
            case 'up': case 'down': {
                const j = op.dataset.ckOp === 'up' ? i - 1 : i + 1;
                if (j < 0 || j >= entries.length) return;
                [entries[i], entries[j]] = [entries[j], entries[i]];
                writeEntries(el, entries);
                break;
            }
            case 'shuffle': {
                for (let k = entries.length - 1; k > 0; k--) { const r = Math.floor(Math.random() * (k + 1)); [entries[k], entries[r]] = [entries[r], entries[k]]; }
                writeEntries(el, entries.map(x => ({ ...x, written: '' })));
                break;
            }
            // the keys in their own order, each the theme colour of its place
            case 'reset': el.entries = el.source || el.keys ? '' : parseColorLines(el.entries).map(l => l.key).join('\n'); break;
            case 'clear': entries[i].written = ''; writeEntries(el, entries); break;
            case 'pick': {
                const api = pyApi();
                if (!api || typeof api.select_vars_file !== 'function') { flashSaveIndicator('Files need the app'); return; }
                const picked = await api.select_vars_file();
                if (!picked || !picked.success || !picked.path) return;
                const res = await linkDataFile(picked.path);
                if (!res || !res.success) { flashSaveIndicator((res && res.error) || 'The file could not be read'); return; }
                el.source = res.relative_path;
                el.original = res.original;
                delete el.keys;
                delete el.use;
                break;
            }
            case 'unlink': el.keys = colorKeyEntries(el).map(x => x.key).join(', '); delete el.source; delete el.use; delete el.original; delete el.skip; break;
            default: return;
        }
        changed();
    });
    panel.addEventListener('change', (e) => {
        const f = e.target.closest('[data-ck-color]');
        const el = selected();
        if (!f || !el) return;
        const entries = colorKeyEntries(el);
        const entry = entries[Number(f.dataset.ckColor)];
        if (!entry) return;
        entry.written = f.value;
        writeEntries(el, entries);
        changed();
    });
}

function usesOf(el) {
    const t = el.source ? dataTable(el.source) : null;
    if (!t || t.error) return [];
    if (t.json !== undefined) return [['keys', 'its keys']];
    return [['header', 'the column names'], ...(t.header || []).map(h => [`column:${h}`, `the values of ${h}`])];
}

ElementRegistry.register({
    lang: ColorkeyLang, label: 'Add Colour key', icon: '🎨', className: ColorkeyRender.className, category: 'interactive',

    // the language's, with a fresh variable and the options of a choice on the slide, if any: a colour each
    defaults() {
        const choice = activeElements().find(e => e.type === 'choice');
        const keys = choice ? (choice.source ? '' : choice.options) : 'A, B, C';
        return {
            ...ElementRegistry.langDefaults(ColorkeyLang),
            var: freshName('colors'), keys: keys || 'A, B, C',
            ...(choice && choice.source ? { source: choice.source, use: choice.use, original: choice.original, keys: undefined } : {}),
        };
    },

    // Drawing: colorkey.render.js; on the canvas the legend works once selected (style.css), like the other inputs.
    renderDom(domEl, el, ctx) {
        ColorkeyRender.renderDom(domEl, el, ctx);
        if (ctx.context !== 'canvas' || el.legend === 'no') return;
        bindSliders(domEl, {}, (name, v) => {
            setLiveValue(name, v);
            const canvas = document.getElementById('slide-canvas');
            liveUpdate(canvas, allVariables());
            if (hasFormulas()) liveApplyToCanvas(canvas, allVariables());
            redrawLater();
        });
    },

    exportStyle: ColorkeyRender.exportStyle,
    exportInner: ColorkeyRender.exportInner,

    properties(el) {
        initPanel();
        const entries = colorKeyEntries(el);
        const uses = usesOf(el);
        const rows = entries.map((e, i) => `
            <div class="ck-row">
                <span class="ck-key" title="${escapeHtml(e.key)}">${escapeHtml(e.key)}</span>
                ${colorField({ 'data-ck-color': String(i), 'data-color-key': `ck-${i}` }, e.written || e.color, { allowNone: false })}
                ${e.set ? `<button type="button" class="prop-reset" data-ck-op="clear" data-i="${i}" title="Back to the theme colour of its place">↺</button>` : '<span class="ck-auto" title="The theme colour of its place">auto</span>'}
                <button type="button" class="prop-reset" data-ck-op="up" data-i="${i}" title="Earlier" ${i === 0 ? 'disabled' : ''}>↑</button>
                <button type="button" class="prop-reset" data-ck-op="down" data-i="${i}" title="Later" ${i === entries.length - 1 ? 'disabled' : ''}>↓</button>
            </div>`).join('');
        const source = el.source
            ? `<div class="prop-group"><label>Keys from</label><div class="layer-file"><code>${escapeHtml(el.source)}</code>
                <button type="button" class="btn btn-secondary" data-ck-op="pick">Choose…</button>
                <button type="button" class="prop-reset" data-ck-op="unlink" title="Write the keys instead">✕</button></div></div>
               ${uses.length ? `<div class="prop-group"><label>Take</label><select class="prop-control" data-prop="use">${uses.map(([u, t]) => `<option value="${escapeHtml(u)}" ${(el.use || 'header') === u ? 'selected' : ''}>${escapeHtml(t)}</option>`).join('')}</select></div>` : ''}`
            : `<div class="prop-group"><label>Keys (separated by commas)</label><input type="text" class="prop-control" data-prop="keys" value="${escapeHtml(el.keys || '')}" spellcheck="false"></div>
               <button type="button" class="btn btn-secondary" data-ck-op="pick" title="The runs of a CSV column, its column names, a JSON's keys">📄 Keys from a file…</button>`;
        const name = escapeHtml(el.var || 'colors');
        return `
            <div class="prop-divider"></div>
            <div class="prop-row">
                <div class="prop-group"><label>Variable</label><input type="text" class="prop-control" data-prop="var" value="${name}" spellcheck="false"></div>
                <div class="prop-group"><label>Title</label><input type="text" class="prop-control" data-prop="label" value="${escapeHtml(el.label || '')}"></div>
            </div>
            ${source}
            <div class="prop-group"><label>Colours</label><div class="ck-rows">${rows || '<p class="prop-hint"><em>No keys yet.</em></p>'}</div>
                <div class="arrange-row" style="margin-top:6px;"><button type="button" class="btn btn-secondary" data-ck-op="shuffle">🔀 Shuffle</button><button type="button" class="btn btn-secondary" data-ck-op="reset">↺ Palette order</button></div></div>
            <label class="prop-check"><input type="checkbox" data-prop="legend" ${el.legend !== 'no' ? 'checked' : ''}> Shown on the slide as a legend</label>
            <label class="prop-check"><input type="checkbox" data-prop="clickable" ${el.clickable !== 'no' ? 'checked' : ''} ${el.legend === 'no' ? 'disabled' : ''}> A click on a key turns it off and on (while presenting)</label>
            <div class="prop-group"><label title="Only the keys this gives are listed in the legend: a choice's variable (=pick), a list, a condition…">Only list</label><input type="text" class="prop-control" data-prop="only" value="${escapeHtml(el.only || '')}" placeholder="every key (e.g. =pick, a choice)" spellcheck="false" ${el.legend === 'no' ? 'disabled' : ''}></div>
            <p class="prop-hint">Each key has a colour: <code>${name}[run]</code> in formulas (a shape's fill: <code>=${name}[pick]</code>), <code>colors:${name}</code> on a plot layer with <em>One per value of</em>. The keys on: <code>${name}.shown</code> (<em>Only show</em> <code>=${name}.shown</code>).</p>`;
    },
});

export { parseColorLines };
