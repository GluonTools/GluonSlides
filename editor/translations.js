// ============================================================
// editor/translations.js — The Translations table (core/translations.js):
// every piece of text of the project (slides' names, sections, notes,
// objects' words) in a row, a column per language; the default's words
// to read, the others typed in place (empty: none yet, the default's
// shown greyed). Only what is missing, a search, a click on where it is
// goes there. Export CSV (to hand to a translator), Import CSV (their
// translations back). Translate (a language's column): what is missing
// translated offline (backend/translator.py, downloaded the first time;
// core/translateText.js keeps math, commands and Markdown as written),
// each marked to review (review: in the file) until it is edited or
// accepted (✓).
// ============================================================

import { state, pyApi } from '../core/state.js';
import { translateTexts } from '../core/translateText.js';
import { askAndDownload } from '../ui/extraDownload.js';
import { busy } from '../ui/busy.js';
import { translationEntries, languages, translationsCsv, applyTranslationsCsv } from '../core/translations.js';
import { escapeHtml } from '../core/render.js';
import { languageName } from '../core/languages.js';
import { flashSaveIndicator } from '../editor-core/saving.js';
import { commit } from '../editor-core/edits.js';
import { setSelectedElementIndices, activeElements, session } from '../editor-core/session.js';
import { pageHook } from './docEditor.js';
import { renderEditor } from './editor.js';

const MODAL_ID = 'translations-modal';
const ui = { onlyMissing: false, search: '' };
let entries = [];

const rowsOf = (text) => Math.min(8, Math.max(1, String(text || '').split('\n').length));

/** Opens the table (the project needs a version named lang). */
export function openTranslations() {
    let modal = document.getElementById(MODAL_ID);
    if (!modal) {
        modal = document.createElement('div');
        modal.id = MODAL_ID;
        modal.className = 'modal-backdrop translations-backdrop';
        document.body.appendChild(modal);
        modal.addEventListener('click', onClick);
        modal.addEventListener('change', onChange);
        modal.addEventListener('input', (e) => {
            if (e.target.matches('[data-tr-search]')) { ui.search = e.target.value; renderRows(); }
        });
        modal.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
    }
    document.getElementById('project-settings-modal')?.classList.remove('show');
    entries = translationEntries(state);
    render();
    modal.classList.add('show');
}

function close() {
    document.getElementById(MODAL_ID)?.classList.remove('show');
    renderEditor();
}

function render() {
    const modal = document.getElementById(MODAL_ID);
    const langs = languages(state);
    if (!langs.length) {
        modal.innerHTML = `<div class="modal translations"><h2>Translations</h2>
            <p>The project has no languages yet: add them in Project settings → Versions (＋ Language).</p>
            <div class="modal-actions"><button class="btn btn-secondary" data-tr="close">Close</button></div></div>`;
        return;
    }
    modal.innerHTML = `<div class="modal translations">
        <div class="tr-head">
            <h2>Translations</h2>
            <span class="tr-counts"></span>
            <span class="tr-spacer"></span>
            <label class="tr-only"><input type="checkbox" data-tr-only${ui.onlyMissing ? ' checked' : ''}> Only what is missing or to review</label>
            <input type="search" class="prop-control tr-search" data-tr-search placeholder="Search…" value="${escapeHtml(ui.search)}">
            <button class="btn btn-secondary" data-tr="export" title="A CSV file to hand to a translator (a column per language)">Export CSV</button>
            <button class="btn btn-secondary" data-tr="import" title="A translated CSV: its translations written in">Import CSV</button>
            <button class="btn btn-secondary" data-tr="close">Close</button>
            <input type="file" accept=".csv,text/csv" data-tr-file hidden>
        </div>
        <div class="tr-scroll"><table class="tr-table">
            <thead><tr><th>Where</th>${langs.map((l, i) => `<th>${escapeHtml(languageName(l))} (${escapeHtml(l)})${i === 0 ? ' <span class="prop-hint">default</span>' : ` <button type="button" class="btn btn-secondary tr-auto" data-tr-translate="${escapeHtml(l)}" title="Translate what is missing in ${escapeHtml(languageName(l))}, offline, from the default's words; each translation marked to review">Translate</button>`}</th>`).join('')}</tr></thead>
            <tbody></tbody>
        </table></div>
    </div>`;
    renderRows();
}

