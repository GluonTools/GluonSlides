// ============================================================
// ui/projectSettings.js — "⚙ Project settings", four tabs:
//
//   Presentation  author and date (for the \author / \date fields)
//   Defaults  the project's style defaults per element type
//   Styles    named styles (Title, Caption...) that elements can use
//   Colors    the theme colors (palette) offered by every color field
//   Variables values for \\var{…} and plots: files linked, values written
//   Versions  the file's versions (a language, an audience…): core/gl/versions.js
//
// Everything applies at once; every element that inherits a value
// follows (cascade: element > style > project default > built-in).
// ============================================================

import { styleLibrary } from '../core/theme.js';
import { state, pyApi, serializeProject } from '../core/state.js';
import { formatDate } from '../core/fields.js';
import {
    defaultValue, projectStyle, setProjectDefault, adoptDefaults,
    styleNames, getStyle, createStyle, setStyleValue, renameStyle, deleteStyle, styleUsage, STYLE_NAME_RE,
} from '../core/defaults.js';
import {
    palette, setPalette, paletteUsage, renamePaletteColor, removePaletteColor, COLOR_NAME_RE,
} from '../core/colors.js';
import { escapeHtml } from '../core/render.js';
import { docCan } from '../core/gl/doctypes.js';
import { markdownStyle, BROWSER_HEADINGS } from '../core/markdownStyle.js';
import { declaredVersions, undeclaredInMacros } from '../core/gl/versions.js';
import { addVersion, addValue, renameValue, moveValue, removeValue, removeVersion, setVersionLabel, blocksFor, dropFromMacro } from '../core/versionEdits.js';
import { LANGUAGES, languageName } from '../core/languages.js';
import { renderEditor } from '../editor/editor.js';
import { fontOptions, showFontLicense } from '../elements/text/text.js';
import { colorField } from './colorPicker.js';
import {
    fileValues, fileErrors, valuesOfFile, sliderValues, animationValues, allVariables, linkVarFile,
    syncVarFiles, definitionErrors, asExpression,
} from '../core/variables.js';
import { formatValue, compileFormula } from '../core/liveEngine.js';
import { flashSaveIndicator } from '../editor-core/saving.js';
import { commit as commitEdit } from '../editor-core/edits.js';

const MODAL_ID = 'project-settings-modal';
const TYPES = [
    { type: 'text', label: 'Text' },
    { type: 'shape', label: 'Shapes' },
    { type: 'path', label: 'Lines & curves' },
];

const ui = { removing: '', tab: 'defaults', styleType: 'text', style: null, message: '', files: null, ticked: new Set(), confirm: false };

const opt = (value, current, label) => `<option value="${value}" ${String(current) === value ? 'selected' : ''}>${label}</option>`;

// ---------- Fields (shared by the Defaults and Styles tabs) ----------
//
// A target says what a field edits:
//   { kind: 'default', type }        -> data-default="type.key"
//   { kind: 'style', type, name }    -> data-style-field="key"

function attrsFor(target, key) {
    return target.kind === 'default' ? { 'data-default': `${target.type}.${key}` } : { 'data-style-field': key };
}

function attrHtml(target, key) {
    return Object.entries(attrsFor(target, key)).map(([k, v]) => `${k}="${escapeHtml(v)}"`).join(' ');
}

/** The value a field shows, and whether the target sets it itself. */
function valueOf(target, key) {
    if (target.kind === 'default') {
        return { value: defaultValue(target.type, key), own: projectStyle(target.type)[key] !== undefined };
    }
    const style = getStyle(target.type, target.name) || {};
    const own = style[key] !== undefined && style[key] !== '';
    return { value: own ? style[key] : defaultValue(target.type, key), own };
}

function field(target, key, label, control) {
    const { own } = valueOf(target, key);
    const resetTitle = target.kind === 'default' ? 'Back to the built-in default' : 'Use the project default';
    const tag = own
        ? `<button type="button" class="prop-reset" data-unset="${key}" title="${resetTitle}">↺</button>`
        : (target.kind === 'style' ? '<span class="prop-default-tag" title="From the project defaults">default</span>' : '');
    return `
        <div class="prop-group">
            <label><span class="prop-label-text" title="${label}">${label}</span>${tag}</label>
            ${control}
        </div>`;
}

const color = (t, key, opts) => colorField(attrsFor(t, key), valueOf(t, key).value, opts);
const number = (t, key, attrs = '') => `<input type="number" class="prop-control" ${attrHtml(t, key)} value="${escapeHtml(valueOf(t, key).value ?? '')}" ${attrs}>`;
const select = (t, key, options) => `<select class="prop-control" ${attrHtml(t, key)}>${options.map(([v, l]) => opt(v, valueOf(t, key).value, l)).join('')}</select>`;

