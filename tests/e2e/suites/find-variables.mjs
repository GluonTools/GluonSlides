// Find (Ctrl+F) and replace (Ctrl+R, ui/find.js), in the words written or the
// project's whole .gl text, and variables in
// code: coloured in the source view (\var{…} in text, names in plot
// bodies), Ctrl+click on one goes to its definition (a slider, a file, a
// written value), suggestions while typing a plot formula there.
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + JSON.stringify(x) : ''}`);
const app = (fn, arg) => page.evaluate(fn, arg);

const GL = `.project {Find} version:2 width:1920 height:1080 grid:0 nextid:80
.vars alpha:0.05 Banana:3
.master {Main} id:70
.text id:71 x:10 y:1000 width:400 height:60 fontSize:20
	footer banana

.slide {One} id:1
.text id:2 x:100 y:100 width:800 height:100 fontSize:40
	The error is \\var{alpha} here
.slider id:3 x:100 y:900 width:600 height:70 var:mu min:-3 max:3 step:0.1 value:0
.slide {Two} id:4
.group id:5 x:100 y:300 width:800 height:300 frameWidth:800 frameHeight:300
	.text id:6 x:0 y:0 width:800 height:100 fontSize:40
		A banana inside a group
.plot id:7 x:900 y:100 width:900 height:700 lang:python xmin:-5 xmax:5
	.vline x:mu
	.curve
	y = exp(-(x - mu)**2 / 2) * alpha
