// ============================================================
// core/registry.js — Element plugin registry.
// Validates every module against the element contract at
// registration time so a broken element fails at startup.
//
// ELEMENT CONTRACT — each element module registers:
//   lang         : its language (elements/<type>/<type>.lang.js,
//                  core/gl/elements.js): the type, what it is in a .gl
//                  file, its defaults and model rules (syncGeometry,
//                  propChanged). The registry sets type and gl from it.
//   label        : toolbar label
//   icon         : emoji/icon for the toolbar button
//   className    : base CSS class for the element wrapper
//   defaults()   : optional; a new element when it depends on the open
//                  project (else the language's: langDefaults(lang))
//   renderDom(domEl, el, ctx) : paint the element (ctx.context =
//                   'canvas' | 'thumb'; ctx.rx: the render context,
//                   core/draw.js; wire events only for canvas)
//   exportInner(el, ctx) : return inner HTML string for exports
//   properties(el, elIndex) : type-specific properties-panel HTML
//   category     : optional toolbar group ('text' | 'shapes' | 'lines' |
//                  'media' | any new id). Categories with several
//                  entries become a dropdown (editor/toolbar.js).
//   variants     : optional [{ id, label, icon, preset }] — toolbar
//                  entries for this type; preset(scale, { dark }) returns props
//                  merged over defaults() (scale = slideWidth / 1920).
//   exportStyle(el): optional extra CSS for the exported wrapper box
//   typeLabel(el): optional name for the properties panel's Object Type
//   boxResize    : optional; false disables resizing by box edges
//   boxStyle     : optional; false (or a function of the element returning false) hides the background/border fields
//   handles(el)  : optional [{ id, kind, x, y }] drawn when selected
//                  (box-local units); dragHandle(el, id, px, py, opts)
//                  moves one (parent units); removePoint(el, i) optional
//   variants[].create : 'drag' | 'points' | 'freehand' | 'box' — drawn
//                  with editor/tools.js; then fromPoints(points, variantId)
//                  gives props. For 'box', boxGuides(w, h) -> {rows, cols}
//                  optionally draws a grid in the preview.
//   variants[].pick : optional async () -> props | null — asks first (a
//                  file, a dialog); null cancels the add
//   toolbar      : optional; false hides the toolbar "add" button
//   actions      : optional { name: fn(elIndex, arg, el) }. A button in
//                  properties() HTML with data-element-action="name"
//                  (and optional data-arg="...") runs it on click.
//
// properties() HTML uses no inline handlers: a control with
// data-prop="fontSize" updates that property of the selection
// (selects on change, other inputs while typing).
//
// .gl SERIALIZATION — the language's: core/gl/glformat.js reads the
// languages directly (Node too); def.gl is their view for the rest of the
// app. An unknown type in a file is kept with its parameters as they are
// (see docs/gluon-format.md).
// ============================================================

import { glSpecOf } from './gl/elements.js';

const definitions = new Map();

// What drawing is given as ctx.rx when a caller doesn't (core/draw.js; set by core/renderContext.js).
let renderContextFor = () => null;
const withRx = (ctx, mode) => (ctx && ctx.rx ? ctx : { ...(ctx || {}), context: (ctx && ctx.context) || mode, rx: renderContextFor((ctx && ctx.context) || mode) });

// What a language's defaults({ scale, dark }) are given (set by core/state.js).
let langContext = () => ({ scale: 1, dark: false, usedVars: () => new Set() });

const REQUIRED = ['lang', 'type', 'label', 'icon', 'defaults', 'renderDom', 'exportInner', 'properties'];
// drawing only (registerDrawing): a compile, no editor
const REQUIRED_DRAWING = ['lang', 'type', 'className', 'defaults', 'renderDom', 'exportInner'];

export const ElementRegistry = {
    register(def, required = REQUIRED) {
        // An element in three parts (docs/developer.md): its language
        // (elements/<type>/<type>.lang.js: core/gl/elements.js) gives the type,
        // the .gl block, the defaults and the model's rules.
        if (def.lang) { // else: refused below
            const lang = def.lang;
            def.type = lang.type;
            def.gl = glSpecOf(lang);
            if (!def.defaults) def.defaults = () => ElementRegistry.langDefaults(lang);
            if (!def.syncGeometry && lang.syncGeometry) def.syncGeometry = lang.syncGeometry;
            if (!def.propChanged && lang.propChanged) def.propChanged = lang.propChanged;
        }
        // drawing always gets a render context (core/draw.js)
        if (typeof def.renderDom === 'function') {
            const draw = def.renderDom;
            def.renderDom = (domEl, el, ctx) => draw.call(def, domEl, el, withRx(ctx, 'canvas'));
        }
        ['exportInner', 'exportStyle', 'exportAttrs'].forEach(k => {
            if (typeof def[k] !== 'function') return;
            const fn = def[k];
            def[k] = (el, ctx) => fn.call(def, el, withRx(ctx, 'export'));
        });
        for (const key of required) {
            if (typeof def[key] === 'undefined') {
                throw new Error(`Element '${def.type || '?'}' missing required contract member: ${key}`);
            }
        }
        if (definitions.has(def.type)) {
            throw new Error(`Duplicate element type registered: '${def.type}'`);
        }
        definitions.set(def.type, def);
    },

    /**
     * An element for drawing only: its language and its drawing
     * ({ lang, ...<Type>Render }, elements/drawing.js). For a page that
     * compiles projects without the editor (compile.html); the app
     * registers the whole element (register) instead.
     */
    registerDrawing(def) {
        this.register(def, REQUIRED_DRAWING);
    },

    /**
     * A new element of language `lang` ({ type, ...lang.defaults(ctx) }): for
     * an element whose defaults() adds what depends on the open project.
     */
    langDefaults(lang) {
        return { type: lang.type, ...lang.defaults(langContext()) };
    },

    /** What drawing gets as ctx.rx: fn(context) (core/renderContext.js). */
    setRenderContext(fn) {
        renderContextFor = fn;
    },

    /** Where languages' defaults get the slide scale and dark mode from. */
    setLangContext(fn) {
        langContext = fn;
    },

    get(type) {
        return definitions.get(type) || null;
    },

    types() {
        return [...definitions.values()];
    },

    /** Runs an element action (from a data-element-action button). */
    callAction(type, action, elIndex, payload, el) {
        const def = definitions.get(type);
        if (def && def.actions && typeof def.actions[action] === 'function') {
            return def.actions[action](elIndex, payload, el);
        }
        console.warn(`Unknown element action: ${type}.${action}`);
    },
};
