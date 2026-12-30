// ============================================================
// editor/layoutEditing.js — Hanging objects from glues in the editor,
// for any document type (core/layouts.js, docs/layouts.md):
//   - while an object is dragged, the glues show as dashed outlines, the
//     one it would hang from highlighted;
//   - a hanging object dropped on a glue: it hangs there (in the order
//     of where it was dropped); dropped outside every glue: it becomes
//     free (placed by hand), and a note offers to hang it again;
//   - a free object dropped on a glue (one it wasn't already over): it
//     hangs from it;
//   - Alt held: the drag doesn't change what it hangs from;
//   - resized, nudged with the arrow keys, its X / Y typed: freed;
//   - an object's panel: the glue it hangs from (Hang from…, Free it);
//     the right-click menu's Hang from / Free it.
// A slide's layout (its panel, editing and saving layouts, a master's
// layouts) is the slides type's: types/slides/editor/layouts.js.
// ============================================================

import { state } from '../core/state.js';
import { escapeHtml } from '../core/render.js';
import {
    gluesOf, layoutGlues, masterGlues, findGlue, glueRef, glueAt, membersOf, glueFor, canHang, accepts, isFlow, FLOW_ROOT,
} from '../core/layouts.js';
import { setOwnSize } from '../core/gl/glue.js';
import { isEditingGroup } from './groupOps.js';
import { session, currentSlide, activeElements, getSelectedElementIndices, setSelectedElementIndices } from '../editor-core/session.js';
import { commit } from '../editor-core/edits.js';

let altHeld = false;
window.addEventListener('keydown', (e) => { if (e.key === 'Alt') altHeld = true; }, true);
window.addEventListener('keyup', (e) => { if (e.key === 'Alt') altHeld = false; }, true);
window.addEventListener('blur', () => { altHeld = false; });

const centre = (el) => ({ x: Number(el.x) + Number(el.width) / 2, y: Number(el.y) + Number(el.height) / 2 });
const rerender = () => import('./editor.js').then(m => m.renderEditor());

/** The slide (or master) being edited, if objects can hang there (not inside a group). */
function hangSlide() {
    const slide = currentSlide();
    if (!slide || isEditingGroup()) return null;
    return slide;
}

/** The slide being edited (not a master), for the slide's own panel. */
const editedSlide = () => (session.editingMasterIndex === null ? currentSlide() : null);

// sized by a container: a text (as wide as it, as tall as its words), a table, columns of text
const TAKES_WIDTH = new Set(['text', 'columns', 'table']);

/**
 * Hung by hand (added, drawn, dropped, from the menu) in a container: it keeps
 * the size it has (a text takes the container's width; a container its width, drawn).
 */
export function keepSizeOnHang(el, slide = hangSlide()) {
    if (!el || !el.on || !slide) return;
    const g = findGlue(gluesOf(slide), el.on);
    if (!isFlow(g) || TAKES_WIDTH.has(el.type)) return;
    if (el.type === 'glue' && isFlow(el)) return; // a container: as wide as its place, as tall as its content
    setOwnSize(el, 'width');
    if (!['figure', 'plot'].includes(el.type)) setOwnSize(el, 'height'); // a picture: its height from its proportions
}

/** Does the slide put objects in its flow (objects with no position, docs/flow.md)? */
const usesFlow = (slide) => (slide.elements || []).some(el => el.on === FLOW_ROOT);

/** The glues offered (lists, outlines): the slide's flow only when the slide uses it. */
const offeredGlues = (slide) => gluesOf(slide).filter(g => !g.flowRoot || usesFlow(slide));

/** How a glue is called in lists: its name, (layout) / (master), or "glue 12". */
function glueLabel(g) {
    if (g.flowRoot) return "the slide's flow";
    const name = g.name || `glue ${g.id}`;
    if (g.layout) return `${name} (layout)`;
    if ((state.masters || []).some(m => (m.elements || []).includes(g)) && session.editingMasterIndex === null) return `${name} (master)`;
    return name;
}

// ---------- the glues shown while dragging ----------

const startGlue = new Map(); // object → the glue it was over when its drag began

