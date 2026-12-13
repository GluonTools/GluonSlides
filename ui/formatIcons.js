// ============================================================
// ui/formatIcons.js — A small badge for each kind of talk that can be
// imported (Beamer, Slidev, Quarkdown, PowerPoint, Keynote, PDF, a zip):
// a rounded square in the format's usual colour with its letter(s). Our own
// drawings, not the products' logos (those are their makers' trademarks).
//   formatIcon('pptx')            -> '<svg …>'   (by format or file extension)
//   formatOfPath('/a/talk.key')   -> 'key'
//   fillFormatIcons(root)         -> fills each <span data-format-icon="…">
// ============================================================

export const FORMATS = {
    beamer: { label: 'Beamer', letters: 'TeX', colour: '#138a36' },
    slidev: { label: 'Slidev', letters: 'S', colour: '#2b90b6' },
    quarkdown: { label: 'Quarkdown', letters: 'Q', colour: '#7c4dff' },
    pptx: { label: 'PowerPoint', letters: 'P', colour: '#c43e1c' },
    key: { label: 'Keynote', letters: 'K', colour: '#1a7ee6' },
    pdf: { label: 'PDF', letters: 'PDF', colour: '#d93025' },
    zip: { label: 'Zip', letters: 'ZIP', colour: '#6b7280' },
};

const BY_EXTENSION = { tex: 'beamer', md: 'slidev', qd: 'quarkdown', pptx: 'pptx', key: 'key', pdf: 'pdf', zip: 'zip' };

/** The format of a file by its extension ('' when none: a folder, another file). */
export function formatOfPath(path) {
    const ext = (String(path || '').split(/[/\\]/).pop().match(/\.(\w+)$/) || [, ''])[1].toLowerCase();
    return BY_EXTENSION[ext] || '';
}

/** The badge of a format (or an extension), as SVG markup; '' when unknown. */
export function formatIcon(format, size = 18) {
    const f = FORMATS[format] || FORMATS[BY_EXTENSION[format]];
    if (!f) return '';
    const fs = f.letters.length > 2 ? 8.6 : f.letters.length > 1 ? 10 : 14;
    return `<svg class="format-icon" width="${size}" height="${size}" viewBox="0 0 24 24" role="img" aria-label="${f.label}">`
        + `<rect x="1" y="1" width="22" height="22" rx="5" fill="${f.colour}"/>`
        + `<text x="12" y="12.5" fill="#fff" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="${fs}" `
        + `text-anchor="middle" dominant-baseline="central">${f.letters}</text></svg>`;
}

/** Fills each <span data-format-icon="pptx"> under `root` with its badge. */
export function fillFormatIcons(root = document) {
    root.querySelectorAll('[data-format-icon]').forEach(el => {
        if (!el.innerHTML) el.innerHTML = formatIcon(el.dataset.formatIcon, Number(el.dataset.size) || 18);
    });
}
