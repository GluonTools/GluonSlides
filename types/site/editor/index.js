// ============================================================
// types/site/editor/index.js — The site type's editor parts
// (editor/docEditor.js). A site draws nothing: the workspace (and the
// sidebar) shows its lines in order, as cards: the home page, groups
// (.section in the file), entries. A card is
//   clicked        selected: the properties pane shows it (title in the
//                  menu, home page or entry, section, file)
//   double-clicked opened (a tab); a section: renamed
//   dragged        moved (a section with its pages; dropped under a
//                  section's heading: into that section)
//   right-clicked  Open, Make home page, Move to section, Copy link,
//                  Remove from site…
// New page / New talk make a .gl next to the site's (sharing its
// folder: figures, bibliography, fonts) and add it; Add existing… picks
// one. With nothing selected the pane sets the menu (tabs on top, a
// list on the side, none). The site file keeps the lines
// (types/site/lang.js); types/site/site.js edits them.
// ============================================================

import { state, pyApi } from '../../../core/state.js';
import { escapeHtml } from '../../../core/render.js';
import { resolveLinkPath } from '../../../core/links.js';
import { siteRelative, moveItem, setHome, sectionAt, moveToSection, sectionNames, menuPlace } from '../site.js';
import { newProjectText } from '../../../core/project.js';
import { flashSaveIndicator } from '../../../editor-core/saving.js';
import { commit } from '../../../editor-core/edits.js';
import { registerDocEditor } from '../../../editor/docEditor.js';
import { source } from './source.js';
import { SITE_TUTORIAL_FILES } from '../tutorial.js';
import { renderEditor } from '../../../editor/editor.js';
import { openMenu } from '../../../editor/inspector/contextMenu.js';
import { copyLinkTo } from '../../../editor/linkClipboard.js';

const DRAG_THRESHOLD_PX = 5;
const KIND_ICONS = { slides: '▭', page: '▯', site: '⧉' };

const site = () => {
    if (!state.site || !Array.isArray(state.site.items)) state.site = { items: [] };
    return state.site;
};

// What is selected (an item's index), and a New page / talk being named: per site object (each tab has its own).
const ui = new WeakMap();
const view = () => {
    const s = site();
    if (!ui.has(s)) ui.set(s, { selected: null, creating: null, renaming: null });
    return ui.get(s);
};

function changed() {
    commit({ redraw: 'all' });
}

// ---------- the files' kinds (page, talk), read from them ----------

const kinds = new Map(); // path -> 'page' | 'slides' | … | null (missing)
async function readKind(file) {
    const path = resolveLinkPath(state.projectFolder, file);
    if (kinds.has(path)) return;
    kinds.set(path, undefined);
    const api = pyApi();
    const cut = path.lastIndexOf('/');
    const res = api && state.projectFolder ? await api.load_text_file(path.slice(0, cut) || '/', path.slice(cut + 1)).catch(() => null) : null;
    const m = res && res.success ? String(res.content).match(/^\.project\b.*?(?:^|\s)type:([\w-]+)/m) : null;
    kinds.set(path, res && res.success ? (m ? (m[1] === 'slide' ? 'slides' : m[1]) : 'slides') : null);
    if (document.body.dataset.docType === 'site') renderEditor();
}
function kindOf(file) {
    if (!state.projectFolder) return undefined;
    const path = resolveLinkPath(state.projectFolder, file);
    if (!kinds.has(path)) readKind(file);
    return kinds.get(path);
}

// ---------- actions ----------

async function openFile(file) {
    if (!state.projectFolder) return;
    const { openProjectByPath } = await import('../../../ui/project.js');
    await openProjectByPath(resolveLinkPath(state.projectFolder, file));
}

function select(index) {
    view().selected = index;
    view().creating = null;
    renderEditor();
}

/** Adds an entry for `file` after the selected item (or at the end); the first is the home page. */
function addItem(file) {
    const s = site();
    if (s.items.some(i => i.file === file)) { flashSaveIndicator(`${file} is in the site already`); return false; }
    const item = { kind: s.items.some(i => i.kind === 'home') ? 'entry' : 'home', file };
    const sel = view().selected;
    const at = sel !== null && s.items[sel] ? sel + 1 : s.items.length;
    s.items.splice(at, 0, item);
    view().selected = at;
    view().creating = null;
    changed();
    return true;
}

