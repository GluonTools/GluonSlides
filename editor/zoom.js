// ============================================================
// editor/zoom.js — Zooming into the slide being edited, to reach objects
// that sit close together.
//   - Ctrl + wheel (a trackpad's pinch comes as one) zooms around the pointer;
//     Ctrl + = / Ctrl + - around the middle of the view; Ctrl + 0 fits again
//     (the window's own zoom of the whole interface never takes these);
//   - zoomed, the workspace scrolls: its scrollbars, Space + drag or the middle
//     button dragged move around;
//   - the control at the bottom right shows the zoom (a click on it: fit).
// The zoom multiplies the fitted scale (editor.js fitCanvas reads zoomFactor()):
// 100 % is the slide fitted to the view. Opening another project, or another
// slide size, fits again. Pointer maths and handles don't depend on the scale
// (they read the canvas's box on screen), so editing works at any zoom.
// Pages and sites have their own fitting (a page fits the width and scrolls).
// ============================================================

import { state } from '../core/state.js';
import { matches } from '../core/shortcuts.js';

export const MIN_ZOOM = 0.25, MAX_ZOOM = 8;
const STEP = 1.25; // Ctrl + = / -, the control's buttons

let zoom = 1;
let zoomKey = '';   // the project and slide size it was set for

const ws = () => document.getElementById('workspace-area');
const canvas = () => document.getElementById('slide-canvas');

/** The zoom over the fitted scale (1: fitted), back to 1 for another project or slide size. */
export function zoomFactor() {
    const key = `${state.projectPath || ''}|${state.slideWidth}x${state.slideHeight}`;
    if (key !== zoomKey) { zoomKey = key; zoom = 1; }
    return zoom;
}

const scaleNow = () => Number(canvas()?.style.getPropertyValue('--canvas-scale')) || 1;
const zoomable = () => Boolean(ws()?.dataset.zoomable) && Boolean(document.getElementById('editor-view')?.classList.contains('active'));

let refit = () => {};
/** editor.js gives its fitCanvas (zoom.js can't import editor.js: it imports this). */
export function setRefit(fn) { refit = fn; }

/**
 * Sets the zoom; the slide's point under (clientX, clientY) stays there (the
 * middle of the view when not given). Returns the zoom now.
 */
export function setZoom(z, clientX, clientY) {
    const area = ws(), cv = canvas();
    zoomFactor(); // (the key up to date first)
    const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
    if (!area || !cv || Math.abs(next - zoom) < 1e-4) return zoom;
    const wr = area.getBoundingClientRect();
    const cx = clientX ?? wr.left + area.clientWidth / 2;
    const cy = clientY ?? wr.top + area.clientHeight / 2;
    const r = cv.getBoundingClientRect(), s0 = scaleNow();
    const px = (cx - r.left) / s0, py = (cy - r.top) / s0; // the slide's point there
    zoom = next;
    refit();
    const s1 = scaleNow();
    area.scrollLeft = parseFloat(cv.style.left) + px * s1 - (cx - wr.left - area.clientLeft);
    area.scrollTop = parseFloat(cv.style.top) + py * s1 - (cy - wr.top - area.clientTop);
    showZoom();
    return zoom;
}

export const zoomIn = (x, y) => setZoom(zoom * STEP, x, y);
export const zoomOut = (x, y) => setZoom(zoom / STEP, x, y);
export function zoomToFit() {
    zoom = 1;
    refit();
    const area = ws();
    if (area) { area.scrollLeft = 0; area.scrollTop = 0; }
    showZoom();
}

/**
 * Lays the zoomed canvas out (editor.js fitCanvas, after scaling it): centred
 * when it fits, else from the margin with the workspace scrolling over it.
 */
export function placeZoomed(area, cv, W, H, s, margin) {
    const w = W * s, h = H * s;
    const wide = w + 2 * margin > area.clientWidth, tall = h + 2 * margin > area.clientHeight;
    area.dataset.zoomable = '1';
    area.classList.toggle('zoomed', wide || tall);
    cv.style.left = `${wide ? margin : Math.round((area.clientWidth - w) / 2)}px`;
    cv.style.top = `${tall ? margin : Math.round((area.clientHeight - h) / 2)}px`;
    // the scrolled extent: the canvas is scaled (a transform), it takes no room itself
    let sizer = area.querySelector('.zoom-sizer');
    if (wide || tall) {
        if (!sizer) {
            sizer = document.createElement('div');
            sizer.className = 'zoom-sizer';
            area.appendChild(sizer);
        }
        sizer.style.width = `${Math.round(wide ? w + 2 * margin : 1)}px`;
        sizer.style.height = `${Math.round(tall ? h + 2 * margin : 1)}px`;
    } else {
        sizer?.remove();
        area.scrollLeft = 0;
        area.scrollTop = 0;
    }
    showZoom();
}

