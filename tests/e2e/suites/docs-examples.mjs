// The examples in docs/gluon-format.md are real: every ```gl block is
// read by the app's parser (fragments wrapped in a .project / .slide),
// and every parameter written on an .element line is one the element
// type actually reads, so the reference can't document a key that
// doesn't exist. Complete files are also saved and read back unchanged.
import { readFileSync } from 'node:fs';
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + x : ''}`);

const doc = readFileSync('docs/gluon-format.md', 'utf8');
const blocks = [...doc.matchAll(/```gl\n([\s\S]*?)```/g)].map(m => m[1]);
check('the reference has examples', blocks.length >= 15, String(blocks.length));

await page.goto(`${BASE_URL}/index.html`);
// the element types register as the page starts: wait for all of them
const TYPES = ['text', 'shape', 'figure', 'path', 'columns', 'table', 'group', 'macro', 'button'];
let registered = [];
for (let tries = 0; tries < 50 && registered.length < TYPES.length; tries++) {
    registered = await page.evaluate(async (types) => {
        const { ElementRegistry } = await import('/core/registry.js');
        return types.filter(t => ElementRegistry.get(t));
    }, TYPES);
    if (registered.length < TYPES.length) await page.waitForTimeout(100);
}
check('the element types are registered', registered.length === TYPES.length, `${registered.join(',')} ${errors.join(' | ')}`);

const results = await page.evaluate(async (blocks) => {
    const { parseProjectContent, applyProjectData, serializeProject } = await import('/core/state.js');
    const { ElementRegistry } = await import('/core/registry.js');
    const { elementDirectiveWords } = await import('/core/gl/glformat.js');
    const SHORT = elementDirectiveWords(); // .text …, and the containers (.column, .row, .grid: glue)
    const HEAD = ['id', 'name', 'style', 'step', 'until', 'locked', 'rotate', 'on', 'ratio', 'link'];
    const res = [];
    for (const [i, raw] of blocks.entries()) {
        let text = raw;
        const first = text.split('\n').find(l => l.trim() && !l.startsWith('#')) || '';
        const complete = /^\.(project|import)\b/.test(first);
        if (!complete) {
            if (/^\.(element|macro)\./.test(first) || SHORT.includes((first.match(/^\.([\w-]+)/) || [])[1])) text = `.project {T}\n.slide {S} id:9000\n${text}`;
            else text = `.project {T}\n${text}`;
        }
        if (!/^\.(slide|page)\b/m.test(text) && !/type:site/.test(text)) text += '\n.slide {S} id:9001\n';
        const r = { i, first: first.slice(0, 50), errors: [] };
        try {
            const p = parseProjectContent(text);
            r.slides = p.slides.length;
            // plots draw without an error, with the example's sliders and values
            const plots = p.slides.flatMap(sl => sl.elements.filter(e => e.type === 'plot'));
            if (plots.length) {
                const E = { ...await import('/core/liveEngine.js'), ...await import('/elements/plot/plot.live.js') };
                const vars = { ...(p.vars || {}) };
                p.slides.forEach(sl => sl.elements.filter(e => e.type === 'slider').forEach(e => { vars[e.var] = Number(e.value ?? e.min ?? 0); }));
                for (const el of plots) {
                    const spec = el.lang === 'matplotlib' ? { ...el, script: el.code || '', layers: [] } : { ...el, layers: E.parseLayers(el.code || '', el.lang || 'python') };
                    const div = document.createElement('div');
                    div.innerHTML = E.plotSvg(spec, vars);
                    const shown = [...div.querySelectorAll('g[fill="#dc2626"] text')].map(t => t.textContent);
                    if (shown.length) r.errors.push(`plot ${el.id}: ${shown.join(' | ')}`);
                }
            }
            if (complete) {
                // saved and read again: the same slides and elements
                applyProjectData(p);
                const again = parseProjectContent(serializeProject());
                const strip = (x) => JSON.stringify(x.slides.map(s => ({ t: s.title, n: s.elements.length, ty: s.elements.map(e => e.type) })));
                if (strip(again) !== strip(p)) r.errors.push('changed after saving and reading again');
            }
        } catch (e) {
            r.errors.push(e.message);
        }
        // every key on an element line (.text … or .element.text …) is read by that type;
        // inside a plot, a table or a columns, .text, .line and .column are its layers and parts, not elements
        let top = null;
        for (const line of text.split('\n')) {
            const m = line.match(/^\t*\.(?:element\.)?(\w+)\s+(.*)$/);
            if (!m || !(SHORT.includes(m[1]) || /^\t*\.element\./.test(line))) continue;
            if (!line.startsWith('\t')) top = m[1];
            else if (top === 'plot' || top === 'table' || top === 'columns') continue; // their layers, parts, a columns' .column
            const def = ElementRegistry.get(['column', 'row', 'grid'].includes(m[1]) ? 'glue' : m[1]);
            if (!def) { r.errors.push(`unknown type ${m[1]}`); continue; }
            const known = new Set([...HEAD, ...(def.gl.props || [])]);
            for (const [, key] of m[2].matchAll(/(\w+):/g)) {
                if (!known.has(key)) r.errors.push(`${m[1]} doesn't read "${key}"`);
            }
        }
        res.push(r);
    }
    return res;
}, blocks);

for (const r of results) check(`example ${r.i + 1} (${r.first})`, r.errors.length === 0, r.errors.join('; '));

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
