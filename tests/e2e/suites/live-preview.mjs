// Typing in a box shows the words' look, never their marks (editor-core/liveText.js):
// **bold**, \textcolor{…}{…}, $math$ drawn as they look, on the lines they make
// (not one part per line); an equation's LaTeX shown only while the cursor is in
// it; the box's own Ctrl+Z / Ctrl+Shift+Z; the format bar's colours and Font menu
// show their look, not their marks; Esc keeps the source as typed.
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + x : ''}`);
const app = (fn, arg) => page.evaluate(fn, arg);

await page.goto(`${BASE_URL}/index.html`);
await app(async () => { await (await import('/ui/project.js')).openSampleProject(); });
await page.waitForTimeout(300);
const CONTENT = 'A **bold** and \\textcolor{red}{red} with $x^2$ end';
await app(async (content) => {
    const { state } = await import('/core/state.js');
    state.slides = [{ id: 1, title: 'S', elements: [{ type: 'text', id: 5, x: 200, y: 200, width: 1000, height: 200, content, fontSize: 40, textAlign: 'left', verticalAlign: 'top' }] }];
    state.masters = [];
    (await import('/tests/e2e/editor-api.js')).selectSlide(0);
}, CONTENT);
await page.waitForTimeout(200);
await page.dblclick('#slide-canvas .element-text');
await page.waitForTimeout(250);

const BOX = '#slide-canvas .element-text[data-live]';
const look = () => app(async (sel) => {
    const box = document.querySelector(sel);
    const shown = (n) => n && n.getClientRects().length > 0;
    const marks = [...box.querySelectorAll('.lt-bold > .lt-mk')];
    const bold = box.querySelector('.lt-bold > .lt-in');
    const red = box.querySelector('.lt-call > .lt-in, .lt-cmd > .lt-in');
    const math = box.querySelector('.lt-math');
    return {
        source: (await import('/editor-core/liveText.js')).liveSource(box),
        boldMarksShown: marks.length === 2 && marks.every(shown),
        boldMarksHidden: marks.length === 2 && !marks.some(shown),
        weight: bold && getComputedStyle(bold).fontWeight,
        colour: red && getComputedStyle(red).color,
        mathDrawn: Boolean(math && shown(math.querySelector('.lt-render .katex')) && !shown(math.querySelector('.lt-src'))),
        mathSource: Boolean(math && shown(math.querySelector('.lt-src')) && !shown(math.querySelector('.lt-render'))),
        content: (await import('/core/state.js')).state.slides[0].elements[0].content,
        shown: box.innerText,
        lines: new Set([...box.querySelectorAll('.lt-in, .lt-root > span:not(.lt-c)')].filter(shown).map(n => Math.round(n.getBoundingClientRect().top / 10))).size,
        blocks: box.children.length,
    };
}, BOX);
const select = (a, b = a) => app(async ([sel, a, b]) => {
    (await import('/editor-core/liveText.js')).liveSelect(document.querySelector(sel), a, b);
}, [BOX, a, b]);

check('double-click: the box is typed in live, its source as written', await page.$(BOX) !== null && (await look()).source === CONTENT);
await select(0);
await page.waitForTimeout(100);
let l = await look();
check('cursor outside **bold**: its marks hidden, the words bold', l.boldMarksHidden && Number(l.weight) >= 600, JSON.stringify(l));
check('the box shows the words as they read, on one line (not a part per line)', l.shown.replace(/\s+/g, ' ').startsWith('A bold and red with') && !/\*\*|textcolor/.test(l.shown) && l.lines === 1 && l.blocks === 1, JSON.stringify({ shown: l.shown, lines: l.lines, blocks: l.blocks }));
check('\\textcolor{red}{…}: the words red, the call hidden', l.colour === 'rgb(255, 0, 0)', l.colour);
check('$x^2$: drawn by KaTeX', l.mathDrawn);
await select(CONTENT.indexOf('bold') + 2);
await page.waitForTimeout(100);
l = await look();
check('cursor inside **bold**: its stars shown, to type in it', l.boldMarksShown, JSON.stringify(l));
await select(CONTENT.indexOf('{red}') + 6);
await page.waitForTimeout(100);
l = await look();
check('cursor inside \\textcolor{red}{…}: the command stays hidden (it is in the .gl)', !/textcolor/.test(l.shown) && l.colour === 'rgb(255, 0, 0)', l.shown);
await select(CONTENT.indexOf('x^2') + 1);
await page.waitForTimeout(100);
check('cursor inside $…$: its LaTeX shown to edit', (await look()).mathSource);

await select(CONTENT.length);
await page.keyboard.type(' more');
await page.waitForTimeout(150);
l = await look();
check('typing: the source and the element take it', l.source === CONTENT + ' more' && l.content === CONTENT + ' more', l.source);
await page.keyboard.press('Control+z');
await page.waitForTimeout(150);
l = await look();
check('Ctrl+Z: the typing undone', l.source === CONTENT && l.content === CONTENT, l.source);
await page.keyboard.press('Control+Shift+z');
await page.waitForTimeout(150);
check('Ctrl+Shift+Z: redone', (await look()).source === CONTENT + ' more');
await page.keyboard.press('Control+z');
await page.waitForTimeout(150);

// a new **…** typed: drawn bold once closed
await select(0);
await page.keyboard.type('**new** ');
await page.waitForTimeout(150);
l = await look();
check('typed **new**: in the source, drawn bold', l.source.startsWith('**new** A **bold**') && await app((sel) => [...document.querySelectorAll(`${sel} .lt-bold > .lt-in`)].some(n => n.textContent === 'new'), BOX), l.source.slice(0, 30));
await page.keyboard.press('Control+z');
await page.waitForTimeout(150);
check('Ctrl+Z: back as it was', (await look()).source === CONTENT);

// the format bar's Font menu: a font for the selected words
const at = CONTENT.indexOf('end');
await select(at, at + 3);
await page.waitForTimeout(150);
check('the format bar has a Font menu', await page.isVisible('.format-bar [data-fonts]'));
await page.click('.format-bar [data-fonts]');
await page.waitForTimeout(100);
const family = await app(() => document.querySelector('.format-bar [data-font]')?.dataset.font);
await page.click('.format-bar [data-font]');
await page.waitForTimeout(150);
l = await look();
check('picking a font: the words take it in the source (fontFamily)', l.source.includes('fontFamily') && l.source.includes(family) && l.source.slice(0, at) === CONTENT.slice(0, at), l.source);
const fontShown = await app((sel) => [...document.querySelectorAll(`${sel} .lt-in`)].find(n => n.textContent === 'end')?.style.fontFamily || '', BOX);
check('…and are drawn in it', fontShown.includes(family.split(',')[0].replace(/['"]/g, '')), fontShown);
await page.keyboard.press('Control+z');
await page.waitForTimeout(150);
check('Ctrl+Z after the format bar: undone', (await look()).source === CONTENT);
// a colour from the format bar: the words take it, no \textcolor in the box
await select(at, at + 3);
await page.waitForTimeout(150);
await page.click('.format-bar [data-color="red"]');
await page.waitForTimeout(150);
l = await look();
const endColour = await app((sel) => { const n = [...document.querySelectorAll(`${sel} .lt-in`)].find(x => x.textContent === 'end'); return n ? getComputedStyle(n).color : ''; }, BOX);
check('a colour from the format bar: the words red, the box showing no command (the source has it)', endColour === 'rgb(255, 0, 0)' && !/textcolor/.test(l.shown) && l.source.endsWith('\\textcolor{red}{end}'), JSON.stringify({ endColour, shown: l.shown, source: l.source }));
await page.keyboard.press('Control+z');
await page.waitForTimeout(150);

await page.keyboard.press('Escape');
await page.waitForTimeout(200);
const after = await app(async () => {
    const box = document.querySelector('#slide-canvas .element-text');
    return { live: Boolean(box.dataset.live), editable: box.contentEditable, content: (await import('/core/state.js')).state.slides[0].elements[0].content, strong: Boolean(box.querySelector('strong')) };
});
check('Esc: editing ends, the source kept, the box drawn as usual', !after.live && after.editable !== 'true' && after.content === CONTENT && after.strong, JSON.stringify(after));

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
