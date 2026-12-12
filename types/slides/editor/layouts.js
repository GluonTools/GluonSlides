// ============================================================
// types/slides/editor/layouts.js — A slide's layout in the editor
// (core/layouts.js, docs/layouts.md): the slide's panel (the layouts as
// pictures, its master's first; the layout's parameters; the title from
// the master), editing a layout and saving it (this project's
// layouts.gl, or the user's), a master's panel (the layouts it offers),
// and the layout of a new slide. Hanging objects from glues is the
// editor's (editor/layoutEditing.js), for any document type.
// ============================================================

import { state, allocateId } from '../../../core/state.js';
import { escapeHtml } from '../../../core/render.js';
import {
    getLayout, paramsFor, layoutBox, allLayouts, layoutsFor, gluesOf, layoutGlues, findGlue, glueRef,
    glueFor, canHang, masterShowsTitle, masterOf, GLUE_DEFAULTS,
    USER_LAYOUTS, getUserLayouts, setUserLayouts, layoutOrigin,
} from '../../../core/layouts.js';
import { createMaster, setSlideMaster } from '../../../core/masters.js';
import { loadImportedLibraries, saveChangedLibraries, saveUserLayouts } from '../../../core/macros.js';
import { session, currentSlide } from '../../../editor-core/session.js';
import { commit } from '../../../editor-core/edits.js';
import { freeElement } from '../../../editor/layoutEditing.js';

const rerender = () => import('../../../editor/editor.js').then(m => m.renderEditor());

const LABELS = { split: 'Column split (% of the slide)', space: 'Space between columns (%)', caption: 'Caption height (%)' };
const paramLabel = (k) => LABELS[k] || k;

/** A small picture of a layout: its glues, with their direction. */
export function layoutPreview(layout, { showTitle = true } = {}) {
    const W = 160, H = 90;
    const params = layout.params || {};
    const boxes = (layout.glues || []).filter(g => !g.on).map(g => {
        const b = layoutBox(g, params, W, H);
        const down = (g.dir || GLUE_DEFAULTS.dir) !== 'right';
        const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
        const arrow = down
            ? `M${cx} ${b.y + 6}V${b.y + b.height - 6}M${cx - 4} ${b.y + b.height - 10}L${cx} ${b.y + b.height - 6}L${cx + 4} ${b.y + b.height - 10}`
            : `M${b.x + 6} ${cy}H${b.x + b.width - 6}M${b.x + b.width - 10} ${cy - 4}L${b.x + b.width - 6} ${cy}L${b.x + b.width - 10} ${cy + 4}`;
        return `<rect x="${b.x}" y="${b.y}" width="${b.width}" height="${b.height}" rx="2" class="lp-glue"/><path d="${arrow}" class="lp-arrow"/>`;
    }).join('');
    const title = showTitle && layout.title !== 'own' ? `<rect x="8" y="4.5" width="144" height="10" rx="2" class="lp-title"/>` : '';
    return `<svg viewBox="0 0 ${W} ${H}" class="layout-preview" aria-hidden="true">${title}${boxes}</svg>`;
}

