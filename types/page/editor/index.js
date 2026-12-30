// ============================================================
// types/page/editor/index.js — The page type's editor parts, given to
// the editor (editor/docEditor.js: the contract). A page is one long
// canvas: it fits the workspace's width and scrolls (fitCanvas), with
// room below the content to keep going (it grows as you scroll down;
// the exported page ends at the lowest object, marked); the
// sidebar is its minimap (the whole page small, the part shown framed:
// minimap.js) over its outline (its headings: texts starting with #); an
// object can appear when scrolled into view (its step: 2); a new
// object goes in the middle of what is shown (editor/editor.js); in a scroll
// stepper (elements/stepper), it appears at one of its steps, and the
// stepper's variables follow the canvas's scrolling (page-scrolled).
// ============================================================

import { state } from '../../../core/state.js';
import { slideTitle } from '../../../core/versionTexts.js';
import { escapeHtml } from '../../../core/render.js';
import { elementStep, elementUntil } from '../../../core/steps.js';
import { stepperOf, stepperSteps } from '../../../core/stepper.js';
import { session, setSelectedElementIndices, getSelectedElementIndices } from '../../../editor-core/session.js';
import { registerDocEditor } from '../../../editor/docEditor.js';
import { source } from './source.js';
import { tours } from './tours.js';
import { PAGE_TUTORIAL_GL } from '../tutorial.js';
import { renderEditor, fitCanvas as refit } from '../../../editor/editor.js';
import { getGridSvgDataUri } from '../../../editor/projectChrome.js';
import { NARROW } from '../../../core/reflow.js';
import { renderMinimap, redrawMinimap, fitMinimap, updateMinimapFrame, shownPart } from './minimap.js';
import { EVENT, emit, on } from '../../../core/events.js';

/** The canvas scrolled: the scroll steppers' variables follow (elements/stepper). */
const announceScroll = () => emit(EVENT.pageScrolled, shownPart());

const MARGIN = 28; // around the page in the workspace

/** The canvas's scale now (fitCanvas). */
function canvasScale() {
    const canvas = document.getElementById('slide-canvas');
    return Number(canvas && canvas.style.getPropertyValue('--canvas-scale')) || 1;
}

/** How far down the canvas goes past the page's end, per page: grows as you scroll down. */
const room = new WeakMap();

/** The canvas's height: the page, then at least a screen more (and as far as scrolled). */
function editingHeight(ws, s) {
    const page = state.slides[0] || {};
    const screen = ws.clientHeight / s;
    const h = Math.max(state.slideHeight + screen, room.get(page) || 0);
    room.set(page, h);
    return Math.ceil(h);
}

/** Scrolled near the bottom: a screen more. */
function onScroll(e) {
    const ws = e.currentTarget;
    if (document.body.dataset.docType !== 'page') return;
    updateMinimapFrame();
    announceScroll();
    if (ws.scrollTop + ws.clientHeight < ws.scrollHeight - 80) return;
    const page = state.slides[0];
    if (!page) return;
    room.set(page, (room.get(page) || 0) + ws.clientHeight / canvasScale());
    refit();
}

let gridKey = '', grid = { key: '', uri: '' };
/** The page fills the workspace's width and scrolls down it. */
function fitCanvas(ws, canvas) {
    const W = state.slideWidth;
    const s = Math.max(0.05, Math.min(1.5, (ws.clientWidth - 2 * MARGIN) / W));
    const H = editingHeight(ws, s);
    if (!ws.dataset.pageScroll) {
        ws.dataset.pageScroll = '1';
        ws.addEventListener('scroll', onScroll, { passive: true });
    }
    canvas.style.height = `${H}px`;
    if (state.gridSize > 0) {
        // the editor drew the page's own height's grid: this one is as tall as the canvas
        const key = `${W}x${H}x${state.gridSize}x${state.isDarkMode}`;
        if (key !== gridKey) grid = { key, uri: getGridSvgDataUri(W, H, state.gridSize, state.isDarkMode) };
        gridKey = key;
        if (canvas.style.backgroundImage !== grid.uri) canvas.style.backgroundImage = grid.uri;
    }
    canvas.style.setProperty('--canvas-scale', String(s));
    canvas.style.left = `${Math.max(MARGIN, Math.round((ws.clientWidth - W * s) / 2))}px`;
    canvas.style.top = `${MARGIN}px`;
    // the scrolled height: the canvas is scaled (a transform), it takes no room itself
    let sizer = ws.querySelector('.page-scroll-sizer');
    if (!sizer) {
        sizer = document.createElement('div');
        sizer.className = 'page-scroll-sizer';
        ws.appendChild(sizer);
    }
    sizer.style.height = `${Math.round(H * s + 2 * MARGIN)}px`;
    updateMinimapFrame();
    return true;
}

