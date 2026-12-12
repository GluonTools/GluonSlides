// Versions, step 4 (core/versionTexts.js, core/translations.js,
// editor/translations.js, export/versions.js, present/viewer.js):
// slides', sections' and pages' names and speaker notes per version
// (::lang:fr {Name} under .slide / .section / .page, hidden:yes skipping
// a slide), in the editor and the export; the viewer skipping a slide
// not in the version shown; presenting with a menu and L, the notes in
// the language shown; PDF: one per version ticked; the Translations
// table (rows, typing, only missing, CSV out and in).
import { launchBrowser, BASE_URL } from '../helpers.mjs';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
const dialogs = [];
page.on('dialog', d => { if (/PDFs made/.test(d.message())) dialogs.push(d.message()); else errors.push('dialog: ' + d.message()); d.dismiss(); });
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + x : ''}`);
const app = (fn, arg) => page.evaluate(fn, arg);

const DECK = `.project {Talk} glversion:2 width:1920 height:1080 nextid:20
.version {lang} label:Language values:en,fr

.section {Intro}
	::lang:fr {Introduction FR}

.slide {Results} id:1
	::lang:fr {Résultats}
.notes
	Start with the number.
	::lang:fr
		Commencer par le chiffre.
.text id:3 x:100 y:80 width:1200 height:120
	\\slidetitle · \\sectiontitle

.slide {English only} id:2
	::lang:fr hidden:yes
.text id:4 x:100 y:80 width:1200 height:120
	Only for English readers

.slide {End} id:5
.text id:6 x:100 y:80 width:1200 height:120
	Thanks
