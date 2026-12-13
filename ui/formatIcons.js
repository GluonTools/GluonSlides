// ============================================================
// ui/formatIcons.js — An icon for each kind of talk that can be imported
// (Beamer, Slidev, Quarkdown, PowerPoint, Keynote, PDF, a zip). Our own
// drawings, made to be recognised next to the originals (their colours, what
// they show: a slide with a chart, a lectern…), not copies of the products'
// logos, which are their makers' trademarks.
// The formats themselves: ui/importFormats.js.
//   formatIcon('pptx')            -> '<svg …>'   (by format or file extension)
//   fillFormatIcons(root)         -> fills each <span data-format-icon="…">,
//                                    each [data-format-strip] (every format's icon)
//                                    and each [data-format-list] (icons and names)
// ============================================================

import { IMPORT_FORMATS, formatById, formatLabels } from './importFormats.js';

let uid = 0; // gradients need ids of their own on the page

const DRAW = {
    // TeX: a document with its label, on a dark disc
    beamer: () => `<circle cx="12" cy="12" r="11" fill="#3f4652"/>
        <path d="M8 5.5h6l3 3v10H8z" fill="none" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/>
        <path d="M14 5.5v3h3" fill="none" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/>
        <rect x="4.5" y="11" width="11" height="5" rx="2.5" fill="#fff"/>
        <text x="10" y="13.6" fill="#3f4652" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="4.2" text-anchor="middle" dominant-baseline="central">TEX</text>`,
    // Slidev: a disc and a play triangle over a square, in teal and yellow
    slidev: (id) => `<defs><linearGradient id="${id}a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3ab9d5"/><stop offset="1" stop-color="#2b7fa8"/></linearGradient>
        <linearGradient id="${id}b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7fe3cf"/><stop offset="1" stop-color="#3fb4c1"/></linearGradient></defs>
        <rect x="7" y="7" width="15" height="15" rx="3.5" fill="url(#${id}a)"/>
        <circle cx="10" cy="10" r="8" fill="url(#${id}b)"/>
        <path d="M14.2 13.2l6.3 2.6-5.4 4.1z" fill="#fbbf24" stroke="#fbbf24" stroke-width="1.2" stroke-linejoin="round"/>`,
    // Quarkdown: a drawn circle with a sweeping arrow and three dots
    quarkdown: () => `<circle cx="12" cy="12" r="11" fill="#fff"/>
        <path d="M17.6 7.2A7.6 7.6 0 1 1 6.3 7.1" fill="none" stroke="#1f1f1f" stroke-width="1.6" stroke-linecap="round"/>
        <path d="M8.6 4.6c3.4 1.4 6 4.7 6.8 9.6" fill="none" stroke="#1f1f1f" stroke-width="1.6" stroke-linecap="round"/>
        <path d="M13 12.2l2.5 2.4 1.6-3" fill="none" stroke="#1f1f1f" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="7.6" cy="10.4" r="1" fill="#1f1f1f"/><circle cx="8.6" cy="13" r="1" fill="#1f1f1f"/><circle cx="10.4" cy="15.2" r="1" fill="#1f1f1f"/>`,
    // PowerPoint-like: an orange slide card, a P, a pie chart and lines
    pptx: () => `<rect x="2" y="3" width="20" height="18" rx="2.5" fill="#d35230"/>
        <rect x="11.5" y="5.5" width="8.5" height="13" rx="1" fill="#fff"/>
        <path d="M15.8 8v3h3a3 3 0 1 1-3-3z" fill="#d35230"/><path d="M16.4 7.4a3 3 0 0 1 3 3h-3z" fill="#d35230"/>
        <rect x="13" y="14.2" width="5.5" height="1.1" fill="#d35230"/><rect x="13" y="16.2" width="5.5" height="1.1" fill="#d35230"/>
        <text x="7" y="12.4" fill="#fff" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="10" text-anchor="middle" dominant-baseline="central">P</text>`,
    // Keynote-like: a lectern with its microphone, on a blue square
    key: (id) => `<defs><linearGradient id="${id}a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5ac8fa"/><stop offset="1" stop-color="#1a6cf0"/></linearGradient></defs>
        <rect x="1.5" y="1.5" width="21" height="21" rx="5" fill="url(#${id}a)"/>
        <path d="M7 9.5h10l.8 3.6H6.2z" fill="#fff"/><rect x="5.6" y="13.1" width="12.8" height="1" rx=".4" fill="#fff"/>
        <path d="M8.2 9.5V7.4h2.6" fill="none" stroke="#fff" stroke-width=".8" stroke-linecap="round"/><rect x="10.6" y="6.7" width="2.2" height="1.3" rx=".6" fill="#fff"/>
        <rect x="11.5" y="14" width="1" height="4.4" fill="#fff"/><rect x="9.4" y="18.2" width="5.2" height=".9" rx=".45" fill="#fff"/>`,
    // PDF: a red page with its folded corner, two lines and its name
    pdf: () => `<path d="M5 2h10l5 5v14.2a.8.8 0 0 1-.8.8H5.8a.8.8 0 0 1-.8-.8z" fill="#d81e1e"/>
        <path d="M15 2l5 5h-4.2a.8.8 0 0 1-.8-.8z" fill="#f06a62"/>
        <rect x="8" y="9.2" width="8" height="1.2" fill="#fff"/><rect x="8" y="11.6" width="8" height="1.2" fill="#fff"/>
        <text x="12" y="17.2" fill="#fff" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="5.2" text-anchor="middle" dominant-baseline="central">PDF</text>`,
    // a zip: a grey page with a zipper
    zip: () => `<path d="M5 2h10l5 5v14.2a.8.8 0 0 1-.8.8H5.8a.8.8 0 0 1-.8-.8z" fill="#6b7280"/>
        <path d="M15 2l5 5h-4.2a.8.8 0 0 1-.8-.8z" fill="#9ca3af"/>
        <path d="M11 3h2M12 5h2M11 7h2M12 9h2M11 11h2" stroke="#fff" stroke-width="1.2"/><rect x="10.6" y="12.5" width="2.8" height="3.6" rx=".8" fill="#fff"/>`,
};

