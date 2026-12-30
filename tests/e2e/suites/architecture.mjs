// Import rules: which folders may import which (see docs/developer.md,
// "Architecture"). No browser: it reads the import lines of every module.
//
// Today's breaches of the rules are listed in KNOWN, so this passes now and
// fails on any new one. Each refactoring step removes some: a KNOWN entry
// that no longer happens fails too ("fixed: remove it from KNOWN"), so the
// list only ever shrinks.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { dirname, join, relative, normalize } from 'node:path';
import { REPO_DIR } from '../helpers.mjs';

const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + JSON.stringify(x) : ''}`);

// ---------- the rules ----------
// A module matching `from` may not import a module matching any of `not`.
const PURE = [ // no global state, no DOM: they will move into packages as they are
    'core/liveEngine.js', 'core/connectors.live.js', 'elements/colorkey/colorkey.live.js', 'elements/plot/plot.live.js', 'elements/plot/plot.mpl.js', 'core/codeSpans.js', 'core/plotLayers.js', 'core/plotSchema.js',
    'core/arrange.js', 'core/steps.js', 'core/registry.js', 'core/shortcuts.js', 'core/gl/glformat.js',
    'code-editor/tokenizer.js', 'code-editor/params.js', 'code-editor/providers.js', 'code-editor/pathAt.js', 'editor/inspector/glNavigation.js',
    'core/gl/doctypes.js', 'core/gl/glue.js', 'core/gl/elements.js', 'core/draw.js', 'types/slides/lang.js', 'elements/lang.js',
];
// an element's language and its drawing: elements/<type>/<type>.lang.js, .render.js
const LANG = /^elements\/[^/]+\/[^/]+\.lang\.js$/;
const RENDER = /^elements\/[^/]+\/[^/]+\.render\.js$/;
const RULES = [
    { name: 'core/ does not import the editor, the interface, elements, exports or document types', from: /^core\//, not: [/^editor(-core)?\//, /^ui\//, /^elements\//, /^export\//, /^present\//, /^types\//] },
    // the editing session (where the editor is, selection, history, saving): generic, for any document type
    // the editor is the same for every document type: a type's editor parts come through editor/docEditor.js
    { name: 'the editor (editor/) does not import a document type (types/)', from: /^editor\//, not: [/^types\//] },
    // the interface asks a type through editor/docEditor.js too (main.js loads the types)
    { name: 'the interface (ui/) does not import a document type\'s editor parts (types/*/editor/)', from: /^ui\//, not: [/^types\/[^/]+\/editor\//] },
    { name: 'editor-core/ uses core/ only (no app editor, interface, elements or document type)', from: /^editor-core\//, not: [/^(editor|ui|elements|export|types|present)\//] },
    { name: 'a document type\'s language (types/*/lang.js) uses core/gl/ only', from: /^types\/[^/]+\/lang\.js$/, not: [/^(?!core\/gl\/)/] },
    { name: 'elements/ do not import the interface or the editor', from: /^elements\//, not: [/^ui\//, /^editor\//] },
    { name: 'export/ uses core/ only', from: /^export\//, not: [/^editor(-core)?\//, /^ui\//, /^elements\//] },
    { name: 'present/ (the viewer) imports nothing of the app', from: /^present\//, not: [/^(core|editor|editor-core|ui|elements|export)\//] },
    { name: 'the code editor (code-editor/) stands alone: what it knows comes from providers', from: /^code-editor\//, not: [/^(?!code-editor\/)/], transitive: true },
    { name: 'an element\'s language (*.lang.js) uses core/gl/ only', from: LANG, not: [/^(?!core\/gl\/)/], transitive: true },
    { name: 'an element\'s drawing (*.render.js) uses no editor, interface or global state', from: RENDER, not: [/^(editor|editor-core|ui)\//, /^core\/state\.js$/], transitive: true },
    // the build's page (compile.html): the model, the elements' drawing and the export, no editor
    { name: 'compiling (compile.js, elements/drawing.js) reaches no editor or interface', from: /^(compile\.js|elements\/drawing\.js)$/, not: [/^(editor|editor-core|ui)\//], transitive: true },
    // also through what they import: glformat.js -> layouts.js -> state.js counts
    { name: 'pure modules use no global state, not even through what they import', from: new RegExp(`^(${PURE.map(p => p.replace(/[./]/g, '\\$&')).join('|')})$|${LANG.source}`), not: [/^core\/state\.js$/, /^(editor|editor-core|ui|export)\//, /^elements\/(?!lang\.js$|[^/]+\/[^/]+\.(?:lang|live)\.js$)/], transitive: true },
];

// Breaches there are today, "importer -> imported", in tests/e2e/architecture-known.txt.
// Only ever remove lines from it.
const KNOWN = readFileSync(join(REPO_DIR, 'tests', 'e2e', 'architecture-known.txt'), 'utf-8')
    .split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));

// ---------- the import graph ----------
const FOLDERS = ['core', 'editor', 'editor-core', 'elements', 'export', 'ui', 'present', 'types', 'code-editor'];
const files = [];
const walk = (dir) => readdirSync(join(REPO_DIR, dir)).forEach(f => {
    const rel = join(dir, f);
    if (statSync(join(REPO_DIR, rel)).isDirectory()) walk(rel);
    else if (f.endsWith('.js')) files.push(rel.split('\\').join('/'));
});
FOLDERS.forEach(walk);
files.push('main.js', 'compile.js');
const IMPORT = /(?:import|export)\s[^'"`]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|^\s*import\s+['"]([^'"]+)['"]/gm;
const edges = [];
for (const f of files) {
    const src = readFileSync(join(REPO_DIR, f), 'utf-8');
    for (const m of src.matchAll(IMPORT)) {
        const spec = m[1] || m[2] || m[3];
        let target;
        if (spec.startsWith('/')) target = spec.slice(1);
        else if (spec.startsWith('.')) target = normalize(join(dirname(f), spec)).split('\\').join('/');
        else continue;
        if (existsSync(join(REPO_DIR, target))) edges.push([f, target]);
    }
}
check('the import graph was read', files.length > 80 && edges.length > 300, { files: files.length, edges: edges.length });

