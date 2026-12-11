// ============================================================
// editor/linkClipboard.js — Links made by copying and pasting
// (core/links.js). Copied: a file (a tab's or a site's entry: right-
// click → Copy link) or an object (right-click → Copy link to this
// object: named first if it has no name, since links go to names). It
// is kept here and put on the system clipboard as text (the file's
// path, #name). Pasted, the address is worked out from the file pasted
// into (method.gl#results, ../talks/talk.gl, #results here):
//   right-click an object → Paste link        its link:
//   right-click the canvas → Paste link as a button   a new button (elements/button/)
//                          → Paste link as a text     a new text: [title](target)
//   Ctrl+V while typing in a text             [title](target)
//   Ctrl+V on the canvas                      as a text
// ============================================================

import { state, pyApi } from '../core/state.js';
import { relativePath } from '../core/links.js';
import { getDocType } from '../core/gl/doctypes.js';
import { objectNames } from '../core/links.js';
import { flashSaveIndicator } from '../editor-core/saving.js';
import { commit } from '../editor-core/edits.js';
import { renderEditor, insertElement } from './editor.js';
import { addCanvasMenuItems } from './inspector/contextMenu.js';

let copied = null; // { path, name, title, text }

/** Copies a link to the file at `path` (and its object `name`). */
export async function copyLinkTo(path, { name = null, title = null } = {}) {
    const text = `${path}${name ? `#${name}` : ''}`;
    copied = { path, name, title: title || (name || String(path).replace(/^.*[/\\]/, '').replace(/\.gl$/i, '')), text };
    const api = pyApi();
    try {
        if (api && api.set_clipboard_text) await api.set_clipboard_text(text);
        else if (navigator.clipboard) await navigator.clipboard.writeText(text);
    } catch (e) { /* the app's own copy still pastes */ }
    flashSaveIndicator('Link copied ✓');
}

/** The copied link, if any (and still what the clipboard holds when its text is given). */
export function copiedLink(clipboardText = null) {
    if (!copied) return null;
    if (clipboardText !== null && String(clipboardText).trim() !== copied.text) return null;
    return copied;
}

/** The copied link's target from the open file: #name here, else its path from this file's folder. */
export function pastedTarget(link = copied) {
    if (!link) return null;
    if (link.path === state.projectPath) return link.name ? `#${link.name}` : null;
    if (!state.projectFolder) return null;
    const file = relativePath(state.projectFolder, String(link.path).replace(/\\/g, '/'));
    return `${file}${link.name ? `#${link.name}` : ''}`;
}

/** An object's name for links: its own, else one made from its text (or type), not taken yet. */
function nameFor(el) {
    if (el.name) return el.name;
    const taken = objectNames(state);
    const words = String(el.content || '').replace(/[#*_`$\\[\]()]/g, ' ').trim().split(/\s+/).slice(0, 3).join('-').toLowerCase().replace(/[^\w-]/g, '');
    const base = /^[a-z]/.test(words) ? words : el.type;
    let name = base;
    for (let n = 2; taken.has(name); n++) name = `${base}-${n}`;
    el.name = name;
    commit();
    return name;
}

/** Puts the copied link on object `el`. */
function pasteOnto(el) {
    const target = pastedTarget();
    if (!target) return;
    el.link = target;
    commit({ redraw: 'all' });
    flashSaveIndicator(`Linked to ${target} ✓`);
}

/** Where a new object of width x height goes: centred at `at` (canvas coordinates), else the usual spot. */
const placedAt = (at, width, height) => (at ? { x: Math.round(at.x - width / 2), y: Math.round(at.y - height / 2) } : {});

/** A new button (elements/button/) going to the copied link, at `at` or the usual spot. */
export function pasteAsButton(at = null) {
    const target = pastedTarget();
    if (!target) return false;
    const scale = state.slideWidth / 1920;
    const width = Math.round(420 * scale), height = Math.round(110 * scale);
    insertElement('button', { content: copied.title, link: target, width, height, ...placedAt(at, width, height) });
    flashSaveIndicator(`Button to ${target} ✓`);
    return true;
}

/** A new text holding the copied link as [title](target), at `at` or the usual spot. */
export function pasteAsText(at = null) {
    const target = pastedTarget();
    if (!target) return false;
    const scale = state.slideWidth / 1920;
    const width = Math.round(600 * scale), height = Math.round(80 * scale);
    insertElement('text', { content: `[${copied.title}](${target})`, width, height, ...placedAt(at, width, height) });
    flashSaveIndicator(`Link to ${target} ✓`);
    return true;
}

/** A client point as canvas coordinates. */
function canvasPoint(at) {
    const canvas = document.getElementById('slide-canvas');
    if (!canvas) return null;
    const r = canvas.getBoundingClientRect();
    if (at.x < r.left || at.x > r.right || at.y < r.top || at.y > r.bottom) return null;
    return { x: (at.x - r.left) * (canvas.offsetWidth / (r.width || 1)), y: (at.y - r.top) * (canvas.offsetHeight / (r.height || 1)) };
}

// The canvas's right-click menu: copy a link to an object, paste one.
addCanvasMenuItems(({ el, at }) => {
    const items = [];
    const target = pastedTarget();
    if (el) {
        items.push({ icon: '🔗', label: 'Copy link to this object', run: () => {
            if (!state.projectPath) { flashSaveIndicator('Save the project first'); return; }
            const name = nameFor(el);
            const page = (getDocType(state.docType) || {}).onePage ? (state.slides[0] || {}).title : null;
            copyLinkTo(state.projectPath, { name, title: String(el.content || '').split('\n')[0].replace(/^#+\s*/, '').trim() || page || name });
        } });
        if (target) items.push({ icon: '📎', label: `Paste link (${target})`, run: () => pasteOnto(el) });
    } else if (target) {
        items.push({ icon: '🔘', label: `Paste link as a button (${target})`, run: () => pasteAsButton(canvasPoint(at)) });
        items.push({ icon: '📎', label: `Paste link as a text (${target})`, run: () => pasteAsText(canvasPoint(at)) });
    }
    return items;
});

// Ctrl+V while typing in a text on the canvas: the copied link as [title](target).
document.addEventListener('paste', (e) => {
    const active = document.activeElement;
    if (!active || active.contentEditable !== 'true' || !active.closest('#slide-canvas')) return;
    const link = copiedLink(e.clipboardData && e.clipboardData.getData('text/plain'));
    const target = link && pastedTarget(link);
    if (!target) return;
    e.preventDefault();
    e.stopPropagation();
    document.execCommand('insertText', false, `[${link.title}](${target})`);
}, true);