/** The slide's panel: its layout (pictures, the master's first), the layout's parameters, its title. */
export function slideLayoutField(slide, masterName) {
    if (session.editingMasterIndex !== null) return '';
    const { offered, others } = layoutsFor(masterName);
    const ORIGIN = { builtin: '', user: 'mine', project: 'this project' };
    const card = (l) => {
        const o = ORIGIN[layoutOrigin(l)];
        return `<button type="button" class="layout-card${l.name === slide.layout ? ' on' : ''}" data-layout-pick="${escapeHtml(l.name)}" title="${escapeHtml(l.label || l.name)} (${escapeHtml(l.name)}${o ? `, ${o}` : ', the app\'s'})">${layoutPreview(l)}<span>${escapeHtml(l.label || l.name)}${o ? ` <em class="layout-origin">${o}</em>` : ''}</span></button>`;
    };
    const none = `<button type="button" class="layout-card${slide.layout ? '' : ' on'}" data-layout-pick="" title="No layout: everything placed by hand"><svg viewBox="0 0 160 90" class="layout-preview"><path d="M60 30L100 60M100 30L60 60" class="lp-arrow"/></svg><span>None</span></button>`;
    const grid = (list) => `<div class="layout-cards">${list.map(card).join('')}</div>`;
    const editing = slide._editingLayout;
    if (editing) {
        const l = getLayout(editing.name);
        return `
        <div class="prop-group layout-editing">
            <label>Editing the layout <strong>${escapeHtml((l && l.label) || editing.name)}</strong></label>
            <p class="prop-hint">Its glues are on this slide now: move and resize them, change them in their panel, draw more (the toolbar's Glue menu). Saving changes every slide using it.</p>
            <select class="prop-control" id="layout-save-where" style="width: 100%; margin-bottom: 6px;" title="This project: its layouts.gl. All my projects: My layouts, in your settings folder"><option value="project">Save to this project</option><option value="user">Save for all my projects</option></select>
            <button class="btn btn-primary" data-layout-op="save-edit" style="width: 100%;">Save the layout ${escapeHtml(editing.name)}</button>
            <div class="prop-inline" style="margin-top: 6px;"><input type="text" class="prop-control" id="layout-new-name" placeholder="or a new name, e.g. my-columns" spellcheck="false"><button class="btn btn-secondary" data-layout-op="save-new">Save as new</button></div>
            <button class="btn btn-secondary" data-layout-op="cancel-edit" style="width: 100%; margin-top: 6px;">Cancel (keep the layout as it was)</button>
            <div class="prop-error" id="layout-save-error"></div>
        </div>`;
    }
    let html = `
        <div class="prop-group">
            <label title="A layout's glues arrange the slide's objects: no positions to set by hand">Layout${slide.layout ? `: <strong>${escapeHtml((getLayout(slide.layout) || {}).label || slide.layout)}</strong>` : ''}</label>
            <details class="layout-picker">
                <summary>${slide.layout ? 'Change the layout' : 'Choose a layout'}</summary>
                ${others.length ? `<div class="layout-group-label">This master's layouts</div>${grid(offered)}<div class="layout-group-label">Other layouts</div><div class="layout-cards">${none}${others.map(card).join('')}</div>` : `<div class="layout-cards">${none}${offered.map(card).join('')}</div>`}
            </details>
        </div>`;
    const layout = slide.layout ? getLayout(slide.layout) : null;
    if (slide.layout && !layout) html += `<p class="prop-hint">The layout <strong>${escapeHtml(slide.layout)}</strong> isn't defined (layouts.gl?).</p>`;
    const libraryButton = `<div class="prop-inline" style="margin-top: 6px;">
            <button class="btn btn-secondary" data-layout-op="open-library" style="flex: 1;" title="This project's layouts (its layouts.gl), as text in the source editor">✎ This project's layouts</button>
            <button class="btn btn-secondary" data-layout-op="open-user-library" style="flex: 1;" title="Your layouts for every project (layouts.gl in your settings folder), as text">✎ My layouts</button></div>`;
    if (!layout) {
        if ((slide.elements || []).some(el => el.type === 'glue')) {
            html += `<p class="prop-hint">This slide's glues can become a layout, for other slides to use.</p>
            <select class="prop-control" id="layout-save-where" style="width: 100%; margin-bottom: 6px;" title="This project: its layouts.gl. All my projects: My layouts, in your settings folder"><option value="project">Save to this project</option><option value="user">Save for all my projects</option></select>
            <div class="prop-inline"><input type="text" class="prop-control" id="layout-new-name" placeholder="layout name, e.g. my-columns" spellcheck="false"><button class="btn btn-secondary" data-layout-op="save-new">Save as a layout</button></div>
            <div class="prop-error" id="layout-save-error"></div>`;
        }
        return html + libraryButton;
    }
    const params = paramsFor(slide, layout);
    html += Object.keys(layout.params || {}).filter(k => Number.isFinite(Number(layout.params[k]))).map(k => `
        <div class="prop-group">
            <label title="This slide's value (the layout's: ${escapeHtml(String(layout.params[k]))}); empty: the layout's">${escapeHtml(paramLabel(k))}</label>
            <input type="number" class="prop-control" step="1" data-layout-param="${escapeHtml(k)}"
                   value="${slide.layoutParams && slide.layoutParams[k] !== undefined ? escapeHtml(String(params[k])) : ''}" placeholder="${escapeHtml(String(layout.params[k]))}">
        </div>`).join('');
    // the title: the master's (\slidetitle), or the layout's own (title slides)
    const masterTitle = masterShowsTitle(slide);
    if (layout.title !== 'own' && !masterTitle) {
        html += `<p class="prop-hint">The slide's title comes from its master (a text showing <code>\\slidetitle</code>), which has none yet.</p>
            <button class="btn btn-secondary" data-layout-op="master-title" style="width: 100%;">＋ Put the slide title on the master</button>`;
    } else if (layout.title === 'own' && masterTitle) {
        html += `<p class="prop-hint">This layout has its own title, but the slide's master shows one too.</p>
            <button class="btn btn-secondary" data-layout-op="no-master" style="width: 100%;">No master for this slide</button>`;
    }
    const free = (slide.elements || []).filter(el => !el.on && canHang(el) && el.type !== 'glue').length;
    html += `<p class="prop-hint">Objects hang from the layout's glues, in order (dashed on the canvas). Drag one onto another glue to move it; drop it outside them, resize it or nudge it with the arrows and it becomes free (placed by hand). Hold <strong>Alt</strong> while dragging to keep it as it is.</p>`;
    if (free) html += `<button class="btn btn-secondary" data-layout-op="all-in" style="width: 100%;">⇩ Hang the ${free} free object${free === 1 ? '' : 's'} from the layout</button>`;
    html += `<button class="btn btn-secondary" data-layout-op="edit" style="width: 100%; margin-top: 6px;" title="Its glues come on this slide to move, resize and change; then save the layout (every slide using it changes) or save it as a new one">✎ Edit this layout</button>`;
    html += `<button class="btn btn-secondary" data-layout-op="own" style="width: 100%; margin-top: 6px;" title="Copies the layout's glues onto this slide, to change them here only">Make the layout this slide's own</button>`;
    return html + libraryButton;
}

