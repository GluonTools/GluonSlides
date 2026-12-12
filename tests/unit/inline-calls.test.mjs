// Styles on words (core/inlineCalls.js): .style key:value {words},
// a named text style called by its name, nesting, what is not a call;
// and their words alone translated (core/translateText.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
const { inlineCallAt, inlineCalls, inlineCss, expandInlineCalls, inlineFamilies } = await import('../../core/inlineCalls.js');
const { prepareText } = await import('../../core/translateText.js');

const STYLES = { important: { fontColor: 'red', bold: 'yes', textAlign: 'center' } };
const ctx = {
    isCall: (n) => n === 'style' || n in STYLES,
    style: (n) => STYLES[n] || null,
};

test('a .style call: its settings and its words', () => {
    const c = inlineCallAt('see .style fontColor:red fontSize:120% {these words} here', 4, ctx.isCall);
    assert.deepEqual(c.params, { fontColor: 'red', fontSize: '120%' });
    assert.equal(c.inner, 'these words');
    assert.equal(c.open, '.style fontColor:red fontSize:120% {');
    const q = inlineCallAt('.style fontFamily:"EB Garamond" {x}', 0, ctx.isCall);
    assert.equal(q.params.fontFamily, 'EB Garamond');
});

test('not calls: variables, a dot in a word, no braces, escaped, unknown names', () => {
    assert.equal(inlineCallAt('.mu {x}', 0, ctx.isCall), null);
    assert.equal(inlineCallAt('a.style {x}', 1, ctx.isCall), null);
    assert.equal(inlineCallAt('\\.style {x}', 1, ctx.isCall), null);
    assert.equal(inlineCallAt('.style fontColor:red and more', 0, ctx.isCall), null);
    assert.equal(inlineCallAt('.style {never closed', 0, ctx.isCall), null);
    assert.equal(expandInlineCalls('the value .mu and \\.style {x}', ctx), 'the value .mu and \\.style {x}');
});

test('expanded: spans with the CSS, a named style and its values changed, nested', () => {
    assert.equal(expandInlineCalls('a .style fontColor:red fontSize:40 {b} c', ctx),
        'a <span class="gl-style" style="font-size:40px;color:red">b</span> c');
    // a named style: its word settings only (not the box's alignment)
    assert.equal(expandInlineCalls('.important {x}', ctx),
        '<span class="gl-style gl-style-important" style="color:red;font-weight:bold">x</span>');
    assert.equal(expandInlineCalls('.important fontColor:blue {x}', ctx),
        '<span class="gl-style gl-style-important" style="color:blue;font-weight:bold">x</span>');
    assert.equal(expandInlineCalls('.style italic:yes {a .important {b} c}', ctx),
        '<span class="gl-style" style="font-style:italic">a <span class="gl-style gl-style-important" style="color:red;font-weight:bold">b</span> c</span>');
    // braces inside the words, escaped
    assert.equal(expandInlineCalls('.style bold:yes {a \\} b}', ctx), '<span class="gl-style" style="font-weight:bold">a \\} b</span>');
});

test('CSS: sizes, colours given by the project, fonts, unsafe values left out', () => {
    assert.equal(inlineCss({ fontSize: '120%' }), 'font-size:120%');
    assert.equal(inlineCss({ fontSize: '1.5em' }), 'font-size:1.5em');
    assert.equal(inlineCss({ fontSize: 'big;x' }), '');
    assert.equal(inlineCss({ fontColor: '@accent' }, { color: (v) => (v === '@accent' ? '#123456' : null) }), 'color:#123456');
    assert.equal(inlineCss({ fontColor: 'url(x);' }, { color: () => null }), '');
    assert.equal(inlineCss({ fontFamily: 'Inter' }, { family: (f) => `"${f}", sans-serif` }), "font-family:'Inter', sans-serif");
    assert.equal(inlineCss({ bg: 'yellow' }), 'background-color:yellow;padding:0 0.15em;border-radius:0.15em');
    assert.equal(inlineCss({ bold: 'no', underline: 'yes' }), 'font-weight:normal;text-decoration:underline');
});

test('every call found, nested ones at their place; the fonts they name', () => {
    const text = 'a .style fontFamily:Inter {b .important {c}} .style fontFamily:"Fira Sans" {d}';
    const found = inlineCalls(text, ctx.isCall);
    assert.deepEqual(found.map(c => [c.name, c.depth, text.slice(c.start, c.end).slice(0, 12)]),
        [['style', 0, '.style fontF'], ['important', 1, '.important {'], ['style', 0, '.style fontF']]);
    assert.deepEqual(inlineFamilies(text), ['Inter', 'Fira Sans']);
});

test('translated: the words inside a call, not its settings', () => {
    const { segments, rebuild } = prepareText('Hello .style fontColor:red {dear friend} and bye');
    assert.ok(!segments.some(s => s.includes('fontColor')), JSON.stringify(segments));
    assert.ok(segments.includes('dear friend'), JSON.stringify(segments));
    const out = rebuild(segments.map(s => s.replace('dear friend', 'cher ami').replace('Hello', 'Bonjour')));
    assert.match(out.text, /^Bonjour \.style fontColor:red \{cher ami\}/);
});