/** A drag begins (the mouse pressed on `el`): what each object moved hangs from, or is over. */
export function beginGlueDrag(el) {
    startGlue.clear();
    const slide = hangSlide();
    if (!slide) return;
    const glues = gluesOf(slide);
    if (!glues.length) return;
    const els = activeElements();
    const moved = getSelectedElementIndices().map(i => els[i]).filter(Boolean);
    (moved.includes(el) ? moved : [el]).forEach(m => { const c = centre(m); startGlue.set(m, m.on ? findGlue(glues, m.on) : glueAt(slide, c.x, c.y, m)); });
}

/** Shows the glues on the canvas, the one `el` would hang from highlighted (while it is dragged). */
export function showGlues(el) {
    const slide = hangSlide();
    const canvas = document.getElementById('slide-canvas');
    if (!slide || !el || !canHang(el) || !canvas) return;
    const glues = offeredGlues(slide);
    if (!glues.length) return;
    const c = centre(el);
    const under = glueAt(slide, c.x, c.y, el);
    let layer = canvas.querySelector(':scope > .layout-slots');
    if (!layer) {
        layer = document.createElement('div');
        layer.className = 'layout-slots';
        canvas.appendChild(layer);
    }
    const hint = altHeld
        ? 'Alt: it keeps hanging (or not) as it was'
        : el.on && !under ? 'Dropped here: free (placed by hand)' : !el.on && under && under !== startGlue.get(el) ? `Dropped here: it hangs from ${glueLabel(under)}` : '';
    layer.innerHTML = glues.map(g => {
        const line = Number(g.width) < 2 || Number(g.height) < 2;
        const on = under === g && !altHeld;
        return `<div class="layout-slot${on ? ' on' : ''}${line ? ' line' : ''}" style="left:${g.x}px; top:${g.y}px; width:${Math.max(2, g.width)}px; height:${Math.max(2, g.height)}px;"><span>${(g.dir || 'down') === 'right' ? '→' : '↓'} ${escapeHtml(g.flowRoot ? glueLabel(g) : g.name || `glue ${g.id}`)}</span></div>`;
    }).join('') + (hint ? `<div class="layout-free-hint">${escapeHtml(hint)}</div>` : '');
}

export function hideGlues() {
    document.querySelectorAll('#slide-canvas > .layout-slots').forEach(n => n.remove());
}

// ---------- after a drag ----------

/** Runs `fn` (which may reorder the slide's objects) keeping the same objects selected. */
function keepingSelection(fn) {
    const els = activeElements();
    const sel = getSelectedElementIndices().map(i => els[i]).filter(Boolean);
    const primary = els[session.selectedElementIndex];
    const out = fn();
    const now = activeElements();
    if (sel.length) {
        const idx = sel.map(x => now.indexOf(x)).filter(i => i >= 0);
        const p = primary ? now.indexOf(primary) : -1;
        setSelectedElementIndices(idx, p >= 0 ? p : (idx[0] ?? null));
    }
    return out;
}

/** Moves `el` among glue `g`'s objects to where it was dropped (before the first one after it), or last. */
function reorderInto(slide, el, g) {
    const row = (g.dir || 'down') === 'right';
    const c = centre(el);
    const others = membersOf(slide, g).filter(x => x !== el);
    const before = others.find(o => (row ? centre(o).x > c.x : centre(o).y > c.y));
    const list = slide.elements;
    list.splice(list.indexOf(el), 1);
    if (before) list.splice(list.indexOf(before), 0, el);
    else if (others.length) list.splice(list.indexOf(others[others.length - 1]) + 1, 0, el);
    else list.push(el);
}

/**
 * After a drag or a resize: a hanging object dropped on a glue hangs
 * there, outside every glue it is freed (and resized: freed); a free
 * one dropped on a glue it wasn't over hangs from it. Alt: unchanged.
 */
export function finishGlueDrag(els, opts = {}) {
    return keepingSelection(() => finishDrag(els, opts));
}

