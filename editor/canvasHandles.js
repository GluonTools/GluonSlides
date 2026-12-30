// ============================================================
// editor/canvasHandles.js — Working on the canvas: an object's handles
// (corners, path points), rotating, lines attached to shapes as they are
// drawn or moved, and the mouse on each object (select, drag, resize,
// double-click to edit: renderInteractiveElements). editor/editor.js draws
// the canvas and calls it for each object shown.
// ============================================================

import { versionView, liftVersionGeometry, settleVersionGeometry } from '../core/versionView.js';
import { decorateVersion } from './versionsUi.js';
import { visualBox } from '../core/arrange.js';
import { updateConnectors, isConnector, parseEnd, findTarget, anchor, formatEnd } from '../core/connectors.js';
import { state } from '../core/state.js';
import { ElementRegistry } from '../core/registry.js';
import { beginGlueDrag, showGlues, hideGlues, finishGlueDrag } from './layoutEditing.js';
import { applyCommonBoxStyles } from '../core/render.js';
import { startDragOrResize, updateResizeCursor, gridSteps, snapToGridPoint } from '../core/geometry.js';
import { isLocked } from '../core/arrange.js';
import { saveAndExitTextEditing } from '../elements/text/text.js';
import { forDrawing } from '../core/defaults.js';
import { groupScale } from '../elements/group/group.js';
import { exitGroup, isEditingGroup } from './groupOps.js';
import { commit } from '../editor-core/edits.js';
import {
    session, getSelectedElementIndices, setSelectedElementIndices, setSelectedSlideIndices, activeElements, activeGroup,
} from '../editor-core/session.js';
import { pageHook } from './docEditor.js';
import { stepScope, decorateStepView } from './stepView.js';
import { linkBadge } from './links.js';
import { on } from '../core/events.js';
import { activeContainer, renderCanvas, renderEditor } from './editor.js';
import { renderPropertiesPanel } from './propertiesPanel.js';

// ---------- Element handles (path points / corners) ----------

/**
 * Draws the element's handles (def.handles) and wires dragging them
 * (def.dragHandle). Double-clicking a point handle removes the point.
 */
function appendHandles(container, domEl, el, def, elIndex) {
    const rect = container.getBoundingClientRect();
    const unit = (container.offsetWidth || 1) / (rect.width || 1); // container units per screen px

    const paint = () => {
        domEl.querySelectorAll('.el-handle').forEach(h => h.remove());
        def.handles(el).forEach(h => {
            const node = document.createElement('div');
            node.className = `el-handle el-handle-${h.kind}`;
            node.dataset.handle = h.id;
            node.style.left = `${h.x}px`;
            node.style.top = `${h.y}px`;
            node.style.setProperty('--handle-size', `${12 * unit}px`);
            node.addEventListener('mousedown', (e) => startHandleDrag(e, h.id));
            if (h.kind === 'point' && typeof def.removePoint === 'function') {
                node.addEventListener('dblclick', (e) => {
                    e.stopPropagation();
                    if (def.removePoint(el, Number(h.id.slice(1)))) {
                        commit({ redraw: 'all' });
                    }
                });
            }
            domEl.appendChild(node);
        });
    };

    const repaint = () => {
        const view = forDrawing(el);
        applyCommonBoxStyles(domEl, view);
        def.renderDom(domEl, view, { context: 'canvas', elIndex });
        paint();
    };

    function startHandleDrag(e, id) {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const start = { x: el.x, y: el.y, width: el.width, height: el.height };
        const { stepX, stepY } = gridSteps();
        let moved = false;
        // A line's end can be attached to a shape: dropped on one of its anchors.
        const endKey = el.type === 'path' && el.closed !== 'yes' ? lineEndKey(el, id) : null;
        let snap = null;
        const onMove = (m) => {
            const r = container.getBoundingClientRect();
            let px = Math.round((m.clientX - r.left) * ((container.offsetWidth || 1) / (r.width || 1)));
            let py = Math.round((m.clientY - r.top) * ((container.offsetHeight || 1) / (r.height || 1)));
            if (!m.altKey && !m.shiftKey && state.gridSize > 0) {
                px = snapToGridPoint(px, stepX);
                py = snapToGridPoint(py, stepY);
            }
            if (endKey && !m.altKey) {
                snap = anchorUnder(activeElements(), el, px, py, container);
                if (snap) [px, py] = snap.point;
            } else {
                snap = null;
                clearAnchorDots(container);
            }
            moved = true;
            def.dragHandle(el, id, px, py, { shiftKey: m.shiftKey, start });
            if (def.dragRelayout) renderCanvas(); // what hangs from it laid out again (a container's columns)
            else repaint();
        };
        const onUp = () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
            clearAnchorDots(container);
            if (moved && endKey) {
                if (snap) el[endKey] = formatEnd(snap.target, snap.side, activeElements());
                else delete el[endKey];
                if (!el.from && !el.to) delete el.route;
            }
            if (moved) {
                commit({ redraw: 'all' });
            }
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
    }

    paint();
}

