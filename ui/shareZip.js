// ============================================================
// ui/shareZip.js — 📦 Share as a zip: the project, the .gl files it
// links to (a site's pages) and every file they use in one .zip, to open
// the same talk on another computer with Gluon. Two choices for the
// links to originals (a figure or a data file that follows a file
// elsewhere on this computer):
//
//   Only local files (the default)  removed: only the copies go, and
//                     nothing in the zip tells where your files are
//   Relative paths    kept, written relative to the project, so they
//                     still follow on a computer laid out the same
//
// Then a report: what was removed or rewritten, files not found, fonts
// installed on this computer only. export/share.js plans the zip,
// backend/share_zip.py writes it.
// ============================================================

import { state, pyApi, serializeProject } from '../core/state.js';
import { loadProject } from '../core/project.js';
import { collect } from '../export/bundle.js';
import { planShare } from '../export/share.js';
import { libraryText } from '../core/macros.js';
import { computerFonts } from '../core/fonts.js';
import { escapeHtml } from '../core/render.js';
import { busy } from './busy.js';

const MODAL_ID = 'share-zip-modal';
const OPTIONAL = ['macros.tex', 'bibliography.bib']; // taken when there
const ui = { mode: 'local' };

const norm = (path) => String(path || '').replace(/\\/g, '/');
const folderOf = (path) => norm(path).replace(/\/[^/]*$/, '') || '/';

/** The .gl files to share, read: [{ abs, text, p, libraries, extra, folders }] and warnings (export/share.js planShare's docs). */
export async function readShareDocs(api = pyApi()) {
    const here = norm(state.projectPath);
    const { docs, warnings } = await collect(state, (path) => (norm(path) === here ? state : loadProject(path, api)));
    if (!docs.some(d => norm(d.abs) === here)) docs.unshift({ abs: here, p: state }); // a site's own file
    const out = [];
    for (const d of docs) {
        const p = d.p;
        const folder = folderOf(d.abs);
        let text = '';
        if (p === state) text = serializeProject();
        else {
            const res = await api.load_project_at(d.abs).catch(() => null);
            text = res && res.success ? res.content : '';
        }
        const libraries = {};
        for (const file of new Set([...(p.imports || []), ...(p.includes || []), ...Object.values(p._libraryImports || {}).flat()])) {
            if (p === state && (state._loadedLibraries || {})[file] !== null && Object.values(state.macros || {}).some(m => m.source === file)) {
                libraries[file] = libraryText(file); // as edited
                continue;
            }
            const res = await api.load_text_file(folder, file).catch(() => null);
            if (res && res.success) libraries[file] = res.content;
        }
        // files of figures/ and data/ the texts name (a plot's script reading one, too)
        const listed = await api.list_project_files(folder, [text, ...Object.values(libraries)].join('\n')).catch(() => null);
        const named = (listed && listed.success ? listed.files : []).filter(f => f.named).map(f => f.path);
        out.push({ abs: d.abs, text, p, libraries, extra: [...OPTIONAL, ...named], folders: ['fonts'] });
    }
    return { docs: out, warnings };
}

/** Plans and writes the zip (asks where): the report's facts, or null when cancelled. */
export async function shareZip(mode = 'local', api = pyApi()) {
    const { docs, warnings } = await readShareDocs(api);
    const plan = planShare(docs, { mode, name: (state.projectPath || '').replace(/^.*[\\/]/, '').replace(/\.gl$/i, '') || state.projectName });
    const res = await api.save_share_zip(plan.files, plan.texts, plan.folders, `${plan.top}.zip`, state.projectFolder);
    if (!res || !res.success) {
        if (res && res.error === 'Cancelled') return null;
        throw new Error(res ? res.error : 'not saved');
    }
    const optional = new RegExp(`(^|/)(${OPTIONAL.map(f => f.replace('.', '\\.')).join('|')})$`);
    return {
        path: res.path,
        written: res.written,
        files: docs.length,
        removed: plan.removed,
        relinked: plan.relinked,
        missing: (res.missing || []).filter(z => !optional.test(z)),
        fonts: computerFonts(state),
        warnings,
    };
}

