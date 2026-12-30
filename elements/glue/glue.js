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
import { GLUE_DEFAULTS, membersOf, sizesMembers, isFlow, gridCells, gridColumns } from '../../core/layouts.js';
import { setOwnSize, ownSize, paddingOf, glueRef } from '../../core/gl/glue.js';
import { allocateId } from '../../core/state.js';
import { escapeHtml } from '../../core/render.js';
import { NARROW } from '../../core/reflow.js';
import { docCan } from '../../core/gl/doctypes.js';
import { currentSlide } from '../../editor-core/session.js';

const get = (el, k) => (el[k] !== undefined && el[k] !== '' ? el[k] : GLUE_DEFAULTS[k]);

const MIN_PART = 40; // the narrowest a column gets by dragging
const isFlowRow = (el) => isFlow(el) && el.wrap !== 'yes' && el.dir === 'right';
const isFlowGrid = (el) => isFlow(el) && el.wrap === 'yes';
const gapPx = (el) => Number(get(el, 'gap')) || 0;
/** What hangs from container `el` on the slide shown, in order. */
function kidsOf(el) {
    const slide = currentSlide(); // the page edited: a slide, or the master being edited
    return slide ? membersOf(slide, el) : [];
}
/** A grid's columns now: { cols, ws, xs } inside its padding. */
function gridNow(el) {
    const pad = paddingOf(el.padding);
    const { cols } = gridCells(el, Math.max(1, kidsOf(el).length));
    return { cols, pad, ...gridColumns(el, cols, Math.max(0, Number(el.width) - pad.l - pad.r), gapPx(el)) };
}
/** Does a row's child share what is left (rather than bring its own width)? */
const sharesRow = (k) => !ownSize(k, 'width') && (k.type === 'glue' ? isFlow(k) : ['text', 'columns', 'table'].includes(k.type) || k.type === 'macro');

/**
 * A row's columns set to `n`: new empty columns added at its end (sharing
 * like the others), or the last ones taken away, what they held moved into
 * the last column kept.
 */
