// ============================================================
// elements/shape/shape.render.js — Drawing a shape: in the editor and
// presenting (renderDom) and in exported HTML (exportStyle /
// exportInner). Reads only the element.
//
// The fill and border are drawn on an inner layer with the rounding,
// while the element box itself stays rectangular: browsers ignore clicks
// on the parts border-radius cuts away, so rounding the box would make
// the resize corners of a circle unreachable.
// ============================================================

import { escapeHtml } from '../../core/draw.js';
import { bgCss } from '../../core/background.js';

/** CSS border-radius for a shape. */
function borderRadius(el) {
    if (el.kind === 'ellipse' || el.kind === 'circle') return '50%';
    const r = Number(el.radius) || 0;
    return r > 0 ? `${r}px` : '';
}

/** Inline CSS for the inner layer that paints the shape. */
export function fillStyle(el) {
    const r = borderRadius(el);
    return `position:absolute; inset:0; box-sizing:border-box; pointer-events:none;`
        + bgCss(el.bg)
        + `border:${el.borderWidth}px ${el.borderStyle} ${el.borderCol};`
        + (r ? `border-radius:${r};` : '');
}

export const ShapeRender = {
    className: 'element-shape', // the box's class (text-styles.css)
    renderDom(domEl, el) {
        domEl.style.backgroundColor = 'transparent';
        domEl.style.borderWidth = '0px';
        const fill = document.createElement('div');
        fill.className = 'shape-fill';
        fill.style.cssText = fillStyle(el);
        domEl.appendChild(fill);
    },

    exportStyle() {
        return 'background-color:transparent; border:none;';
    },

    exportInner(el) {
        return `<div class="shape-fill" style="${escapeHtml(fillStyle(el))}"></div>`; // the file's values, escaped
    },
};
