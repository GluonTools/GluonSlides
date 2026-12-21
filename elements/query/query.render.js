// ============================================================
// elements/query/query.render.js — Drawing a query: its records' parts
// (rx.query: instances of a component, a table, a list) laid out at its
// width, unscaled, like a component that flows. Nothing found, or a
// mistake: said in the editor only. Only the render context (core/draw.js).
// ============================================================

import { escapeHtml } from '../../core/draw.js';

function said(r, el) {
    if (r.error) return `⚠ ${r.error}`;
    if (r.loading) return 'Reading…';
    if (!r.children.length) return `Nothing found${el.from ? ` in ${el.from}` : ''}${el.where ? ` where ${el.where}` : ''}`;
    return '';
}

export const QueryRender = {
    className: 'element-query',
    renderDom(domEl, el, { rx, context }) {
        domEl.style.backgroundColor = 'transparent';
        domEl.style.borderWidth = '0px';
        const r = rx.query(el);
        const note = said(r, el);
        if (note) {
            if (context === 'canvas') domEl.innerHTML = `<div class="query-empty">${escapeHtml(note)}</div>`;
            return r;
        }
        const frame = document.createElement('div');
        frame.className = 'query-frame';
        frame.style.cssText = 'position:absolute; left:0; top:0; width:100%; height:100%;';
        r.children.forEach(child => frame.appendChild(rx.element(child, 'group-child')));
        domEl.appendChild(frame);
        return r;
    },

    exportInner(el, { rx }) {
        const r = rx.query(el);
        if (r.error || r.loading) return '';
        return `<div class="gl-query-parts" style="position:absolute; left:0; top:0; width:${el.width}px; height:${el.height}px;">${r.children.map(rx.elementHtml).join('')}</div>`;
    },
};
