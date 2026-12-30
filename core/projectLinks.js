// ============================================================
// core/projectLinks.js — The files a project's elements copied from
// elsewhere, each copy with the original it follows. Each element type
// says which in its language (`links(el)`, core/gl/elements.js): figures,
// tables, plot layers' data, paths, choices' and colour keys' options,
// queries' files; the project's variable files too. Every list reads
// this one: the copies sent with "copy this file into the project"
// (backend/projectfiles.py: a file linked again reuses its copy, and a
// copy that follows one original isn't taken for another file only equal
// today), what is refreshed (core/linkedFiles.js, core/plotData.js), and
// Project files.
// ============================================================

import { state, forEachElementDeep } from './state.js';
import { elementLang } from './gl/elements.js';

/**
 * Every link of project `p`: [{ el, copy, original, kind, follow }]
 * (kind 'figure' | 'table' | 'data' | 'vars'). `macros`: the parts of
 * components' definitions too (an instance draws them).
 */
export function projectLinks(p = state, { macros = true } = {}) {
    const out = [];
    const visit = (els) => forEachElementDeep(els || [], el => {
        const lang = elementLang(el.type);
        if (!lang || typeof lang.links !== 'function') return;
        for (const l of lang.links(el) || []) if (l && l.copy) out.push({ el, ...l, original: l.original || '' });
    });
    (p.slides || []).forEach(s => visit(s.elements));
    (p.masters || []).forEach(m => visit(m.elements));
    if (macros) Object.values(p.macros || {}).forEach(m => visit(m.children));
    (p.varFiles || []).forEach(f => { if (f.file) out.push({ el: null, copy: f.file, original: f.original || '', kind: 'vars', follow: f.sync !== false }); });
    return out;
}

/** [{ copy, original }]: the copies that follow an original (sent with every link). */
export function linkedCopies(p = state) {
    return projectLinks(p)
        .filter(l => l.original && l.original !== l.copy)
        .map(l => ({ copy: String(l.copy), original: String(l.original) }));
}
