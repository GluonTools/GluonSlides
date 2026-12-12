// ============================================================
// core/translations.js — Every piece of text of a project and its words
// in each language (a version named lang: core/gl/versions.js), for the
// Translations table (editor/translations.js) and its CSV:
//
//   translationEntries(p)    [{ key, where, slideIndex, elementId, context,
//                            read(lang) -> { text, translated, review }, write(lang, text),
//                            setReview(lang, on) }]
//   languages(p)             the lang version's values (the first the default)
//   translationsCsv(p)       the table as CSV (key, where, a column per language)
//   applyTranslationsCsv(p, text)  its translations written back: { changed, unknown }
//   markOutdated(p)          translations whose default words changed since last asked: marked to review
//   textPieces(p)            every piece of text as shown now: { where, get(), set(text) } (find and replace)
//
// Pieces of text: slides' (a page's) names, sections' names, speaker
// notes, objects' words (a text, a button's label, labels, columns, a
// table's cells), on slides and masters. Another kind of version giving
// an object other words (audience:expert) makes a row of its own
// (context). A translation is read and written with the project shown
// in that language (core/versionView.js: the words go to ::lang:fr).
// review: a machine translation not yet revised (review: on its block,
// core/gl/versions.js); writing a translation takes it away, setReview
// puts it (the machine's) or takes it (accepted as it is). No DOM.
// ============================================================

import { state, forEachElementDeep } from './state.js';
import { declaredVersions, applyingBlocks, splitNotes, toReview, setReview, combos, comboKey, withChoice, chosen } from './gl/versions.js';
import { versionView, versionKeyOwner, bodySpec, WORDS_PARAMS, flushVersionEdits } from './versionView.js';
import { slideTitle, setSlideTitle, sectionTitle, setSectionTitle, slideNotes, setSlideNotes, nameReview, setNameReview, notesReview, setNotesReview } from './versionTexts.js';
import { elementLang } from './gl/elements.js';
import { getDocType } from './gl/doctypes.js';

/** The languages (the lang version's values; [] without one). */
export function languages(p = state) {
    const v = declaredVersions(p).find(x => x.name === 'lang');
    return v ? [...v.values] : [];
}

/** The other kinds of version's combinations (the defaults first): contexts a text may differ in. */
function contexts(p) {
    const others = declaredVersions(p).filter(v => v.name !== 'lang');
    return combos(Object.fromEntries(others.map(v => [v.name, v.values])));
}

const contextKey = comboKey;

/** Does a lang block applying in `choice` give the name (title) / the body? */
function langGives(holder, choice, test) {
    return applyingBlocks(holder, choice).some(b => b.name === 'lang' && test(b));
}

/** The pieces of an object's words: [{ sub, label, get(view), set(view, text) }]. */
function wordPieces(el) {
    const spec = bodySpec(el.type);
    const lang = elementLang(el.type);
    const typeLabel = (lang && lang.label) || (el.type.charAt(0).toUpperCase() + el.type.slice(1));
    const out = [];
    if (spec.body === 'content' && !spec.parseBody && String(el.content || '').trim()) {
        out.push({ sub: 'content', key: 'content', label: typeLabel, get: v => v.content || '', set: (v, t) => { v.content = t; } });
    }
    WORDS_PARAMS.forEach(k => {
        if (typeof el[k] === 'string' && el[k].trim()) out.push({ sub: k, key: k, label: `${typeLabel}: ${k}`, get: v => v[k] || '', set: (v, t) => { v[k] = t; } });
    });
    if (spec.versionBody && el.type === 'columns' && Array.isArray(el.columns)) {
        el.columns.forEach((c, i) => {
            if (!String(c.content || '').trim()) return;
            out.push({ sub: `col:${i + 1}`, key: 'columns', label: `Column ${i + 1}`, get: v => ((v.columns || [])[i] || {}).content || '', set: (v, t) => { const cols = v.columns; if (cols && cols[i]) cols[i].content = t; } });
        });
    }
    if (spec.versionBody && el.type === 'table' && Array.isArray(el.rows) && !(el.data && el.data.src)) {
        el.rows.forEach((row, r) => row.forEach((cell, c) => {
            if (!String(cell || '').trim()) return;
            out.push({ sub: `cell:${r + 1},${c + 1}`, key: 'rows', label: `Cell ${r + 1},${c + 1}`, get: v => ((v.rows || [])[r] || [])[c] || '', set: (v, t) => { const rows = v.rows; if (rows && rows[r]) rows[r][c] = t; } });
        }));
    }
    return out;
}

