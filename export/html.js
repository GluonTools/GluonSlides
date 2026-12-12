// ============================================================
// export/html.js — A file exported as HTML: what every document type
// shares (the math's CSS and fonts, the text styles, the project's
// fonts, the versions' menu, the live script for sliders and plots),
// then the type's own (export/doctypes.js: types/slides/export.js the
// deck, types/page/export.js the long page). The output is also the
// print source for the vector PDF (headless Chromium) and what the
// in-app Present mode and Preview show.
// ============================================================

import { markdownCss } from '../core/markdownStyle.js';
import { updateAllConnectors } from '../core/connectors.js';
import { state } from '../core/state.js';
import { allPicturesRead } from '../core/render.js';
import { exportFontCss } from '../core/fonts.js';
import { startingVariables } from '../core/variables.js';
import { palette, resolveColor, COLOR_KEYS } from '../core/colors.js';
import { docExport } from './doctypes.js';
import { exportedValues, combos, versionsMenu, VERSIONS_CSS } from './versions.js';
import { declaredVersions } from '../core/gl/versions.js';

const KATEX_CDN = 'https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/';

async function fetchText(url, what) {
    try {
        return await (await fetch(url)).text();
    } catch (e) {
        console.warn(`Could not load ${what} for export:`, e);
        return '';
    }
}

/**
 * KaTeX's fonts the app ships (libs/fonts) embedded in the CSS as data,
 * so math looks right in an exported file opened offline; the others
 * stay links. Cached: they don't change.
 */
