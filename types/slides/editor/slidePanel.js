// ============================================================
// types/slides/editor/slidePanel.js — The panel with nothing selected:
// the slide's section, master, layout and speaker notes (or the master's
// panel while editing one). A part of the slides type's editor.
// ============================================================

import { sectionNames } from '../../../core/fields.js';
import { masterFor } from '../../../core/masters.js';
import { escapeHtml } from '../../../core/render.js';
import { state } from '../../../core/state.js';
import { slideStepCount } from '../../../core/steps.js';
import { commit } from '../../../editor-core/edits.js';
import { isEditingMaster, session } from '../../../editor-core/session.js';
import { slideLayoutField } from './layouts.js';
import { masterSection, slideMasterField } from './masters.js';
import { renderThumbnailSectionHeaders } from './slideList.js';
import { sectionTitle, setSectionTitle, slideNotes, setSlideNotes } from '../../../core/versionTexts.js';
import { nonDefault } from '../../../core/gl/versions.js';
const propertiesPanel = document.getElementById('properties-body');

/** Shown when nothing is selected: the current slide's speaker notes. */
function slideSection(slide) {
    const steps = slideStepCount(slide);
    const names = sectionNames();
    return `
        <div class="prop-divider"></div>
        <div class="prop-group">
            <label for="slide-section" title="Typing here sets the section of this slide and of the following slides that were in the same section">Section (from this slide on)</label>
            <input type="text" id="slide-section" class="prop-control" list="slide-section-names" data-slide-prop="section"
                   value="${escapeHtml(sectionTitle(session.currentSlideIndex) || slide.section || '')}" placeholder="none — e.g. Introduction" spellcheck="false">
            <datalist id="slide-section-names">${names.map(n => `<option value="${escapeHtml(n)}">`).join('')}</datalist>
        </div>
        ${slideMasterField(slide)}
        ${slideLayoutField(slide, slide.master === 'none' ? null : (masterFor(slide) || {}).name)}
        <div class="prop-group">
            <label for="slide-notes">Speaker notes</label>
            <textarea id="slide-notes" class="prop-control slide-notes" rows="8" data-slide-prop="notes"
                      placeholder="Only you see these, in the presenter view.">${escapeHtml(slideNotes(slide))}</textarea>
        </div>
        <p class="prop-hint">${steps > 1
            ? `This slide builds up in ${steps} steps (set an object's <strong>Appears at step</strong> and <strong>Disappears after step</strong>; the <strong>step bar</strong> in the toolbar shows and edits one of them, or several: ← / →, Shift+click, Ctrl+← / →).`
            : 'To reveal objects one click at a time, select one and set <strong>Appears at step</strong>.'}</p>`;
}


// Slide-level fields (speaker notes) while nothing is selected.
propertiesPanel.addEventListener('input', (e) => {
    const key = e.target.dataset && e.target.dataset.slideProp;
    const slide = state.slides[session.currentSlideIndex];
    if (!key || !slide || key === 'master') return;
    if (key === 'section' && nonDefault(state).length && slide.section) {
        // another version shown: the section's name in it (core/versionTexts.js)
        setSectionTitle(session.currentSlideIndex, e.target.value.trim());
        commit();
        renderThumbnailSectionHeaders();
        return;
    }
    if (key === 'notes') {
        setSlideNotes(slide, e.target.value); // the version shown's
        commit();
        return;
    }
    if (key === 'section') {
        setSectionFrom(session.currentSlideIndex, e.target.value.trim());
        commit();
        renderThumbnailSectionHeaders();
        return;
    }
    if (e.target.value.trim() === '') delete slide[key];
    else slide[key] = e.target.value;
    commit();
});

/**
 * Sections are runs of slides (.section in the file). Setting one on a
 * slide changes it for that slide and the following slides that were
 * in the same section, i.e. "a new section starts here" / renaming.
 */
function setSectionFrom(index, name) {
    const old = state.slides[index].section || '';
    for (let i = index; i < state.slides.length && (state.slides[i].section || '') === old; i++) {
        if (name) state.slides[i].section = name;
        else delete state.slides[i].section;
    }
}


/** The panel with nothing selected (editor/docEditor.js panelPage): the master's, or the slide's. */
export function panelPage(slide) {
    if (isEditingMaster()) return masterSection();
    return slide ? slideSection(slide) : '';
}
