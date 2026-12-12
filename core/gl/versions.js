// ============================================================
// core/gl/versions.js — Versions of a file: kinds of alternative the
// project declares (a language, an audience…), each with its values,
// the first one the default:
//
//   .version {lang} label:Language values:en,fr,de
//   .version {audience} label:Audience values:general,expert
//
// An object says what differs in a version in blocks of its body, under
// its own text: "::name:value" and the settings that change, then (one
// level in) the text in that version; blocks nest (French inside expert:
// the deeper wins). hidden:yes hides it in that version.
//
//   .text id:3 x:100 y:80 width:1200 height:120
//   	The model converges
//   	::lang:fr
//   		Le modèle converge
//   	::audience:expert width:1400
//   		The loss is convex, so gradient descent converges
//   		::lang:fr
//   			La perte est convexe, donc la descente de gradient converge
//
// An object's blocks: el.versions = [{ name, value, params, body?, versions?, lineNo? }]
// (body: the text as written, read by the element's own body reader when
// the version is drawn). No DOM, no state: core/gl/glformat.js reads and
// writes them, the editor and the exports choose a version (later steps).
//
//   splitVersionBlocks(lines, lineNo)   { base: lines, versions } from a body
//   versionBlockLines(versions)          the blocks as body lines
//   checkVersions(project)               an undeclared name or value: an error
//   undeclaredInMacros(project)          the same in macros (the project's, imported files'): reported, not refused
//   inVersion(el, choice, spec)          the object as it is in a version (the deeper block wins)
//   wordsBlock(el, project, gives)       where words typed in the version shown go
//   declaredVersions(project)            [{ name, label, values }]
//   defaultChoice(project)               { name: its first value }
//   combos(values)                       every combination: [{ name: value }]
//   comboKey(combo)                      'lang=fr&audience=expert'
//   withChoice(project, choice, fn)      fn() with the project shown in a version
//   langTitles(holder)                   a name's translations: { fr: … } (a page's title, a site's menu)
//   toReview(block, piece) / setReview(block, piece, on)
//                                        a machine translation not yet revised
//
// review: on a block marks words translated by the machine and not yet
// revised (the Translations table): review:yes all of its words, else the
// pieces still to review (review:"content label", columns col:2, a
// table's cells cell:1,2). Editing them, or accepting them there, takes
// the mark away. It changes nothing drawn.
// ============================================================

/** A block's first line: ::name:value and its settings. */
export const BLOCK_RE = /^::([A-Za-z_]\w*):(\S+)(.*)$/;
/** A version's name (a variable's) and a value. */
export const VERSION_NAME_RE = /^[A-Za-z_]\w*$/;
export const VERSION_VALUE_RE = /^[A-Za-z0-9_-]+$/;

/** The project's versions, as declared: [{ name, label, values }]. */
export function declaredVersions(project) {
    return Array.isArray(project && project.versions) ? project.versions : [];
}

/** Each version at its first value (what the file shows when nothing is chosen). */
export function defaultChoice(project) {
    return Object.fromEntries(declaredVersions(project).filter(v => v.values.length).map(v => [v.name, v.values[0]]));
}

/** The version shown: project._versionChoice (the editor's, not saved; an export's) over the defaults, values it doesn't have dropped. */
export function chosen(project) {
    const out = defaultChoice(project);
    const asked = (project && project._versionChoice) || {};
    declaredVersions(project).forEach(v => { if (v.values.includes(asked[v.name])) out[v.name] = asked[v.name]; });
    return out;
}

/** The versions shown at another value than their first: [{ name, value, label }], in their order. */
export function nonDefault(project) {
    const c = chosen(project);
    return declaredVersions(project).filter(v => c[v.name] !== v.values[0]).map(v => ({ name: v.name, value: c[v.name], label: v.label }));
}

/** Every combination of the values ({ name: [values] }): [{ name: value }] ([{}] without versions). */
export function combos(values) {
    let out = [{}];
    Object.entries(values).forEach(([name, vals]) => {
        out = out.flatMap(c => vals.map(v => ({ ...c, [name]: v })));
    });
    return out;
}

/** A combination as a key: 'lang=fr&audience=expert'. */
export const comboKey = (combo) => Object.entries(combo).map(([k, v]) => `${k}=${v}`).join('&');

/** fn() with the project shown in `choice` (project._versionChoice), put back after: its result. */
export function withChoice(project, choice, fn) {
    const saved = project._versionChoice;
    project._versionChoice = choice;
    try { return fn(); } finally { project._versionChoice = saved; }
}

