// Machine translation (core/translateText.js, editor/translations.js,
// review: marks in core/gl/versions.js, core/versionView.js,
// core/versionTexts.js): what must not be translated kept as written
// (math, commands, Markdown), a mark the model lost recovered; the
// Translations table's Translate (the download asked first, then what is
// missing translated, each marked review: in the file); editing a
// translation or accepting it (✓, right-click) takes the mark away; the
// canvas and the toolbar show what is to review. The backend's
// translator is faked here (tests/backend: the real one's pieces).
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchBrowser, BASE_URL, REPO_DIR } from '../helpers.mjs';

const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + x : ''}`);
const errors = [];

// ---------- the text made ready (Node) ----------
const tt = await import(pathToFileURL(join(REPO_DIR, 'core/translateText.js')).href);
const seg = (t) => JSON.stringify(tt.prepareText(t).segments);
check('a line\'s words a segment; math, commands, code kept as marks; a link\'s words translated alone and in the sentence',
    seg('The error $\\epsilon < 0.1$ for \\var{n} runs, see `code` and [the method](m.gl#a).') === '["the method","The error {0} for {1} runs, see {2} and {3}.","The error {0} for {1} runs, see {2} and the method."]', seg('The error $\\epsilon < 0.1$ for \\var{n} runs, see `code` and [the method](m.gl#a).'));
check('…a heading\'s # and a list\'s - kept in front, blank lines kept, lines with no words not sent',
    seg('# Results\n\n- First\n$$x^2$$') === '["Results","First"]', seg('# Results\n\n- First\n$$x^2$$'));
check('…the words inside \\textbf{…} and \\textcolor{c}{…} translated (alone, and in the sentence), their command kept',
    seg('a \\textbf{bold} and \\textcolor{.red}{red} word') === '["bold","red","a {0} and {1} word","a bold and red word"]', seg('a \\textbf{bold} and \\textcolor{.red}{red} word'));
const samples = ['# Title\n\n- **bold** item with $x$\n  1. nested \\cite{k}', 'Plain', '$$only math$$', 'Use {braces} and <b>tags</b> https://x.org/a.'];
const same = await tt.translateTexts(samples, async l => l);
check('…a model changing nothing gives every text back as it was', same.every((t, i) => t === samples[i]), JSON.stringify(same));
const lossy = await tt.translateTexts(['See \\cite{a} and **this** now'], async l => l.map(x => x.replace(/\{\d+\}/g, '').toUpperCase()));
check('…a mark the model lost: the words between the marks translated one by one, the marks kept', lossy[0] === 'SEE \\cite{a} AND **THIS** NOW', lossy[0]);
const upper = await tt.translateTexts(['the **sample space** of $x$'], async l => l.map(x => x.toUpperCase()));
check('bold words: their translation found in the sentence\'s and wrapped (the sentence\'s grammar kept)', upper[0] === 'THE **SAMPLE SPACE** OF $x$', upper[0]);
const apart = await tt.translateTexts(['the **events** here'], async l => l.map(x => ({ events: 'Événements', 'the events here': 'ici les choses', 'the {0} here': 'les {0} ici' })[x] ?? x));
check('…not found there: the words translated alone go between the marks (lower case as they were)', apart[0] === 'les **événements** ici', apart[0]);
const spaced = await tt.translateTexts(['a **bold** word'], async l => l.map(x => x.replace(/\{(\d)\}/g, ' {$1} ')));
check('…spaces the model put around a mark glued to a word taken away', spaced[0] === 'a **bold** word', spaced[0]);

const kept = (t) => JSON.stringify(tt.prepareText(t).segments);
check('variables written .name kept (.err[%.1f], .res[pick].acc); a full stop or a file name not taken for one',
    kept('Error .err[%.1f] on .res[pick].acc runs. See file.gl now.') === '["Error {0} on {1} runs. See file.gl now."]', kept('Error .err[%.1f] on .res[pick].acc runs. See file.gl now.'));
check('…$5 and $10 is money, not math', kept('Price: $5 and $10 today') === '["Price: $5 and $10 today"]', kept('Price: $5 and $10 today'));
check('…a $$ … $$, a fenced code block, a \\begin…\\end over several lines kept as written',
    kept('Intro\n$$\nE = mc^2\n$$\n```\nfor item in items:\n```\n\\begin{align}\na &= b\n\\end{align}\nEnd') === '["Intro","End"]', '');

// ---------- where words typed in a version go (Node) ----------
const R = (f) => import(pathToFileURL(join(REPO_DIR, f)).href);
await R('types/index.js'); await R('elements/lang.js');
const { parseGl, serializeGl } = await R('core/gl/glformat.js');
const { versionView } = await R('core/versionView.js');
const twoKinds = (body) => parseGl(`.project {T}\n.version {lang} label:Language values:en,fr\n.version {audience} label:Audience values:general,expert\n.slide {S} id:1\n.element.text id:3 x:100 y:80 width:1200 height:120\n${body}\n`);
let pj = twoKinds('\tThe model converges\n\t::lang:fr\n\t\tLe modèle converge\n\t::audience:expert\n\t\tExpert english');
pj._versionChoice = { lang: 'fr', audience: 'expert' };
versionView(pj.slides[0].elements[0], pj).content = 'Expert FR';
let out1 = serializeGl(pj);
check('French typed for experts: inside ::audience:expert (its English kept, the other French too)', out1.includes('\t::lang:fr\n\t\tLe modèle converge\n\t::audience:expert\n\t\tExpert english\n\t\t::lang:fr\n\t\t\tExpert FR'), out1.split('id:3')[1]);
pj = twoKinds('\tThe model converges\n\t::audience:general\n\t\tPlain words');
pj._versionChoice = { lang: 'fr' };
versionView(pj.slides[0].elements[0], pj).content = 'Mots simples';
out1 = serializeGl(pj);
check('…French typed where a block for the default audience shows its words: inside it', out1.includes('\t::audience:general\n\t\tPlain words\n\t\t::lang:fr\n\t\t\tMots simples'), out1.split('id:3')[1]);
pj = twoKinds('\tThe model converges\n\t::audience:expert\n\t\tExpert english\n\t\t::lang:fr\n\t\t\tExpert FR\n\t::lang:fr\n\t\tLe modèle converge');
pj._versionChoice = { lang: 'fr', audience: 'expert' };
check('the deeper block wins wherever it is written', versionView(pj.slides[0].elements[0], pj).content === 'Expert FR', versionView(pj.slides[0].elements[0], pj).content);
const { translationEntries } = await R('core/translations.js');
pj = parseGl('.project {T}\n.version {lang} label:Language values:en,fr\n.slide {S} id:1\n.element.table id:7 x:100 y:850 width:900 height:200\n\t| Model | Error |\n\t| A | 0.1 |\n');
const cells = translationEntries(pj).filter(e => e.key.startsWith('e:7|'));
cells[0].write('fr', 'Modèle');
check('one cell translated: the others still missing (their words copied, not translated), a number counts as done',
    JSON.stringify(cells.map(e => e.read('fr').translated)) === '[true,false,false,true]', JSON.stringify(cells.map(e => [e.key, e.read('fr').translated])));

const { removeValue, renameValue } = await R('core/versionEdits.js');
const named = () => parseGl('.project {T}\n.version {lang} label:Language values:en,fr,es\n.section {Intro}\n\t::lang:es {Introducción}\n.slide {Results} id:1\n\t::lang:es {Resultados}\n.notes\n\tHello\n\t::lang:es\n\t\tHola\n.element.text id:3 x:0 y:0 width:100 height:50\n\tHi\n\t::lang:es\n\t\tHola\n');
let pv = named();
removeValue('lang', 'es', pv);
let reopened = 'reopens';
try { parseGl(serializeGl(pv)); } catch (e) { reopened = e.message; }
check('a language removed: its slide and section names and notes go too (the file still opens)', reopened === 'reopens' && !serializeGl(pv).includes('::lang:es'), reopened);
pv = named();
renameValue('lang', 'es', 'es-MX', pv);
const renamed = serializeGl(pv);
check('…renamed: in names and notes too', renamed.includes('::lang:es-MX {Introducción}') && renamed.includes('::lang:es-MX {Resultados}') && renamed.includes('\t::lang:es-MX\n\t\tHola') && !/::lang:es\b(?!-)/.test(renamed), renamed);

// ---------- the app ----------
const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('dialog', d => { errors.push('dialog: ' + d.message()); d.dismiss(); });
const app = (fn, arg) => page.evaluate(fn, arg);

const DECK = `.project {Talk} glversion:2 width:1920 height:1080 nextid:20
.version {lang} label:Language values:en,fr