/** Its headings, top to bottom: { index, level, text, y } (texts whose first line starts with #). */
export function pageOutline(page) {
    return (page ? page.elements || [] : [])
        .map((el, index) => {
            if (el.type !== 'text') return null;
            const first = String(el.content || '').split('\n').find(l => l.trim()) || '';
            const m = first.trim().match(/^(#{1,6})\s+(.*)$/);
            return m ? { index, level: m[1].length, text: m[2].trim(), y: Number(el.y) || 0 } : null;
        })
        .filter(Boolean)
        .sort((a, b) => a.y - b.y);
}

/** Scrolls the workspace so that y (page units) is near the top. */
function scrollToY(y) {
    const ws = document.getElementById('workspace-area');
    if (ws) ws.scrollTop = Math.max(0, MARGIN + y * canvasScale() - 40);
}

function renderSidebar(list) {
    const heading = document.querySelector('.sidebar-header h3');
    if (heading) heading.textContent = 'Page title';
    const input = document.getElementById('slide-title-input');
    const page = state.slides[0];
    if (input) {
        input.placeholder = 'Page title';
        if (document.activeElement !== input) input.value = page ? slideTitle(page) || '' : ''; // in the version shown
    }
    const items = pageOutline(page);
    list.innerHTML = '';
    renderMinimap(list, { scale: canvasScale, margin: MARGIN });
    list.insertAdjacentHTML('beforeend', `<div class="page-outline">
        <div class="page-outline-title">Outline</div>
        ${items.length ? items.map(h => `<button type="button" class="page-outline-item" data-index="${h.index}" style="padding-left: ${8 + (h.level - 1) * 12}px" title="Go to this heading">${escapeHtml(h.text || '(empty)')}</button>`).join('')
        : '<p class="prop-hint">Texts that start with <code>#</code> (a heading) appear here.</p>'}
    </div>`);
    list.querySelectorAll('.page-outline-item').forEach(b => b.addEventListener('click', () => {
        const i = Number(b.dataset.index);
        const el = (state.slides[0] || { elements: [] }).elements[i];
        if (!el) return;
        setSelectedElementIndices([i], i);
        renderEditor();
        scrollToY(Number(el.y) || 0);
    }));
}

/** Where the exported page ends: a line under the lowest object. */
function decorateCanvas(canvas) {
    const page = state.slides[0];
    const empty = !page || !(page.elements || []).length;
    const end = document.createElement('div');
    end.className = 'page-end-marker';
    end.style.top = `${state.slideHeight}px`;
    end.innerHTML = `<span>${empty ? 'Empty page: put objects anywhere, it ends under the lowest one' : 'End of the page (exported): under the lowest object'}</span>`;
    canvas.appendChild(end);
}

function decorateElement(el, domEl) {
    const st = stepperOf(el, state.slides[0]);
    if (st) {
        const from = elementStep(el), until = elementUntil(el);
        if (from > 1 || until !== null) {
            domEl.dataset.stepLabel = until !== null ? `${from}–${until}` : `${from}`;
            domEl.title = domEl.title || `Shown at step${until !== null && until !== from ? 's' : ''} ${domEl.dataset.stepLabel} of its scroll stepper`;
        }
        return;
    }
    if (elementStep(el) > 1) {
        domEl.dataset.stepLabel = '↓';
        domEl.title = domEl.title || 'Appears when scrolled into view';
    }
}

/**
 * What the step view (editor/stepView.js) goes through on a page: a scroll
 * stepper's steps, the objects in it: the stepper selected, or holding what
 * is selected; nothing selected, the last one looked at (or the page's only
 * one). Its ends stay its ends (no next page).
 */
let lastStepper = null;
function stepScope() {
    const page = state.slides[0];
    if (!page) return null;
    const steppers = (page.elements || []).filter(e => e.type === 'stepper');
    const sel = page.elements[session.selectedElementIndex];
    const picked = sel && (sel.type === 'stepper' ? sel : stepperOf(sel, page));
    const st = picked || (steppers.includes(lastStepper) ? lastStepper : steppers.length === 1 ? steppers[0] : null);
    if (!st) return null;
    lastStepper = st;
    return { owner: st, count: stepperSteps(st), inScope: (el) => stepperOf(el, page) === st, crosses: false, noun: 'scroll stepper' };
}

function panelElement(el) {
    const st = stepperOf(el, state.slides[0]);
    if (st) {
        // in a scroll stepper: shown from one of its steps, until one
        const n = stepperSteps(st), from = elementStep(el), until = elementUntil(el);
        const steps = (selected, first) => Array.from({ length: n }, (_, i) => i + 1).filter(k => k >= first)
            .map(k => `<option value="${k}"${k === selected ? ' selected' : ''}>${k}</option>`).join('');
        return `
        <div class="prop-row">
            <div class="prop-group">
                <label title="In a scroll stepper: shown from this step on (1: from the start), as the reader scrolls through it">Appears at step</label>
                <select class="prop-control" data-prop="step">${steps(from, 1)}</select>
            </div>
            <div class="prop-group">
                <label title="Hidden again after this step (the next thing takes its place)">Until step</label>
                <select class="prop-control" data-page-until><option value=""${until === null ? ' selected' : ''}>the end</option>${steps(until, from)}</select>
            </div>
        </div>`;
    }
    const later = elementStep(el) > 1;
    return `
        <div class="prop-group">
            <label title="On the published page (Export HTML): shown from the start, or fading in when the reader scrolls to it">On the page</label>
            <select class="prop-control" data-prop="step">
                <option value="1"${later ? '' : ' selected'}>Always shown</option>
                <option value="2"${later ? ' selected' : ''}>Appears when scrolled into view</option>
            </select>
        </div>`;
}

function panelPage() {
    const page = state.slides[0] || {};
    return `
        <div class="prop-divider"></div>
        <div class="prop-group">
            <label title="The exported page in a window narrower than ${NARROW.below} px (a phone): laid out again (objects side by side one under the other, glues as columns, texts across the whole width), or the page as it is, scaled down">On a phone</label>
            <select class="prop-control" data-page-reflow>
                <option value="yes"${page.reflow === 'no' ? '' : ' selected'}>Laid out again (one under the other)</option>
                <option value="no"${page.reflow === 'no' ? ' selected' : ''}>As it is, scaled down</option>
            </select>
        </div>
        <p class="prop-hint">▶ Preview → <strong>Phone</strong> shows it.</p>
        <p class="prop-hint">A page is ${Math.round(state.slideWidth)} wide and ends under its lowest object (the dashed line): scroll down and put objects lower, and it grows. On a narrower screen the reader sees it scaled down.</p>
        <p class="prop-hint">Select an object and set <strong>On the page</strong> to make it appear when the reader scrolls to it. The minimap on the left shows the whole page (click or drag on it to go there); texts starting with <code>#</code> make the outline under it. <strong>HTML</strong> (bottom left) exports the page.</p>`;
}

/** The panel's own fields (nothing selected): On a phone. */
function panelEvent(e) {
    const t = e.target;
    if (e.type === 'change' && t.matches && t.matches('[data-page-until]')) return setUntil(t.value);
    if (e.type !== 'change' || !t.matches || !t.matches('[data-page-reflow]')) return false;
    const page = state.slides[0];
    if (!page) return false;
    if (t.value === 'no') page.reflow = 'no';
    else delete page.reflow;
    return true;
}

/** "Until step" of the selected objects (empty: to the end). */
function setUntil(value) {
    const page = state.slides[0];
    if (!page) return false;
    getSelectedElementIndices().forEach(i => {
        const el = page.elements[i];
        if (!el) return;
        if (value === '') delete el.until; else el.until = Number(value);
    });
    return true;
}

/** A link went to object el: scrolled to it. */
function showElement(el) {
    if (el) scrollToY(Number(el.y) || 0);
}

registerDocEditor('page', {
    source,
    tours,
    // the search box (ui/palette.js): its headings (texts starting with #), as the outline lists them
    paletteEntries: () => (state.slides[0] && state.slides[0].elements || []).flatMap((el, i) => {
        const m = el.type === 'text' && /^\s*#{1,6}\s+(.+)/.exec(String(el.content || '').split('\n')[0]);
        return m ? [{ kind: 'Object', icon: '§', title: m[1].replace(/[*_`]/g, '').trim(), hint: 'heading', keywords: ['heading', 'section'],
            run: () => { setSelectedElementIndices([i], i); renderEditor(); showElement(el); } }] : [];
    }),
    tutorial: { label: 'A page', icon: '▯', name: 'Page tutorial', folderFiles: {}, text: () => PAGE_TUTORIAL_GL },
    showElement,
    renderSidebar,
    refreshCurrentPage: redrawMinimap,
    fitSidebar: fitMinimap,
    fitCanvas,
    decorateCanvas,
    decorateElement,
    stepScope,
    panelElement,
    panelPage,
    panelEvent,
});
