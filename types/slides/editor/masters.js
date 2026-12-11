// ============================================================
// types/slides/editor/masters.js — Master slides in the editor: the
// master drawn under a slide on the canvas (and lined up with), editing
// one (its banner and panel), choosing a slide's master. The masters
// themselves: core/masters.js. A part of the slides type's editor.
// ============================================================

import { createMaster, deleteMaster, masterFor, masters, renameMaster, setSlideMaster, slidesUsing } from '../../../core/masters.js';
import { buildStaticElement, escapeHtml } from '../../../core/render.js';
import { state } from '../../../core/state.js';
import { flashSaveIndicator } from '../../../editor-core/saving.js';
import { commit } from '../../../editor-core/edits.js';
import { currentSlide, editedMaster, isEditingMaster, session, setEditingGroup, setSelectedElementIndices } from '../../../editor-core/session.js';
import { renderEditor } from '../../../editor/editor.js';
import { masterLayoutsField } from './layouts.js';
const propertiesPanel = document.getElementById('properties-body');

// ---------- Master slides ----------

/** Slide panel: which master the slide shows, and editing it. */
export function slideMasterField(slide) {
    const list = masters();
    if (!list.length) {
        return `
        <div class="prop-group">
            <label>Master slide</label>
            <button class="btn btn-secondary" data-action="edit-master" style="width: 100%;" title="Elements on the master appear on every slide: background, logo, footer, slide number">▦ Create a master slide</button>
        </div>`;
    }
    const current = slide.master === 'none' ? 'none' : (masterFor(slide) || list[0]).name;
    const options = list.map((m, i) => `<option value="${escapeHtml(m.name)}" ${m.name === current ? 'selected' : ''}>${escapeHtml(m.name)}${i === 0 ? ' (default)' : ''}</option>`).join('')
        + `<option value="none" ${current === 'none' ? 'selected' : ''}>None</option>`;
    return `
        <div class="prop-group">
            <label for="slide-master">Master slide</label>
            <div class="prop-inline">
                <select id="slide-master" class="prop-control" data-slide-prop="master">${options}</select>
                <button class="btn btn-secondary" data-action="edit-master" title="Edit this master (it appears on every slide using it)" ${current === 'none' ? 'disabled' : ''}>✎ Edit</button>
                <button class="btn btn-secondary" data-action="new-master" title="New master slide">＋</button>
            </div>
        </div>`;
}

export function masterBanner() {
    const m = editedMaster();
    const n = slidesUsing(m);
    return `
        <div class="group-banner master-banner">
            <span>Editing master <strong>${escapeHtml(m.name)}</strong> — shown on <strong>${n} slide${n === 1 ? '' : 's'}</strong>. Fields like <code>\\slidenumber</code> show each slide's value.</span>
            <button class="btn btn-secondary" data-action="exit-master">Done (Esc)</button>
        </div>`;
}

/** Panel while editing a master with nothing selected. */
export function masterSection() {
    const m = editedMaster();
    return `
        <div class="prop-divider"></div>
        <div class="prop-group">
            <label for="master-name">Master name</label>
            <input type="text" id="master-name" class="prop-control" data-master-prop="name" value="${escapeHtml(m.name)}" spellcheck="false">
            <div class="prop-error" id="master-error"></div>
        </div>
        ${masterLayoutsField(m)}
        <p class="prop-hint">Add a background, logo or footer here (Fields ▾ has slide numbers and footers). Slides choose their master in the panel (with no object selected); the first master is the default.</p>
        <button class="btn btn-secondary" data-action="delete-master" style="width: 100%;">🗑 Delete this master</button>`;
}

/** Edits the master of the current slide (creating the first one if needed). */
export function editMaster() {
    const slide = state.slides[session.currentSlideIndex];
    if (!masters().length) createMaster();
    const m = masterFor(slide) || masters()[0];
    setEditingGroup(null);
    session.editingMasterIndex = masters().indexOf(m);
    setSelectedElementIndices([], null);
    commit({ redraw: 'all' });
    return true;
}

/** A new master, used by the current slide, opened for editing. */
export function newMaster() {
    const idx = createMaster();
    const slide = state.slides[session.currentSlideIndex];
    setSlideMaster(slide, masters()[idx].name);
    setEditingGroup(null);
    session.editingMasterIndex = idx;
    setSelectedElementIndices([], null);
    commit({ redraw: 'all' });
    return true;
}

/** Leaves master editing (Esc / Done). Returns false when not editing one. */
export function leaveMaster() {
    if (!isEditingMaster()) return false;
    setEditingGroup(null);
    session.editingMasterIndex = null;
    setSelectedElementIndices([], null);
    renderEditor();
    return true;
}

export function deleteEditedMaster() {
    if (!isEditingMaster()) return false;
    deleteMaster(session.editingMasterIndex);
    session.editingMasterIndex = null;
    setSelectedElementIndices([], null);
    commit({ redraw: 'all' });
    flashSaveIndicator('Master deleted ✓');
    return true;
}


// Master slides: renaming the master, choosing a slide's master.
propertiesPanel.addEventListener('change', (e) => {
    if (e.target.dataset && e.target.dataset.masterProp === 'name') {
        if (renameMaster(session.editingMasterIndex, e.target.value)) {
            commit({ redraw: 'all' });
        } else {
            const err = document.getElementById('master-error');
            if (err) err.textContent = 'Master names must be unique (and not "none").';
        }
    }
    if (e.target.dataset && e.target.dataset.slideProp === 'master') {
        setSlideMaster(state.slides[session.currentSlideIndex], e.target.value);
        commit({ redraw: 'all' });
    }
});



/** The canvas: the slide's master underneath (drawn, not editable); marked while a master is edited. */
export function decorateCanvas(canvas, page) {
    canvas.classList.toggle('editing-master', isEditingMaster());
    const master = page && !isEditingMaster() && masterFor(page);
    if (!master) return;
    master.elements.forEach(el => {
        const node = buildStaticElement(el, 'canvas-element master-element');
        node.dataset.masterElement = String(el.id);
        canvas.appendChild(node);
    });
}

/** A drag on a slide lines up with its master's objects too. */
export function guideExtras() {
    if (isEditingMaster()) return [];
    const m = masterFor(currentSlide());
    return m ? (m.elements || []) : [];
}

/** Over the panel while a master is edited. */
export function panelBanner() {
    return isEditingMaster() ? masterBanner() : '';
}
