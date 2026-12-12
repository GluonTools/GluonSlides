// ============================================================
// export/pdf.js — PDF generation.
// Automatically saves the PDF directly inside the project folder.
// ============================================================

import { docCan } from '../core/gl/doctypes.js';
import {state, pyApi} from '../core/state.js';
import {exportElementMarkup, allPicturesRead} from '../core/render.js';
import {getExportHtmlString} from './html.js';
import {exportFontCss} from '../core/fonts.js';
import {visibleAtStep, slideStepCount} from '../core/steps.js';
import {expandSlides} from '../core/bibPages.js';
import {masterFor} from '../core/masters.js';
import {withSlideContext, invalidateNumbering} from '../core/fields.js';
import {slideSkipped} from '../core/versionTexts.js';

// ---------- Raster fallback helpers ----------

function arrayBufferToBase64(buffer) {
    let binary = '';
    const bytes = new Uint8Array(buffer);
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
}

let _embeddedKatexCssPromise = null;

function getEmbeddedKatexCss() {
    if (_embeddedKatexCssPromise) return _embeddedKatexCssPromise;
    _embeddedKatexCssPromise = (async () => {
        const base = 'https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/';
        let css = await (await fetch('libs/katex.min.css')).text();

        try {
            const ts = await (await fetch('text-styles.css')).text();
            css = ts + '\n' + css;
        } catch (e) { /* non-fatal */
        }

        const seen = new Map();
        for (const m of css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) {
            const raw = m[1];
            if (raw.startsWith('data:') || /^https?:/.test(raw)) seen.set(raw, raw);
            else seen.set(raw, base + raw.replace(/^\.\//, ''));
        }

        for (const [raw, abs] of seen) {
            try {
                const resp = await fetch(abs);
                if (!resp.ok) throw new Error(resp.status);
                const buf = await resp.arrayBuffer();
                const mime = abs.endsWith('.woff2') ? 'font/woff2'
                    : abs.endsWith('.woff') ? 'font/woff'
                        : abs.endsWith('.ttf') ? 'font/ttf'
                            : 'application/octet-stream';
                css = css.split(raw).join(`data:${mime};base64,${arrayBufferToBase64(buf)}`);
            } catch (e) {
                console.warn('Could not embed KaTeX font:', abs, e);
            }
        }
        return css;
    })();
    return _embeddedKatexCssPromise;
}

/** A slide at build step `step` (elements of later steps left out). */
function slideMarkupForPdf(s, step = Infinity) {
    const activeSlideBg = state.isDarkMode ? '#1e293b' : '#ffffff';
    const slideStyle = `width: ${state.slideWidth}px; height: ${state.slideHeight}px;`
        + `background: ${activeSlideBg}; position: relative;`
        + `box-shadow: 0 25px 50px rgba(0,0,0,0.5); border-radius: 4px; overflow: hidden;`;

    let markup = `<div class="slide" style="${slideStyle}">`;
    const master = masterFor(s);
    if (master) master.elements.forEach(el => { markup += exportElementMarkup(el); });
    s.elements.forEach(el => {
        if (visibleAtStep(el, step)) markup += exportElementMarkup(el);
    });
    markup += `</div>`;
    return markup;
}

function rasterizeSlide(markup, embeddedCss, scale) {
    return new Promise((resolve, reject) => {
        const slideXml = new DOMParser().parseFromString(
            `<div xmlns="http://www.w3.org/1999/xhtml">${markup}</div>`, 'text/xml');
        if (slideXml.querySelector('parsererror')) {
            reject(new Error('Slide markup not XML-clean; text may contain raw & or unclosed tags'));
            return;
        }

        const svgString =
            `<svg xmlns="http://www.w3.org/2000/svg" width="${state.slideWidth}" height="${state.slideHeight}">` +
            `<foreignObject width="100%" height="100%">` +
            `<div xmlns="http://www.w3.org/1999/xhtml" style="width:${state.slideWidth}px;height:${state.slideHeight}px;overflow:hidden;">` +
            `<style>${embeddedCss}</style>` +
            slideXml.documentElement.innerHTML +
            `</div></foreignObject></svg>`;

        const img = new Image();
        img.onload = () => {
            const canvas = document.createElement('canvas');
            canvas.width = state.slideWidth * scale;
            canvas.height = state.slideHeight * scale;
            const ctx = canvas.getContext('2d');
            ctx.scale(scale, scale);
            ctx.drawImage(img, 0, 0, state.slideWidth, state.slideHeight);
            resolve(canvas.toDataURL('image/jpeg', 0.95));
        };
        img.onerror = () => reject(new Error('Failed to rasterize slide'));
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgString);
    });
}

// ---------- Orchestration ----------

async function exportAsRasterPdf(projectFolder, pdfFilename) {
    const api = pyApi();
    await allPicturesRead(); // read in the background after opening: all drawn (core/render.js)
    // Slides are drawn as SVG images, which cannot use the page's fonts:
    // embed the math fonts and the project's text fonts.
    const embeddedCss = `${await getEmbeddedKatexCss()}\n${await exportFontCss()}`;
    await document.fonts.ready;

    // Like the vector PDF: continuation pages of long reference lists,
    // and one page per build step.
    const imageDataList = [];
    invalidateNumbering();
    // slides skipped in the version shown (hidden:yes) left out, as in the vector PDF
    const pages = expandSlides().filter(pg => !slideSkipped(pg.slide));
    for (let i = 0; i < pages.length; i++) {
        const { slide, source } = pages[i];
        const ctx = { source, number: i + 1, total: pages.length };
        for (let step = 1; step <= slideStepCount(slide); step++) {
            const markup = withSlideContext(ctx, () => slideMarkupForPdf(slide, step));
            imageDataList.push(await rasterizeSlide(markup, embeddedCss, 2));
        }
    }

    return api.save_direct_pdf_from_images(projectFolder, pdfFilename, imageDataList);
}

/** The PDF's name: the .gl file's (method.gl -> method.pdf), else the project's. */
/** The PDF's name: the .gl's (talk.pdf); `suffix`: a version's (talk.fr.pdf). */
export function pdfFileName(suffix = '') {
    const file = String(state.projectPath || '').split(/[/\\]/).pop();
    const end = suffix ? `.${suffix}.pdf` : '.pdf';
    if (/\.gl$/i.test(file)) return file.replace(/\.gl$/i, end);
    return `${(state.projectName || 'presentation').replace(/[\s\\/:*?"<>|]+/g, '_')}${end}`;
}

/**
 * The open project as a PDF next to its .gl: printed from its export
 * (slides: a page per build step; a page: A4 sheets, types/page/sheets.js), the exported
 * .html left as it is. Without a browser to print with: pictures of the
 * slides. A site has no PDF (its pages each have theirs).
 */
export async function exportProjectPdf({ fileName = null } = {}) {
    const api = pyApi();
    if (!state.projectFolder) {
        return {ok: false, error: 'Please create or open a project folder first before exporting.'};
    }
    if (!docCan(state.docType, 'pdf')) return {ok: false, error: `A ${state.docType} has no PDF: export each of its files.`};
    const pdfName = fileName || pdfFileName();

    // 1. Vector PDF via headless Chromium, printed from the export
    const vec = await api.print_html_text_to_pdf(state.projectFolder, pdfName, await getExportHtmlString({ versions: 'shown' }), 5000); // in the version shown (one value each)
    if (vec && vec.success) {
        return {ok: true, pdfPath: vec.path};
    }
    console.warn('Vector PDF unavailable, falling back to raster engine:', vec && vec.error);

    // 2. Raster fallback in the project folder
    try {
        const rasterRes = await exportAsRasterPdf(state.projectFolder, pdfName);
        if (rasterRes.success) {
            return {ok: true, pdfPath: rasterRes.path};
        }
        return {ok: false, error: `Raster PDF export failed: ${rasterRes.error}`};
    } catch (err) {
        return {ok: false, error: `PDF Export error: ${err.message}`};
    }
}
