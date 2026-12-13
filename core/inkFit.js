// ============================================================
// core/inkFit.js — After importing a talk with its PDF: each text the
// importer found on the PDF's page carries `ink`, the box of its words
// there (slide pixels; backend/importers/groundtruth.py mark_ink). Here
// each such text is drawn offscreen as Gluon draws it, the box of its
// words measured, and the text moved so that the two coincide: by its
// left edge, centre or right edge as it is aligned, by its top, middle
// or bottom as it is anchored. A text that wraps onto more lines than
// the PDF's (a wider font here) is widened first. An equation read from
// a picture (`inkScale`, backend/importers/equations.py) is also sized to
// fill the picture's ink. Then `ink` goes.
// No padding is guessed: whatever the source program's insets, line
// spacing and side bearings were, the words end up where it put them.
// ============================================================

import { state } from './state.js';
import { buildStaticElement } from './render.js';

/** The box [x0, y0, x1, y1] of what a drawn element writes (its words, equations, pictures), relative to `origin`. */
function inkOf(node, origin) {
    let box = null;
    const add = (rc) => {
        if (rc.width < 0.5 || rc.height < 0.5) return;
        box = box ? [Math.min(box[0], rc.left), Math.min(box[1], rc.top), Math.max(box[2], rc.right), Math.max(box[3], rc.bottom)]
            : [rc.left, rc.top, rc.right, rc.bottom];
    };
    const range = document.createRange();
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
        if (!t.data.trim() || t.parentElement?.closest('.katex, .katex-display')) continue;
        range.selectNodeContents(t);
        for (const rc of range.getClientRects()) add(rc);
    }
    // equations by their rows (.base), not the display block around them, which is as wide as the box
    node.querySelectorAll('.katex-html .base, img').forEach(k => add(k.getBoundingClientRect()));
    if (!box) return null;
    const o = origin.getBoundingClientRect();
    return [box[0] - o.left, box[1] - o.top, box[2] - o.left, box[3] - o.top];
}

/** Draws `el` in `stage` and measures it. */
function measure(stage, el) {
    stage.replaceChildren(buildStaticElement(el, 'thumb-element'));
    return inkOf(stage.firstChild, stage);
}

/**
 * Moves the texts of `slides` that carry `ink` onto it; returns how many were moved.
 * Asynchronous: the fonts are loaded before anything is measured.
 */
export async function fitTextsToInk(slides, W = state.slideWidth, H = state.slideHeight) {
    const texts = [];
    for (const s of slides) for (const el of s.elements || []) if (Array.isArray(el.ink)) texts.push(el);
    if (!texts.length) return 0;
    const stage = document.createElement('div');
    stage.setAttribute('aria-hidden', 'true');
    stage.style.cssText = `position:fixed;left:0;top:0;width:${W}px;height:${H}px;visibility:hidden;pointer-events:none;overflow:hidden;contain:layout;`;
    document.body.appendChild(stage);
    let moved = 0;
    try {
        // every family the texts use, loaded before measuring (otherwise a fallback's metrics)
        stage.replaceChildren(...texts.map(el => buildStaticElement(el, 'thumb-element')));
        if (document.fonts) {
            // (fonts start loading at layout: asked for each family, then waited for)
            void stage.offsetHeight;
            const families = [...new Set(texts.map(el => el.fontFamily).filter(Boolean))];
            try {
                await Promise.all(families.map(f => document.fonts.load(`16px "${String(f).replace(/["\\]/g, '')}"`).catch(() => null)));
                await document.fonts.ready;
            } catch { /* measured with what there is */ }
        }
        for (const el of texts) {
            const [tx0, ty0, tx1, ty1] = el.ink;
            const scale = el.inkScale;
            delete el.ink;
            delete el.inkScale;
            let m = measure(stage, el);
            if (!m) continue;
            // an equation read from a picture: its size too, so that it fills the picture's ink (as large, not larger across)
            for (let i = 0; scale && i < 3; i++) {
                const r = Math.min((ty1 - ty0) / Math.max(1, m[3] - m[1]), (tx1 - tx0) / Math.max(1, m[2] - m[0]));
                if (!Number.isFinite(r) || Math.abs(r - 1) < 0.03) break;
                el.fontSize = Math.max(6, Math.round((Number(el.fontSize) || 24) * r * 10) / 10);
                m = measure(stage, el) || m;
            }
            // more lines here than there (the words wider here): widen, within the slide, until they fit
            const lineH = (Number(el.fontSize) || 24) * 1.2;
            for (let i = 0; i < 6 && m[3] - m[1] > (ty1 - ty0) + 0.6 * lineH; i++) {
                // first as wide as the words there, then a tenth more each time
                const want = i === 0 ? Math.max(el.width * 1.1, (tx1 - tx0) * 1.05 + 8) : el.width * 1.1 + 4;
                const wider = Math.min(W - Math.max(0, el.x), Math.round(want));
                if (wider <= el.width) break;
                if (el.textAlign === 'center') el.x = Math.round(el.x - (wider - el.width) / 2);
                else if (el.textAlign === 'right') el.x = Math.round(el.x - (wider - el.width));
                el.width = wider;
                m = measure(stage, el) || m;
            }
            const align = el.textAlign || 'left';
            const valign = el.verticalAlign || 'top';
            const dx = align === 'center' ? (tx0 + tx1) / 2 - (m[0] + m[2]) / 2 : align === 'right' ? tx1 - m[2] : tx0 - m[0];
            const dy = valign === 'center' ? (ty0 + ty1) / 2 - (m[1] + m[3]) / 2 : valign === 'bottom' ? ty1 - m[3] : ty0 - m[1];
            // far off: not the same words after all (a repeated phrase): leave it where the source put it
            if (Math.abs(dx) > 0.08 * W || Math.abs(dy) > 0.08 * H) continue;
            if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
            el.x = Math.round(el.x + dx);
            el.y = Math.round(el.y + dy);
            moved++;
        }
    } finally {
        stage.remove();
    }
    return moved;
}
