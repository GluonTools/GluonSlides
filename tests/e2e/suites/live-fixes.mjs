// Small things the live engine and the format get right (core/liveEngine.js,
// core/gl/glformat.js): a connector hidden by its own condition stays hidden
// (not only when an end is); a script plot's title follows the variables;
// axis limits given the wrong way round are swapped, with a note; a slider's
// increment is increment: and step: is the click it appears at (old files:
// step: without increment: is the increment).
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

// ---------- a connector's own visible condition ----------
const conn = await app(async () => {
    const E = { ...await import('/core/liveEngine.js'), ...await import('/elements/plot/plot.live.js') };
    const root = document.createElement('div');
    const box = (id, left) => `<div class="el" data-glid="${id}" data-glbind='{"visible":"k < 5"}' style="position:absolute; left:${left}px; top:0px; width:10px; height:10px"></div>`;
    root.innerHTML = box(1, 0) + box(2, 100)
        + `<div class="el element-path" data-glid="3" data-glbind='{"visible":"k >= 1 and k < 2"}' data-glconnect='{"from":{"id":1,"side":"center"},"to":{"id":2,"side":"center"},"route":"straight"}'><svg><path d=""/></svg></div>`;
    document.body.appendChild(root);
    const off = (k) => { E.liveUpdate(root, { k }); return root.querySelector('[data-glid="3"]').classList.contains('gl-off'); };
    const r = { before: off(0), during: off(1.5), after: off(3), endHidden: off(6) };
    root.remove();
    return r;
});
check('connector: hidden before its condition holds', conn.before === true, JSON.stringify(conn));
check('connector: shown while it holds', conn.during === false, JSON.stringify(conn));
check('connector: hidden again after (its ends still shown)', conn.after === true, JSON.stringify(conn));
check('connector: hidden when its ends are', conn.endHidden === true, JSON.stringify(conn));

// ---------- a script plot's title follows the variables ----------
const title = await app(async () => {
    const E = { ...await import('/core/liveEngine.js'), ...await import('/elements/plot/plot.live.js') };
    const spec = { type: 'plot', width: 400, height: 300, lang: 'matplotlib', script: "import matplotlib.pyplot as plt\nplt.plot([0, 1], [0, n])\nplt.title(f'n = {n}')" };
    const box = document.createElement('div');
    box.setAttribute('data-gl-plot', JSON.stringify(spec));
    box.innerHTML = '<div class="gl-plot-title"><p>n = 1</p></div>';
    document.body.appendChild(box);
    E.liveUpdate(box.parentElement, { n: 1 });
    E.liveUpdate(box.parentElement, { n: 2 });
    const r = { text: box.querySelector('.gl-plot-title').textContent.trim(), p: Boolean(box.querySelector('.gl-plot-title > p')) };
    box.remove();
    return r;
});
check('plot title: follows the variable', title.text === 'n = 2', JSON.stringify(title));
check('plot title: keeps its paragraph', title.p, JSON.stringify(title));

// ---------- limits the wrong way round ----------
const lim = await app(async () => {
    const E = { ...await import('/core/liveEngine.js'), ...await import('/elements/plot/plot.live.js') };
    const svg = E.plotSvg({ type: 'plot', width: 600, height: 400, lang: 'matplotlib', script: 'import matplotlib.pyplot as plt\nplt.plot([0, 1], [500, 700])\nplt.ylim(800, 240)' }, {});
    const layers = E.plotSvg({ type: 'plot', width: 600, height: 400, lang: 'python', xmin: 2, xmax: -2, ymin: -1, ymax: 1, layers: E.parseLayers('.curve\ny = x', 'python') }, {});
    return { svg, layers };
});
check('ylim(800, 240): swapped, said so', /ymin &gt; ymax: swapped|ymin > ymax: swapped/.test(lim.svg));
check('ylim(800, 240): the line is drawn', /<path[^>]+d="M[\d.]+/.test(lim.svg) || /<polyline/.test(lim.svg));
check('xmin:2 xmax:-2: swapped, said so', /xmin &gt; xmax: swapped|xmin > xmax: swapped/.test(lim.layers));

// ---------- a slider's increment and its click step ----------
const sl = await app(async () => {
    const { parseGl, serializeGl } = await import('/core/gl/glformat.js');
    const gl = `.project {S} type:slides glversion:2 width:1920 height:1080
.slide {One} id:1
.element.slider id:2 step:2 x:0 y:0 width:600 height:70 var:a min:0 max:10 increment:0.5 value:1
.element.slider id:3 x:0 y:100 width:600 height:70 var:b min:0 max:1 step:0.05 value:0
.element.slider id:4 x:0 y:200 width:600 height:70 var:c min:1 max:61 step:2 value:1
.element.numberbox id:5 var:n min:1 max:10 step:1 value:3 label:"n" x:0 y:300 width:400 height:70
`;
    const p = parseGl(gl);
    const els = p.slides[0].elements;
    const by = (id) => els.find(e => e.id === id);
    const a = by(2), b = by(3), c = by(4), n = by(5);
    // a slider at a later click without an increment: written so it reads back the same
    const d = { ...a, id: 6 };
    delete d.increment;
    p.slides[0].elements.push(d);
    const text = serializeGl(p);
    const back = parseGl(text).slides[0].elements;
    const d2 = back.find(e => e.id === 6);
    const a2 = back.find(e => e.id === 2);
    return {
        a: [a.step, a.increment], b: [b.step, b.increment], c: [c.step, c.increment], n: [n.step, n.increment],
        line2: text.split('\n').find(l => l.includes('id:2 ')), d2: [d2.step, d2.increment], a2: [a2.step, a2.increment],
    };
});
check('slider: step: is the click, increment: the increment', sl.a[0] === 2 && sl.a[1] === 0.5, JSON.stringify(sl.a));
check('old slider: step:0.05 without increment: is the increment', sl.b[0] === undefined && sl.b[1] === 0.05, JSON.stringify(sl.b));
check('old slider: step:2 without increment: is the increment, not a click', sl.c[0] === undefined && sl.c[1] === 2, JSON.stringify(sl.c));
check('old number box: step: is the increment', sl.n[1] === 1, JSON.stringify(sl.n));
check('written: step: and increment: both', /step:2 /.test(sl.line2) && /increment:0\.5/.test(sl.line2), sl.line2);
check('read back: the same', sl.a2[0] === 2 && sl.a2[1] === 0.5, JSON.stringify(sl.a2));
check('a later click without an increment: still a click when read back', sl.d2[0] === 2, JSON.stringify(sl.d2));

check('no page errors', !errors.length, errors.join(' | '));
console.log(out.join('\n'));
await browser.close();
