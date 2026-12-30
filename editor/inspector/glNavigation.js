// ============================================================
// editor/inspector/glNavigation.js — Pure helpers mapping between
// .gl text lines and { slideId, elementId } targets (slideId: the
// page's, whatever the document type calls it: .slide, .page). No DOM,
// no state: easy to test in isolation.
// ============================================================

import { docTypes, docTypeContainers } from '../../core/gl/doctypes.js';
import { elementDirectiveWords, isDirectiveWord } from '../../core/gl/glformat.js';
import { pathAt } from '../../code-editor/pathAt.js';

/** A page's directive line (.slide, .page: each type's `container`)? */
function isPageLine(trimmed) {
    const words = docTypes().map(t => t.container).filter(Boolean);
    return words.some(w => new RegExp(`^\\.${w}\\b`).test(trimmed));
}

/** A line of a directive holding elements (.slide, .master, .page)? */
function isContainerLine(line) {
    return docTypeContainers().some(w => new RegExp(`^\\s*\\.${w}\\b`).test(line));
}

/** A component's instance line: .card … (a word no directive has), or .macro.card (already trimmed). The component's name, or null. */
export function instanceNameOf(trimmed) {
    const m = /^\.(?:macro\.)?([\w-]+)(?=\s|$)/.exec(trimmed);
    if (!m) return null;
    if (trimmed.startsWith('.macro.')) return m[1];
    return isDirectiveWord(m[1]) ? null : m[1];
}

/** `.element.*` (or `.text`, `.shape`…: core/gl/glformat.js shortElementTypes) or an instance line (already trimmed). */
function isElementLine(trimmed) {
    if (trimmed.startsWith('.element.') || instanceNameOf(trimmed)) return true;
    const m = /^\.([\w-]+)(?=\s|$)/.exec(trimmed);
    return Boolean(m) && elementDirectiveWords().includes(m[1]);
}

export function parseIdValue(raw) {
    if (raw === undefined || raw === null || raw === '') return null;
    const num = Number(raw);
    return Number.isFinite(num) ? num : String(raw);
}

function extractIdFromDirective(line) {
    const m = String(line ?? '').match(/(?:^|\s)id:(?:"([^"]*)"|(\S+))/);
    if (!m) return null;
    return parseIdValue(m[1] !== undefined ? m[1] : m[2]);
}

function hasIdParam(line, targetId) {
    return targetId !== null && extractIdFromDirective(line) === targetId;
}

/**
 * Line index of the directive for `elementId` inside `slideId` (or of
 * the slide itself when no element is given). Falls back to the slide
 * line, then to line 0; returns -1 only when no target was requested.
 */
export function findGlTargetLine(glText, { slideId = null, elementId = null } = {}) {
    const lines = String(glText ?? '').split('\n');
    const normSlideId = parseIdValue(slideId);
    const normElementId = parseIdValue(elementId);

    let slideLineIndex = -1;
    let inTargetSlide = normSlideId === null;

    for (let i = 0; i < lines.length; i++) {
        const trimmed = lines[i].trimStart();

        if (isPageLine(trimmed)) {
            if (normSlideId === null) continue;
            if (hasIdParam(trimmed, normSlideId)) {
                slideLineIndex = i;
                inTargetSlide = true;
                if (normElementId === null) return i;
            } else if (inTargetSlide) {
                break;
            }
            continue;
        }

        if (normElementId !== null && inTargetSlide
            && isElementLine(trimmed) && hasIdParam(trimmed, normElementId)) {
            return i;
        }
    }

    if (slideLineIndex !== -1) return slideLineIndex;
    return normElementId !== null || normSlideId !== null ? 0 : -1;
}

/** The { slideId, elementId } that the given line belongs to, or null. */
export function findTargetAtLine(glText, lineIdx) {
    const lines = String(glText ?? '').split('\n');
    if (lineIdx < 0 || lines.length === 0) return null;
    const clamped = Math.min(lineIdx, lines.length - 1);

    let slideId = null;
    let elementId = null;
    for (let i = 0; i <= clamped; i++) {
        const trimmed = lines[i].trimStart();
        if (isPageLine(trimmed)) {
            slideId = extractIdFromDirective(trimmed);
            elementId = null;
        } else if (trimmed.startsWith('.define') || trimmed.startsWith('.function')) {
            // Definitions are not on a slide.
            slideId = null;
            elementId = null;
        } else if (isElementLine(trimmed)) {
            // Elements inside definitions have no id; keep the enclosing one.
            const id = extractIdFromDirective(trimmed);
            if (id !== null) elementId = id;
        }
    }

    if (slideId === null && elementId === null) return null;
    return { slideId, elementId };
}