/**
 * Its blocks that apply in `choice`, in the order they apply: the less
 * nested first (the deeper wins, wherever it is written), in the file's
 * order among those as deep.
 */
export function applyingBlocks(el, choice) {
    return applyingPaths(el, choice).map(path => path[path.length - 1]);
}

/** The applying blocks as paths (the blocks holding each, outermost first), in the order they apply. */
function applyingPaths(el, choice) {
    const out = [];
    const walk = (blocks, path) => (blocks || []).forEach(b => {
        if (choice[b.name] !== b.value) return;
        const here = [...path, b];
        out.push(here);
        walk(b.versions, here);
    });
    walk(el && el.versions, []);
    return out.map((path, i) => ({ path, i })).sort((a, b) => a.path.length - b.path.length || a.i - b.i).map(x => x.path);
}

/**
 * Where words typed in the version shown go: the block showing them now
 * (the last applying one `gives`) if it is for every version not at its
 * default, else blocks for the ones missing made inside it (so they apply
 * only there and win: the expert's French inside ::audience:expert);
 * without one, targetBlock. null when every version is at its default.
 */
export function wordsBlock(el, project, gives) {
    const nd = nonDefault(project);
    if (!nd.length) return null;
    const paths = applyingPaths(el, chosen(project)).filter(path => gives(path[path.length - 1]));
    if (!paths.length) return targetBlock(el, project, true);
    const path = paths[paths.length - 1];
    let block = path[path.length - 1];
    const covered = new Set(path.map(b => b.name));
    nd.filter(x => !covered.has(x.name)).forEach(r => {
        const inner = (block.versions || []).find(b => b.name === r.name && b.value === r.value);
        if (inner) { block = inner; return; }
        const made = { name: r.name, value: r.value, params: {} };
        (block.versions = block.versions || []).push(made);
        block = made;
    });
    return block;
}

/**
 * The block an edit in the version shown goes to: the one for exactly
 * the versions not at their default (nested in the order found, else in
 * their declared order); `create`: made if missing. null when every
 * version is at its default, or (not creating) when there is none.
 */
export function targetBlock(el, project, create = false) {
    const nd = nonDefault(project);
    if (!nd.length) return null;
    let list = el.versions || [];
    let block = null;
    const covered = new Set();
    for (;;) {
        const next = list.find(b => !covered.has(b.name) && nd.some(x => x.name === b.name && x.value === b.value));
        if (!next) break;
        block = next;
        covered.add(next.name);
        list = next.versions || [];
    }
    const remaining = nd.filter(x => !covered.has(x.name));
    if (!remaining.length) return block;
    if (!create) return null;
    remaining.forEach(r => {
        const made = { name: r.name, value: r.value, params: {} };
        if (block) (block.versions = block.versions || []).push(made);
        else (el.versions = el.versions || []).push(made);
        block = made;
    });
    return block;
}

/** Blocks left with nothing (no settings, no text, no blocks inside) removed. */
export function pruneBlocks(el) {
    const prune = (blocks) => (blocks || []).filter(b => {
        if (b.versions) { b.versions = prune(b.versions); if (!b.versions.length) delete b.versions; }
        return Object.keys(b.params || {}).length || b.body !== undefined || (b.versions && b.versions.length);
    });
    if (!el.versions) return;
    el.versions = prune(el.versions);
    if (!el.versions.length) delete el.versions;
}

// ---------- review: machine translations not yet revised ----------

/** The pieces a block's review mark lists ('yes': all). */
function reviewPieces(block) {
    const r = block && block.params && block.params.review;
    if (r === undefined || r === null || r === '' || r === 'no') return [];
    return String(r).split(/\s+/).filter(Boolean);
}

/** Is `piece` of the block's words (all of them: piece omitted) still to review? */
export function toReview(block, piece = null) {
    const list = reviewPieces(block);
    if (!list.length) return false;
    return list.includes('yes') || piece === null || list.includes(piece);
}

/** Marks `piece` (null: all its words, review:yes) to review, or takes the mark away. */
export function setReview(block, piece, on) {
    if (!block) return;
    let list = reviewPieces(block);
    if (on) {
        if (piece === null || list.includes('yes')) list = ['yes'];
        else if (!list.includes(piece)) list.push(piece);
    } else if (piece === null || list.includes('yes')) list = [];
    else list = list.filter(x => x !== piece);
    if (list.length) (block.params = block.params || {}).review = list.join(' ');
    else if (block.params) delete block.params.review;
}