let katexFontCache = null;
async function embedKatexFonts(css) {
    if (!katexFontCache) {
        katexFontCache = {};
        const names = [...new Set(css.match(/KaTeX_[A-Za-z0-9-]+\.woff2/g) || [])];
        await Promise.all(names.map(async (name) => {
            try {
                const res = await fetch(`libs/fonts/${name}`);
                if (!res.ok) return;
                const bytes = new Uint8Array(await res.arrayBuffer());
                let bin = '';
                for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
                katexFontCache[name] = `data:font/woff2;base64,${btoa(bin)}`;
            } catch (e) { /* stays a link */ }
        }));
    }
    return css.replace(/url\((["']?)fonts\/(KaTeX_[A-Za-z0-9-]+\.woff2)\1\)/g,
        (m, q, name) => (katexFontCache[name] ? `url(${katexFontCache[name]})` : m));
}

/** What an exported page runs, in this order: the engine, then the elements' live parts. */
export const LIVE_FILES = [
    ['core/liveEngine.js', 'the live engine'],
    ['core/connectors.live.js', 'the lines attached to shapes'],
    ['elements/colorkey/colorkey.live.js', 'the colour keys'],
    ['elements/plot/plot.live.js', 'the plot engine'],
];

/**
 * Sliders, plots and values in text that follow them (core/liveEngine.js,
 * inlined: the file works offline), with the variables' starting values on
 * the slide shown first (`startSlide`, its index in p.slides).
 * Nothing when the presentation has none.
 */
async function liveScript(needed, needsMatplotlib = false, p = state, startSlide = 0) {
    if (!needed) return '';
    // the matplotlib reader after the engine: its imports are then names already there
    const strip = (js) => js.replace(/^import [^;]*;\s*$/gm, '').replace(/^export /gm, '');
    // the engine, then the elements' live files (in one scope: their names never collide,
    // tests/unit/live-files.test.mjs), each importing from the engine only
    const engine = (await Promise.all(LIVE_FILES.map(([path, what]) => fetchText(path, what)))).map(strip).join('\n')
        // in a block of its own: its names can't collide with the engine's
        + (needsMatplotlib ? `\n{\n${strip(await fetchText('elements/plot/plot.mpl.js', 'the matplotlib reader'))}\n}` : '');
    const vars = JSON.stringify(startingVariables(p, startSlide)).replace(/</g, '\\u003c');
    // only the computed ones (a name used): constants are in vars already
    const computed = Object.fromEntries(Object.entries(p.vars || {}).filter(([, v]) => typeof v === 'string' && /[A-Za-z_]/.test(v.replace(/'[^']*'|"[^"]*"/g, ''))));
    const defs = JSON.stringify(computed).replace(/</g, '\\u003c');
    // the theme colours (palette(i), '@primary' in colour formulas)
    const theme = JSON.stringify(palette(p).map(c => ({ name: c.name, color: resolveColor(c.color, p) || c.color }))).replace(/</g, '\\u003c');
    const run = `(function () {
${engine}
setThemeColors(${theme});
setColorKeys(${JSON.stringify(COLOR_KEYS)});
const vars = ${vars};
// the variables written as .name = expression: computed again when what they use changes
const defs = ${defs};
const recompute = () => { if (Object.keys(defs).length) Object.assign(vars, evaluateDefinitions(defs, vars).values); };
// the version the reader chose (export/versions.js): its names are variables (lang)
Object.assign(vars, window.GLUON_VERSION || {});
recompute();
window.addEventListener('gluon-version', (e) => { const d = Object.assign({}, e.detail || {}); delete d.__from; Object.assign(vars, d); recompute(); liveUpdate(root, vars); });
const startVars = Object.assign({}, vars);
const root = document.body;
// Animations (elements/animation): played on their slide, from their step; the variables keep their values.
const player = animationPlayer(vars, () => { recompute(); liveUpdate(root, vars); });
const specOf = (node) => { try { return JSON.parse(node.getAttribute('data-glanim')); } catch (e) { return null; } };
const stepsOf = (node) => { const host = node.closest('.el') || node; return [Number(host.dataset.step) || 1, host.dataset.until !== undefined ? Number(host.dataset.until) : Infinity]; };
let playing = {};
function syncAnimations() {
    const viewer = window.GluonViewer;
    if (!viewer) return;
    const pos = viewer.position();
    const slide = document.getElementById('slide-' + pos.slide);
    const active = {};
    if (slide) slide.querySelectorAll('[data-glanim]').forEach((node, i) => {
        const [from, until] = stepsOf(node);
        const spec = specOf(node);
        if (!spec || from > pos.step || pos.step > until) return;
        if (node.closest('.gl-unrevealed')) return; // a page: not scrolled into view yet (types/page/export.js)
        const key = pos.slide + ':' + i;
        active[key] = spec;
        if (!playing[key]) player.start(key, spec);
    });
    Object.keys(playing).forEach(key => {
        if (active[key]) return;
        player.stop(key);
        // afterwards:reset: its variables back to where they started
        if (playing[key].afterwards === 'reset') { parseTracks(playing[key].tracks).forEach(t => { if (t.name in startVars) vars[t.name] = startVars[t.name]; }); liveUpdate(root, vars); }
    });
    playing = active;
}
// A control moved here: redraw, and tell the other windows (presenter view, audience: viewer.js);
// an animation driving that variable stops.
const moved = (name) => { player.touch(name); recompute(); liveUpdate(root, vars); window.dispatchEvent(new CustomEvent('gluon-vars-out', { detail: Object.assign({}, vars) })); };
bindSliders(root, vars, moved);
// A page's scroll stepper (types/page/export.js) moved: the values its lines give there (core/stepper.js stepperValues).
window.addEventListener('gluon-stepper', (e) => {
    const d = e.detail || {};
    if (!d.spec) return;
    const step = Math.min(d.spec.steps, Math.max(1, Math.floor(d.p * d.spec.steps) + 1));
    const { values } = animationAt({ tracks: d.spec.tracks, duration: 1, easing: 'linear', repeat: 'once' }, d.p, Object.assign({}, vars, { step }));
    if (!Object.keys(values).length) return;
    Object.assign(vars, values);
    recompute();
    liveUpdate(root, vars);
});
window.addEventListener('gluon-vars-in', (e) => { Object.assign(vars, e.detail || {}); recompute(); liveUpdate(root, vars); });
// Arriving on a slide: its inputs start where they are set to, at each visit (core/variables.js
// slideInputValues); a variable no input of the slide sets keeps its value.
let shownSlide = null;
function arrive() {
    const viewer = window.GluonViewer;
    if (!viewer) return;
    const pos = viewer.position();
    const key = pos.source !== undefined ? pos.source : pos.slide; // a slide's continuation pages: the same visit
    if (key === shownSlide) return;
    shownSlide = key;
    const slide = document.getElementById('slide-' + pos.slide);
    const starts = slide ? controlStarts(slide) : {};
    if (!Object.keys(starts).length) return;
    Object.assign(vars, starts);
    recompute();
}
// The presenter view redraws its copies of the slides: their inputs work too; a new slide or step: its animations.
window.addEventListener('gluon-rendered', () => { arrive(); bindSliders(root, vars, moved); liveUpdate(root, vars); syncAnimations(); });
syncAnimations();
// Printed (the PDF): each page shows the values where the animations end at that step,
// after those of the slides before it.
(function printValues() {
    const pages = document.querySelectorAll('.print-page');
    if (!pages.length) return;
    let carried = Object.assign({}, vars);
    let slideOf = -1;
    let slideEnd = null;
    pages.forEach(page => {
        const index = Number(page.dataset.printSlide);
        const step = Number(page.dataset.printStep) || 1;
        const original = document.getElementById('slide-' + index);
        if (index !== slideOf) {
            if (slideEnd) carried = slideEnd;
            slideOf = index;
            slideEnd = null;
            if (original) carried = Object.assign({}, carried, controlStarts(original)); // its inputs' starts
        }
        const pageVars = Object.assign({}, carried);
        const all = Object.assign({}, carried);
        if (original) original.querySelectorAll('[data-glanim]').forEach(node => {
            const spec = specOf(node);
            if (!spec) return;
            const [from] = stepsOf(node);
            const end = animationEnd(spec, all);
            Object.assign(all, end);
            if (from <= step) Object.assign(pageVars, end);
        });
        slideEnd = all;
        liveUpdate(page, pageVars);
    });
})();
})();`;
    return `<script>${run.replace(/<\/script/gi, '<\\/script')}<\/script>`;
}

/**
 * The project as one HTML file (its type's: export/doctypes.js).
 *   startSlide  slide of the project (and step) shown first (in-app Present mode)
 *   startAt     or: index in the presented slides (with continuation pages)
 *   localAssets KaTeX fonts from the app's libs/ instead of the CDN
 *               (the in-app frame works offline)
 *   mode        'audience' (the slides) or 'presenter' (presenter view)
 *   notes       include the speaker notes (for the presenter view)
 *   site        a file of a site: its menu (types/site/site.js siteNav); a deck
 *               gets a corner link to the site's home page
 *   versions    the versions' values it holds (export/versions.js): { name:
 *               [values] }, 'shown' (the editor's), or null: all of them
 * of project `p` (the open one by default: any project object, opened or not, see core/state.js).
 */
export async function getExportHtmlString({ startSlide = 0, startAt = null, startStep = 1, localAssets = false, mode = 'audience', notes = true, site = null, versions = null, versionStart = null, presenting = false } = {}, p = state) {
    if (p === state) await allPicturesRead(); // read in the background after opening: all embedded (core/render.js)
    updateAllConnectors(p); // attached lines where their shapes are
    let katexCss = await embedKatexFonts(await fetchText('libs/katex.min.css', 'KaTeX CSS'));
    katexCss = katexCss.replace(/url\((?!["']?(?:data:|https?:))/g, `url(${localAssets ? 'libs/' : KATEX_CDN}`);
    // Same stylesheet the editor uses — viewer matches canvas by construction.
    // with the project's headings (.markdown: core/markdownStyle.js)
    const headings = markdownCss(p);
    const textStyles = (await fetchText('text-styles.css', 'text-styles.css')) + (headings ? `\n${headings}` : '');

    // Text fonts the project uses, embedded so the file works anywhere.
    let fontCss = '';
    try {
        fontCss = await exportFontCss(p);
    } catch (e) {
        console.warn('Could not embed fonts for export:', e);
    }

    // the versions it holds: each object as it is in each (export/versions.js)
    const values = exportedValues(p, versions);
    const list = combos(values);
    const menu = versionsMenu(p, values, { start: versionStart, presenting });
    const versionsCss = declaredVersions(p).length ? `<style>${VERSIONS_CSS}</style>` : '';
    // L switches the language (or the version with several values): said in the hint when there is one
    const switchable = Object.entries(values).filter(([, vals]) => vals.length > 1).map(([name]) => name);
    const langKey = switchable.length ? ` · L: ${switchable.includes('lang') ? 'language' : (declaredVersions(p).find(v => v.name === switchable[0]) || {}).label || 'version'}` : '';

    // the rest is the type's (export/doctypes.js: types/<name>/export.js)
    const shared = {
        styles: `<style>${katexCss}</style><style>${textStyles}</style><style>${fontCss}</style>${versionsCss}`,
        katexCss, textStyles, fontCss, versionsCss, values, list, menu, langKey,
        liveScript: (needed, mpl) => liveScript(needed, mpl, p, startSlide),
        fetchText,
    };
    const type = docExport(p.docType);
    if (!type.html) throw new Error(`A ${p.docType} has no HTML of its own: its files each have theirs.`);
    return type.html(p, shared, { startSlide, startAt, startStep, localAssets, mode, notes, site, versions, versionStart, presenting });
}