// ---------- checking ----------
const known = new Set(KNOWN);
const importsOf = new Map();
edges.forEach(([a, b]) => { if (!importsOf.has(a)) importsOf.set(a, []); importsOf.get(a).push(b); });
/** [module, the first forbidden module it reaches (through others)] pairs. */
function reaches(start, forbidden) {
    const found = [];
    const seenHere = new Set([start]);
    const queue = [...(importsOf.get(start) || [])];
    while (queue.length) {
        const m = queue.shift();
        if (seenHere.has(m)) continue;
        seenHere.add(m);
        if (forbidden.some(r => r.test(m))) { found.push(m); continue; }
        queue.push(...(importsOf.get(m) || []));
    }
    return found;
}
const seen = new Set();
for (const rule of RULES) {
    const breaches = rule.transitive
        ? files.filter(f => rule.from.test(f)).flatMap(f => reaches(f, rule.not).map(b => `${f} ->> ${b}`))
        : edges.filter(([a, b]) => rule.from.test(a) && rule.not.some(r => r.test(b))).map(([a, b]) => `${a} -> ${b}`);
    breaches.forEach(b => seen.add(b));
    const fresh = [...new Set(breaches.filter(b => !known.has(b)))];
    check(rule.name, !fresh.length, fresh.length ? { new: fresh } : `${new Set(breaches).size} known`);
}
// the open document (state) holds the document only: where the editor is, the selection,
// history and saving are the session's (editor-core/session.js), never read off state
const SESSION_FIELDS = ['currentSlideIndex', 'selectedSlideIndices', 'selectedElementIndex', 'selectedElementIndices', 'editingGroupId',
    'editingMasterIndex', 'undoStack', 'redoStack', 'isDirty', 'lastSnapshot', 'elementClipboard', 'slideClipboard', 'recents'];
const sessionOnState = files.flatMap(f => [...readFileSync(join(REPO_DIR, f), 'utf-8').matchAll(new RegExp(`\\bstate\\.(${SESSION_FIELDS.join('|')})\\b`, 'g'))].map(m => `${f}: state.${m[1]}`));
check('the editing session is not read off the document (session.x, not state.x)', !sessionOnState.length, sessionOnState);

