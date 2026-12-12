// ============================================================
// core/background.js — A box's background: a colour or a gradient
// (bg:"linear-gradient(90deg, #e69138 0%, #990000 100%)"). Reads only
// its argument, so element drawings (*.render.js) may use it.
// ============================================================

/** A gradient as a box's bg (`linear-gradient(90deg, #e69138 0%, #990000 100%)`, also
 *  radial-gradient), with nothing in it that could end the CSS declaration. */
const GRADIENT_RE = /^(?:repeating-)?(?:linear|radial)-gradient\([-\w\s#.,%()]*\)$/i;
export const isGradient = (bg) => GRADIENT_RE.test(String(bg ?? '').trim());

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
