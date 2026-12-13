// ============================================================
// ui/colorPicker.js — Color fields with the project's theme colors.
//
// colorField() renders a swatch button carrying the color value
// (e.g. "@accent/40") in its `value`. Clicking it opens a popover:
// theme colors first, None, a custom color, and an opacity slider
// (kept separate from the color). Choosing sets the button's value and
// fires a normal `change` event, so the properties panel and the
// project settings handle it like any other control. Colours that can
// follow a variable (an object's, a plot layer's) also get "ƒ Follow a
// variable": each colour key's colours (=runcol['adam']) and a formula.
// ============================================================

import { palette, parseColor, formatColor, resolveColor, colorLabel, baseToHex } from '../core/colors.js';
import { escapeHtml } from '../core/render.js';
import { COLOR_PARAMS } from '../core/gl/elements.js';
import { EVENT, emit, on } from '../core/events.js';
import { isGradient, parseGradient, formatGradient } from '../core/background.js';

const POPOVER_ID = 'color-popover';
let current = null; // { container, attr, key, allowNone }

/**
 * A color field. `attrs` are its identifying data attributes, e.g.
 * { 'data-prop': 'bg' } or { 'data-default': 'text.fontColor' }.
 */
export function colorField(attrs, value, { allowNone = true } = {}) {
    const attrHtml = Object.entries(attrs).map(([k, v]) => `${k}="${escapeHtml(v)}"`).join(' ');
    return `
        <button type="button" class="prop-control color-field" ${attrHtml}
                value="${escapeHtml(value ?? '')}" data-allow-none="${allowNone ? 'yes' : 'no'}">
            ${swatchInner(value)}
        </button>`;
}

// colour settings that can follow a variable: the elements' colour parameters (core/gl/elements.js; a plot layer's: data-allow-formula)
const FORMULA_PROPS = COLOR_PARAMS;

/** The colour a formula gives now ('' if none). */
function formulaColor(value) {
    const v = evalColor ? evalColor(String(value).replace(/^=\s*/, '')) : null;
    return v && !v.error ? v.value : '';
}

function swatchInner(value) {
    // a formula: the colour it gives now, and the formula
    if (typeof value === 'string' && value.trim().startsWith('=')) {
        const now = formulaColor(value);
        return `<span class="color-swatch${now ? '' : ' color-none'}"><span style="background:${escapeHtml(now || 'transparent')}"></span></span>`
            + `<span class="color-name color-formula-name" title="Follows a variable">ƒ ${escapeHtml(value.trim().slice(1).trim())}</span>`;
    }
    if (isGradient(value)) {
        return `<span class="color-swatch"><span style="background-image:${escapeHtml(resolveColor(value))}"></span></span>`
            + '<span class="color-name">Gradient</span>';
    }
    const css = resolveColor(value);
    const none = !css || css === 'transparent' || css === 'none';
    return `<span class="color-swatch${none ? ' color-none' : ''}"><span style="background:${none ? 'transparent' : escapeHtml(css)}"></span></span>`
        + `<span class="color-name">${escapeHtml(colorLabel(value))}</span>`;
}

/** The field the popover edits (it may have been redrawn since). */
function currentField() {
    if (!current) return null;
    return current.container.querySelector(`.color-field[${current.attr}="${CSS.escape(current.key)}"]`);
}

/**
 * Sets the field's value and fires `change`. The popover is redrawn
 * (selection marks) unless a control in it is being dragged (opacity
 * slider, native color chooser), which a redraw would interrupt.
 */
function apply(value, { redraw = true } = {}) {
    const field = currentField();
    if (!field) return;
    field.value = value;
    if (String(value).trim().startsWith('=')) field.innerHTML = swatchInner(value);
    field.innerHTML = swatchInner(value);
    field.dispatchEvent(new Event('change', { bubbles: true }));
    if (redraw) renderPopover();
}

function close() {
    const pop = document.getElementById(POPOVER_ID);
    if (pop) pop.remove();
    current = null;
}