`;
await page.addInitScript(() => {
    window.__files = {};
    window.__printed = [];
    const ok = (o = {}) => Promise.resolve({ success: true, ...o });
    window.pywebview = { api: {
        get_recent_projects: () => ok({ projects: [] }), add_recent_project: () => ok(),
        get_inspector_settings: () => ok({ settings: null }), save_inspector_settings: () => ok(),
        save_project_data: (p, c) => { window.__files[p] = c; return ok(); },
        load_project_at: (p) => window.__files[p] ? ok({ path: p, content: window.__files[p] }) : Promise.resolve({ success: false, error: 'nf' }),
        save_text_file: (d, n, c) => { window.__files[`${d}/${n}`] = c; return ok({ path: `${d}/${n}` }); },
        load_text_file: (d, n) => window.__files[`${d}/${n}`] !== undefined ? ok({ content: window.__files[`${d}/${n}`] }) : Promise.resolve({ success: false, error: 'File not found' }),
        list_project_fonts: () => ok({ fonts: [] }), list_system_fonts: () => ok({ families: [] }),
        open_url: () => ok(), open_file_with_system: () => ok(),
        print_html_text_to_pdf: (folder, name, html) => { window.__printed.push({ name, html }); return ok({ path: `${folder}/${name}` }); },
    } };
});
const file = () => app(async () => (await import('/tests/e2e/page-api.js')).serializeProject());
const choose = async (value) => { await page.selectOption('.version-picker[data-version="lang"]', value); await page.waitForTimeout(250); };

await page.goto(`${BASE_URL}/index.html`);
await page.waitForTimeout(400);
await app(async (gl) => { window.__files['/w/talk.gl'] = gl; await (await import('/ui/project.js')).openProjectByPath('/w/talk.gl'); }, DECK);
await page.waitForTimeout(500);

// ---------- the format ----------
let gl = await file();
check('names per version read and written back as they were', gl.includes('.section {Intro}\n\t::lang:fr {Introduction FR}') && gl.includes('.slide {Results} id:1\n\t::lang:fr {Résultats}\n.notes\n\tStart with the number.\n\t::lang:fr\n\t\tCommencer par le chiffre.') && gl.includes('.slide {English only} id:2\n\t::lang:fr hidden:yes'), '');
const bad = await app(async () => {
    const m = await import('/tests/e2e/page-api.js');
    const tryParse = (t) => { try { m.parseProjectContent(t); return 'no error'; } catch (e) { return e.message; } };
    return {
        undeclared: tryParse(m.serializeProject().replace('::lang:fr {Résultats}', '::lang:de {Ergebnisse}')),
        stray: tryParse(m.serializeProject().replace('\t::lang:fr {Résultats}', '\tSome text')),
    };
});
check('…an undeclared version under a slide: an error; text under it: an error saying what goes there', /de/.test(bad.undeclared) && /only its name in other versions/.test(bad.stray), JSON.stringify(bad));

// ---------- the editor ----------
const sidebar = () => app(() => ({
    labels: [...document.querySelectorAll('.thumb-label-row span:first-child')].map(s => s.textContent),
    section: (document.querySelector('.thumb-section-name') || {}).textContent,
    skipped: [...document.querySelectorAll('.thumb-container')].map(c => c.classList.contains('version-skipped')),
    title: document.getElementById('slide-title-input').value,
    canvas: (document.querySelector('#slide-canvas [data-element-id="3"]') || {}).textContent?.trim(),
}));
let sb = await sidebar();
check('in English: the slides\' names, the section', JSON.stringify(sb.labels) === '["Results","English only","End"]' && sb.section === 'Intro' && sb.canvas === 'Results · Intro', JSON.stringify(sb));
await choose('fr');
sb = await sidebar();
check('French shown: the names in French (untranslated ones as they are), the section, \\slidetitle and \\sectiontitle', JSON.stringify(sb.labels) === '["Résultats","English only","End"]' && sb.section === 'Introduction FR' && sb.title === 'Résultats' && sb.canvas === 'Résultats · Introduction FR', JSON.stringify(sb));
check('…a slide hidden in French greyed in the list', JSON.stringify(sb.skipped) === '[false,true,false]', JSON.stringify(sb.skipped));
const notesFr = await app(() => (document.getElementById('slide-notes') || {}).value);
check('…the notes in French', notesFr === 'Commencer par le chiffre.', notesFr);
await page.fill('#slide-notes', 'Commencer par le résultat.');
await page.waitForTimeout(150);
await page.fill('#slide-section', 'Intro FR');
await page.waitForTimeout(150);
await app(async () => { const { selectSlide } = await import('/types/slides/editor/slideList.js'); }).catch(() => {});
await app(async () => { (await import('/editor-core/session.js')).session.currentSlideIndex = 2; (await import('/editor/editor.js')).renderEditor(); });
await page.waitForTimeout(200);
await page.fill('#slide-title-input', 'Fin');
await page.locator('#slide-title-input').dispatchEvent('input');
await page.waitForTimeout(200);
gl = await file();
check('typing in French: the slide\'s name, the section\'s, the notes go to French; the English kept', gl.includes('.slide {End} id:5\n\t::lang:fr {Fin}') && gl.includes('.section {Intro}\n\t::lang:fr {Intro FR}') && gl.includes('\tStart with the number.\n\t::lang:fr\n\t\tCommencer par le résultat.'), gl.split('.section')[1]);
await choose('en');
sb = await sidebar();
check('back in English: as before', JSON.stringify(sb.labels) === '["Results","English only","End"]' && sb.section === 'Intro', JSON.stringify(sb));

// ---------- the export and the viewer ----------
const html = await app(async () => (await import('/export/html.js')).getExportHtmlString({}));
check('export: the slide hidden in French tagged for English only', /<div data-glv="lang=en" class="slide[^"]*" id="slide-1"/.test(html), '');
check('…the notes per language', html.includes('"lang=fr":["Commencer par le résultat."') && html.includes('"lang=en":["Start with the number."'), '');
check('…\\slidetitle per language', html.includes('Résultats · Intro FR') && html.includes('Results · Intro'), '');
const dir = mkdtempSync(join(tmpdir(), 'gl-names-'));
writeFileSync(join(dir, 'talk.html'), html);
const viewer = await browser.newPage({ viewport: { width: 1280, height: 720 }, locale: 'en-US' });
viewer.on('pageerror', e => errors.push('viewer: ' + e.message));
await viewer.goto(pathToFileURL(join(dir, 'talk.html')).href + '?lang=fr');
await viewer.waitForTimeout(500);
const active = () => viewer.evaluate(() => document.querySelector('.slide.active').id);
await viewer.keyboard.press('ArrowRight');
await viewer.waitForTimeout(150);
check('the viewer in French: → skips the slide not in French', await active() === 'slide-2', await active());
await viewer.keyboard.press('ArrowLeft');
await viewer.waitForTimeout(150);
check('…← too', await active() === 'slide-0', await active());
await viewer.selectOption('[data-glversion-pick="lang"]', 'en');
await viewer.keyboard.press('ArrowRight');
await viewer.waitForTimeout(150);
check('…in English it is there', await active() === 'slide-1', await active());
await viewer.selectOption('[data-glversion-pick="lang"]', 'fr');
await viewer.waitForTimeout(150);
check('…switched to French while on it: moved to the next slide in French', await active() === 'slide-2', await active());
await viewer.close();

// presenting: the presenter view, a language menu, L, the notes in the language shown
const presenterHtml = await app(async () => (await import('/export/html.js')).getExportHtmlString({ mode: 'presenter', presenting: true, versionStart: { lang: 'fr' } }));
check('presenting: every language in the file, no reader\'s menu', presenterHtml.includes('data-glv="lang=en"') && !presenterHtml.includes('class="gl-versions"'), '');
writeFileSync(join(dir, 'presenter.html'), presenterHtml);
const pv = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'en-US' });
pv.on('pageerror', e => errors.push('presenter: ' + e.message));
await pv.goto(pathToFileURL(join(dir, 'presenter.html')).href);
await pv.waitForTimeout(500);
const gp = () => pv.evaluate(() => ({ lang: (document.querySelector('[data-gp-version="lang"]') || {}).value, notes: document.querySelector('.gp-notes-text').textContent, pos: document.querySelector('.gp-pos').textContent }));
let g = await gp();
check('the presenter view starts in the language shown in the editor: its menu, the notes in it, 2 slides', g.lang === 'fr' && g.notes === 'Commencer par le résultat.' && /Slide 1 \/ 2/.test(g.pos), JSON.stringify(g));
await pv.keyboard.press('l');
await pv.waitForTimeout(200);
g = await gp();
check('…L: the next language, the notes follow, 3 slides', g.lang === 'en' && g.notes === 'Start with the number.' && /Slide 1 \/ 3/.test(g.pos), JSON.stringify(g));
await pv.close();
rmSync(dir, { recursive: true, force: true });

// ---------- PDF: one per version ticked ----------
await page.click('[data-action="export-pdf"]');
await page.waitForTimeout(200);
const pdfTicks = await app(() => [...document.querySelectorAll('[data-export-value="lang"]')].map(i => `${i.value}:${i.checked}`));
check('PDF: asks which versions, the one shown ticked', JSON.stringify(pdfTicks) === '["en:true","fr:false"]', JSON.stringify(pdfTicks));
await page.check('[data-export-value="lang"][value="fr"]');
await page.click('[data-export-go="pdf"]');
await page.waitForTimeout(1500);
const printed = await app(() => window.__printed.map(p => ({ name: p.name, fr: p.html.includes('Résultats · Intro FR'), en: p.html.includes('Results · Intro'), skipped: p.html.includes('Only for English readers') })));
check('…one PDF each: talk.pdf in English, talk.fr.pdf in French (without the English-only slide)', JSON.stringify(printed) === JSON.stringify([{ name: 'talk.pdf', fr: false, en: true, skipped: true }, { name: 'talk.fr.pdf', fr: true, en: false, skipped: false }]), JSON.stringify(printed));
check('…said: the PDFs made', dialogs.length === 1 && dialogs[0].includes('talk.pdf, talk.fr.pdf'), JSON.stringify(dialogs));
const after = await app(() => document.querySelector('.version-picker[data-version="lang"]').value);
check('…the editor back in the version it showed', after === 'en', after);

// ---------- the Translations table ----------
check('a 🌐 Translations button in the sidebar (the project has languages)', await page.locator('#translations-btn').isVisible(), '');
await page.click('#translations-btn');
await page.waitForTimeout(300);
const rows = await app(() => [...document.querySelectorAll('.tr-table tbody tr')].map(r => r.querySelector('.tr-go').textContent + ' | ' + r.querySelector('.tr-base').textContent + ' | ' + r.querySelector('textarea').value));
check('the table: names, section, notes, texts; French where there is some', rows.includes('Slide 1 · Name | Results | Résultats') && rows.includes('Slide 1 · Section | Intro | Intro FR') && rows.includes('Slide 1 · Notes | Start with the number. | Commencer par le résultat.') && rows.includes('Slide 2 · Text | Only for English readers | ') && rows.includes('Slide 3 · Text | Thanks | '), JSON.stringify(rows));
const counts = await app(() => document.querySelector('.tr-counts').textContent);
await page.check('[data-tr-only]');
await page.waitForTimeout(150);
const missingRows = await app(() => [...document.querySelectorAll('.tr-table tbody tr .tr-go')].map(b => b.textContent));
check('…only what is missing (and how many)', !missingRows.includes('Slide 1 · Name') && missingRows.includes('Slide 3 · Text') && /fr: \d+ to translate/.test(counts), JSON.stringify([counts, missingRows]));
const thanks = page.locator('tr', { has: page.locator('.tr-go', { hasText: 'Slide 3 · Text' }) }).locator('textarea');
await thanks.fill('Merci');
await thanks.dispatchEvent('change');
await page.waitForTimeout(150);
gl = await file();
check('typed in the table: the French into the object', gl.includes('\tThanks\n\t::lang:fr\n\t\tMerci'), gl.split('id:6')[1]);
await page.click('[data-tr="export"]');
await page.waitForTimeout(300);
const csv = await app(() => window.__files['/w/talk-translations.csv'] || '');
check('Export CSV: next to the project, a column per language', csv.startsWith('key,where,en,fr\n') && csv.includes('e:6|content,Slide 3 · Text,Thanks,Merci') && csv.includes('s:1|title,Slide 1 · Name,Results,Résultats'), csv.split('\n').slice(0, 4).join(' / '));
const translated = csv.replace('e:4|content,Slide 2 · Text,Only for English readers,', 'e:4|content,Slide 2 · Text,Only for English readers,"Seulement, pour les anglophones"');
await page.setInputFiles('[data-tr-file]', { name: 'talk-translations.csv', mimeType: 'text/csv', buffer: Buffer.from(translated) });
await page.waitForTimeout(400);
gl = await file();
check('Import CSV: its translations written in (quotes and commas read)', gl.includes('\tOnly for English readers\n\t::lang:fr\n\t\tSeulement, pour les anglophones'), gl.split('id:4')[1]);
await page.click('[data-tr="close"]');

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
