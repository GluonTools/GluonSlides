// ============================================================
// editor/inspector/contextMenu.js — The right-click menu: "Go to Gluon
// file", plus what the element's own type offers (its definition's
// `contextMenu: [{ icon, label, when(el), run(el) }]`, e.g. a picture's
// "Convert to LaTeX"). Targets are read from data-slide-id /
// data-element-id attributes that editor/editor.js puts on thumbnails
// and canvas elements.
// ============================================================

import { pageHook } from '../docEditor.js';
import { state, findElementPath } from '../../core/state.js';
import { ElementRegistry } from '../../core/registry.js';
import { openFollow, pickFollower } from '../../ui/followVariable.js';
import { glueMenuItems } from '../layoutEditing.js';

const FOLLOWED = new Set(['slider', 'checkbox', 'numberbox', 'textbox', 'choice', 'animation', 'colorkey']);
import { parseIdValue } from './glNavigation.js';
import { session, currentSlide } from '../../editor-core/session.js';

const MENU_ID = 'gl-context-menu';

/** { slideId, elementId } for a right-click, or null if not on a slide/element. */
function targetFromEvent(e) {
    const node = e.target && e.target.closest ? e.target : null;
    if (!node) return null;

    const elNode = node.closest('[data-element-id]');
    if (elNode) {
        const slide = state.slides[session.currentSlideIndex];
        if (!slide) return null;
        return { slideId: slide.id, elementId: parseIdValue(elNode.dataset.elementId) };
    }

    const slideNode = node.closest('[data-slide-id]');
    if (slideNode) {
        return { slideId: parseIdValue(slideNode.dataset.slideId), elementId: null, thumb: true };
    }

    if (node.closest('#slide-canvas')) {
        const slide = state.slides[session.currentSlideIndex];
        return slide ? { slideId: slide.id, elementId: null } : null;
    }
    return null;
}

/** The element a target names, on the slide being edited (groups included). */
function targetElement(target) {
    if (!target || target.elementId === null || target.elementId === undefined) return null;
    const slide = currentSlide();
    const path = findElementPath(slide, target.elementId);
    if (!path) return null;
    const container = path.length ? path[path.length - 1].children : slide.elements;
    return container.find(el => el.id === target.elementId) || null;
}

/** The element type's own entries that apply to `el`, then those every object has. */
function elementItems(el) {
    if (!el) return [];
    const def = ElementRegistry.get(el.type);
    const own = ((def && def.contextMenu) || []).filter(item => !item.when || item.when(el));
    const all = [...hangItems(el), { icon: 'ƒ', label: 'Follow a variable…', run: (e, at) => openFollow(e, at) }];
    if (FOLLOWED.has(el.type)) all.push({ icon: '🎯', label: 'Make something follow this…', run: (e) => pickFollower(e) });
    return [...own, ...all];
}

// more containers than this: one "Hang from…" entry opening their list (the menu stays short)
const HANG_INLINE = 3;

/** Hang from <each container> / Free it; many containers: "Hang from…", their list in a menu of its own. */
function hangItems(el) {
    const items = glueMenuItems(el);
    const hang = items.filter(i => i.icon === '⫶');
    if (hang.length <= HANG_INLINE) return items;
    const rest = items.filter(i => i.icon !== '⫶');
    const list = {
        icon: '⫶', label: `Hang from… (${hang.length} containers)`,
        // after this menu closes: the containers, scrolling when they don't fit
        run: (_el, at) => setTimeout(() => openMenu(at, [{ heading: 'Hang from' }, ...hang.map(i => ({ ...i, label: i.label.replace(/^Hang from /, '') }))], { scroll: true }), 0),
    };
    return [list, ...rest];
}

let menu = null;
const hideMenu = () => menu && menu.classList.remove('open');

/** The menu's element (made once, closed by a click elsewhere or Esc). */
function menuElement() {
    if (menu) return menu;
    menu = document.createElement('div');
    menu.id = MENU_ID;
    document.body.appendChild(menu);
    // (the path: an entry that redrew the menu, a category's list, is gone from it by now)
    document.addEventListener('click', (e) => { if (!e.composedPath().includes(menu)) hideMenu(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideMenu(); });
    return menu;
}

function menuButton({ icon = '', label, run, disabled = false, current = false, title = '' }) {
    const b = document.createElement('button');
    b.type = 'button';
    if (current) b.className = 'current';
    if (title) b.title = title;
    b.innerHTML = '<span></span><span></span>';
    b.children[0].textContent = icon;
    b.children[1].textContent = label;
    b.disabled = Boolean(disabled);
    b.addEventListener('click', () => { hideMenu(); run(); });
    return b;
}

/**
 * Opens the menu at { x, y } with entries [{ icon, label, run, disabled }]
 * ('-': a line between; { heading }: a title over the next ones). `scroll`:
 * a long list, scrolled (at most about ten entries tall).
 */
export function openMenu(at, entries, { scroll = false } = {}) {
    const m = menuElement();
    m.classList.toggle('scroll', scroll);
    m.scrollTop = 0;
    m.replaceChildren(...entries.filter(Boolean).map(item => {
        if (item === '-') { const hr = document.createElement('div'); hr.className = 'gl-menu-sep'; return hr; }
        if (item.heading) { const h = document.createElement('div'); h.className = 'gl-menu-heading'; h.textContent = item.heading; return h; }
        return menuButton(item);
    }));
    m.classList.add('open');
    if (m.offsetHeight > window.innerHeight - 8) m.classList.add('scroll'); // taller than the window: scrolled, every entry reachable
    m.style.left = `${Math.min(at.x, window.innerWidth - 205)}px`;
    const h = m.offsetHeight || 60;
    m.style.top = `${Math.max(4, Math.min(at.y, window.innerHeight - h - 4))}px`;
}

// More entries for a right-click on the canvas: fn({ el, at, event }) -> [entries] (editor/linkClipboard.js: links);
// first: above the others (editor/addHere.js: Add here); last: below them (editor/pickUnder.js: the objects under the pointer)
const extraItems = [];
const firstItems = [];
const lastItems = [];
export function addCanvasMenuItems(fn, { first = false, last = false } = {}) {
    (first ? firstItems : last ? lastItems : extraItems).push(fn);
}

/** Installs the menu; `onGoTo(target)` opens the inspector at a target. */
export function initContextMenu({ onGoTo }) {
    menuElement();
    document.addEventListener('contextmenu', (e) => {
        const target = targetFromEvent(e);
        if (!target) {
            if (!e.defaultPrevented) hideMenu();
            return;
        }
        e.preventDefault();
        const el = targetElement(target);
        const at = { x: e.clientX, y: e.clientY };
        const entries = target.thumb ? [] : firstItems.flatMap(fn => fn({ el, at, event: e }) || []);
        entries.push({ icon: '📄', label: 'Go to Gluon file', run: () => onGoTo(target) });
        elementItems(el).forEach(item => entries.push({ icon: item.icon || '', label: item.label, run: () => item.run(el, at) }));
        if (!target.thumb) [...extraItems, ...lastItems].forEach(fn => entries.push(...(fn({ el, at, event: e }) || [])));
        if (target.thumb) {
            // a slide's thumbnail: a new slide right after it
            const index = state.slides.findIndex(s => s.id === target.slideId);
            if (index >= 0) entries.push({ icon: '＋', label: 'Add a slide after this one', run: () => pageHook('addPage', index) });
        }
        openMenu(at, entries);
    });
}