function finishDrag(els, { resized = false } = {}) {
    hideGlues();
    const starts = new Map(startGlue);
    startGlue.clear();
    const slide = hangSlide();
    if (!slide) return false;
    const glues = gluesOf(slide);
    if (!glues.length) return false;
    const freed = [];
    let changed = false;
    (els || []).filter(el => el && canHang(el)).forEach(el => {
        if (resized) {
            // in a container (or the slide's flow): it keeps the width given it; in a fixed glue: freed
            if (el.on && isFlow(findGlue(glues, el.on))) { setOwnSize(el, 'width'); if (!keepsShape(el)) setOwnSize(el, 'height'); changed = true; }
            else if (el.on) { freeElement(el); freed.push(el); changed = true; }
            return;
        }
        if (altHeld) return;
        const c = centre(el);
        const under = glueAt(slide, c.x, c.y, el);
        if (el.on) {
            if (under) { el.on = glueRef(under); reorderInto(slide, el, under); keepSizeOnHang(el, slide); }
            else { freeElement(el); freed.push(el); }
            changed = true;
        } else if (under && under !== starts.get(el)) {
            el.on = glueRef(under);
            reorderInto(slide, el, under);
            keepSizeOnHang(el, slide);
            changed = true;
        }
    });
    if (freed.length) noteFreed(freed, resized ? 'Resized by hand' : 'Dropped outside the glues');
    if (changed) commit();
    return changed;
}

// a text's height follows its words, a picture's its proportions, a container's its content
const keepsShape = (el) => ['text', 'columns', 'table', 'figure', 'plot', 'shape', 'path', 'macro', 'group'].includes(el.type) || (el.type === 'glue' && isFlow(el));

const lastGlue = new WeakMap(); // a freed object → the glue it hung from (to hang it again)

/** An object let go of its glue: placed by hand, where it is now. */
export function freeElement(el) {
    if (el.on) lastGlue.set(el, el.on);
    delete el.on;
    delete el.ratio;
}

/** Hangs it again from the glue it hung from (or the first that takes it). */
export function hangAgain(el) {
    const slide = hangSlide();
    const prev = lastGlue.get(el);
    const g = slide && ((prev && findGlue(gluesOf(slide), prev)) || glueFor(slide, el));
    if (g) { el.on = glueRef(g); keepSizeOnHang(el, slide); }
}

// ---------- the note after freeing ----------

let noteTimer = null;
/** Frees these hanging objects (moved by hand some other way), with the note. */
export function freeByHand(els, why) {
    const hanging = (els || []).filter(el => el && el.on);
    if (!hanging.length || !hangSlide()) return;
    hanging.forEach(freeElement);
    noteFreed(hanging, why);
}

function noteFreed(els, why) {
    document.querySelectorAll('.layout-note').forEach(n => n.remove());
    const note = document.createElement('div');
    note.className = 'layout-note';
    note.innerHTML = `<span>${escapeHtml(why)}: ${els.length > 1 ? `${els.length} objects are` : 'it is'} now <b>free</b> (placed by hand).</span>
        <button type="button" data-layout-back>Hang it again</button>`;
    document.body.appendChild(note);
    note.querySelector('[data-layout-back]').addEventListener('click', () => {
        els.forEach(hangAgain);
        note.remove();
        commit();
        rerender();
    });
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => note.remove(), 8000);
}

// ---------- adding objects ----------

/**
 * Where a new object goes on this slide: the glue `props.on` names, the
 * glue it was dropped on, the glue of the object selected (just after
 * it), or the first glue that takes it. Returns { on, after } or null.
 */
export function hangNew(el, { dropped = false, selected = null, at = null } = {}) {
    const slide = hangSlide();
    if (!slide || !canHang(el) || el.type === 'glue') return null;
    const glues = gluesOf(slide);
    if (!glues.length) return null;
    let g = el.on ? findGlue(glues, el.on) : null;
    // added at a point (right-click → Add here): the glue there, or none
    if (!g && at) {
        g = glueAt(slide, at.x, at.y);
        return g ? { on: glueRef(g), after: membersOf(slide, g).pop() || null } : null;
    }
    if (!g && dropped) { const c = centre(el); g = glueAt(slide, c.x, c.y); }
    if (!g && selected && selected.on) g = findGlue(glues, selected.on);
    if (!g) g = glueFor(slide, el);
    if (!g) return null;
    return { on: glueRef(g), after: selected && selected.on && findGlue(glues, selected.on) === g ? selected : membersOf(slide, g).pop() || null };
}

