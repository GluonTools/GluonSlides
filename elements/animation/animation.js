// ============================================================
// elements/animation/animation.js — An animation: variables that move by
// themselves while presenting, all in step (core/liveEngine.js plays it).
// In the editor it is a small dashed chip saying what it does; in the
// slide show and the exports it is invisible. It starts when its slide is
// shown, or at its build step (step:2: the second click), and stops after
// `until`, when it ends, or when the slide is left; the variables keep the
// values they reached. The PDF shows each step as the animations end there.
//
//   .element.animation id:20 duration:3 easing:inout repeat:once step:2
//   	mu: -2 -> 2
//   	sigma: 1 -> 0.5
//   	phase = 2*pi*t/4
//
// A line "name: from -> to" goes from one value to the other over the
// duration (with the easing; repeat: once, loop, bounce); "name = …" is a
// formula of t (seconds) and p (the eased progress, 0 to 1).
// ============================================================

import { redrawCanvas } from '../host.js';
import { state } from '../../core/state.js';
import { ElementRegistry } from '../../core/registry.js';
import { AnimationLang } from './animation.lang.js'; // what it is in a .gl file
import { AnimationRender, specOf } from './animation.render.js';
import { escapeHtml } from '../../core/render.js';
import { parseTracks, animationAt, animationPlayer, liveUpdate, formatValue, EASINGS } from '../../core/liveEngine.js';
import { allVariables, setLiveValue } from '../../core/variables.js';
import { liveApplyToCanvas } from '../../core/bindings.js';
import { commit } from '../../editor-core/edits.js';
import { session, activeElements } from '../../editor-core/session.js';
import { EVENT, emit, on } from '../../core/events.js';

const REPEATS = [['once', 'once'], ['loop', 'loop'], ['bounce', 'back and forth']];
const EASING_LABELS = { linear: 'steady', in: 'speeding up', out: 'slowing down', inout: 'smooth (in and out)' };

// ---------- preview in the editor ----------

let preview = null; // { player, el }

function showValues(values) {
    Object.entries(values).forEach(([k, v]) => setLiveValue(k, v));
    const canvas = document.getElementById('slide-canvas');
    const vars = allVariables();
    liveUpdate(canvas, vars);
    liveApplyToCanvas(canvas, vars);
}

function stopPreview(redraw = true) {
    if (!preview) return;
    preview.player.stopAll();
    preview = null;
    document.querySelectorAll('[data-anim-op="preview"]').forEach(b => { b.textContent = '▶ Preview'; });
    if (redraw) redrawCanvas();
}

function startPreview(el) {
    stopPreview(false);
    const vars = { ...allVariables() };
    const names = parseTracks(el.tracks).filter(t => !t.error).map(t => t.name);
    const player = animationPlayer(vars, () => {
        showValues(Object.fromEntries(names.map(n => [n, vars[n]])));
        if (!player.isRunning()) setTimeout(() => stopPreview(true), 0);
    });
    preview = { player, el };
    player.start('preview', specOf(el));
    document.querySelectorAll('[data-anim-op="preview"]').forEach(b => { b.textContent = '■ Stop'; });
}

// ---------- the panel's lines ----------

function writeTracks(el, rows) {
    el.tracks = rows.filter(r => r.name).map(r => (r.mode === 'formula' ? `${r.name} = ${r.formula || '0'}` : `${r.name}: ${r.from || '0'} -> ${r.to || '0'}`)).join('\n');
}

function rowsOf(el) {
    return parseTracks(el.tracks).filter(t => !t.error).map(t => (t.formula !== undefined
        ? { name: t.name, mode: 'formula', formula: t.formula } : { name: t.name, mode: 'range', from: t.from, to: t.to }));
}

function selected() {
    const el = activeElements()[session.selectedElementIndex];
    return el && el.type === 'animation' ? el : null;
}

function initPanel() {
    const panel = document.getElementById('properties-body');
    if (!panel || panel._animPanel) return;
    panel._animPanel = true;
    panel.addEventListener('change', (e) => {
        const f = e.target.closest('[data-anim-field]');
        const el = selected();
        if (!f || !el) return;
        const rows = rowsOf(el);
        const i = Number(f.dataset.row);
        if (!rows[i]) return;
        rows[i][f.dataset.animField] = f.value.trim();
        writeTracks(el, rows);
        commit({ redraw: 'panel' });
    });
    panel.addEventListener('input', (e) => {
        const scrub = e.target.closest('[data-anim-scrub]');
        const el = selected();
        if (!scrub || !el) return;
        stopPreview(false);
        const t = Number(scrub.value);
        const { values } = animationAt(specOf(el), t, allVariables());
        showValues(values);
        const out = panel.querySelector('[data-anim-time]');
        if (out) out.textContent = `t = ${t.toFixed(2)} s · ${Object.entries(values).map(([k, v]) => `${k} = ${formatValue(v)}`).join(', ')}`;
    });
    panel.addEventListener('click', (e) => {
        const op = e.target.closest('[data-anim-op]');
        const el = selected();
        if (!op || !el) return;
        const rows = rowsOf(el);
        switch (op.dataset.animOp) {
            case 'add': {
                const vars = Object.keys(allVariables());
                rows.push({ name: vars.find(v => !rows.some(r => r.name === v)) || 'v', mode: 'range', from: '0', to: '1' });
                writeTracks(el, rows);
                break;
            }
            case 'remove': rows.splice(Number(op.dataset.row), 1); writeTracks(el, rows); break;
            case 'preview':
                if (preview) stopPreview(true); else startPreview(el);
                return;
            default: return;
        }
        commit({ redraw: 'panel' });
    });
}