function renderPopover() {
    const field = currentField();
    const pop = document.getElementById(POPOVER_ID);
    if (!field || !pop) return;
    const tabs = current.gradients ? `<div class="color-pop-tabs">
            <button type="button" class="color-pop-tab${current.mode === 'solid' ? ' active' : ''}" data-mode="solid">Solid</button>
            <button type="button" class="color-pop-tab${current.mode === 'gradient' ? ' active' : ''}" data-mode="gradient">Gradient</button>
        </div>` : '';
    if (current.mode === 'gradient') {
        pop.innerHTML = tabs + gradientSection();
        return;
    }
    const { base, alpha } = parseColor(field.value);
    const theme = palette().map(p => `
        <button type="button" class="color-chip${base === `@${p.name}` ? ' selected' : ''}" data-theme="${escapeHtml(p.name)}"
                title="${escapeHtml(p.name)} (${escapeHtml(p.color)})" style="background:${escapeHtml(p.color)}"></button>`).join('');
    const customHex = baseToHex(base) || '#000000';
    const isNone = !base || base === 'transparent' || base === 'none';
    pop.innerHTML = tabs + `
        <div class="color-pop-title">Theme colors</div>
        <div class="color-chips">
            ${theme}
            ${current.allowNone ? `<button type="button" class="color-chip color-none${isNone ? ' selected' : ''}" data-none title="None"></button>` : ''}
        </div>
        <div class="color-pop-row">
            <label class="color-custom" title="Pick any color">
                <input type="color" value="${customHex}" data-custom>
                <span>＋ Custom…</span>
            </label>
            <input type="text" class="color-hex" value="${base.startsWith('#') ? escapeHtml(base) : ''}" placeholder="#rrggbb" spellcheck="false" data-hex>
        </div>
        <div class="color-pop-title">Opacity</div>
        <div class="color-pop-row">
            <input type="range" min="0" max="100" step="5" value="${alpha}" data-alpha ${isNone ? 'disabled' : ''}>
            <span class="color-alpha-value">${alpha}%</span>
        </div>
        ${current.formulas ? followSection(field.value) : ''}
        <button type="button" class="link-btn color-edit-theme" data-edit-theme>Edit theme colors…</button>`;
    const input = pop.querySelector('[data-color-follow]');
    if (input && attachInput) attachInput(input);
}

// ---------- The Gradient tab (a box's bg only) ----------

/** A lighter partner of a colour, to start a gradient from it: a theme colour at 40%, a hex mixed with white. */
function lighter(color) {
    const { base } = parseColor(color);
    if (base.startsWith('@')) return `${base}/40`;
    const hex = baseToHex(base);
    if (!hex) return '#ffffff';
    let h = hex.slice(1);
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    const mix = [0, 2, 4].map(i => Math.round((parseInt(h.slice(i, i + 2), 16) + 255) / 2).toString(16).padStart(2, '0'));
    return `#${mix.join('')}`;
}

/** The gradient a solid colour turns into: it, then a lighter it, left to right. */
function gradientFrom(value) {
    const { base } = parseColor(value);
    const start = (!base || base === 'transparent' || base === 'none') ? (palette()[0] ? `@${palette()[0].name}` : '#4f46e5') : value;
    return { kind: 'linear', angle: 90, stops: [{ color: start, at: 0 }, { color: lighter(start), at: 100 }] };
}

/** The solid colour a gradient turns into: its stop nearest the middle. */
function solidFrom(g) {
    return [...g.stops].sort((a, b) => Math.abs(a.at - 50) - Math.abs(b.at - 50))[0].color;
}

/** The stops drawn left to right on the tab's bar (whatever the gradient's angle). */
const barCss = (g) => resolveColor(formatGradient({ kind: 'linear', angle: 90, stops: g.stops }));

