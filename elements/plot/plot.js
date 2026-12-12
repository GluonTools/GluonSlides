// ============================================================
// elements/plot/plot.js — A plot: layers drawn on shared axes, computed
// from formulas and data with the project's variables (core/variables.js),
// redrawn when a slider moves, on the canvas and in an exported HTML.
//
//   .plot id:40 x:100 y:200 width:1000 height:600 lang:python xmin:-6 xmax:6 xlabel:"$x$"
//   	.hist samples:2000 bins:40 density:yes color:@muted
//   	y = normal(mu, sigma)
//   	.curve color:@primary width:4 label:"$\mathcal{N}(\mu,\sigma^2)$"
//   	y = exp(-(x - mu)**2 / (2*sigma**2)) / sqrt(2*pi*sigma**2)
//   	.vline x:mu label:"μ"
//
// The body is kept as written (`code`): a line per layer (.curve, .fill,
// .parametric, .vline, .hline, .point, .text, .points, .line, .hist,
// .bar, .heatmap, .contour, .quiver: core/liveEngine.js) and its formula
// or rows. Data files (data:{data/run.csv}) come from core/plotData.js.
// Ranges left out are found from the layers at the starting values and
// kept while sliders move.
// ============================================================

import { ElementRegistry } from '../../core/registry.js';
import { PlotLang, EXAMPLE } from './plot.lang.js';
import { PlotRender, plotSpec, thinTable } from './plot.render.js';

export { thinTable, plotSpec };
import { renderContext } from '../../core/renderContext.js';
import { escapeHtml } from '../../core/render.js';
import { styleNames } from '../../core/defaults.js';
import { colorField } from '../host.js';
import { LANGUAGES } from '../../core/liveEngine.js';
import { layerCardsHtml, scriptEditorHtml, mountFormulaEditors, initLayerCards } from './layerCards.js';
import { redrawCanvas } from '../host.js';

/** How a plot can be written: layers with Python or LaTeX formulas, or a matplotlib script. */
const PLOT_LANGS = [...LANGUAGES, 'matplotlib'];
const LANG_LABELS = { python: 'Layers, Python formulas: x**2, exp(…)', latex: 'Layers, LaTeX formulas: x^2, e^{…}', matplotlib: 'A matplotlib script: plt.plot(…), np.…' };

/** What ＋ Layer adds (Python formulas: a LaTeX plot's new layer says lang:python). */
const TEMPLATES = {
    curve: ['Curve', '.curve color:@primary label:"$\\sin x$"\ny = sin(x)'],
    fill: ['Area', '.fill color:@primary opacity:0.3 from:-1 to:1\ny = exp(-x**2/2) / sqrt(2*pi)'],
    parametric: ['Parametric', '.parametric color:@secondary from:0 to:2*pi\nx = cos(t)\ny = sin(t)'],
    vline: ['Vertical line', '.vline x:0 label:"x = 0"'],
    hline: ['Horizontal line', '.hline y:0'],
    point: ['Point', '.point x:0 y:0 label:"P"'],
    text: ['Text', '.text x:0 y:0 label:"A note"'],
    points: ['Points', '.points color:@primary\n# x, y (or data:{data/file.csv} x:column y:column)\n1, 1\n2, 4\n3, 9'],
    line: ['Line (data)', '.line color:@primary markers:yes\n# x, y (or data:{data/file.csv} x:column y:column)\n1, 1\n2, 4\n3, 9'],
    hist: ['Histogram', '.hist samples:2000 bins:30 density:yes color:@muted\n# samples of a formula (or data:{data/file.csv} column:…)\ny = normal(0, 1)'],
    bar: ['Bars', '.bar color:@accent\nA, 3\nB, 5\nC, 2'],
    heatmap: ['Heatmap', '.heatmap colormap:viridis\nz = sin(x) * cos(y)'],
    contour: ['Contour lines', '.contour levels:10 color:@dark\nz = x**2 + y**2'],
    quiver: ['Arrows', '.quiver grid:16 color:@dark\nu = -y\nv = x'],
};

