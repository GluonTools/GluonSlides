// ============================================================
// editor/projectChrome.js — The editor's project-wide controls and the
// canvas size: the theme button, slide size and grid selects, citation
// style; the dot grid behind the canvas. Synced from the open project
// (after opening one, undo, an inspector apply) and changed from them.
// ============================================================

import { state } from '../core/state.js';
import { commit } from '../editor-core/edits.js';

export function getGridSvgDataUri(width, height, gridSize, isDarkMode) {
    if (!gridSize || gridSize <= 0) return 'none';
    const cols = Math.max(1, Math.round(width / gridSize));
    const rows = Math.max(1, Math.round(height / gridSize));
    const stepX = width / cols;
    const stepY = height / rows;
    const dotRadius = Math.max(1.5, Math.min(4, Math.min(stepX, stepY) * 0.08));
    const dotColor = isDarkMode ? '#94a3b8' : '#64748b';

    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">`;
    for (let x = 0; x <= width + 0.1; x += stepX) {
        for (let y = 0; y <= height + 0.1; y += stepY) {
            svg += `<circle cx="${x}" cy="${y}" r="${dotRadius}" fill="${dotColor}"/>`;
        }
    }
    svg += `</svg>`;
    return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
}

export function updateDimensionsCSS() {
    document.documentElement.style.setProperty('--slide-width', `${state.slideWidth}px`);
    document.documentElement.style.setProperty('--slide-height', `${state.slideHeight}px`);
    document.documentElement.style.setProperty('--slide-ratio', `${state.slideWidth} / ${state.slideHeight}`);
}

export function syncSlideSizeSelect() {
    const sel = document.getElementById('global-slide-size');
    if (!sel) return;
    const key = `${state.slideWidth}x${state.slideHeight}`;
    sel.value = ['1920x1080', '960x540', '1280x960'].includes(key) ? key : 'custom';
}

export function syncGridSizeSelect() {
    const sel = document.getElementById('grid-size-select');
    if (sel) sel.value = state.gridSize;
}

export function syncThemeToggle() {
    document.body.classList.toggle('dark-mode', state.isDarkMode);
    const btn = document.getElementById('theme-toggle-btn');
    if (btn) {
        btn.innerHTML = state.isDarkMode ? '<span>☀️</span> Day Mode' : '<span>🌙</span> Night Mode';
    }
}

export function syncCitestyleSelect() {
    const sel = document.getElementById('citestyle-select');
    if (sel) sel.value = state.citestyle;
}

/**
 * Syncs every project-level control (theme, size, grid, citation
 * style, canvas dimensions) from state. Call after state was replaced
 * wholesale: project open, undo/redo, inspector apply.
 */
export function syncProjectChrome() {
    syncThemeToggle();
    syncSlideSizeSelect();
    syncGridSizeSelect();
    syncCitestyleSelect();
    updateDimensionsCSS();
}

// Late-bound render callback to avoid a circular static import
// with editor/editor.js. main.js binds it at startup.
let _renderAfterSettingsChange = () => {};
export function bindMarkDirtyAndRender(fn) {
    _renderAfterSettingsChange = fn;
}

export function changeSlideSizePreset(val) {
    if (val === '1920x1080') {
        state.slideWidth = 1920; state.slideHeight = 1080;
    } else if (val === '960x540') {
        state.slideWidth = 960; state.slideHeight = 540;
    } else if (val === '1280x960') {
        state.slideWidth = 1280; state.slideHeight = 960;
    } else if (val === 'custom') {
        const w = prompt('Enter slide width in pixels:', state.slideWidth);
        const h = prompt('Enter slide height in pixels:', state.slideHeight);
        if (w && h && !isNaN(w) && !isNaN(h)) {
            state.slideWidth = parseInt(w);
            state.slideHeight = parseInt(h);
        } else {
            syncSlideSizeSelect();
            return;
        }
    }
    updateDimensionsCSS();
    commit();
    _renderAfterSettingsChange();
}

export function changeGridSize(val) {
    state.gridSize = parseInt(val, 10);
    commit();
    _renderAfterSettingsChange();
}
