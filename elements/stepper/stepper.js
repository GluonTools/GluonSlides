// ============================================================
// elements/stepper/stepper.js — A scroll stepper (pages only): a stretch
// of the page that counts steps as the reader scrolls through it.
//
//   .stepper id:30 x:60 y:1200 width:1080 height:1800 steps:3 pin:yes
//   	k: 0.5 -> 4
//
// The objects in it (their top left inside the band) with "Appears at
// step" show at their steps, and hide again when the reader scrolls
// back; its lines move variables with the scrolling (as an animation's
// over time: p and t the progress, 0 at its top and 1 at its bottom,
// step its step), so plots, texts and formulas follow. pin:yes: what it
// holds stays on screen while the band scrolls by. On the canvas a band
// with a mark per step; in the editor its variables follow the canvas's
// scrolling too (the reading line: the middle of the window).
// ============================================================

import { state } from '../../core/state.js';
import { ElementRegistry } from '../../core/registry.js';
import { StepperLang } from './stepper.lang.js';
import { StepperRender } from './stepper.render.js';
import { escapeHtml } from '../../core/render.js';
import { liveUpdate, formatValue } from '../../core/liveEngine.js';
import { allVariables, setLiveValue } from '../../core/variables.js';
import { liveApplyToCanvas } from '../../core/bindings.js';
import { stepperSpec, stepperValues, stepAt, stepperSteps, stepperMembers } from '../../core/stepper.js';
import { session, activeElements } from '../../editor-core/session.js';
import { EVENT, emit, on } from '../../core/events.js';

/** Shows the values its lines give at progress p on the canvas; returns them. */
function showAt(st, p) {
    const values = stepperValues(stepperSpec(st), p, allVariables());
    const changed = Object.entries(values).filter(([k, v]) => allVariables()[k] !== v);
    if (!changed.length) return values;
    changed.forEach(([k, v]) => setLiveValue(k, v));
    const canvas = document.getElementById('slide-canvas');
    const vars = allVariables();
    if (canvas) { liveUpdate(canvas, vars); liveApplyToCanvas(canvas, vars); }
    return values;
}

// The page's canvas scrolled (types/page/editor): each stepper's variables where the reading line is.
on(EVENT.pageScrolled, (d) => {
    const { top, height } = d || {};
    const page = state.slides[0];
    if (!page || !Number.isFinite(top)) return;
    const line = top + height / 2;
    (page.elements || []).forEach(st => {
        if (st.type !== 'stepper' || !String(st.tracks || '').trim()) return;
        const p = (line - Number(st.y)) / Math.max(1, Number(st.height));
        showAt(st, Math.min(1, Math.max(0, p)));
    });
});

function selected() {
    const el = activeElements()[session.selectedElementIndex];
    return el && el.type === 'stepper' ? el : null;
}

function initPanel() {
    const panel = document.getElementById('properties-body');
    if (!panel || panel._stepperPanel) return;
    panel._stepperPanel = true;
    panel.addEventListener('input', (e) => {
        const scrub = e.target.closest('[data-stepper-scrub]');
        const el = selected();
        if (!scrub || !el) return;
        const p = Number(scrub.value);
        const values = showAt(el, p);
        const out = panel.querySelector('[data-stepper-at]');
        if (out) out.textContent = `step ${stepAt(el, p)} · p = ${p.toFixed(2)}${Object.keys(values).length ? ' · ' : ''}${Object.entries(values).map(([k, v]) => `${k} = ${formatValue(v)}`).join(', ')}`;
    });
}

ElementRegistry.register({
    lang: StepperLang, label: 'Add Scroll stepper', icon: '⇅', className: StepperRender.className, category: 'interactive',
    docTypes: ['page'], // a page's: slides have clicks
    boxStyle: false,
    typeLabel: () => 'Scroll stepper',

    renderDom: StepperRender.renderDom,
    exportStyle: StepperRender.exportStyle,
    exportInner: StepperRender.exportInner,
    exportAttrs: StepperRender.exportAttrs,

    properties(el) {
        initPanel();
        const page = state.slides[session.currentSlideIndex];
        const n = stepperSteps(el);
        const members = page ? stepperMembers(el, page) : [];
        const later = members.filter(m => Number(m.step) > 1 || m.until !== undefined).length;
        return `
            <div class="prop-divider"></div>
            <div class="prop-row">
                <div class="prop-group"><label title="How many steps go by while the reader scrolls through it (the band is cut in as many parts)">Steps</label><input type="number" class="prop-control" min="1" step="1" value="${n}" data-prop="steps"></div>
                <div class="prop-group"><label title="What it holds stays on screen while the band scrolls by (a figure that changes as the text goes on)">While scrolling</label><select class="prop-control" data-prop="pin">
                    <option value="no"${el.pin === 'yes' ? '' : ' selected'}>What it holds scrolls</option>
                    <option value="yes"${el.pin === 'yes' ? ' selected' : ''}>What it holds stays on screen</option></select></div>
            </div>
            <div class="prop-group">
                <label title="One per line: name: from -> to (from its top to its bottom), or name = a formula of p (0 to 1) and step">What moves as you scroll through it</label>
                <textarea class="prop-control" rows="3" data-prop="tracks" spellcheck="false" placeholder="k: 0.5 -> 4&#10;n = step">${escapeHtml(el.tracks || '')}</textarea>
            </div>
            <div class="prop-group">
                <input type="range" min="0" max="1" step="0.005" value="0" data-stepper-scrub style="width:100%;" title="Look at a point of it">
                <div class="prop-hint" data-stepper-at>Drag to look at a point of it (scrolling the canvas does too).</div>
            </div>
            <p class="prop-hint">It holds ${members.length} object${members.length === 1 ? '' : 's'} (their top left in the band)${members.length ? `, ${later} with a step of their own` : ''}. Select one and set <strong>On the page</strong> to <em>Appears at step</em>: on the published page it shows at that step, and hides again when the reader scrolls back. A step starts when its mark reaches the middle of the window.</p>`;
    },
});