.slide {Results} id:1
.notes
	Start with the number.
.element.text id:3 x:100 y:80 width:1200 height:120
	The error $x < 1$ is **small**
.element.table id:4 x:100 y:300 width:800 height:200
	| One | Two |
	| Three | Four |
.element.columns id:5 x:100 y:600 width:1700 height:300
	.column width:60
	Method
	.column width:40
	Results

.slide {End} id:6
	::lang:fr {Fin}
.element.text id:7 x:100 y:80 width:1200 height:120
	Thanks
	::lang:fr
		Merci
`;
await page.addInitScript(() => {
    window.__files = {};
    window.__calls = [];
    window.__installed = false;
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
        import_progress: () => ok({ stage: '', done: 0, total: 0 }),
        // the translator: missing until installed; then "[fr] " in front of each text, its marks kept
        install_extra: (name) => { window.__calls.push(`install ${name}`); window.__installed = true; return ok(); },
        translate_texts: (src, dst, texts) => {
            window.__calls.push(`translate ${src}->${dst} ${texts.length}`);
            if (!window.__installed) return Promise.resolve({ success: false, needs_extra: `translate:${src}:${dst}`, extra_message: 'Download the translator?' });
            return ok({ texts: texts.map(t => `[${dst}] ${t}`) });
        },
    } };
});
const file = () => app(async () => (await import('/tests/e2e/page-api.js')).serializeProject());
const choose = async (value) => { await page.selectOption('.version-picker[data-version="lang"]', value); await page.waitForTimeout(250); };

await page.goto(`${BASE_URL}/index.html`);
await page.waitForTimeout(400);
await app(async (gl) => { window.__files['/w/talk.gl'] = gl; await (await import('/ui/project.js')).openProjectByPath('/w/talk.gl'); }, DECK);
await page.waitForTimeout(500);

// ---------- Translate in the table ----------
await app(async () => (await import('/editor/translations.js')).openTranslations());
await page.waitForTimeout(200);
check('the table: a Translate button on the French column', await page.locator('[data-tr-translate="fr"]').count() === 1, '');
await page.click('[data-tr-translate="fr"]');
await page.waitForTimeout(300);
const asked = await app(() => (document.querySelector('#extra-download-modal .extra-text') || {}).textContent);
check('…the translator missing: asked before downloading', asked === 'Download the translator?', asked);
await page.click('#extra-download-modal [data-extra="yes"]');
await page.waitForTimeout(600);
const calls = await app(() => window.__calls);
check('…downloaded (the pair asked), then what is missing translated in one go', calls[1] === 'install translate:en:fr' && /^translate en->fr \d+$/.test(calls[2]) && calls.length === 3, JSON.stringify(calls));
let gl = await file();
check('the text translated, its math and bold kept, marked to review', gl.includes('\tThe error $x < 1$ is **small**\n\t::lang:fr review:content\n\t\t[fr] The error $x < 1$ is **[fr] small**'), gl.split('id:3')[1]);
check('…the slide\'s name and its notes, marked review:yes', gl.includes('.slide {Results} id:1\n\t::lang:fr {[fr] Results} review:yes') && gl.includes('\tStart with the number.\n\t::lang:fr review:yes\n\t\t[fr] Start with the number.'), gl.split('.version')[1].slice(0, 300));
check('…the table\'s cells and the columns, each marked', /::lang:fr review:"cell:1,1 cell:1,2 cell:2,1 cell:2,2"\n\t\t\| \[fr\] One \| \[fr\] Two \|/.test(gl) && /::lang:fr review:"col:1 col:2"\n\t\t\.column\n\t\t\[fr\] Method/.test(gl), gl.split('id:4')[1]);
check('…what was translated already left as it was', gl.includes('.slide {End} id:6\n\t::lang:fr {Fin}\n') && gl.includes('\tThanks\n\t::lang:fr\n\t\tMerci'), '');
const table = await app(() => ({
    review: document.querySelectorAll('.tr-cell.review').length,
    accept: document.querySelectorAll('.tr-accept').length,
    counts: document.querySelector('.tr-counts').textContent,
}));
check('the table: the translations marked to review, a ✓ on each, counted', table.review === 9 && table.accept === 9 && table.counts === 'fr: 9 to review', JSON.stringify(table));

// typing in a cell to review: revised
const cellFor = (key) => app((k) => {
    const rows = [...document.querySelectorAll('.tr-table tbody tr')];
    const row = rows.find(r => r.querySelector('.tr-go').textContent.includes(k));
    return row ? row.dataset.trRow : null;
}, key);
const nameRow = await cellFor('Slide 1 · Name');
await page.fill(`textarea[data-tr-entry="${nameRow}"]`, 'Résultats');
await page.locator(`textarea[data-tr-entry="${nameRow}"]`).dispatchEvent('change');
await page.waitForTimeout(200);
gl = await file();
check('typing a translation to review: written, no longer marked', gl.includes('.slide {Results} id:1\n\t::lang:fr {Résultats}\n'), gl.split('.slide {Results}')[1].slice(0, 60));
const nameCell = await app((r) => { const c = document.querySelector(`textarea[data-tr-entry="${r}"]`); return { review: c.classList.contains('review'), accept: Boolean(c.parentElement.querySelector('.tr-accept')) }; }, nameRow);
check('…its cell no longer marked, its ✓ gone', !nameCell.review && !nameCell.accept, JSON.stringify(nameCell));
// ✓ on the notes
const notesRow = await cellFor('Slide 1 · Notes');
await page.click(`.tr-accept[data-tr-accept="${notesRow}"]`);
await page.waitForTimeout(200);
gl = await file();
check('✓: the translation kept as it is, no longer marked', gl.includes('\tStart with the number.\n\t::lang:fr\n\t\t[fr] Start with the number.'), gl.split('.notes')[1].slice(0, 80));
check('…the counts follow', await app(() => document.querySelector('.tr-counts').textContent) === 'fr: 7 to review', await app(() => document.querySelector('.tr-counts').textContent));
await page.check('[data-tr-only]');
await page.waitForTimeout(100);
const onlyRows = await app(() => document.querySelectorAll('.tr-table tbody tr[data-tr-row]').length);
check('Only what is missing or to review: the rows still to review', onlyRows === 7, String(onlyRows));
await page.uncheck('[data-tr-only]');
// ↻ on a row translated by hand: translated again, marked
const thanksRow = await cellFor('Slide 2 · Text');
await page.click(`.tr-again[data-tr-again="${thanksRow}"]`);
await page.waitForTimeout(400);
gl = await file();
check('↻ on a row: translated again from the default\'s words (replacing it), marked to review', gl.includes('\tThanks\n\t::lang:fr review:content\n\t\t[fr] Thanks'), gl.split('id:7')[1]);
check('…the table shows it to review', await app((r) => document.querySelector(`textarea[data-tr-entry="${r}"]`).classList.contains('review'), thanksRow), '');
await page.click(`.tr-accept[data-tr-accept="${thanksRow}"]`);
await page.waitForTimeout(150);
await page.click('[data-tr="close"]');
await page.waitForTimeout(200);

// ---------- the editor ----------
await choose('fr');
const shown = await app(() => ({
    text: document.querySelector('#slide-canvas [data-element-id="3"]').classList.contains('version-review'),
    badge: (document.querySelector('.version-review-count') || {}).textContent,
}));
check('French shown: an object to review outlined on the canvas, the toolbar counts them (objects, names, notes)', shown.text && shown.badge === '3 to review', JSON.stringify(shown));
// a cell edited in place: only that cell revised
await app(async () => {
    const { versionView, flushVersionEdits } = await import('/core/versionView.js');
    const { state } = await import('/core/state.js');
    const el = state.slides[0].elements.find(e => e.id === 4);
    versionView(el, state).rows[0][0] = 'Un';
    flushVersionEdits();
});
gl = await file();
check('a cell edited (French shown): that cell revised, the others still marked', /::lang:fr review:"cell:1,2 cell:2,1 cell:2,2"\n\t\t\| Un \| \[fr\] Two \|/.test(gl), gl.split('id:4')[1]);
// the text edited through the panel's way (the view)
await app(async () => {
    const { versionView } = await import('/core/versionView.js');
    const { state } = await import('/core/state.js');
    versionView(state.slides[0].elements.find(e => e.id === 3), state).content = 'L\'erreur $x < 1$ est **petite**';
});
gl = await file();
check('the text edited: revised', gl.includes('\t::lang:fr\n\t\tL\'erreur $x < 1$ est **petite**'), gl.split('id:3')[1]);
// right-click → Translation revised (the columns)
await app(async () => { (await import('/editor/editor.js')).renderEditor(); });
await page.waitForTimeout(150);
await page.click('#slide-canvas [data-element-id="5"]', { button: 'right' });
await page.waitForTimeout(150);
const item = page.locator('#gl-context-menu.open button', { hasText: 'Translation revised' }).first();
check('right-click on an object to review: Translation revised', await item.count() === 1, '');
if (await item.count()) await item.click();
await page.waitForTimeout(200);
gl = await file();
check('…its marks taken away (the translation kept)', /id:5[\s\S]*?::lang:fr\n\t\t\.column\n\t\t\[fr\] Method/.test(gl), gl.split('id:5')[1]);
check('…the badge follows', await app(() => (document.querySelector('.version-review-count') || {}).textContent) === '1 to review', await app(() => (document.querySelector('.version-review-count') || {}).textContent || ''));
// a column's width changed while French is shown: shared (the words stay French)
const widths = await app(async () => {
    const { versionView, flushVersionEdits } = await import('/core/versionView.js');
    const { state } = await import('/core/state.js');
    const el = state.slides[0].elements.find(e => e.id === 5);
    versionView(el, state).columns[0].width = 70;
    flushVersionEdits();
    return { own: el.columns[0].width, words: el.columns[0].content, fr: el.versions[0].body };
});
check('a column\'s width changed in French: the object\'s own (shared), its words untouched', widths.own === 70 && widths.words === 'Method' && widths.fr.includes('[fr] Method'), JSON.stringify(widths));
// the English changed after it was translated: its French marked to review
await choose('en');
await app(async () => {
    const { state } = await import('/core/state.js');
    const { commit } = await import('/editor-core/edits.js');
    const el = state.slides[1].elements.find(e => e.id === 7);
    el.content = 'Thank you';
    commit();
});
gl = await file();
check('the default\'s words changed: their translation marked to review (it says the old words)', gl.includes('\tThank you\n\t::lang:fr review:content\n\t\t[fr] Thanks'), gl.split('id:7')[1]);
await app(async () => { (await import('/editor-core/history.js')).undo(); (await import('/editor/editor.js')).renderEditor(); });
await page.waitForTimeout(150);
gl = await file();
check('…undone: as it was, and nothing marked again', gl.includes('\tThanks\n\t::lang:fr\n\t\t[fr] Thanks'), gl.split('id:7')[1]);
await choose('fr');
// the export: no review: anywhere, the French there
const html = await app(async () => (await import('/export/html.js')).getExportHtmlString({}));
check('the export: the translations in, nothing of review', html.includes('[fr] Two') && !/review/i.test(html.replace(/preview/gi, '')), '');

// ---------- Project settings: no language chosen before one is added ----------
await app(async () => {
    window.__files['/w/plain.gl'] = '.project {Plain} glversion:2 width:1920 height:1080 nextid:5\n\n.slide {One} id:1\n';
    await (await import('/ui/project.js')).openProjectByPath('/w/plain.gl');
});
await page.waitForTimeout(400);
await app(() => document.dispatchEvent(new CustomEvent('open-project-settings', { detail: { tab: 'versions' } })));
await page.waitForTimeout(300);
const picks = await app(() => ({ base: document.querySelector('[data-lang-base]')?.value, add: document.querySelector('[data-lang-add]')?.value }));
check('Project settings → Versions: no language picked at first (none looks already added)', picks.base === '' && picks.add === '', JSON.stringify(picks));
await page.click('[data-settings-action="version-add-lang"]');
await page.waitForTimeout(200);
const said = await app(async () => ({ error: document.querySelector('#project-settings-modal .prop-error')?.textContent, versions: (await import('/core/state.js')).state.versions }));
check('…＋ Language with none chosen: says to choose, adds nothing', /Choose the language/.test(said.error || '') && !(said.versions && said.versions.length), JSON.stringify(said));
await page.selectOption('[data-lang-base]', 'en');
await page.selectOption('[data-lang-add]', 'fr');
await page.click('[data-settings-action="version-add-lang"]');
await page.waitForTimeout(200);
check('…both chosen: the languages added', JSON.stringify(await app(async () => (await import('/core/state.js')).state.versions)) === '[{"name":"lang","label":"Language","values":["en","fr"]}]', '');

// ---------- macros naming versions the file doesn't declare (an imported file's) ----------
await app(async () => {
    window.__files['/w/lib.gl'] = '.define {card} width:900 height:300\n\t.element.text name:title x:0 y:0 width:900 height:120\n\t\tTitle\n\t\t::lang:de\n\t\t\tTitel\n';
    window.__files['/w/uses.gl'] = '.project {Uses} glversion:2 width:1920 height:1080 nextid:5\n.version {lang} label:Language values:en,fr\n.import {lib.gl}\n\n.slide {One} id:1\n';
    await (await import('/ui/project.js')).openProjectByPath('/w/uses.gl');
});
await page.waitForTimeout(500);
const flash = await app(() => document.querySelector('.save-indicator, #save-indicator')?.textContent || '');
check('opened: a macro of an imported file naming a language the file doesn\'t have is said', /lib\.gl uses ::lang:de/.test(flash), flash);
await app(() => document.dispatchEvent(new CustomEvent('open-project-settings', { detail: { tab: 'versions' } })));
await page.waitForTimeout(300);
const notice = await app(() => document.querySelector('.version-undeclared')?.textContent.replace(/\s+/g, ' ') || '');
check('…Project settings → Versions lists it, where it comes from', /lib\.gl, macro card: ::lang:de/.test(notice) && /Add de to Language/.test(notice) && /Remove from the macro/.test(notice), notice);
await page.click('[data-settings-action="version-add-missing"]');
await page.waitForTimeout(200);
const after = await app(async () => ({ values: (await import('/core/state.js')).state.versions[0].values, notice: Boolean(document.querySelector('.version-undeclared')) }));
check('…＋ Add de: the file has German, nothing listed any more', JSON.stringify(after.values) === '["en","fr","de"]' && !after.notice, JSON.stringify(after));
const dropped = await app(async () => {
    const { state } = await import('/core/state.js');
    const { removeValue, dropFromMacro } = await import('/core/versionEdits.js');
    const { undeclaredInMacros } = await import('/core/gl/versions.js');
    removeValue('lang', 'de', state);
    const listed = undeclaredInMacros(state).length;
    dropFromMacro('card', 'lang', 'de', state);
    return { listed, now: undeclaredInMacros(state).length, versions: state.macros.card.children[0].versions };
});
check('…German removed from the file: listed again (the library is not changed by it); Remove from the macro: gone from it', dropped.listed === 1 && dropped.now === 0 && dropped.versions === undefined, JSON.stringify(dropped));

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