const PlotElement = {
    lang: PlotLang, // what it is in a .gl file: plot.lang.js
    label: 'Add Plot',  // its panel chooses how formulas are written (lang)
    icon: '📈',
    className: PlotRender.className,
    category: 'plots',
    // Plots ▾: a plot already holding one kind of layer (more come from its panel's ＋ Layer)
    variants: [
        ...['curve', 'fill', 'parametric', 'points', 'line', 'hist', 'bar', 'heatmap', 'contour', 'quiver'].map(k => ({
            id: k, label: { curve: 'Curve  y = f(x)', fill: 'Area under a curve', parametric: 'Parametric curve', points: 'Points (data)', line: 'Line (data)', hist: 'Histogram', bar: 'Bars', heatmap: 'Heatmap  z = f(x, y)', contour: 'Contour lines', quiver: 'Arrows (vector field)' }[k],
            icon: { curve: '〰️', fill: '◭', parametric: '➰', points: '⁘', line: '📈', hist: '📊', bar: '▮', heatmap: '▦', contour: '◎', quiver: '↗️' }[k],
            preset: () => ({ code: TEMPLATES[k][1], ...(['points', 'line', 'bar'].includes(k) ? { xmin: '', xmax: '' } : {}), ...(k === 'heatmap' || k === 'contour' || k === 'quiver' ? { ymin: -3, ymax: 3 } : {}) }),
        })),
        { id: 'empty', label: 'Empty plot', icon: '▫️', preset: () => ({ code: '' }) },
        { id: 'matplotlib', label: 'Matplotlib script', icon: '🐍', preset: () => ({ lang: 'matplotlib', code: EXAMPLE.matplotlib }) },
    ],


    // Drawing: plot.render.js.
    renderDom: PlotRender.renderDom,
    exportInner: PlotRender.exportInner,

    properties(el) {
        const lang = PLOT_LANGS.includes(el.lang) ? el.lang : 'python';
        const num = (key, label, placeholder = '') => `
            <div class="prop-group">
                <label>${label}</label>
                <input type="number" class="prop-control" step="any" value="${el[key] ?? ''}" placeholder="${placeholder}" data-prop="${key}">
            </div>`;
        const choice = (key, label, options) => `
            <div class="prop-group"><label>${label}</label>
                <select class="prop-control" data-prop="${key}">${options.map(([v, t]) => `<option value="${v}" ${String(el[key] || '') === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
            </div>`;
        // the formula editors go in once the panel is drawn
        queueMicrotask(() => mountFormulaEditors(el));
        return `
            <div class="prop-divider"></div>
            <div class="prop-group">
                <label>Written as</label>
                <select class="prop-control" data-prop="lang">
                    ${PLOT_LANGS.map(l => `<option value="${l}" ${l === lang ? 'selected' : ''}>${LANG_LABELS[l]}</option>`).join('')}
                </select>
            </div>
            ${lang === 'matplotlib' ? `<div class="settings-section-title">Script</div>${scriptEditorHtml(el)}`
        : `<div class="settings-section-title">Layers</div>${layerCardsHtml(el)}`}
            <div class="settings-section-title">Axes</div>
            ${choice('axes', 'Axes', [['', 'box: axes, ticks and numbers'], ['zero', 'through the origin'], ['none', 'none: only the plot']])}
            <div class="prop-row">${num('xmin', 'x from', 'auto')}${num('xmax', 'x to', 'auto')}</div>
            <div class="prop-row">${num('ymin', 'y from', 'auto')}${num('ymax', 'y to', 'auto')}</div>
            <div class="prop-row">
                ${choice('xscale', 'x axis', [['', 'linear'], ['log', 'log']])}
                ${choice('yscale', 'y axis', [['', 'linear'], ['log', 'log']])}
            </div>
            <div class="prop-row">
                ${choice('xticks', 'x ticks', [['', 'numbers'], ['pi', 'multiples of π']])}
                ${choice('aspect', 'Proportions', [['', 'fill the box'], ['equal', 'same unit on x and y']])}
            </div>
            <div class="prop-row">
                <div class="prop-group"><label>x label</label><input type="text" class="prop-control" value="${escapeHtml(el.xlabel || '')}" data-prop="xlabel"></div>
                <div class="prop-group"><label>y label</label><input type="text" class="prop-control" value="${escapeHtml(el.ylabel || '')}" data-prop="ylabel"></div>
            </div>
            ${styleNames('text').length ? `<div class="prop-group"><label title="A text style of the project (Project settings → Styles) for the labels and the title">Labels' text style</label><select class="prop-control" data-prop="labelStyle"><option value="">none</option>${styleNames('text').map(n => `<option value="${escapeHtml(n)}" ${el.labelStyle === n ? 'selected' : ''}>${escapeHtml(n)}</option>`).join('')}</select></div>` : ''}
            <div class="prop-row">
                <div class="prop-group"><label>Text size</label><input type="number" class="prop-control" min="6" value="${Number(el.fontSize) || 24}" data-prop="fontSize"></div>
                <div class="prop-group"><label>Text and axes</label>${colorField({ 'data-prop': 'fontColor' }, el.fontColor, { allowNone: false })}</div>
            </div>
            <label class="prop-check"><input type="checkbox" data-prop="grid" ${el.grid === 'no' ? '' : 'checked'}> Grid</label>
            <label class="prop-check"><input type="checkbox" data-prop="legend" ${el.legend === 'no' ? '' : 'checked'}> Legend (layers with a label)</label>`;
    },
};

// "Show me how" (ui/tours.js): run on a plot of the file (or of a scratch project)
PlotElement.tour = {
    title: 'Plots: layers, data and formulas', keywords: ['plot', 'chart', 'graph', 'curve', 'histogram', 'layer', 'axis', 'function'],
    steps: () => [
        { do: 'select', target: '#slide-canvas .selected', title: 'A plot', text: 'Drawn by GluonSlides from its layers: curves from a formula, data, histograms, areas, bars, heatmaps. It follows variables (sliders), here and exported.' },
        { target: '.properties-sidebar .plot-layers', title: 'Its layers', text: 'Each layer as a card: its formula (Python or LaTeX) or its data, its colour and label.' },
        { target: '.properties-sidebar .plot-layer-buttons', title: '＋ Layer', text: 'Adds a curve, data, an area, bars… A CSV of results dropped on the slide becomes a plot too.' },
    ],
};

ElementRegistry.register(PlotElement);

// The layer cards listen on the properties panel (once).
initLayerCards({
    templates: Object.fromEntries(Object.entries(TEMPLATES).map(([k, [, text]]) => [k, text])),
    spec: (el) => plotSpec(el, renderContext('canvas')),
    redraw: () => redrawCanvas(),
});
