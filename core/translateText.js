// ============================================================
// core/translateText.js — A text made ready for a translation model
// (backend/translator.py) and put back together after: what must not be
// translated is swapped for numbered marks the model leaves as they are
// ({0}, {1}…), then put back.
//
//   prepareText(text)   { segments, rebuild(translated) }: segments the
//                       model translates; rebuild(list) gives the text
//                       again ({ text, failed }: text null and the
//                       segments' indexes where a translation lost or
//                       doubled a mark)
//   splitAtMarks(segment)  [{ text, mark }]: a segment in pieces (to
//                       translate between the marks one by one, when the
//                       model lost one)
//   translateTexts(texts, translate)  the whole round, with that fallback
//
// Kept as written: math ($…$, $$…$$, \(…\), \[…\]), code (`…`), commands
// (\var{…}, \cite{…}, \ref{…}: the whole command), a line's front (#, -,
// 1., >, its indentation), HTML tags, addresses. Words inside marks that
// go around them (**bold**, *italic*, __…__, ~~…~~, \textbf{…},
// \textcolor{c}{…}, .style fontColor:red {…}, a link's [text](target)) are translated on their own
// and put back as one piece, the marks around them: the sentence holding
// them sees one mark there (a model moves an opening and a closing mark
// apart from the words between them). Each line is a segment (blank
// lines and line breaks kept); a line with nothing to translate is kept
// as it is. No DOM.
// ============================================================

import { inlineCallAt } from './inlineCalls.js';

/** Commands whose last braced argument is words (translated): their name -> how many arguments before it. */
const WORD_COMMANDS = {
    textbf: 0, textit: 0, emph: 0, underline: 0, textsc: 0, textsf: 0, textrm: 0, textup: 0, textsl: 0,
    textcolor: 1, highlight: 1, colorbox: 1, fbox: 0, mbox: 0, text: 0,
};

const MARK_RE = /\{(\d+)\}/g;
const hasLetters = (s) => /[\p{L}]/u.test(String(s));

/** The end of a balanced {…} starting at s[i] ('{'), or -1. */
function braceEnd(s, i) {
    let depth = 0;
    for (let j = i; j < s.length; j++) {
        if (s[j] === '\\') { j++; continue; }
        if (s[j] === '{') depth++;
        else if (s[j] === '}' && --depth === 0) return j;
    }
    return -1;
}

/**
 * A line cut into words, kept pieces and spans:
 * [{ keep: false, text }] | [{ keep: true, text }] | [{ keep: true, span: { open, inner, close } }].
 */
