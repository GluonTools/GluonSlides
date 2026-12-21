// ============================================================
// types/page/lang.js — The page document type (a long page: an
// interactive blog post, a web page) in the .gl format
// (core/gl/doctypes.js):
//
//   .project {Results explained} type:page width:1200
//   .page {Results explained} id:1
//   .text id:2 x:60 y:40 width:1080 height:120
//   	# Results explained
//
// One page, as wide as the project's width; as tall as what is on it
// (size(): down to the lowest object's bottom; the editor gives room
// below it to keep going). An element with a step (step:2) appears when it is scrolled
// into view. On a phone the exported page is laid out again (core/reflow.js);
// .page {…} reflow:no keeps it as it is, scaled down. No state, no DOM.
// ============================================================

import { registerDocType } from '../../core/gl/doctypes.js';
import { chosen, inVersion, readNameBlocks, nameBlockLines } from '../../core/gl/versions.js';
import { bodyText } from '../../core/gl/doctypes.js';

/** How tall an empty page is. */
export const PAGE_MIN_HEIGHT = 600;

/** How tall the page is: down to its lowest object's bottom (an empty one: PAGE_MIN_HEIGHT). */
export function pageHeight(project) {
    const page = (project.slides || [])[0];
    let bottom = null;
    const choice = chosen(project); // in the version shown (core/gl/versions.js): a version may move it
    (page ? page.elements || [] : []).forEach(raw => {
        const el = inVersion(raw, choice);
        if (el._versionHidden) return;
        const b = Number(el.y) + Number(el.height);
        if (Number.isFinite(b)) bottom = Math.max(bottom ?? 0, b);
    });
    return bottom === null ? PAGE_MIN_HEIGHT : Math.max(1, Math.ceil(bottom));
}

export const PageType = {
    name: 'page',
    label: 'page',
    noun: 'page',
    kind: 'page', icon: '▯', words: ['document', 'post', 'scroll'],
    onePage: true, // one page per file: its title is the file's
    can: { preview: true, pdf: true, folder: true, reflow: true, footer: true },
    newFile: (name, h = {}) => ({ slides: [{ id: 1, title: name, elements: [] }], slideWidth: 1200, poweredBy: !!h.starter }), // made by the user: Powered by under it, small (Project settings)
    // the page's flow (core/layouts.js, docs/flow.md): as tall as its content
    flow: { padding: '64 96', gap: 28, align: 'start', grows: true },
    container: 'page', // in messages: "appears before any .page"
    containers: ['page'],
    directives: ['page'],
    bodyDirectives: ['page'], // its name in other versions (::lang:fr {Titre}) under it

    start(project) {
        project.slides = []; // the page (one): the document's containers are its slides
        project.masters = [];
    },

    directive(ctx, { kind, braceArg, params, lineNo }) {
        const { project } = ctx;
        if (kind !== 'page') throw new Error(`Line ${lineNo}: .${kind} isn't part of a page`);
        if (project.slides.length) throw new Error(`Line ${lineNo}: a page document has one .page`);
        const parsedId = Number(params.id);
        const page = {
            id: Number.isInteger(parsedId) && parsedId > 0 ? parsedId : 1,
            title: braceArg.value || project.projectName || 'Page',
            elements: [],
        };
        if (params.reflow !== undefined) {
            if (!['yes', 'no'].includes(String(params.reflow))) throw new Error(`Line ${lineNo}: reflow: is yes or no (not ${params.reflow})`);
            if (params.reflow === 'no') page.reflow = 'no';
        }
        project.slides.push(page);
        ctx.container = page;
        // its title in other versions (core/gl/versions.js)
        return bodyText((text) => { const v = readNameBlocks(text, lineNo + 1); if (v.length) page.versions = v; });
    },

    finish(project) {
        if (!project.slides.length) project.slides.push({ id: 1, title: project.projectName || 'Page', elements: [] });
    },

    write(project, h) {
        const page = (project.slides || [])[0] || { id: 1, title: 'Page', elements: [] };
        return [
            '',
            `.page {${h.braceArg(page.title || '')}} id:${h.param(page.id ?? 1)}${page.reflow === 'no' ? ' reflow:no' : ''}`,
            ...(page.versions && page.versions.length ? [h.indentBody(nameBlockLines(page.versions).join('\n'))] : []),
            ...h.withGlueSizes(page, [], () => h.elements(page.elements || [])),
        ];
    },

    /** Its size follows its content: the width is the project's, the height down to the lowest object. */
    size(project) {
        return { height: pageHeight(project) };
    },
};

registerDocType(PageType);
