// ============================================================
// elements/text/text.render.js — Drawing a text: Markdown and maths in
// its font, aligned in its box. Only the render context (core/draw.js).
// ============================================================

import { applyAlignmentStyles, textMarks } from '../../core/draw.js';

function drawSafely(domEl, rx, text) {
    try {
        rx.markdown(domEl, text);
    } catch (e) {
        console.error('Text element render failed:', e);
        domEl.textContent = text; // graceful degradation
    }
}

export const TextRender = {
    className: 'element-text', // the box's class (text-styles.css)
    /** ctx.editing: being typed in on the canvas (the text is shown as written). */
    renderDom(domEl, el, { context, rx, editing = false }) {
        domEl.style.fontSize = `${el.fontSize}px`;
        domEl.style.fontFamily = rx.font(el.fontFamily);
        domEl.style.color = el.fontColor;
        Object.assign(domEl.style, textMarks(el)); // bold, italic, underline (its own or its style's)
        applyAlignmentStyles(domEl, el);

        if (context === 'thumb') {
            // Like the canvas: only the part of a long reference list that fits.
            drawSafely(domEl, rx, rx.pagedText(el).content);
            return;
        }
        if (editing) {
            domEl.contentEditable = 'true';
            // typed in with its look shown (editor-core/liveText.js keeps it): left as it is
            if (!domEl.dataset.live && domEl.innerText !== el.content) domEl.innerText = el.content;
            return;
        }
        domEl.contentEditable = 'false';
        // A reference list too long for the box: show the part that fits;
        // the rest continues on extra slides when presenting.
        const { content, more } = rx.pagedText(el);
        if (more) {
            domEl.dataset.bibMore = String(more);
            domEl.title = `The reference list continues on ${more} more slide${more > 1 ? 's' : ''} when presenting and exporting.`;
        } else {
            delete domEl.dataset.bibMore;
        }
        drawSafely(domEl, rx, content);
    },

    exportInner(el, { rx }) {
        return rx.markdownHtml(el.content);
    },
};