/** A master's panel: the layouts its slides are offered first. */
export function masterLayoutsField(master) {
    const chosen = String(master.layouts || '').split(',').map(s => s.trim()).filter(Boolean);
    return `
        <div class="prop-group">
            <label title="Its slides are offered these layouts first (none ticked: all of them)">Layouts it offers</label>
            <div class="layout-choices">${allLayouts().map(l => `
                <label class="prop-check"><input type="checkbox" data-master-layout="${escapeHtml(l.name)}" ${chosen.includes(l.name) ? 'checked' : ''}> ${escapeHtml(l.label || l.name)}</label>`).join('')}
            </div>
        </div>`;
}

/** The slide takes layout `name` (or none): its objects move to the new layout's glues. */
export function setLayout(slide, name) {
    const before = gluesOf(slide);
    const hadLayoutGlue = (el) => { const g = el.on && findGlue(before, el.on); return g && g.layout; };
    const was = slide.layout;
    if (name) slide.layout = name; else delete slide.layout;
    if (slide.layoutParams && was !== slide.layout) delete slide.layoutParams;
    const els = slide.elements || [];
    if (!slide.layout) { els.forEach(el => { if (hadLayoutGlue(el)) freeElement(el); }); return; }
    const after = gluesOf(slide);
    const nothingHung = !els.some(el => el.on);
    els.forEach(el => {
        if (el.type === 'glue' || !canHang(el)) return;
        // hanging from the old layout: the glue of the same name, else the first that takes it;
        // a slide that had no layout: its objects all hang from the new one
        if (hadLayoutGlue(el) || (!was && nothingHung)) {
            const same = el.on && findGlue(after, el.on);
            const g = same && same.layout ? same : glueFor(slide, el);
            if (g) el.on = glueRef(g); else freeElement(el);
        }
    });
}

/**
 * Copies the layout's glues onto the slide (glue elements, where they are
 * now) and drops the layout. Editing the layout: the slide remembers it
 * (not saved), so its glues can be saved back to it, or given up.
 */
