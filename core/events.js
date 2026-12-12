// ============================================================
// core/events.js — What the editor's parts tell each other, by name, and
// what each means. Sent on the document; emit(name, detail) and
// on(name, fn(detail)) are the only ways to use them (an architecture
// test keeps the names here). Exported pages and the presenter have
// their own (gluon-*: export/html.js, present/viewer.js).
// ============================================================

export const EVENT = Object.freeze({
    // another project in the editor: opened, created, the sample, a tab
    // switched to ({ reason: 'opened' | 'tab' }). Before it is drawn: what
    // belongs to the previous one (caches, live values, the source view) goes.
    projectShown: 'project-shown',
    // files of the project read or changed on disk (plot data, figures,
    // variable files): any drawing may change (caches cleared, all redrawn)
    filesRead: 'project-files-read',
    // an edit committed (editor-core/edits.js): { changed: the document's parts
    // that differ ('slide:<id>', 'master:<id>', 'order', a setting's name),
    // redraw: 'all' | 'panel' | 'canvas' | 'none' (what the editor draws again) }
    edited: 'project-edited',
    // the current slide edited from a panel, not on the canvas (a table's
    // cell, a path's point, a layer card…): it and its thumbnail drawn again
    slideEdited: 'slide-content-changed',
    // the current slide looks different without an edit (a slider moved a
    // formula, a picture came): its thumbnail drawn again
    thumbnailStale: 'slide-thumbnail-changed',
    // the editor drew everything again (editor/editor.js renderEditor)
    rendered: 'editor-rendered',
    // the .bib text changed
    bibliographyChanged: 'bibliography-changed',
    // a double click on a group or a macro's instance: edit inside it ({ id, mode })
    enterGroup: 'enter-group',
    // show the definition of macro { name } in the source view
    openMacroDefinition: 'open-macro-definition',
    // open the project settings ({ tab, styleType, style })
    openProjectSettings: 'open-project-settings',
    // a page scrolled in the editor (the part shown: its scroll steppers follow)
    pageScrolled: 'page-scrolled',
    // the search box (Ctrl+K) opened
    paletteOpened: 'palette-opened',
});

const NAMES = new Set(Object.values(EVENT));

function known(name) {
    if (!NAMES.has(name)) throw new Error(`unknown editor event: ${name} (core/events.js)`);
}

/** Tells the others `name` happened (`detail`: what about it). */
export function emit(name, detail) {
    known(name);
    if (typeof document === 'undefined') return;
    document.dispatchEvent(new CustomEvent(name, { detail }));
}

/** Calls `fn(detail, event)` each time `name` happens; returns a function that stops it. */
export function on(name, fn) {
    known(name);
    if (typeof document === 'undefined') return () => {};
    const handler = (e) => fn(e.detail, e);
    document.addEventListener(name, handler);
    return () => document.removeEventListener(name, handler);
}