function modal() {
    let m = document.getElementById(MODAL_ID);
    if (m) return m;
    m = document.createElement('div');
    m.id = MODAL_ID;
    m.className = 'modal-backdrop';
    document.body.appendChild(m);
    m.addEventListener('click', async (e) => {
        if (e.target === m || e.target.closest('[data-share-close]')) { m.classList.remove('show'); return; }
        const opt = e.target.closest('[data-share-mode]');
        if (opt) ui.mode = opt.dataset.shareMode;
        if (e.target.closest('[data-share-folder]')) {
            const api = pyApi();
            if (api && api.open_containing_folder) api.open_containing_folder(state.projectFolder, m.dataset.path);
            return;
        }
        if (!e.target.closest('[data-share-go]')) return;
        const go = e.target.closest('[data-share-go]');
        go.disabled = true;
        m.querySelector('.modal-error').textContent = '';
        try {
            const report = await busy('Sharing as a zip…', shareZip(ui.mode));
            if (report) showReport(m, report);
        } catch (err) {
            m.querySelector('.modal-error').textContent = `The zip could not be written: ${err.message || err}`;
        } finally {
            go.disabled = false;
        }
    });
    return m;
}

const list = (title, items, hint = '') => (items.length ? `
    <div class="settings-section-title">${escapeHtml(title)} (${items.length})</div>
    ${hint ? `<p class="prop-hint">${escapeHtml(hint)}</p>` : ''}
    <ul class="share-zip-list">${items.map(i => `<li>${i}</li>`).join('')}</ul>` : '');

function showReport(m, r) {
    m.dataset.path = r.path;
    const code = (s) => `<code>${escapeHtml(s)}</code>`;
    m.querySelector('.modal').innerHTML = `
        <h2>📦 Shared</h2>
        <p>${code(r.path)}: ${r.written} file${r.written === 1 ? '' : 's'}${r.files > 1 ? `, ${r.files} .gl files` : ''}.</p>
        ${list('Links to originals removed', r.removed.map(x => `${code(x.path)} <span class="prop-hint">${escapeHtml(x.file)}</span>`), r.removed.some(x => x.why) ? 'Only their copies are in the zip: they are on another drive, which no relative path reaches.' : 'Only their copies are in the zip.')}
        ${list('Links to originals made relative', r.relinked.map(x => `${code(x.to)} <span class="prop-hint">${escapeHtml(x.file)}</span>`), 'They follow their originals on a computer laid out the same.')}
        ${list('Not found, left out', r.missing.map(code))}
        ${list('Fonts installed on this computer only', r.fonts.map(escapeHtml), 'Not in the zip: another computer shows them in another font unless it has them (a text’s font menu → Add font files… copies one into the project).')}
        ${list('Warnings', r.warnings.map(escapeHtml))}
        <div class="modal-actions">
            <button class="btn btn-secondary" data-share-folder>📁 Open containing folder</button>
            <button class="btn btn-primary" data-share-close>Close</button>
        </div>`;
}

/** The dialog: which way the links to originals go, then Save zip…. */
export function openShareZip() {
    const m = modal();
    if (!state.projectPath || !state.projectFolder) {
        m.innerHTML = `<div class="modal"><h2>📦 Share as a zip</h2><p>Save the project first.</p><div class="modal-actions"><button class="btn btn-primary" data-share-close>Close</button></div></div>`;
        m.classList.add('show');
        return;
    }
    const option = (mode, title, hint) => `<label class="share-zip-option"><input type="radio" name="share-mode" data-share-mode="${mode}"${ui.mode === mode ? ' checked' : ''}>
        <span><b>${title}</b><br><span class="prop-hint">${hint}</span></span></label>`;
    m.innerHTML = `<div class="modal share-zip">
        <h2>📦 Share as a zip</h2>
        <p>The .gl files with every figure, data file, library and font they use, to open the same talk on another computer with Gluon. Files the talk needs from elsewhere on this computer are copied in.</p>
        <div class="settings-section-title">Copies that follow a file elsewhere</div>
        ${option('local', 'Only local files (recommended)', 'Only the copies go: they stop following their originals, and nothing in the zip tells where your files are.')}
        ${option('relative', 'Relative paths', 'They keep following their originals, written relative to the project (../../results/plot.png): on a computer laid out the same, they still update.')}
        <div class="modal-error"></div>
        <div class="modal-actions">
            <button class="btn btn-secondary" data-share-close>Cancel</button>
            <button class="btn btn-primary" data-share-go>Save zip…</button>
        </div>
    </div>`;
    m.classList.add('show');
}
