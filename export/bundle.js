// ============================================================
// export/bundle.js — One HTML file holding a page (or a deck, or a
// site's pages) and every .gl file it links to, following the links of
// those too. Each file is exported as when exported alone
// (export/html.js); the file shows one at a time in a frame and a click
// on a link to another of them switches to it (export/links.js asks the
// frame's parent): the address shows which (#method), Back works, a deck
// shown from a link has a ← Back (and Esc goes back). Big blocks the
// files share (math fonts, the plot engine, the slide viewer) are kept
// once. Paths in the file are relative to the files' common folder (no
// paths of the computer it was made on).
//
//   buildBundle(entry, { load, prepare, exportOptions, start })
//     start: a site's file (as it lists it) to open on instead of the home
//     -> { html, files: [{ key, file, title }], warnings }
//
// A type made of other files (a site, export/doctypes.js files / nav):
// the files it lists, in its order, each with its menu; anything they
// link to as well.
// ============================================================

import { docExport, menuTitle, menuTitles } from './doctypes.js';
import { projectLinks, parseLink, resolveLinkPath } from '../core/links.js';
import { getExportHtmlString } from './html.js';
import { escapeHtml } from '../core/render.js';

const norm = (path) => resolveLinkPath('', String(path || '').replace(/\\/g, '/'));
const stem = (path) => path.replace(/^.*\//, '').replace(/\.gl$/i, '');

/** The folder holding every path (a/b/x.gl, a/c/y.gl -> a). */
function commonFolder(paths) {
    const split = paths.map(p => p.split('/').slice(0, -1));
    const first = split[0] || [];
    let n = first.length;
    split.forEach(parts => { let i = 0; while (i < n && parts[i] === first[i]) i++; n = i; });
    return first.slice(0, n).join('/');
}

/**
 * The files of the bundle, read: [{ abs, p, siteFile }] (entry first) and warnings.
 *   load(path)   a project from its .gl (throws when it isn't there)
 */
export async function collect(entry, load) {
    const warnings = [];
    const docs = new Map(); // abs path -> { abs, p, siteFile }
    const missing = new Set();
    const add = async (abs, from, file, siteFile = null) => {
        if (docs.has(abs) || missing.has(abs)) return;
        try {
            docs.set(abs, { abs, p: await load(abs), siteFile });
        } catch (e) {
            missing.add(abs);
            warnings.push(`${from}: ${file} is not there (its link leads nowhere)`);
        }
    };
    // a type made of other files (a site): the files it lists, each with its menu (export/doctypes.js)
    const site = docExport(entry.docType).files ? entry : null;
    if (site) {
        const entries = docExport(site.docType).files(site);
        if (!entries.length) warnings.push('the site lists no pages (.home, .entry)');
        for (const e of entries) {
            if (!/\.gl$/i.test(e.file)) { warnings.push(`${e.file}: not a .gl file, left out`); continue; }
            await add(norm(resolveLinkPath(site.projectFolder, e.file)), 'the site', e.file, e.file);
        }
    } else {
        const abs = norm(entry.projectPath || `${entry.projectFolder || ''}/${(entry.projectName || 'page').replace(/[\s\\/:*?"<>|]+/g, '_')}.gl`);
        docs.set(abs, { abs, p: entry, siteFile: null });
    }
    // what they link to, and what those link to
    for (let i = 0; i < docs.size; i++) {
        const d = [...docs.values()][i];
        for (const link of projectLinks(d.p)) {
            const l = parseLink(link.target);
            if (!l || l.kind !== 'file' || !/\.gl$/i.test(l.file)) continue;
            await add(norm(resolveLinkPath(d.p.projectFolder, l.file)), `${stem(d.abs)}.gl, ${link.where}`, l.file);
        }
    }
    return { docs: [...docs.values()], warnings, site };
}

/** Keys for the address (#method): the file's name, made unique. */
function keysFor(docs) {
    const taken = new Set();
    return docs.map(d => {
        const base = stem(d.abs).replace(/[^\w.-]+/g, '-') || 'page';
        let key = base;
        for (let n = 2; taken.has(key); n++) key = `${base}-${n}`;
        taken.add(key);
        return key;
    });
}

/** Big <style>/<script> blocks kept once: { parts, shrink(html) }. */
function sharedParts() {
    const parts = [];
    const index = new Map();
    const shrink = (html) => html.replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/gi, (block) => {
        if (block.length < 2000) return block;
        let i = index.get(block);
        if (i === undefined) { i = parts.length; parts.push(block); index.set(block, i); }
        return `<!--gl-part:${i}-->`;
    });
    return { parts, shrink };
}

