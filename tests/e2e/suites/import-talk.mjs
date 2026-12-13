// "Import Talk…" on the start screen (ui/importTalk.js), with a fake
// backend: choosing the file and folder, the PDF options only for PDFs,
// building and opening the project (slides, steps, sections, notes,
// masters, macros, bibliography), the warnings list, the PDF component
// download (asked first), and errors.
import { launchBrowser, BASE_URL, OUT_DIR } from '../helpers.mjs';

const browser = await launchBrowser();
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + x : ''}`);
const errors = [];

const PROJECT = {
    title: 'A Test Talk', author: 'Ana, Bo', date: '2026', width: 1920, height: 1080,
    slides: [
        { title: 'A Test Talk', master: 'Plain', elements: [{ type: 'text', x: 100, y: 100, width: 800, height: 120, content: '**A Test Talk**', fontSize: 60 }] },
        { title: 'First', section: 'Intro', master: 'Beamer', notes: 'Say hello first.', elements: [
            { type: 'text', x: 100, y: 200, width: 800, height: 60, content: '- One', fontSize: 36 },
            { type: 'text', x: 100, y: 260, width: 800, height: 60, content: '- Two', fontSize: 36, step: 2 },
            { type: 'text', x: 100, y: 320, width: 800, height: 80, content: '$$\\R$$', fontSize: 36, step: 2 },
        ] },
        { title: 'Plain one', section: 'Intro', master: 'none', elements: [
            { type: 'text', x: 100, y: 200, width: 800, height: 200, content: '$$\\begin{aligned} a &= \\R \\notag \\\\ b &= c \\end{aligned}$$', fontSize: 36 },
        ] },
    ],
    masters: [
        { name: 'Beamer', elements: [{ type: 'shape', kind: 'rect', x: 0, y: 0, width: 1920, height: 90, bg: '#d9d9d9' }] },
        { name: 'Plain', elements: [] },
    ],
    macros: '\\newcommand{\\R}{\\mathbb{R}}\n',
    bib: '@article{smith2020, author={Smith, Jane}, title={A}, year={2020}}',
    warnings: [],
};

async function start(behaviour) {
    const page = await browser.newPage({ viewport: { width: 1300, height: 850 } });
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(([project, behaviour]) => {
        const files = {};
        window.__calls = [];
        window.__files = files;
        let attempts = 0;
        const ok = (o = {}) => Promise.resolve({ success: true, ...o });
        window.pywebview = { api: {
            select_import_file: () => ok({ path: behaviour.source }),
            get_ui_prefs: () => ok({ prefs: {}, defaultParent: behaviour.defaultParent || null }),
            set_ui_pref: () => ok(),
            ...(behaviour.sources ? { select_import_files: () => ok({ paths: behaviour.sources }) } : {}),
            select_folder: () => ok({ path: '/home/me/talks' }),
            import_progress: () => ok(window.__progress || { stage: '', done: 0, total: 0 }),
            import_talk: async (source, folder, name, options) => {
                window.__calls.push(['import', source, folder, name, options.pdfMode, options.usePdf, options.equations]);
                if (behaviour.needsEquations && options.equations) {
                    return { success: false, needs_extra: 'equations', extra_message: 'Recognising equations needs an extra component (about 220 MB).' };
                }
                if (behaviour.slow) {
                    window.__progress = { stage: 'Converting the frames', done: 2, total: 10 };
                    await new Promise(r => setTimeout(r, behaviour.slow));
                }
                attempts += 1;
                if (behaviour.error) return Promise.resolve({ success: false, error: behaviour.error });
                if (behaviour.needsExtra && attempts === 1) {
                    return Promise.resolve({ success: false, needs_extra: 'pymupdf', extra_message: 'PDF import needs an extra component (about 20 MB). Download it now?' });
                }
                const p = JSON.parse(JSON.stringify(project));
                if (behaviour.warnings) p.warnings = behaviour.warnings;
                if (behaviour.groundTruth) p.groundTruth = behaviour.groundTruth;
                if (behaviour.repeats) {
                    p.slides.push({ title: 'Repeats', elements: [
                        { type: 'text', x: 100, y: 100, width: 800, height: 60, fontSize: 30, content: '$\\nabla {\\color{blue}u} = {\\color{blue}u}_k + {\\color{blue}v}$ .style fontColor:#c00000 {one}' },
                        { type: 'text', x: 100, y: 200, width: 800, height: 60, fontSize: 30, content: '$x_{\\color{blue}k}$ .style fontColor:#c00000 {two} .style fontColor:#c00000 {three}' },
                    ] });
                    // a numbered badge on three slides, its colour changing once: a component
                    [['1', '#d81e00'], ['2', '#d81e00'], ['3', '#2563eb']].forEach(([n, bg]) => p.slides.push({ title: `Part ${n}`, elements: [
                        { type: 'shape', kind: 'ellipse', x: 20, y: 94, width: 94, height: 94, bg },
                        { type: 'text', x: 20, y: 94, width: 94, height: 94, fontSize: 36, fontColor: '#ffffff', textAlign: 'center', content: `**${n}**` },
                        { type: 'text', x: 150, y: 100, width: 600, height: 80, fontSize: 40, content: `Part ${n}` },
                    ] }));
                }
                return ok({ path: `${folder}/${name}/${name}.gl`, folder: `${folder}/${name}`, project: p });
            },
            install_extra: (name) => { window.__calls.push(['install', name]); return ok(); },
            discard_import: (folder, path) => { window.__calls.push(['discard', folder, path]); return ok(); },
            save_text_file: (folder, name, content) => { files[name] = content; return ok(); },
            load_text_file: (folder, name) => Promise.resolve(files[name] !== undefined ? { success: true, content: files[name] } : { success: false }),
            save_project_data: (path, content) => { files.__gl = content; files.__path = path; return ok(); },
            load_project_at: () => ok({ content: files.__gl }),
            load_figure_data_uri: () => ok({ data_uri: '' }),
            get_recent_projects: () => ok({ projects: [] }), add_recent_project: () => ok(),
            get_inspector_settings: () => ok({ settings: null }), save_inspector_settings: () => ok(),
            list_project_fonts: () => ok({ fonts: [] }), list_system_fonts: () => ok({ families: [] }),
            import_examples: () => ok({ examples: [
                { id: 'slidev', label: 'Slidev (slides.md)', name: 'Heat in a rod - Slidev', paths: ['/app/examples/imports/slidev/slides.md'] },
                { id: 'key-pptx-pdf', label: 'Keynote + its .pptx + its PDF (all together)', name: 'Heat in a rod - Keynote PowerPoint PDF',
                  paths: ['/app/examples/imports/deck/talk.key', '/app/examples/imports/deck/talk.pptx', '/app/examples/imports/deck/talk.pdf'] }] }),
        } };
        window.dispatchEvent(new Event('pywebviewready'));
    }, [PROJECT, behaviour]);
    await page.goto(`${BASE_URL}/index.html`);
    await page.waitForTimeout(500);
    await page.click('[data-action="import-talk"]');
    return page;
}

// ---------- A Beamer talk ----------
let page = await start({ source: '/home/me/Downloads/Natural_Gradient.zip' });
check('the dialog opens from the start screen', await page.isVisible('#import-modal.show'));
check('Import is disabled until file and folder are chosen', await page.isDisabled('#import-go'));
// each format shown with its badge (ui/formatIcons.js): the dialog's list of formats
check('the formats listed with their badges', JSON.stringify(await page.$$eval('.import-formats .format-icon', ss => ss.map(s => s.getAttribute('aria-label'))))
    === '["Beamer","Slidev","Quarkdown","PowerPoint","Keynote","PDF"]');
// the example talks: one chosen gives its files and a name
const sourceFiles = () => page.$$eval('#import-source .import-source-name', ls => ls.map(l => [l.querySelector('.format-icon')?.getAttribute('aria-label'), l.querySelector('.import-source-file').textContent]));
check('"Or try an example" lists the example talks, with their formats\' badges',
    JSON.stringify(await page.$$eval('#import-example-list [data-example]', bs => bs.map(b => [b.dataset.example, b.querySelectorAll('.format-icon').length]))) === '[["slidev",1],["key-pptx-pdf",3]]');
await page.click('[data-example="key-pptx-pdf"]');
check('…one chosen: its files (each with its badge) and its name', JSON.stringify(await sourceFiles())
    === '[["Keynote","talk.key"],["PowerPoint","talk.pptx"],["PDF","talk.pdf"]]' && await page.inputValue('#import-name') === 'Heat in a rod - Keynote PowerPoint PDF', JSON.stringify(await sourceFiles()));
check('…all three given: no tip to add more', !(await page.isVisible('#import-more-hint')));
await page.click('[data-example="slidev"]');
check('…another chosen replaces them', JSON.stringify(await sourceFiles()) === '[["Slidev","slides.md"]]'
    && await page.inputValue('#import-name') === 'Heat in a rod - Slidev' && await page.isVisible('[data-example="slidev"].active'));
await page.click('#import-source [data-remove-source="0"]');
await page.fill('#import-name', '');
await page.click('[data-action="import-choose-source"]');
check('choosing a file fills in the project name', await page.inputValue('#import-name') === 'Natural Gradient');
check('PDF options are hidden for a .zip', !(await page.isVisible('#import-pdf-options')));
await page.click('[data-action="import-choose-folder"]');
check('…and with a folder, Import is enabled', !(await page.isDisabled('#import-go')));
await page.click('#import-go');
await page.waitForTimeout(800);
const calls = await page.evaluate(() => window.__calls);
check('the backend is asked to import into <folder>/<name>', JSON.stringify(calls[0]) === JSON.stringify(['import', '/home/me/Downloads/Natural_Gradient.zip', '/home/me/talks', 'Natural Gradient', 'editable', true, false]));
check('the project opens in the editor', await page.isVisible('#editor-view.active'));
const st = await page.evaluate(async () => JSON.parse(JSON.stringify((await import('/core/state.js')).state, (k, v) => (k.startsWith('_') || k === 'undoStack' || k === 'redoStack' ? undefined : v))));
check('size, author, date from the talk', st.slideWidth === 1920 && st.slideHeight === 1080 && st.author === 'Ana, Bo' && st.date === '2026');
check('slides with sections, notes and steps', st.slides.length === 3 && st.slides[1].section === 'Intro' && st.slides[1].notes === 'Say hello first.'
    && st.slides[1].elements.map(e => e.step || 1).join(',') === '1,2,2', JSON.stringify(st.slides.map(s => s.title)));
check('empty masters dropped; slides on the first master don\'t name it; master:none kept',
    st.masters.length === 1 && st.masters[0].name === 'Beamer' && st.slides[1].master === undefined && st.slides[0].master === 'none' && st.slides[2].master === 'none',
    JSON.stringify([st.masters.map(m => m.name), st.slides.map(s => s.master)]));
const files = await page.evaluate(() => window.__files);
check('macros.tex and bibliography.bib written', files['macros.tex'].includes('\\newcommand{\\R}') && files['bibliography.bib'].includes('smith2020'));
check('the .gl is written where the backend said', files.__path === '/home/me/talks/Natural Gradient/Natural Gradient.gl' && files.__gl.includes('.slide {First}'));
check('math uses the imported macros', await page.evaluate(async () => {
    const { selectSlide } = await import('/tests/e2e/editor-api.js');
    selectSlide(1);
    await new Promise(r => setTimeout(r, 200));
    return !document.querySelector('#slide-canvas .katex-error') && Boolean(document.querySelector('#slide-canvas .katex'));
}));
check('an aligned with \\notag and the macros doesn\'t block the editor (KaTeX keeps its state in a copy of the macros)', await page.evaluate(async () => {
    const { selectSlide } = await import('/tests/e2e/editor-api.js');
    const { state } = await import('/core/state.js');
    try {
        selectSlide(2);
        await new Promise(r => setTimeout(r, 200));
        selectSlide(0);
        await new Promise(r => setTimeout(r, 200));
        JSON.stringify(state.projectMacros);
    } catch (e) { return e.message; }
    return !document.querySelector('#slide-canvas .katex-error');
}) === true);
await page.close();

// ---------- Warnings are shown before opening ----------
page = await start({ source: '/x/talk.tex', warnings: ['Figure not found: figures/missing', 'Slide 4 was very full and is shown smaller.'] });
await page.click('[data-action="import-choose-source"]');
await page.click('[data-action="import-choose-folder"]');
await page.click('#import-go');
await page.waitForTimeout(600);
check('warnings listed, the dialog stays open', (await page.textContent('#import-warnings')).includes('Figure not found') && await page.isVisible('#import-modal.show'));
check('…with "Open project"', (await page.textContent('#import-go')).trim() === 'Open project');
check('…the files no longer changed (drop zone, examples, × hidden), Cancel is Close',
    !(await page.isVisible('#import-drop')) && !(await page.isVisible('#import-source .import-source-remove'))
    && (await page.textContent('#import-modal [data-action="close-modal"]')).trim() === 'Close');
await page.dblclick('#import-go');
await page.waitForTimeout(800);
check('which opens it, once (a double click imports nothing again)', await page.isVisible('#editor-view.active') && !(await page.isVisible('#import-modal.show'))
    && (await page.evaluate(() => window.__calls.filter(c => c[0] === 'import').length)) === 1);
await page.close();

// closed at the "Open project" step: opened as imported, the dialog as new next time
page = await start({ source: '/x/talk.tex', warnings: ['Figure not found: figures/missing'] });
await page.click('[data-action="import-choose-source"]');
await page.click('[data-action="import-choose-folder"]');
await page.click('#import-go');
await page.waitForTimeout(600);
await page.click('#import-modal [data-action="close-modal"]');
await page.waitForTimeout(600);
check('Close at the "Open project" step opens the project as imported', await page.isVisible('#editor-view.active') && !(await page.isVisible('#import-modal.show'))
    && (await page.evaluate(() => window.__calls.filter(c => c[0] === 'import').length)) === 1);
await page.evaluate(async () => (await import('/ui/importTalk.js')).showImportModal());
await page.waitForTimeout(300);
check('…the dialog opens again as new', (await page.textContent('#import-go')).trim() === 'Import' && await page.isVisible('#import-drop')
    && (await page.textContent('#import-modal [data-action="close-modal"]')).trim() === 'Cancel');
await page.close();

// ---------- What repeats in the talk: offered as the project's own macros, text styles and components, names to change ----------
page = await start({ source: '/x/talk.pptx', repeats: true });
await page.click('[data-action="import-choose-source"]');
check('a .pptx alone: the tip to add its PDF (and the .key if made in Keynote)', await page.isVisible('#import-more-hint')
    && /its PDF export and the Keynote \.key/.test(await page.textContent('#import-more-hint')), await page.textContent('#import-more-hint'));
await page.click('[data-action="import-choose-folder"]');
await page.click('#import-go');
await page.waitForTimeout(600);
const offered = await page.$$eval('#import-warnings .import-repeats li', ns => ns.map(n => [n.textContent.trim(), n.querySelector('[data-repeat]').checked, n.querySelector('[data-repeat-name]').value]));
check('repeats offered after the import, ticked, with how many places and their names to change',
    offered.length === 3 && offered.every(o => o[1]) && offered.map(o => o[2]).join() === 'cblue,red,badge'
    && /\{\\color\{blue\}…\}.*4 places/.test(offered[0][0]) && /a text style.*3 places/.test(offered[1][0]) && /a component.*its words and its colour.*3 places/.test(offered[2][0]), JSON.stringify(offered));
const named = async (i, value) => {
    await page.fill(`#import-warnings [data-repeat-name="${i}"]`, value);
    return page.evaluate((i) => [document.querySelector(`#import-warnings [data-repeat-problem="${i}"]`).textContent, document.getElementById('import-go').disabled], i);
};
const taken = await named(0, 'R');
const command = await named(0, 'frac');
const clash = await named(2, 'red');
await page.locator('#import-modal .modal-content, #import-modal > div').first().screenshot({ path: `${OUT_DIR}/import-repeats.png` });
check('a name already used, or a LaTeX command, is refused: Open project waits', /already used/.test(taken[0]) && taken[1] && /LaTeX command/.test(command[0]) && command[1] && /already used/.test(clash[0]) && clash[1], JSON.stringify([taken, command, clash]));
await page.click('#import-warnings [data-repeat="1"]'); // not the style: its name no longer clashes
const freed = await page.evaluate(() => document.querySelector('#import-warnings [data-repeat-problem="2"]').textContent);
await named(0, 'cB');
const fine = await named(2, 'num');
check('…unticking the other frees the name; good names: Open project again', freed === '' && fine[0] === '' && !fine[1], JSON.stringify([freed, fine]));
await page.click('#import-go');
await page.waitForTimeout(800);
const factored = await page.evaluate(() => ({ macros: window.__files['macros.tex'], gl: window.__files.__gl }));
check('…the ticked macro applied by its new name: in macros.tex (after the talk\'s own) and in the equations', /\\newcommand\{\\R\}[\s\S]*\\newcommand\{\\cB\}\[1\]\{\{\\color\{blue\}#1\}\}/.test(factored.macros || '') && factored.gl.includes('$\\nabla \\cB{u} = \\cB{u}_k + \\cB{v}$') && factored.gl.includes('$x_{\\cB{k}}$'), JSON.stringify(factored.macros) + (factored.gl || ''));
check('…the style not ticked left as it was', (factored.gl.match(/\.style fontColor:#c00000 \{/g) || []).length === 3 && !/\.style\.text \{red\}/.test(factored.gl));
const comp = await page.evaluate(async () => {
    const { state } = await import('/core/state.js');
    const { resolveInstance } = await import('/core/macros.js');
    const insts = state.slides.flatMap(s => s.elements).filter(e => e.type === 'macro');
    return {
        def: state.macros.num && { params: state.macros.num.params, bg: state.macros.num.children[0].bg, words: state.macros.num.children[1].content },
        insts: insts.map(e => [e.ref, e.text, e.args && e.args.color, e.x, e.width]),
        drawn: insts.map(e => { const r = resolveInstance(e); return [r.children[0].bg, r.children[1].content]; }),
        left: state.slides.slice(-3).map(s => s.elements.length),
    };
});
check('…the badges are one component by its new name: the words and the colour its parameters, each place an instance',
    JSON.stringify(comp.def) === JSON.stringify({ params: ['label', 'color'], bg: '.color', words: '.label' })
    && JSON.stringify(comp.insts) === JSON.stringify([['num', '**1**', '#d81e00', 20, 94], ['num', '**2**', '#d81e00', 20, 94], ['num', '**3**', '#2563eb', 20, 94]])
    && JSON.stringify(comp.drawn) === JSON.stringify([['#d81e00', '**1**'], ['#d81e00', '**2**'], ['#2563eb', '**3**']]) && comp.left.join() === '2,2,2', JSON.stringify(comp));
check('…written in the .gl: .function {num} with its frame, .num with its words', /^\.function \{num\} width:94 height:94/m.test(factored.gl) && /^\.num id:\d+ x:20 y:94 width:94 height:94 color:#2563eb\n\t\*\*3\*\*/m.test(factored.gl), factored.gl);
await page.close();

// ---------- A PDF: options, and the extra component (asked first) ----------
page = await start({ source: '/x/slides.pdf', needsExtra: true });
await page.click('[data-action="import-choose-source"]');
check('PDF options shown for a .pdf', await page.isVisible('#import-pdf-options'));
await page.check('input[name="import-pdf-mode"][value="overlay"]');
await page.click('[data-action="import-choose-folder"]');
await page.click('#import-go');
await page.waitForTimeout(400);
check('asks before downloading the PDF component', await page.isVisible('#import-extra') && (await page.textContent('#import-extra')).includes('about 20 MB'));
await page.click('[data-extra="yes"]');
await page.waitForTimeout(800);
const pdfCalls = await page.evaluate(() => window.__calls);
check('downloads it, then imports with the chosen mode', JSON.stringify(pdfCalls.map(c => c[0])) === '["import","install","import"]' && pdfCalls[2][4] === 'overlay', JSON.stringify(pdfCalls));
check('…and opens the project', await page.isVisible('#editor-view.active'));
await page.close();

page = await start({ source: '/x/slides.pdf', needsExtra: true });
await page.click('[data-action="import-choose-source"]');
await page.click('[data-action="import-choose-folder"]');
await page.click('#import-go');
await page.waitForTimeout(400);
await page.click('[data-extra="no"]');
await page.waitForTimeout(300);
check('declining: nothing downloaded or imported', JSON.stringify((await page.evaluate(() => window.__calls)).map(c => c[0])) === '["import"]'
    && (await page.textContent('#import-error')).includes('nothing was imported'));
await page.close();

// ---------- A talk split over several files, dropped or chosen; its compiled PDF ----------
page = await start({ sources: ['/home/me/talk/sections/intro.tex', '/home/me/talk/main.tex'], groundTruth: { pdf: 'main.pdf', slides: 3 } });
check('the dialog says a zip, a folder or many files are fine', /zip/.test(await page.textContent('#import-drop')) && /folder/.test(await page.textContent('#import-drop')) && /several/.test(await page.textContent('#import-drop')));
await page.click('[data-action="import-choose-source"]');
check('several files chosen at once are listed', JSON.stringify(await page.$$eval('#import-source li .import-source-name', ns => ns.map(n => n.textContent.trim().replace(/^\S+\s/, '')))) === '["intro.tex","main.tex"]');
check('the name comes from the main file\'s folder', await page.inputValue('#import-name') === 'talk', await page.inputValue('#import-name'));
check('the compiled-PDF option is offered for LaTeX', await page.isVisible('#import-use-pdf-row'));
// dropping more files on the dialog (from the backend, with paths): added, not put on a slide
await page.evaluate(() => window.gluonNativeDrop(['/home/me/talk/main.pdf', '/home/me/talk/extra.tex'], 600, 300));
await page.waitForTimeout(100);
let listed = await page.$$eval('#import-source li .import-source-name', ns => ns.map(n => n.textContent.trim().replace(/^\S+\s/, '')));
check('files dropped on the dialog are added', JSON.stringify(listed) === '["intro.tex","main.tex","main.pdf","extra.tex"]', JSON.stringify(listed));
await page.click('#import-source li:nth-child(4) [data-remove-source]');
listed = await page.$$eval('#import-source li', ns => ns.length);
check('× removes one', listed === 3);
await page.click('[data-action="import-choose-folder"]');
await page.click('#import-go');
await page.waitForTimeout(800);
let c = (await page.evaluate(() => window.__calls))[0];
check('all of them go to the backend, with the PDF option on', JSON.stringify(c[1]) === JSON.stringify(['/home/me/talk/sections/intro.tex', '/home/me/talk/main.tex', '/home/me/talk/main.pdf']) && c[5] === true, JSON.stringify(c));
check('it says the layout was checked against the PDF', (await page.textContent('#save-indicator')).includes('checked against main.pdf'), await page.textContent('#save-indicator'));
await page.close();

page = await start({ sources: ['/home/me/talk'] });
await page.click('[data-action="import-choose-source"]');
await page.uncheck('#import-use-pdf');
await page.click('[data-action="import-choose-folder"]');
await page.click('#import-go');
await page.waitForTimeout(600);
c = (await page.evaluate(() => window.__calls))[0];
check('a folder alone is one source; the PDF can be left out', c[1] === '/home/me/talk' && c[5] === false, JSON.stringify(c));
await page.close();

// ---------- Progress while importing ----------
page = await start({ source: '/x/talk.tex', slow: 1200 });
await page.click('[data-action="import-choose-source"]');
await page.click('[data-action="import-choose-folder"]');
await page.click('#import-go');
await page.waitForTimeout(700);
const prog = await page.evaluate(() => ({ label: document.querySelector('#import-status .progress-label')?.textContent || '', width: document.querySelector('#import-status .progress-fill')?.style.width }));
check('a progress bar while importing: stage and count', prog.label.includes('Converting the frames') && prog.label.includes('3 / 10') && prog.width === '20%', JSON.stringify(prog));
await page.waitForTimeout(1200);
check('…and the project opens when done', await page.isVisible('#editor-view.active'));
await page.close();

// ---------- The folder: where projects went last time ----------
page = await start({ source: '/x/talk.tex', defaultParent: '/home/me/talks' });
await page.waitForTimeout(200);
check('the folder is filled in with the last one used', (await page.textContent('#import-folder')).trim() === '/home/me/talks');
await page.click('[data-action="import-choose-source"]');
check('…so choosing the talk is enough to import', !(await page.isDisabled('#import-go')));
await page.close();

// ---------- Equations in pictures (PowerPoint, PDF): optional, asked before downloading ----------
page = await start({ source: '/x/deck.pptx', needsEquations: true });
await page.click('[data-action="import-choose-source"]');
check('the equations option is offered for a PowerPoint', await page.isVisible('#import-equations-row'));
await page.check('#import-equations');
await page.click('[data-action="import-choose-folder"]');
await page.click('#import-go');
await page.waitForTimeout(400);
check('asks before downloading the equation component', (await page.textContent('#import-extra')).includes('220 MB'));
await page.click('[data-extra="no"]');
await page.waitForTimeout(800);
const eqCalls = await page.evaluate(() => window.__calls.filter(c => c[0] === 'import').map(c => c[6]));
check('declined: imported without reading the equations', JSON.stringify(eqCalls) === '[true,false]' && await page.isVisible('#editor-view.active'), JSON.stringify(eqCalls));
await page.close();
page = await start({ source: '/x/talk.tex' });
await page.click('[data-action="import-choose-source"]');
check('…not offered for LaTeX (its equations are LaTeX already)', !(await page.isVisible('#import-equations-row')));
await page.close();

// ---------- Errors ----------
page = await start({ source: '/x/talk.tex', error: 'A folder with this name already exists there: choose another name.' });
await page.click('[data-action="import-choose-source"]');
await page.click('[data-action="import-choose-folder"]');
await page.click('#import-go');
await page.waitForTimeout(400);
check('an error is shown, the dialog stays', (await page.textContent('#import-error')).includes('already exists') && await page.isVisible('#import-modal.show'));
await page.close();

// ---------- Cancel while importing: not opened, removed; the dialog fresh again ----------
page = await start({ source: '/home/me/Downloads/Natural_Gradient.zip', slow: 900 });
await page.click('[data-action="import-choose-source"]');
await page.click('[data-action="import-choose-folder"]');
await page.click('#import-go');
await page.waitForTimeout(150);
await page.click('#import-modal [data-action="close-modal"]');
await page.waitForTimeout(100);
// opened again while the cancelled one is still finishing: Import waits
await page.click('[data-action="import-talk"]');
await page.waitForTimeout(100);
const waiting = { status: (await page.textContent('#import-status')).trim(), disabled: await page.isDisabled('#import-go'), label: (await page.textContent('#import-go')).trim() };
check('Cancel while importing, the dialog opened again: Import waits for the old one to stop', waiting.status === 'Stopping the previous import…' && waiting.disabled && waiting.label === 'Import', waiting);
await page.waitForTimeout(1200);
const after = await page.evaluate(() => ({ calls: window.__calls, editor: document.getElementById('editor-view').classList.contains('active') }));
check('…the cancelled import is not opened, what it made is removed', !after.editor && after.calls.some(c => c[0] === 'discard' && c[1] === '/home/me/talks/Natural Gradient'), after.calls);
const fresh = { status: (await page.textContent('#import-status')).trim(), label: (await page.textContent('#import-go')).trim() };
check('…then the dialog is ready for a new import (no old progress, the button says Import)', fresh.status === '' && fresh.label === 'Import', fresh);
await page.click('[data-action="import-choose-source"]');
await page.click('[data-action="import-choose-folder"]');
await page.click('#import-go');
await page.waitForTimeout(1500);
check('…and a new import opens its project', await page.isVisible('#editor-view.active'));
await page.close();

// the talk's PDF as ground truth: a text carrying `ink` (where the PDF has its words) is moved so that what Gluon draws lands there
const inkPage = await browser.newPage({ viewport: { width: 1500, height: 950 } });
await inkPage.goto(`${BASE_URL}/index.html`);
await inkPage.waitForTimeout(300);
const ink = await inkPage.evaluate(async () => {
    const { fitTextsToInk } = await import('/core/inkFit.js');
    const { buildStaticElement } = await import('/core/render.js');
    const mk = (over) => ({ type: 'text', id: 1, x: 100, y: 100, width: 600, height: 80, fontSize: 32, fontColor: '#000000', content: 'Where the words are', ...over });
    const left = mk({});
    const centred = mk({ id: 2, textAlign: 'center', verticalAlign: 'bottom', y: 300 });
    const narrow = mk({ id: 3, y: 600, width: 120, content: 'A line that wraps here but not there' });
    const far = mk({ id: 4, y: 800 });
    const target = { left: [130, 150, 420, 190], centred: [400, 330, 690, 370], narrow: [130, 650, 820, 690], far: [1500, 150, 1790, 190] };
    left.ink = [...target.left]; centred.ink = [...target.centred]; narrow.ink = [...target.narrow]; far.ink = [...target.far];
    const moved = await fitTextsToInk([{ elements: [left, centred, narrow, far] }], 1920, 1080);
    const stage = document.createElement('div');
    stage.style.cssText = 'position:fixed;left:0;top:0;width:1920px;height:1080px;visibility:hidden';
    document.body.appendChild(stage);
    const drawn = (el) => {
        stage.replaceChildren(buildStaticElement(el));
        const r = document.createRange();
        const rects = [];
        const w = document.createTreeWalker(stage.firstChild, NodeFilter.SHOW_TEXT);
        for (let t = w.nextNode(); t; t = w.nextNode()) { if (!t.data.trim()) continue; r.selectNodeContents(t); rects.push(...[...r.getClientRects()].filter(x => x.width > 0.5)); }
        return [Math.min(...rects.map(x => x.left)), Math.min(...rects.map(x => x.top)), Math.max(...rects.map(x => x.right)), Math.max(...rects.map(x => x.bottom))].map(Math.round);
    };
    // an equation read from a picture: sized to fill the picture's ink, then placed on it
    const eq = mk({ id: 5, x: 400, y: 600, width: 600, height: 200, fontSize: 20, textAlign: 'center', verticalAlign: 'center', content: '$\\displaystyle a+b=c$', ink: [500, 650, 900, 730], inkScale: true });
    await fitTextsToInk([{ elements: [eq] }], 1920, 1080);
    stage.replaceChildren(buildStaticElement(eq));
    const bases = [...stage.querySelectorAll('.katex-html .base')].map(b => b.getBoundingClientRect());
    const eqBox = [Math.min(...bases.map(b => b.left)), Math.min(...bases.map(b => b.top)), Math.max(...bases.map(b => b.right)), Math.max(...bases.map(b => b.bottom))].map(Math.round);
    const out = { moved, left: drawn(left), centred: drawn(centred), narrow: drawn(narrow), narrowW: narrow.width, far: [far.x, far.y], kept: [left, centred, narrow, far, eq].some(e => 'ink' in e || 'inkScale' in e), eq: { size: eq.fontSize, box: eqBox } };
    stage.remove();
    return out;
});
check('ink fit: a left-aligned text drawn from where the PDF has its words', Math.abs(ink.left[0] - 130) <= 1 && Math.abs(ink.left[1] - 150) <= 1, JSON.stringify(ink));
check('…a centred, bottom-anchored one by its middle and bottom', Math.abs((ink.centred[0] + ink.centred[2]) / 2 - 545) <= 1 && Math.abs(ink.centred[3] - 370) <= 1, JSON.stringify(ink.centred));
check('…one wrapping onto more lines than the PDF widened to one line', ink.narrowW > 120 && ink.narrow[3] - ink.narrow[1] < 60, JSON.stringify([ink.narrowW, ink.narrow]));
check('…an equation from a picture sized to fill its ink (as wide there) and centred on it', ink.eq.size > 20 && Math.abs((ink.eq.box[0] + ink.eq.box[2]) / 2 - 700) <= 2 && (Math.abs(ink.eq.box[2] - ink.eq.box[0] - 400) <= 14 || Math.abs(ink.eq.box[3] - ink.eq.box[1] - 80) <= 6), JSON.stringify(ink.eq));
check('…one far from its words left where it was; ink never kept', ink.far[0] === 100 && ink.far[1] === 800 && !ink.kept && ink.moved === 3, JSON.stringify(ink));

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
