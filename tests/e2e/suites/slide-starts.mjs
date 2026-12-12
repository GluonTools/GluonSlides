// Inputs start where their slide sets them, at each visit (core/variables.js
// slideInputValues, export/html.js arrive): several sliders of one variable
// on different slides each show their own start, on the canvas, in
// thumbnails, in the exported HTML (arriving there again resets it), and a
// slide without one keeps the value of the last slide before it that has one.
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + x : ''}`);
const app = (fn, arg) => page.evaluate(fn, arg);

await page.goto(`${BASE_URL}/index.html`);
await page.waitForTimeout(300);

// slide 1: r starts at 0; slide 2: none (b only); slide 3: r at 0.5; slide 4: r at 0.2
const GL = `.project {Starts} type:slides glversion:2 width:1920 height:1080
.slide {One} id:1
.slider id:11 x:100 y:100 width:600 height:70 var:r min:-1 max:1 step:0.05 value:0
.text id:12 x:100 y:300 width:600 height:80
	r = \\var{r}
.slide {Two} id:2
.text id:21 x:100 y:300 width:600 height:80
	r = \\var{r}, b = \\var{b}
.slide {Three} id:3
.slider id:31 x:100 y:100 width:600 height:70 var:r min:-1 max:1 step:0.05 value:0.5
.slide {Four} id:4
.slider id:41 x:100 y:100 width:600 height:70 var:r min:-1 max:1 step:0.05 value:0.2
.slider id:42 x:100 y:200 width:600 height:70 var:b min:0 max:10 step:1 value:7
`;

// ---------- the values on each slide ----------
const values = await app(async (gl) => {
    const { parseGl } = await import('/core/gl/glformat.js');
    const V = await import('/core/variables.js');
    const p = parseGl(gl);
    return [0, 1, 2, 3].map(s => { const v = V.slideInputValues(p, s); return [v.r, v.b]; });
}, GL);
check('a slide\'s own slider sets its start', values[0][0] === 0 && values[2][0] === 0.5 && values[3][0] === 0.2, JSON.stringify(values));
check('…a slide without one: the last slide before it that has one', values[1][0] === 0, JSON.stringify(values));
check('…a variable only met later: the start of its first input', values[0][1] === 7 && values[1][1] === 7, JSON.stringify(values));

// ---------- the editor: each slide drawn with its own start; a slider moved stays on its slide ----------
const editor = await app(async (gl) => {
    const { parseGl } = await import('/core/gl/glformat.js');
    const { state } = await import('/core/state.js');
    const E = await import('/tests/e2e/editor-api.js');
    const p = parseGl(gl);
    state.slides = p.slides;
    state.vars = p.vars || {};
    const shown = async (i) => {
        E.selectSlide(i);
        await new Promise(r => setTimeout(r, 150));
        const input = document.querySelector('#slide-canvas input[data-glslider="r"]');
        return input ? Number(input.value) : document.querySelector('#slide-canvas .gl-var')?.textContent;
    };
    const res = { one: await shown(0), three: await shown(2) };
    const V = await import('/core/variables.js');
    V.setLiveValue('r', -0.4); // moved on slide 3
    res.threeMoved = V.allVariables().r;
    res.oneAfter = (await shown(0), V.allVariables().r);
    res.threeAgain = (await shown(2), V.allVariables().r);
    return res;
}, GL);
check('editor: slide 1 shows its start, slide 3 its own', editor.one === 0 && editor.three === 0.5, JSON.stringify(editor));
check('editor: a slider moved on a slide stays there, not on another slide', editor.threeMoved === -0.4 && editor.oneAfter === 0 && editor.threeAgain === -0.4, JSON.stringify(editor));

// ---------- the exported HTML: each visit starts the slide's inputs again ----------
const html = await app(async () => (await import('/export/html.js')).getExportHtmlString({ localAssets: true }));
const exp = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const expErrors = [];
exp.on('pageerror', e => expErrors.push(e.message));
await exp.goto(`${BASE_URL}/index.html`);
await exp.setContent(html);
await exp.waitForTimeout(400);
const visits = await exp.evaluate(async () => {
    const wait = () => new Promise(r => setTimeout(r, 120));
    const r = (n) => { const i = document.querySelector(`#slide-${n} input[data-glslider="r"]`); return i ? Number(i.value) : null; };
    const text = (n) => document.querySelector(`#slide-${n} .gl-var`)?.textContent;
    const res = {};
    res.one = r(0);
    window.GluonViewer.go(2, 1); await wait();
    res.three = r(2);
    const input = document.querySelector('#slide-2 input[data-glslider="r"]');
    input.value = -0.4; input.dispatchEvent(new Event('input', { bubbles: true })); await wait();
    window.GluonViewer.go(1, 1); await wait();
    res.twoText = text(1); // no slider of r there: the value moved on slide 3 carries
    window.GluonViewer.go(2, 1); await wait();
    res.threeAgain = r(2); // back on slide 3: its start again
    window.GluonViewer.go(3, 1); await wait();
    res.four = r(3);
    return res;
});
check('export: the first slide starts at its slider\'s value', visits.one === 0, JSON.stringify(visits));
check('export: arriving on a slide sets its slider\'s start', visits.three === 0.5 && visits.four === 0.2, JSON.stringify(visits));
check('export: a slide without the slider keeps the value moved before', String(visits.twoText).startsWith('-0.4') || String(visits.twoText).startsWith('−0.4'), JSON.stringify(visits));
check('export: coming back starts it again (each visit)', visits.threeAgain === 0.5, JSON.stringify(visits));
check('export: no script errors', !expErrors.length, expErrors.join(' | '));
await exp.close();

check('no page errors', !errors.length, errors.join(' | '));
console.log(out.join('\n'));
await browser.close();