// a document type is a module (types/<name>/): the rest of the app asks it (its lang's noun, can,
// onePage…; its export; its editor parts) and never tests its name. A type's name may be declared
// (docTypes: ['page'] on an element, DEFAULT_DOC_TYPE) but not compared with.
const TYPE_NAME = `'(?:slides?|page|site)'`;
const TYPE_TESTS = [
    new RegExp(`(?:===|!==|==|!=)\\s*${TYPE_NAME}`), new RegExp(`${TYPE_NAME}\\s*(?:===|!==|==|!=)`),
    new RegExp(`\\.includes\\(\\s*${TYPE_NAME}\\s*\\)`), new RegExp(`\\bcase\\s+${TYPE_NAME}\\s*:`),
    /\bdocType\s*(?:===|!==)\s*['"]/,
];
const typeTests = files.filter(f => !f.startsWith('types/') && !f.startsWith('code-editor/')) // the code editor stands alone (its ctx.docType())
    .flatMap(f => readFileSync(join(REPO_DIR, f), 'utf-8').split('\n')
        .map((line, i) => ({ line: line.replace(/\/\/.*$/, ''), at: `${f}:${i + 1}` }))
        .filter(({ line }) => TYPE_TESTS.some(r => r.test(line))).map(({ at }) => at));
check('no code outside types/ tests a document type\'s name (it asks the type: core/gl/doctypes.js, export/doctypes.js, editor/docEditor.js)', !typeTests.length, typeTests);

// what the editor's parts tell each other goes through core/events.js (emit / on): its names are
// written there only, never sent or listened to by hand (exported pages' gluon-* events are theirs)
const EVENTS_SRC = readFileSync(join(REPO_DIR, 'core/events.js'), 'utf-8');
const EVENT_NAMES = [...EVENTS_SRC.matchAll(/:\s*'([a-z]+(?:-[a-z]+)+)'/g)].map(m => m[1]);
const byHand = files.filter(f => f !== 'core/events.js')
    .flatMap(f => readFileSync(join(REPO_DIR, f), 'utf-8').split('\n')
        .map((line, i) => ({ line, at: `${f}:${i + 1}` }))
        .filter(({ line }) => EVENT_NAMES.some(n => new RegExp(`(?:CustomEvent|new Event|addEventListener|removeEventListener)\\(\\s*['"]${n}['"]`).test(line))).map(({ at }) => at));
check('the editor\'s events are sent and listened to through core/events.js (emit, on), by their names there', EVENT_NAMES.length >= 8 && !byHand.length, byHand.length ? byHand : EVENT_NAMES.length);

// an edit is committed one way: editor-core/edits.js commit / change (what it records,
// recordChange, called only from there; the old markDirty gone)
const commitsByHand = files.filter(f => f !== 'editor-core/edits.js' && f !== 'editor-core/saving.js')
    .flatMap(f => readFileSync(join(REPO_DIR, f), 'utf-8').split('\n')
        .map((line, i) => ({ line: line.replace(/\/\/.*$/, ''), at: `${f}:${i + 1}` }))
        .filter(({ line }) => /\b(?:markDirty|recordChange|recordUndoCheckpoint)\s*\(/.test(line) && !/\bfunction\s/.test(line)).map(({ at }) => at));
check('edits are committed through editor-core/edits.js (commit, change) only', !commitsByHand.length, commitsByHand);

// a commit draws what it is asked to (commit({ redraw })), not a redraw by hand right after it
const drawnByHand = files.flatMap(f => {
    const lines = readFileSync(join(REPO_DIR, f), 'utf-8').split('\n').map(l => l.replace(/\/\/.*$/, ''));
    return lines.flatMap((line, i) => (/\bcommit(?:Edit)?\s*\(/.test(line) && !/\bfunction\s/.test(line)
        && lines.slice(i + 1, i + 4).some(l => /\brender(?:Editor|Canvas)\s*\(|EVENT\.slideEdited/.test(l)) ? [`${f}:${i + 1}`] : []));
});
check('a commit is not followed by a redraw by hand (it asks: commit({ redraw }))', !drawnByHand.length, drawnByHand);

// every element comes in parts: its language and its drawing (docs/developer.md)
const elementDirs = readdirSync(join(REPO_DIR, 'elements')).filter(d => statSync(join(REPO_DIR, 'elements', d)).isDirectory());
const incomplete = elementDirs.filter(d => ['lang', 'render'].some(part => !existsSync(join(REPO_DIR, 'elements', d, `${d}.${part}.js`))));
check('every element has its language (<type>.lang.js) and its drawing (<type>.render.js)', !incomplete.length, incomplete);

// the app's elements and the compile page's are the same types
const foldersIn = (file, re) => new Set([...readFileSync(join(REPO_DIR, 'elements', file), 'utf-8').matchAll(re)].map(m => m[1]));
const app = foldersIn('index.js', /import '\.\/([^/]+)\//g);
const drawing = foldersIn('drawing.js', /from '\.\/([^/]+)\/[^/]+\.render\.js'/g);
const differ = [...new Set([...app, ...drawing])].filter(d => app.has(d) !== drawing.has(d));
check('elements/drawing.js draws every element type elements/index.js registers', app.size > 10 && !differ.length, differ);

const stale = [...known].filter(k => !seen.has(k));
check('every known breach still happens (a fixed one: remove it from the list)', !stale.length, stale);
if (process.argv.includes('--list')) console.error([...seen].sort().join('\n'));

console.log(out.join('\n'));
console.log('--- errors ---\n(none)');