function gradientSection() {
    const g = current.grad;
    const sel = g.stops[current.sel] || g.stops[0];
    const { base, alpha } = parseColor(sel.color);
    const stops = g.stops.map((st, i) => `<button type="button" class="grad-stop${i === current.sel ? ' selected' : ''}" data-stop="${i}"
            title="${escapeHtml(colorLabel(st.color))} at ${Math.round(st.at)}% (drag to move; Delete removes it)"
            style="left:${st.at}%;background:${escapeHtml(resolveColor(st.color) || 'transparent')}"></button>`).join('');
    const chips = palette().map(p => `<button type="button" class="color-chip${base === `@${p.name}` ? ' selected' : ''}" data-stop-theme="${escapeHtml(p.name)}"
            title="${escapeHtml(p.name)} (${escapeHtml(p.color)})" style="background:${escapeHtml(p.color)}"></button>`).join('');
    const angles = [['→', 90], ['↓', 180], ['↘', 135], ['↗', 45]].map(([a, d]) => `<button type="button" class="grad-angle-btn${g.kind === 'linear' && g.angle === d ? ' selected' : ''}" data-grad-angle-set="${d}" title="${d}°">${a}</button>`).join('');
    return `
        <div class="grad-bar" data-grad-bar title="Click to add a stop" style="background-image:${escapeHtml(barCss(g))}">${stops}</div>
        <div class="color-pop-row grad-row">
            <select class="grad-kind" data-grad-kind title="Kind of gradient">
                <option value="linear"${g.kind === 'linear' ? ' selected' : ''}>Linear</option>
                <option value="radial"${g.kind === 'radial' ? ' selected' : ''}>Radial</option>
            </select>
            ${g.kind === 'linear' ? `${angles}<input type="number" class="grad-angle" data-grad-angle min="0" max="359" step="5" value="${Math.round(g.angle)}" title="Angle (degrees)"><span>°</span>` : ''}
            <button type="button" class="grad-angle-btn" data-grad-swap title="Reverse the colours">⇄</button>
        </div>
        <div class="color-pop-title">Stop ${current.sel + 1} of ${g.stops.length}</div>
        <div class="color-chips">${chips}</div>
        <div class="color-pop-row">
            <label class="color-custom" title="Pick any color">
                <input type="color" value="${baseToHex(base) || '#000000'}" data-stop-custom>
                <span>＋ Custom…</span>
            </label>
            <input type="text" class="color-hex" value="${base.startsWith('#') ? escapeHtml(base) : ''}" placeholder="#rrggbb" spellcheck="false" data-stop-hex>
        </div>
        <div class="color-pop-row">
            <input type="range" min="0" max="100" step="5" value="${alpha}" data-stop-alpha title="The stop's opacity">
            <span class="color-alpha-value">${alpha}%</span>
            <button type="button" class="link-btn" data-stop-remove ${g.stops.length <= 2 ? 'disabled' : ''}>Remove stop</button>
        </div>`;
}

/** Writes the tab's gradient to the field (redrawing the tab unless a control in it is held). */
function applyGradient({ redraw = true } = {}) {
    const keep = current.grad.stops[current.sel];
    current.grad.stops.sort((a, b) => a.at - b.at);
    current.sel = Math.max(0, current.grad.stops.indexOf(keep));
    apply(formatGradient(current.grad), { redraw });
    if (!redraw) {
        const pop = document.getElementById(POPOVER_ID);
        const bar = pop && pop.querySelector('[data-grad-bar]');
        if (bar) bar.style.backgroundImage = barCss(current.grad);
    }
}

