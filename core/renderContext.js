// ============================================================
// core/renderContext.js — The app's render context (the contract is in
// core/draw.js): what elements' drawing gets from the open project,
// from the app's own modules. One per context: 'canvas' and 'thumb'
// show the variables as inputs set them now, 'export' where they start.
// ============================================================

import { ElementRegistry } from './registry.js';
import { resolveColor } from './colors.js';
import { fontStack } from './fonts.js';
import { allVariables, startingVariables, inputStart, choiceOptions, colorKeyEntries } from './variables.js';
import { dataTable } from './plotData.js';
import { hasAutoBibliography, bibliographyPages, bibliographyPageContent } from './bibPages.js';
import { renderMarkdownAndKatex, renderMarkdownAndKatexToString, projectImage, shownImage, buildStaticElement, exportElementMarkup, textStyleCss } from './render.js';
import { resolveInstance, resolveQuery, withinMacro } from './macros.js';
import { connectorExportSpec } from './connectors.js';
import { backdropTone } from './backdrop.js';

import { state } from './state.js';

// Per project (the open one, or one being compiled), per mode.
const contexts = new WeakMap();

function make(mode, p) {
    const vars = () => (mode === 'export' ? startingVariables(p) : allVariables(p));
    return Object.freeze({
        mode,
        vars,
        startVars: () => startingVariables(p),
        inputStart: (el) => inputStart(el, p),
        choiceOptions: (el) => choiceOptions(el, p),
        colorKeyEntries: (el) => colorKeyEntries(el, p),
        color: (v) => resolveColor(v, p),
        font: fontStack,
        wordStyle: (name) => textStyleCss(name, p),
        markdown: (node, text) => renderMarkdownAndKatex(node, text, p),
        markdownHtml: (text) => renderMarkdownAndKatexToString({ content: text }, p),
        pagedText(el) {
            if (!hasAutoBibliography(el)) return { content: el.content, more: 0 };
            const pages = bibliographyPages({ ...el }, p);
            return { content: bibliographyPageContent({ ...el }, 0, p), more: Math.max(0, pages.length - 1) };
        },
        // the editor draws pictures by a short blob: address; an export embeds them (core/render.js)
        image: (path) => (mode === 'export' ? projectImage(path, p) : shownImage(path, p)),
        tone: (el) => backdropTone(el, p),
        data: (path) => dataTable(path, p),
        element: (child, className = 'group-child') => buildStaticElement(child, className, p),
        elementHtml: (child) => exportElementMarkup(child, p),
        instance: (el) => resolveInstance(el, p),
        query: (el) => resolveQuery(el, p),
        insideMacro: (ref, fn) => withinMacro(ref, fn),
        connector: (el) => connectorExportSpec(el, p),
    });
}

/** The render context for 'canvas', 'thumb' or 'export', of project `p` (the open one by default). */
export function renderContext(mode = 'canvas', p = state) {
    let byMode = contexts.get(p);
    if (!byMode) contexts.set(p, byMode = new Map());
    if (!byMode.has(mode)) byMode.set(mode, make(mode, p));
    return byMode.get(mode);
}

ElementRegistry.setRenderContext(renderContext);
