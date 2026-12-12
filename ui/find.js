// ============================================================
// ui/find.js — Find (Ctrl+F) and replace (Ctrl+R) in the project.
//
// Two ways to look:
//   Text   the words written (slides' and sections' names, notes, texts,
//          labels, columns, table cells…, core/translations.js
//          textPieces), in the version shown: what replacing should
//          change, never the file's own syntax;
//   .gl    the project's whole .gl text (what the source view shows:
//          formulas, settings, file names too); a replacement there is
//          applied as the source view applies an edit (refused, nothing
//          changed, if the file would not read).
// Options: match case, whole word, regular expression ($1… in the
// replacement); in the whole talk, this slide or this section.
// Each match is shown where it is: its object selected and flashed on
// its slide, or the line in the source view (what isn't on a slide).
// Replace all is one undo step.
//   Enter / Shift+Enter: next / previous · in the replacement: Enter
//   replaces this one, Ctrl+Enter all · Esc: close
// ============================================================

import { state, serializeProject } from '../core/state.js';
import { shortElementTypes } from '../core/gl/glformat.js';
import { textPieces } from '../core/translations.js';
import { matches as shortcutMatches } from '../core/shortcuts.js';
import { revealElement, revealSlide } from '../editor/navigate.js';
import { showGlLine, isGlInspectorOpen, openGlInspector, applyProjectText, glDraftPending } from '../editor/inspector/index.js';
import { renderEditor } from '../editor/editor.js';
import { flashSaveIndicator } from '../editor-core/saving.js';
import { commit } from '../editor-core/edits.js';
import { session } from '../editor-core/session.js';

let bar = null;
let found = [];        // text: [{ piece, index, len, label }]; .gl: [{ line, ch, len, label }]
let at = -1;
let text = '';         // the .gl text searched (.gl mode)
let timer = null;
const opts = { mode: 'text', scope: 'all', caseSensitive: false, word: false, regex: false };

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The search as a global RegExp (null: nothing to look for; throws on a bad pattern). */
function pattern(query) {
    if (!query) return null;
    let src = opts.regex ? query : escapeRe(query);
    if (opts.word) src = `(?<![\\p{L}\\p{N}_])(?:${src})(?![\\p{L}\\p{N}_])`;
    return new RegExp(src, `gu${opts.caseSensitive ? '' : 'i'}`);
}

/** The replacement for match `m`: as typed, or with $&, $1…, $<name>, $$ filled in (regular expressions). */
function replacementFor(m, replacement) {
    if (!opts.regex) return replacement;
    return replacement.replace(/\$(\$|&|\d{1,2}|<([^>]*)>)/g, (all, what, name) => {
        if (what === '$') return '$';
        if (what === '&') return m[0];
        if (name !== undefined) return (m.groups && m.groups[name]) ?? '';
        const n = Number(what);
        return n > 0 && n < m.length ? (m[n] ?? '') : all;
    });
}

// ---------- where a match is ----------

/** Where a line of the .gl is: { elementId, slideId, label } (nulls when not on a slide). */
function placeOf(lines, lineIdx) {
    let slide = null;
    let element = null;
    let elementDepth = -1;
    const short = new Set(shortElementTypes());
    for (let i = 0; i <= lineIdx; i++) {
        const raw = lines[i];
        const t = raw.trimStart();
        const depth = raw.length - t.length;
        const id = (t.match(/(?:^|\s)id:(\d+)/) || [])[1];
        if (/^\.(slide|master|page)\b/.test(t) && depth === 0) {
            slide = { id: id ? Number(id) : null, title: (t.match(/\{([^}]*)\}/) || [])[1] || '', master: t.startsWith('.master'), kind: (t.match(/^\.(\w+)/) || [])[1] };
            element = null;
        } else if (/^\.(project|palette|style|defaults|vars|import|define|section)\b/.test(t) && depth === 0) {
            slide = null;
            element = null;
        } else if (/^\.(element|macro)\./.test(t) || short.has((t.match(/^\.([\w-]+)(?=\s|$)/) || [])[1])) {
            // .element.text … or .text … (a plot's .text layer has no id)
            if (id) { element = { id: Number(id), type: (t.match(/^\.(?:(?:element|macro)\.)?([\w-]+)/) || [])[1] }; elementDepth = depth; }
        } else if (element && depth <= elementDepth && t && !t.startsWith('.') && !t.startsWith('#')) {
            element = null;
        }
    }
    return {
        elementId: element ? element.id : null,
        slideId: slide ? slide.id : null,
        label: slide ? `${slide.kind || 'slide'} “${slide.title}”${element ? ` · ${element.type}` : ''}` : 'project settings / definitions',
    };
}