/**
 * Where an object added from the toolbar or the search box goes (docs/flow.md):
 * after the object selected when it hangs from a container (or a glue); at the
 * end of the container selected; at the end of the slide's flow when the slide
 * uses it and nothing is selected; else nowhere (null: free, placed by hand).
 * Returns { on, after } (after: the object it follows in the slide's list).
 */
export function hangAdded(el, selected = null) {
    const slide = hangSlide();
    if (!slide || !canHang(el) || isEditingGroup()) return null;
    const glues = gluesOf(slide);
    const lastOf = (g) => membersOf(slide, g).filter(x => x !== el).pop() || null;
    if (selected && selected.type === 'glue' && selected !== el && (slide.elements || []).includes(selected)) {
        return { on: glueRef(selected), after: lastOf(selected) || selected };
    }
    const g = selected && selected.on ? findGlue(glues, selected.on) : null;
    if (g) return { on: glueRef(g), after: selected };
    if (!selected && usesFlow(slide)) {
        const root = findGlue(glues, FLOW_ROOT);
        return root ? { on: root.flowRoot ? FLOW_ROOT : glueRef(root), after: lastOf(root) } : null;
    }
    return null;
}

/** A drawn object (a shape, a line's box): in the container it was drawn in, keeping the size drawn. */
export function hangDrawn(el) {
    const slide = hangSlide();
    if (!slide || !canHang(el) || isEditingGroup()) return null;
    const c = centre(el);
    const g = glueAt(slide, c.x, c.y, el);
    if (!g || !isFlow(g)) return null;
    setOwnSize(el, 'width');
    setOwnSize(el, 'height');
    return { on: glueRef(g), after: membersOf(slide, g).filter(x => x !== el).pop() || g };
}

// ---------- the layout's glues on the canvas ----------

const ADD_FOR = { text: ['text', 'Text'], media: ['figure', 'Figure'], figure: ['figure', 'Figure'], plot: ['plot', 'Plot'], table: ['table', 'Table'], input: ['slider', 'Slider'], any: ['text', 'Text'] };

/** The layout's (and master's) glues, faint; the empty ones with buttons adding what they take (only while editing). */
export function showLayoutGlues(canvas) {
    const slide = editedSlide();
    if (!slide || !canvas || isEditingGroup()) return;
    const glues = [...layoutGlues(slide), ...masterGlues(slide)];
    if (!glues.length) return;
    const layer = document.createElement('div');
    layer.className = 'layout-empty-slots';
    layer.innerHTML = glues.map(g => {
        const empty = !membersOf(slide, g).length && !(slide.elements || []).some(x => x.on && findGlue(glues, x.on) === g);
        const nestedHolder = glues.some(x => x.on && findGlue(glues, x.on) === g);
        const adds = empty && !nestedHolder
            ? [...new Set(String(g.accepts || 'any').split(',').map(a => ADD_FOR[a.trim()]).filter(Boolean).map(a => a.join('|')))].map(a => a.split('|'))
            : [];
        const line = Number(g.width) < 2 || Number(g.height) < 2;
        return `<div class="layout-empty${empty ? ' empty' : ''}${line ? ' line' : ''}" style="left:${g.x}px; top:${g.y}px; width:${Math.max(2, g.width)}px; height:${Math.max(2, g.height)}px;">
            <span class="layout-empty-name">${(g.dir || 'down') === 'right' ? '→' : '↓'} ${escapeHtml(g.name || `glue ${g.id}`)}</span>
            ${adds.length ? `<span class="layout-empty-adds">${adds.map(([type, label]) => `<button type="button" data-slot-add="${type}" data-glue="${escapeHtml(glueRef(g))}" title="Add a ${label.toLowerCase()} hanging from this glue">＋ ${label}</button>`).join('')}</span>` : ''}
        </div>`;
    }).join('');
    canvas.insertBefore(layer, canvas.firstChild);
    layer.addEventListener('mousedown', (e) => { if (e.target.closest('[data-slot-add]')) e.stopPropagation(); });
    layer.addEventListener('click', (e) => {
        const b = e.target.closest('[data-slot-add]');
        if (!b) return;
        e.stopPropagation();
        import('./editor.js').then(m => m.insertElement(b.dataset.slotAdd, { on: b.dataset.glue }));
    });
}

