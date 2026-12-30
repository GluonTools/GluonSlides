// ============================================================
// editor/docEditor.js — What a document type adds to the editor. The
// editor (editor/editor.js, clipboard.js, navigate.js) works on "the
// page being edited" (editor-core/session.js currentSlide()) and knows
// nothing of a type's pages: it asks the type's editor parts, registered
// here (slides: types/slides/editor/), loaded by the app (main.js).
//
// Every part is optional:
//   renderSidebar(list)        the sidebar's content (slides: thumbnails,
//                              sections, "Add slide"); list is emptied
//   keepsSidebar()             true: the list is not emptied, renderSidebar
//                              updates it in place (slides: a large talk's
//                              thumbnails are not laid out again)
//   refreshCurrentPage()       after an edit on the canvas: its preview
//                              in the sidebar redrawn
//   selectionChanged()         the selection changed without a redraw
//                              (slides: which thumbnail is marked)
//   fitSidebar()               the sidebar's size changed
//   fitCanvas(workspace, canvas)  places and scales the canvas in the
//                              workspace itself: true when it did (a
//                              page: fits the width, scrolls)
//   decorateCanvas(canvas, page)  drawn with the page, under its objects,
//                              not editable (slides: the master)
//   guideExtras()              more objects a drag lines up with
//   decorateElement(el, node)  marks on an object drawn on the canvas
//                              (slides: its steps)
//   beforeCanvas()             each time the canvas is drawn
//   stepScope()                what the step view (editor/stepView.js)
//                              goes through: { owner, count, inScope(el),
//                              crosses, noun } or null (slides: the slide
//                              shown; a page: a scroll stepper)
//   showElement(el)            el (on the page shown) brought into view
//                              (a page: scrolled to; a link went there)
//   panelBanner()              over the panel (slides: editing a master)
//   panelPage(page)            the panel with nothing selected
//   panelElement(el)           more fields for one selected object
//   escape()                   Esc: true when it left something (a master)
//   previewStart()             ▶ Preview's first file (ui/preview.js): a site's selected page
//   goToPage(index)            show page `index`
//   addPage(after)             a new page after page `after`
//   stepPage(delta), extendPageSelection(delta), deletePages(flash)
//                              arrow keys and Delete in the sidebar; true
//                              when done (false: not now, e.g. a master
//                              being edited)
//   copyPages()                Ctrl+C / X with no object selected: the
//                              selected pages copied, { items, noun }
//                              (noun for messages: 'slide'), or null
//   pastePages(copies, { otherProject })  Ctrl+V of pages copied in a
//                              document of the same type: inserted (new
//                              ids); returns how many
//   places()                   where an object or a page can be shown
//                              (editor/navigate.js): [{ pages, open(i) }],
//                              by default the document's pages
//   panelEvent(e, el)          a change or click in the panel not handled
//                              by the editor (slides: its layout); true
//                              to redraw
//   tutorial                   Help → Tutorial (ui/project.js openTutorial):
//                              { label, icon, name, text(folder), bib?,
//                              folderFiles? (a temporary folder with them;
//                              text gets its path) } — a project opened in
//                              a tab, not saved; or { files, open, opened }:
//                              files written in a temporary folder, `open`
//                              opened (a site), `opened` then shown
//   tours                      its "Show me how" tours (ui/tours.js)
//   paletteEntries()           more of what the search box finds
//                              (ui/palette.js entries: slides, headings)
//   source                     its lines in the source view: a code-editor
//                              provider without a name ({ directives,
//                              complete, definition }: code-editor/
//                              providers.js), asked in a file of the type
// ============================================================

import { state } from '../core/state.js';
import { DEFAULT_DOC_TYPE } from '../core/gl/doctypes.js';

const editors = new Map();

/** The editor parts of document type `type` (core/gl/doctypes.js). */
export function registerDocEditor(type, parts) {
    if (editors.has(type)) throw new Error(`registerDocEditor: '${type}' is registered already`);
    editors.set(type, parts);
}

/** The editor parts of type `type` ({} for a type that has none). */
export function editorOf(type) {
    return editors.get(type) || {};
}

/** The types with editor parts, in the order they registered: [[type, parts]]. */
export function docEditors() {
    return [...editors.entries()];
}

/** The open document's editor parts ({} for a type that has none). */
export function docEditor() {
    return editors.get(state.docType || DEFAULT_DOC_TYPE) || {};
}

/** Calls part `name` of the open document's type if it has it (undefined otherwise). */
export function pageHook(name, ...args) {
    const fn = docEditor()[name];
    return typeof fn === 'function' ? fn(...args) : undefined;
}
