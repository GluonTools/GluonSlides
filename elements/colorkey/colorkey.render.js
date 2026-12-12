// ============================================================
// elements/colorkey/colorkey.render.js — Drawing a colour key: its
// legend (a button per key, which shows or hides it), or a chip in the
// editor only (legend:no). Only the render context (core/draw.js).
// ============================================================

import { escapeHtml } from '../../core/draw.js';
import { compileFormula, variableValue } from '../../core/liveEngine.js';
import './colorkey.live.js'; // its part of liveUpdate (only:"=pick")

/** The keys on now (the variable while presenting, else all). */
function shownNow(el, entries, vars) {
    const v = vars[`${el.var}.shown`];
    return Array.isArray(v) ? v : entries.map(e => e.key);
}


/** The keys `only` lists now (a choice: only:"=pick"), or null (all). */
function onlyNow(el, vars) {
    const code = String(el.only || '').trim().replace(/^=\s*/, '');
    if (!code) return null;
    const v = variableValue(code, vars) ?? (() => { const f = compileFormula(code, 'python'); try { return f.error ? undefined : f.exec(Object.assign(Object.create(null), vars)); } catch (e) { return undefined; } })();
    if (v === undefined) return null;
    return (Array.isArray(v) ? v : [v]).map(String);
}


function legendMarkup(el, rx, entries, shown, only = null) {
    const fs = Number(el.fontSize) || 26;
    const clickable = el.clickable !== 'no';
    const title = el.label ? `<div class="gl-colorkey-title" style="font-weight:600; margin-bottom:${fs * 0.2}px;">${rx.markdownHtml(el.label)}</div>` : '';
    const rows = entries.map(e => `<button type="button" class="gl-key${shown.includes(e.key) ? '' : ' off'}${only && !only.includes(e.key) ? ' unlisted' : ''}" data-glkey="${escapeHtml(e.key)}"
        style="display:${only && !only.includes(e.key) ? 'none' : 'flex'}; align-items:center; gap:${fs * 0.4}px; font:inherit; color:inherit; background:transparent; border:0; padding:${fs * 0.08}px 0; cursor:${clickable ? 'pointer' : 'default'}; text-align:left;">
        <span class="gl-key-swatch" style="display:inline-block; width:${fs * 1.1}px; height:${fs * 0.7}px; border-radius:${fs * 0.15}px; background:${escapeHtml(e.color)};"></span>
        <span>${escapeHtml(e.key)}</span></button>`).join('');
    const onlyAttr = el.only ? ` data-glonly="${escapeHtml(String(el.only).trim().replace(/^=\s*/, ''))}"` : '';
    return `<div class="gl-input gl-colorkey" data-glinput="${escapeHtml(`${el.var || 'colors'}.shown`)}" data-gltype="keys" data-glclickable="${clickable ? 'yes' : 'no'}"${onlyAttr}
        style="position:absolute; inset:0; display:flex; flex-direction:column; justify-content:flex-start; font-size:${fs}px; overflow:hidden;">${title}${rows || '<span style="opacity:0.6">no keys yet</span>'}</div>`;
}


function chipMarkup(el, entries) {
    const fs = Math.max(12, Math.min(24, (Number(el.height) || 80) / Math.max(2.4, Math.min(entries.length, 5) + 1.4)));
    return `<div class="gl-colorkey-chip" style="position:absolute; inset:0; display:flex; flex-direction:column; gap:2px; padding:4px 10px; font:${fs}px/1.25 ui-monospace, Menlo, monospace; border:2px dashed #db2777; border-radius:10px; background:rgba(219,39,119,0.07); color:#be185d; overflow:hidden; box-sizing:border-box;">
        <div style="font-weight:700;">🎨 ${escapeHtml(el.var || 'colors')}</div>
        ${entries.slice(0, 5).map(e => `<div><span style="display:inline-block; width:0.9em; height:0.9em; vertical-align:-0.1em; border-radius:2px; background:${escapeHtml(e.color)};"></span> ${escapeHtml(e.key)}</div>`).join('')}${entries.length > 5 ? '<div>…</div>' : ''}</div>`;
}


export const ColorkeyRender = {
    className: 'element-colorkey', // the box's class (text-styles.css)
    renderDom(domEl, el, { rx }) {
        const entries = rx.colorKeyEntries(el);
        domEl.style.fontFamily = rx.font(el.fontFamily);
        domEl.style.color = el.fontColor;
        const vars = rx.vars();
        domEl.innerHTML = el.legend === 'no' ? chipMarkup(el, entries) : legendMarkup(el, rx, entries, shownNow(el, entries, vars), onlyNow(el, vars));
    },

    exportStyle: (el, { rx }) => (el.legend === 'no' ? 'display:none;' : `font-family:${rx.font(el.fontFamily)}; color:${el.fontColor};`),
    exportInner(el, { rx }) {
        const entries = rx.colorKeyEntries(el);
        return el.legend === 'no' ? '' : legendMarkup(el, rx, entries, entries.map(e => e.key), onlyNow(el, rx.vars()));
    },
};
