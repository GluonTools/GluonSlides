// ============================================================
// elements/glue/glue.js — Flow containers and glue: a column, a row or
// a grid arranging the objects hanging from it (core/layouts.js,
// docs/flow.md, docs/layouts.md). As big as its content (.column / .row
// / .grid), or a fixed box (size:fixed; .glue in older files).
//
//   .column x:96 y:220 width:1728 padding:24
//   	.text
//   		# Results
//
// Seen only while editing (a dashed outline, its direction's arrow):
// never on the slides, in thumbnails or in the export. Unset settings
// are the defaults (core/layouts.js GLUE_DEFAULTS) and aren't written.
// ============================================================

import { state } from '../../core/state.js';
import { ElementRegistry } from '../../core/registry.js';
import { GlueLang } from './glue.lang.js';
import { GlueRender } from './glue.render.js';
import { GLUE_DEFAULTS, membersOf, sizesMembers, isFlow } from '../../core/layouts.js';
import { setOwnSize } from '../../core/gl/glue.js';
import { escapeHtml } from '../../core/render.js';
import { NARROW } from '../../core/reflow.js';
import { docCan } from '../../core/gl/doctypes.js';
import { session } from '../../editor-core/session.js';

const get = (el, k) => (el[k] !== undefined && el[k] !== '' ? el[k] : GLUE_DEFAULTS[k]);

/** A row holding columns of text: as wide as most of the slide (kept), as tall as its columns. */
const columnsRow = (k = 1) => ({ dir: 'right', size: 'content', gap: Math.round(40 * k), width: Math.round(1600 * k), height: Math.round(400 * k), ownSize: 'width' });

/** A row's columns, each a container holding a text: [{ type, …, children }] (core/gl, editor/editor.js adds them). */
function columnsOf(shares, words) {
    return shares.map((share, i) => ({ type: 'glue', size: 'content', dir: 'down', share, children: [{ type: 'text', content: words[i] || '' }] }));
}

