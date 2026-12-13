// ============================================================
// core/fonts.js — Fonts for text elements.
//
//   Generic      sans-serif, serif, monospace (the reader's defaults)
//   Built-in     open fonts shipped in libs/fonts (dependencies.yaml)
//   Project      font files in <project>/fonts/ (travel with the project)
//   This computer  installed fonts (listed by the Python side)
//
// Built-in and project fonts are registered with @font-face; exports
// embed every non-generic font the project uses, so the HTML/PDF look
// the same on any computer.
// ============================================================

import { state, pyApi } from './state.js';
import { inlineFamilies } from './inlineCalls.js';

const FONT_DIR = 'libs/fonts';

export const GENERIC_FONTS = [
    { family: 'sans-serif', label: 'Sans-serif (default)' },
    { family: 'serif', label: 'Serif (default)' },
    { family: 'monospace', label: 'Monospace (default)' },
];

// id = Fontsource file prefix; italic: whether italic files exist.
export const BUILTIN_FONTS = [
    { family: 'Inter', id: 'inter', category: 'sans-serif' },
    { family: 'Roboto', id: 'roboto', category: 'sans-serif' },
    { family: 'Lato', id: 'lato', category: 'sans-serif' },
    { family: 'Open Sans', id: 'open-sans', category: 'sans-serif' },
    { family: 'Source Sans 3', id: 'source-sans-3', category: 'sans-serif' },
    { family: 'Montserrat', id: 'montserrat', category: 'sans-serif' },
    { family: 'Merriweather', id: 'merriweather', category: 'serif' },
    { family: 'Source Serif 4', id: 'source-serif-4', category: 'serif' },
    { family: 'EB Garamond', id: 'eb-garamond', category: 'serif' },
    { family: 'Playfair Display', id: 'playfair-display', category: 'serif' },
    { family: 'Computer Modern', id: 'katex-main', category: 'serif' },
    { family: 'Fira Code', id: 'fira-code', category: 'monospace', italic: false },
    { family: 'JetBrains Mono', id: 'jetbrains-mono', category: 'monospace' },
];

const GENERIC = new Set(GENERIC_FONTS.map(f => f.family));
let projectFaces = [];     // [{ family, weight, style, data_uri, file, license }]
let systemFamilies = null; // [family] once loaded
const systemLicenses = new Map(); // family -> licence info (cache)

const BUNDLED_LICENSE = {
    name: 'Open licence (SIL OFL / Apache), bundled with GluonSlides',
    url: 'https://openfontlicense.org',
    open: true,
    embeddable: true,
};

/**
 * Licence of a font: { name, url, open, embeddable, source } or null
 * for the generic defaults. Fonts from this computer are looked up by
 * the Python side (cached).
 */
export async function fontLicense(family, p = state) {
    if (!family || GENERIC.has(family)) return null;
    if (BUILTIN_FONTS.some(f => f.family === family)) return { ...BUNDLED_LICENSE, source: 'built-in' };
    const face = facesOf(p).find(f => f.family === family);
    if (face) return { ...(face.license || {}), source: 'project' };
    if (systemLicenses.has(family)) return systemLicenses.get(family);
    const api = pyApi();
    let info = { name: '', url: '', open: false, embeddable: true, source: 'system', unknown: true };
    if (api && typeof api.system_font_license === 'function') {
        try {
            const res = await api.system_font_license(family);
            if (res && res.success) info = { ...res.license, source: 'system' };
        } catch (e) {
            // keep "unknown"
        }
    }
    systemLicenses.set(family, info);
    return info;
}

// What the last export embedded (see fontExportReport).
let exportReport = { skipped: [], notOpen: [] };

/** Files of a built-in font: [{ weight, style, url }]. */
function builtinFaces(font) {
    if (font.id === 'katex-main') {
        return [
            { weight: 400, style: 'normal', url: `${FONT_DIR}/KaTeX_Main-Regular.woff2` },
            { weight: 400, style: 'italic', url: `${FONT_DIR}/KaTeX_Main-Italic.woff2` },
            { weight: 700, style: 'normal', url: `${FONT_DIR}/KaTeX_Main-Bold.woff2` },
            { weight: 700, style: 'italic', url: `${FONT_DIR}/KaTeX_Main-BoldItalic.woff2` },
        ];
    }
    const styles = font.italic === false ? ['normal'] : ['normal', 'italic'];
    return [400, 700].flatMap(weight => styles.map(style => ({
        weight, style, url: `${FONT_DIR}/${font.id}-latin-${weight}-${style}.woff2`,
    })));
}

