// Styles on words (core/inlineCalls.js): .style key:value {words} and a
// named text style called by its name (.important {words}) drawn as
// spans; variables, math and Markdown inside; code and \.style kept as
// written (a text line starting with a call is escaped in the file, as
// any body line starting with a dot); the file keeps them as typed; the source view colours them
// and suggests them; a font named only there counts as used; the format
// bar writes them (sizes, the text styles and functions, ✕).
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + JSON.stringify(x) : ''}`);
const app = (fn, arg) => page.evaluate(fn, arg);

await page.goto(`${BASE_URL}/index.html`);
const GL = `.project {Words} width:1920 height:1080 grid:0 nextid:20
.palette accent:#ff8800
.style.text {important} fontColor:#0000ff bold:yes textAlign:center
.vars mu:3

.slide {One} id:1
.text id:2 x:100 y:100 width:1200 height:600 fontSize:40
	A .style fontColor:red fontSize:50% {small red} word, .important {key} and .important fontColor:@accent {orange}.
	Inside: .style italic:yes {the value .mu, $x^2$ and **bold**} — \`.style bold:yes {code}\` — \\.style {escaped}
	\\.important {at the start of a line}
	.style fontFamily:"Totally Local Font" {a font of this computer}
`;
const r = await app(async (gl) => {
    await (await import('/ui/project.js')).openSampleProject();
    const { state, applyProjectData, parseProjectContent, serializeProject } = await import('/tests/e2e/page-api.js');
    applyProjectData(parseProjectContent(gl));
    (await import('/tests/e2e/editor-api.js')).selectSlide(0);
    await new Promise(res => setTimeout(res, 300));
    const box = document.querySelector('#slide-canvas [data-element-id="2"]');
    const spans = [...box.querySelectorAll('span.gl-style')];
    const css = (s) => { const c = getComputedStyle(s); return { text: s.textContent, color: c.color, weight: c.fontWeight, style: c.fontStyle, size: c.fontSize, cls: s.className }; };
    const { computerFonts } = await import('/core/fonts.js');
    return {
        content: state.slides[0].elements[0].content,
        spans: spans.map(css),
        boxSize: getComputedStyle(box.querySelector('p') || box).fontSize,
        text: box.textContent,
        unknown: [...box.querySelectorAll('.gl-var-unknown')].map(s => s.textContent),
        katex: Boolean(box.querySelector('span.gl-style .katex')),
        strong: Boolean(box.querySelector('span.gl-style strong')),
        varShown: Boolean(box.querySelector('span.gl-style .gl-var')),
        code: (box.querySelector('code') || {}).textContent,
        fonts: computerFonts(),
        saved: serializeProject(),
    };
}, GL);
const byText = (t) => r.spans.find(s => s.text.startsWith(t)) || {};
check('.style fontColor:red fontSize:50%: a red span, half the size around it', byText('small red').color === 'rgb(255, 0, 0)' && parseFloat(byText('small red').size) * 2 === parseFloat(r.boxSize), [byText('small red'), r.boxSize]);
check('.important {…}: the text style on the words (blue, bold), its class', byText('key').color === 'rgb(0, 0, 255)' && Number(byText('key').weight) >= 700 && /gl-style-important/.test(byText('key').cls), byText('key'));
check('.important fontColor:@accent {…}: one value changed, a theme colour', byText('orange').color === 'rgb(255, 136, 0)' && Number(byText('orange').weight) >= 700, byText('orange'));
check('inside a call: a variable, math and Markdown', byText('the value').style === 'italic' && r.varShown && r.katex && r.strong && r.text.includes('the value 3'), [byText('the value'), r.varShown, r.katex, r.strong]);
check('in code and escaped: written as it is', r.code === '.style bold:yes {code}' && r.text.includes('.style {escaped}'), [r.code, r.text]);
check('a call starting a line (\\.important in the file: the escape of a body line): a call', /gl-style-important/.test(byText('at the start').cls || ''), byText('at the start'));
check('no call is taken for an unknown variable', r.unknown.length === 0, r.unknown);
check('a font named only on words counts as used', r.fonts.includes('Totally Local Font'), r.fonts);
check('the file keeps the calls as typed (a line starting with one escaped)', r.saved.includes('\tA .style fontColor:red fontSize:50% {small red} word') && r.saved.includes('\t\\.style fontFamily:"Totally Local Font" {a font') && r.saved.includes('\t\\.important {at the start'), r.saved.split('\n').filter(l => /Totally|at the start/.test(l)));