/** The bar's handles: drag to move a stop, click the bar to add one, Delete to remove one. */
function wireGradient(pop) {
    pop.addEventListener('pointerdown', (e) => {
        if (current?.mode !== 'gradient') return;
        const bar = e.target.closest('[data-grad-bar]');
        if (!bar) return;
        e.preventDefault();
        const rect = bar.getBoundingClientRect();
        const at = (x) => Math.max(0, Math.min(100, Math.round(((x - rect.left) / rect.width) * 100)));
        const handle = e.target.closest('[data-stop]');
        let stop;
        if (handle) {
            current.sel = Number(handle.dataset.stop);
            stop = current.grad.stops[current.sel];
        } else {
            // a new stop where clicked, the colour of the nearest one
            const where = at(e.clientX);
            const near = [...current.grad.stops].sort((a, b) => Math.abs(a.at - where) - Math.abs(b.at - where))[0];
            stop = { color: near.color, at: where };
            current.grad.stops.push(stop);
            current.sel = current.grad.stops.length - 1;
            applyGradient();
            return;
        }
        pop.querySelectorAll('.grad-stop').forEach((h, i) => h.classList.toggle('selected', i === current.sel));
        const node = handle;
        const move = (ev) => {
            if (!current) return;  // (the popover closed mid-drag)
            stop.at = at(ev.clientX);
            node.style.left = `${stop.at}%`;
            const keep = current.sel;
            apply(formatGradient({ ...current.grad, stops: [...current.grad.stops].sort((a, b) => a.at - b.at) }), { redraw: false });
            current.sel = keep;
            const b = pop.querySelector('[data-grad-bar]');
            if (b) b.style.backgroundImage = barCss({ ...current.grad, stops: [...current.grad.stops].sort((a, b2) => a.at - b2.at) });
        };
        const up = () => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
            window.removeEventListener('pointercancel', up);
            if (!current) return;
            applyGradient();
            pop.querySelector(`.grad-stop[data-stop="${current.sel}"]`)?.focus();
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', up);
    });
    pop.addEventListener('keydown', (e) => {
        if (current?.mode !== 'gradient' || !e.target.closest('[data-stop]')) return;
        // a stop's keys are the stop's: not the slide's (Delete would delete the selected object, arrows nudge it)
        if (['Delete', 'Backspace', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
            e.preventDefault();
            e.stopPropagation();
        }
        if ((e.key === 'Delete' || e.key === 'Backspace') && current.grad.stops.length > 2) {
            current.grad.stops.splice(current.sel, 1);
            current.sel = 0;
            applyGradient();
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            const st = current.grad.stops[current.sel];
            st.at = Math.max(0, Math.min(100, st.at + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 10 : 1)));
            applyGradient();
            pop.querySelector(`.grad-stop[data-stop="${current.sel}"]`)?.focus();
        }
    });
}