function renderRows() {
    const modal = document.getElementById(MODAL_ID);
    const body = modal && modal.querySelector('.tr-table tbody');
    if (!body) return;
    const langs = languages(state);
    const q = ui.search.trim().toLowerCase();
    const rows = entries.map((e, index) => {
        const read = langs.map(l => e.read(l));
        if (ui.onlyMissing && read.slice(1).every(r => r.translated && !r.review)) return '';
        if (q && !(e.where.toLowerCase().includes(q) || read.some(r => r.text.toLowerCase().includes(q)))) return '';
        const base = read[0].text;
        return `<tr data-tr-row="${index}">
            <td class="tr-where"><button type="button" class="tr-go" data-tr-go="${index}" title="Go there">${escapeHtml(e.where)}</button>${e.context ? `<span class="tr-context">${escapeHtml(e.context.replace(/&/g, ', '))}</span>` : ''}</td>
            <td class="tr-base">${escapeHtml(base)}</td>
            ${langs.slice(1).map((l, i) => `<td class="tr-lang-cell"><textarea class="prop-control tr-cell${read[i + 1].translated ? '' : ' missing'}${read[i + 1].review ? ' review' : ''}" data-tr-entry="${index}" data-tr-lang="${escapeHtml(l)}" rows="${rowsOf(base)}" placeholder="${escapeHtml(base)}" spellcheck="true" lang="${escapeHtml(l)}"${read[i + 1].review ? ' title="Translated by the machine, not revised yet: edit it, or ✓ to keep it as it is"' : ''}>${read[i + 1].translated ? escapeHtml(read[i + 1].text) : ''}</textarea><span class="tr-cell-actions">${read[i + 1].review ? acceptButton(index, l) : ''}<button type="button" class="tr-again" data-tr-again="${index}" data-tr-lang="${escapeHtml(l)}" title="Translate again from the default's words (replaces this cell; marked to review)">↻</button></span></td>`).join('')}
        </tr>`;
    }).join('');
    body.innerHTML = rows || `<tr><td colspan="${langs.length + 1}" class="tr-empty">${ui.onlyMissing ? 'Everything is translated and revised.' : 'Nothing here.'}</td></tr>`;
    showCounts();
}

const acceptButton = (index, lang) => `<button type="button" class="tr-accept" data-tr-accept="${index}" data-tr-lang="${escapeHtml(lang)}" title="Revised: keep this translation as it is">✓</button>`;

/** Per language: how many are missing, how many to review. */
function showCounts() {
    const counts = document.querySelector(`#${MODAL_ID} .tr-counts`);
    if (!counts) return;
    counts.textContent = languages(state).slice(1).map(l => {
        const read = entries.map(e => e.read(l));
        const missing = read.filter(r => !r.translated).length;
        const review = read.filter(r => r.review).length;
        const parts = [missing ? `${missing} to translate` : '', review ? `${review} to review` : ''].filter(Boolean);
        return `${l}: ${parts.length ? parts.join(', ') : 'all translated'}`;
    }).join(' · ');
}

function onChange(e) {
    if (e.target.matches('[data-tr-only]')) { ui.onlyMissing = e.target.checked; renderRows(); return; }
    if (e.target.matches('[data-tr-file]')) { importCsv(e.target.files && e.target.files[0]); e.target.value = ''; return; }
    const cell = e.target.closest('[data-tr-entry]');
    if (!cell) return;
    const entry = entries[Number(cell.dataset.trEntry)];
    if (!entry) return;
    entry.write(cell.dataset.trLang, cell.value.replace(/\s+$/, ''));
    commit();
    showCell(cell, entry);
    showCounts();
}

/** A cell's marks as its entry now is (missing, to review: the ✓). */
function showCell(cell, entry) {
    const now = entry.read(cell.dataset.trLang);
    cell.classList.toggle('missing', !now.translated);
    cell.classList.toggle('review', Boolean(now.review));
    if (!now.review) { cell.removeAttribute('title'); cell.parentElement.querySelector('.tr-accept')?.remove(); }
    else if (!cell.parentElement.querySelector('.tr-accept')) cell.parentElement.querySelector('.tr-cell-actions')?.insertAdjacentHTML('afterbegin', acceptButton(cell.dataset.trEntry, cell.dataset.trLang));
    if (!now.translated) cell.value = '';
}

function onClick(e) {
    const modal = document.getElementById(MODAL_ID);
    if (e.target === modal) { close(); return; }
    const go = e.target.closest('[data-tr-go]');
    if (go) { goTo(entries[Number(go.dataset.trGo)]); return; }
    const accept = e.target.closest('[data-tr-accept]');
    if (accept) {
        const entry = entries[Number(accept.dataset.trAccept)];
        if (!entry) return;
        entry.setReview(accept.dataset.trLang, false);
        commit();
        const cell = accept.parentElement.querySelector('[data-tr-entry]');
        if (cell) showCell(cell, entry);
        showCounts();
        return;
    }
    const auto = e.target.closest('[data-tr-translate]');
    if (auto) { translateMissing(auto.dataset.trTranslate, auto); return; }
    const again = e.target.closest('[data-tr-again]');
    if (again) {
        const entry = entries[Number(again.dataset.trAgain)];
        if (entry) translateEntries(again.dataset.trLang, [entry], again);
        return;
    }
    const action = e.target.closest('[data-tr]');
    if (!action) return;
    const a = action.dataset.tr;
    if (a === 'close') close();
    else if (a === 'export') exportCsv();
    else if (a === 'import') modal.querySelector('[data-tr-file]').click();
}