/** Add existing…: a .gl chosen from disk. */
async function addExisting() {
    const api = pyApi();
    if (!api || !state.projectFolder) { flashSaveIndicator('Save the site first'); return; }
    const res = await api.load_project();
    if (!res || !res.success || !res.path) return;
    addItem(siteRelative(state.projectFolder, String(res.path).replace(/\\/g, '/')));
}

/** New page / New talk: a .gl named `name` next to the site's, added to it. */
async function createFile(type, name) {
    const api = pyApi();
    const clean = String(name || '').trim();
    if (!clean) return 'Give it a name.';
    if (!api || !state.projectFolder) return 'Save the site first.';
    const file = `${clean.replace(/[\s\\/:*?"<>|]+/g, '_')}.gl`;
    const there = await api.load_text_file(state.projectFolder, file).catch(() => null);
    if (there && there.success) return `${file} exists already: Add existing… adds it.`;
    const res = await api.save_text_file(state.projectFolder, file, newProjectText(type, clean));
    if (!res || !res.success) return `Could not write ${file}: ${res ? res.error : 'no answer'}`;
    kinds.set(resolveLinkPath(state.projectFolder, file), type);
    addItem(file);
    flashSaveIndicator(`${file} created ✓`);
    return null;
}

function addSection() {
    const s = site();
    const names = new Set(sectionNames(s));
    let n = 1;
    while (names.has(`Group ${n}`)) n++;
    s.items.push({ kind: 'section', name: `Group ${n}` });
    view().selected = s.items.length - 1;
    view().renaming = s.items.length - 1;
    changed();
}

function removeItem(index) {
    site().items.splice(index, 1); // a section: its pages join the one before; a page: the file stays
    view().selected = null;
    changed();
}

