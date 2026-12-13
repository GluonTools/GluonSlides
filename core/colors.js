// ============================================================
// core/colors.js — The project's theme colors (palette) and color
// values with opacity.
//
//   .palette primary:#0c4a6e accent:#f59e0b dark:#0f172a light:#f8fafc
//
// A color value is one of:
//   #rrggbb            a specific color
//   @name              a theme color (follows the palette)
//   transparent / none
// optionally followed by /NN for opacity in percent:
//   bg:@accent/40      accent at 40% opacity
//
// Changing a theme color updates everything that uses it; opacity is
// kept separately, so no extra "semi-transparent" colors are needed.
// ============================================================

import { mergePalettes } from './theme.js';
import { state } from './state.js';
import { isGradient, parseGradient, mapGradientColors } from './background.js';

/** Color properties of elements (shown with the color picker): what the element languages say (core/gl/elements.js). */
export { COLOR_PARAMS as COLOR_KEYS } from './gl/elements.js';
import { COLOR_PARAMS as COLOR_KEYS } from './gl/elements.js';

/** Palette used until a project defines its own. */
export const STARTER_PALETTE = [
    { name: 'primary', color: '#1d4ed8' },
    { name: 'secondary', color: '#0f766e' },
    { name: 'accent', color: '#f59e0b' },
    { name: 'dark', color: '#0f172a' },
    { name: 'muted', color: '#64748b' },
    { name: 'light', color: '#f1f5f9' },
];

export const COLOR_NAME_RE = /^[A-Za-z][\w-]*$/;

/** The project's theme colors: [{ name, color }] (p: the project; the open one by default): its own over its libraries' (core/theme.js). */
export function palette(p = state) {
    return mergePalettes(p.theme && p.theme.palette, p.palette) || STARTER_PALETTE;
}

/** Replaces the palette (the project then stores its own). */
export function setPalette(entries) {
    state.palette = entries.map(e => ({ name: e.name, color: e.color }));
}

/** { base, alpha } of a color value; alpha 0–100 (100 = opaque). */
export function parseColor(value) {
    const s = String(value ?? '').trim();
    const m = s.match(/^(.*?)\/(\d{1,3})$/);
    const base = (m ? m[1] : s) || '';
    const alpha = m ? Math.max(0, Math.min(100, Number(m[2]))) : 100;
    return { base, alpha };
}

/** Color value from base + alpha (no suffix when opaque). */
export function formatColor(base, alpha = 100) {
    if (!base || base === 'transparent' || base === 'none') return base || 'transparent';
    return alpha >= 100 ? base : `${base}/${Math.round(alpha)}`;
}

function hexToRgb(hex) {
    let h = hex.replace('#', '');
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
    return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
}

/** The hex color a base refers to (theme colors looked up), or null. */
export function baseToHex(base, p = state) {
    if (typeof base !== 'string') return null;
    if (base.startsWith('@')) {
        const entry = palette(p).find(c => c.name === base.slice(1));
        return entry ? entry.color : null;
    }
    return /^#[0-9a-fA-F]{3,6}$/.test(base) ? base : null;
}

/** CSS color for a color value (theme colors and opacity resolved). */
export function resolveColor(value, p = state) {
    if (value === undefined || value === null || value === '') return value;
    if (isGradient(value)) return mapGradientColors(value, c => resolveColor(c, p));
    const { base, alpha } = parseColor(value);
    if (base === 'transparent' || base === 'none') return base;
    if (!base.startsWith('@') && alpha >= 100) return base; // plain color (or other CSS)
    const hex = baseToHex(base, p);
    if (!hex) return base.startsWith('@') ? '#ff00ff' : base; // unknown theme color: visible
    if (alpha >= 100) return hex;
    const rgb = hexToRgb(hex);
    return rgb ? `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${(alpha / 100).toFixed(2)})` : hex;
}

/** Short human label: "accent · 40%", "#ff0000", "None". */
export function colorLabel(value) {
    const { base, alpha } = parseColor(value);
    if (!base || base === 'transparent' || base === 'none') return 'None';
    const name = base.startsWith('@') ? base.slice(1) : base.toLowerCase();
    return alpha < 100 ? `${name} · ${alpha}%` : name;
}

// ---------- Theme color references across the project ----------

/** Calls fn(obj, key) for every color property in the project. */
function forEachColorRef(fn) {
    const visitProps = (obj) => {
        if (!obj) return;
        COLOR_KEYS.forEach(k => { if (typeof obj[k] === 'string') fn(obj, k); });
    };
    const visitElements = (elements) => (elements || []).forEach(el => {
        visitProps(el);
        (el.overrides || []).forEach(o => visitProps(o.props));
        visitElements(el.children);
        visitElements(el.extras);
    });
    state.slides.forEach(s => visitElements(s.elements));
    Object.values(state.macros || {}).forEach(m => visitElements(m.children));
    Object.values(state.defaults || {}).forEach(visitProps);
    Object.values(state.styles || {}).forEach(byName => Object.values(byName || {}).forEach(visitProps));
}

/** The colours in a colour value: itself, or a gradient's stops. */
const colorsIn = (v) => (isGradient(v) ? (parseGradient(v)?.stops || []).map(st => st.color) : [v]);
/** The value with fn applied to each of its colours (a gradient's stops). */
function eachColor(v, fn) {
    if (!isGradient(v)) return fn(v);
    const changed = colorsIn(v).some(c => fn(c) !== c);
    return changed ? mapGradientColors(v, fn) : v; // untouched gradients keep their writing
}

/** How many color properties use theme color `name`. */
export function paletteUsage(name) {
    let n = 0;
    forEachColorRef((obj, k) => { if (colorsIn(obj[k]).some(c => parseColor(c).base === `@${name}`)) n++; });
    return n;
}

/** Renames a theme color and every reference to it. */
export function renamePaletteColor(oldName, newName) {
    setPalette(palette().map(p => (p.name === oldName ? { ...p, name: newName } : p)));
    forEachColorRef((obj, k) => {
        obj[k] = eachColor(obj[k], (c) => {
            const { base, alpha } = parseColor(c);
            return base === `@${oldName}` ? formatColor(`@${newName}`, alpha) : c;
        });
    });
}

/** Removes a theme color; uses of it keep its color as a specific value. */
export function removePaletteColor(name) {
    const entry = palette().find(p => p.name === name);
    setPalette(palette().filter(p => p.name !== name));
    if (!entry) return;
    forEachColorRef((obj, k) => {
        obj[k] = eachColor(obj[k], (c) => {
            const { base, alpha } = parseColor(c);
            return base === `@${name}` ? formatColor(entry.color, alpha) : c;
        });
    });
}
