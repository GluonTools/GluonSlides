// ============================================================
// elements/glue/glue.js — Glue: a box that arranges the objects
// hanging from it (core/layouts.js, docs/layouts.md).
//
//   .glue id:20 name:body x:96 y:220 width:1728 height:780 dir:right gap:40
//   .text id:21 on:body
//
// Seen only while editing (a dashed outline, its direction's arrow):
// never on the slides, in thumbnails or in the export. Unset settings
// are the defaults (core/layouts.js GLUE_DEFAULTS) and aren't written.
// ============================================================

import { state } from '../../core/state.js';
import { ElementRegistry } from '../../core/registry.js';
import { GlueLang } from './glue.lang.js';
import { GlueRender } from './glue.render.js';
import { GLUE_DEFAULTS, membersOf, sizesMembers } from '../../core/layouts.js';
import { escapeHtml } from '../../core/render.js';
import { NARROW } from '../../core/reflow.js';
import { docCan } from '../../core/gl/doctypes.js';
import { session } from '../../editor-core/session.js';

const get = (el, k) => (el[k] !== undefined && el[k] !== '' ? el[k] : GLUE_DEFAULTS[k]);

const GlueElement = {
    lang: GlueLang, // what it is in a .gl file: glue.lang.js
    label: 'Add Glue',
    icon: '⫶',
    className: GlueRender.className,
    category: 'glue',
    boxStyle: false,
    typeLabel: () => 'Glue',

    variants: [
        { id: 'column', label: 'Glue box: a column (objects one under the other)', icon: '⇣', create: 'box', preset: () => ({ dir: 'down' }) },
        { id: 'row', label: 'Glue box: a row (objects side by side)', icon: '⇢', create: 'box', preset: () => ({ dir: 'right' }) },
    ],

    fromPoints([a, b], variantId) {
        const id = typeof variantId === 'object' && variantId ? variantId.id : variantId;
        const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]);
        const w = Math.abs(b[0] - a[0]), h = Math.abs(b[1] - a[1]);
        return { x: Math.round(x), y: Math.round(y), width: Math.round(Math.max(w, 40)), height: Math.round(Math.max(h, 40)), dir: id === 'row' ? 'right' : 'down' };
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
        return `
            <div class="prop-divider"></div>
            <p class="prop-hint">${n ? `<strong>${n}</strong> object${n === 1 ? ' hangs' : 's hang'} from it, in order.` : 'Nothing hangs from it yet: drop objects on it.'} Seen only while editing.</p>
            <div class="prop-row">
                ${sel('dir', [['down', '↓ Down'], ['right', '→ Right']], 'Direction', 'The order objects follow')}
                ${sel('align', across, 'Align across', 'Where each object sits across the glue')}
            </div>
            <div class="prop-row">
                ${sel('pack', [['start', down ? 'From the top' : 'From the left'], ['center', 'Centred'], ['end', down ? 'At the bottom' : 'At the right'], ['spread', 'Spread out']], 'Along it')}
                <div class="prop-group">
                    <label title="Pixels between objects">Gap</label>
                    <input type="number" class="prop-control" min="0" step="1" value="${Number(get(el, 'gap'))}" data-prop="gap">
                </div>
            </div>
            <div class="prop-row">
                <div class="prop-group">
                    <label title="Their own: each keeps the size it has (written in the file); the glue only places them. Constrained: they take the glue's ${down ? 'width' : 'height'} (figures keep their proportions) and shrink together when too many">Objects' size</label>
                    <select class="prop-control" data-prop="fit">
                        <option value="none" ${sizesMembers(el) ? '' : 'selected'}>Their own</option>
                        <option value="fill" ${sizesMembers(el) ? 'selected' : ''}>Constrained to the glue</option>
                    </select>
                </div>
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
