// ============================================================
// export/share.js — A project to share, as a .zip: its .gl files (the
// project, the files it links to: a site's pages) and every file they
// use, so that the same talk opens and builds on another computer with
// Gluon. Nothing in it tells how the sender's own folders are organised:
//
//   files inside the project   in the zip where they are (relative paths)
//   files the talk needs that live elsewhere (an .import library, a
//                     figure or a data file named by its full path)
//                     copied in (shared/, figures/, data/) and their
//                     paths rewritten
//   links to originals (a copy that follows a file elsewhere: a figure's
//                     originalPath, a table's, a choice's, a layer's or a
//                     variable file's original; a link: to a file
//                     outside)  mode 'local' (the default): removed, only
//                     the copies kept; mode 'relative': rewritten
//                     relative to the .gl (../../results/plot.png), so
//                     they still follow on a computer laid out the same
//                     (one only reachable from the top of the disk, or
//                     on another drive: removed)
//
// Pure: planShare works on what was read (ui/shareZip.js reads, and
// backend/share_zip.py writes the zip).
//
//   planShare(docs, { mode, name })
//     docs: [{ abs, text, p, libraries: { file: text }, extra: [paths] }]
//       abs: the .gl file's full path; text: its .gl text; p: it read
//       (core/project.js); libraries: its imported files' texts, by the
//       name it imports them with; extra: other files of its folder to
//       take (macros.tex, bibliography.bib, files its text names); folders:
//       its folders to take whole (fonts/)
//     -> { texts: { zip path: text }, files: [{ zip, from }], folders: [{ zip, from }],
//          removed: [{ file, key, path }], relinked: [{ file, key, from, to }] }
// ============================================================

import { elementLang } from '../core/gl/elements.js';
import { formatGlParams } from '../core/gl/glformat.js';
import { forEachElementDeep } from '../core/state.js';
import { MD_IMAGE_RE, markdownTexts } from '../core/draw.js';
import { relativePath, parseLink } from '../core/links.js';

export const SHARE_MODES = ['local', 'relative'];