/**
 * What a drag can line up with (core/geometry.js smart guides): the other
 * objects at this level, the master's objects on a slide, and the
 * slide (or group frame) itself.
 */
function guideTargets(container, elements, movingIndices) {
    const moving = new Set(movingIndices);
    const targets = elements.filter((el, i) => !moving.has(i) && el.hidden !== 'yes');
    if (!activeGroup()) targets.push(...(pageHook('guideExtras') || []));
    return {
        targets: targets.map(el => visualBox(el)), // turned elements: the box they cover
        frame: { width: container.offsetWidth || state.slideWidth, height: container.offsetHeight || state.slideHeight },
    };
}

// ---------- Rotating ----------

/** Dragging the round handle: the element turns about its centre (paths: their points). */
function startRotate(e, el, domEl, container) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const r = domEl.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const isPath = el.type === 'path';
    const startAngle = Math.atan2(e.clientY - cy, e.clientX - cx) * 180 / Math.PI;
    const startRot = Number(el.rotate) || 0;
    const startPts = isPath ? (el.points || []).map(([fx, fy]) => [el.x + fx * el.width, el.y + fy * el.height]) : null;
    let moved = false;
    const onMove = (m) => {
        const now = Math.atan2(m.clientY - cy, m.clientX - cx) * 180 / Math.PI;
        let a = startRot + (now - startAngle);
        if (m.shiftKey) a = Math.round(a / 15) * 15;
        else {
            const right = Math.round(a / 90) * 90;
            if (Math.abs(a - right) < 3) a = right; // square angles stick
        }
        a = ((a % 360) + 540) % 360 - 180;
        moved = true;
        if (isPath) {
            // a line turns its points about the box's centre
            const ox = el.x + el.width / 2;
            const oy = el.y + el.height / 2;
            const t = (a - startRot) * Math.PI / 180;
            const pts = startPts.map(([x, y]) => [ox + (x - ox) * Math.cos(t) - (y - oy) * Math.sin(t), oy + (x - ox) * Math.sin(t) + (y - oy) * Math.cos(t)]);
            const def = ElementRegistry.get('path');
            const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
            const x0 = Math.min(...xs), y0 = Math.min(...ys);
            const w = Math.max(1, Math.max(...xs) - x0), h = Math.max(1, Math.max(...ys) - y0);
            Object.assign(el, { x: x0, y: y0, width: w, height: h, points: pts.map(([x, y]) => [(x - x0) / w, (y - y0) / h]) });
            applyCommonBoxStyles(domEl, forDrawing(el));
            def.renderDom(domEl, forDrawing(el), { context: 'canvas', elIndex: -1 });
        } else {
            el.rotate = Math.round(a * 10) / 10;
            domEl.style.transform = el.rotate ? `rotate(${el.rotate}deg)` : '';
            refreshConnectorsLive(container, activeElements());
        }
        const field = document.querySelector('[data-prop="rotate"]');
        if (field) field.value = isPath ? '' : el.rotate;
    };
    const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        if (!moved) return;
        if (!isPath && !el.rotate) delete el.rotate;
        commit({ redraw: 'all' });
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
}

