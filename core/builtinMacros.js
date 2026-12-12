// ============================================================
// core/builtinMacros.js — Macros that come with the app: in every
// project's Macros menu, never written to the project's files.
//
//   powered-by    "Powered by", then the GluonSlides icon and its name,
//                 a link to the project's repository; the light or dark
//                 drawing chosen by the background behind it (tone)
//
// A project (or a library it imports) defining a macro of the same name
// uses its own. Their images are gluon:<name> (core/builtinAssets.js,
// made by packaging/make_builtin_assets.py): builtinImage gives them.
// ============================================================

import { parseGlLibrary } from './gl/glformat.js';
import { BUILTIN_ASSETS } from './builtinAssets.js';

export const BUILTIN_SOURCE = 'builtin';
export const REPOSITORY_URL = 'https://github.com/agussomacal/GluonSlides';
/** "Powered by", in the languages it is said in (the macro's text, a page's footnote). */
const POWERED_BY = { fr: 'Propulsé par', es: 'Hecho con' };

// The definitions, in the language (core/macros.js). Instances get `instance`'s parameters when placed.
const DEFINITIONS = [
    {
        instance: { link: REPOSITORY_URL },
        gl: `.define {powered-by} width:520 height:262
	.text name:label x:0 y:0 width:520 height:48 fontSize:30 fontColor:#8A93A3 textAlign:center verticalAlign:center bg:transparent borderWidth:0
		Powered by
${Object.entries(POWERED_BY).map(([lang, words]) => `\t\t::lang:${lang}\n\t\t\t${words}\n`).join('')}	.figure name:icon x:0 y:62 width:200 height:200 filePath:gluon:icon fileDark:gluon:icon-dark bg:transparent borderWidth:0 borderStyle:none
	.figure name:name x:212 y:62 width:308 height:200 filePath:gluon:wordmark fileDark:gluon:wordmark-dark bg:transparent borderWidth:0 borderStyle:none
`,
    },
];

let parsed = null;

/** name -> { name, width, height, children, source: 'builtin', instance } */
function builtins() {
    if (parsed) return parsed;
    parsed = {};
    for (const d of DEFINITIONS) {
        const lib = parseGlLibrary(d.gl, BUILTIN_SOURCE);
        for (const m of lib.macros) parsed[m.name] = { ...m, source: BUILTIN_SOURCE, instance: { ...(d.instance || {}) } };
    }
    return parsed;
}

/**
 * A new instance of built-in macro `name` (its size, its link…), centred on
 * a `w` × `h` slide: a new presentation's second slide (types/slides/lang.js).
 */
export function builtinInstance(name, w, h) {
    const m = builtinMacro(name);
    if (!m) return null;
    return { type: 'macro', ref: name, x: Math.round((w - m.width) / 2), y: Math.round((h - m.height) / 2), width: m.width, height: m.height, overrides: [], extras: [], ...(m.instance || {}) };
}

/** The built-in macro `name`, or null. */
export function builtinMacro(name) {
    return builtins()[name] || null;
}

export function builtinMacroNames() {
    return Object.keys(builtins());
}

/** A built-in image (gluon:<name>) as a data URI; '' for any other path. */
export function builtinImage(path) {
    const m = /^gluon:([\w-]+)$/.exec(String(path || ''));
    return (m && BUILTIN_ASSETS[m[1]]) || '';
}

export const isBuiltinImage = (path) => /^gluon:/.test(String(path || ''));

/**
 * A page's footnote (types/page/export.js, a site's pages): "Powered by", the
 * icon and the name, small and grey, linked to the repository; the white-ink
 * drawings on a dark page. "Powered by" in the reader's language
 * (data-gl-tr, export/versions.js).
 */
export function poweredByFooter({ dark = false } = {}) {
    const icon = BUILTIN_ASSETS[dark ? 'icon-small-dark' : 'icon-small'];
    const name = BUILTIN_ASSETS[dark ? 'wordmark-dark' : 'wordmark'];
    const tr = JSON.stringify(POWERED_BY).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
    return `<footer class="gl-powered-by"><a href="${REPOSITORY_URL}" target="_blank" rel="noopener" title="GluonSlides">`
        + `<span data-gl-tr="${tr}">Powered by</span><img src="${icon}" alt="" height="28"><img src="${name}" alt="GluonSlides" height="28"></a></footer>`;
}

/** The footnote's style (grey: read on a light or a dark page). */
export const POWERED_BY_CSS = `.gl-powered-by { display: flex; justify-content: center; padding: 28px 20px 36px; }
            .gl-powered-by a { display: inline-flex; align-items: center; gap: 8px; color: #8A93A3; font: 13px/1 system-ui, sans-serif; text-decoration: none; opacity: 0.85; }
            .gl-powered-by a:hover { opacity: 1; }
            .gl-powered-by span { margin-right: 2px; }
            @media print { .gl-powered-by { display: none; } }`;