/**
 * The rows: one per piece of text and context (another kind of version
 * where it has words of its own). read(lang): its words in that
 * language and whether they are its own there (not the default's
 * shown); write(lang, text): sets them ('' takes the translation away).
 */
export function translationEntries(p = state) {
    const langs = languages(p);
    if (!langs.length) return [];
    const base = langs[0];
    const ctxs = contexts(p);
    const entries = [];

    // a row per context where the piece has words of its own (its source differs from the defaults')
    const add = (row, sourceIn) => {
        const first = sourceIn({ ...ctxs[0], lang: base });
        ctxs.forEach((ctx, i) => {
            if (i > 0 && sourceIn({ ...ctx, lang: base }) === first) return;
            const ck = i > 0 ? contextKey(ctx) : '';
            entries.push({
                ...row,
                key: `${row.key}${ck ? `@${ck}` : ''}`,
                context: ck,
                read: (lang) => {
                    const r = row.read({ ...ctx, lang }, lang === base);
                    return { ...r, review: lang !== base && r.translated && withChoice(p, { ...ctx, lang }, () => row.review()) };
                },
                write: (lang, text) => row.write({ ...ctx, lang }, text, lang === base),
                setReview: (lang, on) => { if (lang !== base) withChoice(p, { ...ctx, lang }, () => row.setReview(on)); },
            });
        });
    };

    walkPieces(p, add);
    return entries;
}

/**
 * Every piece of text of project `p` (slides' and sections' names, notes,
 * objects' words on slides and masters, a site's menu): add(row,
 * sourceIn) for each, row = { key, where, slideIndex, elementId,
 * read(choice, isBase), write(choice, text, isBase), review(), setReview(on) }.
 */
function walkPieces(p, add) {
    const page = Boolean((getDocType(p.docType) || {}).onePage); // one page: 'Page · Title', not 'Slide 3 · Name'
    (p.slides || []).forEach((slide, index) => {
        const noun = ((getDocType(p.docType) || {}).noun || 'page').replace(/^./, c => c.toUpperCase());
        const at = page ? noun : `${noun} ${index + 1}`;
        // its name
        add({
            key: `s:${slide.id}|title`, where: `${at} · ${page ? 'Title' : 'Name'}`, slideIndex: index, elementId: null,
            read: (choice, isBase) => withChoice(p, choice, () => ({ text: slideTitle(slide, p), translated: isBase || langGives(slide, choice, b => b.params && b.params.title !== undefined) })),
            write: (choice, text) => withChoice(p, choice, () => setSlideTitle(slide, text, p)),
            review: () => nameReview(slide, p),
            setReview: (on) => setNameReview(slide, on, p),
        }, (choice) => withChoice(p, choice, () => slideTitle(slide, p)));
        // its section's name (on its first slide)
        if (slide.section && (index === 0 || p.slides[index - 1].section !== slide.section)) {
            add({
                key: `s:${slide.id}|section`, where: `${at} · Section`, slideIndex: index, elementId: null,
                read: (choice, isBase) => withChoice(p, choice, () => ({ text: sectionTitle(index, p), translated: isBase || langGives({ versions: slide.sectionVersions }, choice, b => b.params && b.params.title !== undefined) })),
                write: (choice, text) => withChoice(p, choice, () => setSectionTitle(index, text, p)),
                review: () => nameReview({ versions: slide.sectionVersions }, p),
                setReview: (on) => setNameReview({ versions: slide.sectionVersions }, on, p),
            }, (choice) => withChoice(p, choice, () => sectionTitle(index, p)));
        }
        // its notes
        if (String(slide.notes || '').trim()) {
            add({
                key: `s:${slide.id}|notes`, where: `${at} · Notes`, slideIndex: index, elementId: null,
                read: (choice, isBase) => withChoice(p, choice, () => ({ text: slideNotes(slide, p), translated: isBase || langGives({ versions: splitNotes(slide.notes).versions }, choice, b => b.body !== undefined) })),
                write: (choice, text) => withChoice(p, choice, () => setSlideNotes(slide, text, p)),
                review: () => notesReview(slide, p),
                setReview: (on) => setNotesReview(slide, on, p),
            }, (choice) => withChoice(p, choice, () => slideNotes(slide, p)));
        }
        elementRows(p, slide.elements, at, index, add);
    });
    (p.masters || []).forEach(m => elementRows(p, m.elements, `Master ${m.name}`, null, add));
    // a site: its menu's titles (a group's name, an entry's own title; those without one show their page's)
    ((p.site && p.site.items) || []).forEach((item, i) => {
        const holder = item.kind === 'section'
            ? { get title() { return item.name; }, set title(v) { item.name = v; }, get versions() { return item.versions; }, set versions(v) { item.versions = v; } }
            : item;
        if (!String(holder.title || '').trim()) return;
        add({
            key: `m:${i}|${item.kind === 'section' ? 'section' : item.file}`, where: item.kind === 'section' ? `Menu · Group` : `Menu · ${item.file}`, slideIndex: null, elementId: null,
            read: (choice, isBase) => withChoice(p, choice, () => ({ text: slideTitle(holder, p), translated: isBase || langGives(holder, choice, b => b.params && b.params.title !== undefined) })),
            write: (choice, text) => withChoice(p, choice, () => setSlideTitle(holder, text, p)),
            review: () => nameReview(holder, p),
            setReview: (on) => setNameReview(holder, on, p),
        }, (choice) => withChoice(p, choice, () => slideTitle(holder, p)));
    });
}

