// ============================================================
// types/slides/lang.js — The slides document type in the .gl format
// (core/gl/doctypes.js): its directives and how they are read and
// written. A slides project is master slides (.master), then slides
// (.slide) in order, grouped by .section lines, each with its speaker
// notes (.notes) and its elements. No state, no DOM.
// ============================================================

import { registerDocType, bodyText } from '../../core/gl/doctypes.js';
import { readNameBlocks, nameBlockLines } from '../../core/gl/versions.js';

export const SlidesType = {
    name: 'slides',
    aliases: ['slide'],
    label: 'slides',
    noun: 'slide',
    kind: 'presentation', icon: '▭', words: ['slides', 'deck', 'talk'],
    can: { present: true, pdf: true },
    // a blank slide; made by the user (New: h.builtinInstance), Powered by in the middle of the next (deleted, or left as the last slide)
    newFile: (name, h = {}) => ({ slides: [{ title: 'Title Slide', elements: [] }, ...(h.builtinInstance ? [{ title: 'GluonSlides', elements: [h.builtinInstance('powered-by', 1920, 1080)].filter(Boolean) }] : [])] }),
    // the slide's flow (core/layouts.js, docs/flow.md): room left for the master's title; in 1920-wide pixels, scaled
    flow: { padding: '200 96 64 96', gap: 28, align: 'start', scaled: true },
    container: 'slide', // in messages: "appears before any .slide"
    containers: ['slide', 'master'],
    directives: ['master', 'section', 'slide', 'notes'],
    bodyDirectives: ['notes', 'slide', 'section'], // a slide's / section's name in other versions under it

    start(project) {
        project.slides = [];
        project.masters = [];
    },

    directive(ctx, { kind, braceArg, params, lineNo }) {
        const { project } = ctx;
        if (kind === 'section') {
            ctx.section = braceArg.value || ''; // applies to the following slides
            ctx.sectionVersions = null;
            ctx.container = null;
            // its name in other versions (core/gl/versions.js): kept on its first slide
            return bodyText((text) => { const v = readNameBlocks(text, lineNo + 1); if (v.length) ctx.sectionVersions = v; });
        }
        if (kind === 'master') {
            const parsedId = Number(params.id);
            const master = {
                id: Number.isInteger(parsedId) && parsedId > 0 ? parsedId : null,
                name: braceArg.value || `Master ${project.masters.length + 1}`,
                elements: [],
            };
            if (params.layouts) master.layouts = params.layouts; // the layouts it offers first
            project.masters.push(master);
            ctx.container = master;
            return null;
        }
        if (kind === 'slide') {
            const parsedId = params.id !== undefined && params.id !== ''
                ? (Number.isFinite(Number(params.id)) ? Number(params.id) : params.id)
                : project.slides.length + 1;
            const slide = {
                id: parsedId,
                title: braceArg.value || `Slide ${project.slides.length + 1}`,
                elements: [],
            };
            if (ctx.section) slide.section = ctx.section;
            if (ctx.section && ctx.sectionVersions) { slide.sectionVersions = ctx.sectionVersions; ctx.sectionVersions = null; }
            if (params.master) slide.master = params.master;
            // a layout (core/layouts.js), and its parameters as this slide changes them (split:40)
            if (params.layout) {
                slide.layout = params.layout;
                const own = Object.fromEntries(Object.entries(params).filter(([k]) => !['id', 'master', 'layout'].includes(k)));
                if (Object.keys(own).length) slide.layoutParams = own;
            }
            project.slides.push(slide);
            ctx.container = slide;
            // its name in other versions, hidden:yes skipping it in one (core/gl/versions.js)
            return bodyText((text) => { const v = readNameBlocks(text, lineNo + 1); if (v.length) slide.versions = v; });
        }
        if (kind === 'notes') {
            const slide = ctx.container;
            if (!slide || !project.slides.includes(slide)) throw new Error(`Line ${lineNo}: .notes must follow a .slide line`);
            return bodyText((text) => {
                const notes = text.replace(/^\n+|\s+$/g, '');
                if (notes) slide.notes = notes;
            });
        }
        throw new Error(`Line ${lineNo}: .${kind} isn't part of a slides project`);
    },

    finish(project, rawLines) {
        if (project.slides.length === 0) {
            const preview = rawLines.map(l => l.trim()).filter(Boolean).slice(0, 5).join(' | ');
            throw new Error(`No .slide found in project file. Seen lines: ${preview || '(none)'}`);
        }
    },

    write(project, h) {
        const lines = [];
        // Master slides: drawn under the slides (core/masters.js).
        (project.masters || []).forEach(m => {
            lines.push('');
            lines.push(`.master {${h.braceArg(m.name)}} id:${h.param(m.id ?? '')}${m.layouts ? ` layouts:${h.param(m.layouts)}` : ''}`);
            lines.push(...h.withGlueSizes(m, project.masters, () => h.elements(m.elements)));
        });
        let section = '';
        (project.slides || []).forEach(slide => {
            const title = slide.title ? ` {${h.braceArg(slide.title)}}` : '';
            // Sections: `.section {Name}` before the first slide of each one
            // (a bare `.section` ends the previous one).
            if ((slide.section || '') !== section) {
                section = slide.section || '';
                lines.push('');
                lines.push(section ? `.section {${h.braceArg(section)}}` : '.section');
                if (section && slide.sectionVersions && slide.sectionVersions.length) lines.push(h.indentBody(nameBlockLines(slide.sectionVersions).join('\n')));
            }
            lines.push('');
            const master = slide.master ? ` master:${h.param(slide.master)}` : '';
            const layout = slide.layout ? ` layout:${h.param(slide.layout)}${Object.entries(slide.layoutParams || {}).map(([k, v]) => ` ${k}:${h.param(v)}`).join('')}` : '';
            lines.push(`.slide${title} id:${h.param(slide.id ?? '')}${master}${layout}`);
            if (slide.versions && slide.versions.length) lines.push(h.indentBody(nameBlockLines(slide.versions).join('\n')));
            // Speaker notes: an indented block right after the .slide line.
            if (typeof slide.notes === 'string' && slide.notes.trim() !== '') {
                lines.push('.notes');
                lines.push(h.indentBody(slide.notes.replace(/\s+$/, '')));
            }
            lines.push(...h.withGlueSizes(slide, project.masters || [], () => h.elements(slide.elements)));
        });
        return lines;
    },
};

registerDocType(SlidesType);