/** The fields for one element type (defaults or a style). */
function typeFields(t) {
    if (t.type === 'text') {
        const font = valueOf(t, 'fontFamily').value || 'sans-serif';
        return `
            ${field(t, 'fontFamily', 'Font', `
                <select class="prop-control" ${attrHtml(t, 'fontFamily')}>${fontOptions(font)}</select>
                <div class="font-license" data-family="${escapeHtml(font)}"></div>`)}
            <div class="prop-row">
                ${field(t, 'fontSize', 'Size (px)', number(t, 'fontSize', 'min="4" step="1"'))}
                ${field(t, 'fontColor', 'Color', color(t, 'fontColor', { allowNone: false }))}
            </div>
            <div class="prop-row">
                ${field(t, 'bold', 'Bold', select(t, 'bold', [['no', 'No'], ['yes', 'Yes']]))}
                ${field(t, 'italic', 'Italic', select(t, 'italic', [['no', 'No'], ['yes', 'Yes']]))}
                ${field(t, 'underline', 'Underlined', select(t, 'underline', [['no', 'No'], ['yes', 'Yes']]))}
            </div>
            <div class="prop-row">
                ${field(t, 'textAlign', 'Horizontal', select(t, 'textAlign', [['left', 'Left'], ['center', 'Center'], ['right', 'Right']]))}
                ${field(t, 'verticalAlign', 'Vertical', select(t, 'verticalAlign', [['top', 'Top'], ['center', 'Center'], ['bottom', 'Bottom']]))}
            </div>
            <div class="prop-row">
                ${field(t, 'bg', 'Background', color(t, 'bg'))}
                ${field(t, 'borderCol', 'Border', color(t, 'borderCol'))}
            </div>`;
    }
    if (t.type === 'shape') {
        return `
            <div class="prop-row">
                ${field(t, 'bg', 'Fill', color(t, 'bg'))}
                ${field(t, 'borderCol', 'Border', color(t, 'borderCol'))}
            </div>
            <div class="prop-row">
                ${field(t, 'borderWidth', 'Thickness', number(t, 'borderWidth', 'min="0" step="1"'))}
                ${field(t, 'borderStyle', 'Border style', select(t, 'borderStyle', [['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted'], ['none', 'None']]))}
            </div>`;
    }
    return `
        <div class="prop-row">
            ${field(t, 'stroke', 'Stroke', color(t, 'stroke', { allowNone: false }))}
            ${field(t, 'strokeWidth', 'Width (px)', number(t, 'strokeWidth', 'min="0.5" step="0.5"'))}
        </div>
        <div class="prop-row">
            ${field(t, 'dash', 'Line style', select(t, 'dash', [['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted']]))}
            ${field(t, 'fill', 'Fill (closed)', color(t, 'fill'))}
        </div>`;
}

// ---------- Tabs ----------

function defaultsTab() {
    return `
        <p class="prop-hint">Every element that doesn't set a property itself (or through its style) uses these. An element can override any value in the properties panel; ↺ there returns it to the default.</p>
        ${TYPES.map(({ type, label }) => `
            <div class="settings-section-title">${label}</div>
            ${typeFields({ kind: 'default', type })}`).join('')}

        ${headingsSection()}

        <div class="settings-section-title">Existing elements</div>
        <p class="prop-hint">Older projects store every value in each element, so they don't follow the defaults. This makes elements whose values are just the standard ones follow the defaults (and their style); values you changed on purpose are kept.</p>
        <button class="btn btn-secondary" data-settings-action="adopt">Use project defaults for existing elements</button>
        <div class="prop-hint settings-result">${escapeHtml(ui.message)}</div>`;
}

/** Headings in Markdown (# and ## in a text): their sizes and colour (.markdown, core/markdownStyle.js). */
function headingsSection() {
    const st = markdownStyle();
    const own = state.markdown || {};
    const reset = (k) => (own[k] !== undefined ? ` <button type="button" class="prop-reset" data-md-unset="${k}" title="Back to the default">↺</button>` : '');
    const size = (k, label) => `
        <div class="prop-group">
            <label><span class="prop-label-text">${label}</span>${reset(k)}</label>
            <input type="number" class="prop-control" min="0.1" step="0.05" data-md-field="${k}" value="${st[k] ?? ''}" placeholder="${BROWSER_HEADINGS[k]}">
        </div>`;
    return `
        <div class="settings-section-title">Headings</div>
        <p class="prop-hint">Lines starting with <code>#</code>, <code>##</code>, <code>###</code> in a text: their size, times the text's font size (empty: ${BROWSER_HEADINGS.h1}, ${BROWSER_HEADINGS.h2} and ${BROWSER_HEADINGS.h3}, as browsers draw them), and their colour.</p>
        <div class="prop-row">${size('h1', '# Heading')}${size('h2', '## Heading')}${size('h3', '### Heading')}</div>
        <div class="prop-row">
            <div class="prop-group">
                <label><span class="prop-label-text">Colour</span>${reset('color')}</label>
                ${colorField({ 'data-md-field': 'color' }, st.color || '')}
            </div>
        </div>`;
}

/** Sets (or, value null, removes) one heading setting of the project. */
function setHeading(key, value) {
    const next = { ...(state.markdown || {}) };
    if (value === null || value === '') delete next[key]; else next[key] = value;
    state.markdown = Object.keys(next).length ? next : null;
}