// the style changed: every use follows
const after = await app(async () => {
    const { state } = await import('/tests/e2e/page-api.js');
    const { setStyleValue } = await import('/core/defaults.js');
    const { commit } = await import('/editor-core/edits.js');
    setStyleValue('text', 'important', 'fontColor', '#00ff00');
    commit({ redraw: 'all' }); // as Project settings → Styles does
    await new Promise(res => setTimeout(res, 300));
    const s = [...document.querySelectorAll('#slide-canvas [data-element-id="2"] span.gl-style-important')];
    return s.map(x => getComputedStyle(x).color);
});
check('the text style changed: its words follow (the one changed for once keeps its colour)', JSON.stringify(after) === '["rgb(0, 255, 0)","rgb(255, 136, 0)","rgb(0, 255, 0)"]', after);

// the source view: calls coloured, suggested after "." and their settings after ".style "
const src = await app(async () => {
    const m = await import('/editor/inspector/index.js');
    if (!m.isGlInspectorOpen()) m.toggleGlInspector();
    await new Promise(res => setTimeout(res, 300));
    const cm = document.querySelector('.gl-code-editor .CodeMirror').CodeMirror;
    cm.setValue('.slide {One} id:1\n.text id:3 x:0\n\tSee .important {this} and .mu {x}\n\t\\.style bold:yes {start}');
    const hints = async (line, ch) => {
        cm.focus();
        cm.setCursor({ line, ch });
        const { glHints } = await import('/code-editor/providers.js');
        const res = await glHints(cm);
        return res ? res.list.map(h => h.displayText || h.text) : [];
    };
    cm.replaceRange('\n\tNow .', { line: 3, ch: 999 });
    const dot = await hints(4, 6);
    cm.replaceRange('style fo', { line: 4, ch: 6 });
    const keys = await hints(4, 14);
    return {
        call: cm.getTokenTypeAt({ line: 2, ch: 6 }),
        variable: cm.getTokenTypeAt({ line: 2, ch: 27 }),
        start: cm.getTokenTypeAt({ line: 3, ch: 3 }),
        dot, keys,
    };
});
check('the source view colours a call\'s name (also at a line start, after its escape)', /\bgl-call\b/.test(src.call || '') && /\bgl-call\b/.test(src.start || '') && !/gl-call/.test(src.variable || ''), src);
check('"." in a text suggests .style and the text styles', src.dot.some(d => d.startsWith('.style ')) && src.dot.some(d => d.startsWith('.important {')), src.dot);
check('after ".style fo": the settings (fontFamily:, fontSize:, fontColor:)', ['fontFamily:', 'fontSize:', 'fontColor:'].every(k => src.keys.includes(k)), src.keys);

// (the source view closed: what was typed there is applied now, not under the checks below)
await app(async () => { const m = await import('/editor/inspector/index.js'); if (m.isGlInspectorOpen()) m.toggleGlInspector(); });
await page.waitForTimeout(800);