function cutLine(s) {
    const parts = [];
    const keep = (text) => { if (text) parts.push({ keep: true, text }); };
    const span = (open, inner, close) => parts.push({ keep: true, span: { open, inner, close } });
    let buf = '';
    const flush = () => { if (buf) parts.push({ keep: false, text: buf }); buf = ''; };
    let i = 0;
    const at = (re) => { re.lastIndex = i; const m = re.exec(s); return m && m.index === i ? m[0] : null; };
    while (i < s.length) {
        const ch = s[i];
        let m;
        // math
        // ($…$: no space just inside, no digit right after: "$5 and $10" is money, not math)
        if ((m = at(/\$\$[\s\S]*?\$\$/y)) || (m = at(/\$(?=[^\s$])(?:[^$\\\n]|\\.)*?[^\s\\]\$(?!\d)/y)) || (m = at(/\$[^\s$\d]\$/y)) || (m = at(/\\\([\s\S]*?\\\)/y)) || (m = at(/\\\[[\s\S]*?\\\]/y))) {
            flush(); keep(m); i += m.length; continue;
        }
        // a style on words: .style fontColor:red {words}, .important {words}: its words translated
        if (ch === '.' && (m = inlineCallAt(s, i, () => true))) {
            flush(); span(m.open, m.inner, '}'); i = m.end; continue;
        }
        // a variable written .name (.err_pct[%.1f], .res[pick].acc), not inside a word
        if (ch === '.' && !/[\w.]/.test(s[i - 1] || '') && (m = at(/\.[A-Za-z_]\w*(?:\.\w+|\[[^\]\n]*\])*/y))) {
            flush(); keep(m); i += m.length; continue;
        }
                // code, HTML tags, addresses
        if ((m = at(/`[^`\n]*`/y)) || (m = at(/<\/?[A-Za-z][^>\n]*>/y)) || (m = at(/https?:\/\/[^\s)\]]+/y))) {
            flush(); keep(m); i += m.length; continue;
        }
        if (ch === '\\') {
            const name = at(/\\[A-Za-z]+\*?/y);
            if (!name) { flush(); keep(s.slice(i, i + 2)); i += 2; continue; }
            const bare = name.slice(1).replace(/\*$/, '');
            let j = i + name.length;
            if (bare in WORD_COMMANDS) {
                // the command and the arguments before its words kept, its words a span
                let ok = true;
                for (let a = 0; a < WORD_COMMANDS[bare]; a++) {
                    const e = s[j] === '{' ? braceEnd(s, j) : -1;
                    if (e < 0) { ok = false; break; }
                    j = e + 1;
                }
                const e = ok && s[j] === '{' ? braceEnd(s, j) : -1;
                if (e > j) { flush(); span(s.slice(i, j + 1), s.slice(j + 1, e), '}'); i = e + 1; continue; }
            }
            // any other command: kept whole, with its [options] and {arguments}
            const opt = /\[[^\]\n]*\]/y;
            for (;;) {
                if (s[j] === '[') { opt.lastIndex = j; const o = opt.exec(s); if (o) { j += o[0].length; continue; } }
                if (s[j] === '{') { const e = braceEnd(s, j); if (e >= 0) { j = e + 1; continue; } }
                break;
            }
            flush(); keep(s.slice(i, j)); i = j; continue;
        }
        if (ch === '{' || ch === '}') { flush(); keep(ch); i++; continue; }
        // Markdown marks around words: **…**, __…__, ~~…~~, *…*
        if ((m = at(/\*\*|__|~~/y))) {
            const end = s.indexOf(m, i + 2);
            if (end > i + 2) { flush(); span(m, s.slice(i + 2, end), m); i = end + 2; continue; }
            flush(); keep(m); i += 2; continue;
        }
        if (ch === '*') {
            const end = s.indexOf('*', i + 1);
            if (end > i + 1 && !/\s/.test(s[i + 1]) && !/\s/.test(s[end - 1])) { flush(); span('*', s.slice(i + 1, end), '*'); i = end + 1; continue; }
            flush(); keep('*'); i++; continue;
        }
        // a link: [text](target)
        if (ch === '[') {
            const mid = s.indexOf('](', i);
            const end = mid > i ? s.indexOf(')', mid) : -1;
            if (end > mid && !s.slice(i + 1, mid).includes('[')) { flush(); span('[', s.slice(i + 1, mid), s.slice(mid, end + 1)); i = end + 1; continue; }
        }
        buf += ch;
        i++;
    }
    flush();
    return parts;
}

/** A line's front: indentation, a heading's #, a list's - or 1., a quote's >. */
const FRONT_RE = /^(\s*(?:#{1,6}\s+|[-*+]\s+|\d+[.)]\s+|>\s*)*)/;

/**
 * A piece of a line made ready: its words a segment (pushed onto
 * `segments`; index -1 when it has none of its own), its kept pieces in
 * order, each a list of literal texts and spans (whose words are pieces
 * made ready too). { raw } when nothing in it is translated.
 */
function prepPiece(body, segments) {
    const parts = cutLine(body);
    if (!parts.some(pt => (!pt.keep && hasLetters(pt.text)) || (pt.span && hasLetters(pt.span.inner)))) return { raw: body };
    // kept pieces next to each other (with the spaces between them) as one mark
    const merged = [];
    parts.forEach(pt => {
        const last = merged[merged.length - 1];
        const piece = pt.span ? { ...pt.span, sub: hasLetters(pt.span.inner) ? prepPiece(pt.span.inner, segments) : null } : pt.text;
        if (pt.keep) {
            if (last && last.keep) last.pieces.push(piece);
            else merged.push({ keep: true, pieces: [piece] });
        } else if (last && last.keep && !pt.text.trim() && merged.length > 1) {
            last.pieces.push(pt.text); // spaces between kept pieces: kept with them
        } else merged.push({ keep: false, text: pt.text });
    });
    const kept = [];
    let seg = '';
    merged.forEach((pt, k) => {
        if (!pt.keep) { seg += pt.text; return; }
        const prev = merged[k - 1];
        const next = merged[k + 1];
        kept.push({
            pieces: pt.pieces,
            // glued to the words before / after (no space there in the translation either)
            gluedBefore: Boolean(prev && !/\s$/.test(prev.text)),
            gluedAfter: Boolean(next && !/^\s/.test(next.text)),
        });
        seg += `{${kept.length - 1}}`;
    });
    const lead = (seg.match(/^\s*/) || [''])[0];
    const tail = (seg.match(/\s*$/) || [''])[0];
    const words = seg.trim();
    // words of its own to translate? (else only spans: "**Consequences**" -> "{0}")
    const own = hasLetters(words.replace(MARK_RE, ''));
    if (own) segments.push(words);
    const out = { kept, lead, tail, words, index: own ? segments.length - 1 : -1 };
    // the sentence with the words of its plain spans in place too (**sample space**): their
    // translation found in it and wrapped keeps the sentence's grammar (see rebuildPiece)
    const wrap = own ? kept.map((k, n) => n).filter(n => {
        const p = kept[n].pieces;
        return p.length === 1 && typeof p[0] === 'object' && p[0].sub && p[0].sub.raw === undefined && !p[0].sub.kept.length && p[0].sub.index >= 0;
    }) : [];
    if (wrap.length) {
        segments.push(words.replace(MARK_RE, (all, n) => (wrap.includes(Number(n)) ? kept[Number(n)].pieces[0].sub.words : all)));
        out.plain = { index: segments.length - 1, wrap };
    }
    return out;
}

/** Articles a translated phrase may start with that the sentence words otherwise (des événements / les événements). */
const ARTICLE_RE = /^(?:(?:the|an?|le|la|les|l'|l’|une?|des|du|de la|de|el|los|las|unas?|unos|il|lo|gli|i|der|die|das|den|dem|des|ein|eine[nmrs]?|os?|as?|um|uma)\s+|l'|l’)/i;

/** Where `phrase` (or it without a leading article) is in `text` from `from`: [start, end] or null (case ignored). */
function findPhrase(text, phrase, from) {
    const low = text.toLowerCase();
    const tries = [phrase.trim(), phrase.trim().replace(ARTICLE_RE, '')].filter(x => hasLetters(x));
    const letter = (ch) => Boolean(ch) && /[\p{L}\p{N}]/u.test(ch);
    for (const t of tries) {
        const needle = t.toLowerCase();
        // whole words only (not "important" inside "importants")
        for (let at = low.indexOf(needle, from); at >= 0; at = low.indexOf(needle, at + 1)) {
            if (!letter(text[at - 1]) && !letter(text[at + t.length])) return [at, at + t.length];
        }
    }
    return null;
}

/** A span's words translated alone: lower case at the start if they were (a model capitalises a phrase). */
function caseAsSource(source, translated) {
    const t = String(translated);
    if (/^\p{Ll}/u.test(source.trim()) && /^\p{Lu}\p{Ll}/u.test(t)) return t.charAt(0).toLowerCase() + t.slice(1);
    return t;
}

/** A piece made ready, put back from the translations (null where one failed: its index in `failed`). */
function rebuildPiece(pc, translated, failed) {
    if (pc.raw !== undefined) return pc.raw;
    let broken = false;
    const texts = pc.kept.map(k => k.pieces.map(p => {
        if (typeof p === 'string') return p;
        let inner = p.sub ? rebuildPiece(p.sub, translated, failed) : p.inner;
        if (inner === null) broken = true;
        else if (p.sub) inner = caseAsSource(p.inner, inner);
        return `${p.open}${inner}${p.close}`;
    }).join(''));
    // the plain sentence's translation, each plain span's words found in it in order and wrapped
    if (pc.plain && !broken) {
        let t = String((translated || [])[pc.plain.index] ?? '');
        const marked = pc.kept.map((k, n) => ({ ...k, text: texts[n] }));
        let from = 0;
        let ok = true;
        const found = [];
        for (const n of pc.plain.wrap) {
            const span = pc.kept[n].pieces[0];
            const where = findPhrase(t, String(translated[span.sub.index] ?? ''), from);
            if (!where) { ok = false; break; }
            found.push({ n, where });
            from = where[1];
        }
        if (ok) {
            for (let f = found.length - 1; f >= 0; f--) {
                const { n, where } = found[f];
                const span = pc.kept[n].pieces[0];
                marked[n] = { ...marked[n], text: `${span.open}${t.slice(where[0], where[1])}${span.close}`, gluedBefore: false, gluedAfter: false };
                t = `${t.slice(0, where[0])}{${n}}${t.slice(where[1])}`;
            }
            const out = restore(t, marked);
            if (out !== null) return pc.lead + out + pc.tail;
        }
    }
    const t = pc.index >= 0 ? String((translated || [])[pc.index] ?? '') : pc.words;
    const out = restore(t, pc.kept.map((k, n) => ({ ...k, text: texts[n] })));
    if (out === null) { failed.push(pc.index); return null; }
    return broken ? null : pc.lead + out + pc.tail;
}

/**
 * A text ready for the model: { segments, rebuild }. rebuild takes the
 * segments' translations (same order): { text, failed }; text null when
 * a translation lost or doubled a mark (failed: those segments' indexes,
 * see splitAtMarks).
 */
export function prepareText(text) {
    const segments = [];
    // lines inside a fenced code block, a $$ … $$ or \begin…\end over several lines: kept as written
    let fence = false, display = false, env = null;
    const inBlock = (line) => {
        const t = line.trim();
        if (/^(```|~~~)/.test(t)) { fence = !fence; return true; }
        if (fence) return true;
        if (env) { if (t.includes(`\\end{${env}}`)) env = null; return true; }
        const dollars = (line.match(/\$\$/g) || []).length;
        if (display) { if (dollars % 2) display = false; return true; }
        if (dollars % 2) { display = true; return true; }
        const begin = t.match(/\\begin\{([^}]+)\}/);
        if (begin && !t.includes(`\\end{${begin[1]}}`)) { env = begin[1]; return true; }
        return false;
    };
    const plan = String(text ?? '').split('\n').map(line => {
        if (inBlock(line)) return { front: '', trail: '', piece: { raw: line }, line };
        const front = (line.match(FRONT_RE) || [''])[0];
        const rest = line.slice(front.length);
        const trail = (rest.match(/\s*$/) || [''])[0];
        const body = rest.slice(0, rest.length - trail.length);
        return { front, trail, piece: prepPiece(body, segments), line };
    });
    const rebuild = (translated) => {
        const failed = [];
        const out = plan.map(pl => {
            if (pl.piece.raw !== undefined) return pl.line;
            const t = rebuildPiece(pl.piece, translated, failed);
            return t === null ? null : pl.front + t + pl.trail;
        });
        return out.includes(null) ? { text: null, failed } : { text: out.join('\n'), failed };
    };
    return { segments, rebuild };
}

