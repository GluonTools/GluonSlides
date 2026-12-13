// ============================================================
// core/background.js — A box's background: a colour or a gradient
// (bg:"linear-gradient(90deg, #e69138 0%, #990000 100%)", its stops
// also theme colours: @accent, @accent/40). Reads only its arguments,
// so element drawings (*.render.js) may use it.
// ============================================================

/** A gradient as a box's bg (`linear-gradient(90deg, #e69138 0%, #990000 100%)`, also
 *  radial-gradient, theme colours as stops), with nothing in it that could end the CSS declaration. */
const GRADIENT_RE = /^(?:repeating-)?(?:linear|radial)-gradient\([-\w\s#@/.,%()]*\)$/i;
export const isGradient = (bg) => GRADIENT_RE.test(String(bg ?? '').trim()) && !/url\s*\(/i.test(String(bg));

/** Splits at the commas outside brackets ("a, rgb(1, 2, 3) 5%" → two parts). */
function splitTop(s) {
    const parts = [];
    let depth = 0, from = 0;
    for (let i = 0; i < s.length; i++) {
        if (s[i] === '(') depth++;
        else if (s[i] === ')') depth--;
        else if (s[i] === ',' && depth === 0) { parts.push(s.slice(from, i).trim()); from = i + 1; }
    }
    parts.push(s.slice(from).trim());
    return parts.filter(Boolean);
}

/**
 * A gradient as { kind: 'linear'|'radial', angle, stops: [{ color, at }] } (at 0–100, null
 * when the stop has no position); null when `bg` is not a gradient this can read.
 */
export function parseGradient(bg) {
    const s = String(bg ?? '').trim();
    if (!isGradient(s)) return null;
    const m = s.match(/^(linear|radial)-gradient\((.*)\)$/is);
    if (!m) return null;
    const parts = splitTop(m[2]);
    const kind = m[1].toLowerCase();
    let angle = 180;
    if (kind === 'linear' && /^-?[\d.]+deg$/i.test(parts[0] || '')) angle = parseFloat(parts.shift());
    else if (kind === 'linear' && /^to\s/i.test(parts[0] || '')) {
        const dir = parts.shift().toLowerCase().replace(/^to\s+/, '');
        angle = { top: 0, right: 90, bottom: 180, left: 270, 'top right': 45, 'right top': 45, 'bottom right': 135, 'right bottom': 135, 'bottom left': 225, 'left bottom': 225, 'top left': 315, 'left top': 315 }[dir.replace(/\s+/g, ' ')] ?? 180;
    } else if (kind === 'radial' && /^(circle|ellipse|closest|farthest|at\s)/i.test(parts[0] || '')) parts.shift();
    const stops = parts.map(p => {
        const sm = p.match(/^(.*?)(?:\s+(-?[\d.]+)%)?$/s);
        return { color: sm[1].trim(), at: sm[2] === undefined ? null : parseFloat(sm[2]) };
    }).filter(st => st.color);
    if (stops.length < 2) return null;
    // stops without a position spread evenly, as CSS does
    stops.forEach((st, i) => { if (st.at === null) st.at = Math.round((i / (stops.length - 1)) * 100); });
    return { kind, angle: ((angle % 360) + 360) % 360, stops };
}

/** The bg value of a gradient model. */
export function formatGradient(g) {
    const stops = [...g.stops].sort((a, b) => a.at - b.at).map(st => `${st.color} ${Math.round(st.at)}%`).join(', ');
    return g.kind === 'radial'
        ? `radial-gradient(circle, ${stops})`
        : `linear-gradient(${Math.round(g.angle)}deg, ${stops})`;
}

// A theme colour inside a gradient this can't read as stops (repeating-…, lengths in px): @accent, @accent/40
const THEME_REF_RE = /@[\w-]+(?:\/\d+)?/g;

/** The gradient with each stop's colour passed through fn (theme colours resolved, renamed…); one
 *  this can't read as stops (repeating-linear-gradient, stops in px) keeps its writing, its theme colours passed through fn. */
export function mapGradientColors(bg, fn) {
    const g = parseGradient(bg);
    if (!g) return isGradient(bg) ? String(bg).replace(THEME_REF_RE, ref => fn(ref)) : bg;
    return formatGradient({ ...g, stops: g.stops.map(st => ({ ...st, color: fn(st.color) })) });
}

/** The colours a gradient's stops name (for one this can't read as stops: its theme colours). */
export function gradientColors(bg) {
    const g = parseGradient(bg);
    return g ? g.stops.map(st => st.color) : (String(bg).match(THEME_REF_RE) || []);
}

/** The CSS declarations painting `bg` (a colour, or a gradient over nothing). */
export function bgCss(bg) {
    return isGradient(bg) ? `background-color:transparent;background-image:${String(bg).trim()};` : `background-color:${bg};`;
}

/** The same on a DOM node's style. */
export function setBg(node, bg) {
    if (isGradient(bg)) {
        node.style.backgroundColor = 'transparent';
        node.style.backgroundImage = String(bg).trim();
    } else {
        node.style.backgroundImage = '';
        node.style.backgroundColor = bg;
    }
}