/** Versions tab: the file's versions (languages, audiences…), their values (the first the default). */
function versionsTab() {
    const versions = declaredVersions(state);
    // a language to pick: none chosen at first (a language shown there would look already part of the file)
    const langOptions = (skip, first = 'Choose…') => `<option value="" selected>${escapeHtml(first)}</option>`
        + LANGUAGES.filter(([c]) => !skip.includes(c)).map(([c, n]) => `<option value="${c}">${escapeHtml(n)} (${c})</option>`).join('');
    const sections = versions.map(v => {
        const rows = v.values.map((val, i) => {
            const n = blocksFor(v.name, val);
            const key = `${v.name}:${val}`;
            return `
            <div class="version-row">
                <input type="text" class="prop-control" value="${escapeHtml(val)}" data-version-value="${escapeHtml(v.name)}" data-old="${escapeHtml(val)}" spellcheck="false" title="Its name in the file (::${escapeHtml(v.name)}:${escapeHtml(val)})">
                <span class="version-row-label">${v.name === 'lang' ? escapeHtml(languageName(val)) : ''}${i === 0 ? ' <em>default</em>' : ''}</span>
                <span class="palette-usage" title="Objects with something of their own in it">${i === 0 ? '' : `${n} object${n === 1 ? '' : 's'}`}</span>
                <button type="button" class="prop-reset" data-settings-action="version-up" data-version="${escapeHtml(v.name)}" data-value="${escapeHtml(val)}" title="Up (the first is the default)"${i === 0 ? ' disabled' : ''}>↑</button>
                <button type="button" class="prop-reset${ui.removing === key ? ' danger' : ''}" data-settings-action="version-remove-value" data-version="${escapeHtml(v.name)}" data-value="${escapeHtml(val)}" title="Remove it (and what objects say for it)">${ui.removing === key ? `Remove (${n})?` : '✕'}</button>
            </div>`;
        }).join('');
        const adder = v.name === 'lang'
            ? `<select class="prop-control" data-new-value="${escapeHtml(v.name)}">${langOptions(v.values, 'A language to add…')}</select>`
            : `<input type="text" class="prop-control" data-new-value="${escapeHtml(v.name)}" placeholder="a value, e.g. expert" spellcheck="false">`;
        return `
            <div class="settings-section-title">${escapeHtml(v.label)} <code>{${escapeHtml(v.name)}}</code></div>
            <div class="prop-group"><label>Called</label><input type="text" class="prop-control" value="${escapeHtml(v.label)}" data-version-label="${escapeHtml(v.name)}" spellcheck="false"></div>
            <div class="version-rows">${rows}</div>
            <div class="prop-inline">${adder}<button class="btn btn-secondary" data-settings-action="version-add-value" data-version="${escapeHtml(v.name)}">＋ Add</button></div>
            <button class="btn btn-secondary${ui.removing === v.name ? ' btn-danger' : ''}" data-settings-action="version-remove" data-version="${escapeHtml(v.name)}">${ui.removing === v.name ? `Click again: remove ${escapeHtml(v.label)} and what ${blocksFor(v.name)} object(s) say for it` : `Remove ${escapeHtml(v.label)}`}</button>`;
    }).join('');
    const hasLang = versions.some(v => v.name === 'lang');
    return `
        <p class="prop-hint">The file in several versions: languages, or audiences (general, expert)… Each object says only what differs in a version: its words, a setting. The selectors in the toolbar choose the version shown and edited; what you type goes to it. The first value is the default.</p>
        ${undeclaredNotice()}
        ${sections}
        ${hasLang ? '<button class="btn btn-secondary" data-action="open-translations" style="width: 100%;">🌐 Translations: every text in each language…</button>' : ''}
        ${hasLang ? '' : `
        <div class="settings-section-title">＋ Languages</div>
        <div class="prop-inline">
            <label class="prop-hint">Written in</label><select class="prop-control" data-lang-base>${langOptions([])}</select>
            <label class="prop-hint">add</label><select class="prop-control" data-lang-add>${langOptions([])}</select>
            <button class="btn btn-secondary" data-settings-action="version-add-lang">＋ Language</button>
        </div>`}
        <div class="settings-section-title">＋ Another kind of version</div>
        <div class="prop-row">
            <div class="prop-group"><label>Name</label><input type="text" class="prop-control" data-new-version-name placeholder="audience" spellcheck="false" value="${escapeHtml(ui.prefill ? ui.prefill.name : '')}"></div>
            <div class="prop-group"><label>Called</label><input type="text" class="prop-control" data-new-version-label placeholder="Audience" spellcheck="false"></div>
        </div>
        <div class="prop-inline"><input type="text" class="prop-control" data-new-version-values placeholder="values, the first the default: general, expert" spellcheck="false" value="${escapeHtml(ui.prefill ? ui.prefill.values : '')}"><button class="btn btn-secondary" data-settings-action="version-add-other">＋ Add</button></div>
        <div class="prop-error">${escapeHtml(ui.message)}</div>`;
}

/**
 * Macros (this file's, an imported file's) naming versions this file
 * doesn't declare: listed with where they come from, to add the value
 * (or declare the version) or remove those blocks from the macro.
 */
function undeclaredNotice() {
    const found = undeclaredInMacros(state);
    if (!found.length) return '';
    const rows = found.map(f => {
        const v = declaredVersions(state).find(x => x.name === f.name);
        const add = f.missing === 'value'
            ? `<button class="btn btn-secondary" data-settings-action="version-add-missing" data-version="${escapeHtml(f.name)}" data-value="${escapeHtml(f.value)}">＋ Add ${escapeHtml(f.value)} to ${escapeHtml(v ? v.label : f.name)}</button>`
            : `<button class="btn btn-secondary" data-settings-action="version-prefill" data-version="${escapeHtml(f.name)}" data-value="${escapeHtml(f.value)}" title="Fills in ＋ Another kind of version below: put its default value first">＋ Declare ${escapeHtml(f.name)}…</button>`;
        const shared = f.source !== 'this file';
        return `<div class="version-undeclared-row">
            <span><strong>${escapeHtml(f.source)}</strong>, component <code>${escapeHtml(f.macro)}</code>: <code>::${escapeHtml(f.name)}:${escapeHtml(f.value)}</code></span>
            ${add}
            <button class="btn btn-secondary" data-settings-action="version-drop-macro" data-macro="${escapeHtml(f.macro)}" data-version="${escapeHtml(f.name)}" data-value="${escapeHtml(f.value)}" title="${shared ? `Changes ${escapeHtml(f.source)}, for every file that imports it` : 'Removes what the component says for it'}">Remove from the component</button>
        </div>`;
    }).join('');
    return `<div class="version-undeclared">
        <div class="settings-section-title">⚠ Used in components, not declared here</div>
        <p class="prop-hint">These components say something for versions this file doesn't have, so it never shows. Add the version here, or remove it from the component.</p>
        ${rows}
    </div>`;
}