/** The kept pieces back in a translation, or null when a mark is missing or there twice. */
function restore(t, kept) {
    const seen = kept.map(() => 0);
    let bad = false;
    t.replace(MARK_RE, (all, n) => { if (Number(n) < kept.length) seen[Number(n)]++; else bad = true; return all; });
    if (bad || seen.some(c => c !== 1)) return null;
    let out = t.replace(/[ \t]{2,}/g, ' ');
    kept.forEach((k, n) => {
        let re = `\\{${n}\\}`;
        if (k.gluedBefore) re = `\\s*${re}`;
        if (k.gluedAfter) re = `${re}\\s*`;
        out = out.replace(new RegExp(re), () => `\u0000${n}\u0000`);
    });
    return out.replace(/\u0000(\d+)\u0000/g, (all, n) => kept[Number(n)].text);
}

/** A segment in pieces: [{ text }] to translate and [{ mark }] (its number) kept, in order. */
export function splitAtMarks(segment) {
    const out = [];
    let last = 0;
    String(segment).replace(MARK_RE, (all, n, at) => {
        if (at > last) out.push({ text: segment.slice(last, at) });
        out.push({ mark: Number(n) });
        last = at + all.length;
        return all;
    });
    if (last < segment.length) out.push({ text: segment.slice(last) });
    return out;
}

