// ============================================================
// editor/formatBar.js — A small bar over the selected words while
// editing text on the canvas (text boxes, columns, table cells): bold,
// italic, underline, a text colour (the project's theme colours and a
// few others; on a second row the colour keys' colours, which the text
// then follows), a highlight, larger and smaller words, the project's text
// styles and functions, and ✕ to remove them. Markdown first: bold is
// **…** and italic *…*; what Markdown can't say uses the text commands of
// core/textCommands.js (\underline{…}, \textcolor{@accent}{…}, …), sizes
// a style on words (.style fontSize:120% {…}: relative to the box's own
// size), a text style or a function its call (.important {…}:
// core/inlineCalls.js). It is typed into the text like any edit (Ctrl+Z
// undoes it).
// ============================================================

import { palette } from '../core/colors.js';
import { escapeHtml } from '../core/render.js';
import { allVariables } from '../core/variables.js';
import { styleNames, functionNames } from '../core/defaults.js';
import { inlineCallAt } from '../core/inlineCalls.js';

const EXTRA_COLORS = ['red', 'blue', 'ForestGreen', 'orange', 'gray'];
const HIGHLIGHTS = ['yellow', 'lime!40', 'cyan!30', 'pink'];
const WRAPPERS = /^\\(textcolor|highlight|colorbox)\{[^{}]*\}\{([\s\S]*)\}$|^\\(textbf|textit|emph|underline|texttt)\{([\s\S]*)\}$|^(\*\*|__|\*|_)(?=\S)([\s\S]*\S)\5$/;
const SIZE_STEP = 1.2; // A+ and A−: 120% and 1/1.2 of the size around

/** The selection when it is one call around words (.style … {…}, .important {…}), else null. */
function wholeCall(text) {
    const t = text.trim();
    const c = t.startsWith('.') ? inlineCallAt(t, 0, () => true) : null;
    return c && c.end === t.length ? c : null;
}

/** The selection one size step larger (+1) or smaller (−1): its .style's size changed, or a new .style. */
function resized(text, dir) {
    const c = wholeCall(text);
    if (c && c.name === 'style') {
        const was = /^(\d*\.?\d+)%$/.exec(c.params.fontSize || '');
        const pct = Math.round((was ? Number(was[1]) : 100) * (dir > 0 ? SIZE_STEP : 1 / SIZE_STEP));
        const params = { ...c.params };
        if (pct === 100) delete params.fontSize; else params.fontSize = `${pct}%`;
        const rest = Object.entries(params).map(([k, v]) => ` ${k}:${/[\s{}"]/.test(v) ? `"${v.replace(/"/g, '\\"')}"` : v}`).join('');
        const lead = text.match(/^\s*/)[0];
        const trail = text.match(/\s*$/)[0];
        return rest ? `${lead}.style${rest} {${c.inner}}${trail}` : `${lead}${c.inner}${trail}`;
    }
    return wrapLines(text, `.style fontSize:${dir > 0 ? Math.round(100 * SIZE_STEP) : Math.round(100 / SIZE_STEP)}% {`);
}
// Markdown marks for the buttons that have one.
const MARKDOWN = { bold: '**', italic: '*' };

let bar = null;

/** The canvas text being edited that holds the selection, or null. */
function editableOf(node) {
    const el = node && (node.nodeType === 1 ? node : node.parentElement);
    const box = el && el.closest('[contenteditable="true"]');
    return box && box.closest('#slide-canvas') ? box : null;
}

function selection() {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || sel.isCollapsed) return null;
    const box = editableOf(sel.anchorNode);
    if (!box || editableOf(sel.focusNode) !== box) return null;
    return { sel, box, text: sel.toString() };
}

function chip(color, kind, title) {
    return `<button type="button" class="format-chip ${kind}" data-${kind}="${escapeHtml(color)}" title="${escapeHtml(title)}"><span></span></button>`;
}

function build() {
    bar = document.createElement('div');
    bar.className = 'format-bar';
    bar.setAttribute('role', 'toolbar');
    // Keep the selection in the text: nothing here takes the focus.
    bar.addEventListener('mousedown', (e) => e.preventDefault());
    bar.addEventListener('click', onClick);
    document.body.appendChild(bar);
}

/** The colour keys' colours (elements/colorkey): [{ name, keys: [{ key, color }] }]. */
function keyColours() {
    const vars = allVariables();
    return Object.keys(vars).filter(n => n.endsWith('.shown') && Array.isArray(vars[n])).map(n => n.slice(0, -6)).map(name => ({
        name,
        keys: Object.keys(vars).filter(k => k.startsWith(`${name}.`) && k !== `${name}.shown` && typeof vars[k] === 'string').map(k => ({ key: k.slice(name.length + 1), color: vars[k] })),
    })).filter(c => c.keys.length);
}

