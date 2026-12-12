// A plot's drawing stays inside its rectangle (core/liveEngine.js plotSvg),
// also when another plot of the same size is on the page first and hidden
// (a thumbnail, another slide): the rectangle is an <svg> of its own, not
// a clip-path found by an id, which the browser took from the hidden copy.
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1200, height: 1000 } });
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + x : ''}`);
await page.goto(`${BASE_URL}/index.html`);
await page.waitForTimeout(400);

const mk = (code, extra = {}) => page.evaluate(async ([code, extra]) => {
    const E = { ...await import('/core/liveEngine.js'), ...await import('/elements/plot/plot.live.js') };
    return E.plotSvg({ type: 'plot', width: 1000, height: 600, lang: 'python', xmin: -5, xmax: 5, ymin: 0, ymax: 1, fontSize: 28, ...extra, layers: E.parseLayers(code, 'python') }, {});
}, [code, extra]);

// red pixels in the strip above a plot placed at y = 300
const view = await browser.newPage({ viewport: { width: 1000, height: 1000 } });
const redAbove = async (svg, twin) => {
    await view.setContent(`<body style="margin:0;background:#fff">${twin ? `<div style="display:none">${twin}</div>` : ''}<div style="position:absolute;left:0;top:300px;width:1000px;height:600px">${svg}</div></body>`);
    await view.waitForTimeout(100);
    const b64 = (await view.screenshot({ clip: { x: 0, y: 0, width: 1000, height: 290 } })).toString('base64');
    return page.evaluate(async (b64) => {
        const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
        const c = new OffscreenCanvas(img.width, img.height); const x = c.getContext('2d'); x.drawImage(img, 0, 0);
        const d = x.getImageData(0, 0, img.width, img.height).data; let n = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] < 80 && d[i + 2] < 80) n++;
        return n;
    }, b64);
};

const curve = await mk('.curve color:#ff0000 width:8\n\ty = exp(x)');
const histogram = await mk('.histogram color:#ff0000 bins:10\n\tdata = [0.1]*40 + [0.2]*30', { xmin: 0, xmax: 1 });
const twin = await mk('.curve\n\ty = sin(x)');
check('a curve going up past ymax stays inside', await redAbove(curve) === 0);
check('…also with a plot of the same size hidden before it', await redAbove(curve, twin) === 0, String(await redAbove(curve, twin)));
check('bars taller than ymax stay inside, with a hidden twin', await redAbove(histogram, twin) === 0, String(await redAbove(histogram, twin)));
check('a plot\'s drawing names no ids (nothing to clash with a copy)', !/\sid="|url\(#/.test(curve + histogram), (curve + histogram).match(/\sid="[^"]*"|url\(#[^)]*\)/g));
const heat = await mk('.heatmap\n\tz = x*y', { ymin: -5, ymax: 5 });
check('a heatmap\'s colour bar names no ids either', /<rect[^>]*fill="rgb\(/.test(heat) && !/\sid="|url\(#/.test(heat));

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