/** A path with / and without . or .. parts (C:\\a\\..\\b -> C:/b; a leading / kept, none added). */
function norm(path) {
    const s = String(path || '').replace(/\\/g, '/');
    const out = [];
    for (const part of s.split('/')) {
        if (part === '..') { if (out.length && out[out.length - 1] !== '..') out.pop(); else out.push('..'); }
        else if (part && part !== '.') out.push(part);
    }
    return (s.startsWith('/') ? '/' : '') + out.join('/');
}
const isAbs = (path) => /^([A-Za-z]:)?[\\/]/.test(path) || /^~/.test(path);
const absOf = (folder, path) => norm(isAbs(path) ? path : `${folder}/${path}`);
const dirOf = (path) => path.replace(/\/[^/]*$/, '') || '/';
const baseOf = (path) => path.replace(/^.*\//, '');
const inside = (root, abs) => abs === root || abs.startsWith(root.endsWith('/') ? root : `${root}/`);
const drive = (path) => (/^([A-Za-z]):/.exec(path) || [])[1]?.toLowerCase() || '';
const notAFile = (path) => !path || /^(data:|blob:|gluon:|[a-z][\w+.-]*:\/\/|mailto:|#)/i.test(path);
const IMAGE = /\.(png|jpe?g|gif|svg|webp|bmp|tiff?|avif|pdf)$/i;

/** A relative path from `folder` that climbs to the top of the disk: the whole path again (it would tell everything, and follow nothing elsewhere). */
function toTheTop(folder, rel) {
    const ups = (rel.match(/^(\.\.\/)*/)[0].length) / 3;
    const depth = folder.split('/').filter(part => part && !/^[A-Za-z]:$/.test(part)).length;
    return ups > 0 && ups >= depth;
}

/** The folder holding all the folders given. */
function commonFolder(folders) {
    const split = folders.map(f => f.split('/'));
    const first = split[0] || [];
    let n = first.length;
    split.forEach(parts => { let i = 0; while (i < n && parts[i] === first[i]) i++; n = i; });
    return first.slice(0, n).join('/') || '/';
}

/** The files project `p` uses, as its .gl names them: its elements' (macros' too), Markdown images, variable files, imports. */
export function fileRefs(p) {
    const out = new Set();
    const add = (path) => { if (typeof path === 'string' && path.trim() && !notAFile(path.trim())) out.add(path.trim()); };
    const visit = (els) => forEachElementDeep(els || [], el => {
        const lang = elementLang(el.type);
        if (lang && typeof lang.files === 'function') (lang.files(el) || []).forEach(add);
        if (el.type === 'figure' && !el.filePath && el.originalPath) add(el.originalPath); // shown from its original
        for (const text of markdownTexts(el)) {
            for (const m of String(text).matchAll(MD_IMAGE_RE)) {
                let path = m[1];
                try { path = decodeURIComponent(path); } catch (e) { /* as written */ }
                add(path);
            }
        }
    });
    (p.slides || []).forEach(s => visit(s.elements));
    (p.masters || []).forEach(m => visit(m.elements));
    Object.values(p.macros || {}).forEach(m => visit(m.children));
    (p.varFiles || []).forEach(f => add(f.file));
    (p.imports || []).forEach(add);
    Object.values(p._libraryImports || {}).forEach(list => (list || []).forEach(add));
    return [...out];
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** `text` with path `from` (where it stands as a path: after `:`, `{`, `(`, a quote) written `to`. */
function replacePath(text, from, to) {
    const forms = new Set([from, encodeURI(from)]);
    let out = text;
    for (const f of forms) {
        out = out.replace(new RegExp(`(^|[\\s:{("<])${esc(f)}(?=$|[\\s})"#>])`, 'gm'), (m, before) => `${before}${to}`);
    }
    return out;
}

// a parameter on a directive line (.element…, a plot's layer, .vars, .data): key:value or key:"value"
const PARAM = /(\s)(originalPath|original|link):("(?:[^"\\]|\\.)*"|\S+)/g;
const DIRECTIVE = /^\s*\\?\./;
const unquote = (v) => (v.startsWith('"') ? v.slice(1, -1).replace(/\\(.)/g, '$1') : v);
const param = (key, value) => formatGlParams({ [key]: value });

/** Plans the zip (see the top of this file). */
export function planShare(docs, { mode = 'local', name = '' } = {}) {
    if (!SHARE_MODES.includes(mode)) throw new Error(`share mode: ${mode}?`);
    docs = docs.map(d => ({ ...d, abs: norm(d.abs) }));
    const root = commonFolder(docs.map(d => dirOf(d.abs)));
    const top = String(name || baseOf(docs[0] ? docs[0].abs : 'project').replace(/\.gl$/i, '')).replace(/[\s\\/:*?"<>|]+/g, '_') || 'project';
    const zipOf = (abs) => `${top}/${abs === root ? '' : abs.slice(root.length).replace(/^\//, '')}`;
    const docPaths = new Set(docs.map(d => d.abs));
    const texts = {};
    const files = new Map(); // zip path -> from (full path)
    const folders = new Map(); // idem, folders taken whole
    const removed = [];
    const relinked = [];
    const copiedIn = new Map(); // folder + '\n' + original full path -> its path in that folder

    /** Where an outside file goes in `folder` (shared/, figures/, data/), named once. */
    function bringIn(folder, abs) {
        const key = `${folder}\n${abs}`;
        if (copiedIn.has(key)) return copiedIn.get(key);
        const sub = /\.gl$/i.test(abs) ? 'shared' : IMAGE.test(abs) ? 'figures' : 'data';
        const name0 = baseOf(abs).replace(/[\s"{}()<>#%]+/g, '_') || 'file';
        const dot = name0.lastIndexOf('.');
        const [stem, ext] = dot > 0 ? [name0.slice(0, dot), name0.slice(dot)] : [name0, ''];
        let rel = `${sub}/${name0}`;
        for (let i = 1; files.has(zipOf(`${folder}/${rel}`)) && files.get(zipOf(`${folder}/${rel}`)) !== abs; i++) rel = `${sub}/${stem}_${i}${ext}`;
        files.set(zipOf(`${folder}/${rel}`), abs);
        copiedIn.set(key, rel);
        return rel;
    }

    for (const d of docs) {
        const folder = dirOf(d.abs);
        const file = baseOf(d.abs);
        const map = new Map(); // a path as written -> as written in the zip

        // the files it uses
        for (const ref of fileRefs(d.p || {})) {
            const abs = absOf(folder, ref);
            if (inside(root, abs)) {
                if (!docPaths.has(abs)) files.set(zipOf(abs), abs);
                if (isAbs(ref)) map.set(ref, relativePath(folder, abs));
            } else map.set(ref, bringIn(folder, abs));
        }
        (d.extra || []).forEach(rel => { const abs = absOf(folder, rel); if (inside(root, abs)) files.set(zipOf(abs), abs); });
        (d.folders || []).forEach(rel => { const abs = absOf(folder, rel); if (inside(root, abs)) folders.set(zipOf(abs), abs); });

        /** A .gl text (the project's or a library's) with its paths and links rewritten. */
        const rewrite = (text) => {
            // links first: an original that is also a file used stays a link to it, not to its copy
            let out = String(text || '').split('\n').map(line => (!DIRECTIVE.test(line) ? line : line.replace(PARAM, (m, sp, key, raw) => {
                const value = unquote(raw);
                // a figure shown from its original: that file, copied in, is now its file
                if (key === 'originalPath' && !/\sfilePath:/.test(line)) return `${sp}${param('filePath', map.get(value) || value)}`;
                if (key === 'link') {
                    const l = parseLink(value);
                    if (!l || l.kind !== 'file') return m;
                    const abs = absOf(folder, l.file);
                    const hash = l.anchor !== null ? `#${encodeURIComponent(l.anchor)}` : '';
                    if (inside(root, abs)) {
                        if (!docPaths.has(abs)) files.set(zipOf(abs), abs);
                        return isAbs(l.file) ? `${sp}${param('link', `${relativePath(folder, abs)}${hash}`)}` : m;
                    }
                }
                // a link to a file elsewhere (an original, a link: outside)
                const abs = absOf(folder, key === 'link' ? parseLink(value).file : value);
                const rel0 = relativePath(folder, abs);
                if (mode === 'relative' && !value.startsWith('~') && drive(abs) === drive(folder) && !toTheTop(folder, rel0)) {
                    const rel = rel0 + (key === 'link' && parseLink(value).anchor !== null ? `#${encodeURIComponent(parseLink(value).anchor)}` : '');
                    relinked.push({ file, key, from: value, to: rel });
                    return `${sp}${param(key, rel)}`;
                }
                removed.push({ file, key, path: value, ...(mode === 'relative' ? { why: 'no relative path' } : {}) });
                return '';
            }))).join('\n');
            [...map].sort((a, b) => b[0].length - a[0].length).forEach(([from, to]) => { out = replacePath(out, from, to); });
            return out;
        };

        texts[zipOf(d.abs)] = rewrite(d.text);
        for (const [lib, text] of Object.entries(d.libraries || {})) {
            if (typeof text !== 'string') continue;
            const abs = absOf(folder, map.get(lib) || lib);
            texts[zipOf(abs)] = rewrite(text);
        }
    }
    Object.keys(texts).forEach(z => files.delete(z));
    const list = (m) => [...m].map(([zip, from]) => ({ zip, from }));
    return { texts, files: list(files), folders: list(folders), removed, relinked, top };
}