/** A .version line read: { name, label, values } (or an error saying what is wrong). */
export function readVersionLine(name, params, lineNo) {
    if (!VERSION_NAME_RE.test(name || '')) throw new Error(`Line ${lineNo}: .version needs a name, a variable's, e.g. .version {lang} label:Language values:en,fr`);
    const values = String(params.values || '').split(',').map(v => v.trim()).filter(Boolean);
    if (!values.length) throw new Error(`Line ${lineNo}: .version {${name}} needs its values, the first the default (values:en,fr)`);
    const bad = values.find(v => !VERSION_VALUE_RE.test(v));
    if (bad) throw new Error(`Line ${lineNo}: .version {${name}}: “${bad}” is not a value (letters, digits, - and _)`);
    if (new Set(values).size !== values.length) throw new Error(`Line ${lineNo}: .version {${name}} has a value twice`);
    const unknown = Object.keys(params).find(k => k !== 'values' && k !== 'label');
    if (unknown) throw new Error(`Line ${lineNo}: .version takes label and values, not ${unknown}`);
    return { name, label: params.label ? String(params.label) : name, values };
}

/** The .version lines of a project. */
export function versionLines(project, param) {
    return declaredVersions(project).map(v => `.version {${v.name}}${v.label && v.label !== v.name ? ` label:${param(v.label)}` : ''} values:${v.values.join(',')}`);
}

/**
 * A body (its lines, unindented once) split into the object's own lines
 * and its version blocks. `lineNo`: the file's line of lines[0]; a line
 * \::… is text starting with ::.
 */
export function splitVersionBlocks(lines, lineNo = 0, parseParams = () => ({})) {
    const base = [];
    const versions = [];
    let block = null;
    let blockLines = null;
    const close = () => {
        if (!block) return;
        while (blockLines.length && blockLines[blockLines.length - 1] === '') blockLines.pop();
        const inner = splitVersionBlocks(blockLines.map(l => (l.startsWith('\t') ? l.slice(1) : l)), block.lineNo + 1, parseParams);
        if (inner.versions.length) block.versions = inner.versions;
        if (inner.base.some(l => l !== '')) block.body = inner.base.join('\n').replace(/^\n+|\n+$/g, '');
        versions.push(block);
        block = null;
    };
    lines.forEach((line, i) => {
        const m = line.match(BLOCK_RE);
        if (m) {
            close();
            block = { name: m[1], value: m[2], params: parseParams(m[3]), lineNo: lineNo + i };
            blockLines = [];
            return;
        }
        if (block) {
            if (line === '' || line.startsWith('\t') || line.startsWith(' ')) { blockLines.push(line); return; }
            throw new Error(`Line ${lineNo + i}: the object's own text goes before its versions (::${block.name}:${block.value}); this line is not inside it (indent it one more)`);
        }
        base.push(/^\\::/.test(line) ? line.slice(1) : line);
    });
    close();
    return { base, versions };
}

/** A body line of the object's own that would read as a block: escaped (\::). */
export function escapeBlockLike(line) {
    return /^\\*::[A-Za-z_]\w*:\S/.test(line) ? `\\${line}` : line;
}

/** Its blocks as body lines (unindented: the caller indents them with the body). */
export function versionBlockLines(versions, param) {
    const out = [];
    (versions || []).forEach(v => {
        const params = Object.entries(v.params || {}).filter(([, x]) => x !== undefined && x !== null && x !== '')
            .map(([k, x]) => ` ${k}:${param(x)}`).join('');
        out.push(`::${v.name}:${v.value}${params}`);
        if (v.body !== undefined && v.body !== '') String(v.body).split('\n').forEach(l => out.push(l === '' ? '' : `\t${escapeBlockLike(l)}`));
        versionBlockLines(v.versions, param).forEach(l => out.push(l === '' ? '' : `\t${l}`));
    });
    return out;
}

/** Every block of every object (and of a group's children), with its object: [{ el, block }]. */
function allBlocks(elements, out = []) {
    (elements || []).forEach(el => {
        const walk = (blocks) => (blocks || []).forEach(b => { out.push({ el, block: b }); walk(b.versions); });
        walk(el.versions);
        // a macro instance's parts translated (::title, then ::lang:fr inside its text)
        (Array.isArray(el.overrides) ? el.overrides : []).forEach(o => {
            if (typeof o.body !== 'string' || !o.body.split('\n').some(l => BLOCK_RE.test(l))) return;
            try { walk(splitVersionBlocks(o.body.split('\n')).versions); } catch (e) { /* its text: reported when drawn */ }
        });
        if (Array.isArray(el.children)) allBlocks(el.children, out);
        if (Array.isArray(el.extras)) allBlocks(el.extras, out);
    });
    return out;
}