function stylesTab() {
    const names = styleNames(ui.styleType);
    if (ui.style && !names.includes(ui.style)) ui.style = null;
    if (!ui.style && names.length) ui.style = names[0];
    const typeTabs = TYPES.map(({ type, label }) => `
        <button type="button" class="seg${type === ui.styleType ? ' active' : ''}" data-style-type="${type}">${label}</button>`).join('');
    const list = names.map(name => {
        const n = styleUsage(ui.styleType, name);
        return `<button type="button" class="style-chip${name === ui.style ? ' active' : ''}" data-pick-style="${escapeHtml(name)}">
            ${escapeHtml(name)} <span class="style-count" title="Elements using it">${n}</span></button>`;
    }).join('');
    // a style from an imported library (core/theme.js): changed in that file, not renamed or deleted here
    const fromLibrary = ui.style ? styleLibrary(state, ui.styleType, ui.style) : null;
    const locked = fromLibrary ? ' disabled' : '';
    const editor = ui.style ? `
        <div class="style-editor">
            <div class="prop-row">
                <div class="prop-group">
                    <label>Name</label>
                    <input type="text" class="prop-control" data-rename-style value="${escapeHtml(ui.style)}" spellcheck="false"${locked}>
                </div>
                <div class="prop-group style-delete">
                    <label>&nbsp;</label>
                    <button class="btn btn-secondary" data-settings-action="delete-style"${locked}>Delete</button>
                </div>
            </div>
            ${fromLibrary ? `<p class="prop-hint">From <strong>${escapeHtml(fromLibrary)}</strong> (imported): changes here are saved there, for every file that imports it.</p>` : ''}
            <p class="prop-hint">Fields tagged <em>default</em> come from the project defaults; set one to make it part of the style.</p>
            ${typeFields({ kind: 'style', type: ui.styleType, name: ui.style })}
        </div>` : `<p class="prop-hint">No ${TYPES.find(t => t.type === ui.styleType).label.toLowerCase()} styles yet.</p>`;
    return `
        <p class="prop-hint">Named looks such as <em>Title</em> or <em>Caption</em>. Pick one for an element in the properties panel (Style); changing a style updates every element using it.</p>
        <div class="seg-row">${typeTabs}</div>
        <div class="style-list">${list}</div>
        <div class="prop-inline new-style">
            <input type="text" class="prop-control" data-new-style placeholder="New style name, e.g. title" spellcheck="false">
            <button class="btn btn-secondary" data-settings-action="new-style">＋ Add style</button>
        </div>
        <div class="prop-error">${escapeHtml(ui.message)}</div>
        ${editor}`;
}

function colorsTab() {
    const rows = palette().map((p, i) => {
        const n = paletteUsage(p.name);
        return `
            <div class="palette-row" data-index="${i}">
                <input type="color" value="${escapeHtml(p.color)}" data-palette-color title="Change the color">
                <input type="text" class="prop-control" value="${escapeHtml(p.name)}" data-palette-name spellcheck="false">
                <span class="palette-usage" title="Color properties using it">${n ? `${n} use${n === 1 ? '' : 's'}` : 'unused'}</span>
                <button type="button" class="prop-reset" data-palette-remove title="Remove (its uses keep the color)">✕</button>
            </div>`;
    }).join('');
    return `
        <p class="prop-hint">Theme colors are offered first by every color field. Elements refer to them by name (<code>@accent</code>), so changing a color here updates everything that uses it. Opacity is chosen per use, in the color field.</p>
        <div class="palette-list">${rows}</div>
        <button class="btn btn-secondary" data-settings-action="add-color">＋ Add color</button>
        <div class="prop-error">${escapeHtml(ui.message)}</div>`;
}

const VAR_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*$/; // dotted: a record's field (res.adam)

/** Variables tab: files of values, values written here, and every variable with where it comes from. */
// ---------- Files: what data/ and figures/ hold that nothing uses ----------

function projectText() {
    let text = '';
    try { text += serializeProject(); } catch (e) { /* the rest still tells */ }
    try { text += JSON.stringify(state.macros || {}) + JSON.stringify(state.varFiles || []); } catch (e) { /* idem */ }
    return text;
}

function loadUnusedFiles() {
    const api = pyApi();
    if (!api || typeof api.unused_project_files !== 'function') { ui.files = { error: 'Needs the app (not a browser).' }; return; }
    if (!state.projectFolder) { ui.files = { error: 'Save the project first: it has no folder yet.' }; return; }
    ui.files = { loading: true };
    api.unused_project_files(state.projectFolder, projectText()).then(res => {
        ui.files = res && res.success ? { list: res.files || [] } : { error: (res && res.error) || 'Could not look.' };
        ui.ticked = new Set((ui.files.list || []).map(f => f.path));
        ui.confirm = false;
        if (ui.tab === 'files') render();
    });
}

const size = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`);

function filesTab() {
    if (!ui.files) loadUnusedFiles();
    const f = ui.files || { loading: true };
    const head = '<p class="prop-hint">Files in the project\'s <code>data/</code> and <code>figures/</code> folders that nothing in the project names any more (a figure replaced, a CSV linked twice before). Nothing is deleted unless you ask. <b>🗂 Project files</b> in the sidebar shows every file, what uses it and duplicates (to merge).</p>';
    if (f.loading) return `${head}<p class="prop-hint">Looking…</p>`;
    if (f.error) return `${head}<p class="prop-error">${escapeHtml(f.error)}</p>`;
    if (!f.list.length) return `${head}<p>✓ Every file there is used.</p><button type="button" class="btn btn-secondary" data-settings-action="files-refresh">↻ Look again</button>`;
    const total = f.list.filter(x => ui.ticked.has(x.path)).reduce((a, x) => a + x.size, 0);
    return `${head}
        <div class="unused-files">${f.list.map(x => `<label class="prop-check"><input type="checkbox" data-unused-file="${escapeHtml(x.path)}" ${ui.ticked.has(x.path) ? 'checked' : ''}> <code>${escapeHtml(x.path)}</code> <span class="prop-hint">${size(x.size)}</span></label>`).join('')}</div>
        <div class="arrange-row" style="margin-top:8px;">
            <button type="button" class="btn ${ui.confirm ? 'btn-danger' : 'btn-secondary'}" data-settings-action="files-delete" ${ui.ticked.size ? '' : 'disabled'}>${ui.confirm ? `Click again: move ${ui.ticked.size} file${ui.ticked.size === 1 ? '' : 's'} to the trash` : `🗑 Move the ticked to the trash (${size(total)})`}</button>
            <button type="button" class="btn btn-secondary" data-settings-action="files-refresh">↻ Look again</button>
        </div>`;
}

/**
 * What a "Written here" field becomes: a number; an expression when it reads as one (its names
 * known, or operators, brackets, quotes…); plain words as a text (quoted for you: Adam -> 'Adam').
 */
function writtenValue(text) {
    const raw = String(text ?? '').trim().replace(/^=\s*/, '');
    if (raw === '') return "''";
    if (Number.isFinite(Number(raw))) return Number(raw);
    const f = compileFormula(raw, 'python');
    const vars = allVariables();
    const known = !f.error && f.names.every(n => n in vars || ['pi', 'e', 'True', 'False', 'inf', 'nan'].includes(n));
    const looksComputed = !f.error && /[-+*/%()[\]{}'",<>=]|\b(and|or|not|in|if)\b/.test(raw);
    return known || looksComputed ? raw : `'${raw.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