`;
await page.goto(`${BASE_URL}/index.html`);
await app(async (gl) => {
    await (await import('/ui/project.js')).openSampleProject();
    const { state, applyProjectData, parseProjectContent, session } = await import('/tests/e2e/page-api.js');
    applyProjectData(parseProjectContent(gl));
    (await import('/tests/e2e/editor-api.js')).selectSlide(0);
}, GL);
await page.waitForTimeout(300);
const where = () => app(async () => {
    const { state, activeElements, session } = await import('/tests/e2e/page-api.js');
    const el = activeElements()[session.selectedElementIndex];
    return { slide: session.currentSlideIndex, master: session.editingMasterIndex, group: session.editingGroupId, el: el ? el.id : null };
});

// ---------- find ----------
await page.mouse.click(700, 980);
await page.keyboard.press('Control+f');
await page.waitForTimeout(100);
check('Ctrl+F opens the find bar', await page.isVisible('.find-bar .find-input'));
await page.selectOption('.find-bar [data-opt="mode"]', 'gl'); // the whole .gl text (the words only: below)
await page.focus('.find-bar .find-input');
await page.keyboard.type('banana');
await page.waitForTimeout(400);
let count = await page.textContent('.find-count');
let w = await where();
check('matches counted (case-insensitive: the vars line, the master, the group)', count === '1 / 3', count);
check('…the first one, Banana:3 in .vars: the source view opens at it', await app(() => document.querySelector('#gl-inspector-drawer')?.classList.contains('open')) && await app(() => { const cm = document.querySelector('.gl-code-editor .CodeMirror').CodeMirror; return cm.getSelection(); }) === 'Banana', w);
await page.keyboard.press('Enter');
await page.waitForTimeout(200);
w = await where();
check('Enter: next — the master slide\'s footer, selected', w.master === 0 && w.el === 71, w);
check('…with where it is', (await page.textContent('.find-where')).includes('master “Main”'));
await page.keyboard.press('Enter');
await page.waitForTimeout(200);
w = await where();
check('next: the text inside a group on slide Two (the group entered, the text selected)', w.slide === 1 && w.group === 5 && w.el === 6 && w.master === null, w);
check('…flashed on the canvas', await app(() => !!document.querySelector('#slide-canvas .find-flash')));
await page.keyboard.press('Shift+Enter');
await page.waitForTimeout(200);
check('Shift+Enter: back to the master', (await where()).el === 71);
await page.click('.find-bar [data-opt="caseSensitive"]');
await page.waitForTimeout(300);
count = await page.textContent('.find-count');
check('Aa: case-sensitive (banana twice)', count === '1 / 2', count);
await page.keyboard.press('Escape');
check('Esc closes it', !(await page.isVisible('.find-bar')));

// ---------- find in the words, and replace ----------
const words = () => app(async () => {
    const { state } = await import('/tests/e2e/page-api.js');
    return { footer: state.masters[0].elements[0].content, group: state.slides[1].elements[0].children[0].content, one: state.slides[0].elements[0].content, sizes: [state.slides[0].elements[0].fontSize, state.slides[1].elements[0].children[0].fontSize] };
});
const undo = () => app(async () => (await import('/editor-core/history.js')).undo());
const fresh = async (q, { replace = '' } = {}) => {
    await page.fill('.find-bar .find-input', q);
    await page.fill('.find-bar .find-replace', replace);
    await page.waitForTimeout(400); // typing searches (a moment later), the first match shown
};
await app(async () => (await import('/editor-core/history.js')).resetHistory()); // undo: back to this deck, not the sample it replaced
await page.mouse.click(700, 980);
await page.keyboard.press('Control+r');
await page.waitForTimeout(100);
check('Ctrl+R opens find with the replacement field', await page.isVisible('.find-bar .find-replace'));
await page.click('.find-bar [data-opt="caseSensitive"]'); // off again
await page.selectOption('.find-bar [data-opt="mode"]', 'text');
await fresh('banana');
count = await page.textContent('.find-count');
check('Text: the words only (the footer and the group\'s text, not the .vars line)', count === '1 / 2', count);
await page.fill('.find-bar .find-replace', 'cherry');
await page.focus('.find-bar .find-replace');
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
let wd = await words();
check('Enter in the replacement: this match replaced (the group\'s text, on slide Two)', wd.group === 'A cherry inside a group' && wd.footer === 'footer banana', wd);
check('…the next one shown', (await page.textContent('.find-count')) === '1 / 1');
await undo();
await page.waitForTimeout(200);
check('undo: back', (await words()).group === 'A banana inside a group');
await fresh('banana', { replace: 'cherry' });
await page.focus('.find-bar .find-replace');
await page.keyboard.press('Control+Enter');
await page.waitForTimeout(300);
wd = await words();
check('Ctrl+Enter: all replaced', wd.group === 'A cherry inside a group' && wd.footer === 'footer cherry', wd);
await undo();
await page.waitForTimeout(200);
wd = await words();
check('…one undo puts them all back', wd.group === 'A banana inside a group' && wd.footer === 'footer banana', wd);
await page.click('.find-bar [data-opt="word"]');
await fresh('nan');
check('Word: whole words only', (await page.textContent('.find-count')) === 'none');
await page.click('.find-bar [data-opt="word"]');
await page.click('.find-bar [data-opt="regex"]');
await fresh('(\\w+) is', { replace: '$1 was' });
await page.focus('.find-bar .find-replace');
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
wd = await words();
check('.*: a regular expression, $1 in the replacement', wd.one === 'The error was \\var{alpha} here', wd.one);
await undo();
await fresh('(unclosed');
check('…a pattern that doesn\'t read: said', (await page.textContent('.find-count')) === 'bad pattern');
await page.click('.find-bar [data-opt="regex"]');
await app(async () => (await import('/tests/e2e/editor-api.js')).selectSlide(1));
await page.selectOption('.find-bar [data-opt="scope"]', 'current');
await fresh('banana');
count = await page.textContent('.find-count');
check('This slide: only its words (not the master\'s footer)', count === '1 / 1', count);
await page.selectOption('.find-bar [data-opt="scope"]', 'all');
await page.selectOption('.find-bar [data-opt="mode"]', 'gl');
await fresh('fontSize:40', { replace: 'fontSize:44' });
await page.focus('.find-bar .find-replace');
await page.keyboard.press('Control+Enter');
await page.waitForTimeout(500);
wd = await words();
check('The whole .gl: a setting replaced everywhere, applied like the source view', wd.sizes.join() === '44,44', wd.sizes);
await undo();
await page.waitForTimeout(200);
check('…one undo', (await words()).sizes.join() === '40,40', (await words()).sizes);
await page.keyboard.press('Escape');

// ---------- undo in the source view goes on into the app's history ----------
await app(async () => { const e = await import('/tests/e2e/editor-api.js'); e.selectSlide(0); (await import('/editor-core/history.js')).resetHistory(); });
await app(async () => { const m = await import('/editor/inspector/index.js'); if (!m.isGlInspectorOpen()) m.toggleGlInspector(); });
await page.waitForTimeout(300);
const typeAtEndOf = (needle, what) => app(({ needle, what }) => {
    const cm = document.querySelector('.gl-code-editor .CodeMirror').CodeMirror;
    const line = cm.getValue().split('\n').findIndex(l => l.includes(needle));
    cm.focus();
    cm.setCursor({ line, ch: cm.getLine(line).length });
    cm.replaceSelection(what, 'end', '+input');
}, { needle, what });
const firstText = () => app(async () => (await import('/tests/e2e/page-api.js')).state.slides[0].elements[0].content);
await typeAtEndOf('The error is', ' X');
await page.waitForTimeout(900); // applied a moment later
await page.mouse.click(700, 980); // away: the source view's text set again (its own history starts afresh)
await page.waitForTimeout(400);
await typeAtEndOf('The error is', ' Y');
await page.waitForTimeout(900);
await page.mouse.click(700, 980);
await page.waitForTimeout(400);
const typed = await firstText();
// its own history emptied, as when the text is set again from the canvas (an edit there, an apply that rewrites it)
await app(() => { const cm = document.querySelector('.gl-code-editor .CodeMirror').CodeMirror; cm.clearHistory(); cm.focus(); });
await page.keyboard.press('Control+z');
await page.waitForTimeout(300);
const once = await firstText();
await page.keyboard.press('Control+z');
await page.waitForTimeout(300);
const twice = await firstText();
check('source view: Ctrl+Z with its own history empty goes on into the app\'s (each apply a step)', typed.endsWith('here X Y') && once.endsWith('here X') && twice.endsWith('here'), { typed, once, twice });
const shown = await app(() => document.querySelector('.gl-code-editor .CodeMirror').CodeMirror.getValue().includes('here X'));
check('…the source view shows the project as it is again', !shown);
await page.keyboard.press('Control+y');
await page.waitForTimeout(300);
check('…and Ctrl+Y redoes', (await firstText()).endsWith('here X'), await firstText());

// ---------- variables in the source view ----------
await app(async () => (await import('/tests/e2e/editor-api.js')).leaveMaster());
const colours = await app(async () => {
    const cm = document.querySelector('.gl-code-editor .CodeMirror').CodeMirror;
    cm.refresh();
    const tokens = [];
    for (let l = 0; l < cm.lineCount(); l++) cm.getLineTokens(l).forEach(t => { if (t.type && t.type.includes('gl-var')) tokens.push([l, t.string]); });
    return { tokens, text: cm.getValue() };
});
const lineOf = (s) => colours.text.split('\n').findIndex(l => l.includes(s));
const marked = (s, name) => colours.tokens.some(([l, t]) => l === lineOf(s) && t === name);
check('\\var{alpha} in a text: alpha coloured as a variable', marked('The error is', 'alpha'), colours.tokens);
check('in a plot: x:mu and the formula\'s mu, alpha coloured; exp and x not', marked('.vline x:mu', 'mu') && marked('y = exp(', 'mu') && marked('y = exp(', 'alpha') && !colours.tokens.some(([, t]) => t === 'exp' || t === 'x'), colours.tokens);

// suggestions while typing a plot formula in the source view
await app(() => {
    const cm = document.querySelector('.gl-code-editor .CodeMirror').CodeMirror;
    const line = cm.getValue().split('\n').findIndex(l => l.includes('y = exp('));
    cm.focus();
    cm.setCursor({ line, ch: cm.getLine(line).length });
});
await page.keyboard.type(' + al', { delay: 40 });
await page.waitForTimeout(250);
const hints = await app(() => [...document.querySelectorAll('.CodeMirror-hints li')].map(li => li.textContent));
await page.keyboard.press('Escape');
for (let k = 0; k < 5; k++) await page.keyboard.press('Backspace');
await page.waitForTimeout(1500); // the source view applies the typed text a moment later
check('source view: typing in a plot formula suggests the variables', hints.some(h => h.startsWith('alpha')), hints);

// Ctrl+click on mu in the source view: its slider
await app(async () => { const m = await import('/tests/e2e/page-api.js'); (await import('/tests/e2e/editor-api.js')).selectSlide(1); m.setEditingGroup(null); m.setSelectedElementIndices([], null); (await import('/tests/e2e/editor-api.js')).renderEditor(); });
await page.waitForTimeout(400); // the source view follows the selection: let it settle
// click the coloured mu itself on the .vline line (Playwright scrolls it into view)
await page.locator('.gl-code-editor .CodeMirror-line', { hasText: '.vline x:mu' }).locator('.cm-gl-var').first().click({ modifiers: ['Control'] });
await page.waitForTimeout(250);
w = await where();
check('Ctrl+click on mu in the source view: the slider, on its slide, selected', w.slide === 0 && w.el === 3, w);

// Ctrl+click in a plot's formula editor: alpha, a written value -> Project settings, its row
await app(async () => (await import('/editor/inspector/index.js')).closeGlInspector());
await app(async () => {
    const { state, setSelectedElementIndices, session } = await import('/tests/e2e/page-api.js');
    (await import('/tests/e2e/editor-api.js')).selectSlide(1);
    setSelectedElementIndices([1], 1);
    (await import('/tests/e2e/editor-api.js')).renderEditor();
});
await page.waitForTimeout(150);
await page.click('[data-layer-toggle="1"]');
await page.waitForTimeout(250);
const apos = await app(() => {
    const cm = document.querySelector('[data-layer-card="1"] .CodeMirror').CodeMirror;
    cm.getWrapperElement().scrollIntoView({ block: 'center' });
    const ch = cm.getLine(0).indexOf('alpha') + 2;
    const c = cm.charCoords({ line: 0, ch }, 'window');
    return { x: c.left, y: (c.top + c.bottom) / 2 };
});
await page.keyboard.down('Control');
await page.mouse.click(apos.x, apos.y);
await page.keyboard.up('Control');
await page.waitForTimeout(300);
check('Ctrl+click in a formula editor on a written value: Project settings → Variables, its row', await page.isVisible('#project-settings-modal.show') && await app(() => !!document.querySelector('[data-var-name="alpha"].find-flash')));
// from the All variables table: a slider row goes to the slider
await page.click('[data-settings-action="var-goto"][data-var="mu"]');
await page.waitForTimeout(250);
w = await where();
check('…and from the table, "a slider" shows that slider', !(await page.isVisible('#project-settings-modal.show')) && w.el === 3, w);

// Ctrl+F is a changeable shortcut
check('Find is in Keyboard shortcuts', await app(async () => (await import('/core/shortcuts.js')).COMMANDS.some(c => c.id === 'find' && c.keys.includes('Ctrl+F'))));

// Ctrl+click on a macro instance, a layout or an import: their definitions
const GL2 = `.project {Defs} version:2 width:1920 height:1080 grid:0 nextid:90
.define {badge} width:400 height:160
	.shape name:frame x:0 y:0 width:400 height:160 bg:#dbeafe