const json = (x) => JSON.stringify(x).replace(/</g, '\\u003c');

/**
 * The bundle (see the top of the file).
 *   load(path)       a project from its .gl
 *   prepare(p)       optional, before exporting p (fonts, data)
 *   exportOptions    for each file's export (localAssets in the app's preview)
 */
export async function buildBundle(entry, { load, prepare = async () => {}, exportOptions = {}, start = null }) {
    const { docs, warnings, site } = await collect(entry, load);
    if (!docs.length) return { html: null, files: [], warnings };
    // in the menu: each file's title (its type's: a page's own title), in each language
    const listed = (file) => docs.find(x => x.siteFile === file);
    const titleOf = (file) => (listed(file) ? menuTitle(listed(file).p) : null);
    const titlesOf = (file) => (listed(file) ? menuTitles(listed(file).p) : {});
    const exported = [];
    for (const d of docs) {
        await prepare(d.p);
        const nav = site && d.siteFile ? docExport(site.docType).nav(site, d.siteFile, titleOf, titlesOf) : null;
        exported.push(await getExportHtmlString({ ...exportOptions, site: nav }, d.p));
    }
    const keys = keysFor(docs);
    const root = commonFolder(docs.map(d => d.abs));
    const files = docs.map((d, i) => ({
        key: keys[i],
        file: root ? d.abs.slice(root.length + 1) : d.abs.replace(/^\//, ''),
        title: menuTitle(d.p) || keys[i],
        deck: Boolean(docExport(d.p.docType).deck), // shown full screen, ← Back when reached by a link
        inSite: Boolean(site && d.siteFile), // a deck of the site has its own link to it (no ← Back)
    }));
    // one file alone: its own export, no frame around it
    if (docs.length === 1) return { html: exported[0], files, warnings };
    const { parts, shrink } = sharedParts();
    const shown = files.map((f, i) => ({ ...f, html: shrink(exported[i]) }));
    const title = site ? (site.projectName || 'Site') : files[0].title;
    const startAt = start ? docs.findIndex(d => d.siteFile === start) : -1;
    return { html: shellHtml(title, parts, shown, startAt >= 0 ? keys[startAt] : null), files, warnings };
}

/** The file around them: a frame, ← Back for a deck, a note for a link that leads nowhere. */
function shellHtml(title, parts, docs, start = null) {
    return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title>
<style>
html, body { margin: 0; height: 100%; overflow: hidden; background: #ffffff; }
#gl-frame { border: 0; width: 100%; height: 100%; display: block; }
#gl-back { position: fixed; top: 12px; left: 12px; z-index: 5; padding: 6px 12px; border: 1px solid rgba(148,163,184,0.5); border-radius: 6px; background: rgba(15,23,42,0.75); color: #f8fafc; font: 14px system-ui, sans-serif; cursor: pointer; opacity: 0.35; transition: opacity 0.2s; }
#gl-back:hover, #gl-back:focus-visible { opacity: 1; }
#gl-note { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); z-index: 6; padding: 8px 14px; border-radius: 6px; background: rgba(15,23,42,0.9); color: #f8fafc; font: 14px system-ui, sans-serif; opacity: 0; transition: opacity 0.3s; pointer-events: none; }
#gl-note.show { opacity: 1; }
</style></head><body${start ? ` data-start="${escapeHtml(start)}"` : ''}>
<iframe id="gl-frame" title="${escapeHtml(title)}" allow="fullscreen"></iframe>
<button id="gl-back" type="button" title="Back (Esc)" hidden>← Back</button>
<div id="gl-note" role="status"></div>
<script type="application/json" id="gl-parts">${json(parts)}<\/script>
<script type="application/json" id="gl-docs">${json(docs)}<\/script>
<script>${SHELL_SCRIPT}<\/script>
</body></html>`;
}

// Runs in the exported file (plain ES5-ish, no imports).
const SHELL_SCRIPT = `(function () {
var parts = JSON.parse(document.getElementById('gl-parts').textContent);
var docs = JSON.parse(document.getElementById('gl-docs').textContent);
var frame = document.getElementById('gl-frame');
var back = document.getElementById('gl-back');
var note = document.getElementById('gl-note');
var byKey = {}, byFile = {};
docs.forEach(function (d) { byKey[d.key] = d; byFile[d.file.replace(/\\.gl$/i, '')] = d; });
var current = null, depth = 0, pending = null, trail = [], historyWorks = true, noteTimer = null;

function normalize(path) {
    var out = [];
    path.split('/').forEach(function (s) { if (s === '..') out.pop(); else if (s && s !== '.') out.push(s); });
    return out.join('/');
}
function resolve(from, target) {
    var folder = from.split('/').slice(0, -1).join('/');
    return normalize((folder ? folder + '/' : '') + target);
}
function markup(d) { return d.html.replace(/<!--gl-part:(\\d+)-->/g, function (m, n) { return parts[Number(n)]; }); }
function say(text) {
    note.textContent = text;
    note.classList.add('show');
    clearTimeout(noteTimer);
    noteTimer = setTimeout(function () { note.classList.remove('show'); }, 2600);
}
function show(d, anchor) {
    current = d;
    document.title = d.title;
    back.hidden = !(d.deck && depth > 0 && !d.inSite);
    pending = anchor || null;
    frame.srcdoc = markup(d);
}
frame.addEventListener('load', function () {
    try { frame.contentWindow.focus(); } catch (e) { /* not reachable */ }
    if (pending) { frame.contentWindow.postMessage({ type: 'gluon-go', name: pending }, '*'); pending = null; }
});
function address(d, anchor) { return '#' + d.key + (anchor ? '/' + encodeURIComponent(anchor) : ''); }
function go(d, anchor) {
    trail.push(current);
    depth++;
    if (historyWorks) {
        try { history.pushState({ key: d.key, anchor: anchor || null, depth: depth }, '', address(d, anchor)); }
        catch (e) { historyWorks = false; }
    }
    show(d, anchor);
}
function goBack() {
    if (depth <= 0) return false;
    if (historyWorks) { history.back(); return true; }
    depth--;
    show(trail.pop() || docs[0]);
    return true;
}
window.addEventListener('popstate', function (e) {
    var s = e.state;
    var d = (s && byKey[s.key]) || docs[0];
    depth = s ? s.depth : 0;
    trail.length = Math.min(trail.length, depth);
    show(d, s && s.anchor);
});
function toParent(m) { if (window.parent !== window) window.parent.postMessage(m, '*'); }
function follow(target) {
    if (/^[a-z][\\w+.-]*:/i.test(target)) {
        if (window.parent !== window) toParent({ type: 'gluon-link', target: target });
        else window.open(target, '_blank', 'noopener');
        return;
    }
    var hash = target.indexOf('#');
    var file = hash >= 0 ? target.slice(0, hash) : target;
    var anchor = hash >= 0 ? decodeURIComponent(target.slice(hash + 1)) : null;
    if (!file) { if (anchor) frame.contentWindow.postMessage({ type: 'gluon-go', name: anchor }, '*'); return; }
    var d = byFile[resolve(current.file, file).replace(/\\.(gl|html?)$/i, '')];
    if (!d) { say('Not in this file: ' + file); return; }
    if (d === current) { if (anchor) frame.contentWindow.postMessage({ type: 'gluon-go', name: anchor }, '*'); return; }
    go(d, anchor);
}
// Esc: a deck opened from a link goes back (as leaving a talk); else the frame around this file is told (the app's preview closes)
function exit() { if (!(current && current.deck && goBack())) toParent({ type: 'gluon-exit' }); }
window.addEventListener('message', function (e) {
    if (e.source !== frame.contentWindow || !e.data) return;
    var m = e.data;
    if (m.type === 'gluon-link' && typeof m.target === 'string') follow(m.target);
    else if (m.type === 'gluon-exit') exit();
});
back.addEventListener('click', function () { goBack(); });
window.addEventListener('keydown', function (e) { if (e.key === 'Escape') exit(); });
// opened at #key or #key/name (else a name in the first file)
var start = decodeURIComponent(location.hash.slice(1));
var cut = start.indexOf('/');
var first = byKey[cut >= 0 ? start.slice(0, cut) : start];
var startDoc = first || byKey[document.body.getAttribute('data-start')] || docs[0];
var startAnchor = first ? (cut >= 0 ? start.slice(cut + 1) : null) : (start || null);
try { history.replaceState({ key: startDoc.key, anchor: startAnchor, depth: 0 }, ''); } catch (e) { historyWorks = false; }
show(startDoc, startAnchor);
window.GluonBundle = { files: docs.map(function (d) { return d.key; }), current: function () { return current && current.key; }, follow: follow, back: goBack };
})();`;
