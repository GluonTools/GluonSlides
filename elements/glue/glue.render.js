// ============================================================
// elements/glue/glue.render.js — Drawing glue: a frame and its name in
// the editor only; nothing when presenting or exported (what hangs from
// it is placed by core/layouts.js). Pure: it needs nothing of the project.
// ============================================================

import { escapeHtml } from '../../core/draw.js';
import { bgCss } from '../../core/background.js';
import { GLUE_DEFAULTS, isFlow, containerDirective } from '../../core/gl/glue.js';

const get = (el, k) => (el[k] !== undefined && el[k] !== '' ? el[k] : GLUE_DEFAULTS[k]);

const painted = (v) => v !== undefined && v !== null && v !== '' && v !== 'none' && v !== 'transparent';

/** A container's own look (a background, a border, rounded), as CSS; '' when it has none. */
export function lookCss(el) {
    const bw = Number(el.borderWidth) || 0;
    const border = bw > 0 && painted(el.borderCol) && el.borderStyle !== 'none';
    if (!painted(el.bg) && !border) return '';
    const r = Number(el.radius) || 0;
    return `position:absolute; inset:0; box-sizing:border-box; pointer-events:none;`
        + (painted(el.bg) ? bgCss(el.bg) : '')
        + (border ? `border:${bw}px ${el.borderStyle || 'solid'} ${el.borderCol};` : '')
        + (r ? `border-radius:${r}px;` : '');
}

export const GlueRender = {
    className: 'element-glue', // the box's class (text-styles.css)
    renderDom(domEl, el, ctx) {
        domEl.style.backgroundColor = 'transparent';
        domEl.style.borderWidth = '0px';
        const look = lookCss(el);
        if (!ctx || ctx.context !== 'canvas') {
            // presenting: only its look (a box behind its objects), if it has one
            if (look) domEl.innerHTML = `<div class="glue-look" style="${escapeHtml(look)}"></div>`;
            else domEl.style.display = 'none';
            return;
        }
        const down = get(el, 'dir') !== 'right';
        domEl.classList.toggle('glue-down', down);
        const flow = isFlow(el);
        const kind = flow ? containerDirective(el) : 'glue';
        const name = el.name || `${kind} ${el.id ?? ''}`;
        const arrow = el.wrap === 'yes' ? '⊞' : down ? '↓' : '→';
        // an empty container (core/layouts.js marks it): what to do with it
        const hint = flow && el._empty ? '<span class="glue-empty">Empty: select it, then add objects (they go in it), or draw or drop them on it</span>' : '';
        domEl.innerHTML = `${look ? `<div class="glue-look" style="${escapeHtml(look)}"></div>` : ''}<div class="glue-frame"></div><span class="glue-tag">${arrow} ${escapeHtml(name)}</span>${hint}`;
    },

    exportStyle(el) { return lookCss(el) ? 'background-color:transparent; border:none;' : 'display:none;'; },
    exportInner(el) { const look = lookCss(el); return look ? `<div class="glue-look" style="${escapeHtml(look)}"></div>` : ''; },
};