.master {Main} id:80 layouts:section,title-content
.slide {One} id:81 layout:title-content
.macro.badge id:82 x:100 y:300 width:400 height:160
`;
const refs = await app(async (gl) => {
    const N = await import('/editor/inspector/glNavigation.js');
    const { applyProjectData, parseProjectContent } = await import('/tests/e2e/page-api.js');
    applyProjectData(parseProjectContent(gl));
    (await import('/tests/e2e/editor-api.js')).selectSlide(0);
    return [
        N.definitionRefAt('.macro.drawing-3 id:5 x:0 y:0', 9),
        N.definitionRefAt('.slide {One} id:81 layout:title-content', 30),
        N.definitionRefAt('.master {Main} id:80 layouts:section,title-content', 36),
        N.definitionRefAt('.master {Main} id:80 layouts:section,title-content', 45),
        N.definitionRefAt('.import {macros.gl}', 10),
        N.definitionRefAt('.text id:2 x:0', 5),
    ];
}, GL2);
check('definitionRefAt: macro instance, layout:, layouts: item, .import, nothing on a text line',
    JSON.stringify(refs) === JSON.stringify([{ kind: 'macro', name: 'drawing-3' }, { kind: 'layout', name: 'title-content' }, { kind: 'layout', name: 'section' }, { kind: 'layout', name: 'title-content' }, { kind: 'file', name: 'macros.gl' }, null]), refs);
await app(async () => (await import('/editor/inspector/index.js')).openGlInspector({}));
await page.waitForTimeout(300);
const cursorLine = () => app(() => { const cm = document.querySelector('.gl-code-editor .CodeMirror').CodeMirror; return cm.getLine(cm.getCursor().line); });
await page.locator('.gl-code-editor .CodeMirror-line', { hasText: '.badge id:82' }).click({ modifiers: ['Control'], position: { x: 30, y: 5 } });
await page.waitForTimeout(300);
check('Ctrl+click on a component instance in the source view: its .function line', (await cursorLine()).startsWith('.function {badge}'), await cursorLine());
await page.locator('.gl-code-editor .CodeMirror-line', { hasText: 'layout:title-content' }).locator('text=title-content').first().click({ modifiers: ['Control'] }).catch(() => {});
await page.waitForTimeout(500);
const lay = await app(async () => { const cm = document.querySelector('.gl-code-editor .CodeMirror').CodeMirror; return { line: cm.getLine(cm.getCursor().line), status: document.getElementById('gl-inspector-status').textContent }; });
check('Ctrl+click on a built-in layout: layouts.gl, at its (commented) .layout line', lay.line === '# .layout {title-content} label:"Title and content"' && lay.status.includes('built into the app'), lay);
await app(async () => (await import('/editor/inspector/index.js')).closeGlInspector());

// The mouse wheel anywhere over the toolbar scrolls it sideways (when it doesn't fit)
await page.setViewportSize({ width: 700, height: 900 });
await page.waitForTimeout(200);
const bar = await page.$('#editor-toolbar');
const before = await bar.evaluate(b => ({ left: b.scrollLeft, fits: b.scrollWidth <= b.clientWidth }));
const box = await (await page.$('#editor-toolbar .toolbar-btn')).boundingBox();
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await page.mouse.wheel(0, 300);
await page.waitForTimeout(200);
const after = await bar.evaluate(b => b.scrollLeft);
check('the wheel over a toolbar button scrolls the toolbar sideways', !before.fits && after > before.left, { before, after });

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