const GlueElement = {
    lang: GlueLang, // what it is in a .gl file: glue.lang.js
    label: 'Add a column',
    icon: '⫶',
    className: GlueRender.className,
    category: 'glue',
    boxStyle: (el) => isFlow(el), // a container can have a look (a background, a border); a fixed glue none
    typeLabel: (el) => (el && isFlow(el) ? (el.wrap === 'yes' ? 'Grid' : el.dir === 'right' ? 'Row' : 'Column') : 'Glue'),

    variants: [
        { id: 'flow-column', label: 'Column: objects one under the other, as tall as they are', icon: '⇣', create: 'box', preset: () => ({ dir: 'down', size: 'content' }) },
        { id: 'flow-row', label: 'Row: objects side by side, as tall as the tallest', icon: '⇢', create: 'box', preset: () => ({ dir: 'right', size: 'content' }) },
        { id: 'flow-grid', label: 'Grid: objects in columns, row after row', icon: '⊞', create: 'box', preset: () => ({ dir: 'right', wrap: 'yes', size: 'content' }) },
        // text in columns (the Text menu): a row of columns, each with its text (docs/flow.md)
        { id: 'columns-2', category: 'text', label: 'Two columns', icon: '◫', preset: (k) => columnsRow(k), children: () => columnsOf([50, 50], ['Left column', 'Right column']) },
        { id: 'columns-60-40', category: 'text', label: 'Two columns, wide left (60/40)', icon: '◧', preset: (k) => columnsRow(k), children: () => columnsOf([60, 40], ['Left column', 'Right column']) },
        { id: 'columns-3', category: 'text', label: 'Three columns', icon: '▥', preset: (k) => columnsRow(k), children: () => columnsOf([1, 1, 1], ['One', 'Two', 'Three']) },
        { id: 'column', label: 'Fixed box: a column (objects one under the other)', icon: '⇣', create: 'box', preset: () => ({ dir: 'down' }) },
        { id: 'row', label: 'Fixed box: a row (objects side by side)', icon: '⇢', create: 'box', preset: () => ({ dir: 'right' }) },
    ],

    fromPoints([a, b], variantId) {
        const id = typeof variantId === 'object' && variantId ? variantId.id : variantId;
        const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]);
        const w = Math.abs(b[0] - a[0]), h = Math.abs(b[1] - a[1]);
        const box = { x: Math.round(x), y: Math.round(y), width: Math.round(Math.max(w, 40)), height: Math.round(Math.max(h, 40)) };
        if (!/^flow-/.test(id || '')) return { ...box, dir: id === 'row' ? 'right' : 'down', size: 'fixed' };
        // a container: as wide as drawn (kept), at least as tall as drawn (taller when its content needs it)
        const el = { ...box, size: 'content', minHeight: box.height, dir: id === 'flow-column' ? 'down' : 'right', ...(id === 'flow-grid' ? { wrap: 'yes' } : {}) };
        setOwnSize(el, 'width');
        return el;
    },

    // Drawing: glue.render.js.
    renderDom: GlueRender.renderDom,
    exportStyle: GlueRender.exportStyle,
    exportInner: GlueRender.exportInner,

    properties(el) {
        const down = get(el, 'dir') !== 'right';
        const sel = (key, options, label, title = '') => `
            <div class="prop-group">
                <label title="${escapeHtml(title)}">${label}</label>
                <select class="prop-control" data-prop="${key}">${options.map(([v, t]) => `<option value="${v}" ${String(get(el, key)) === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
            </div>`;
        const across = down ? [['start', 'Left'], ['center', 'Centre'], ['end', 'Right']] : [['start', 'Top'], ['center', 'Middle'], ['end', 'Bottom']];
        const slide = state.slides[session.currentSlideIndex];
        const n = slide ? membersOf(slide, el).length : 0;
        const flow = isFlow(el);
        const kind = el.wrap === 'yes' ? 'grid' : down ? 'column' : 'row';
        const field = (key, label, title, attrs = '') => `
                <div class="prop-group">
                    <label title="${escapeHtml(title)}">${label}</label>
                    <input ${attrs} class="prop-control" value="${escapeHtml(el[key] ?? '')}" data-prop="${key}" spellcheck="false">
                </div>`;
        return `
            <div class="prop-row">
                <div class="prop-group">
                    <label title="Its content: as tall as what is in it (a .${kind}); fixed: the box drawn, kept as it is">Size</label>
                    <select class="prop-control" data-prop="size">
                        <option value="content" ${flow ? 'selected' : ''}>Its content</option>
                        <option value="fixed" ${flow ? '' : 'selected'}>Fixed</option>
                    </select>
                </div>
                ${field('padding', 'Padding', 'Inside it, around its objects: pixels, or "top right bottom left"', 'type="text" placeholder="0"')}
            </div>${el.wrap === 'yes' ? `
            <div class="prop-row">
                ${field('cols', 'Columns', 'The grid\'s columns (empty: the square root of the number of objects, or what its rows leave)', 'type="number" min="1" step="1"')}
                ${field('rows', 'Rows', 'The grid\'s rows (empty: what its columns leave)', 'type="number" min="1" step="1"')}
                ${sel('dir', [['right', 'Row after row'], ['down', 'Column after column']], 'Order', 'The order objects fill the grid in')}
            </div>` : ''}${flow ? `
            <div class="prop-row">
                ${field('minHeight', 'Min height', 'At least this tall (as drawn); taller when its content needs it', 'type="number" min="0" step="1"')}
                ${field('share', 'Share', 'In a row: its part of the row (shares of 60 and 40: 60% and 40%)', 'type="number" min="0" step="1"')}
                ${field('radius', 'Corner radius', 'Rounded corners of its background and border', 'type="number" min="0" step="1"')}
            </div>` : ''}
            <div class="prop-divider"></div>
            <p class="prop-hint">${n ? `<strong>${n}</strong> object${n === 1 ? ' hangs' : 's hang'} from it, in order.` : 'Nothing in it yet: select it, then add objects, or drop them on it.'} Its outline shows only while editing.</p>
            <div class="prop-row">
                ${el.wrap === 'yes' ? '' : sel('dir', [['down', '↓ Down (a column)'], ['right', '→ Right (a row)']], 'Direction', 'The order objects follow')}
                ${sel('align', across, 'Align across', 'Where each object sits across the glue')}
            </div>
            <div class="prop-row">
                ${sel('pack', [['start', down ? 'From the top' : 'From the left'], ['center', 'Centred'], ['end', down ? 'At the bottom' : 'At the right'], ['spread', 'Spread out']], 'Along it')}
                <div class="prop-group">
                    <label title="Pixels between objects">Gap</label>
                    <input type="number" class="prop-control" min="0" step="1" value="${Number(get(el, 'gap'))}" data-prop="gap">
                </div>
            </div>
            <div class="prop-row">${flow ? '' : `
                <div class="prop-group">
                    <label title="Their own: each keeps the size it has (written in the file); the glue only places them. Constrained: they take the glue's ${down ? 'width' : 'height'} (figures keep their proportions) and shrink together when too many">Objects' size</label>
                    <select class="prop-control" data-prop="fit">
                        <option value="none" ${sizesMembers(el) ? '' : 'selected'}>Their own</option>
                        <option value="fill" ${sizesMembers(el) ? 'selected' : ''}>Constrained to the glue</option>
                    </select>
                </div>`}
                ${sel('wrap', [['no', 'One line'], ['yes', 'A grid']], 'Wrap')}
            </div>
            <div class="prop-group">
                <label title="What new objects go here first: text, media, input, any, or element types">Takes first</label>
                <input type="text" class="prop-control" value="${escapeHtml(el.accepts || '')}" placeholder="any" data-prop="accepts" spellcheck="false">
            </div>${docCan(state.docType, 'reflow') ? `
            <div class="prop-group">
                <label title="The exported page on a phone (narrower than ${NARROW.below} px): its objects one under the other, or the glue as it is, scaled down">On a phone</label>
                <select class="prop-control" data-prop="narrow">
                    <option value="column" ${el.narrow === 'row' ? '' : 'selected'}>A column (one under the other)</option>
                    <option value="row" ${el.narrow === 'row' ? 'selected' : ''}>As it is, scaled down</option>
                </select>
            </div>` : ''}`;
    },
};

ElementRegistry.register(GlueElement);
