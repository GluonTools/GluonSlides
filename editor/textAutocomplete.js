// ============================================================
// editor/textAutocomplete.js — Suggestions while typing in a text box
// on the canvas, in a list under the cursor:
//   after "\"           the commands: fields (\slidenumber ...) and
//                       bibliography commands (\cite ...)
//   after \cite{ or ,   the bibliography keys (inserted with the
//                       closing brace when it is missing)
//   after \var{ or .    the variables
// ↑/↓ choose, Enter or Tab inserts, Esc closes, typing filters.
// What is suggested comes from the code editor's providers that answer in
// body text (bodyText: inspector/providers/text.js), the same as in the
// .gl source; this module is the list on the canvas.
// ============================================================

import { completionsAt, contextAt } from '../code-editor/providers.js';
import { escapeHtml } from '../core/render.js';
import { liveSelection, liveSource, liveReplace } from '../editor-core/liveText.js';

const MAX_ITEMS = 8;

let menu = null;
let items = [];
let activeIndex = 0;
let editing = null;   // the text box being typed in
let typed = '';

function editingBox(node) {
    return node && node.closest ? node.closest('.canvas-element.editing-mode') : null;
}

/** The box being typed in that shows its text's look (editor-core/liveText.js), if it is one. */
const liveBox = (box) => {
    const sel = window.getSelection();
    const node = sel && sel.anchorNode;
    const el = node && (node.nodeType === 1 ? node : node.parentElement);
    const live = el && el.closest('[data-live]');
    return live && box.contains(live) ? live : null;
};

/** Text of `box` from its start (or end) to the cursor (in its source). */
function textAround(box) {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || !box.contains(sel.anchorNode)) return null;
    const caret = sel.getRangeAt(0);
    const live = liveBox(box);
    if (live) {
        const [a, b] = liveSelection(live);
        const src = liveSource(live);
        return { before: src.slice(0, a), after: src.slice(b), caret };
    }
    const before = document.createRange();
    before.setStart(box, 0);
    before.setEnd(caret.startContainer, caret.startOffset);
    const after = document.createRange();
    after.setStart(caret.endContainer, caret.endOffset);
    after.setEnd(box, box.childNodes.length);
    return { before: before.toString(), after: after.toString(), caret };
}

function close() {
    if (menu) menu.remove();
    menu = null;
    items = [];
    editing = null;
}

function render(caretRect) {
    if (!menu) {
        menu = document.createElement('div');
        menu.className = 'cite-menu';
        menu.setAttribute('role', 'listbox');
        // Keep the focus (and the cursor) in the text box.
        menu.addEventListener('mousedown', (e) => {
            e.preventDefault();
            const row = e.target.closest('[data-index]');
            if (row) accept(Number(row.dataset.index));
        });
        document.body.appendChild(menu);
    }
    menu.innerHTML = items.map((c, i) => `
        <div class="cite-menu-item${i === activeIndex ? ' active' : ''}" role="option" data-index="${i}">
            <span class="cite-menu-key">${escapeHtml(c.key)}</span>
            <span class="cite-menu-label">${escapeHtml(c.label)}</span>
        </div>`).join('');
    menu.style.left = `${Math.max(4, Math.min(caretRect.left, window.innerWidth - 380))}px`;
    const below = caretRect.bottom + 4;
    menu.style.top = `${below + 260 > window.innerHeight ? Math.max(4, caretRect.top - 4 - menu.offsetHeight) : below}px`;
}

/**
 * The suggestions at the cursor: the code editor's providers that answer
 * in body text too (bodyText: citations, variables, fields), asked with
 * the cursor's line as a body line of a text element (ctx.inText).
 */
function suggestionsAt(around) {
    const before = around.before.slice(around.before.lastIndexOf('\n') + 1);
    const after = around.after.split('\n')[0];
    const lines = ['.text', `\t${before}${after}`];
    const doc = { getLine: (i) => lines[i], lineCount: () => lines.length, getValue: () => lines.join('\n') };
    const r = completionsAt(contextAt(doc, 1, 1 + before.length, { inText: true }));
    if (!r) return null;
    return {
        typed: before.slice(r.from.ch - 1),
        items: r.list.slice(0, MAX_ITEMS).map(c => ({ key: c.key ?? c.text, label: c.label ?? '', insert: c.text })),
    };
}

function update(box) {
    const around = textAround(box);
    const found = around && suggestionsAt(around);
    if (!found || !found.items.length) { close(); return; }
    ({ typed, items } = found);
    editing = box;
    activeIndex = Math.min(activeIndex, items.length - 1);
    render(caretRect(box, around.caret));
}

/** Where the cursor is on screen (the box itself if the browser can't say). */
function caretRect(box, caret = textAround(box)?.caret) {
    const rect = caret && caret.getBoundingClientRect();
    return rect && (rect.width || rect.height) ? rect : box.getBoundingClientRect();
}

function accept(index) {
    const item = items[index];
    const box = editing;
    if (!item || !box) return;
    const live = liveBox(box);
    if (live) {
        const [a, b] = liveSelection(live);
        close();
        liveReplace(live, a - typed.length, b, item.insert);
        update(box); // after "\cite{": the keys
        return;
    }
    const sel = window.getSelection();
    for (let i = 0; i < typed.length; i++) sel.modify('extend', 'backward', 'character');
    close();
    // insertText keeps undo working and fires `input` (saves the text, and
    // opens the key list after "\cite{").
    document.execCommand('insertText', false, item.insert);
}

// after the box's own handling of what was typed (a live box has drawn it again)
document.addEventListener('input', (e) => {
    const box = editingBox(e.target);
    if (!box) { close(); return; }
    activeIndex = 0;
    update(box);
});

// Captured before the text box's own keys (Esc would end editing).
document.addEventListener('keydown', (e) => {
    if (!menu) return;
    // its text box gone, or no longer being edited: the list goes (Esc too, without ending anything else)
    if (!editing || !editing.isConnected || editing.getAttribute('contenteditable') !== 'true') {
        close();
        if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); }
        return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        activeIndex = (activeIndex + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        render(caretRect(editing));
    } else if (e.key === 'Enter' || e.key === 'Tab') {
        accept(activeIndex);
    } else if (e.key === 'Escape') {
        close();
    } else {
        return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
}, true);

document.addEventListener('focusout', (e) => {
    if (editing && e.target === editing) close();
}, true);
// a click anywhere but the list closes it (in the text: the cursor moves; typing opens it again)
document.addEventListener('mousedown', (e) => {
    if (menu && !menu.contains(e.target)) close();
}, true);
window.addEventListener('resize', close);
document.addEventListener('scroll', close, true);