ElementRegistry.register({
    lang: AnimationLang, label: 'Add Animation', icon: '⏱️', className: AnimationRender.className, category: 'interactive',

    // the language's, moving the project's first variable
    defaults() {
        const name = Object.keys(allVariables())[0] || 'v';
        return { ...ElementRegistry.langDefaults(AnimationLang), tracks: `${name}: 0 -> 1` };
    },

    // Drawing: animation.render.js.
    renderDom: AnimationRender.renderDom,
    exportStyle: AnimationRender.exportStyle,
    exportInner: AnimationRender.exportInner,

    properties(el) {
        initPanel();
        const vars = allVariables();
        const names = Object.keys(vars).sort();
        const rows = rowsOf(el).map((r, i) => `
            <div class="anim-row">
                <input class="prop-control" list="anim-var-names" value="${escapeHtml(r.name)}" data-anim-field="name" data-row="${i}" spellcheck="false" title="The variable">
                <select class="prop-control" data-anim-field="mode" data-row="${i}">
                    <option value="range" ${r.mode === 'range' ? 'selected' : ''}>from → to</option>
                    <option value="formula" ${r.mode === 'formula' ? 'selected' : ''}>= formula of t</option>
                </select>
                ${r.mode === 'formula'
        ? `<input class="prop-control anim-wide" value="${escapeHtml(r.formula || '')}" data-anim-field="formula" data-row="${i}" spellcheck="false" placeholder="e.g. 2*sin(2*pi*t/3)" title="t: seconds; p: progress 0→1 (eased)">`
        : `<input class="prop-control" value="${escapeHtml(r.from ?? '')}" data-anim-field="from" data-row="${i}" spellcheck="false" title="From (a number or a formula)">
                   <input class="prop-control" value="${escapeHtml(r.to ?? '')}" data-anim-field="to" data-row="${i}" spellcheck="false" title="To (a number or a formula)">`}
                <button type="button" class="prop-reset" data-anim-op="remove" data-row="${i}" title="Remove">✕</button>
            </div>`).join('');
        const d = Number(el.duration) > 0 ? Number(el.duration) : 10;
        return `
            <div class="prop-divider"></div>
            <div class="prop-group">
                <label>What moves</label>
                <div class="anim-rows">${rows || '<p class="prop-hint"><em>Nothing yet.</em></p>'}</div>
                <datalist id="anim-var-names">${names.map(n => `<option value="${escapeHtml(n)}">`).join('')}</datalist>
                <button type="button" class="btn btn-secondary" data-anim-op="add">＋ A variable</button>
            </div>
            <div class="prop-row">
                <div class="prop-group"><label title="Seconds (empty: it goes on until the slide is left)">Duration (s)</label><input type="number" class="prop-control" min="0" step="0.1" value="${el.duration ?? ''}" placeholder="no end" data-prop="duration"></div>
                <div class="prop-group"><label>Pace</label><select class="prop-control" data-prop="easing">${EASINGS.map(k => `<option value="${k}" ${(el.easing || 'linear') === k ? 'selected' : ''}>${EASING_LABELS[k]}</option>`).join('')}</select></div>
            </div>
            <div class="prop-row">
                <div class="prop-group"><label>Repeat</label><select class="prop-control" data-prop="repeat">${REPEATS.map(([k, t]) => `<option value="${k}" ${(el.repeat || 'once') === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
                <div class="prop-group"><label title="When it stops (its slide left, or after its last step)">Afterwards</label><select class="prop-control" data-prop="afterwards">
                    <option value="keep" ${(el.afterwards || 'keep') === 'keep' ? 'selected' : ''}>keep the values</option>
                    <option value="reset" ${el.afterwards === 'reset' ? 'selected' : ''}>back to the start</option></select></div>
            </div>
            <div class="prop-group">
                <button type="button" class="btn btn-secondary" data-anim-op="preview">${preview ? '■ Stop' : '▶ Preview'}</button>
                <input type="range" min="0" max="${d}" step="${d / 200}" value="0" data-anim-scrub style="width:100%; margin-top:6px;" title="Look at a moment of it">
                <div class="prop-hint" data-anim-time>Drag to look at a moment.</div>
            </div>
            <p class="prop-hint">Invisible when presenting: it starts when the slide shows, or at <em>Appears at step</em> (a click), and stops after <em>Disappears after step</em>, at its end, or when the slide is left. Moving one of its variables by hand (a slider) stops it. The PDF shows where it ends at each step.</p>`;
    },
});

