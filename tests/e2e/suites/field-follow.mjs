// Formula suggestions filtered by what the field is for (ui/formulaField.js:
// numbers for a number, colours for a colour, everything for a condition;
// records as name[…], and inside name[…] what picks a field), and
// right-click on a panel field → Follow a variable… / Stop following
// (ui/followVariable.js), for an object and a plot layer.
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + JSON.stringify(x) : ''}`);
const app = (fn, arg) => page.evaluate(fn, arg);

await page.goto(`${BASE_URL}/index.html`);
await page.waitForTimeout(300);
const GL = `.project {F} version:2 width:1920 height:1080
.res = {adam: 0.91, sgd: 0.85}

.slide {S} id:1
.slider id:2 var:mu min:0 max:10 step:1 value:3 x:100 y:950 width:500 height:70
.choice id:3 var:pick options:"adam, sgd" value:adam x:700 y:950 width:400 height:70
.colorkey id:5 var:runcol keys:"adam, sgd" x:1500 y:100 width:300 height:150
.shape id:4 x:100 y:100 width:200 height:150 bg:#93c5fd
.plot id:6 x:600 y:100 width:800 height:500 lang:python
	.hist bins:30 samples:500
	y = normal(0, 1)
`;
await app(async (gl) => {
    await (await import('/ui/project.js')).openSampleProject();
    const { applyProjectData, parseProjectContent, state } = await import('/tests/e2e/page-api.js');
    applyProjectData(parseProjectContent(gl));
    state.gridSize = 0;
    (await import('/tests/e2e/editor-api.js')).selectSlide(0);
}, GL);
await page.waitForTimeout(300);

// ---------- the lists by kind ----------
const lists = await app(async () => {
    const F = await import('/ui/formulaField.js');
    const V = await import('/core/variables.js');
    const vars = V.allVariables();
    const names = (kind) => F.suggestionsFor(kind, vars).map(i => i.insert);
    return { number: names('number'), colour: names('colour'), condition: names('condition') };
});
check('a number field: numbers (mu, res.adam, res[…], maths), no colours, no texts', lists.number.includes('mu') && lists.number.includes('res.adam') && lists.number.includes('res[') && lists.number.includes('sin(')
    && !lists.number.includes('runcol.adam') && !lists.number.includes('runcol[') && !lists.number.includes('pick') && !lists.number.includes('palette('), lists.number.slice(0, 12));
check('a colour field: colours (runcol.adam, runcol[…], palette, cmap), no numbers', lists.colour.includes('runcol.adam') && lists.colour.includes('runcol[') && lists.colour.includes('palette(') && lists.colour.includes('cmap(')
    && !lists.colour.includes('mu') && !lists.colour.includes('sin(') && !lists.colour.includes('pi'), lists.colour);
check('a condition: everything (pick, mu, runcol…)', ['pick', 'mu', 'runcol.adam', 'res'].every(n => lists.condition.includes(n)), lists.condition.slice(0, 10));

// select the shape
await app(async () => {
    const { state, setSelectedElementIndices } = await import('/tests/e2e/page-api.js');
    const i = state.slides[0].elements.findIndex(e => e.id === 4);
    setSelectedElementIndices([i], i);
    (await import('/tests/e2e/editor-api.js')).renderEditor();
});
await page.waitForTimeout(200);

// ---------- right-click a field ----------
await page.click('#properties-body input[data-prop="x"]', { button: 'right' });
await page.waitForTimeout(100);
const menu1 = await app(() => [...document.querySelectorAll('.gl-field-menu button')].map(b => b.textContent.trim()));
check('right-click X: Follow a variable…', JSON.stringify(menu1) === '["ƒ Follow a variable…"]', menu1);
await page.click('.gl-field-menu [data-field-op="follow"]');
await page.waitForTimeout(150);
const xBox = await app(() => ({ title: document.querySelector('.follow-box .follow-title')?.textContent.trim(), value: document.querySelector('.follow-formula')?.value, list: [...document.querySelectorAll('.formula-menu div')].map(d => d.firstChild.textContent) }));
check('…its formula box right away, at its value, listing numbers only', /^X\s*follows/.test(xBox.title) && xBox.value === '=100' && xBox.list.includes('mu') && !xBox.list.includes('runcol.adam'), xBox);
await page.press('.follow-formula', 'Escape'); // the list closed (the box stays)
await page.fill('.follow-formula', '=100 + 10*mu');
await page.press('.follow-formula', 'Enter');
await page.waitForTimeout(200);
const xNow = await app(async () => { const el = (await import('/tests/e2e/page-api.js')).state.slides[0].elements.find(e => e.id === 4); return [el.formulas && el.formulas.x, el.x]; });
check('…Enter: X follows mu (130)', xNow[0] === '100 + 10*mu' && xNow[1] === 130, xNow);

// the fill colour: colours only; inside runcol[ what picks
await page.click('#properties-body .color-field[data-prop="bg"]', { button: 'right' });
await page.waitForTimeout(100);
await page.click('.gl-field-menu [data-field-op="follow"]');
await page.waitForTimeout(150);
const bgList = await app(() => [...document.querySelectorAll('.formula-menu div')].map(d => d.firstChild.textContent));
check('right-click Fill colour → follow: colours listed', bgList.includes('runcol.adam') && bgList.includes('runcol[…]') && !bgList.includes('mu'), bgList);
await page.press('.follow-formula', 'Escape'); // the list closed (the box stays)
await page.fill('.follow-formula', '=runcol[');
await app(() => document.querySelector('.follow-formula').dispatchEvent(new Event('input', { bubbles: true })));
await page.waitForTimeout(100);
const pickList = await app(() => [...document.querySelectorAll('.formula-menu div')].map(d => d.firstChild.textContent));
check('…typing runcol[: what picks a key (pick, \'adam\', \'sgd\')', JSON.stringify(pickList) === `["pick","'adam'","'sgd'"]`, pickList);
await page.keyboard.press('Enter'); // takes "pick]"
await page.waitForTimeout(100);
const typedPick = await app(() => document.querySelector('.follow-formula')?.value);
check('…Enter takes it: =runcol[pick]', typedPick === '=runcol[pick]', typedPick);
await page.press('.follow-formula', 'Enter');
await page.waitForTimeout(200);
const bgNow = await app(async () => { const el = (await import('/tests/e2e/page-api.js')).state.slides[0].elements.find(e => e.id === 4); const v = (await import('/core/variables.js')).allVariables(); return [el.formulas && el.formulas.bg, el.bg, v['runcol.adam']]; });
check('…the fill follows the run picked', bgNow[0] === 'runcol[pick]' && bgNow[1] === bgNow[2], bgNow);

// Stop following: the formula goes, the value stays
await page.click('#properties-body input[data-prop="x"]', { button: 'right' });
await page.waitForTimeout(100);
const menu2 = await app(() => [...document.querySelectorAll('.gl-field-menu button')].map(b => b.textContent.trim()));
check('right-click a field that follows: Edit its formula…, Stop following', menu2.length === 2 && /Edit its formula/.test(menu2[0]) && /Stop following/.test(menu2[1]), menu2);
await page.click('.gl-field-menu [data-field-op="stop"]');
await page.waitForTimeout(200);
const stopped = await app(async () => { const el = (await import('/tests/e2e/page-api.js')).state.slides[0].elements.find(e => e.id === 4); return [el.formulas && el.formulas.x, el.x]; });
check('…Stop following: no formula, X stays at 130', !stopped[0] && stopped[1] === 130, stopped);

// a plot layer's setting
await app(async () => {
    const { state, setSelectedElementIndices } = await import('/tests/e2e/page-api.js');
    const i = state.slides[0].elements.findIndex(e => e.id === 6);
    setSelectedElementIndices([i], i);
    (await import('/tests/e2e/editor-api.js')).renderEditor();
});
await page.waitForTimeout(250);
await page.click('#properties-body input[data-layer-field="bins"]', { button: 'right' });
await page.waitForTimeout(100);
await page.click('.gl-field-menu [data-field-op="follow"]');
await page.waitForTimeout(150);
const binsTitle = await app(() => document.querySelector('.follow-box .follow-title')?.textContent.trim());
check('right-click a layer\'s Bins: its formula box (Histogram › Bins)', /Histogram 1 › Bins/.test(binsTitle), binsTitle);
await page.press('.follow-formula', 'Escape'); // the list closed (the box stays)
await page.fill('.follow-formula', '=10 + mu');
await page.press('.follow-formula', 'Enter');
await page.waitForTimeout(200);
const code = await app(async () => (await import('/tests/e2e/page-api.js')).state.slides[0].elements.find(e => e.id === 6).code);
check('…Enter: bins:"=10 + mu" in the layer', code.startsWith('.hist bins:"=10 + mu" samples:500'), code);

// a field that can't follow: the usual menu
const prevented = await app(() => {
    const f = document.querySelector('#properties-body select[data-prop="lang"]');
    const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 300 });
    f.dispatchEvent(ev);
    return { prevented: ev.defaultPrevented, menu: Boolean(document.querySelector('.gl-field-menu')) };
});
check('right-click a field that can\'t follow (Written as): the usual menu', !prevented.prevented && !prevented.menu, prevented);

// ---------- lists that close: Esc, a click outside, their field gone ----------
// a formula list whose field is taken away (a panel redrawn): Esc closes it
await page.click('#properties-body input[data-layer-field="bins"]', { button: 'right' });
await page.waitForTimeout(100);
await page.click('.gl-field-menu [data-field-op="follow"]');
await page.waitForTimeout(150);
await page.type('.follow-formula', ' + '); // after an operator: the list opens
await page.waitForTimeout(100);
const opened = await app(() => Boolean(document.querySelector('.formula-menu')));
await app(() => document.querySelector('.follow-box').remove()); // its field gone, no blur
await page.keyboard.press('Escape');
await page.waitForTimeout(100);
const after = await app(() => Boolean(document.querySelector('.formula-menu')));
check('a formula list whose field was redrawn away: Esc closes it', opened && !after, { opened, after });
// the text list (.na… while editing a text): its box redrawn, then Esc / a click outside
await app(async () => {
    const { state } = await import('/tests/e2e/page-api.js');
    state.slides[0].elements.push({ type: 'text', id: 30, x: 100, y: 700, width: 900, height: 80, fontSize: 30, content: 'Value ' });
    (await import('/tests/e2e/editor-api.js')).redrawCanvas();
});
await page.waitForTimeout(200);
await page.dblclick('#slide-canvas [data-element-id="30"]');
await page.waitForTimeout(200);
await page.keyboard.press('End');
await page.keyboard.type(' .m');
await page.waitForTimeout(150);
const textList = await app(() => [...document.querySelectorAll('.cite-menu [data-index]')].map(r => r.textContent.trim()).slice(0, 3));
check('typing " .m" in a text: the variables listed', textList.some(t => t.startsWith('.mu')), textList);
await app(async () => { const { state } = await import('/tests/e2e/page-api.js'); (await import('/tests/e2e/editor-api.js')).redrawCanvas(); });
await page.waitForTimeout(150);
await page.keyboard.press('Escape');
await page.waitForTimeout(100);
check('…its text box redrawn: Esc closes the list', !(await app(() => Boolean(document.querySelector('.cite-menu')))));
await page.dblclick('#slide-canvas [data-element-id="30"]');
await page.waitForTimeout(200);
await page.keyboard.press('End');
await page.keyboard.type(' .m');
await page.waitForTimeout(150);
const again = await app(() => Boolean(document.querySelector('.cite-menu')));
await page.mouse.click(5, 5);
await page.waitForTimeout(100);
check('…a click outside closes it too', again && !(await app(() => Boolean(document.querySelector('.cite-menu')))));

check('no page errors', errors.length === 0, errors);
console.log(out.join('\n'));
await browser.close();
