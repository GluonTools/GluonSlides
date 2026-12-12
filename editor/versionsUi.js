// ============================================================
// editor/versionsUi.js — Versions in the editor (core/gl/versions.js):
//
//   renderVersionPickers()       a selector per version in the toolbar (the
//                                version shown; ＋ adds a language or a value,
//                                in Project settings → Versions); how many
//                                texts have no translation yet
//   decorateVersion(el, domEl)   on the canvas: a tag on what differs in the
//                                version shown (FR); a text without its words
//                                in the language shown marked untranslated, a
//                                machine translation not revised marked to review
//   decorateVersionFields(panel, el)  in the panel: a field a version gives,
//                                tagged with it and a ↺ (back to the shared
//                                value); the others a 🌐 (only in this version)
//   right-click → See in version…  the object in another version (the
//                                whole file shown in it, the object selected)
//
// What is typed goes to the version shown when it is words (core/versionView.js);
// other settings are shared unless 🌐.
// ============================================================

import { state, forEachElementDeep } from '../core/state.js';
import { escapeHtml } from '../core/render.js';
import { declaredVersions, chosen, nonDefault, applyingBlocks, targetBlock, pruneBlocks, toReview, setReview } from '../core/gl/versions.js';
import { commit } from '../editor-core/edits.js';
import { versionView, versionKeyOwner, isWordsKey, bodySpec, WORDS_PARAMS } from '../core/versionView.js';
import { withDefaults } from '../core/defaults.js';
import { languageName } from '../core/languages.js';
import { elementLang } from '../core/gl/elements.js';
import { nameTranslated, nameReview, notesReview } from '../core/versionTexts.js';
import { addCanvasMenuItems, openMenu } from './inspector/contextMenu.js';
import { activeElements, setSelectedElementIndices } from '../editor-core/session.js';
import { EVENT, emit, on } from '../core/events.js';

/** How a value is shown: a language in its own name (Français), else as written. */
export function valueLabel(version, value) {
    return version.name === 'lang' ? `${languageName(value)} (${value})` : value;
}

/** A short tag for a value: FR, EXPERT. */
const tag = (value) => String(value).toUpperCase();

/** Does an object carry words (a text, a button, a label)? */
function hasWords(el) {
    const spec = bodySpec(el.type);
    if (spec.body === 'content' && !spec.parseBody && String(el.content || '').trim()) return true;
    // columns, tables: their texts
    const lang = spec.versionBody ? elementLang(el.type) : null;
    if (lang && typeof lang.texts === 'function' && lang.texts(el).some(t => String(t).trim())) return true;
    return WORDS_PARAMS.some(k => typeof el[k] === 'string' && el[k].trim());
}

/** Are its words given in the language shown? (only asked when a language other than the default is shown) */
function translated(el) {
    const lang = nonDefault(state).find(v => v.name === 'lang');
    if (!lang) return true;
    const blocks = applyingBlocks(el, chosen(state)).filter(b => b.name === 'lang');
    return blocks.some(b => b.body !== undefined || WORDS_PARAMS.some(k => b.params && k in b.params));
}

/** The objects with words and no translation in the language shown, over the whole project. */
export function untranslatedCount() {
    if (!nonDefault(state).some(v => v.name === 'lang')) return 0;
    let n = 0;
    const visit = (els) => forEachElementDeep(els || [], el => { if (hasWords(el) && !translated(el)) n++; });
    (state.slides || []).forEach(s => visit(s.elements));
    // the slides' names (a page's title) too
    (state.slides || []).forEach(s => { if (String(s.title || '').trim() && !nameTranslated(s)) n++; });
    return n;
}

/** Is any of its words in the language shown a machine translation not yet revised? */
function toReviewHere(el) {
    if (!nonDefault(state).some(v => v.name === 'lang')) return false;
    return applyingBlocks(el, chosen(state)).some(b => b.name === 'lang' && toReview(b));
}

/** The objects, slides' names and notes in the language shown still to review, over the whole project. */
export function toReviewCount() {
    if (!nonDefault(state).some(v => v.name === 'lang')) return 0;
    let n = 0;
    (state.slides || []).forEach(s => {
        forEachElementDeep(s.elements || [], el => { if (toReviewHere(el)) n++; });
        if (nameReview(s)) n++;
        if (notesReview(s)) n++;
    });
    return n;
}

let onChoose = () => {};
/** What to do once the version shown changed (the editor redraws). */
export function onVersionChosen(fn) { onChoose = fn; }

/** The toolbar's selectors (none when the project has no versions). */
export function renderVersionPickers() {
    const host = document.getElementById('version-pickers');
    if (!host) return;
    const versions = declaredVersions(state);
    if (!versions.length) { host.innerHTML = ''; host.hidden = true; const tr = document.getElementById('translations-btn'); if (tr) tr.hidden = true; return; }
    host.hidden = false;
    const c = chosen(state);
    const missing = untranslatedCount();
    const review = toReviewCount();
    host.innerHTML = versions.map(v => `
        <select class="toolbar-select version-picker" data-version="${escapeHtml(v.name)}" title="${escapeHtml(v.label)}: the version shown and edited">
            ${v.values.map((val, i) => `<option value="${escapeHtml(val)}"${c[v.name] === val ? ' selected' : ''}>${escapeHtml(valueLabel(v, val))}${i === 0 ? ' ·' : ''}</option>`).join('')}
            <option value="__add">${v.name === 'lang' ? '＋ Add a language…' : '＋ Add a value…'}</option>
        </select>`).join('')
        + (missing ? `<button type="button" class="version-missing-count" data-action="open-translations" title="Texts and slide names with no words in the language shown yet (they show the default's): click for the Translations table">${missing} to translate</button>` : '')
        + (review ? `<button type="button" class="version-missing-count version-review-count" data-action="open-translations" title="Machine translations not revised yet: edit them, or accept them (✓) in the Translations table">${review} to review</button>` : '');
    const tr = document.getElementById('translations-btn');
    if (tr) tr.hidden = !versions.some(v => v.name === 'lang');
}

