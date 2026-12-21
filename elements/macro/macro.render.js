// ============================================================
// elements/macro/macro.render.js — Drawing a macro instance: its
// definition's elements (with the instance's overrides and extras) laid
// out in the definition's frame and scaled to the instance, like a
// group; a component that flows (docs/flow.md): laid out at the
// instance's width, unscaled. Only the render context (core/draw.js).
// ============================================================

import { escapeHtml } from '../../core/draw.js';
import { createGroupFrame } from '../group/group.render.js';

// a component that flows has no frame of its own: its parts are laid out at the instance's size (scale 1)
const frameSize = (el, macro) => (macro.flow ? { w: el.width, h: el.height } : { w: macro.width, h: macro.height });

function frameFor(el, macro) {
    const f = frameSize(el, macro);
    return createGroupFrame({
        width: el.width, height: el.height,
        frameWidth: f.w, frameHeight: f.h,
    });
}

export const MacroRender = {
    className: 'element-macro', // the box's class (text-styles.css)
    /** Returns what rx.instance(el) gave (the editor adds its marks). */
    renderDom(domEl, el, { rx }) {
        domEl.style.backgroundColor = 'transparent';
        domEl.style.borderWidth = '0px';
        const inst = rx.instance(el);
        if (inst.error) {
            domEl.classList.add('macro-missing');
            domEl.innerHTML = `<div class="macro-placeholder">⚠ ${escapeHtml(inst.error)}</div>`;
            return inst;
        }
        const frame = frameFor(el, inst.macro);
        rx.insideMacro(el.ref, () => {
            inst.children.forEach(child => frame.appendChild(rx.element(child, 'group-child')));
        });
        domEl.appendChild(frame);
        return inst;
    },

    exportInner(el, { rx }) {
        const { macro, children, error } = rx.instance(el);
        if (error) return '';
        const f = frameSize(el, macro);
        const sx = el.width / (f.w || 1);
        const sy = el.height / (f.h || 1);
        return `<div style="position:absolute; left:0; top:0; width:${f.w}px; height:${f.h}px;`
            + ` transform:scale(${sx}, ${sy}); transform-origin:0 0;">${rx.insideMacro(el.ref, () => children.map(rx.elementHtml).join(''))}</div>`;
    },
};