// ---------- Attaching lines to shapes (core/connectors.js) ----------

const ANCHOR_SIDES = ['top', 'right', 'bottom', 'left', 'center'];

/** 'from' / 'to' when handle `id` is the first / last point of an open path. */
function lineEndKey(el, id) {
    if (!/^p\d+$/.test(id)) return null;
    const i = Number(id.slice(1));
    const n = (el.points || []).length;
    return i === 0 ? 'from' : (i === n - 1 ? 'to' : null);
}

/** The shape under (px, py) and its anchor nearest to it ({ target, side, point }), dots shown. */
function anchorUnder(elements, self, px, py, container) {
    const slack = 24 * ((container.offsetWidth || 1) / (container.getBoundingClientRect().width || 1)) / 2;
    let best = null;
    for (const el of elements) {
        if (el === self || el.type === 'path' || isLocked(el)) continue;
        const box = findTarget(elements, { id: el.id, side: 'auto' });
        if (!box || px < box.x - slack || px > box.x + box.width + slack || py < box.y - slack || py > box.y + box.height + slack) continue;
        for (const side of ANCHOR_SIDES) {
            const a = anchor(box, side);
            const d = Math.hypot(a.point[0] - px, a.point[1] - py);
            if (!best || d < best.d) best = { target: el, box, side, point: a.point, d };
        }
    }
    showAnchorDots(container, best);
    return best;
}

function clearAnchorDots(container) {
    container.querySelectorAll(':scope > .anchor-dot').forEach(n => n.remove());
}

function showAnchorDots(container, best) {
    clearAnchorDots(container);
    if (!best) return;
    const unit = (container.offsetWidth || 1) / (container.getBoundingClientRect().width || 1);
    ANCHOR_SIDES.forEach(side => {
        const [x, y] = anchor(best.box, side).point;
        const dot = document.createElement('div');
        dot.className = `anchor-dot${side === best.side ? ' active' : ''}`;
        dot.style.left = `${x}px`;
        dot.style.top = `${y}px`;
        dot.style.setProperty('--ui-unit', String(unit));
        container.appendChild(dot);
    });
}

/** A line just drawn: ends that start or stop on a shape attach to it (side facing the other end). */
export function attachDrawnLine(el, elements) {
    if (el.type !== 'path' || el.closed === 'yes' || (el.points || []).length !== 2) return;
    const pts = el.points.map(([fx, fy]) => [el.x + fx * el.width, el.y + fy * el.height]);
    ['from', 'to'].forEach((key, i) => {
        const [px, py] = pts[i];
        const hit = [...elements].reverse().find(t => t !== el && t.type !== 'path' && !isLocked(t)
            && px >= t.x && px <= t.x + t.width && py >= t.y && py <= t.y + t.height);
        if (hit) el[key] = formatEnd(hit, 'auto', elements);
    });
    if (el.from || el.to) updateConnectors(elements);
}

/** While dragging: connectors attached to what moves are redrawn at once. */
function refreshConnectorsLive(container, elements) {
    updateConnectors(elements).forEach(conn => {
        const node = container.querySelector(`:scope > [data-element-id="${conn.id}"]`);
        const def = ElementRegistry.get('path');
        if (!node || !def) return;
        const view = forDrawing(conn);
        applyCommonBoxStyles(node, view);
        def.renderDom(node, view, { context: 'canvas', elIndex: elements.indexOf(conn) });
    });
}

/** A connector dragged away from its shapes: its ends come loose (unless they moved with it). */
function detachMovedConnector(el, elements) {
    const moved = new Set(getSelectedElementIndices().map(i => elements[i]).filter(Boolean));
    for (const key of ['from', 'to']) {
        const end = parseEnd(el[key]);
        const target = end && findTarget(elements, end, el);
        if (end && !(target && moved.has(target.el))) delete el[key];
    }
}