function variablesTab() {
    const fromFiles = fileValues();
    const errors = fileErrors();
    const sliders = sliderValues();
    const files = (state.varFiles || []).map((f, i) => {
        const values = valuesOfFile(f.file);
        const n = values === null ? '<span class="prop-hint">not read yet</span>'
            : `<span class="prop-hint">${Object.keys(values).length} value${Object.keys(values).length === 1 ? '' : 's'}: ${Object.keys(values).slice(0, 6).map(k => `<code>${escapeHtml(k)}</code>`).join(' ')}${Object.keys(values).length > 6 ? ' …' : ''}</span>`;
        return `
            <div class="var-file-row" data-var-file="${i}" data-var-file-name="${escapeHtml(f.file)}">
                <code title="${escapeHtml(f.original || '')}">${escapeHtml(f.file)}</code>
                <label class="prop-check" title="Copy the original again when it changes"><input type="checkbox" data-var-sync ${f.sync === false ? '' : 'checked'}> follow the original</label>
                <button type="button" class="prop-reset" data-settings-action="var-reload" title="Read it again">↻</button>
                <button type="button" class="prop-reset" data-settings-action="var-unlink" title="Stop using this file">✕</button>
                ${errors[f.file] ? `<div class="prop-error">${escapeHtml(errors[f.file])}</div>` : n}
            </div>`;
    }).join('');
    const all = allVariables();
    const defErrors = definitionErrors();
    const written = Object.entries(state.vars || {}).map(([name, value]) => `
        <div class="var-row" data-var-name="${escapeHtml(name)}">
            <input type="text" class="prop-control var-name" data-var-rename value="${escapeHtml(name)}" spellcheck="false" title="Its name (in text: .${escapeHtml(name)})">
            <span class="var-eq">=</span>
            <input type="text" class="prop-control var-expr" data-var-value value="${escapeHtml(asExpression(value))}" spellcheck="false" title="A value (0.05, 'Adam', [1, 2], {adam: 0.91}) or a computation (err * 100)">
            <button type="button" class="prop-reset" data-settings-action="var-remove" title="Remove">✕</button>
            <div class="var-now ${defErrors[name] ? 'prop-error' : 'prop-hint'}">${defErrors[name] ? escapeHtml(defErrors[name]) : name in all ? `= ${escapeHtml(formatValue(all[name]))}` : ''}</div>
        </div>`).join('');
    const animated = animationValues();
    const origin = (name) => (name in sliders ? 'an input' : name in animated ? 'an animation' : name in fromFiles ? 'a file' : 'written here');
    const table = Object.keys(all).sort().map(name => `<tr><td><code>${escapeHtml(name)}</code></td><td>${escapeHtml(formatValue(all[name]))}</td><td>${name in sliders || name in animated ? `<button type="button" class="link-btn" data-settings-action="var-goto" data-var="${escapeHtml(name)}" title="Show it">${origin(name)}</button>` : origin(name)}</td></tr>`).join('');
    return `
        <p class="prop-hint">Values that text shows with <code>.name</code> (or <code>.name[%.2f]</code>; <code>\\var{name}</code> works too) and that formulas and plots use by their name. An input (a slider, a checkbox, a box, a choice) or an animation sets one too; a file's values win over values written here, an input's over all.</p>
        <div class="settings-section-title">From files</div>
        <p class="prop-hint">A JSON object (<code>{"err": 0.012, "fit": {"a": 2}}</code> gives <code>err</code> and <code>fit.a</code>) or a CSV: <code>name,value</code> rows, or a header row of names and a row of values (the last row, for a log your script appends to). The file is copied into <code>data/</code> and follows the original when your script rewrites it.</p>
        <div class="var-files">${files || '<p class="prop-hint"><em>No file yet.</em></p>'}</div>
        <button class="btn btn-secondary" data-settings-action="var-link">＋ Link a JSON or CSV file…</button>
        <div class="settings-section-title">Written here</div>
        <p class="prop-hint">In the file: <code>.alpha = 0.05</code>, <code>.method = 'Adam'</code>, <code>.res = {adam: 0.91, sgd: 0.85}</code>, or a computation: <code>.err_pct = err * 100</code>, recomputed whenever what it uses changes (a slider, a file).</p>
        <div class="var-list">${written || '<p class="prop-hint"><em>None.</em></p>'}</div>
        <button class="btn btn-secondary" data-settings-action="var-add">＋ Add a variable</button>
        <div class="prop-error">${escapeHtml(ui.message)}</div>
        <div class="settings-section-title">All variables</div>
        ${table ? `<table class="var-table"><thead><tr><th>Name</th><th>Value</th><th>From</th></tr></thead><tbody>${table}</tbody></table>` : '<p class="prop-hint"><em>No variables yet.</em></p>'}`;
}

function datePreview(date) {
    return date
        ? `Shows as: <strong>${escapeHtml(formatDate(date))}</strong>`
        : '<code>today</code> always shows the current day; a date like 2026-03-14 is written out in full.';
}

