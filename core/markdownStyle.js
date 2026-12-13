// ============================================================
// core/markdownStyle.js — Headings in Markdown (# and ## in a text):
// how big, times the text's font size, and their colour. As browsers
// draw them unless the project (or a library it imports) says otherwise:
//
//   .markdown h1:1.6 h2:1.3 h3:1.1 color:@primary
//   .style.text {h1} fontFamily:Montserrat fontColor:@primary bold:yes
//
// A text style named h1 … h6 is that heading's look (its settings on
// words: font, size, colour, highlight, bold, italic, underline), over
// the .markdown line's.
//
//   markdownStyle(p)   { h1, … h6, color }: a library's under the project's
//   markdownCss(p)     the CSS for it (the editor: syncMarkdownStyle; the exports)
// ============================================================

import { state } from './state.js';
import { resolveColor } from './colors.js';
import { getStyle } from './defaults.js';
import { textStyleCss } from './render.js';

/** What the browser draws by default (h1 2em, h2 1.5em): written for the panel's hints. */
export const BROWSER_HEADINGS = { h1: 2, h2: 1.5, h3: 1.17, h4: 1, h5: 0.83, h6: 0.67 };

const HOLDERS = ':is(.element-text, .element-columns, .element-table, .element-button)';

/** The project's heading settings, over its libraries'. */
export function markdownStyle(p = state) {
    return { ...((p.theme && p.theme.markdown) || {}), ...(p.markdown || {}) };
}

/** The CSS for them ('' when nothing is set). */
export function markdownCss(p = state) {
    const st = markdownStyle(p);
    const color = st.color ? resolveColor(st.color, p) || st.color : '';
    const rules = [];
    for (let i = 1; i <= 6; i++) {
        const k = `h${i}`;
        const decl = [st[k] > 0 ? `font-size:${st[k]}em` : '', color ? `color:${color}` : ''].filter(Boolean).join(';');
        if (decl) rules.push(`${HOLDERS} ${k}{${decl}}`);
        // the text style h1 … h6, over it
        const own = getStyle('text', k, p) ? textStyleCss(k, p) : '';
        if (own) rules.push(`${HOLDERS} ${k}{${own}}`);
    }
    return rules.join('\n');
}

/** The editor's copy of it, kept up to date (called on every redraw: cheap when unchanged). */
export function syncMarkdownStyle(p = state) {
    if (typeof document === 'undefined') return;
    const css = markdownCss(p);
    let node = document.getElementById('gl-markdown-style');
    if (!node) {
        node = document.createElement('style');
        node.id = 'gl-markdown-style';
        document.head.appendChild(node);
    }
    if (node.textContent !== css) node.textContent = css;
}