/** A block naming a version the project doesn't declare, or a value it doesn't have: an error saying so. */
export function checkVersions(project, containers) {
    const declared = new Map(declaredVersions(project).map(v => [v.name, v]));
    // a slide's (a page's) name, its section's, its notes
    const named = [];
    containers.forEach(c => {
        const walk = (blocks) => (blocks || []).forEach(b => { named.push({ block: b }); walk(b.versions); });
        walk(c.versions);
        walk(c.sectionVersions);
        try { walk(splitNotes(c.notes).versions); } catch (e) { /* plain notes */ }
    });
    [...named, ...containers.flatMap(c => allBlocks(c.elements))].forEach(({ block }) => {
        const at = block.lineNo ? `Line ${block.lineNo}: ` : '';
        const v = declared.get(block.name);
        if (!v) {
            const known = [...declared.keys()];
            throw new Error(`${at}::${block.name}:${block.value} — the project has no version “${block.name}”${known.length ? ` (it has: ${known.join(', ')})` : ' (declare it: .version {' + block.name + '} values:…)'}`);
        }
        if (!v.values.includes(block.value)) {
            throw new Error(`${at}::${block.name}:${block.value} — “${block.value}” is not one of the project's ${v.label || v.name}: ${v.values.join(', ')}`);
        }
    });
}

/**
 * Blocks in macro definitions (the project's own and those of the files
 * it imports) naming a version the project doesn't declare, or a value it
 * doesn't have: [{ source, macro, name, value, missing: 'version' | 'value' }]
 * (each once). Not an error: a library is shared by files declaring
 * other versions; the app says so (Project settings → Versions).
 */
export function undeclaredInMacros(project) {
    const declared = new Map(declaredVersions(project).map(v => [v.name, v]));
    const seen = new Map();
    Object.values((project && project.macros) || {}).forEach(m => {
        allBlocks(m.children || []).forEach(({ block }) => {
            const v = declared.get(block.name);
            if (v && v.values.includes(block.value)) return;
            const source = m.source && m.source !== 'project' ? m.source : 'this file';
            const key = `${source}|${m.name}|${block.name}:${block.value}`;
            if (!seen.has(key)) seen.set(key, { source, macro: m.name, name: block.name, value: block.value, missing: v ? 'value' : 'version' });
        });
    });
    return [...seen.values()];
}

/**
 * The object as it is in version `choice` ({ name: value }): its blocks
 * that apply, in order, a nested one after the block holding it (the
 * deeper wins). `spec`: its type's format ({ body, parseBody, readVersionBody }), to read
 * a block's text. A block hiding it: _versionHidden. Without blocks that
 * apply: the object itself.
 */
export function inVersion(el, choice, spec = {}) {
    if (!el || !Array.isArray(el.versions) || !el.versions.length) return el;
    const applying = applyingBlocks(el, choice);
    if (!applying.length) return el;
    const out = { ...el };
    applying.forEach(b => {
        Object.entries(b.params || {}).forEach(([k, v]) => {
            if (k === 'hidden') out._versionHidden = v === 'yes';
            else if (k !== 'review') out[k] = v;
        });
        if (b.body !== undefined) {
            if (spec.readVersionBody) spec.readVersionBody(b.body, out);
            else if (spec.parseBody) spec.parseBody(b.body, out, { lineOffset: b.lineNo || 0 });
            else if (spec.body) out[spec.body] = b.body;
        }
    });
    return out;
}

// ---------- names (a slide's, a section's, a page's) and notes ----------
//
//   .section {Introduction}
//   	::lang:fr {Introduction}
//   .slide {Results} id:3
//   	::lang:fr {Résultats}
//   	::audience:general hidden:yes       (the slide skipped in that version)
//   .notes
//   	Start with the headline number.
//   	::lang:fr
//   		Commencer par le chiffre clé.
//
// A name's blocks: slide.versions (a section's on its first slide:
// slide.sectionVersions; a page's: page.versions), the name in
// params.title, so inVersion(slide, choice).title is the name shown and
// _versionHidden a slide skipped. Notes keep their blocks in their text
// (notesIn reads it in a version).

