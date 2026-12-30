// ============================================================
// ui/glHelp.js — Help on a line of the .gl file: the source view's
// right-click → ❓ Help: .query shows that directive's section of the
// format's documentation (docs/gluon-format.md, shipped with the app, so
// it works offline; ui/glDocs.js finds the section) in a panel beside the
// editor, the parameter under the cursor highlighted, with a link to the
// same section online. Links inside it go to their sections in the panel.
// ============================================================

import { pyApi } from '../core/state.js';
import { escapeHtml } from '../core/render.js';
import { elementLang } from '../core/gl/elements.js';
import { DOCS, docSection, sectionByAnchor } from './glDocs.js';

const FILE = 'gluon-format.md';
let docsText = null;

/** Opens an address in the system's browser (the app), or a new tab. */
export function openLink(url) {
    const api = pyApi();
    if (api && typeof api.open_url === 'function') return api.open_url(url);
    window.open(url, '_blank', 'noopener');
}

async function docs() {
    if (docsText !== null) return docsText;
    try {
        const res = await fetch(`docs/${FILE}`);
        docsText = res.ok ? await res.text() : '';
    } catch (e) {
        docsText = '';
    }
    return docsText;
}

function panel() {
    let p = document.getElementById('gl-help-panel');
    if (p) return p;
    p = document.createElement('aside');
    p.id = 'gl-help-panel';
    p.className = 'gl-help-panel';
    p.setAttribute('role', 'dialog');
    p.innerHTML = `
        <div class="gl-help-head">
            <span class="gl-help-title"></span>
            <button type="button" class="gl-help-close" title="Close (Esc)">✕</button>
        </div>
        <div class="gl-help-here-doc prop-hint"></div>
        <div class="gl-help-body"></div>
        <div class="gl-help-foot"><a href="#" class="gl-help-online">Read it online, with the whole format ↗</a></div>`;
    document.body.appendChild(p);
    p.querySelector('.gl-help-close').onclick = closeGlHelp;
    p.querySelector('.gl-help-body').addEventListener('click', onLink);
    return p;
}

export function closeGlHelp() {
    const p = document.getElementById('gl-help-panel');
    if (p) p.remove();
}

/** A link in the section: another section (#include) in the panel; another file or address online. */
async function onLink(e) {
    const a = e.target.closest('a[href]');
    if (!a) return;
    e.preventDefault();
    const href = a.getAttribute('href');
    if (href.startsWith('#')) {
        const s = sectionByAnchor(await docs(), href.slice(1));
        if (s) show(s, {});
        return;
    }
    openLink(/^[a-z][\w+.-]*:/i.test(href) ? href : DOCS + href);
}

function render(markdown) {
    const html = window.marked && typeof window.marked.parse === 'function'
        ? window.marked.parse(markdown, { gfm: true })
        : `<pre>${escapeHtml(markdown)}</pre>`;
    return window.DOMPurify ? window.DOMPurify.sanitize(html) : html;
}

function show(section, { param = '', paramDoc = '' }) {
    const p = panel();
    p.querySelector('.gl-help-title').textContent = section.heading;
    const here = p.querySelector('.gl-help-here-doc');
    here.textContent = paramDoc;
    here.hidden = !paramDoc;
    const body = p.querySelector('.gl-help-body');
    body.innerHTML = render(section.markdown.replace(/^#{1,6}\s+.*\n/, '')); // the title is the panel's
    body.scrollTop = 0;
    p.querySelector('.gl-help-online').onclick = (e) => { e.preventDefault(); openLink(`${DOCS}${FILE}#${section.slug}`); };
    if (param) {
        // the parameter's row of the section's tables: `where`, or `gap`, `padding`
        const row = [...body.querySelectorAll('tr')].find(tr => {
            const first = tr.querySelector('td');
            return first && [...first.querySelectorAll('code')].some(c => c.textContent.replace(/[:=].*$/, '').trim() === param);
        });
        if (row) {
            row.classList.add('gl-help-here');
            row.scrollIntoView({ block: 'center' });
        }
    }
}

/**
 * Help on directive `name` (no dot) of a line: its section of the format's documentation.
 * parent: the directive the line is under; param: the key under the cursor; instance: a component's.
 */
export async function openGlHelp({ name, parent = '', param = '', instance = false }) {
    const md = await docs();
    if (!md) {
        openLink(`${DOCS}${FILE}`);
        return;
    }
    const section = docSection(md, name, { parent, instance });
    if (!section) {
        show({ heading: `.${name}`, slug: '', markdown: `## .${name}\n\nNo section of the format's documentation is about \`.${name}\`: the whole format is online.` }, {});
        return;
    }
    const spec = !instance && param && (elementLang(name) || elementLang(parent));
    const info = spec && spec.params && spec.params[param];
    const paramDoc = info ? `${param}: ${info.label || ''}${info.doc ? ` — ${info.doc}` : ''}` : '';
    show(section, { param, paramDoc });
}
