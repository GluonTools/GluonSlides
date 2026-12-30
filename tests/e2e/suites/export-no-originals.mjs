// Exported talks, pages and sites hold no paths outside the project: no
// original (a figure's, a table's, a plot layer's, a choice's, a variable
// file's), no absolute path, nothing of the computer it was made on.
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + x : ''}`);
const app = (fn, arg) => page.evaluate(fn, arg);

const SECRET = '/home/someone/secret-results';
const body = `.vars {data/summary.json} sync:yes original:"${SECRET}/summary.json"
.slide {One} id:1
.figure id:2 x:100 y:100 width:400 height:300 filePath:figures/plot.png originalPath:${SECRET}/plot.png sync:yes
.table id:3 x:600 y:100 width:600 height:300
	.data {data/results.csv} sync:yes original:"${SECRET}/results.csv"
	| a | b |
	| 1 | 2 |
.choice id:4 var:run source:data/runs.csv use:header original:"${SECRET}/runs.csv" options:"x,y" x:100 y:500 width:400 height:70
.plot id:5 x:600 y:500 width:600 height:400
	.line data:{data/run.csv} original:"${SECRET}/run.csv" x:1 y:2
`;
const kinds = {
    talk: `.project {T} version:2 width:1920 height:1080 nextid:40\n${body}`,
    page: `.project {P} type:page version:2 width:1200 height:600 nextid:40\n${body.replace('.slide {One}', '.page {One}')}`,
};
await page.goto(`${BASE_URL}/index.html`);
let i = 0;
for (const [kind, gl] of Object.entries(kinds)) {
    await app(async ([gl, i]) => { await (await import('/ui/project.js')).openProjectByPath(`/x/E${i}/E.gl`, gl); }, [gl, i++]);
    await page.waitForTimeout(600);
    const html = await app(async () => (await (await import('/export/html.js')).getExportHtmlString()));
    const leaks = ['secret-results', '/home/', 'originalPath', 'original:'].filter(s => html.includes(s));
    check(`${kind}: the exported HTML names no original or outside path`, leaks.length === 0, leaks.join(', '));
}

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