/**
 * Translates texts with `translate(list) -> Promise<list>` (the model's,
 * one string per string): their kept pieces kept; a segment whose marks
 * the model lost translated again piece by piece between them. The texts
 * translated, in order (null: one that could not be put back).
 */
export async function translateTexts(texts, translate) {
    const prepared = texts.map(t => prepareText(t));
    const all = prepared.flatMap(pr => pr.segments);
    const done = all.length ? await translate(all) : [];
    let at = 0;
    const bySegment = prepared.map(pr => { const list = done.slice(at, at + pr.segments.length); at += pr.segments.length; return list; });
    // segments the model lost a mark in: the words between the marks one by one
    const again = [];
    prepared.forEach((pr, i) => {
        const r = pr.rebuild(bySegment[i]);
        if (r.text === null) r.failed.forEach(s => again.push({ i, s, pieces: splitAtMarks(pr.segments[s]) }));
    });
    const pieces = again.flatMap(a => a.pieces.filter(x => x.text !== undefined && hasLetters(x.text)).map(x => x.text.trim()));
    const redone = pieces.length ? await translate(pieces) : [];
    let k = 0;
    again.forEach(a => {
        bySegment[a.i][a.s] = a.pieces.map(x => {
            if (x.mark !== undefined) return `{${x.mark}}`;
            if (!hasLetters(x.text)) return x.text;
            const lead = (x.text.match(/^\s*/) || [''])[0];
            const tail = (x.text.match(/\s*$/) || [''])[0];
            return lead + String(redone[k++] ?? x.text.trim()) + tail;
        }).join('');
    });
    return prepared.map((pr, i) => pr.rebuild(bySegment[i]).text);
}
