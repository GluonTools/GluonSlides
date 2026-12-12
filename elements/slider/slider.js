// ============================================================
// elements/slider/slider.js — A slider that sets a variable (core/
// variables.js): plots and \var{…} values in text follow it, on the
// canvas, while presenting and in an exported HTML.
//
//   .slider id:41 x:100 y:850 width:600 height:80 var:mu min:-3 max:3 increment:0.1 value:0 label:"$\mu$"
//
// `value` is where it starts (saved); moving it on the canvas or while
// presenting changes the value shown, not the file.
// ============================================================

import { ElementRegistry } from '../../core/registry.js';
import { SliderLang } from './slider.lang.js';
import { SliderRender } from './slider.render.js';
import { escapeHtml } from '../../core/render.js';
import { colorField, redrawCanvas } from '../host.js';
import { bindSliders, liveUpdate } from '../../core/liveEngine.js';
import { allVariables, setLiveValue, sliderStart } from '../../core/variables.js';
import { hasFormulas, liveApplyToCanvas } from '../../core/bindings.js';
import { EVENT, emit, on } from '../../core/events.js';

/** The canvas redrawn (through editor.js, loaded later: no import cycle at load). */
function redrawCanvasLater() {
    redrawCanvas();
}

const SliderElement = {
    lang: SliderLang, // what it is in a .gl file: slider.lang.js
    label: 'Add Slider',
    icon: '🎚️',
    className: SliderRender.className,
    category: 'interactive',

    // A new range: the start moved inside it.
    propChanged(el, prop) {
        if (prop === 'min' || prop === 'max' || prop === 'value') {
            const start = sliderStart(el);
            if (Number(el.value) !== start) el.value = start;
        }
    },

    // Drawing: slider.render.js; on the canvas the slider works: plots and values follow (not saved).
    renderDom(domEl, el, ctx) {
        SliderRender.renderDom(domEl, el, ctx);
        if (ctx.context !== 'canvas') return;
        bindSliders(domEl, {}, (name, v) => {
            setLiveValue(name, v);
            const canvas = document.getElementById('slide-canvas');
            liveUpdate(canvas, allVariables());
            if (hasFormulas()) liveApplyToCanvas(canvas, allVariables());
        });
        // let go: objects driven by formulas drawn again in full (handles, thumbnails…)
        domEl.querySelector('input').addEventListener('change', () => {
            if (hasFormulas()) emit(EVENT.thumbnailStale);
            if (hasFormulas()) requestAnimationFrame(() => redrawCanvasLater());
        });
    },

    exportStyle: SliderRender.exportStyle,
    exportInner: SliderRender.exportInner,

    properties(el) {
        const field = (key, label, type = 'number', extra = '') => `
            <div class="prop-group">
                <label>${label}</label>
                <input type="${type}" class="prop-control" ${type === 'number' ? 'step="any"' : 'spellcheck="false"'} value="${escapeHtml(el[key] ?? '')}" data-prop="${key}" ${extra}>
            </div>`;
        return `
            <div class="prop-divider"></div>
            <div class="prop-row">${field('var', 'Variable', 'text', 'pattern="[A-Za-z_][A-Za-z0-9_]*"')}${field('label', 'Label', 'text')}</div>
            <div class="prop-row">${field('min', 'From')}${field('max', 'To')}</div>
            <div class="prop-row">${field('increment', 'Increment')}${field('value', 'Starts at')}</div>
            <div class="prop-row">
                ${field('format', 'Value shown as', 'text', 'placeholder="e.g. %.2f"')}
                <div class="prop-group"><label>Colour</label>${colorField({ 'data-prop': 'accent' }, el.accent || '#2563eb', { allowNone: false })}</div>
            </div>
            <label class="prop-check"><input type="checkbox" data-prop="showValue" ${el.showValue === 'no' ? '' : 'checked'}> Show the value</label>
            <p class="prop-hint">Plots and text use it by name: in a formula <code>${escapeHtml(el.var || 'mu')}</code>, in text <code>.${escapeHtml(el.var || 'mu')}</code>. Moving it here or while presenting doesn't change the file; <em>Starts at</em> does.</p>`;
    },
};

ElementRegistry.register(SliderElement);