/** The icon of a format (by its id or extension), as SVG markup; '' when unknown. */
export function formatIcon(format, size = 18) {
    const f = formatById(format);
    if (!f || !DRAW[f.id]) return '';
    return `<svg class="format-icon" width="${size}" height="${size}" viewBox="0 0 24 24" role="img" aria-label="${f.label}">`
        + `${DRAW[f.id](`fmt${++uid}`)}</svg>`;
}

const slot = (f, size) => `<span class="format-icon-slot">${formatIcon(f.id, size)}</span>`;

/** Fills, under `root`: each <span data-format-icon="pptx"> with its icon; each [data-format-strip]
 *  with every format's icon (its title naming them); each [data-format-list] with icons and names. */
export function fillFormatIcons(root = document) {
    root.querySelectorAll('[data-format-icon]').forEach(el => {
        if (!el.innerHTML) el.innerHTML = formatIcon(el.dataset.formatIcon, Number(el.dataset.size) || 18);
    });
    root.querySelectorAll('[data-format-strip]').forEach(el => {
        if (el.innerHTML) return;
        el.innerHTML = IMPORT_FORMATS.map(f => slot(f, Number(el.dataset.formatStrip) || 18)).join('');
        el.closest('[title]')?.setAttribute('title', formatLabels());
    });
    root.querySelectorAll('[data-format-list]').forEach(el => {
        if (el.innerHTML) return;
        const items = IMPORT_FORMATS.map(f => `${slot(f, 18)} ${f.label === f.ext.toUpperCase() ? '' : `${f.label} `}<strong>${f.shown || `.${f.ext}`}</strong>`);
        el.innerHTML = `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}: each becomes a new GluonSlides project.`;
    });
}