export function renderInteractiveElements(container, elements) {
    const selectedSet = new Set(getSelectedElementIndices());
    // Canvas units per screen pixel, so UI marks (step badges) keep their size.
    const rect = container.getBoundingClientRect();
    container.style.setProperty('--ui-unit', String((container.offsetWidth || 1) / (rect.width || 1)));
    const renderedItems = [];
    const scope = stepScope(); // the step view's (editor/stepView.js)

    elements.forEach((el, elIndex) => {
        const def = ElementRegistry.get(el.type);
        const domEl = document.createElement('div');
        domEl.className = `canvas-element ${def ? def.className : 'element-shape'}`;
        domEl.dataset.elementId = String(el.id);
        if (selectedSet.has(elIndex)) {
            domEl.classList.add('selected');
        }
        if (!activeGroup()) pageHook('decorateElement', el, domEl); // slides: its steps
        decorateStepView(el, domEl, scope); // faint when the step view doesn't show it
        decorateVersion(el, domEl); // what differs in the version shown; words not translated yet
        const locked = isLocked(el);
        if (locked) domEl.classList.add('locked');

        // Drawn with defaults/style filled in and colors resolved;
        // geometry edits use `el`.
        const view = forDrawing(el);
        applyCommonBoxStyles(domEl, view);

        if (def) {
            def.renderDom(domEl, view, { context: 'canvas', elIndex });
        }

        // Elements with handles (paths) are reshaped with those, not box edges.
        const boxResize = !def || def.boxResize !== false;
        if (!locked && def && typeof def.handles === 'function' && selectedSet.size === 1 && selectedSet.has(elIndex)) {
            appendHandles(container, domEl, el, def, elIndex);
        }

        // A round handle above a single selected element turns it (paths: their points).
        if (!locked && selectedSet.size === 1 && selectedSet.has(elIndex) && !domEl.classList.contains('editing-mode')) {
            const knob = document.createElement('div');
            knob.className = 'rotate-handle';
            knob.title = 'Drag to rotate (Shift: 15° steps)';
            knob.addEventListener('mousedown', (e) => startRotate(e, el, domEl, container));
            domEl.appendChild(knob);
        }

        renderedItems.push({ el, domEl, elIndex });

        domEl.onmousemove = (e) => {
            if (domEl.classList.contains('editing-mode') || !boxResize) return;
            if (locked) { domEl.style.cursor = 'default'; return; }
            updateResizeCursor(domEl, el, e);
        };

        const dragCallbacks = {
            onGeometryChanged() {
                showGlues(el); // the glues while it moves (editor/layoutEditing.js)
                refreshConnectorsLive(container, elements);
                if (el.type === 'group') {
                    // Rescale the contents live while the group is resized.
                    const frame = container.querySelector(`:scope > [data-element-id="${el.id}"] > .group-frame`);
                    const { sx, sy } = groupScale(el);
                    if (frame) frame.style.transform = `scale(${sx}, ${sy})`;
                }
                const xInput = document.getElementById('prop-x');
                const yInput = document.getElementById('prop-y');
                if (xInput) xInput.value = Math.round(el.x);
                if (yInput) yInput.value = Math.round(el.y);
            },
            onFinish(hasDragged, isResizing) {
                settleVersionGeometry(); // a version's own position / size back into it (core/versionView.js)
                hideGlues();
                // hung from the glue it was dropped on, or freed (dropped outside, resized)
                if (hasDragged) finishGlueDrag(getSelectedElementIndices().map(i => elements[i]).filter(Boolean).concat(getSelectedElementIndices().length ? [] : [el]), { resized: isResizing });
                else finishGlueDrag([]);
                // A connector moved on its own (not with its shapes) comes loose.
                if (hasDragged && !isResizing && isConnector(el)) detachMovedConnector(el, elements);
                if (hasDragged) commit({ redraw: 'all' });
                else renderPropertiesPanel();
            },
        };

        domEl.onmousedown = (e) => {
            if (domEl.classList.contains('editing-mode')) return;
            if (e.button !== 0) return;
            // An input's control (a slider's knob, a checkbox…) of a selected input works it, not the
            // element; not selected, or with Shift held, the press reaches here and moves it (style.css)
            if (!e.shiftKey && domEl.classList.contains('selected') && e.target.closest && e.target.closest('input[data-glslider], [data-glinput]')) return;
            // Locked: no dragging. The press goes on to the canvas, so a drag
            // selects with a rectangle; a click selects it (see the click handler).
            if (locked) return;
            e.stopPropagation();

            const multiToggle = e.ctrlKey || e.metaKey;
            let currentSelected = getSelectedElementIndices();

            if (multiToggle) {
                if (currentSelected.includes(elIndex)) {
                    currentSelected = currentSelected.filter(i => i !== elIndex);
                    const nextPrimary = currentSelected.length > 0 ? currentSelected[currentSelected.length - 1] : null;
                    setSelectedElementIndices(currentSelected, nextPrimary);
                } else {
                    setSelectedElementIndices([...currentSelected, elIndex], elIndex);
                }
                renderCanvas();
                renderPropertiesPanel();
                return;
            }

            if (!currentSelected.includes(elIndex)) {
                setSelectedElementIndices([elIndex], elIndex);
                renderCanvas();
                renderPropertiesPanel();
                const freshDom = activeContainer().querySelector(`:scope > [data-element-id="${el.id}"]`);
                if (!freshDom) return;
                beginGlueDrag(el); // what each moved object hangs from / is over (editor/layoutEditing.js)
                liftVersionGeometry([el]);
                startDragOrResize(freshDom, el, e, dragCallbacks, null, { allowResize: boxResize, guides: guideTargets(container, elements, [elIndex]) });
                return;
            }

            session.selectedElementIndex = elIndex;
            const groupItems = renderedItems
                .filter(item => getSelectedElementIndices().includes(item.elIndex))
                .map(item => ({ el: item.el, domEl: item.domEl }));

            beginGlueDrag(el);
            liftVersionGeometry(groupItems.map(item => item.el));
            startDragOrResize(domEl, el, e, dragCallbacks, groupItems, { allowResize: boxResize, guides: guideTargets(container, elements, getSelectedElementIndices()) });
        };

        if (el.link) domEl.appendChild(linkBadge(el)); // 🔗: a click follows it (editor/links.js)
        container.appendChild(domEl);
    });
}

