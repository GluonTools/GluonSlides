// ============================================================
// elements/group/group.js — Group element: a box holding child
// elements in its own coordinate frame.
//
//   .group id:10 x:200 y:100 width:800 height:400 frameWidth:400 frameHeight:200
//   	.text id:11 x:0 y:0 width:400 height:100 fontSize:32 ...
//   		Body text of the child (one more tab)
//   	.shape id:12 x:0 y:120 width:400 height:80 ...
//
// Children are positioned in a frameWidth x frameHeight space. The
// group draws that frame scaled to its width x height, so resizing a
// group scales everything inside (positions, sizes, fonts, borders)
// while only the group's own line changes in the .gl file.
//
// Editing: Ctrl+G groups the selection, Ctrl+Shift+G ungroups,
// double-click enters a group to edit its children (see editor.js).
// ============================================================

import { ElementRegistry } from '../../core/registry.js';
import { GroupRender, groupScale, createGroupFrame } from './group.render.js';
import { GroupLang } from './group.lang.js';
import { EVENT, emit, on } from '../../core/events.js';

export { groupScale, createGroupFrame };

// Drawing and editing; what it is in a .gl file: group.lang.js.
const GroupElement = {
    lang: GroupLang,
    label: 'Group',
    icon: '🗂️',
    className: GroupRender.className,
    toolbar: false, // created with Ctrl+G, not from the toolbar

    // Drawing: group.render.js; on the canvas, double-click enters it.
    renderDom(domEl, el, ctx) {
        GroupRender.renderDom(domEl, el, ctx);
        if (ctx.context === 'canvas') {
            domEl.ondblclick = (e) => {
                e.stopPropagation();
                emit(EVENT.enterGroup, { id: el.id });
            };
        }
    },

    exportInner: GroupRender.exportInner,

    properties(el) {
        const { sx, sy } = groupScale(el);
        const count = (el.children || []).length;
        return `
            <div class="prop-divider"></div>
            <div class="prop-group">
                <label>Group</label>
                <input type="text" class="prop-control prop-readonly" disabled
                       value="${count} object${count === 1 ? '' : 's'} · scale ${sx.toFixed(2)} × ${sy.toFixed(2)}">
            </div>
            <p class="prop-hint">Double-click the group to edit its contents. Resizing scales everything inside.</p>
            <div class="prop-row">
                <button class="btn btn-secondary" data-action="enter-group">✏️ Edit contents</button>
                <button class="btn btn-secondary" data-action="ungroup">Ungroup</button>
            </div>
        `;
    },
};

ElementRegistry.register(GroupElement);
