// Functions (.function {name}: a parameter line, then a body using
// .param; core/inlineCalls.js): called on words in a text, by name or in
// order, from the project or a library; written back as typed; the
// source view colours and suggests their calls, and Ctrl+click on one
// goes to its .function line.
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + JSON.stringify(x) : ''}`);
const app = (fn, arg) => page.evaluate(fn, arg);

await page.goto(`${BASE_URL}/index.html`);
const GL = `.project {Fns} width:1920 height:1080 grid:0 nextid:20
.palette accent:#ff8800
.function {highlight}
	body:
	\\.style fontColor:@accent bold:yes {.body}
.function {greet}
	to from:
	Hello **.to**, from .from

.slide {One} id:1
.text id:2 x:100 y:100 width:1200 height:600 fontSize:40
	A .highlight {key point} here.
	.greet {Bo} {Ana} / .greet from:Eve {Max} / .shout {loud}
`;
const LIB = '.function {shout}\n\tbody:\n\t\\.style fontSize:150% {.body!}\n';
const r = await app(async ({ gl, lib }) => {
    await (await import('/ui/project.js')).openSampleProject();
    const { state, applyProjectData, parseProjectContent, serializeProject } = await import('/tests/e2e/page-api.js');
    applyProjectData(parseProjectContent(gl));
    const { setLibraryTheme } = await import('/core/theme.js');
    const { parseGlLibrary } = await import('/core/gl/glformat.js');
    setLibraryTheme(state, 'shared.gl', parseGlLibrary(lib).theme);
    (await import('/tests/e2e/editor-api.js')).selectSlide(0);
    const { renderEditor } = await import('/editor/editor.js');
    renderEditor();
    await new Promise(res => setTimeout(res, 300));
    const box = document.querySelector('#slide-canvas [data-element-id="2"]');
    const span = (t) => [...box.querySelectorAll('span.gl-style')].find(s => s.textContent.startsWith(t));
    const hl = span('key point');
    const loud = span('loud');
    return {
        text: box.textContent,
        hl: hl ? { color: getComputedStyle(hl).color, weight: getComputedStyle(hl).fontWeight } : null,
        strong: [...box.querySelectorAll('strong')].map(s => s.textContent),
        loud: loud ? loud.textContent : null,
        unknown: [...box.querySelectorAll('.gl-var-unknown')].map(s => s.textContent),
        saved: serializeProject(),
        functions: state.functions,
    };
}, { gl: GL, lib: LIB });
check('a function from the project: its body with the words (a style inside it, a theme colour)', r.hl && r.hl.color === 'rgb(255, 136, 0)' && Number(r.hl.weight) >= 700, r.hl);
check('arguments in order and by name; Markdown in the body', r.text.includes('Hello Bo, from Ana') && r.text.includes('Hello Max, from Eve') && JSON.stringify(r.strong) === '["Bo","Max"]', [r.text, r.strong]);
check('a function from a library', r.loud === 'loud!', r.loud);
check('no call taken for an unknown variable (.body, .to stay inside the bodies)', r.unknown.length === 0, r.unknown);
check('the file keeps the functions as written', r.saved.includes('.function {highlight}\n\tbody:\n\t\\.style fontColor:@accent bold:yes {.body}\n') && r.saved.includes('.function {greet}\n\tto from:\n\tHello **.to**, from .from\n') && !r.saved.includes('.function {shout}'), r.saved.split('\n').slice(0, 12));

// the source view: .function's body, calls coloured, suggested, Ctrl+click to the declaration
const src = await app(async () => {
    const m = await import('/editor/inspector/index.js');
    if (!m.isGlInspectorOpen()) m.toggleGlInspector();
    await new Promise(res => setTimeout(res, 300));
    const cm = document.querySelector('.gl-code-editor .CodeMirror').CodeMirror;
    const lines = cm.getValue().split('\n');
    const at = lines.findIndex(l => l.includes('A .highlight {key point}'));
    const { glHints } = await import('/code-editor/providers.js');
    cm.focus();
    cm.replaceRange('\n\tNow .h', { line: at, ch: lines[at].length });
    cm.setCursor({ line: at + 1, ch: 7 });
    const res = await glHints(cm);
    const dot = res ? res.list.map(h => h.displayText || h.text) : [];
    cm.replaceRange('', { line: at, ch: lines[at].length }, { line: at + 1, ch: 7 });
    const fnLine = lines.findIndex(l => l.startsWith('.function {highlight}'));
    return {
        at, fnLine,
        call: cm.getTokenTypeAt({ line: at, ch: 4 }),
        bodyLine: cm.getTokenTypeAt({ line: fnLine + 2, ch: 4 }),
        dot,
    };
});
check('the source view colours a function\'s call', /\bgl-call\b/.test(src.call || ''), src.call);
check('a .function\'s lines are its body (a call in it coloured)', /\bgl-call\b/.test(src.bodyLine || ''), src.bodyLine);
check('"." in a text suggests the functions with their parameters', src.dot.some(d => d.startsWith('.highlight {body}')), src.dot);

await page.locator('.gl-code-editor .CodeMirror-line', { hasText: 'A .highlight {key point}' }).locator('.cm-gl-call').first().click({ modifiers: ['Control'] });
await page.waitForTimeout(400);
const jumped = await app(() => { const cm = document.querySelector('.gl-code-editor .CodeMirror').CodeMirror; return cm.getLine(cm.getCursor().line); });
check('Ctrl+click on a call: its .function line', jumped.startsWith('.function {highlight}'), jumped);

check('no page errors', errors.length === 0, errors);
console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