/**
 * What is missing in `lang` translated offline from the default's words
 * (the translator downloaded first if it isn't there, after asking);
 * each translation marked to review.
 */
export async function translateMissing(lang, button = null) {
    const base = languages(state)[0];
    const todo = entries.filter(e => !e.read(lang).translated && e.read(base).text.trim());
    if (!todo.length) { flashSaveIndicator(`Nothing is missing in ${languageName(lang)}`); return; }
    await translateEntries(lang, todo, button);
}

/**
 * Rows translated into `lang` from the default's words (what they had
 * replaced), offline: the translator downloaded first if it isn't there,
 * after asking; each marked to review.
 */
export async function translateEntries(lang, todo, button = null) {
    const api = pyApi();
    if (!api || typeof api.translate_texts !== 'function') { flashSaveIndicator('Translating works in the desktop app'); return; }
    const base = languages(state)[0];
    todo = todo.filter(e => e.read(base).text.trim());
    if (!todo.length) return;
    // the translator there? (asked with no text: what is missing comes back)
    const check = await api.translate_texts(base, lang, []);
    if (check && !check.success && check.needs_extra) {
        if (!await askAndDownload(api, { name: check.needs_extra, title: `Translate into ${languageName(lang)}`, message: check.extra_message })) return;
    } else if (!check || !check.success) { flashSaveIndicator(`Translate: ${(check && check.error) || 'failed'}`); return; }
    const call = async (list) => {
        const res = await api.translate_texts(base, lang, list);
        if (!res || !res.success) throw new Error((res && res.error) || 'failed');
        return res.texts;
    };
    const slidesBefore = state.slides; // an undo, another project while it translates: nothing written
    const label = button ? button.textContent : '';
    if (button) { button.disabled = true; button.textContent = button.classList.contains('tr-again') ? '…' : 'Translating…'; }
    let out;
    try {
        out = await busy(`Translating ${todo.length} text${todo.length === 1 ? '' : 's'} into ${languageName(lang)}…`, translateTexts(todo.map(e => e.read(base).text), call));
    } catch (err) {
        flashSaveIndicator(`Translate: ${err.message}`);
        return;
    } finally {
        if (button) { button.disabled = false; button.textContent = label; }
    }
    if (state.slides !== slidesBefore) { flashSaveIndicator('The project changed while translating: nothing written (Translate again)'); return; }
    let n = 0;
    todo.forEach((e, i) => {
        const t = out[i];
        if (!t || !t.trim()) return;
        e.write(lang, t);
        e.setReview(lang, true);
        n++;
    });
    if (n) commit();
    renderRows();
    flashSaveIndicator(n ? `${n} translated into ${languageName(lang)}: marked to review ✓` : 'Nothing could be translated');
}

/** Where a row's text is: its slide, the object selected. */
function goTo(entry) {
    if (!entry) return;
    document.getElementById(MODAL_ID).classList.remove('show');
    if (entry.slideIndex !== null && entry.slideIndex !== session.currentSlideIndex) pageHook('goToPage', entry.slideIndex);
    if (entry.elementId !== null) {
        const index = activeElements().findIndex(el => el.id === entry.elementId);
        if (index >= 0) setSelectedElementIndices([index], index);
    }
    renderEditor();
}

async function exportCsv() {
    const csv = translationsCsv(state);
    const stem = String(state.projectPath || state.projectName || 'project').split(/[/\\]/).pop().replace(/\.gl$/i, '');
    const name = `${stem}-translations.csv`;
    const api = pyApi();
    if (api && state.projectFolder) {
        const res = await api.save_text_file(state.projectFolder, name, csv);
        flashSaveIndicator(res && res.success ? `${name} written next to the project ✓` : `Not written: ${res ? res.error : ''}`);
        return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = name;
    a.click();
}

async function importCsv(file) {
    if (!file) return;
    const text = await file.text();
    const res = applyTranslationsCsv(state, text);
    if (res.error) { flashSaveIndicator(res.error); return; }
    if (res.changed) commit();
    entries = translationEntries(state);
    renderRows();
    flashSaveIndicator(`${res.changed} translation${res.changed === 1 ? '' : 's'} imported${res.unknown ? ` (${res.unknown} row${res.unknown === 1 ? '' : 's'} not found: changed since the export?)` : ''} ✓`);
}