function itemMenu(index, at) {
    const s = site();
    const item = s.items[index];
    if (!item) return;
    if (item.kind === 'section') {
        openMenu(at, [
            { icon: '✎', label: 'Rename', run: () => { view().selected = index; view().renaming = index; renderEditor(); } },
            { icon: '×', label: 'Remove the group (its pages stay)', run: () => removeItem(index) },
        ]);
        return;
    }
    const here = sectionAt(s, index);
    openMenu(at, [
        { icon: '↗', label: 'Open', run: () => openFile(item.file) },
        item.kind === 'home'
            ? { icon: '⌂', label: 'The home page', disabled: true, run: () => {} }
            : { icon: '⌂', label: 'Make it the home page', run: () => { setHome(s, index); changed(); } },
        '-',
        ...(item.kind === 'home' ? [] : [
            ...sectionNames(s).filter(n => n !== here).map(n => ({ icon: '→', label: `Move to “${n}”`, run: () => { moveToSection(s, index, n); view().selected = null; changed(); } })),
            ...(here ? [{ icon: '→', label: 'Move out of its group', run: () => { moveToSection(s, index, ''); view().selected = null; changed(); } }] : []),
        ]),
        { icon: '🔗', label: 'Copy link', run: () => copyLinkTo(resolveLinkPath(state.projectFolder, item.file), { title: item.title || item.file.replace(/^.*\//, '').replace(/\.gl$/i, '') }) },
        '-',
        { icon: '×', label: 'Remove from the site (the file stays)', run: () => removeItem(index) },
    ]);
}

// ---------- the cards ----------

function cardsMarkup(where) {
    const s = site();
    const v = view();
    if (!s.items.length) return '<p class="prop-hint site-empty">No pages yet: <strong>New page</strong>, <strong>New talk</strong> or <strong>Add existing…</strong> (the first is the home page).</p>';
    return s.items.map((item, index) => {
        const sel = v.selected === index ? ' selected' : '';
        if (item.kind === 'section') {
            const name = v.renaming === index && where === 'main'
                ? `<input class="site-rename" data-rename="${index}" value="${escapeHtml(item.name)}" spellcheck="false">`
                : `<span class="site-section-name">${escapeHtml(item.name || '(end of group)')}</span>`;
            return `<div class="site-item site-section${sel}" data-index="${index}" title="Drag to move it with its pages; double-click to rename">${name}</div>`;
        }
        const kind = kindOf(item.file);
        const icon = kind === null ? '⚠' : KIND_ICONS[kind] || '·';
        const title = item.title ? `${escapeHtml(item.title)} <span class="site-file">${escapeHtml(item.file)}</span>` : escapeHtml(item.file);
        return `<div class="site-item site-entry${item.kind === 'home' ? ' home' : ''}${sel}${kind === null ? ' missing' : ''}" data-index="${index}" title="${kind === null ? `${escapeHtml(item.file)} isn't there` : 'Double-click to open; drag to move; right-click for more'}">
            <span class="site-kind" title="${kind === 'slides' ? 'A talk (slides)' : kind === 'page' ? 'A page' : ''}">${icon}</span>
            <span class="site-title">${title}</span>
            ${item.kind === 'home' ? '<span class="site-home-badge">Home</span>' : ''}
        </div>`;
    }).join('');
}

const buttons = `<div class="site-buttons">
    <button type="button" class="sidebar-btn" data-site-new="page" title="A new page, next to the site's file">＋ New page</button>
    <button type="button" class="sidebar-btn" data-site-new="slides" title="A new talk (slides), next to the site's file">＋ New talk</button>
    <button type="button" class="sidebar-btn" data-site-add title="A .gl already on disk">Add existing…</button>
    <button type="button" class="sidebar-btn" data-site-section title="A group of pages: a tab with a dropdown in the top menu, a heading in the side menu">＋ Group</button>
</div>`;

/** Clicks, double-clicks, drags and right-clicks on the cards of `root`. */
function wire(root) {
    root.querySelectorAll('[data-site-new]').forEach(b => b.addEventListener('click', () => {
        view().creating = b.dataset.siteNew;
        view().selected = null;
        renderEditor();
        document.getElementById('site-new-name')?.focus();
    }));
    root.querySelectorAll('[data-site-add]').forEach(b => b.addEventListener('click', addExisting));
    root.querySelectorAll('[data-site-section]').forEach(b => b.addEventListener('click', addSection));
    root.querySelectorAll('[data-rename]').forEach(input => {
        const done = (save) => {
            const i = Number(input.dataset.rename);
            const item = site().items[i];
            view().renaming = null;
            if (save && item && input.value.trim() && input.value.trim() !== item.name) { item.name = input.value.trim(); changed(); } else renderEditor();
        };
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); e.stopPropagation(); });
        input.addEventListener('blur', () => done(true));
        setTimeout(() => { input.focus(); input.select(); }, 0);
    });
    root.querySelectorAll('.site-item').forEach(card => {
        const index = Number(card.dataset.index);
        card.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            view().selected = index;
            renderEditor();
            itemMenu(index, { x: e.clientX, y: e.clientY });
        });
        card.addEventListener('pointerdown', (e) => {
            if (e.button !== 0 || e.target.closest('input')) return;
            startDrag(e, card, index, root);
        });
    });
}

/** A click selects; a second one on the same card soon after opens it (a section: renames it). The cards are drawn
 * again after the first click, so the browser's dblclick (same element twice) can't be used. */
const DOUBLE_CLICK_MS = 400;
let lastClick = { index: null, at: 0 };
function clicked(index) {
    const double = lastClick.index === index && Date.now() - lastClick.at < DOUBLE_CLICK_MS;
    lastClick = double ? { index: null, at: 0 } : { index, at: Date.now() };
    const item = site().items[index];
    if (!double || !item) { select(index); return; }
    if (item.kind === 'section') { view().renaming = index; renderEditor(); } else openFile(item.file);
}

/** Click (select) or click-hold-drag (move) on a card. */
function startDrag(e, card, index, root) {
    const start = { x: e.clientX, y: e.clientY };
    let dragging = false;
    let target = null;
    const marker = document.createElement('div');
    marker.className = 'site-drop-marker';
    const cards = () => [...root.querySelectorAll('.site-item')].filter(c => c !== card);
    const move = (ev) => {
        if (!dragging) {
            if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < DRAG_THRESHOLD_PX) return;
            dragging = true;
            card.classList.add('dragging');
        }
        // before the first card whose middle is below the pointer (else: the end)
        const next = cards().find(c => { const r = c.getBoundingClientRect(); return ev.clientY < r.top + r.height / 2; });
        target = next ? Number(next.dataset.index) : site().items.length;
        if (next) next.before(marker); else (cards().pop() || card).after(marker);
    };
    const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        marker.remove();
        card.classList.remove('dragging');
        if (!dragging) { clicked(index); return; }
        if (target !== null && moveItem(site(), index, target)) {
            view().selected = null;
            changed();
        }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
}

// ---------- the parts ----------

function renderSidebar(list) {
    const heading = document.querySelector('.sidebar-header h3');
    if (heading) heading.textContent = 'Site';
    list.innerHTML = `<div class="site-list">${cardsMarkup('side')}</div>`;
    wire(list);
}

/** The workspace: the site's lines as cards. */
function beforeCanvas() {
    const ws = document.getElementById('workspace-area');
    if (!ws) return;
    let main = ws.querySelector('.site-overview');
    if (!main) {
        main = document.createElement('div');
        main.className = 'site-overview';
        ws.appendChild(main);
    }
    main.innerHTML = `<h2>${escapeHtml(state.projectName || 'Site')}</h2>
        <p class="prop-hint">Its pages and talks in the order of the menu. Click: its properties; double-click: open it; drag: move it (a group moves with its pages); right-click: more. <strong>HTML</strong> (bottom left) exports them all, each with the site's menu.</p>
        ${buttons}
        <div class="site-cards">${cardsMarkup('main')}</div>`;
    wire(main);
}

/** The properties pane: the selected card, or naming a new page / talk. */
function panelPage() {
    const v = view();
    const s = site();
    if (v.creating) {
        const what = v.creating === 'page' ? 'page' : 'talk';
        return `<div class="prop-divider"></div>
            <div class="prop-group">
                <label for="site-new-name">New ${what}: its name</label>
                <input type="text" id="site-new-name" class="prop-control" placeholder="${what === 'page' ? 'e.g. Method' : 'e.g. Group meeting'}" spellcheck="false">
            </div>
            <p class="prop-hint">A <code>.gl</code> of that name, next to the site's file (sharing its figures, bibliography and fonts), added after the selected card.</p>
            <div class="prop-inline"><button type="button" class="btn btn-primary" data-site-create>Create</button><button type="button" class="btn btn-secondary" data-site-cancel>Cancel</button></div>
            <div class="modal-error" id="site-new-error"></div>`;
    }
    const item = v.selected !== null ? s.items[v.selected] : null;
    if (!item) {
        const n = s.items.filter(i => i.kind !== 'section').length;
        const place = menuPlace(s);
        const option = (value, label) => `<option value="${value}"${place === value ? ' selected' : ''}>${label}</option>`;
        const hint = {
            top: 'Tabs across the top of each page: a page on its own is a tab, a group of two or more pages a tab with a dropdown (a group of one: a tab with the group\'s name). On a phone: ☰.',
            side: 'A list down the left of each page, groups as headings, with previous / next under the page: for pages read in order (a course, notes).',
            none: 'No menu: link the pages yourself (buttons, links in text).',
        }[place];
        return `<div class="prop-divider"></div>
            <div class="prop-group"><label>The menu</label>
                <select class="prop-control" data-site-prop="menu">${option('top', 'Tabs on top')}${option('side', 'A list on the side')}${option('none', 'None')}</select></div>
            <p class="prop-hint">${hint} Talks get a corner link back to the site.</p>
            <p class="prop-hint">This site lists ${n} file${n === 1 ? '' : 's'}. Click one for its properties.</p>`;
    }
    if (item.kind === 'section') {
        return `<div class="prop-divider"></div>
            <div class="prop-group"><label>Group</label>
            <input type="text" class="prop-control" data-site-prop="name" value="${escapeHtml(item.name)}" spellcheck="false"></div>
            <p class="prop-hint">The pages after it (up to the next group) together: in the top menu a tab with a dropdown (two or more pages), or a tab with this name (one page); in the side menu a heading over them.</p>`;
    }
    const here = sectionAt(s, v.selected);
    const kind = kindOf(item.file);
    return `<div class="prop-divider"></div>
        <div class="prop-group"><label title="The page's name in the site's menu (empty: its own title)">Title in the menu</label>
            <input type="text" class="prop-control" data-site-prop="title" value="${escapeHtml(item.title || '')}" placeholder="its own title" spellcheck="false"></div>
        <div class="prop-group"><label>In the site</label>
            <select class="prop-control" data-site-prop="kind">
                <option value="home"${item.kind === 'home' ? ' selected' : ''}>The home page (.home)</option>
                <option value="entry"${item.kind === 'entry' ? ' selected' : ''}>An entry (.entry)</option>
            </select></div>
        ${item.kind === 'home' ? '' : `<div class="prop-group"><label>Group</label>
            <select class="prop-control" data-site-prop="section">
                <option value=""${here ? '' : ' selected'}>none</option>
                ${sectionNames(s).map(n => `<option value="${escapeHtml(n)}"${n === here ? ' selected' : ''}>${escapeHtml(n)}</option>`).join('')}
            </select></div>`}
        <div class="prop-group"><label>File</label>
            <div class="prop-inline"><input type="text" class="prop-control" value="${escapeHtml(item.file)}" readonly>
            <button type="button" class="sidebar-btn" data-site-open title="Open it (a tab)">Open ↗</button></div></div>
        <p class="prop-hint">${kind === null ? `<strong>${escapeHtml(item.file)} isn't there.</strong>` : kind === 'slides' ? 'A talk (slides): exported with its slide viewer, linked from the menu.' : kind === 'page' ? 'A page: exported with the site\'s menu and previous / next.' : ''}</p>`;
}

// The pane's fields (installed once; they act on the open site only).
const pane = document.getElementById('properties-body');
pane?.addEventListener('change', (e) => {
    if (document.body.dataset.docType !== 'site') return;
    const field = e.target.closest('[data-site-prop]');
    const v = view();
    const s = site();
    const item = v.selected !== null ? s.items[v.selected] : null;
    if (field && field.dataset.siteProp === 'menu') {
        s.menu = { ...(s.menu || {}), place: field.value };
        changed();
        return;
    }
    if (!field || !item) return;
    const prop = field.dataset.siteProp;
    if (prop === 'kind') {
        if (field.value === 'home') setHome(s, v.selected); else if (item.kind === 'home') item.kind = 'entry';
    } else if (prop === 'section') {
        moveToSection(s, v.selected, field.value);
        v.selected = s.items.indexOf(item);
    } else return;
    changed();
});
pane?.addEventListener('input', (e) => {
    if (document.body.dataset.docType !== 'site') return;
    const field = e.target.closest('[data-site-prop="title"], [data-site-prop="name"]');
    const item = view().selected !== null ? site().items[view().selected] : null;
    if (!field || !item) return;
    const value = field.value.trim();
    if (field.dataset.siteProp === 'name') { if (value) item.name = value; } else if (value) item.title = value; else delete item.title;
    commit();
    const ws = document.getElementById('workspace-area');
    if (ws) beforeCanvas(); // the cards follow (the pane keeps its focus)
    const list = document.getElementById('slides-thumb-list');
    if (list) renderSidebar(list);
});
pane?.addEventListener('click', async (e) => {
    if (document.body.dataset.docType !== 'site') return;
    if (e.target.closest('[data-site-open]')) {
        const item = site().items[view().selected];
        if (item && item.file) openFile(item.file);
    } else if (e.target.closest('[data-site-cancel]')) {
        view().creating = null;
        renderEditor();
    } else if (e.target.closest('[data-site-create]')) {
        const error = await createFile(view().creating, document.getElementById('site-new-name')?.value);
        const out = document.getElementById('site-new-error');
        if (error && out) out.textContent = error;
    }
});
pane?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.id === 'site-new-name') pane.querySelector('[data-site-create]')?.click();
});

registerDocEditor('site', {
    source,
    // a site is made of files: written in a temporary folder, site.gl opened
    tutorial: {
        label: 'A site', icon: '⧉', files: SITE_TUTORIAL_FILES, open: 'site.gl',
        opened: 'Site tutorial: double-click "Start here" to open it',
    },
    renderSidebar,
    beforeCanvas,
    fitCanvas: () => true, // no canvas
    panelPage,
    // ▶ Preview starts at the selected page (ui/preview.js); a section: its first page
    previewStart: () => {
        const items = site().items || [];
        const i = view().selected;
        if (i === null || !items[i]) return null;
        if (items[i].file) return items[i].file;
        const next = items.slice(i + 1).find(it => it.file || it.kind === 'section');
        return next && next.file ? next.file : null;
    },
    escape: () => { if (view().selected === null && !view().creating) return false; view().selected = null; view().creating = null; renderEditor(); return true; },
});
