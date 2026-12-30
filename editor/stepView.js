// ============================================================
// editor/stepView.js — The step view: a slide's builds (or a page's
// scroll stepper's steps) seen and edited one step, or a run of
// consecutive steps, at a time.
//
// The document type says what the steps are about (pageHook
// 'stepScope'): { owner, count, inScope(el), crosses } — slides: the
// slide shown, all its own objects, Left/Right going on to the next
// slide; a page: the scroll stepper selected (or holding what is
// selected), the objects in it.
//
//   session.stepView = { owner, from, to }   steps from…to shown; null: all
//
// The bar (#step-bar, in the toolbar): a segment per step and All; the
// steps looked at are marked in yellow. Click: that step (again: all);
// Shift/Ctrl+click: the steps from the one looked at to it. Keys, with
// nothing selected: ←/→ the previous / next step (slides: on to the next
// slide past the last), Ctrl+←/→ one more step on that side (every step:
// all). On the canvas, the scope's objects not shown at those steps are
// drawn faint and let clicks through (to what is under them); new
// objects appear at the first step looked at. Only the view changes:
// nothing is written to the file but the new objects' step.
// ============================================================

import { session, activeGroup, setSelectedElementIndices } from '../editor-core/session.js';
import { elementStep, elementUntil } from '../core/steps.js';
import { pageHook } from './docEditor.js';
import { renderEditor } from './editor.js';

/** What the steps are about now, or null (no steps to look at). */
export function stepScope() {
    if (activeGroup()) return null; // inside a group: its objects appear with it
    const scope = pageHook('stepScope');
    return scope && scope.owner && scope.count > 1 ? scope : null;
}

/** The view for the scope now ({ from, to }, within its steps), or null: everything shown. */
export function currentView(scope = stepScope()) {
    const v = session.stepView;
    if (!v || !scope || v.owner !== scope.owner) return null;
    const from = Math.max(1, Math.min(v.from, scope.count));
    const to = Math.max(from, Math.min(v.to, scope.count));
    return from === 1 && to === scope.count ? null : { from, to };
}

/** Whether `el` is shown at one of steps from…to. */
export function shownInSteps(el, from, to) {
    const until = elementUntil(el);
    return elementStep(el) <= to && (until === null || until >= from);
}

/** Looks at steps from…to of the scope (all of them, or none given: everything). */
export function setStepView(from, to = from, scope = stepScope()) {
    if (!scope || from == null) { session.stepView = null; return; }
    const a = Math.max(1, Math.min(from, to, scope.count)), b = Math.min(scope.count, Math.max(from, to));
    session.stepView = a === 1 && b === scope.count ? null : { owner: scope.owner, from: a, to: b };
}

/** Whether `el` is drawn faint now: in the scope, not shown at the steps looked at. */
export function isFaint(el, scope = stepScope()) {
    const view = currentView(scope);
    return Boolean(view && scope.inScope(el) && !shownInSteps(el, view.from, view.to));
}

/** On the canvas: faint, letting clicks through, when the step view doesn't show it. */
export function decorateStepView(el, domEl, scope) {
    if (isFaint(el, scope)) domEl.classList.add('step-faint');
}

/** A new (or pasted) object `el`, in the scope: appears at the first step looked at (unless it has its own step). */
export function stepForNew(el) {
    const scope = stepScope();
    const view = currentView(scope);
    if (!view || !el || el.step > 1 || el.until != null || !scope.inScope(el)) return;
    if (view.from > 1) el.step = view.from;
}

function show(from, to) {
    setStepView(from, to);
    setSelectedElementIndices([], null); // what was selected may be faint now
    renderEditor();
}


// ---------- The bar ----------

/** The toolbar's step bar, for the scope now (hidden when there are no steps). */
export function renderStepBar() {
    const bar = document.getElementById('step-bar');
    if (!bar) return;
    const scope = stepScope();
    bar.hidden = !scope;
    if (!scope) { bar.dataset.html = ''; bar.innerHTML = ''; return; }
    const view = currentView(scope);
    const segs = Array.from({ length: scope.count }, (_, i) => {
        const k = i + 1;
        const on = view && k >= view.from && k <= view.to;
        const edge = on ? `${k === view.from ? ' first' : ''}${k === view.to ? ' last' : ''}` : '';
        return `<button type="button" class="step-seg${on ? ' on' + edge : ''}" data-step="${k}" title="Step ${k} of ${scope.count}${scope.noun ? ` (${scope.noun})` : ''} · Shift+click: from the step looked at to this one">${k}</button>`;
    }).join('');
    const html = `<span class="step-bar-label">${scope.noun === 'scroll stepper' ? 'Stepper' : 'Steps'}</span>${segs}`
        + `<button type="button" class="step-seg step-all${view ? '' : ' on first last'}" data-step="all" title="Every step at once">All</button>`;
    if (bar.dataset.html !== html) { bar.innerHTML = html; bar.dataset.html = html; }
}

document.getElementById('step-bar')?.addEventListener('click', (e) => {
    const seg = e.target.closest('.step-seg');
    if (!seg) return;
    const scope = stepScope();
    if (!scope) return;
    if (seg.dataset.step === 'all') return show(null);
    const k = Number(seg.dataset.step);
    const view = currentView(scope);
    if ((e.shiftKey || e.ctrlKey || e.metaKey) && view) {
        // a run of consecutive steps: from the side of the run away from k, to k
        return show(k < view.from ? view.to : k > view.to ? view.from : view.from, k);
    }
    if (view && view.from === k && view.to === k) return show(null); // the step looked at, again: all
    show(k, k);
});


// ---------- Keys (nothing selected) ----------

/**
 * ←/→ (delta -1/+1): the previous / next step; past the first or the last,
 * the scope's neighbour (slides: the previous slide at its last step, the
 * next at its first). With `extend` (Ctrl): one more step on that side.
 * True when it did something (false: no steps here, the arrow does what it did).
 */
export function stepByArrow(delta, extend = false) {
    const scope = stepScope();
    if (!scope) return extend ? false : enter(delta); // no steps here: the next page, at its first step if it has some
    const view = currentView(scope);
    if (extend) {
        if (!view) return true; // every step already
        if (delta > 0) show(view.from, Math.min(scope.count, view.to + 1));
        else show(Math.max(1, view.from - 1), view.to);
        return true;
    }
    // all steps sit past the last: ← goes to the last step, → on
    const at = delta > 0 ? (view ? view.to + 1 : scope.count + 1) : (view ? view.from - 1 : scope.count);
    if (at >= 1 && at <= scope.count) { show(at, at); return true; }
    if (!scope.crosses) return true; // a stepper: stays at its ends
    enter(delta, scope.owner);
    return true;
}

/** The previous / next page (pageHook 'stepPage'); if it has steps, at its first going on, its last coming back. */
function enter(delta, from = null) {
    if (!pageHook('stepPage', delta)) return false;
    const next = stepScope();
    if (next && next.crosses && next.owner !== from) { // (from the last slide: no next, it stays where it is)
        setStepView(delta > 0 ? 1 : next.count, undefined, next);
        renderEditor();
    }
    return true;
}
