// A site in several languages (types/site/lang.js, types/site/site.js,
// types/page/export.js, export/versions.js): its menu's titles translated in the
// site's file (::lang:fr {…} under .entry / .section), an entry without a
// title of its own showing its page's translated title; built for real
// (app.py build: one file), the menu shown in the reader's language, and
// the language chosen on one page kept on the next.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchBrowser, REPO_DIR, BASE_URL, chromePath } from '../helpers.mjs';

const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + x : ''}`);
const errors = [];

const SITE = `.project {Lab notes} type:site
.version {lang} label:Language values:en,fr,es
.home {index.gl}
.section {Results}
	::lang:fr {Résultats}
	::lang:es {Resultados}
.entry {method.gl} title:"How we measured"
	::lang:fr {Comment nous avons mesuré}
	::lang:es {Cómo medimos}
.entry {results.gl}
`;
const page = (name, title, fr, es, body) => `.project {${name}} type:page width:1200
.version {lang} label:Language values:en,fr,es
.page {${title}} id:1
	::lang:fr {${fr}}
	::lang:es {${es}}
.text id:2 x:60 y:40 width:1000 height:100
	${body}
`;
const dir = mkdtempSync(join(tmpdir(), 'gl-site-lang-'));
Object.entries({
    'site.gl': SITE,
    'index.gl': page('Home', 'Welcome', 'Bienvenue', 'Bienvenida', 'Welcome, see [the method](method.gl)'),
    'method.gl': page('Method', 'The method', 'La méthode', 'El método', 'Method text'),
    'results.gl': page('Results', 'The results', 'Les résultats', 'Los resultados', 'Results text'),
}).forEach(([f, t]) => writeFileSync(join(dir, f), t));

const PYTHON = process.env.PYTHON || join(REPO_DIR, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const res = spawnSync(PYTHON, [join(REPO_DIR, 'app.py'), 'build', join(dir, 'site.gl'), '--browser', chromePath()], { encoding: 'utf-8', timeout: 240000 });
const file = join(dir, 'site.html');
check('the site built (one file)', res.status === 0 && existsSync(file), `${res.status} ${(res.stderr || '').slice(0, 300)}`);

const browser = await launchBrowser();
const view = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'en-US' });
view.on('pageerror', e => errors.push('pageerror: ' + e.message));
await view.goto(pathToFileURL(file).href);
await view.waitForTimeout(800);
const frame = () => view.frames().find(f => f !== view.mainFrame()); // the page shown (export/bundle.js: in a frame)
const menu = async () => {
    const f = frame();
    return f.evaluate(() => ({
        tabs: [...document.querySelectorAll('.gl-site-nav nav > a, .gl-site-nav nav > .gl-site-drop > .gl-site-tab')].map(n => n.textContent.replace('▾', '').trim()),
        entries: [...document.querySelectorAll('.gl-site-menu a')].map(n => n.textContent.trim()),
        lang: document.documentElement.getAttribute('lang'),
        text: (document.querySelector('[data-glid="2"]') || document.body).textContent.trim().slice(0, 40),
    }));
};
let m = await menu();
check('in English: the menu as written (an entry without a title: its page\'s)', JSON.stringify(m.tabs) === '["Results"]' && JSON.stringify(m.entries) === '["How we measured","The results"]', JSON.stringify(m));
await frame().selectOption('[data-glversion-pick="lang"]', 'fr');
await view.waitForTimeout(300);
m = await menu();
check('French chosen: the group and the entries in French (the site\'s, the page\'s title)', JSON.stringify(m.tabs) === '["Résultats"]' && JSON.stringify(m.entries) === '["Comment nous avons mesuré","Les résultats"]', JSON.stringify(m));
// to the next page through the menu: still in French
await frame().evaluate(() => document.querySelector('.gl-site-menu a').click());
await view.waitForTimeout(800);
m = await menu();
check('…another page of the file opened: in French too, its menu as well', m.lang === 'fr' && JSON.stringify(m.entries) === '["Comment nous avons mesuré","Les résultats"]', JSON.stringify(m));
await frame().selectOption('[data-glversion-pick="lang"]', 'es');
await view.waitForTimeout(300);
m = await menu();
check('Spanish: the menu in Spanish', JSON.stringify(m.tabs) === '["Resultados"]' && JSON.stringify(m.entries) === '["Cómo medimos","Los resultados"]', JSON.stringify(m));

// ---------- in the app: the site's Translations table holds its menu's titles ----------
const app = await browser.newPage({ viewport: { width: 1400, height: 900 } });
app.on('pageerror', e => errors.push('app: ' + e.message));
app.on('dialog', d => d.dismiss());
await app.addInitScript((files) => {
    window.__files = files;
    const ok = (o = {}) => Promise.resolve({ success: true, ...o });
    window.pywebview = { api: {
        get_recent_projects: () => ok({ projects: [] }), add_recent_project: () => ok(),
        get_inspector_settings: () => ok({ settings: null }), save_inspector_settings: () => ok(),
        save_project_data: (p, c) => { window.__files[p] = c; return ok(); },
        load_project_at: (p) => window.__files[p] ? ok({ path: p, content: window.__files[p] }) : Promise.resolve({ success: false, error: 'nf' }),
        load_text_file: (d, n) => window.__files[`${d}/${n}`] !== undefined ? ok({ content: window.__files[`${d}/${n}`] }) : Promise.resolve({ success: false, error: 'File not found' }),
        save_text_file: (d, n, c) => { window.__files[`${d}/${n}`] = c; return ok({ path: `${d}/${n}` }); },
        list_project_fonts: () => ok({ fonts: [] }), list_system_fonts: () => ok({ families: [] }),
        read_project_type: () => ok({ type: 'page' }),
    } };
}, { '/s/site.gl': SITE.replace('\t::lang:es {Cómo medimos}\n', '') });
await app.goto(`${BASE_URL}/index.html`);
await app.waitForTimeout(400);
await app.evaluate(async () => { await (await import('/ui/project.js')).openProjectByPath('/s/site.gl'); });
await app.waitForTimeout(600);
const btn = await app.evaluate(() => { const b = document.getElementById('translations-btn'); return b ? !b.hidden && b.offsetWidth > 0 : false; });
check('a site with languages: 🌐 Translations in its sidebar', btn, '');
await app.evaluate(async () => (await import('/editor/translations.js')).openTranslations());
await app.waitForTimeout(300);
const rows = await app.evaluate(() => [...document.querySelectorAll('.tr-table tbody tr')].map(r => [r.querySelector('.tr-go').textContent, ...[...r.querySelectorAll('textarea')].map(t => t.value)]));
check('…its rows: the group\'s name and the entries\' own titles, in each language', JSON.stringify(rows) === JSON.stringify([['Menu · Group', 'Résultats', 'Resultados'], ['Menu · method.gl', 'Comment nous avons mesuré', '']]), JSON.stringify(rows));
await app.fill('.tr-table tbody tr:nth-child(2) textarea[data-tr-lang="es"]', 'Cómo medimos');
await app.locator('.tr-table tbody tr:nth-child(2) textarea[data-tr-lang="es"]').dispatchEvent('change');
await app.waitForTimeout(200);
const saved = await app.evaluate(async () => (await import('/tests/e2e/page-api.js')).serializeProject());
check('…typed: written under its .entry line', saved.includes('.entry {method.gl} title:"How we measured"\n\t::lang:fr {Comment nous avons mesuré}\n\t::lang:es {Cómo medimos}'), saved.split('.entry')[1]);

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
