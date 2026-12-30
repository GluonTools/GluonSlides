// ============================================================
// elements/plot/plot.lang.js — The plot element in the language: its
// axes as parameters, its layers (or matplotlib script) as the indented
// body, written as typed. No state, no DOM (core/liveEngine.js draws it).
//
//   .plot x:100 y:100 width:1000 height:600 xmin:-5 xmax:5 xlabel:"$x$"
//   	.curve color:@primary width:4
//   	y = exp(-x**2 / 2)
// ============================================================

import { registerElementLang, BOX, BOX_STYLE, TEXT_STYLE } from '../../core/gl/elements.js';

/** A new plot's code, per language of its formulas. */
export const EXAMPLE = {
    python: '.curve color:@primary width:4 label:"$\\mathcal{N}(\\mu,\\sigma^2)$"\ny = exp(-(x - mu)**2 / (2*sigma**2)) / sqrt(2*pi*sigma**2)',
    latex: '.curve color:@primary width:4 label:"$\\mathcal{N}(\\mu,\\sigma^2)$"\n\\frac{1}{\\sqrt{2\\pi\\sigma^2}} e^{-\\frac{(x-\\mu)^2}{2\\sigma^2}}',
    matplotlib: [
        'import numpy as np',
        'import matplotlib.pyplot as plt',
        '',
        'x = np.linspace(-5, 5, 400)',
        "plt.plot(x, np.exp(-(x - mu)**2 / (2*sigma**2)) / np.sqrt(2*np.pi*sigma**2), lw=2, label=r'$\\mathcal{N}(\\mu,\\sigma^2)$')",
        "plt.xlabel('$x$')",
        'plt.legend()',
    ].join('\n'),
};

// the ranges are text, not numbers: empty is automatic, and a formula may be one (2*pi)
const range = (label) => ({ kind: 'text', label });

/** Its layers' data files with their originals: .points data:{data/run.csv} original:"/home/me/run.csv". */
function layerFiles(el) {
    return [...String(el.code || '').matchAll(/^\s*\.[a-z]+\b.*?\bdata:(?:"\{?([^"}]+)\}?"|\{([^}]+)\}|(\S+))(?:.*?\boriginal:(?:"([^"]*)"|(\S+)))?/gm)]
        .map(m => ({ copy: m[1] || m[2] || m[3], original: m[4] || m[5] || '' }));
}

export const PlotLang = registerElementLang({
    type: 'plot',
    params: {
        ...BOX,
        lang: { kind: 'choice', label: 'Written as', values: ['python', 'latex', 'matplotlib'], default: 'python' },
        xmin: range('x from'), xmax: range('x to'), ymin: range('y from'), ymax: range('y to'),
        xscale: { kind: 'choice', label: 'x scale', values: ['linear', 'log'], default: 'linear' },
        yscale: { kind: 'choice', label: 'y scale', values: ['linear', 'log'], default: 'linear' },
        xticks: { kind: 'choice', label: 'x ticks', values: ['auto', 'pi'], default: 'auto' },
        yticks: { kind: 'choice', label: 'y ticks', values: ['auto', 'pi'], default: 'auto' },
        aspect: { kind: 'choice', label: 'Aspect', values: ['auto', 'equal'], default: 'auto' },
        axes: { kind: 'choice', label: 'Axes', values: ['box', 'none', 'zero'], default: 'box' },
        xlabel: { kind: 'text', label: 'x label' },
        ylabel: { kind: 'text', label: 'y label' },
        labelStyle: { kind: 'text', label: 'Labels\' text style' },
        grid: { kind: 'yesno', label: 'Grid', default: 'yes' },
        legend: { kind: 'yesno', label: 'Legend (layers with a label)', default: 'yes' },
        samples: { kind: 'number', label: 'Samples', min: 2 },
        ...TEXT_STYLE,
        ...BOX_STYLE,
    },
    body: 'code',
    // Written as typed: the layers' lines too (not top-level directives once indented).
    serializeBody(el) {
        const lines = String(el.code || '').split('\n');
        return lines.map(l => (l === '' ? '' : `\t${l}`)).join('\n') || null;
    },
    parseBody(text, el) {
        el.code = text.split('\n').map(l => l.replace(/^\\(?=\.)/, '')).join('\n');
    },
    // its layers' data files (.points data:{data/run.csv})
    files: (el) => layerFiles(el).map(f => f.copy),
    links: (el) => layerFiles(el).map(f => ({ ...f, kind: 'data', follow: true })),

    defaults: ({ scale, dark }) => ({
        x: 0, y: 0,
        width: Math.round(1000 * scale),
        height: Math.round(600 * scale),
        lang: 'python',
        xmin: -5, xmax: 5,
        xlabel: '$x$',
        code: EXAMPLE.python,
        fontSize: Math.round(28 * scale),
        fontFamily: 'sans-serif',
        fontColor: dark ? '#f8fafc' : '#0f172a',
        bg: 'transparent',
        borderCol: 'transparent',
        borderWidth: 0,
        borderStyle: 'solid',
    }),

    // Choosing the formulas' language while the plot still has the example: the example in that language.
    propChanged(el, prop, before) {
        const before0 = EXAMPLE[before] ? before : 'python';
        if (prop === 'lang' && String(el.code || '').trim() === EXAMPLE[before0].trim() && EXAMPLE[el.lang]) {
            el.code = EXAMPLE[el.lang];
        }
    },
});