export function formatTargetLabel(target = {}, lineIdx = -1) {
    const parts = [];
    if (target.slideId !== null && target.slideId !== undefined) parts.push(`slide id:${target.slideId}`);
    if (target.elementId !== null && target.elementId !== undefined) parts.push(`element id:${target.elementId}`);
    const desc = parts.length ? ` (${parts.join(', ')})` : '';
    return lineIdx >= 0 ? `Line ${lineIdx + 1}${desc}` : 'Full file';
}

/**
 * What a Ctrl+click at column `ch` of a .gl line names, when it is the
 * name of something defined elsewhere: { kind: 'macro', name } (an
 * instance, .card or .macro.card: also drawings), { kind: 'layout',
 * name } (a page's layout:name, a master's layouts:a,b), or
 * { kind: 'file', name } (.import {file}, .include {file}), { kind: 'link', name: target }
 * (link:target, [words](target)); on a query, from:/as: { kind: 'record',
 * name } (a kind of entry: its component, else its entries), { kind: 'bib' },
 * or { kind: 'path', name } (a data file); any file path written on a line
 * (filePath:, original:, .data {…}): { kind: 'path', name }. Null otherwise.
 */
export function definitionRefAt(lineText, ch) {
    const line = String(lineText ?? '');
    const within = (start, end) => ch >= start && ch <= end;
    let m = line.match(/^(\s*)\.(?:macro\.)?[\w-]+/);
    const instance = m && instanceNameOf(line.trimStart());
    if (instance && within(m[1].length, m[0].length)) return { kind: 'macro', name: instance };
    // link:target on an object's line, [words](target) in a text: where it leads (core/links.js)
    for (const l of line.matchAll(/(?:^|\s)link:("(?:[^"\\]|\\.)*"|\S+)|\]\(\s*<?([^)\s>]+)>?/g)) {
        const raw = l[1] ?? l[2];
        const start = l.index + l[0].indexOf(raw);
        if (within(l.index + (l[1] ? l[0].indexOf('link:') : 0), start + raw.length)) {
            const target = raw.startsWith('"') ? raw.slice(1, -1).replace(/\\(.)/g, '$1') : raw;
            return target ? { kind: 'link', name: target } : null;
        }
    }
    m = line.match(/^(\s*)\.(?:import|include)\s*\{([^}]*)\}/);
    if (m && within(m[1].length, m[0].length)) return { kind: 'file', name: m[2].trim() };
    // a query's from: / as: (core/query.js)
    if (/^\s*\.query\b/.test(line)) {
        for (const q of line.matchAll(/(?:^|\s)(from|as):("[^"]*"|\S+)/g)) {
            const start = q.index + q[0].indexOf(q[1]);
            if (!within(start, start + q[1].length + 1 + q[2].length)) continue;
            const value = q[2].replace(/^"|"$/g, '');
            if (!value) return null;
            if (value === '.bib') return { kind: 'bib' };
            if (/\.(csv|tsv|json)$/i.test(value)) return { kind: 'path', name: value, line };
            if (q[1] === 'as' && ['table', 'list'].includes(value)) return null;
            return { kind: 'record', name: value };
        }
    }
    if (isContainerLine(line)) {
        for (const p of line.matchAll(/(?:^|\s)(layouts?):("[^"]*"|\{[^}]*\}|\S+)/g)) {
            const start = p.index + p[0].indexOf(p[1]);
            const end = start + p[1].length + 1 + p[2].length;
            if (!within(start, end)) continue;
            const value = p[2].replace(/^["{]|["}]$/g, '');
            if (p[1] === 'layout') return value ? { kind: 'layout', name: value } : null;
            // layouts:a,b,c: the one under the click (the first when on the key)
            const valueStart = start + p[1].length + 1 + (/^["{]/.test(p[2]) ? 1 : 0);
            let pos = valueStart;
            const names = value.split(',');
            for (const n of names) {
                if (ch <= pos + n.length) return n.trim() ? { kind: 'layout', name: n.trim() } : null;
                pos += n.length + 1;
            }
            return names[0].trim() ? { kind: 'layout', name: names[0].trim() } : null;
        }
    }
    // a file written on a directive's line (a parameter, .data {…}): what to open
    const path = /^\s*\./.test(line) ? pathAt(line, ch) : null;
    return path ? { kind: 'path', name: path, line } : null;
}