function fontFaceRule(family, { weight, style, url }) {
    const name = family.replace(/["\\]/g, '');
    return `@font-face { font-family: "${name}"; src: url("${url}"); font-weight: ${weight}; font-style: ${style}; font-display: swap; }`;
}

function projectFamilies() {
    return [...new Set(projectFaces.map(f => f.family))].sort((a, b) => a.localeCompare(b));
}

/** A project's own fonts: the open one's are loaded already; another's are given with it (p.fontFaces, core/project.js). */
const facesOf = (p) => (p === state ? projectFaces : (p.fontFaces || []));

/** (Re)registers built-in and project fonts with the page (another project's: `p`, for a compile). */
export function installFontFaces(p = state) {
    installFaces(facesOf(p));
}

function installFaces(faces) {
    let tag = document.getElementById('gl-font-faces');
    if (!tag) {
        tag = document.createElement('style');
        tag.id = 'gl-font-faces';
        document.head.appendChild(tag);
    }
    tag.textContent = [
        ...BUILTIN_FONTS.flatMap(f => builtinFaces(f).map(face => fontFaceRule(f.family, face))),
        ...faces.map(f => fontFaceRule(f.family, { weight: f.weight, style: f.style, url: f.data_uri })),
    ].join('\n');
}

/**
 * CSS font-family value for a chosen font: the quoted name plus a
 * fallback of the same kind (used on the canvas and in exports).
 */
export function fontStack(family) {
    const name = String(family || 'sans-serif').trim();
    if (GENERIC.has(name)) return name;
    const builtin = BUILTIN_FONTS.find(f => f.family === name);
    // a font not on this computer: the generic its name suggests (PT Serif, Times New Roman → serif)
    const guess = /mono|code|courier|consol/i.test(name) ? 'monospace'
        : /sans|grotesk|gothic/i.test(name) ? 'sans-serif'
            : /serif|roman|times|garamond|georgia|baskerville|palatino|book|minion|cambria|modern|caslon|bodoni|didot/i.test(name) ? 'serif' : 'sans-serif';
    const fallback = builtin ? builtin.category : guess;
    return `"${name.replace(/["\\;{}<>]/g, '')}", ${fallback}`;
}

/** Font choices for the dropdown: [{ label, fonts: [{ family, label }] }]. */
export function fontGroups() {
    const groups = [
        { label: 'Default', fonts: GENERIC_FONTS },
        { label: 'Built-in', fonts: BUILTIN_FONTS.map(f => ({ family: f.family, label: f.family })) },
    ];
    const project = projectFamilies();
    if (project.length) groups.push({ label: 'Project fonts', fonts: project.map(f => ({ family: f, label: f })) });
    if (systemFamilies && systemFamilies.length) {
        groups.push({ label: 'This computer', fonts: systemFamilies.map(f => ({ family: f, label: f })) });
    }
    return groups;
}

export function systemFontsLoaded() {
    return systemFamilies !== null;
}

/** The font files of a project's fonts/ folder ([{ family, weight, style, data_uri, file, license }]). */
export async function projectFontFiles(folder) {
    const api = pyApi();
    if (!api || !folder || typeof api.list_project_fonts !== 'function') return [];
    try {
        const res = await api.list_project_fonts(folder);
        return res && res.success ? res.fonts || [] : [];
    } catch (e) {
        console.warn('Could not load project fonts:', e);
        return [];
    }
}

/** Loads <project>/fonts/ (call when a project opens or fonts are added). */
export async function loadProjectFonts() {
    projectFaces = [];
    projectFaces = await projectFontFiles(state.projectFolder);
    installFontFaces();
}

/** Asks for font files and copies them into <project>/fonts/. */
export async function importProjectFonts() {
    const api = pyApi();
    if (!api || !state.projectFolder) return { success: false, error: 'Open a project first.' };
    const res = await api.import_font_files(state.projectFolder);
    if (res && res.success) {
        projectFaces = res.fonts || [];
        installFontFaces();
    }
    return res || { success: false, error: 'Import failed' };
}

/** Lists fonts installed on this computer (once). */
export async function loadSystemFonts() {
    const api = pyApi();
    if (!api || typeof api.list_system_fonts !== 'function') {
        systemFamilies = [];
        return systemFamilies;
    }
    try {
        const res = await api.list_system_fonts();
        systemFamilies = res && res.success ? res.families : [];
    } catch (e) {
        systemFamilies = [];
    }
    return systemFamilies;
}

// ---------- Export ----------

/** Every font family used by text in the project (slides and macros). */
/** An element's own strings that may hold words (content, cells, labels…), not its children's. */
function wordsOf(el) {
    const out = [];
    const walk = (v, depth) => {
        if (typeof v === 'string') { if (v.includes('fontFamily:')) out.push(v); }
        else if (depth < 4 && v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => { if (k !== 'children' && k !== 'extras') walk(x, depth + 1); });
    };
    walk(el, 0);
    return out;
}

function usedFamilies(p) {
    const used = new Set();
    const visit = (elements) => (elements || []).forEach(el => {
        if (el.fontFamily) used.add(String(el.fontFamily));
        // fonts named on words: .style fontFamily:… {…} (core/inlineCalls.js)
        wordsOf(el).forEach(t => inlineFamilies(t).forEach(f => used.add(String(f))));
        visit(el.children);
        visit(el.extras);
        (el.overrides || []).forEach(o => { if (o.props && o.props.fontFamily) used.add(String(o.props.fontFamily)); });
    });
    (p.slides || []).forEach(s => visit(s.elements));
    Object.values(p.macros || {}).forEach(m => visit(m.children));
    // Text that inherits the project's default font uses it too.
    // (and the libraries' theme: core/theme.js)
    [p, p.theme || {}].forEach(src => {
        const projectFont = src.defaults && src.defaults.text && src.defaults.text.fontFamily;
        if (projectFont) used.add(String(projectFont));
        Object.values((src.styles && src.styles.text) || {}).forEach(st => { if (st.fontFamily) used.add(String(st.fontFamily)); });
        // and the fonts named in its functions' bodies (.function: core/inlineCalls.js)
        Object.values(src.functions || {}).forEach(fn => inlineFamilies(fn.body).forEach(f => used.add(String(f))));
    });
    return [...used].filter(f => !GENERIC.has(f));
}

async function urlToDataUri(url) {
    const blob = await (await fetch(url)).blob();
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).replace(/^data:[^;]*;/, 'data:font/woff2;'));
        reader.onerror = reject;
        reader.readAsDataURL(blob);
    });
}