function fill() {
    const themed = palette().map(p => chip(`@${p.name}`, 'color', `${p.name} (theme colour)`));
    // a second row: the colour keys' colours, written \textcolor{.runcol.adam}{…} (they follow the key)
    const keyed = keyColours().map(c => `<span class="format-key-name">${escapeHtml(c.name)}</span>${c.keys.map(k => {
        const ref = /^[A-Za-z_]\w*$/.test(k.key) ? `.${c.name}.${k.key}` : `.${c.name}['${k.key.replace(/'/g, "\\'")}']`;
        return `<button type="button" class="format-chip color" data-color="${escapeHtml(ref)}" data-swatch="${escapeHtml(k.color)}" title="${escapeHtml(`${k.key} (${c.name}): \\textcolor{${ref}}{…}`)}"><span></span></button>`;
    }).join('')}`).join('<span class="format-sep"></span>');
    // a row: the text styles and functions, called on the words (.important {…})
    const fns = functionNames();
    const named = [...new Set([...styleNames('text'), ...fns])].map(n => `<button type="button" class="format-named" data-call="${escapeHtml(n)}" title="${escapeHtml(`${fns.includes(n) ? 'Function' : 'Text style'}: .${n} {…}`)}">${escapeHtml(n)}</button>`);
    bar.innerHTML = `
        <button type="button" data-md="bold" title="Bold: **…**"><b>B</b></button>
        <button type="button" data-md="italic" title="Italic: *…*"><i>I</i></button>
        <button type="button" data-cmd="underline" title="Underlined: \\underline{…}"><u>U</u></button>
        <span class="format-sep"></span>
        ${themed.join('')}${EXTRA_COLORS.map(c => chip(c, 'color', c)).join('')}
        <span class="format-sep"></span>
        ${HIGHLIGHTS.map(c => chip(c, 'highlight', `Highlight: ${c}`)).join('')}
        <span class="format-sep"></span>
        <button type="button" data-size="1" title="Larger: .style fontSize:120% {…}">A+</button>
        <button type="button" data-size="-1" title="Smaller: .style fontSize:83% {…}">A−</button>
        <span class="format-sep"></span>
        <button type="button" data-cmd="plain" title="Remove the formatting around the selection">✕</button>
        ${named.length ? `<span class="format-break"></span><span class="format-row-label" title="The project's text styles and functions">Aa</span>${named.join('')}` : ''}
        ${keyed ? `<span class="format-break"></span><span class="format-row-label" title="Colours of the colour keys: the text follows them">🎨</span>${keyed}` : ''}`;
    // Swatches show the colour they apply.
    import('../core/textCommands.js').then(({ textColor }) => {
        bar.querySelectorAll('.format-chip').forEach(b => {
            b.firstElementChild.style.background = b.dataset.swatch || textColor(b.dataset.color || b.dataset.highlight) || 'transparent';
        });
    });
}

function hide() {
    if (bar) bar.hidden = true;
}

function show(rect) {
    if (!bar) build();
    if (bar.hidden !== false || !bar.childElementCount) fill();
    bar.hidden = false;
    const w = bar.offsetWidth || 320;
    bar.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, rect.left + rect.width / 2 - w / 2))}px`;
    bar.style.top = `${Math.max(8, rect.top - bar.offsetHeight - 8)}px`;
}

/** Wraps each line of the selection (formatting does not cross paragraphs). */
function wrapLines(text, open, close = '}') {
    return text.split('\n').map(line => {
        if (!line.trim()) return line;
        // Spaces stay outside the marks (**word ** is not bold in Markdown).
        const [, lead, core, trail] = line.match(/^(\s*)([\s\S]*?)(\s*)$/);
        return `${lead}${open}${core}${close}${trail}`;
    }).join('\n');
}

function onClick(e) {
    const b = e.target.closest('button');
    const cur = selection();
    if (!b || !cur) return;
    let text = cur.text;
    if (b.dataset.cmd === 'plain') {
        // peel the commands and calls wrapped around the selection
        for (;;) {
            const m = WRAPPERS.exec(text.trim());
            const c = !m && wholeCall(text);
            if (m) text = m[2] ?? m[4] ?? m[6];
            else if (c) text = c.inner;
            else break;
        }
    } else if (b.dataset.size) {
        text = resized(text, Number(b.dataset.size));
    } else if (b.dataset.call) {
        text = wrapLines(text, `.${b.dataset.call} {`);
    } else if (b.dataset.md) {
        text = wrapLines(text, MARKDOWN[b.dataset.md], MARKDOWN[b.dataset.md]);
    } else if (b.dataset.cmd) {
        text = wrapLines(text, `\\${b.dataset.cmd}{`);
    } else if (b.dataset.color) {
        text = wrapLines(text, `\\textcolor{${b.dataset.color}}{`);
    } else if (b.dataset.highlight) {
        text = wrapLines(text, `\\highlight{${b.dataset.highlight}}{`);
    }
    // As typed: the text box's own undo and input handling apply.
    const range = cur.sel.getRangeAt(0).cloneRange();
    cur.box.focus({ preventScroll: true });
    cur.sel.removeAllRanges();
    cur.sel.addRange(range);
    const usedCommand = document.execCommand('insertText', false, text);
    if (!usedCommand) {
        range.deleteContents();
        const node = document.createTextNode(text);
        range.insertNode(node);
        range.setStartAfter(node);
        range.collapse(true);
        cur.sel.removeAllRanges();
        cur.sel.addRange(range);
    }
    if (!usedCommand) cur.box.dispatchEvent(new Event('input', { bubbles: true }));
    hide();
}

document.addEventListener('selectionchange', () => {
    const cur = selection();
    if (!cur || !cur.text.trim()) {
        hide();
        return;
    }
    const rect = cur.sel.getRangeAt(0).getBoundingClientRect();
    if (rect.width || rect.height) show(rect);
});
window.addEventListener('scroll', hide, true);
// Esc, or a press anywhere else: gone. Leaving the text (Esc, a click on the
// canvas, the toolbar…) redraws it, and the selection goes with no
// selectionchange: the bar would stay. Selecting words again shows it again.
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); }, true);
document.addEventListener('mousedown', (e) => { if (bar && !bar.hidden && !bar.contains(e.target)) hide(); }, true);
