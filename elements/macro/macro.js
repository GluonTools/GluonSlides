// ============================================================
// elements/macro/macro.js — A component's instances (see core/macros.js).
//
//   .card id:20 x:100 y:100 width:900 height:600 title:Results
//   	This year           words: the first parameter not given
//   	::frame bg:#fee2e2  overrides, one per element,
//   	::badge hidden:yes  addressed by the element's name
//   	.text x:10 ...      then extra elements (this instance only)
//
// The definition's elements are laid out in its width x height frame
// and drawn scaled to the instance's size, exactly like a group.
// ============================================================

import { ElementRegistry } from '../../core/registry.js';
import { buildStaticElement, escapeHtml } from '../../core/render.js';
import { MacroRender } from './macro.render.js';
import { MacroLang } from './macro.lang.js';
import { getMacro, macroNames, resolveInstance, withinMacro } from '../../core/macros.js';
import { createGroupFrame } from '../group/group.js';
import { EVENT, emit, on } from '../../core/events.js';

/**
 * A small picture of component `name` (its definition drawn scaled into a
 * size x size box), used as its icon in the Components menu.
 */
export function macroThumbnail(name, size = 22) {
    const macro = getMacro(name);
    const box = document.createElement('span');
    box.className = 'macro-thumb';
    box.style.width = `${size}px`;
    box.style.height = `${size}px`;
    if (!macro) return box;
    const k = Math.min(size / (macro.width || 1), size / (macro.height || 1));
    const frame = createGroupFrame({
        width: macro.width * k, height: macro.height * k,
        frameWidth: macro.width, frameHeight: macro.height,
    });
    frame.style.left = `${(size - macro.width * k) / 2}px`;
    frame.style.top = `${(size - macro.height * k) / 2}px`;
    withinMacro(name, () => {
        (macro.children || []).forEach(child => frame.appendChild(buildStaticElement(child, 'group-child')));
    });
    box.appendChild(frame);
    return box;
}

// Drawing and editing; what it is in a .gl file: macro.lang.js.
const MacroElement = {
    lang: MacroLang,
    label: 'Component',
    icon: '🧩',
    className: MacroRender.className,
    category: 'macros',
    boxStyle: false,

    // One toolbar entry per macro in the library (rebuilt on every render).
    get variants() {
        return macroNames().map(name => ({
            id: name,
            label: name,
            icon: '🧩',
            iconNode: () => macroThumbnail(name),
            preset: () => {
                const m = getMacro(name);
                // m.instance: what a built-in macro's instances start with (its link: core/builtinMacros.js)
                return { ref: name, width: m.width, height: m.height, overrides: [], extras: [], ...(m.instance || {}) };
            },
        }));
    },

    typeLabel(el) {
        return `Component: ${el.ref}`;
    },

    // Drawing: macro.render.js; on the canvas, double-click edits the
    // instance, and overrides of elements gone from the macro are flagged.
    renderDom(domEl, el, ctx) {
        const { error, missingTargets } = MacroRender.renderDom(domEl, el, ctx);
        if (error || ctx.context !== 'canvas') return;
        // Double-click: edit this instance (changes become overrides).
        domEl.ondblclick = (e) => {
            e.stopPropagation();
            emit(EVENT.enterGroup, { id: el.id, mode: 'instance' });
        };
        if (missingTargets.length) {
            const badge = document.createElement('div');
            badge.className = 'macro-warning';
            badge.title = `Overrides for elements that no longer exist in "${el.ref}": ${missingTargets.join(', ')}`;
            badge.textContent = '⚠';
            domEl.appendChild(badge);
        }
    },

    exportInner: MacroRender.exportInner,

    properties(el) {
        const { macro, error, missingTargets } = resolveInstance(el);
        const names = macro ? (macro.children || []).map(c => c.name).filter(Boolean) : [];
        const overrides = (el.overrides || []).length;
        const extras = (el.extras || []).length;
        const summary = [
            `${overrides} override${overrides === 1 ? '' : 's'}`,
            extras ? `${extras} extra element${extras === 1 ? '' : 's'}` : '',
        ].filter(Boolean).join(' · ');
        // the component's parameters: what this instance gives each (empty: its default, or nothing)
        const params = macro?.params || [];
        const wordsParam = el.text ? params.find(p => !(el.args && p in el.args)) : null;
        const paramFields = params.map(p => {
            const fromWords = p === wordsParam;
            const value = fromWords ? el.text : (el.args?.[p] ?? '');
            const fallback = macro.defaults && p in macro.defaults ? (macro.defaults[p] || '(empty)') : '';
            return `
            <div class="prop-group">
                <label>${escapeHtml(p)}</label>
                <input type="text" class="prop-control" data-prop="${fromWords ? 'text' : `arg:${escapeHtml(p)}`}" value="${escapeHtml(value)}"
                       placeholder="${escapeHtml(fallback)}" title="${fromWords ? 'The instance\'s words' : `Parameter ${escapeHtml(p)}`}">
            </div>`;
        }).join('');
        return `
            <div class="prop-divider"></div>
            ${paramFields}
            <div class="prop-group">
                <label>Component</label>
                <input type="text" class="prop-control prop-readonly" disabled value="${escapeHtml(el.ref)} — ${summary}">
            </div>
            ${error ? `<p class="prop-warning">⚠ ${escapeHtml(error)}</p>` : ''}
            ${missingTargets.length ? `<p class="prop-warning">⚠ Overrides for elements no longer in the component: ${missingTargets.map(escapeHtml).join(', ')}</p>` : ''}
            ${names.length ? `<p class="prop-hint">Elements: ${names.map(n => `<code>${escapeHtml(n)}</code>`).join(' ')}</p>` : ''}
            <div class="prop-stack">
                <button class="btn btn-secondary" data-action="enter-group" ${error ? 'disabled' : ''}
                        title="Move, restyle, add or delete elements of this instance only (double-click)">✏️ Edit this instance</button>
                <button class="btn btn-secondary" data-action="edit-macro-definition" ${error ? 'disabled' : ''}
                        title="Change the component itself: every instance follows">🧩 Edit definition (all instances)</button>
                <button class="btn btn-secondary" data-action="goto-macro-definition" ${error ? 'disabled' : ''}>📄 Go to definition (.gl)</button>
                <button class="btn btn-secondary" data-action="reset-instance" ${overrides + extras === 0 ? 'disabled' : ''}>↺ Reset all overrides</button>
                <button class="btn btn-secondary" data-action="detach-macro" ${error ? 'disabled' : ''}>Detach (make a group)</button>
            </div>
        `;
    },
};

ElementRegistry.register(MacroElement);
