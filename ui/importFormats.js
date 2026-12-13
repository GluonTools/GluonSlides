// ============================================================
// ui/importFormats.js — The formats a talk is imported from, in one table
// that the import dialog, the icons, the start screen and the palette read
// (the backend has the same table: backend/importers/formats.py; a test
// checks the two agree).
//   role: 'source' (a text the talk is written in: a zip can hold it),
//         'deck' (a presentation file), 'pdf' (the talk's compiled PDF, or a
//         talk on its own)
//   main: names the main file of a source project often has
//   equationPictures: its equations can come as pictures (read back to LaTeX)
//   cites: it cites with \cite already (no references looked for in its text)
// ============================================================

export const IMPORT_FORMATS = [
    { id: 'beamer', label: 'Beamer', ext: 'tex', role: 'source', main: ['main', 'slides', 'talk', 'presentation'], cites: true },
    { id: 'slidev', label: 'Slidev', ext: 'md', role: 'source', main: ['slides', 'presentation', 'index'], shown: 'slides.md' },
    { id: 'quarkdown', label: 'Quarkdown', ext: 'qd', role: 'source', main: ['main'] },
    { id: 'pptx', label: 'PowerPoint', ext: 'pptx', role: 'deck', equationPictures: true },
    { id: 'key', label: 'Keynote', ext: 'key', role: 'deck' },
    { id: 'pdf', label: 'PDF', ext: 'pdf', role: 'pdf', equationPictures: true },
];
/** A zipped source project (Overleaf's download, a zipped folder). */
export const ARCHIVE = { id: 'zip', label: 'Zip', ext: 'zip', role: 'archive' };

const ALL = [...IMPORT_FORMATS, ARCHIVE];
const BY_EXT = Object.fromEntries(ALL.map(f => [f.ext, f]));

export const fileName = (path) => String(path || '').split(/[/\\]/).filter(Boolean).pop() || '';
export const extOf = (path) => (fileName(path).match(/\.(\w+)$/) || [, ''])[1].toLowerCase();

/** The format of a file by its extension (null: a folder, another kind of file). */
export const formatOf = (path) => BY_EXT[extOf(path)] || null;

/** The format of a file as its id ('' when none). */
export const formatOfPath = (path) => formatOf(path)?.id || '';

/** A format by its id or extension. */
export const formatById = (idOrExt) => ALL.find(f => f.id === idOrExt) || BY_EXT[idOrExt] || null;

/** The extensions of a role ('source', 'deck', 'pdf', 'archive'). */
export const extsOf = (role) => ALL.filter(f => f.role === role).map(f => f.ext);

/** The file's name without a talk's extension. */
export const withoutExt = (name) => (formatOf(name) ? name.replace(/\.\w+$/, '') : name);

/** "Beamer, Slidev, … or PDF". */
export function formatLabels(joiner = ' or ') {
    const labels = IMPORT_FORMATS.map(f => f.label);
    return `${labels.slice(0, -1).join(', ')}${joiner}${labels[labels.length - 1]}`;
}