function makeOwn(slide, { editing = false } = {}) {
    const layout = getLayout(slide.layout);
    // editing: the layout's name, its parameters (a "Save as new" starts from them), the slide's
    // values, and the slide's own glues (not part of the layout: left out of it, and kept by Cancel)
    if (editing && layout) {
        slide._editingLayout = {
            name: layout.name, layoutParams: { ...(layout.params || {}) },
            params: slide.layoutParams ? { ...slide.layoutParams } : null,
            ownGlues: (slide.elements || []).filter(el => el.type === 'glue').map(el => el.id),
        };
    }
    const glues = layoutGlues(slide);
    const made = glues.map((g, i) => {
        const el = { type: 'glue', id: allocateId(), name: g.name, x: Math.round(g.x), y: Math.round(g.y), width: Math.round(g.width), height: Math.round(g.height) };
        if (editing && layout) { el._spec = layout.glues[i]; el._box = { x: el.x, y: el.y, width: el.width, height: el.height }; }
        ['dir', 'align', 'pack', 'fit', 'wrap', 'accepts', 'on'].forEach(k => { if (g[k] !== undefined && g[k] !== GLUE_DEFAULTS[k]) el[k] = g[k]; });
        if (Math.round(g.gap) !== GLUE_DEFAULTS.gap) el.gap = Math.round(g.gap);
        return el;
    });
    slide.elements.unshift(...made); // in the layout's order

    delete slide.layout;
    delete slide.layoutParams;
}

const LAYOUT_NAME_RE = /^[A-Za-z][\w-]*$/;

/** The slide's glue elements saved as layout `name` in layouts.gl; the slide then uses it. Returns an error or ''. */
export async function saveAsLayout(slide, name, label = '', { where = 'project' } = {}) {
    name = String(name || '').trim();
    if (!LAYOUT_NAME_RE.test(name)) return 'A layout name: letters, digits, - or _ (starting with a letter).';
    const editing = slide._editingLayout;
    // editing a layout: its glues (copied, or drawn meanwhile), not the slide's own from before
    const glueEls = (slide.elements || []).filter(el => el.type === 'glue' && !(editing && (editing.ownGlues || []).includes(el.id)));
    if (!glueEls.length) return 'Draw some glues first (the toolbar\'s Glue menu).';
    // every glue named (what hangs from it by id now names it)
    glueEls.forEach((g, i) => {
        if (g.name) return;
        let n = `glue${i + 1}`;
        while (glueEls.some(x => x.name === n)) n += 'b';
        const old = String(g.id);
        g.name = n;
        slide.elements.forEach(x => { if (x.on === old) x.on = n; });
    });
    const W = state.slideWidth, H = state.slideHeight, scale = W / 1920;
    const pct = (v, D) => Math.round(Number(v) / D * 1000) / 10;
    const glues = glueEls.map(g => {
        const spec = { name: g.name };
        if (!g.on) {
            ['x', 'y', 'width', 'height'].forEach(k => {
                // unchanged since it was copied from the layout: its formula (=split…) kept
                if (g._spec && g._box && Math.abs(Number(g[k]) - g._box[k]) < 1) spec[k] = g._spec[k];
                else spec[k] = pct(g[k], k === 'x' || k === 'width' ? W : H);
            });
        }
        ['dir', 'align', 'pack', 'fit', 'wrap', 'accepts', 'on'].forEach(k => { if (g[k] !== undefined && g[k] !== '') spec[k] = g[k]; });
        if (g.gap !== undefined && g.gap !== '') spec.gap = Math.round(Number(g.gap) / scale);
        return spec;
    });
    const prev = getLayout(name);
    // its parameters: the layout's of that name, else (saved as new) those of the layout being edited
    const params = prev ? { ...(prev.params || {}) } : editing && editing.layoutParams ? { ...editing.layoutParams } : {};
    const layout = { name, label: label || (prev && prev.label) || name, params, glues, source: where === 'user' ? 'user' : 'layouts.gl' };
    if (prev && prev.title === 'own') layout.title = 'own';
    if (where === 'user') {
        // for every project: the user's layouts (their settings folder); the project's own of that name goes, or it would win
        setUserLayouts([...getUserLayouts().filter(l => l.name !== name), layout]);
        state.layouts = (state.layouts || []).filter(l => l.name !== name);
        await saveUserLayouts();
    } else {
        if (!(state.imports || []).includes('layouts.gl')) {
            state.imports = [...(state.imports || []), 'layouts.gl'];
            await loadImportedLibraries(); // what layouts.gl already holds, before adding to it
        }
        state.layouts = [...(state.layouts || []).filter(l => l.name !== name), layout];
    }
    slide.elements = slide.elements.filter(el => !glueEls.includes(el));
    slide.layout = name;
    if (editing && editing.params) slide.layoutParams = editing.params; // the slide's values (same parameters)
    else delete slide.layoutParams;
    delete slide._editingLayout;
    commit();
    await saveChangedLibraries();
    return '';
}