// Canvas background click clears element selection so slide is active.
// While editing a group, clicking outside it leaves the group.
document.getElementById('slide-canvas').addEventListener('click', (e) => {
    const inEnteredGroup = e.target.closest('.group-entered');
    if (isEditingGroup() && !inEnteredGroup) {
        exitGroup();
        renderEditor();
        return;
    }
    // A click on a locked object selects it (it can't be dragged).
    const lockedNode = e.target.closest('.canvas-element.locked[data-element-id]');
    if (lockedNode && lockedNode.parentElement === activeContainer()) {
        const idx = activeElements().findIndex(x => String(x.id) === lockedNode.dataset.elementId);
        if (idx >= 0) {
            const additive = e.ctrlKey || e.metaKey;
            const current = getSelectedElementIndices();
            setSelectedElementIndices(additive ? [...new Set([...current, idx])] : [idx], idx);
            renderCanvas();
            renderPropertiesPanel();
        }
        return;
    }
    if (e.target.id === 'slide-canvas' || (inEnteredGroup && !e.target.closest('[data-element-id]'))) {
        setSelectedElementIndices([], null);
        setSelectedSlideIndices([session.currentSlideIndex]);
        renderCanvas();
        renderPropertiesPanel();
        pageHook('selectionChanged');
    }
});

// Clicking outside an editing text box commits it.
window.addEventListener('click', (e) => {
    const editingEl = document.querySelector('.canvas-element.editing-mode');
    // The format bar and the suggestion list belong to the editing.
    if (e.target.closest && e.target.closest('.format-bar, .cite-menu')) return;
    if (editingEl && !editingEl.contains(e.target)) {
        const el = session.selectedElementIndex !== null ? activeElements()[session.selectedElementIndex] : null;
        if (!el) return;
        // Elements with their own editing (columns, tables) commit themselves.
        const def = ElementRegistry.get(el.type);
        if (def && typeof def.commitEditing === 'function') def.commitEditing(editingEl, el);
        else saveAndExitTextEditing(editingEl, el);
    }
});
