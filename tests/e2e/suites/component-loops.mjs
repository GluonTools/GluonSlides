// A component that holds itself (directly, through another, or through a
// query of its kind) is laid out once, not without end (core/layouts.js
// layoutComponent): the project still draws, and the loop says so.
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + x : ''}`);
const app = (fn, arg) => page.evaluate(fn, arg);
await page.goto(`${BASE_URL}/index.html`);

const cases = {
    'a flowing component holding itself': `.project {L} version:2 width:1920 height:1080
.function {a} flow
\ttitle:
\t.text
\t\t.title
\t.a title:x
.slide {S} id:1
.a title:"One"
.text id:5 x:1000 y:800 width:400 height:100
\tStill drawn
`,
    'two flowing components holding each other': `.project {L} version:2 width:1920 height:1080
.function {b} flow
\t.text
\t\tB
\t.c
.function {c} flow
\t.b
.slide {S} id:1
.b
.text id:5 x:1000 y:800 width:400 height:100
\tStill drawn
`,
    'a component holding a query of its own kind': `.project {L} version:2 width:1920 height:1080
.function {talk} flow
\ttitle:
\t.text
\t\t.title
\t.query from:talk
.slide {S} id:1
.query from:talk
.text id:5 x:1000 y:800 width:400 height:100
\tStill drawn
`,
};
let n = 0;
for (const [name, gl] of Object.entries(cases)) {
    const before = errors.length;
    await app(async ([gl, i]) => {
        const { openProjectByPath } = await import('/ui/project.js');
        await openProjectByPath(`/x/L${i}/L.gl`, gl);
    }, [gl, n++]);
    await page.waitForTimeout(500);
    const drawn = await app(() => [...document.querySelectorAll('#slide-canvas .canvas-element')].some(e => e.textContent.includes('Still drawn')));
    const html = await app(async () => { try { return (await (await import("/export/html.js")).getExportHtmlString()).length; } catch (e) { return String(e); } });
    check(`${name}: the slide still draws`, drawn && errors.length === before, errors.slice(before).join(' | '));
    check(`${name}: and exports`, typeof html === 'number' && html > 0, html);
}

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