/** Gives up editing the layout: the copied glues go, the slide uses the layout as before. */
function cancelLayoutEdit(slide) {
    const editing = slide._editingLayout;
    if (!editing) return;
    // the glues copied from the layout or drawn meanwhile go; the slide's own from before stay
    const own = new Set(editing.ownGlues || []);
    slide.elements = slide.elements.filter(el => !(el.type === 'glue' && (el._spec || (editing.ownGlues && !own.has(el.id)))));
    slide.layout = editing.name;
    if (editing.params) slide.layoutParams = editing.params;
    delete slide._editingLayout;
}

/** A text with the slide's title at the top of the slide's master (a master made if there is none). */
function titleOnMaster(slide) {
    let m = masterOf(slide);
    if (!m) {
        if (!(state.masters || []).length) createMaster();
        m = state.masters[0];
        if (slide.master === 'none') setSlideMaster(slide, m.name);
    }
    const W = state.slideWidth, H = state.slideHeight;
    m.elements.push({
        type: 'text', id: allocateId(), x: Math.round(0.05 * W), y: Math.round(0.05 * H), width: Math.round(0.9 * W), height: Math.round(0.12 * H),
        content: '\\slidetitle', fontSize: Math.round(60 * W / 1920), textAlign: 'left',
    });
}

/** The slide's and the master's layout controls in the panel (change and click); true if handled (redraw). */
export function onSlideLayoutPanel(e) {
    const t = e.target;
    const slide = currentSlide();
    if (!slide) return false;
    const opNode = t.closest && t.closest('[data-layout-op]');
    const op = opNode ? opNode.dataset.layoutOp : null;
    const pick = t.closest && t.closest('[data-layout-pick]');
    if (e.type === 'click' && pick) { setLayout(slide, pick.dataset.layoutPick); return true; }
    if (e.type === 'change' && t.dataset.layoutParam) {
        const k = t.dataset.layoutParam;
        slide.layoutParams = { ...(slide.layoutParams || {}) };
        if (t.value === '' || !Number.isFinite(Number(t.value))) delete slide.layoutParams[k];
        else slide.layoutParams[k] = Number(t.value);
        if (!Object.keys(slide.layoutParams).length) delete slide.layoutParams;
        return true;
    }
    if (e.type === 'change' && t.dataset.masterLayout !== undefined) {
        const master = state.masters[session.editingMasterIndex];
        if (!master) return false;
        const names = [...document.querySelectorAll('[data-master-layout]')].filter(c => c.checked).map(c => c.dataset.masterLayout);
        if (names.length) master.layouts = names.join(',');
        else delete master.layouts;
        return true;
    }
    if (e.type !== 'click') return false;
    if (op === 'all-in') {
        (slide.elements || []).filter(x => !x.on && canHang(x) && x.type !== 'glue').forEach(x => { const g = glueFor(slide, x); if (g) x.on = glueRef(g); });
        return true;
    }
    if (op === 'own') { makeOwn(slide); return true; }
    if (op === 'edit') { makeOwn(slide, { editing: true }); return true; }
    if (op === 'cancel-edit') { cancelLayoutEdit(slide); return true; }
    if (op === 'open-library') { import('../../../editor/inspector/index.js').then(m => m.openLibraryFile('layouts.gl')); return false; }
    if (op === 'open-user-library') { import('../../../editor/inspector/index.js').then(m => m.openLibraryFile(USER_LAYOUTS)); return false; }
    if (op === 'save-edit' || op === 'save-new') {
        const name = op === 'save-edit' ? slide._editingLayout.name : (document.getElementById('layout-new-name') || {}).value;
        const where = (document.getElementById('layout-save-where') || {}).value || 'project';
        saveAsLayout(slide, name, '', { where }).then(err => {
            if (err) { const box = document.getElementById('layout-save-error'); if (box) box.textContent = err; return; }
            rerender();
        });
        return false;
    }
    if (op === 'master-title') { titleOnMaster(slide); return true; }
    if (op === 'no-master') { setSlideMaster(slide, 'none'); return true; }
    return false;
}

/** A new slide after `prev`: the same layout as it (after a title or section slide: title and content). */
export function layoutForNewSlide(prev) {
    if (!prev || !prev.layout) return null;
    const l = getLayout(prev.layout);
    if (l && l.title === 'own') return getLayout('title-content') ? 'title-content' : null;
    return prev.layout;
}