function setRowColumns(el, n) {
    const slide = currentSlide(); // the page edited: a slide, or the master being edited
    if (!slide || !(n >= 1)) return;
    const kids = membersOf(slide, el);
    const ref = glueRef(el);
    if (n > kids.length) {
        const shares = kids.map(k => Number(k.share)).filter(v => v > 0);
        const share = shares.length ? Math.round(shares.reduce((t, v) => t + v, 0) / shares.length) : undefined;
        const at = kids.length ? slide.elements.indexOf(kids[kids.length - 1]) + 1 : slide.elements.indexOf(el) + 1;
        const fresh = Array.from({ length: n - kids.length }, () => ({
            ...ElementRegistry.get('glue').defaults(),
            id: allocateId(), x: el.x, y: el.y, width: 200, height: 120,
            size: 'content', dir: 'down', minHeight: Math.round(Math.max(80, Number(el.minHeight) || 0, kids.length ? Math.min(...kids.map(k => Number(k.height) || 0)) : 0) || 120),
            on: ref, ...(share ? { share } : {}),
        }));
        slide.elements.splice(at, 0, ...fresh);
        return;
    }
    const keep = kids.slice(0, n);
    const last = keep[keep.length - 1];
    const into = last && last.type === 'glue' && isFlow(last) ? glueRef(last) : null;
    kids.slice(n).forEach(k => {
        if (k.type === 'glue') {
            const kref = glueRef(k);
            slide.elements.forEach(c => { if (c.on === kref) c.on = into || ref; });
            slide.elements.splice(slide.elements.indexOf(k), 1);
        } else if (into) {
            k.on = into; // an object in the row itself: into the last column kept
        }
    });
}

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
        // a grid starts with its columns said (2): what it does is then clear, and changed in its panel
        const el = { ...box, size: 'content', minHeight: box.height, dir: id === 'flow-column' ? 'down' : 'right', ...(id === 'flow-grid' ? { wrap: 'yes', cols: 2 } : {}) };
        setOwnSize(el, 'width');
        return el;
    },

    // The handles between a row's or a grid's columns: drag them to change the widths
    // (a row: its columns' shares, or an object's own width; a grid: its widths:).
    dragRelayout: true, // what hangs from it is laid out again as a handle moves (editor/canvasHandles.js)
    handles(el) {
        if (isFlowGrid(el)) {
            const g = gridNow(el);
            if (!kidsOf(el).length) return [];
            return g.ws.slice(0, -1).map((w, c) => ({ id: `c${c}`, kind: 'divider', x: g.pad.l + g.xs[c] + w + gapPx(el) / 2, y: el.height / 2 }));
        }
        if (!isFlowRow(el)) return [];
        const kids = kidsOf(el);
        return kids.slice(0, -1).map((a, i) => ({ id: `d${i}`, kind: 'divider', x: ((a.x + a.width) + kids[i + 1].x) / 2 - el.x, y: el.height / 2 }));
    },

    dragHandle(el, id, px) {
        if (isFlowGrid(el)) {
            const g = gridNow(el);
            const c = Number(id.slice(1));
            if (!(c >= 0 && c < g.cols - 1)) return;
            const pair = g.ws[c] + g.ws[c + 1];
            const left = Math.max(MIN_PART, Math.min(pair - MIN_PART, px - el.x - g.pad.l - g.xs[c] - gapPx(el) / 2));
            const ws = g.ws.map(Math.round);
            ws[c] = Math.round(left);
            ws[c + 1] = Math.round(pair - left);
            el.widths = ws.join(',');
            return;
        }
        const kids = kidsOf(el);
        const i = Number(id.slice(1));
        const a = kids[i], b = kids[i + 1];
        if (!a || !b) return;
        const pair = a.width + b.width;
        const left = Math.round(Math.max(MIN_PART, Math.min(pair - MIN_PART, px - gapPx(el) / 2 - a.x)));
        const sa = sharesRow(a) && a.type === 'glue', sb = sharesRow(b) && b.type === 'glue';
        if (sa && sb) {
            // shares as the columns' widths now (whole numbers), the two around the handle changed
            kids.forEach(k => { if (sharesRow(k) && k.type === 'glue') k.share = Math.round(k.width); });
            a.share = left;
            b.share = Math.round(pair - left);
        } else if (!sa && sharesRow(b)) {
            a.width = left; setOwnSize(a, 'width');
        } else if (sa && !sharesRow(b)) {
            b.width = Math.round(pair - left); setOwnSize(b, 'width');
        } else {
            a.width = left; setOwnSize(a, 'width');
            if (!sharesRow(b)) { b.width = Math.round(pair - left); setOwnSize(b, 'width'); }
        }
    },

    actions: {
        // a row's number of columns (its panel)
        setColumns(elIndex, n, el) {
            setRowColumns(el, Number(n));
        },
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
        const slide = currentSlide(); // the page edited: a slide, or the master being edited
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
                ${field('cols', 'Columns', 'The grid\'s columns (empty: the square root of the number of objects, or what its rows leave)', `type="number" min="1" step="1" placeholder="${gridCells(el, Math.max(1, n)).cols}"`)}
                ${field('rows', 'Rows', 'The grid\'s rows (empty: what its columns leave)', `type="number" min="1" step="1" placeholder="${gridCells(el, Math.max(1, n)).rows}"`)}
                ${sel('dir', [['right', 'Row after row'], ['down', 'Column after column']], 'Order', 'The order objects fill the grid in')}
            </div>
            ${field('widths', 'Column widths', 'Shares of its columns, comma separated (60,40: 60% and 40%); empty: equal. Drag the handles between the columns too', 'type="text" placeholder="equal"')}` : ''}${isFlowRow(el) ? `
            <div class="prop-group">
                <label title="The columns side by side in this row: more adds empty ones at the end; fewer moves what the last ones hold into the last one kept">Columns</label>
                <div class="arrange-row">
                    ${[1, 2, 3, 4].map(k => `<button type="button" class="btn btn-secondary arrange-btn${k === n ? ' active' : ''}" data-element-action="setColumns" data-arg="${k}">${k}</button>`).join('')}
                </div>
                <p class="prop-hint">Drag the handles between the columns to change their widths.</p>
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