/** Is slide `index` in the scope chosen (null: not a slide, e.g. a master: only in the whole talk)? */
function inScope(index) {
    if (opts.scope === 'all') return true;
    if (index === null || index === undefined || index < 0) return false;
    const cur = session.currentSlideIndex;
    if (opts.scope === 'current') return index === cur;
    const section = (s) => (s && s.section) || '';
    return section(state.slides[index]) === section(state.slides[cur]);
}

const slideIndexOfId = (id) => (id === null ? null : (state.slides || []).findIndex(s => s.id === id));

// ---------- searching ----------

function search(query) {
    found = [];
    text = '';
    const re = pattern(query);
    if (!re) return;
    if (opts.mode === 'text') {
        textPieces(state).forEach(piece => {
            if (!inScope(piece.slideIndex)) return;
            const words = String(piece.get() ?? '');
            for (const m of words.matchAll(re)) {
                if (!m[0].length) continue;
                found.push({ piece, index: m.index, len: m[0].length, text: m[0], label: piece.where });
            }
        });
        return;
    }
    text = serializeProject();
    const lines = text.split('\n');
    lines.forEach((line, i) => {
        let place = null;
        for (const m of line.matchAll(re)) {
            if (!m[0].length) continue;
            place = place || placeOf(lines, i);
            if (!inScope(slideIndexOfId(place.slideId))) continue;
            found.push({ line: i, ch: m.index, len: m[0].length, label: place.label, place });
        }
    });
}

/** The search again (the project changed, or the options). */
function run() {
    const input = bar.querySelector('.find-input');
    try {
        search(input.value);
        bar.classList.remove('bad-pattern');
    } catch (e) {
        found = [];
        bar.classList.add('bad-pattern');
    }
    at = -1;
    if (found.length) show(0); else update();
}

/** Still what was found (nothing edited since)? */
function stale() {
    if (opts.mode === 'gl') return text !== serializeProject();
    return found.some(h => String(h.piece.get() ?? '').slice(h.index, h.index + h.len) !== h.text);
}

function show(k, { focus = 'find' } = {}) {
    if (!found.length) { at = -1; update(); return; }
    at = ((k % found.length) + found.length) % found.length;
    const hit = found[at];
    if (opts.mode === 'text') {
        const slide = hit.piece.slideIndex !== null ? state.slides[hit.piece.slideIndex] : null;
        if (hit.piece.elementId !== null) revealElement(hit.piece.elementId);
        else if (slide) revealSlide(slide.id);
        if (isGlInspectorOpen() && !glDraftPending()) openGlInspector({ slideId: slide ? slide.id : undefined, elementId: hit.piece.elementId ?? undefined });
    } else {
        const place = hit.place || placeOf(text.split('\n'), hit.line);
        let shown = false;
        if (place.elementId !== null) shown = revealElement(place.elementId);
        else if (place.slideId !== null) shown = revealSlide(place.slideId);
        // not on a slide (or the source view is open): the line in the .gl
        if (!shown || isGlInspectorOpen()) showGlLine(hit.line, hit.ch, hit.len, { focus: false });
    }
    update();
    bar.querySelector(focus === 'replace' ? '.find-replace' : '.find-input').focus();
}

function update() {
    const count = bar.querySelector('.find-count');
    const where = bar.querySelector('.find-where');
    const q = bar.querySelector('.find-input').value;
    const bad = bar.classList.contains('bad-pattern');
    count.textContent = !q ? '' : bad ? 'bad pattern' : found.length ? `${at + 1} / ${found.length}` : 'none';
    count.classList.toggle('none', Boolean(q) && (bad || !found.length));
    where.textContent = at >= 0 && found[at] ? found[at].label || '' : '';
}

// ---------- replacing ----------

/** The match `hit` with its groups (to fill $1…), read again where it is. */
function matchAt(source, hit) {
    const re = pattern(bar.querySelector('.find-input').value);
    re.lastIndex = hit.index;
    for (const m of source.matchAll(re)) if (m.index === hit.index) return m;
    return null;
}

