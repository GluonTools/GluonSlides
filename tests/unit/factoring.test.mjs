// core/factoring.js: what repeats in a project made its own: colour macros in equations, named text styles.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findRepeats, applyRepeats } from '../../core/factoring.js';

const talk = () => ({
    projectMacros: { '\\cL': '\\mathcal{L}' },
    styles: { text: {} },
    slides: [
        { elements: [
            { type: 'text', content: 'Loss $\\cL({\\color{blue}u}) = \\textcolor{blue}{u}^2$ and $${\\color{blue}v} + {\\color{red}w}$$' },
            { type: 'text', content: 'Then $\\textcolor{blue}{\\theta}$, not \\textcolor{blue}{words}. .style fontColor:#c00000 fontSize:80% {small red}' },
        ] },
        { elements: [
            { type: 'columns', columns: [{ content: '$x_{\\color{blue}k}$ .style fontColor:#c00000 fontSize:80% {again}' }] },
            { type: 'group', children: [{ type: 'text', content: '.style fontColor:#c00000 fontSize:80% {and .style bold:yes {once}}' }] },
            { type: 'table', rows: [['$\\color{red}{z}$', 'cell']] },
        ] },
    ],
});

test('a colour used often in equations and a look that comes back are found, with how often', () => {
    const found = findRepeats(talk());
    assert.deepEqual(found.map(f => [f.kind, f.name, f.count]), [['macro', 'cblue', 5], ['style', 'redSmall', 3]]);
    assert.equal(found[0].definition, '\\newcommand{\\cblue}[1]{{\\color{blue}#1}}');
    assert.equal(found[1].definition, '.style.text {redSmall} fontColor:#c00000 fontSize:80%');
});

test('applied: equations call the macro, words the style; text outside math and other looks kept', () => {
    const p = talk();
    const macros = applyRepeats(p, findRepeats(p));
    assert.equal(macros, '\\newcommand{\\cblue}[1]{{\\color{blue}#1}}');
    const [a, b] = p.slides[0].elements;
    assert.equal(a.content, 'Loss $\\cL(\\cblue{u}) = \\cblue{u}^2$ and $$\\cblue{v} + {\\color{red}w}$$');
    assert.equal(b.content, 'Then $\\cblue{\\theta}$, not \\textcolor{blue}{words}. .redSmall {small red}');
    assert.equal(p.slides[1].elements[0].columns[0].content, '$x_{\\cblue{k}}$ .redSmall {again}');
    assert.equal(p.slides[1].elements[1].children[0].content, '.redSmall {and .style bold:yes {once}}');
    assert.deepEqual(p.styles.text.redSmall, { fontColor: '#c00000', fontSize: '80%' });
});

test('names already used are not taken', () => {
    const p = talk();
    p.projectMacros['\\cblue'] = 'x';
    p.styles.text.redSmall = { bold: 'yes' };
    const found = findRepeats(p);
    assert.deepEqual(found.map(f => f.name), ['cblueA', 'redSmall2']);
});
