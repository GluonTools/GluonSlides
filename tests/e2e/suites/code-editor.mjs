// The .gl code editor (code-editor/) and its providers: what it suggests,
// colours as variables and goes to on Ctrl+click comes from providers
// registered in order (editor/inspector/providers/ for the app); a
// provider added from outside answers too, and code-editor/ runs without
// the app (here, in Node).
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchBrowser, BASE_URL, REPO_DIR } from '../helpers.mjs';

const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + x : ''}`);

// ---------- without the app: Node, no DOM ----------
const P = await import(pathToFileURL(join(REPO_DIR, 'code-editor', 'providers.js')).href);
const doc = (lines) => ({ getLine: (i) => lines[i], lineCount: () => lines.length, getValue: () => lines.join('\n') });
P.registerProvider({
    name: 'notes-only',
    directives: () => [{ text: '.memo ', displayText: '.memo' }],
    complete: (ctx) => (/^\.memo /.test(ctx.lineText) ? ctx.result([{ text: 'urgent:yes ', displayText: 'urgent' }], ctx.ch) : undefined),
    variables: () => ['speed'],
    definition: (ctx) => (ctx.word === 'speed' ? { kind: 'variable', name: 'speed' } : null),
});
P.registerProvider(P.directivesProvider);
let r = P.completionsAt(P.contextAt(doc(['.me']), 0, 3));
check('Node: directive names come from the providers', r && r.list.map(c => c.text).join() === '.memo ', JSON.stringify(r));
r = P.completionsAt(P.contextAt(doc(['.memo ']), 0, 6));
check('Node: a provider answers on its lines', r && r.list[0].displayText === 'urgent');
check('Node: variable names and definitions from providers', P.variableNames().has('speed') && P.definitionAt(P.contextAt(doc(['x speed']), 0, 4, { word: 'speed' })).kind === 'variable');
let threw = false;
try { P.registerProvider({ name: 'notes-only' }); } catch { threw = true; }
check('Node: a name registers once', threw);

// ---------- in the app ----------
const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
await page.goto(`${BASE_URL}/index.html`);
await page.evaluate(async () => {
    await (await import('/ui/project.js')).openSampleProject();
    const { state } = await import('/core/state.js');
    state.vars = { mu: '0.5' };
    state.macros = { badge: { name: 'badge', width: 100, height: 100, children: [{ type: 'text', name: 'label', x: 0, y: 0, width: 100, height: 100, content: 'B' }], source: 'project' } };
});
const app = (fn, arg) => page.evaluate(fn, arg);
/** Suggestions at the end of the last line of `lines`. */
const hints = (lines) => app(async (lines) => {
    const P = await import('/code-editor/providers.js');
    const d = { getLine: (i) => lines[i], lineCount: () => lines.length, getValue: () => lines.join('\n') };
    const last = lines.length - 1;
    const r = P.completionsAt(P.contextAt(d, last, lines[last].length));
    return r ? r.list.map(c => c.displayText) : [];
}, lines);
const definition = (line, ch, word = '') => app(async ([line, ch, word]) => {
    const P = await import('/code-editor/providers.js');
    return P.definitionAt(P.contextAt({ getLine: () => line, lineCount: () => 1 }, 0, ch, { word }));
}, [line, ch, word]);

const names = await app(async () => (await import('/code-editor/providers.js')).providerNames());
check('the app registers its providers, most specific first', names.join() === 'plot,citations,variables,fields,directives,layouts,doctype,format,macros,variable-links', names.join());

let h = await hints(['.sl']);
check('directives: the slides type\'s', h[0] === '.slide {Title} id:', h.join(' | '));
h = await hints(['.ma']);
check('directives: the slides type\'s', h.some(t => t.startsWith('.master')), h.join(' | '));
h = await hints(['.ba']);
check('…and the components\' (.badge …)', h.some(t => t.startsWith('.badge  (component')), h.join(' | '));
h = await hints(['.shape bor']);
check('format: an element\'s parameters', h.includes('borderCol') && h.includes('borderWidth'), h.join(' | '));
h = await hints(['.shape bg:']);
check('format: a colour\'s values', h[0] === 'transparent' && h.some(t => t.startsWith('@')), h.join(' | '));
h = await hints(['.slide {One} layout:ti']);
check('layouts: layout:… offers the layouts', h.some(t => t.startsWith('title-content')), h.join(' | '));
h = await hints(['.slide {One} ']);
check('slides: a slide\'s parameters', h.includes('id') && h.includes('master'), h.join(' | '));
h = await hints(['.macro.badge id:5', '\t::']);
check('macros: ::names of the definition', h.some(t => t.startsWith('::label')), h.join(' | '));
h = await hints(['.text id:3', '\tValue \\var{m']);
check('variables: \\var{', h.some(t => t.startsWith('mu')), h.join(' | '));
h = await hints(['.plot id:3', '\t.cur']);
check('plot: a layer line in a plot\'s body', h.some(t => t.startsWith('.curve')), h.join(' | '));

check('Ctrl+click: a macro', JSON.stringify(await definition('.macro.badge id:5', 3)) === '{"kind":"macro","name":"badge"}');
check('Ctrl+click: a layout', JSON.stringify(await definition('.slide {One} layout:title-content', 22)) === '{"kind":"layout","name":"title-content"}');
check('Ctrl+click: a variable', JSON.stringify(await definition('\tx = mu', 6, 'mu')) === '{"kind":"variable","name":"mu"}');
check('Ctrl+click: nothing on a plain word', (await definition('\tsome text', 3, 'some')) === null);

// a provider added by another module: asked in its turn, and removable
const extra = await app(async () => {
    const P = await import('/code-editor/providers.js');
    const off = P.registerProvider({ name: 'extra', directives: () => [{ text: '.zzz ', displayText: '.zzz (extra)' }] });
    const d = { getLine: () => '.zz', lineCount: () => 1 };
    const on = (P.completionsAt(P.contextAt(d, 0, 3)) || { list: [] }).list.map(c => c.displayText);
    off();
    const after = P.completionsAt(P.contextAt(d, 0, 3));
    return { on, after };
});
check('a provider from outside the app: offered, then removed', extra.on.join() === '.zzz (extra)' && extra.after === null, JSON.stringify(extra));

// ---------- text boxes on the canvas: the same providers (those answering in body text) ----------
const offs = await app(async () => {
    const P = await import('/code-editor/providers.js');
    // asked first, but not in text boxes (no bodyText): skipped there
    window.__offs = [
        P.registerProvider({ name: 'source-only', complete: (ctx) => (/@@$/.test(ctx.before) ? ctx.result([{ text: 'wrong', displayText: 'wrong' }], ctx.ch) : undefined) }),
        P.registerProvider({ name: 'text-too', bodyText: true, complete: (ctx) => (/@@$/.test(ctx.before) ? ctx.result([{ text: 'hello', displayText: 'hello', key: '@@hello', label: 'a greeting' }], ctx.ch) : undefined) }),
    ];
    const { state } = await import('/core/state.js');
    const slide = state.slides.find(s => s.elements.some(e => e.type === 'text'));
    (await import('/tests/e2e/editor-api.js')).selectSlide(state.slides.indexOf(slide));
    return String(slide.elements.find(e => e.type === 'text').id);
});
const box = `[data-element-id="${offs}"]`;
await page.waitForTimeout(200);
await page.dblclick(box);
await page.waitForTimeout(150);
await page.keyboard.press('Control+a');
await page.keyboard.type('.m');
await page.waitForTimeout(150);
const menuKeys = () => page.$$eval('.cite-menu-key', ns => ns.map(n => n.textContent));
let keys = await menuKeys();
check('text box: .name at a line start offers the variables (not directives)', keys.includes('.mu') && !keys.some(k => k.startsWith('.slide')), keys.join(','));
await page.keyboard.press('Enter');
await page.waitForTimeout(100);
const typedText = await page.$eval(box, n => n.textContent);
check('text box: Enter inserts the variable', typedText.includes('.mu'), typedText);
await page.keyboard.type(' @@');
await page.waitForTimeout(150);
keys = await menuKeys();
check('text box: a provider from outside answers if it takes body text; others are not asked', keys.join() === '@@hello', keys.join(','));
await page.keyboard.press('Escape');
await page.keyboard.press('Escape');
await app(() => window.__offs.forEach(off => off()));

check('no page errors', errors.length === 0, errors.join(' | '));
console.log(out.join('\n'));
await browser.close();