/**
 * @font-face rules, with the font files embedded as data URIs, for the
 * fonts the project uses — so exported HTML/PDF need no installed fonts.
 */
export async function exportFontCss(p = state) {
    const rules = [];
    const ownFaces = facesOf(p);
    const api = pyApi();
    exportReport = { skipped: [], notOpen: [] };
    for (const family of usedFamilies(p)) {
        // Never embed a font whose licence forbids it; note non-open ones.
        const license = await fontLicense(family, p);
        if (license && license.embeddable === false) {
            exportReport.skipped.push(family);
            continue;
        }
        if (license && !license.open) exportReport.notOpen.push(family);
        const builtin = BUILTIN_FONTS.find(f => f.family === family);
        try {
            if (builtin) {
                for (const face of builtinFaces(builtin)) {
                    rules.push(fontFaceRule(family, { ...face, url: await urlToDataUri(face.url) }));
                }
                continue;
            }
            const embeddable = (f) => !(f.license && f.license.embeddable === false);
            const faces = ownFaces.filter(f => f.family === family);
            if (faces.length) {
                faces.filter(embeddable).forEach(f => rules.push(fontFaceRule(family, { weight: f.weight, style: f.style, url: f.data_uri })));
                continue;
            }
            if (api && typeof api.system_font_faces === 'function') {
                const res = await api.system_font_faces(family);
                (res && res.success ? res.fonts : []).filter(embeddable).forEach(f =>
                    rules.push(fontFaceRule(family, { weight: f.weight, style: f.style, url: f.data_uri })));
            }
        } catch (e) {
            console.warn(`Could not embed font ${family}:`, e);
        }
    }
    return rules.join('\n');
}

/**
 * After an export: fonts left out because their licence forbids
 * embedding, and embedded fonts without a recognised open licence.
 */
export function fontExportReport() {
    return exportReport;
}

/** The fonts the project uses that are installed on this computer only (not built in, not in its fonts/): another computer may lack them. */
export function computerFonts(p = state) {
    const own = new Set(facesOf(p).map(f => f.family));
    return usedFamilies(p).filter(f => !BUILTIN_FONTS.some(b => b.family === f) && !own.has(f));
}

/** Text for an export warning, or '' when every font is fine. */
export function fontExportWarning() {
    const { skipped, notOpen } = exportReport;
    const parts = [];
    if (skipped.length) {
        parts.push(`Not embedded — the licence forbids it, viewers will see a fallback font: ${skipped.join(', ')}.`);
    }
    if (notOpen.length) {
        parts.push(`Embedded without a recognised open licence (check you may share them): ${notOpen.join(', ')}.`);
    }
    return parts.join('\n\n');
}

// Built-in fonts are available from the start (no project yet: state may not exist while modules load).
installFaces([]);