async function replaceOne() {
    if (!found.length || at < 0) { run(); return; }
    if (stale()) { run(); return; }
    const replacement = bar.querySelector('.find-replace').value;
    const hit = found[at];
    const keep = at;
    if (opts.mode === 'text') {
        const words = String(hit.piece.get() ?? '');
        const m = matchAt(words, { index: hit.index });
        if (!m) { run(); return; }
        hit.piece.set(words.slice(0, hit.index) + replacementFor(m, replacement) + words.slice(hit.index + m[0].length));
        commit({ redraw: 'all' });
    } else {
        if (!(await replaceInGl((line, i, ch) => i === hit.line && ch === hit.ch, replacement))) return;
    }
    search(bar.querySelector('.find-input').value);
    if (found.length) show(Math.min(keep, found.length - 1), { focus: 'replace' }); else { at = -1; update(); }
}

async function replaceAll() {
    const query = bar.querySelector('.find-input').value;
    const replacement = bar.querySelector('.find-replace').value;
    let re;
    try { re = pattern(query); } catch (e) { return; }
    if (!re) return;
    let count = 0;
    if (opts.mode === 'text') {
        textPieces(state).forEach(piece => {
            if (!inScope(piece.slideIndex)) return;
            const words = String(piece.get() ?? '');
            let n = 0;
            const next = words.replace(re, (...args) => {
                const m0 = args[0];
                if (!m0.length) return m0;
                n += 1;
                const groups = typeof args[args.length - 1] === 'object' ? args[args.length - 1] : undefined;
                const m = Object.assign(args.slice(0, groups ? -3 : -2), { groups });
                return replacementFor(m, replacement);
            });
            if (n && next !== words) { piece.set(next); count += n; }
        });
        if (count) { commit({ redraw: 'all' }); } // one undo step
    } else {
        search(query);
        count = found.length;
        if (!count) { update(); return; }
        const where = new Set(found.map(h => `${h.line}:${h.ch}`));
        if (!(await replaceInGl((line, i, ch) => where.has(`${i}:${ch}`), replacement))) return;
    }
    flashSaveIndicator(count ? `${count} replaced ✓` : 'Nothing to replace');
    run();
}

/** The .gl's matches that `pick(line, lineIdx, ch)` keeps replaced, applied as the source view does. False: refused. */
async function replaceInGl(pick, replacement) {
    if (glDraftPending()) { flashSaveIndicator('Apply or reset what you typed in the source view first'); return false; }
    const re = pattern(bar.querySelector('.find-input').value);
    const before = serializeProject();
    const after = before.split('\n').map((line, i) => line.replace(re, (...args) => {
        const m0 = args[0];
        const groups = typeof args[args.length - 1] === 'object' ? args[args.length - 1] : undefined;
        const ch = args[groups ? args.length - 3 : args.length - 2];
        if (!m0.length || !pick(line, i, ch)) return m0;
        return replacementFor(Object.assign(args.slice(0, groups ? -3 : -2), { groups }), replacement);
    })).join('\n');
    if (after === before) return false;
    const ok = await applyProjectText(after, { silentOnError: true });
    if (!ok) flashSaveIndicator('Not replaced: the .gl file would not read afterwards');
    return ok;
}

// ---------- the bar ----------