/** Clicks, inputs and changes of the Gradient tab's controls; true when handled. */
function gradientEvent(e) {
    if (current?.mode !== 'gradient') return false;
    const g = current.grad;
    const st = g.stops[current.sel];
    const t = e.target;
    if (e.type === 'click') {
        const chip = t.closest('[data-stop-theme]');
        if (chip) { st.color = formatColor(`@${chip.dataset.stopTheme}`, parseColor(st.color).alpha); applyGradient(); return true; }
        const ang = t.closest('[data-grad-angle-set]');
        if (ang) { g.angle = Number(ang.dataset.gradAngleSet); applyGradient(); return true; }
        if (t.closest('[data-grad-swap]')) { g.stops.forEach(s => { s.at = 100 - s.at; }); applyGradient(); return true; }
        if (t.closest('[data-stop-remove]') && g.stops.length > 2) { g.stops.splice(current.sel, 1); current.sel = 0; applyGradient(); return true; }
        return false;
    }
    if (e.type === 'input') {
        if (t.matches('[data-stop-custom]')) { st.color = formatColor(t.value, parseColor(st.color).alpha); applyGradient({ redraw: false }); return true; }
        if (t.matches('[data-stop-alpha]')) {
            t.parentElement.querySelector('.color-alpha-value').textContent = `${t.value}%`;
            st.color = formatColor(parseColor(st.color).base, Number(t.value));
            applyGradient({ redraw: false });
            return true;
        }
        return false;
    }
    if (e.type === 'change') {
        if (t.matches('[data-grad-kind]')) { g.kind = t.value; applyGradient(); return true; }
        if (t.matches('[data-grad-angle]')) { g.angle = ((Number(t.value) || 0) % 360 + 360) % 360; applyGradient(); return true; }
        if (t.matches('[data-stop-hex]')) {
            const v = t.value.trim();
            if (/^#[0-9a-fA-F]{6}$/.test(v)) { st.color = formatColor(v.toLowerCase(), parseColor(st.color).alpha); applyGradient(); }
            return true;
        }
        if (t.matches('[data-stop-custom], [data-stop-alpha]')) { applyGradient(); return true; }
    }
    return false;
}

/** Switches the popover between a solid colour and a gradient, converting the field's value. */
function setMode(mode) {
    const field = currentField();
    if (!field || current.mode === mode) return;
    current.mode = mode;
    if (mode === 'gradient') {
        current.grad = parseGradient(field.value) || gradientFrom(field.value);
        current.sel = 0;
        apply(formatGradient(current.grad));
    } else {
        const solid = current.grad ? solidFrom(current.grad) : '';
        current.grad = null;
        apply(solid || 'transparent');
    }
}

/** "ƒ Follow a variable": each colour key's colours to click, and a formula of the variables. */
function followSection(value) {
    const vars = allVars ? allVars() : {};
    const keys = Object.keys(vars).filter(n => n.endsWith('.shown') && Array.isArray(vars[n])).map(n => n.slice(0, -6));
    const formula = typeof value === 'string' && value.trim().startsWith('=') ? value.trim() : '';
    const rows = keys.map(k => `<div class="color-key-row"><code>${escapeHtml(k)}</code>${Object.keys(vars).filter(n => n.startsWith(`${k}.`) && n !== `${k}.shown`).map(n => {
        const key = n.slice(k.length + 1);
        const f = `=${k}['${key.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}']`;
        return `<button type="button" class="color-chip${formula === f ? ' selected' : ''}" data-follow="${escapeHtml(f)}" title="${escapeHtml(`${key}: ${f}`)}" style="background:${escapeHtml(String(vars[n]))}"></button>`;
    }).join('')}</div>`).join('');
    return `<div class="color-pop-title">ƒ Follow a variable</div>
        ${rows || '<p class="color-follow-hint">A <b>🎨 Colour key</b> (Interactive ▾) gives each run a colour to pick here.</p>'}
        <div class="prop-group color-follow"><input type="text" class="prop-control" data-color-follow data-color-formula spellcheck="false" value="${escapeHtml(formula || '=')}" placeholder="=runcol[pick]" title="A colour from the variables: =runcol[pick], =palette(2), =cmap(err, 0, 1)"></div>`;
}

/** Shows a field's value again (a formula set from outside: the panel). */
export function refreshColorField(field, value) {
    field.value = value;
    field.innerHTML = swatchInner(value);
}

// set by the page (no import cycle: bindings and variables import this file's users)
let evalColor = null;
let allVars = null;
let attachInput = null;
/** Lets the picker show and take colour formulas. */
export function enableColorFormulas({ evaluateColor, allVariables, attachFormulaInput }) {
    evalColor = evaluateColor;
    allVars = allVariables;
    attachInput = attachFormulaInput;
}

/** Puts the popover below its field (above when there is no room). */
function place(pop, field) {
    const r = field.getBoundingClientRect();
    const left = Math.min(r.left, window.innerWidth - pop.offsetWidth - 8);
    const below = window.innerHeight - r.bottom - 8;
    pop.style.left = `${Math.max(8, left)}px`;
    pop.style.top = pop.offsetHeight > below && r.top > below
        ? `${Math.max(8, r.top - pop.offsetHeight - 4)}px`
        : `${r.bottom + 4}px`;
}

function open(field) {
    close();
    const container = field.closest('#properties-body, .project-settings') || document.body;
    // data-color-key: any other field, named uniquely (e.g. a plot layer's colour)
    const attr = ['data-color-key', 'data-prop', 'data-default', 'data-style-field', 'data-table-style'].find(a => field.hasAttribute(a));
    const formulas = Boolean(evalColor) && (field.dataset.allowFormula === 'yes' || (attr === 'data-prop' && FORMULA_PROPS.includes(field.getAttribute(attr)) && Boolean(container.closest && container.closest('#properties-body'))));
    const key = field.getAttribute(attr);
    // a box's background may be a gradient (core/background.js)
    const gradients = key === 'bg' || /\.bg$/.test(String(key));
    const grad = gradients ? parseGradient(field.value) : null;
    current = { container, attr, key, allowNone: field.dataset.allowNone !== 'no', formulas, gradients, mode: grad ? 'gradient' : 'solid', grad, sel: 0 };
    const pop = document.createElement('div');
    pop.id = POPOVER_ID;
    pop.className = 'color-popover';
    document.body.appendChild(pop);
    renderPopover();

    place(pop, field);
    wireGradient(pop);

    pop.addEventListener('click', (e) => {
        const field2 = currentField();
        if (!field2) return;
        const tab = e.target.closest('[data-mode]');
        if (tab) { setMode(tab.dataset.mode); return; }
        if (gradientEvent(e)) return;
        const { alpha } = parseColor(field2.value);
        const chip = e.target.closest('[data-theme]');
        if (chip) apply(formatColor(`@${chip.dataset.theme}`, alpha));
        const follow = e.target.closest('[data-follow]');
        if (follow) apply(follow.dataset.follow);
        if (e.target.closest('[data-none]')) apply('transparent');
        if (e.target.closest('[data-edit-theme]')) {
            close();
            emit(EVENT.openProjectSettings, { tab: 'colors' });
        }
    });
    pop.addEventListener('input', (e) => {
        const field2 = currentField();
        if (!field2) return;
        if (gradientEvent(e)) return;
        const { base, alpha } = parseColor(field2.value);
        if (e.target.matches('[data-custom]')) {
            apply(formatColor(e.target.value, alpha), { redraw: false });
            pop.querySelectorAll('.color-chip.selected').forEach(c => c.classList.remove('selected'));
            pop.querySelector('[data-alpha]').disabled = false;
        }
        if (e.target.matches('[data-alpha]')) {
            pop.querySelector('.color-alpha-value').textContent = `${e.target.value}%`;
            apply(formatColor(base, Number(e.target.value)), { redraw: false });
        }
    });
    // a formula typed: kept on Enter (the suggestion list closed) or when leaving the field
    pop.addEventListener('keydown', (e) => {
        if (!e.target.matches('[data-color-follow]') || e.key !== 'Enter' || e.defaultPrevented) return;
        e.preventDefault();
        const v = e.target.value.trim();
        if (v.replace(/^=\s*/, '')) apply(v.startsWith('=') ? v : `=${v}`);
    });
    pop.addEventListener('change', (e) => {
        if (gradientEvent(e)) return;
        if (e.target.matches('[data-color-follow]')) {
            const v = e.target.value.trim().replace(/^=\s*/, '');
            if (v) apply(`=${v}`, { redraw: false });
            return;
        }
        if (!e.target.matches('[data-hex]')) return;
        const v = e.target.value.trim();
        if (!/^#[0-9a-fA-F]{6}$/.test(v)) return;
        const { alpha } = parseColor(currentField()?.value);
        apply(formatColor(v.toLowerCase(), alpha));
    });
}

export function initColorPicker() {
    document.addEventListener('click', (e) => {
        const field = e.target.closest('.color-field');
        if (field) {
            e.preventDefault();
            if (current && currentField() === field) close();
            else open(field);
        }
    });
    document.addEventListener('mousedown', (e) => {
        const pop = document.getElementById(POPOVER_ID);
        if (pop && !pop.contains(e.target) && !e.target.closest('.color-field')) close();
    }, true);
    // Follow the field when its panel scrolls; close once it is out of view.
    document.addEventListener('scroll', (e) => {
        const pop = document.getElementById(POPOVER_ID);
        if (!pop || pop.contains(e.target)) return;
        const field = currentField();
        const scroller = field && field.closest('.properties-sidebar, .settings-content');
        const r = field && field.getBoundingClientRect();
        const b = scroller ? scroller.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
        if (field && r.bottom > b.top && r.top < b.bottom) place(pop, field);
        else close();
    }, true);
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && current) {
            e.stopPropagation();
            close();
        }
    }, true);
}