/**
 * Every piece of text as shown now (the versions chosen), to find and
 * replace words (ui/find.js), languages or not:
 * [{ key, where, slideIndex, elementId, get() -> text, set(text) }].
 */
export function textPieces(p = state) {
    const out = [];
    const shown = chosen(p);
    walkPieces(p, (row) => out.push({
        key: row.key, where: row.where, slideIndex: row.slideIndex, elementId: row.elementId,
        get: () => row.read(shown, true).text,
        set: (text) => row.write(shown, text, true),
    }));
    return out;
}

function elementRows(p, elements, at, slideIndex, add) {
    forEachElementDeep(elements || [], el => {
        if (el.id === undefined || el.id === null) return;
        wordPieces(el).forEach(piece => {
            const read = (choice) => withChoice(p, choice, () => piece.get(versionView(el, p)));
            add({
                key: `e:${el.id}|${piece.sub}`, where: `${at} · ${piece.label}`, slideIndex, elementId: el.id,
                read: (choice, isBase) => withChoice(p, choice, () => {
                    const owner = versionKeyOwner(el, piece.key, p);
                    const text = piece.get(versionView(el, p));
                    let translated = isBase || Boolean(owner && owner.name === 'lang');
                    // a column / a cell: the language's block holds them all (the others copied when one is
                    // written): translated when it has words of its own there (or the machine's, to review)
                    if (translated && !isBase && (piece.key === 'columns' || piece.key === 'rows')) {
                        const base = withChoice(p, { ...choice, lang: languages(p)[0] }, () => piece.get(versionView(el, p)));
                        translated = text !== base || !/[\p{L}]/u.test(text) || toReview(owner, piece.sub);
                    }
                    return { text, translated };
                }),
                write: (choice, text, isBase) => withChoice(p, choice, () => {
                    const view = versionView(el, p);
                    const owner = versionKeyOwner(el, piece.key, p);
                    // '' in a language: its translation taken away (words: the key; columns / cells: emptied)
                    if (!isBase && text === '' && (piece.key === 'content' || WORDS_PARAMS.includes(piece.key))) {
                        if (owner && owner.name === 'lang') delete view[piece.key];
                        return;
                    }
                    piece.set(view, text);
                    flushVersionEdits(); // columns / cells: the working copy into the version
                }),
                review: () => {
                    const owner = versionKeyOwner(el, piece.key, p);
                    return Boolean(owner && owner.name === 'lang' && toReview(owner, piece.sub));
                },
                setReview: (on) => {
                    const owner = versionKeyOwner(el, piece.key, p);
                    if (owner && owner.name === 'lang') setReview(owner, piece.sub, on);
                },
            }, read);
        });
    });
}

