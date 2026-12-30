// ============================================================
// types/slides/editor/steps.js — Builds in the editor: an object's
// "Appears at step" / "Disappears after step" fields, its step label on
// the canvas, and what the step view goes through (editor/stepView.js:
// the bar over the canvas, ←/→). Steps themselves: core/steps.js.
// ============================================================

import { elementStep, elementUntil, slideStepCount } from '../../../core/steps.js';
import { currentSlide, session } from '../../../editor-core/session.js';
/** Builds: the click at which the element appears while presenting. */
export function stepSection(el) {
    return `
        <div class="prop-group">
            <label title="While presenting, the element appears after this many clicks on its slide (1 = shown from the start)">Appears at step</label>
            <input type="number" class="prop-control" min="1" step="1" value="${Number(el.step) > 1 ? Math.round(el.step) : 1}" data-prop="step">
        </div>
        <div class="prop-group">
            <label title="The last step it is shown at; after it the element disappears (empty: it stays to the end of the slide)">Disappears after step</label>
            <input type="number" class="prop-control" min="${elementStep(el)}" step="1" value="${elementUntil(el) ?? ''}" placeholder="never" data-prop="until">
        </div>`;
}


// ---------- The step view (editor/stepView.js): the slide's builds ----------

/** What the step bar and ←/→ step through: the slide shown, all its own objects; past its ends, the next slide. */
export function stepScope() {
    if (session.editingMasterIndex !== null) return null;
    const slide = currentSlide();
    return slide ? { owner: slide, count: slideStepCount(slide), inScope: () => true, crosses: true, noun: 'this slide' } : null;
}

/** On the canvas: its step label. */
export function decorateElement(el, domEl) {
    const from = elementStep(el), until = elementUntil(el);
    if (from > 1 || until !== null) domEl.dataset.stepLabel = until !== null ? (until > from ? `${from}–${until}` : `${from} only`) : String(from);
}