// bold / italic / underline on a whole box: a text style's (style:important), the box's own
const boxes = await app(async () => {
    const { state } = await import('/core/state.js');
    const { setStyleValue } = await import('/core/defaults.js');
    const { exportElementMarkup } = await import('/core/render.js');
    setStyleValue('text', 'important', 'underline', 'yes');
    state.slides[0].elements = [
        { type: 'text', id: 11, x: 100, y: 100, width: 600, height: 100, content: 'styled box', style: 'important' },
        { type: 'text', id: 12, x: 100, y: 300, width: 600, height: 100, content: 'own marks', italic: 'yes', bold: 'no', style: 'important' },
    ];
    (await import('/tests/e2e/editor-api.js')).renderEditor();
    await new Promise(res => setTimeout(res, 200));
    const look = (id) => { const c = getComputedStyle(document.querySelector(`#slide-canvas [data-element-id="${id}"]`)); return [c.fontWeight, c.fontStyle, c.textDecorationLine]; };
    return { a: look(11), b: look(12), html: exportElementMarkup(state.slides[0].elements[0]) };
});
check('a text style\'s bold and underline on a whole box', Number(boxes.a[0]) >= 700 && boxes.a[2] === 'underline', boxes.a);
check('the box\'s own italic, and bold:no over its style', boxes.b[1] === 'italic' && Number(boxes.b[0]) < 700, boxes.b);
check('…in the HTML export too', /font-weight:bold;[^"]*text-decoration:underline/.test(boxes.html), boxes.html.slice(0, 300));

// headings, table parts and plot labels taking a text style
const parts = await app(async () => {
    const { state } = await import('/core/state.js');
    const { createStyle } = await import('/core/defaults.js');
    const { exportElementMarkup } = await import('/core/render.js');
    const { markdownCss } = await import('/core/markdownStyle.js');
    createStyle('text', 'h2', { fontColor: '#ff0000', italic: 'yes' });
    createStyle('text', 'label', { fontColor: '#00aa00', bold: 'yes' });
    state.slides[0].elements = [
        { type: 'text', id: 21, x: 100, y: 100, width: 800, height: 300, content: '## A heading\n\nand words' },
        { type: 'table', id: 22, x: 100, y: 450, width: 800, height: 200, rows: [['a', 'b'], ['c', 'd']], styles: [{ scope: 'row', index: 2, props: { style: 'label', italic: 'yes' } }] },
        { type: 'plot', id: 23, x: 1000, y: 100, width: 800, height: 600, code: '.curve\ny = x', xlabel: 'time', labelStyle: 'label' },
    ];
    (await import('/tests/e2e/editor-api.js')).renderEditor();
    await new Promise(res => setTimeout(res, 400));
    const cs = (sel) => { const n = document.querySelector(sel); if (!n) return null; const c = getComputedStyle(n); return [c.color, c.fontStyle, c.fontWeight]; };
    return {
        h2: cs('#slide-canvas [data-element-id="21"] h2'),
        cell: cs('#slide-canvas [data-element-id="22"] td[data-r="2"][data-c="1"]'),
        label: cs('#slide-canvas [data-element-id="23"] .gl-plot-label'),
        css: markdownCss(state),
        exported: exportElementMarkup(state.slides[0].elements[2]),
    };
});
check('a text style named h2: ## headings take it', parts.h2 && parts.h2[0] === 'rgb(255, 0, 0)' && parts.h2[1] === 'italic' && /h2\{[^}]*color:#ff0000/.test(parts.css), [parts.h2, parts.css]);
check('a table row with style:label (its own italic over it)', parts.cell && parts.cell[0] === 'rgb(0, 170, 0)' && Number(parts.cell[2]) >= 700 && parts.cell[1] === 'italic', parts.cell);
check('a plot\'s labelStyle: its labels take the style, in the export too', parts.label && parts.label[0] === 'rgb(0, 170, 0)' && /gl-plot-label[^>]*color:#00aa00/.test(parts.exported), [parts.label, parts.exported.slice(0, 200)]);

// the format bar: larger / smaller words (one .style, its size changed), the text styles and functions, ✕
const barText = () => app(async () => (await import('/editor-core/liveText.js')).liveSource(document.querySelector('#slide-canvas .element-text')));
const selectAll = async (content) => {
    await app(async (content) => {
        const { state } = await import('/core/state.js');
        state.functions = { boxed: { params: ['body'], body: '.style bg:yellow {.body}' } };
        state.slides[0].elements = [{ type: 'text', id: 9, x: 200, y: 200, width: 900, height: 200, content, fontSize: 40 }];
        (await import('/tests/e2e/editor-api.js')).renderEditor();
    }, content);
    await page.waitForTimeout(200);
    await (await page.$('#slide-canvas .element-text')).dblclick();
    await page.waitForTimeout(200);
    await app(() => { const el = document.querySelector('#slide-canvas .element-text[contenteditable="true"]'); const r = document.createRange(); r.selectNodeContents(el); getSelection().removeAllRanges(); getSelection().addRange(r); });
    await page.waitForTimeout(150);
};
const press = async (sel) => { await page.click(`.format-bar ${sel}`); await page.waitForTimeout(120); };
await selectAll('big words');
const named = await app(() => [...document.querySelectorAll('.format-bar .format-named')].map(b => b.dataset.call));
await press('[data-size="1"]');
const larger = await barText();
check('the format bar lists the text styles and functions', JSON.stringify(named) === '["important","h2","label","boxed"]', named);
check('A+: .style fontSize:120% {…}', larger.trim() === '.style fontSize:120% {big words}', larger);
await page.keyboard.press('Escape');
await selectAll('.style fontSize:120% bold:yes {big words}');
await press('[data-size="1"]');
const again = await barText();
check('A+ on words already in a .style: its size changed (no second call), its other settings kept', again.trim() === '.style fontSize:144% bold:yes {big words}', again);
await page.keyboard.press('Escape');
await selectAll('.style fontSize:120% {big words}');
await press('[data-size="-1"]');
const back = await barText();
check('A− back to the size around: the .style gone', back.trim() === 'big words', back);
await page.keyboard.press('Escape');
await selectAll('key words');
await press('[data-call="important"]');
const styled = await barText();
check('a text style\'s button: .important {…}', styled.trim() === '.important {key words}', styled);
await page.keyboard.press('Escape');
await selectAll('.boxed {.important {key words}}');
await press('[data-cmd="plain"]');
const plain = await barText();
check('✕ removes the calls around the words', plain.trim() === 'key words', plain);
await page.keyboard.press('Escape');

check('no page errors', errors.length === 0, errors);
console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
