// ============================================================
// ui/homeManage.js — The start screen's housekeeping:
//   - a recent project forgotten (its files stay), or deleted for good after
//     an "are you sure?" naming its folder, its files and their size
//     (backend: forget_recent_project, project_delete_info, delete_project);
//   - the downloaded components (PDF import, equations reader, translator and
//     its language models): the space each takes as a bar, each removable
//     (backend: extras_usage, remove_extra).
// ============================================================

import { escapeHtml } from '../core/render.js';
import { pyApi } from '../core/pyApi.js';

export function formatBytes(n) {
    n = Number(n) || 0;
    if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
    if (n < 1024 * 1024 * 1024) return `${Math.round(n / (1024 * 1024))} MB`;
    return `${(n / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

/** A small dialog: title, message (text), buttons [{ label, value, danger }]; resolves the chosen value (null: closed). */
export function choiceDialog({ title, message, detail = '', buttons }) {
    return new Promise(resolve => {
        const backdrop = document.createElement('div');
        backdrop.className = 'modal-backdrop show';
        backdrop.id = 'choice-modal';
        backdrop.innerHTML = `
            <div class="modal" style="max-width: 480px;">
                <h3>${escapeHtml(title)}</h3>
                <p class="choice-text">${escapeHtml(message)}</p>
                ${detail ? `<p class="prop-hint choice-detail">${escapeHtml(detail)}</p>` : ''}
                <div class="modal-actions">${buttons.map((b, i) =>
                    `<button class="btn ${b.danger ? 'btn-danger' : b.primary ? 'btn-primary' : 'btn-secondary'}" data-choice="${i}">${escapeHtml(b.label)}</button>`).join('')}</div>
            </div>`;
        document.body.appendChild(backdrop);
        const done = (v) => { backdrop.remove(); document.removeEventListener('keydown', onKey, true); resolve(v); };
        const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
        document.addEventListener('keydown', onKey, true);
        backdrop.addEventListener('click', (e) => {
            const b = e.target.closest('[data-choice]');
            if (b) done(buttons[Number(b.dataset.choice)].value);
            else if (e.target === backdrop) done(null);
        });
    });
}

/** What to do with a recent project: forget it, or delete it for good (asked twice). `refresh` redraws the list. */
export async function manageRecent(recent, refresh) {
    const api = pyApi();
    if (!api) return;
    const name = recent.name || 'Untitled';
    const what = await choiceDialog({
        title: `“${name}”`,
        message: 'Forget it: it leaves the recent projects, its files stay where they are. Or delete the project and its folder for good.',
        detail: recent.path,
        buttons: [{ label: 'Cancel', value: null }, { label: 'Delete…', value: 'delete', danger: true }, { label: 'Forget', value: 'forget', primary: true }],
    });
    if (what === 'forget') {
        await api.forget_recent_project(recent.path);
        return refresh();
    }
    if (what !== 'delete') return;
    const info = await api.project_delete_info(recent.path);
    if (!info || !info.success) {
        const forget = await choiceDialog({
            title: 'Not deleted', message: (info && info.error) || 'This project could not be deleted.',
            buttons: [{ label: 'OK', value: null }, { label: 'Forget it', value: 'forget', primary: true }],
        });
        if (forget) { await api.forget_recent_project(recent.path); refresh(); }
        return;
    }
    const sure = await choiceDialog({
        title: `Delete “${name}” for good?`,
        message: `Are you sure? This deletes its folder and everything in it (${info.files} file${info.files === 1 ? '' : 's'}, ${formatBytes(info.bytes)}). It cannot be undone.`,
        detail: info.folder,
        buttons: [{ label: 'Cancel', value: false, primary: true }, { label: 'Delete for good', value: true, danger: true }],
    });
    if (!sure) return;
    const res = await api.delete_project(recent.path);
    if (!res || !res.success) {
        await choiceDialog({ title: 'Not deleted', message: (res && res.error) || 'The project could not be deleted.', buttons: [{ label: 'OK', value: null }] });
    }
    refresh();
}

// ---------- the downloaded components ----------

export async function renderStorage() {
    const box = document.getElementById('storage-panel');
    const api = pyApi();
    if (!box || !api || typeof api.extras_usage !== 'function') return;
    let res;
    try { res = await api.extras_usage(); } catch (e) { res = null; }
    const items = (res && res.success && res.items) || [];
    box.hidden = !items.length;
    if (!items.length) { box.innerHTML = ''; return; }
    const open = box.querySelector('details')?.open;
    const most = Math.max(...items.map(i => i.bytes), 1);
    box.innerHTML = `<details${open ? ' open' : ''}><summary>Downloaded components: ${formatBytes(res.total)}</summary>
        <p class="prop-hint">Downloaded once when first needed, kept for later. Removed, one is downloaded again the next time it is needed.</p>
        <ul class="storage-list">${items.map(i => `
            <li data-extra-id="${escapeHtml(i.id)}">
                <div class="storage-row"><span class="storage-label" title="${escapeHtml(i.detail)}">${escapeHtml(i.label)}</span>
                <span class="storage-size">${formatBytes(i.bytes)}</span>
                <button class="storage-remove" data-remove-extra="${escapeHtml(i.id)}" title="Remove it">Remove</button></div>
                <div class="storage-bar"><div style="width:${Math.max(1, Math.round(100 * i.bytes / most))}%"></div></div>
            </li>`).join('')}</ul></details>`;
    box.querySelectorAll('[data-remove-extra]').forEach(b => b.addEventListener('click', async () => {
        const item = items.find(i => i.id === b.dataset.removeExtra);
        const sure = await choiceDialog({
            title: `Remove ${item.label}?`,
            message: `It frees ${formatBytes(item.bytes)}. It is downloaded again the next time it is needed.`,
            detail: item.detail,
            buttons: [{ label: 'Cancel', value: false }, { label: 'Remove', value: true, danger: true }],
        });
        if (!sure) return;
        const got = await api.remove_extra(item.id);
        if (!got || !got.success) {
            await choiceDialog({ title: 'Not removed', message: (got && got.error) || 'It could not be removed.', buttons: [{ label: 'OK', value: null }] });
        }
        renderStorage();
    }));
}
