// core/factoring.js: what repeats in a project made its own: colour macros in equations, named text styles.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findRepeats, applyRepeats, nameProblem } from '../../core/factoring.js';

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

test('a colour given in hex: named by its colour, its # doubled in the macro (a # alone is a parameter for KaTeX)', () => {
    const p = { projectMacros: {}, styles: { text: {} }, slides: [{ elements: [
        { type: 'text', content: '${\\color{#ff0000}a} + {\\color{#ff0000}b} + {\\color{#ff0000}c} + {\\color{#ff0000}d}$' },
    ] }] };
    const [r] = findRepeats(p);
    assert.equal(r.name, 'cred');
    assert.equal(r.definition, '\\newcommand{\\cred}[1]{{\\color{##ff0000}#1}}');
    applyRepeats(p, [r]);
    assert.equal(p.slides[0].elements[0].content, '$\\cred{a} + \\cred{b} + \\cred{c} + \\cred{d}$');
});

test('a coloured group that is an argument keeps its braces', () => {
    const p = { projectMacros: {}, styles: { text: {} }, slides: [{ elements: [
        { type: 'text', content: '$\\textrm{\\color{blue}pde residual} + \\frac{a}{\\color{blue}b} + x^{\\color{blue}2} + {\\color{blue}y}$' },
    ] }] };
    applyRepeats(p, findRepeats(p));
    assert.equal(p.slides[0].elements[0].content, '$\\textrm{\\cblue{pde residual}} + \\frac{a}{\\cblue{b}} + x^{\\cblue{2}} + \\cblue{y}$');
});

const badges = () => ({
    projectMacros: {}, styles: { text: {} }, macros: {},
    slides: [['1', '#d81e00'], ['2', '#d81e00'], ['3', '#2563eb']].map(([n, bg]) => ({ elements: [
        { type: 'text', x: 150, y: 100, width: 600, height: 80, content: `Part ${n}` },
        { type: 'shape', kind: 'ellipse', x: 20 + Number(n), y: 94, width: 94, height: 94, bg, step: 2 },
        { type: 'text', x: 20 + Number(n), y: 94, width: 94, height: 94, fontColor: '#ffffff', content: `**${n}**`, step: 2 },
        { type: 'text', x: 40 + Number(n), y: 150, width: 50, height: 20, fontColor: '#ffffff', content: n === '3' ? 'last' : 'part', step: 2 },
    ] })),
});

test('a shape with words in it, on three slides, words and colour changing: a component, each place an instance', () => {
    const p = badges();
    const found = findRepeats(p);
    assert.deepEqual(found.map(f => [f.kind, f.name, f.count, f.parts]), [['component', 'card', 3, 3]]);
    applyRepeats(p, found);
    const def = p.macros.card;
    assert.deepEqual([def.width, def.height, def.params, def.source], [94, 94, ['label', 'color'], 'project']);
    assert.deepEqual(def.children.map(c => [c.name, c.x, c.y, c.bg, c.content, c.step]),
        [['frame', 0, 0, '.color', undefined, undefined], ['text', 0, 0, undefined, '.label', undefined], ['text2', 20, 56, undefined, 'part', undefined]]);
    const insts = p.slides.map(s => s.elements[1]);
    assert.deepEqual(insts.map(e => [e.type, e.ref, e.x, e.step, e.text, e.args.color, e.overrides]), [
        ['macro', 'card', 21, 2, '**1**', '#d81e00', []],
        ['macro', 'card', 22, 2, '**2**', '#d81e00', []],
        ['macro', 'card', 23, 2, '**3**', '#2563eb', [{ target: 'text2', props: {}, body: 'last' }]],
    ]);
    assert.deepEqual(p.slides.map(s => s.elements.length), [2, 2, 2]);
});

test('a group copied as it is, or shown at different clicks, is not a component', () => {
    const same = badges();
    same.slides.forEach(s => { s.elements[1].bg = '#d81e00'; s.elements[2].content = '**1**'; s.elements[3].content = 'part'; });
    assert.deepEqual(findRepeats(same), []);
    const steps = badges();
    steps.slides[2].elements[2].step = 3;
    assert.deepEqual(findRepeats(steps), []);
});

test('names: changed before applying; refused when used, of the wrong form or a LaTeX command', () => {
    const p = badges();
    const [card] = findRepeats(p);
    const macro = { kind: 'macro', name: 'cred', colour: 'red' };
    p.styles.text.important = {};
    assert.equal(nameProblem(card, 'important', p, [card]), 'already used');
    assert.equal(nameProblem(card, 'function', p, [card]), '.function is a word of the format');
    assert.equal(nameProblem(card, '2x', p, [card]), 'letters and digits, starting with a letter');
    assert.equal(nameProblem(macro, 'c1', p, [macro]), 'letters only');
    assert.equal(nameProblem(macro, 'R', { projectMacros: { '\\R': '' } }, [macro]), 'already used');
    assert.equal(nameProblem(macro, 'frac', p, [macro], { isTexCommand: (n) => n === 'frac' }), '\\frac is a LaTeX command');
    assert.equal(nameProblem(card, 'step', p, [card, { kind: 'style', name: 'step' }]), 'already used');
    card.name = 'step';
    applyRepeats(p, [card]);
    assert.ok(p.macros.step && p.slides[0].elements[1].ref === 'step');
});

test('macros.tex read for KaTeX: a # before a colour taken as a #, not a parameter (macros written so before)', async () => {
    const { parseTexMacros } = await import('../../core/state.js');
    const m = parseTexMacros('\\newcommand{\\cC}[1]{{\\color{#ff0000}#1}}\n\\newcommand{\\cA}[1]{{\\color{##0000ff}#1}}\n\\def\\x{#2a}');
    assert.deepEqual(m, { '\\cC': '{\\color{##ff0000}#1}', '\\cA': '{\\color{##0000ff}#1}', '\\x': '#2a' });
});