/** Presentation tab: header values shown by the \author and \date fields. */
function presentationTab() {
    const date = state.date || '';
    return `
        <p class="prop-hint">Shown wherever a text box uses the field: <code>\\presentationtitle</code>, <code>\\author</code>, <code>\\date</code>
            (also <code>\\slidenumber</code>, <code>\\totalslides</code>, <code>\\slidetitle</code>, <code>\\sectiontitle</code>, <code>\\tableofcontents</code>).
            Fields ▾ in the toolbar adds them; typing <code>\\</code> in a text box suggests them.</p>
        <div class="prop-group">
            <label>Title</label>
            <input type="text" class="prop-control prop-readonly" disabled value="${escapeHtml(state.projectName || '')}" title="The project's name">
        </div>
        <div class="prop-group">
            <label for="project-author">Author</label>
            <input type="text" id="project-author" class="prop-control" data-project-field="author" value="${escapeHtml(state.author || '')}" placeholder="e.g. Ada Lovelace, University of London">
        </div>
        <div class="prop-group">
            <label for="project-date">Date</label>
            <div class="prop-inline">
                <input type="text" id="project-date" class="prop-control" data-project-field="date" value="${escapeHtml(date)}" placeholder="today, 2026-03-14, or any text">
                <button class="btn btn-secondary" data-settings-action="date-today" title="Always the current day">Today</button>
            </div>
            <p class="prop-hint" data-date-preview>${datePreview(date)}</p>
        </div>
        <div class="prop-group">
            <label for="project-equations">Display equations ($$…$$)</label>
            <select id="project-equations" class="prop-control" data-project-field="equations">
                <option value="center"${state.equations !== 'text' ? ' selected' : ''}>Centred, as in LaTeX</option>
                <option value="text"${state.equations === 'text' ? ' selected' : ''}>Aligned with the text (left in a left-aligned box)</option>
            </select>
        </div>${docCan(state.docType, 'footer') ? `
        <div class="prop-group">
            <label class="prop-check"><input type="checkbox" id="project-powered-by" data-project-check="poweredBy"${state.poweredBy ? ' checked' : ''}> Powered by GluonSlides under the exported page</label>
            <p class="prop-hint">Small, at the very end, linked to the GluonSlides project.</p>
        </div>` : ''}`;
}

function bodyHtml() {
    const tabs = [['presentation', 'Presentation'], ['defaults', 'Defaults'], ['styles', 'Styles'], ['colors', 'Colors'], ['variables', 'Variables'], ['versions', 'Versions'], ['files', 'Files']].map(([id, label]) => `
        <button type="button" class="settings-tab${ui.tab === id ? ' active' : ''}" data-tab="${id}">${label}</button>`).join('');
    const content = ui.tab === 'versions' ? versionsTab() : ui.tab === 'styles' ? stylesTab() : ui.tab === 'colors' ? colorsTab() : ui.tab === 'variables' ? variablesTab() : ui.tab === 'files' ? filesTab()
        : ui.tab === 'presentation' ? presentationTab() : defaultsTab();
    return `
        <h2>Project settings</h2>
        <div class="settings-tabs">${tabs}</div>
        <div class="settings-content">${content}</div>
        <div class="modal-actions">
            <button class="btn btn-primary" data-settings-action="close">Done</button>
        </div>`;
}

// ---------- Behaviour ----------

function modal() {
    let el = document.getElementById(MODAL_ID);
    if (!el) {
        el = document.createElement('div');
        el.id = MODAL_ID;
        el.className = 'modal-backdrop';
        el.innerHTML = '<div class="modal project-settings"></div>';
        document.body.appendChild(el);
        wire(el);
    }
    return el;
}

function render() {
    const m = modal();
    const box = m.querySelector('.project-settings');
    const scroll = box.querySelector('.settings-content')?.scrollTop || 0;
    box.innerHTML = bodyHtml();
    const content = box.querySelector('.settings-content');
    if (content) content.scrollTop = scroll;
    box.querySelectorAll('.font-license').forEach(b => showFontLicense(b.dataset.family, b));
    ui.message = '';
}

/** Applies a change to the project and redraws the slides. */
function commit({ redrawDialog = true } = {}) {
    commitEdit({ redraw: 'all' });
    if (redrawDialog) render();
}

function setField(target, value) {
    if (target.dataset.default) {
        const [type, key] = target.dataset.default.split('.');
        setProjectDefault(type, key, value);
    } else if (target.dataset.styleField && ui.style) {
        setStyleValue(ui.styleType, ui.style, target.dataset.styleField, value);
    }
}

function addResetButton(control) {
    const label = control.closest('.prop-group')?.querySelector('label');
    if (!label || label.querySelector('[data-unset]')) return;
    label.querySelector('.prop-default-tag')?.remove();
    const key = control.dataset.default ? control.dataset.default.split('.')[1] : control.dataset.styleField;
    label.insertAdjacentHTML('beforeend', ` <button type="button" class="prop-reset" data-unset="${key}" title="Reset">↺</button>`);
}

