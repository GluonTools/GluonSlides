// ============================================================
// types/slides/editor/thumbCache.js — The slides' thumbnails, kept
// between renders: a thumbnail is drawn again only when what it shows
// changed (its objects, its master's, its number, the variables on its
// slide, or something every slide uses: styles, macros, citations, the
// version shown, data and figures arriving). The editor renders the
// whole sidebar on every change (renderEditor); drawing all of them
// each time made a large talk slow (a plot is evaluated in each).
//
// Only the thumbnails in view (or nearly) and the current slide's and
// its neighbours' are drawn: the ones that changed at once up to a time
// budget (the current slide first), the others while the app is idle;
// one scrolled into view is drawn then. Until then a thumbnail shows its
// last drawing (or nothing, its frame keeping its size).
// ============================================================

import { contextForSlide, withSlideContext } from '../../../core/fields.js';
import { masterFor } from '../../../core/masters.js';
import { buildStaticElement } from '../../../core/render.js';
import { state } from '../../../core/state.js';
import { allVariables } from '../../../core/variables.js';
import { chosen } from '../../../core/gl/versions.js';
import { session } from '../../../editor-core/session.js';
import { cachesOn } from '../../../core/caches.js';
import { EVENT, emit, on } from '../../../core/events.js';

/** Drawn at once in one render (ms); more waits for idle time. */
const BUDGET_MS = 120;
/** Slides before and after the current one drawn even out of view. */
const NEIGHBOURS = 1;
/** How near the sidebar's view a thumbnail counts as in view (drawn before it shows). */
const NEAR = '300px 0px';

const cache = new Map(); // slide id -> { key, scaler }
let epoch = 0; // data or figures arrived: every thumbnail may show them now
let queue = []; // slide ids to draw while idle
let scheduled = false;

/** Something every thumbnail may show changed without the project changing (a file read). */
export function invalidateThumbnails() {
    epoch += 1;
}

if (typeof document !== 'undefined') {
    // data files and figures read after the first drawing (core/plotData.js, elements/figure/figure.js)
    on(EVENT.filesRead, invalidateThumbnails);
    // (fonts arriving need nothing: a thumbnail is a page's text, laid out again by the browser)
    on(EVENT.projectShown, () => { cache.clear(); queue = []; });
}

// ---------- which thumbnails are in view ----------

const lazy = typeof IntersectionObserver !== 'undefined'; // otherwise all drawn, as before
const inView = new Set(); // slide ids (strings) whose thumbnail is in the sidebar's view, or near
let observer = null;
let observedList = null;

/** Watches a slide's container in `list` (the sidebar, which scrolls): drawn when it comes into view. */
export function watchThumbnail(container, list) {
    if (!lazy) return;
    if (!observer || observedList !== list) {
        if (observer) observer.disconnect();
        inView.clear();
        observedList = list;
        observer = new IntersectionObserver((entries) => {
            let came = false;
            entries.forEach(e => {
                const id = e.target.dataset.slideId;
                if (e.isIntersecting) { if (!inView.has(id)) came = true; inView.add(id); } else inView.delete(id);
            });
            if (came) { queue = [...new Set([...queue, ...inView])]; schedule(); }
        }, { root: list, rootMargin: NEAR });
    }
    observer.observe(container);
}

/** A slide's container gone from the sidebar. */
export function unwatchThumbnail(container) {
    if (observer) observer.unobserve(container);
    inView.delete(container.dataset.slideId);
}

/** Drawn now or soon: in view, or the current slide or a neighbour. */
function wanted(slide, idx) {
    return !lazy || Math.abs(idx - session.currentSlideIndex) <= NEIGHBOURS || inView.has(String(slide.id));
}

/** What a slide's thumbnail draws: its master's elements, then its own. */
export function thumbElementsOf(slide) {
    const master = masterFor(slide);
    return [...(master ? master.elements : []), ...(slide ? slide.elements : [])];
}

/** The thumbnail's content (a scaler div) drawn now. */
export function drawThumbScaler(slide, idx, scaler = document.createElement('div')) {
    scaler.className = 'thumb-canvas-scaler';
    scaler.innerHTML = '';
    // fields (\slidenumber ...) and variables show this slide's values
    withSlideContext(contextForSlide(idx), () => thumbElementsOf(slide).forEach(el => {
        scaler.appendChild(buildStaticElement(el, 'thumb-element'));
    }));
    return scaler;
}