function build() {
    bar = document.createElement('div');
    bar.className = 'find-bar';
    bar.hidden = true;
    bar.innerHTML = `
        <div class="find-row">
            <input type="text" class="find-input" placeholder="Find" spellcheck="false" aria-label="Find">
            <span class="find-count"></span>
            <button type="button" data-find="prev" title="Previous (Shift+Enter)">↑</button>
            <button type="button" data-find="next" title="Next (Enter)">↓</button>
            <button type="button" data-find="toggle-replace" title="Replace (Ctrl+R)">⇄</button>
            <button type="button" data-find="gl" title="Show it in the .gl file">{ }</button>
            <button type="button" data-find="close" title="Close (Esc)">✕</button>
        </div>
        <div class="find-row find-replace-row">
            <input type="text" class="find-replace" placeholder="Replace with" spellcheck="false" aria-label="Replace with">
            <button type="button" data-find="replace" title="Replace this one (Enter)">Replace</button>
            <button type="button" data-find="all" title="Replace all (Ctrl+Enter): one undo">All</button>
        </div>
        <div class="find-row find-options">
            <label title="Match case"><input type="checkbox" data-opt="caseSensitive"> Aa</label>
            <label title="Whole words only"><input type="checkbox" data-opt="word"> Word</label>
            <label title="Regular expression ($1… in the replacement)"><input type="checkbox" data-opt="regex"> .*</label>
            <select data-opt="mode" title="What to look in">
                <option value="text">Text</option>
                <option value="gl">The whole .gl</option>
            </select>
            <select data-opt="scope" title="Where">
                <option value="all">Whole talk</option>
                <option value="section">This section</option>
                <option value="current">This slide</option>
            </select>
        </div>
        <div class="find-where"></div>`;
    document.body.appendChild(bar);
    const input = bar.querySelector('.find-input');
    const replaceInput = bar.querySelector('.find-replace');
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 150); });
    bar.querySelectorAll('[data-opt]').forEach(c => c.addEventListener('change', () => {
        opts[c.dataset.opt] = c.type === 'checkbox' ? c.checked : c.value;
        run();
    }));
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            clearTimeout(timer);
            if (at < 0 || stale()) { run(); if (e.shiftKey && found.length) show(found.length - 1); } else show(at + (e.shiftKey ? -1 : 1));
        } else if (e.key === 'Escape') { e.preventDefault(); closeFind(); }
        e.stopPropagation();
    });
    replaceInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); if (e.ctrlKey || e.metaKey) replaceAll(); else replaceOne(); }
        else if (e.key === 'Escape') { e.preventDefault(); closeFind(); }
        e.stopPropagation();
    });
    bar.addEventListener('click', (e) => {
        const b = e.target.closest('[data-find]');
        if (!b) return;
        const what = b.dataset.find;
        if (what === 'close') closeFind();
        else if (what === 'toggle-replace') { bar.classList.toggle('replacing'); if (bar.classList.contains('replacing')) replaceInput.focus(); }
        else if (what === 'replace') replaceOne();
        else if (what === 'all') replaceAll();
        else if (what === 'gl') showInGl();
        else if (!found.length || stale()) run();
        else show(at + (what === 'next' ? 1 : -1));
    });
}

/** The match in the .gl file (the source view opened there). */
function showInGl() {
    const hit = found[at];
    if (!hit) return;
    if (opts.mode === 'gl') { showGlLine(hit.line, hit.ch, hit.len, { focus: true }); return; }
    const slide = hit.piece.slideIndex !== null ? state.slides[hit.piece.slideIndex] : null;
    openGlInspector({ slideId: slide ? slide.id : undefined, elementId: hit.piece.elementId ?? undefined });
}

/** Opens the bar (`replace`: with the replacement's field); `mode`: 'text' or 'gl' (from the source view). */
export function openFind(initial = '', { replace = false, mode = null } = {}) {
    if (!bar) build();
    bar.hidden = false;
    if (mode) { opts.mode = mode; bar.querySelector('[data-opt="mode"]').value = mode; }
    if (replace) bar.classList.add('replacing');
    const input = bar.querySelector('.find-input');
    if (initial) input.value = initial;
    if (input.value) run();
    const field = replace && input.value ? bar.querySelector('.find-replace') : input;
    field.focus();
    field.select();
}

export function closeFind() {
    if (bar) { bar.hidden = true; bar.classList.remove('replacing'); }
    found = [];
    at = -1;
}

// Ctrl+F and Ctrl+R (changeable: Help → Keyboard shortcuts), in the editor; from the
// source view, they look in the .gl
window.addEventListener('keydown', (e) => {
    const replace = shortcutMatches(e, 'replace');
    if (!replace && !shortcutMatches(e, 'find')) return;
    if (!document.getElementById('editor-view')?.classList.contains('active')) return;
    e.preventDefault();
    e.stopPropagation();
    const inGl = Boolean(document.activeElement && document.activeElement.closest && document.activeElement.closest('.gl-code-editor, .CodeMirror'));
    const sel = String(window.getSelection ? window.getSelection() : '').trim();
    openFind(sel && !sel.includes('\n') && sel.length < 80 ? sel : '', { replace, mode: inGl ? 'gl' : null });
}, true);