// ---------- CSV ----------

function csvCell(v) {
    const s = String(v ?? '');
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV text -> rows of cells. */
export function parseCsv(text) {
    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;
    const s = String(text || '').replace(/^﻿/, '');
    for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (quoted) {
            if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else cell += ch;
            continue;
        }
        if (ch === '"' && cell === '') quoted = true; // a quote opens a quoted cell only at its start (He said "hi": as written)
        else if (ch === ',') { row.push(cell); cell = ''; } else if (ch === '\n' || ch === '\r') {
            if (ch === '\r' && s[i + 1] === '\n') i++;
            row.push(cell); rows.push(row); row = []; cell = '';
        } else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.some(c => c !== ''));
}

/** The table as CSV: key, where, then a column per language (the default's words, then each translation; empty: none yet). */
export function translationsCsv(p = state) {
    const langs = languages(p);
    const lines = [['key', 'where', ...langs].map(csvCell).join(',')];
    translationEntries(p).forEach(e => {
        const cells = langs.map((l, i) => { const r = e.read(l); return i === 0 || r.translated ? r.text : ''; });
        lines.push([e.key, e.where + (e.context ? ` (${e.context})` : ''), ...cells].map(csvCell).join(','));
    });
    return lines.join('\n') + '\n';
}

/** A CSV's translations written back (the default's column only read): { changed, unknown }. */
export function applyTranslationsCsv(p, text) {
    const rows = parseCsv(text);
    if (!rows.length) return { changed: 0, unknown: 0, error: 'The file is empty.' };
    const header = rows[0];
    const langs = languages(p);
    if (header[0] !== 'key') return { changed: 0, unknown: 0, error: 'Not a translations file (its first column is not "key").' };
    const columns = header.map((h, i) => ({ lang: h, i })).filter(c => langs.slice(1).includes(c.lang));
    const byKey = new Map(translationEntries(p).map(e => [e.key, e]));
    let changed = 0;
    let unknown = 0;
    rows.slice(1).forEach(r => {
        const e = byKey.get(r[0]);
        if (!e) { unknown++; return; }
        columns.forEach(({ lang, i }) => {
            const value = r[i] ?? '';
            const now = e.read(lang);
            if (value === '' && !now.translated) return;
            if (now.translated && now.text === value) return;
            e.write(lang, value);
            changed++;
        });
    });
    return { changed, unknown };
}

/** How many pieces of text have no words yet in `lang`. */
export function missingIn(lang, p = state) {
    return translationEntries(p).filter(e => !e.read(lang).translated).length;
}

/** How many of them are machine translations not yet revised in `lang`. */
export function toReviewIn(lang, p = state) {
    return translationEntries(p).filter(e => e.read(lang).review).length;
}


// ---------- translations left behind by a change of the default's words ----------

/** The default's words of every piece translated in another language: Map key -> text. */
function translatedBases(p) {
    const langs = languages(p);
    const out = new Map();
    if (langs.length < 2) return out;
    translationEntries(p).forEach(e => {
        if (langs.slice(1).some(l => e.read(l).translated)) out.set(e.key, e.read(langs[0]).text);
    });
    return out;
}

/**
 * After an edit (its commit: editor-core/edits.js): a piece whose default
 * words changed since the last call has its translations marked to
 * review (they say what the old words said). The first call (a project
 * just opened, an undo: p._baseWords cleared) only takes note. The
 * marks made: [{ key, where, lang }].
 */
export function markOutdated(p = state) {
    if (languages(p).length < 2) { p._baseWords = null; return []; }
    const before = p._baseWords;
    const now = translatedBases(p);
    p._baseWords = now;
    if (!before) return [];
    const langs = languages(p);
    const marked = [];
    translationEntries(p).forEach(e => {
        if (!before.has(e.key) || !now.has(e.key) || before.get(e.key) === now.get(e.key)) return;
        langs.slice(1).forEach(l => {
            const r = e.read(l);
            if (!r.translated || r.review) return;
            e.setReview(l, true);
            marked.push({ key: e.key, where: e.where, lang: l });
        });
    });
    return marked;
}
