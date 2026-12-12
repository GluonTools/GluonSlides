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

// ---------- functions (.function {name}) ----------
const { loadLanguages } = await import('./helpers.mjs');
await loadLanguages();
const { parseGl, serializeGl, parseGlLibrary, serializeGlLibrary, readFunctionText } = await import('../../core/gl/glformat.js');

const FN = {
    highlight: { params: ['body'], body: '.style fontColor:red bold:yes {.body}' },
    greet: { params: ['to', 'from'], body: 'Hello .to, from .from (not .tox, \\.to)' },
    sig: { params: [], body: '— the team' },
    loop: { params: ['x'], body: '.loop {.x}' },
};
const fctx = { ...ctx, isCall: (n) => ctx.isCall(n) || n in FN, fn: (n) => FN[n] || null };

test('a function: its body, the words in place of its parameter, calls inside expanded', () => {
    assert.equal(expandInlineCalls('a .highlight {key words} b', fctx), 'a <span class="gl-style" style="color:red;font-weight:bold">key words</span> b');
    assert.equal(expandInlineCalls('.greet {Bo} {Ana}', fctx), 'Hello Bo, from Ana (not .tox, \\.to)');
    assert.equal(expandInlineCalls('.greet from:Ana {Bo}', fctx), 'Hello Bo, from Ana (not .tox, \\.to)');
    assert.equal(expandInlineCalls('.greet {Bo} and more', fctx), 'Hello Bo, from  (not .tox, \\.to) and more');
    assert.equal(expandInlineCalls('signed .sig {}', fctx), 'signed — the team');
    // the arguments are not read as the body's parameters
    assert.equal(expandInlineCalls('.greet {.from} {X}', fctx), 'Hello .from, from X (not .tox, \\.to)');
    // a function calling itself ends (the depth limit), nothing hangs
    assert.ok(expandInlineCalls('.loop {x}', fctx).length > 0);
});

test('.function in a file: the parameter line, the body, written back; in a library too', () => {
    const gl = '.project {F} width:1920 height:1080 nextid:5\n.function {highlight}\n\tbody:\n\t\\.style fontColor:@accent {.body}\n\n\tand a second line\n.function {sig}\n\t:\n\t— the team\n.slide {One} id:1\n.text id:2 x:0 y:0 width:10 height:10\n\tSee .highlight {this}\n';
    const p = parseGl(gl);
    assert.deepEqual(p.functions.highlight, { params: ['body'], body: '.style fontColor:@accent {.body}\n\nand a second line' });
    assert.deepEqual(p.functions.sig, { params: [], body: '— the team' });
    assert.equal(p.slides[0].elements[0].content, 'See .highlight {this}');
    const again = serializeGl(p);
    assert.match(again, /\.function \{highlight\}\n\tbody:\n\t\\\.style fontColor:@accent \{\.body\}\n\n\tand a second line\n/);
    assert.match(again, /\.function \{sig\}\n\t:\n\t— the team\n/);
    assert.deepEqual(parseGl(again).functions, p.functions);
    const lib = parseGlLibrary('.function {greet}\n\tto from:\n\tHello .to\n');
    assert.deepEqual(lib.theme.functions, { greet: { params: ['to', 'from'], body: 'Hello .to' } });
    assert.match(serializeGlLibrary({ theme: lib.theme }), /\.function \{greet\}\n\tto from:\n\tHello \.to\n/);
    assert.throws(() => parseGl('.project {F}\n.function {a b}\n\tx:\n'), /\.function needs a name/);
    assert.throws(() => parseGl('.project {F}\n.function {a}\n\tx:\n.function {a}\n\tx:\n'), /declared twice/);
    // no parameter line: all of it is the body
    assert.deepEqual(readFunctionText('just words\nhere'), { params: [], body: 'just words\nhere' });
});

test('parameters with a default (name=value) and optional ones (name?)', () => {
    const fn = readFunctionText('title color=#e0f2fe note? label="two words":\n.title in .color, .note; .label');
    assert.deepEqual(fn.params, ['title', 'color', 'note', 'label']);
    assert.deepEqual(fn.defaults, { color: '#e0f2fe', note: '', label: 'two words' });
    const c = { ...fctx, isCall: (n) => n === 'card' || fctx.isCall(n), fn: (n) => (n === 'card' ? fn : fctx.fn(n)) };
    assert.equal(expandInlineCalls('.card {T}', c), 'T in #e0f2fe, ; two words');
    assert.equal(expandInlineCalls('.card color:red {T} {#fff} {n}', c), 'T in red, #fff; n');
    // written back as read
    const gl = serializeGl(parseGl(`.project {F}\n.function {card}\n\ttitle color=#e0f2fe note? label="two words":\n\t.title\n.slide {S} id:1\n`));
    assert.match(gl, /\.function \{card\}\n\ttitle color=#e0f2fe note\? label="two words":\n\t\\\.title\n/); // (a body line starting with a dot: escaped)
});