/** What every slide's drawing depends on, besides its own objects. */
function globalKey(p = state) {
    return JSON.stringify([epoch, document.fonts ? document.fonts.size : 0, p.projectPath, p.docType,
        p.slideWidth, p.slideHeight, p.isDarkMode, p.defaults, p.styles, p.functions, p.palette, p.markdown, p.theme,
        p.macros, p.rawTexMacros, p.projectMacros, p.rawBib, p.citestyle, p._citationOrder,
        p.versions, chosen(p), p.varFiles]);
}

/** What slide `idx`'s drawing depends on, of its own. */
function slideKey(slide, idx) {
    const { elements, ...rest } = slide;
    return JSON.stringify([rest, thumbElementsOf(slide), contextForSlide(idx), allVariables(state, idx)]);
}

/** Slide `idx`'s thumbnail was just drawn in `scaler` (updateThumbnailLive): kept as it is now. */
export function rememberThumbnail(slide, idx, scaler) {
    if (slide) cache.set(slide.id, { key: globalKey() + slideKey(slide, idx), scaler });
}

/**
 * Starts a render of the sidebar: returns `scalerFor(slide, idx)`, which
 * gives each slide's thumbnail content (kept, drawn now, or its last
 * drawing until drawn while idle), and `done()`, to call after.
 */
export function beginThumbnails() {
    const g = globalKey();
    const until = performance.now() + BUDGET_MS;
    const later = [];
    const scalerFor = (slide, idx, now = false) => {
        const got = cache.get(slide.id);
        const want = now || wanted(slide, idx);
        // out of view and not near the current slide: not even checked (checked when it comes into view)
        if (got && !want) return got.scaler;
        const key = g + slideKey(slide, idx);
        if (got && got.key === key && cachesOn()) return got.scaler; // (caches off: drawn again, core/caches.js)
        // at once only what shows (in view): the current slide and its neighbours out of view while idle
        const shows = !lazy || inView.has(String(slide.id));
        if (want && shows && (now || performance.now() < until)) {
            const scaler = drawThumbScaler(slide, idx);
            cache.set(slide.id, { key, scaler });
            return scaler;
        }
        if (want) later.push(slide.id); // the others: when they come into view
        if (got) return got.scaler; // the last drawing, until drawn again
        const empty = document.createElement('div');
        empty.className = 'thumb-canvas-scaler';
        cache.set(slide.id, { key: null, scaler: empty });
        return empty;
    };
    const done = () => {
        // slides gone: their thumbnails too
        const ids = new Set((state.slides || []).map(s => s.id));
        [...cache.keys()].forEach(id => { if (!ids.has(id)) cache.delete(id); });
        queue = [...new Set([...later, ...queue])];
        if (queue.length) schedule();
    };
    return { scalerFor, done };
}

const idle = (fn) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 300 }) : setTimeout(fn, 16));

function schedule() {
    if (scheduled) return;
    scheduled = true;
    idle(drawNext);
}

/** One thumbnail drawn while idle, then the next. */
function drawNext() {
    scheduled = false;
    while (queue.length) {
        const id = queue.shift();
        const idx = (state.slides || []).findIndex(s => String(s.id) === String(id));
        if (idx < 0) continue;
        const slide = state.slides[idx];
        if (!wanted(slide, idx)) continue; // scrolled away meanwhile: when it comes back
        const key = globalKey() + slideKey(slide, idx);
        const got = cache.get(slide.id);
        if (got && got.key === key) continue;
        const scaler = drawThumbScaler(slide, idx);
        const thumb = document.querySelector(`#slides-thumb-list .thumb-container[data-slide-id="${CSS.escape(String(slide.id))}"] .slide-thumb`);
        if (thumb) {
            const old = thumb.querySelector('.thumb-canvas-scaler');
            if (old) thumb.replaceChild(scaler, old); else thumb.appendChild(scaler);
        }
        cache.set(slide.id, { key, scaler });
        break; // one per idle moment
    }
    if (queue.length) schedule();
}