/** Not zoomable (a page, a site): no zoom control, no scrolling of ours. */
export function notZoomable(area) {
    delete area.dataset.zoomable;
    area.classList.remove('zoomed');
    area.querySelector('.zoom-sizer')?.remove();
}

function showZoom() {
    const label = document.querySelector('#zoom-control [data-zoom="fit"]');
    if (label) label.textContent = `${Math.round(zoomFactor() * 100)} %`;
}

// ---------- the mouse and keys ----------

function onWheel(e) {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault(); // never the window's zoom of the whole interface
    if (!zoomable() || !ws().contains(e.target)) return;
    // a mouse wheel's notch (~100) is one step; a pinch's small deltas zoom smoothly
    const d = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
    setZoom(zoom * Math.exp(-Math.max(-100, Math.min(100, d)) * 0.0022), e.clientX, e.clientY);
}

function onKey(e) {
    const which = ['zoomIn', 'zoomOut', 'zoomFit'].find(id => matches(e, id));
    if (!which) return;
    e.preventDefault(); // (the window would zoom the whole interface)
    if (!zoomable()) return;
    if (which === 'zoomIn') zoomIn();
    else if (which === 'zoomOut') zoomOut();
    else zoomToFit();
}

// Space held (not while typing) or the middle button: dragging moves the zoomed view
let spaceHeld = false;
let pan = null;
const typing = (el) => el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

function onSpace(e) {
    if (e.code !== 'Space' || e.ctrlKey || e.metaKey || e.altKey || typing(document.activeElement)) return;
    const area = ws();
    if (e.type === 'keyup' && spaceHeld) {
        e.preventDefault(); // (a focused button not pressed by it)
        spaceHeld = false;
        if (!pan) area.classList.remove('pan-ready');
        return;
    }
    if (e.type !== 'keydown' || !zoomable() || !area.classList.contains('zoomed')) return;
    e.preventDefault();
    spaceHeld = true;
    area.classList.add('pan-ready');
}

function onPointerDown(e) {
    const area = ws();
    if (!area || !area.classList.contains('zoomed') || !(e.button === 1 || (e.button === 0 && spaceHeld))) return;
    e.preventDefault();
    e.stopPropagation(); // not a selection, not a drag of an object
    pan = { x: e.clientX, y: e.clientY, left: area.scrollLeft, top: area.scrollTop };
    area.classList.add('panning');
    const move = (ev) => {
        area.scrollLeft = pan.left - (ev.clientX - pan.x);
        area.scrollTop = pan.top - (ev.clientY - pan.y);
    };
    const up = () => {
        window.removeEventListener('pointermove', move, true);
        window.removeEventListener('pointerup', up, true);
        window.removeEventListener('pointercancel', up, true);
        pan = null;
        area.classList.remove('panning');
        if (!spaceHeld) area.classList.remove('pan-ready');
    };
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
}

let ready = false;
/** Listens to the wheel, the keys and the control (once). */
export function initZoom() {
    if (ready) return;
    ready = true;
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keydown', onSpace, true);
    window.addEventListener('keyup', onSpace, true);
    window.addEventListener('blur', () => { spaceHeld = false; ws()?.classList.remove('pan-ready'); });
    ws()?.addEventListener('pointerdown', onPointerDown, true);
    ws()?.addEventListener('auxclick', (e) => { if (e.button === 1) e.preventDefault(); }); // (no middle-click paste or scroll mode)
    ws()?.addEventListener('mousedown', (e) => { if (e.button === 1 && ws().classList.contains('zoomed')) e.preventDefault(); });
    document.getElementById('zoom-control')?.addEventListener('click', (e) => {
        const b = e.target.closest('[data-zoom]');
        if (!b) return;
        if (b.dataset.zoom === 'in') zoomIn();
        else if (b.dataset.zoom === 'out') zoomOut();
        else zoomToFit();
    });
    showZoom();
}