// ---------- the panels ----------

/** An object's panel: the glue it hangs from, or free. */
export function elementLayoutField(el) {
    const slide = hangSlide();
    if (!slide || !canHang(el)) return '';
    const glues = offeredGlues(slide).filter(g => g !== el && !(el.type === 'glue' && hangsUnder(slide, g, el)));
    if (!glues.length) return '';
    const current = el.on ? findGlue(glues, el.on) : null;
    const options = (withNone) => (withNone ? `<option value="" selected>Hang it from…</option>` : '')
        + glues.map(g => `<option value="${escapeHtml(glueRef(g))}" ${g === current ? 'selected' : ''}>${escapeHtml(glueLabel(g))}${accepts(g, el) ? '' : ' ·'}</option>`).join('');
    if (!current) {
        return `
        <div class="prop-group layout-status">
            <label>Glue</label>
            <div class="prop-inline"><span class="layout-free">Free (placed by hand)</span>
                <select class="prop-control" data-layout-op="hang">${options(true)}</select></div>
        </div>`;
    }
    return `
        <div class="prop-group layout-status">
            <label title="It hangs from this glue: its position is the glue's (not written)">Hangs from</label>
            <div class="prop-inline">
                <select class="prop-control" data-layout-op="hang">${options(false)}</select>
                <button class="btn btn-secondary" data-layout-op="free" title="Placed by hand from now on, where it is">Free it</button>
            </div>
        </div>`;
}

/** Does glue `g` hang (directly or not) from `el`? */
function hangsUnder(slide, g, el) {
    const glues = gluesOf(slide);
    let cur = g;
    const seen = new Set();
    while (cur && cur.on && !seen.has(cur)) { seen.add(cur); cur = findGlue(glues, cur.on); if (cur === el) return true; }
    return false;
}

/** The panel's glue controls on an object (Hang from…, Free it); true if handled. */
export function onLayoutPanel(e, el) {
    const t = e.target;
    const slide = currentSlide();
    if (!slide || !el) return false;
    const opNode = t.closest && t.closest('[data-layout-op]');
    const op = opNode ? opNode.dataset.layoutOp : null;
    if (e.type === 'change' && op === 'hang') {
        if (!t.value) return false;
        el.on = t.value;
        const g = findGlue(gluesOf(slide), t.value);
        if (g) keepingSelection(() => hangLast(slide, el, g));
        return true;
    }
    if (e.type === 'click' && op === 'free') { freeElement(el); return true; }
    return false;
}

// ---------- the right-click menu (editor/inspector/contextMenu.js) ----------

/** For a right-click on an object: Hang from <each glue> / Free it. */
export function glueMenuItems(el) {
    const slide = hangSlide();
    if (!slide || !el || !canHang(el)) return [];
    const list = activeElements();
    if (!list.includes(el)) return []; // inside a group being looked at, not edited
    const glues = offeredGlues(slide).filter(g => g !== el && !(el.type === 'glue' && hangsUnder(slide, g, el)));
    const current = el.on ? findGlue(glues, el.on) : null;
    const done = () => { commit(); rerender(); };
    const items = glues.filter(g => g !== current).map(g => ({
        icon: '⫶', label: `Hang from ${glueLabel(g)}`,
        run: () => { keepingSelection(() => hangLast(slide, el, g)); done(); },
    }));
    if (current) items.push({ icon: '✋', label: `Free it (hangs from ${glueLabel(current)})`, run: () => { freeElement(el); done(); } });
    return items;
}

/** Hangs `el` from glue `g`, last of its objects. */
function hangLast(slide, el, g) {
    el.on = glueRef(g);
    keepSizeOnHang(el, slide);
    const list = slide.elements;
    list.splice(list.indexOf(el), 1);
    const ms = membersOf(slide, g).filter(x => x !== el);
    list.splice(ms.length ? list.indexOf(ms[ms.length - 1]) + 1 : list.length, 0, el);
}