document.addEventListener('change', (e) => {
    const sel = e.target.closest && e.target.closest('.version-picker');
    if (!sel) return;
    if (sel.value === '__add') {
        sel.value = chosen(state)[sel.dataset.version];
        emit(EVENT.openProjectSettings, { tab: 'versions' });
        return;
    }
    state._versionChoice = { ...(state._versionChoice || {}), [sel.dataset.version]: sel.value };
    onChoose();
});

/** On the canvas: what differs in the version shown, tagged; words missing in the language shown, marked. */
export function decorateVersion(el, domEl) {
    const nd = nonDefault(state);
    if (!nd.length) return;
    const blocks = applyingBlocks(el, chosen(state)).filter(b => nd.some(v => v.name === b.name));
    if (blocks.length) {
        domEl.dataset.versionTag = [...new Set(blocks.map(b => tag(b.value)))].join(' ');
        domEl.title = domEl.title || `Differs in ${[...new Set(blocks.map(b => b.value))].join(', ')}`;
    }
    if (nd.some(v => v.name === 'lang') && hasWords(el) && !translated(el)) {
        domEl.classList.add('version-untranslated');
        const lang = nd.find(v => v.name === 'lang').value;
        domEl.title = `No ${languageName(lang)} words yet: shows the default's. Type to translate.`;
    } else if (toReviewHere(el)) {
        domEl.classList.add('version-review');
        domEl.title = 'Translated by the machine, not revised yet: edit it, or accept it in the Translations table (or right-click)';
    }
}

/** In the panel: fields given by the version shown tagged (↺), the others with 🌐 (only in this version). */
export function decorateVersionFields(panel, el) {
    const nd = nonDefault(state);
    const given = (key) => versionKeyOwner(el, key, state);
    panel.querySelectorAll('[data-prop]').forEach(control => {
        const key = control.dataset.prop;
        const label = control.closest('.prop-group') && control.closest('.prop-group').querySelector('label');
        if (!label || label.querySelector('.version-field-tag, [data-version-pin]')) return;
        const owner = given(key);
        if (owner) {
            label.insertAdjacentHTML('beforeend', ` <span class="version-field-tag" title="Given by the version ${escapeHtml(owner.value)}">${escapeHtml(tag(owner.value))}</span><button type="button" class="prop-reset" data-version-reset="${escapeHtml(key)}" title="Back to the value every version shares">↺</button>`);
        } else if (nd.length && !isWordsKey(el.type, key) && !['step', 'until', 'style', 'name', 'on'].includes(key)) {
            label.insertAdjacentHTML('beforeend', ` <button type="button" class="version-pin" data-version-pin="${escapeHtml(key)}" title="Only in ${escapeHtml(nd.map(v => v.value).join(' + '))}: a value of its own in this version">🌐</button>`);
        }
    });
}

/** 🌐: the field's value becomes this version's own; ↺: back to the shared one. */
export function versionFieldClick(e, el) {
    const pin = e.target.closest('[data-version-pin]');
    const reset = e.target.closest('[data-version-reset]');
    if (!pin && !reset) return false;
    if (pin) {
        const key = pin.dataset.versionPin;
        const value = withDefaults(versionView(el))[key];
        const block = targetBlock(el, state, true);
        if (!block) return false;
        block.params = block.params || {};
        block.params[key] = value === undefined ? '' : value;
        return true;
    }
    const key = reset.dataset.versionReset;
    const owner = versionKeyOwner(el, key, state);
    if (!owner) return false;
    if (key === bodySpec(el.type).body) delete owner.body; else delete owner.params[key];
    pruneBlocks(el);
    return true;
}

// ---------- right-click: See in version ▸ ----------
// The object right-clicked, in another version: a second menu with every
// version's values (the one shown ✓, those where the object differs •);
// choosing one shows the whole file in it, the object selected, to edit
// it there.

/** Does the object say something for name:value (at any depth)? */
function differsIn(el, name, value) {
    const walk = (list) => (list || []).some(b => (b.name === name && b.value === value) || walk(b.versions));
    return walk(el.versions);
}

addCanvasMenuItems(({ el, at }) => {
    const versions = declaredVersions(state);
    if (!el || !versions.length) return [];
    // a machine translation shown, not revised: accepted as it is
    const revised = toReviewHere(el) ? [{
        icon: '✓',
        label: 'Translation revised',
        run: () => {
            applyingBlocks(el, chosen(state)).forEach(b => { if (b.name === 'lang') setReview(b, null, false); });
            commit();
            onChoose();
        },
    }] : [];
    return [...revised, {
        icon: '🌐',
        label: 'See in version…',
        run: () => setTimeout(() => {
            const c = chosen(state);
            const entries = [];
            versions.forEach((v, i) => {
                if (i) entries.push('-');
                v.values.forEach((val, j) => entries.push({
                    icon: c[v.name] === val ? '✓' : '',
                    label: `${v.label}: ${valueLabel(v, val)}${j === 0 ? ' (default)' : ''}${differsIn(el, v.name, val) ? ' •' : ''}`,
                    run: () => {
                        const index = activeElements().indexOf(el);
                        if (index >= 0) setSelectedElementIndices([index], index);
                        state._versionChoice = { ...(state._versionChoice || {}), [v.name]: val };
                        onChoose();
                    },
                }));
            });
            openMenu(at, entries);
        }, 0),
    }];
});