function wire(m) {
    const onChange = (e) => {
        // Files: a file ticked or not for deleting
        if (e.target.matches('[data-unused-file]')) {
            if (e.type !== 'change') return;
            if (e.target.checked) ui.ticked.add(e.target.dataset.unusedFile); else ui.ticked.delete(e.target.dataset.unusedFile);
            ui.confirm = false;
            render();
            return;
        }
        // Presentation tab: author / date. Never redrawn while typing or on
        // blur (a redraw would replace the button being clicked, e.g. Today).
        const check = e.target.closest('[data-project-check]');
        if (check) {
            if (e.type !== 'change') return;
            state[check.dataset.projectCheck] = check.checked;
            commit({ redrawDialog: false });
            return;
        }
        const field = e.target.closest('[data-project-field]');
        if (field) {
            if (e.type !== 'input') return;
            state[field.dataset.projectField] = field.value.trim();
            if (field.dataset.projectField === 'equations') document.documentElement.dataset.equations = state.equations;
            commit({ redrawDialog: false });
            const preview = m.querySelector('[data-date-preview]');
            if (preview && field.dataset.projectField === 'date') preview.innerHTML = datePreview(state.date);
            return;
        }
        // Versions tab: a value renamed, a version's label
        const vval = e.target.closest('[data-version-value]');
        if (vval) {
            if (e.type !== 'change') return;
            ui.message = renameValue(vval.dataset.versionValue, vval.dataset.old, vval.value.trim());
            commit();
            return;
        }
        const vlabel = e.target.closest('[data-version-label]');
        if (vlabel) {
            if (e.type !== 'change') return;
            setVersionLabel(vlabel.dataset.versionLabel, vlabel.value);
            commit();
            return;
        }
        // Defaults tab: the headings
        const md = e.target.closest('[data-md-field]');
        if (md) {
            const key = md.dataset.mdField;
            if (key === 'color') {
                if (e.type !== 'change') return;
                setHeading('color', md.value || null);
                commit();
                return;
            }
            if (e.type !== 'input') return;
            const n = Number(md.value);
            if (md.value !== '' && !(n > 0)) return;
            setHeading(key, md.value === '' ? null : n);
            commit({ redrawDialog: false });
            return;
        }
        const target = e.target.closest('[data-default], [data-style-field]');
        if (target) {
            const isChoice = target.tagName === 'SELECT' || target.classList.contains('color-field');
            if (e.type !== (isChoice ? 'change' : 'input')) return;
            let value = target.value;
            if (target.type === 'number') {
                if (value === '' || !Number.isFinite(Number(value))) return;
                value = Number(value);
            }
            setField(target, value);
            // Selects/colors redraw the dialog; typed values only gain their ↺
            // (a redraw would replace buttons under the mouse, e.g. Done).
            commit({ redrawDialog: isChoice });
            if (!isChoice) addResetButton(target);
            return;
        }
        // Colors tab: a palette color changed (live) or renamed (on change).
        const row = e.target.closest('.palette-row');
        if (row) {
            const i = Number(row.dataset.index);
            const entries = palette().map(p => ({ ...p }));
            if (e.target.matches('[data-palette-color]') && e.type === 'input') {
                entries[i].color = e.target.value;
                setPalette(entries);
                commit({ redrawDialog: false });
            }
            if (e.target.matches('[data-palette-name]') && e.type === 'change') {
                const name = e.target.value.trim();
                if (name === entries[i].name) return;
                if (!COLOR_NAME_RE.test(name) || entries.some(p => p.name === name)) {
                    ui.message = 'Color names use letters, digits, - or _ and must be unique.';
                } else {
                    renamePaletteColor(entries[i].name, name);
                }
                commit();
            }
            return;
        }
        // Variables tab
        const varRow = e.target.closest('[data-var-name]');
        if (varRow && e.type === 'change') {
            const name = varRow.dataset.varName;
            if (e.target.matches('[data-var-value]')) {
                state.vars[name] = writtenValue(e.target.value);
            } else if (e.target.matches('[data-var-rename]')) {
                const next = e.target.value.trim();
                if (next !== name) {
                    if (!VAR_NAME_RE.test(next) || next in state.vars) ui.message = 'Variable names use letters, digits and _ (not starting with a digit), and must be unique.';
                    else state.vars = Object.fromEntries(Object.entries(state.vars).map(([k, v]) => [k === name ? next : k, v]));
                }
            }
            commit();
            return;
        }
        const varFile = e.target.closest('[data-var-file]');
        if (varFile && e.target.matches('[data-var-sync]') && e.type === 'change') {
            state.varFiles[Number(varFile.dataset.varFile)].sync = e.target.checked;
            commit();
            return;
        }
        if (e.target.matches('[data-rename-style]') && e.type === 'change') {
            const name = e.target.value.trim();
            if (name !== ui.style) {
                if (renameStyle(ui.styleType, ui.style, name)) ui.style = name;
                else ui.message = 'Style names use letters, digits, - or _ and must be unique.';
                commit();
            }
        }
    };
    m.addEventListener('input', onChange);
    m.addEventListener('change', onChange);

    m.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && e.target.matches('[data-new-style]')) {
            e.preventDefault();
            m.querySelector('[data-settings-action="new-style"]').click();
        }
    });

    m.addEventListener('click', (e) => {
        const tab = e.target.closest('[data-tab]');
        if (tab) {
            ui.tab = tab.dataset.tab;
            render();
            return;
        }
        const segment = e.target.closest('[data-style-type]');
        if (segment) {
            ui.styleType = segment.dataset.styleType;
            ui.style = null;
            render();
            return;
        }
        const pick = e.target.closest('[data-pick-style]');
        if (pick) {
            ui.style = pick.dataset.pickStyle;
            render();
            return;
        }
        const mdUnset = e.target.closest('[data-md-unset]');
        if (mdUnset) {
            setHeading(mdUnset.dataset.mdUnset, null);
            commit();
            return;
        }
        const unset = e.target.closest('[data-unset]');
        if (unset) {
            const key = unset.dataset.unset;
            if (ui.tab === 'styles' && ui.style) setStyleValue(ui.styleType, ui.style, key, null);
            else {
                const control = unset.closest('.prop-group').querySelector('[data-default]');
                setProjectDefault(control.dataset.default.split('.')[0], key, null);
            }
            commit();
            return;
        }
        const lic = e.target.closest('[data-element-action="openFontLicense"]');
        if (lic) {
            const api = pyApi();
            if (api) api.open_url(lic.dataset.arg);
            return;
        }
        const remove = e.target.closest('[data-palette-remove]');
        if (remove) {
            const i = Number(remove.closest('.palette-row').dataset.index);
            removePaletteColor(palette()[i].name);
            commit();
            return;
        }
        const action = e.target.closest('[data-settings-action]');
        if (!action) {
            if (e.target === m) close(); // click on the backdrop
            return;
        }
        switch (action.dataset.settingsAction) {
        case 'close':
            close();
            break;
        case 'date-today':
            state.date = 'today';
            commit();
            break;
        case 'adopt': {
            const n = adoptDefaults();
            ui.message = n
                ? `${n} stored value${n === 1 ? '' : 's'} removed: those elements now follow the defaults.`
                : 'Nothing to change: elements already follow the defaults (or use their own values).';
            flashSaveIndicator('Elements follow the project defaults ✓');
            commit();
            break;
        }
        case 'new-style': {
            const input = m.querySelector('[data-new-style]');
            const name = (input.value || '').trim();
            if (!STYLE_NAME_RE.test(name)) ui.message = 'Style names use letters, digits, - or _ (starting with a letter).';
            else if (!createStyle(ui.styleType, name)) ui.message = `A style named "${name}" already exists.`;
            else ui.style = name;
            commit();
            break;
        }
        case 'delete-style':
            deleteStyle(ui.styleType, ui.style);
            ui.style = null;
            commit();
            break;
        case 'var-goto':
            close();
            import('./goToVariable.js').then(m => m.goToVariable(action.dataset.var));
            break;
        case 'var-add': {
            state.vars = state.vars || {};
            let i = 1;
            while (`v${i}` in state.vars) i++;
            state.vars[`v${i}`] = 0;
            commit();
            break;
        }
        case 'var-remove': {
            const name = action.closest('[data-var-name]').dataset.varName;
            delete state.vars[name];
            commit();
            break;
        }
        case 'var-unlink': {
            const i = Number(action.closest('[data-var-file]').dataset.varFile);
            state.varFiles.splice(i, 1);
            commit();
            break;
        }
        case 'files-refresh':
            ui.files = null;
            render();
            break;
        case 'files-delete': {
            if (!ui.confirm) { ui.confirm = true; render(); break; }
            const paths = [...ui.ticked];
            pyApi().delete_project_files(state.projectFolder, paths).then(res => {
                const n = (res && res.deleted) ? res.deleted.length : 0;
                flashSaveIndicator(`${n} file${n === 1 ? '' : 's'} moved to the trash (🗂 Project files can restore them)${res && res.errors && res.errors.length ? ` (${res.errors.length} not: ${res.errors[0]})` : ''}`);
                ui.files = null;
                render();
            });
            break;
        }
        case 'var-reload':
            syncVarFiles({ force: true }).then(() => render());
            break;
        case 'var-link': {
            const api = pyApi();
            if (!api || typeof api.select_vars_file !== 'function') {
                ui.message = 'Linking files needs the app (not a browser).';
                render();
                break;
            }
            api.select_vars_file().then(async (picked) => {
                if (!picked || !picked.success) return;
                const res = await linkVarFile(picked.path);
                if (!res || !res.success) ui.message = (res && res.error) || 'Could not read the file.';
                else flashSaveIndicator(`${Object.keys(res.values || {}).length} variables from ${res.relative_path} ✓`);
                commit();
            });
            break;
        }
        case 'version-add-lang': {
            const base = m.querySelector('[data-lang-base]').value;
            const add = m.querySelector('[data-lang-add]').value;
            ui.message = !base || !add ? 'Choose the language the file is written in, and one to add.'
                : base === add ? 'Pick another language to add.' : addVersion('lang', 'Language', [base, add]);
            commit();
            break;
        }
        case 'version-add-missing':
            ui.message = addValue(action.dataset.version, action.dataset.value);
            commit();
            break;
        case 'version-prefill': {
            const name = action.dataset.version;
            const values = [...new Set(undeclaredInMacros(state).filter(f => f.name === name).map(f => f.value))];
            ui.prefill = { name, values: values.join(', ') };
            render();
            break;
        }
        case 'version-drop-macro':
            dropFromMacro(action.dataset.macro, action.dataset.version, action.dataset.value);
            commit();
            break;
        case 'version-add-value': {
            const name = action.dataset.version;
            const input = m.querySelector(`[data-new-value="${name}"]`);
            const value = (input.value || '').trim();
            ui.message = value ? addValue(name, value) : (name === 'lang' ? 'Choose a language to add.' : 'Type a value to add.');
            commit();
            break;
        }
        case 'version-add-other': {
            const name = (m.querySelector('[data-new-version-name]').value || '').trim();
            const label = (m.querySelector('[data-new-version-label]').value || '').trim();
            const values = (m.querySelector('[data-new-version-values]').value || '').split(',');
            ui.message = addVersion(name, label, values);
            if (!ui.message) ui.prefill = null;
            commit();
            break;
        }
        case 'version-up':
            moveValue(action.dataset.version, action.dataset.value, -1);
            commit();
            break;
        case 'version-remove-value': {
            const key = `${action.dataset.version}:${action.dataset.value}`;
            if (ui.removing !== key) { ui.removing = key; render(); break; }
            ui.removing = '';
            removeValue(action.dataset.version, action.dataset.value);
            commit();
            break;
        }
        case 'version-remove': {
            if (ui.removing !== action.dataset.version) { ui.removing = action.dataset.version; render(); break; }
            ui.removing = '';
            removeVersion(action.dataset.version);
            commit();
            break;
        }
        case 'add-color': {
            const entries = palette().map(p => ({ ...p }));
            let i = entries.length + 1;
            while (entries.some(p => p.name === `color${i}`)) i++;
            entries.push({ name: `color${i}`, color: '#888888' });
            setPalette(entries);
            commit();
            break;
        }
        default:
            break;
        }
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && m.classList.contains('show') && !document.getElementById('color-popover')) close();
    });
}

/** Opens the dialog, optionally on a tab ('presentation' | 'defaults' | 'styles' | 'colors' | 'variables' | 'files'), and a style. */
export function openProjectSettings(tab = null, { styleType = null, style = null } = {}) {
    if (typeof tab === 'string') ui.tab = tab;
    ui.files = null; // looked at again each time
    if (styleType) ui.styleType = styleType;
    if (style) ui.style = style;
    render();
    modal().classList.add('show');
}

function close() {
    modal().classList.remove('show');
}

/** Closes the dialog (a guided show, ui/tour.js). */
export function closeProjectSettings() {
    if (document.getElementById(MODAL_ID)) close();
}
