// The parts of a text the live preview shows by their look (editor-core/liveTokens.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
const { liveTokens, wholeParts, allParts } = await import('../../editor-core/liveTokens.js');

const ctx = {
    isCall: (n) => ['style', 'important', 'hl'].includes(n),
    style: (n) => (n === 'important' ? { fontColor: '#c00', bold: 'yes' } : null),
    fn: (n) => (n === 'hl' ? { params: ['body'], body: '' } : null),
};
const brief = (parts, src) => parts.map(p => [p.kind, src.slice(p.s, p.e), src.slice(...p.inner), p.css, brief(p.children, src)]);

test('styles, text styles and functions on words', () => {
    const src = 'A .style fontSize:120% fontColor:#00f {big blue} and .important {this} or .hl {that}.';
    const got = brief(liveTokens(src, ctx), src);
    assert.deepEqual(got.map(g => g.slice(0, 3)), [
        ['call', '.style fontSize:120% fontColor:#00f {big blue}', 'big blue'],
        ['call', '.important {this}', 'this'],
        ['call', '.hl {that}', 'that'],
    ]);
    assert.match(got[0][3], /font-size:120%/);
    assert.match(got[0][3], /color:#00f/);
    assert.match(got[1][3], /color:#c00/);
    assert.equal(liveTokens(src, ctx)[2].fn, true);
});

test('Markdown bold and italic, nested; LaTeX text commands; escaped marks as written', () => {
    const src = '**bold *and italic*** \\textcolor{red}{red **x**} \\emph{e} \\*not\\*';
    const got = brief(liveTokens(src, ctx), src);
    assert.deepEqual(got[0].slice(0, 3), ['bold', '**bold *and italic***', 'bold *and italic*']);
    assert.deepEqual(got[0][4].map(c => c.slice(0, 2)), [['italic', '*and italic*']]);
    assert.deepEqual(got[1].slice(0, 4), ['cmd', '\\textcolor{red}{red **x**}', 'red **x**', 'color:red']);
    assert.deepEqual(got[1][4].map(c => c[0]), ['bold']);
    assert.deepEqual(got[2].slice(0, 4), ['cmd', '\\emph{e}', 'e', 'font-style:italic']);
    assert.equal(got.length, 3);
});

test('equations, inline and displayed; a lone $ is text', () => {
    const src = 'cost $\\alpha + 1$ and\n$$x^2$$ costs 5\\$ or $ alone';
    const parts = liveTokens(src, ctx);
    assert.deepEqual(parts.map(p => [p.kind, p.tex, p.display]), [['math', '\\alpha + 1', false], ['math', 'x^2', true]]);
});

test('a heading is its line', () => {
    const src = 'intro\n## A *title*\nbody';
    const [h] = liveTokens(src, ctx);
    assert.deepEqual([h.kind, src.slice(h.s, h.e), src.slice(...h.inner), h.children.map(c => c.kind)], ['heading', '## A *title*', 'A *title*', ['italic']]);
});

test('a selection that is exactly a part\'s words grows to the part (B again takes the bold off)', () => {
    const src = 'a **\\textcolor{red}{word}** b';
    const parts = liveTokens(src, ctx);
    const inner = src.indexOf('word');
    assert.deepEqual(wholeParts(parts, inner, inner + 4), [2, src.length - 2]);
    assert.equal(allParts(parts).length, 2);
});