/** A name block's settings: ' {Résultats} hidden:yes' -> { title, hidden }. */
function readNameParams(rest, lineNo) {
    const params = {};
    let s = String(rest || '');
    const brace = s.match(/^\s*\{((?:[^}\\]|\\.)*)\}/);
    if (brace) {
        params.title = brace[1].replace(/\\(.)/g, '$1');
        s = s.slice(brace[0].length);
    }
    for (const [, k, quoted, bare] of s.matchAll(/(\w+):(?:"((?:[^"\\]|\\.)*)"|(\S*))/g)) {
        if (k !== 'hidden' && k !== 'review') throw new Error(`Line ${lineNo}: a name's version takes its name in braces, hidden:yes and review:yes, not ${k}`);
        params[k] = quoted !== undefined ? quoted.replace(/\\(.)/g, '$1') : bare;
    }
    return params;
}

/** The ::name:value lines under a .slide / .section / .page line, as blocks. */
export function readNameBlocks(text, lineNo = 0) {
    const lines = String(text || '').split('\n');
    while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
    if (!lines.some(l => l.trim())) return [];
    const { base, versions } = splitVersionBlocks(lines, lineNo, (rest) => readNameParams(rest, lineNo));
    const stray = base.findIndex(l => l.trim() !== '');
    if (stray >= 0) throw new Error(`Line ${lineNo + stray}: under this line only its name in other versions (::lang:fr {Name}) can go`);
    const textInside = (list) => (list || []).some(b => b.body !== undefined || textInside(b.versions));
    if (textInside(versions)) throw new Error(`Line ${lineNo}: a name's version is one line (::lang:fr {Name}), with no text under it`);
    return versions;
}

/** Name blocks as lines (unindented: the caller indents them). */
export function nameBlockLines(versions) {
    const out = [];
    (versions || []).forEach(b => {
        const p = b.params || {};
        const title = p.title !== undefined ? ` {${String(p.title).replace(/([{}\\])/g, '\\$1')}}` : '';
        out.push(`::${b.name}:${b.value}${title}${p.hidden ? ` hidden:${p.hidden}` : ''}${p.review ? ` review:${plainParam(p.review)}` : ''}`);
        nameBlockLines(b.versions).forEach(l => out.push(`\t${l}`));
    });
    return out;
}

const plainParam = (x) => (/[\s"]/.test(String(x)) || String(x) === '' ? JSON.stringify(String(x)) : String(x));

/** A notes block's settings (review:yes): ' review:yes' -> { review: 'yes' }. */
function notesParams(rest) {
    const params = {};
    for (const [, k, quoted, bare] of String(rest || '').matchAll(/(\w+):(?:"((?:[^"\\]|\\.)*)"|(\S*))/g)) {
        params[k] = quoted !== undefined ? quoted.replace(/\\(.)/g, '$1') : bare;
    }
    return params;
}

/** Notes as written (their blocks inside) -> { text, versions }. */
export function splitNotes(notes) {
    const lines = String(notes || '').split('\n');
    if (!lines.some(l => BLOCK_RE.test(l) || /^\\::/.test(l))) return { text: String(notes || ''), versions: [] };
    const { base, versions } = splitVersionBlocks(lines, 0, notesParams);
    return { text: base.join('\n').replace(/^\n+|\s+$/g, ''), versions };
}

/** { text, versions } -> notes as written. */
export function joinNotes(text, versions) {
    const own = String(text || '').split('\n').map(escapeBlockLike);
    const lines = [...(String(text || '').trim() ? own : []), ...versionBlockLines(versions, plainParam)];
    return lines.join('\n').replace(/\s+$/, '');
}

/** The notes in version `choice`. */
export function notesIn(notes, choice) {
    const { text, versions } = splitNotes(notes);
    if (!versions.length) return text;
    return inVersion({ notes: text, versions }, choice, { body: 'notes' }).notes || '';
}

/** A slide (or page) in version `choice`: { title, hidden }. */
export function slideIn(slide, choice) {
    const v = inVersion(slide, choice);
    return { title: v.title, hidden: Boolean(v._versionHidden) };
}

/** A name's translations (its ::lang:… {Title} blocks): { fr: 'Comment…' }. */
export function langTitles(holder) {
    const out = {};
    ((holder && holder.versions) || []).forEach(b => { if (b.name === 'lang' && b.params && b.params.title !== undefined) out[b.value] = b.params.title; });
    return out;
}
