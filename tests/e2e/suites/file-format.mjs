// The .gl format: every test file in tests/e2e/fixtures/ (and, when
// present locally, the projects in Slides/) must parse, keep its content,
// and round-trip: saving what was read and reading it again gives the
// same text.
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { launchBrowser, BASE_URL, FIXTURES_DIR, REPO_DIR } from '../helpers.mjs';

function glFiles(dir) {
    if (!existsSync(dir)) return [];
    return readdirSync(dir, { withFileTypes: true }).flatMap(e => {
        const p = join(dir, e.name);
        if (e.isDirectory()) return glFiles(p);
        return e.name.endsWith('.gl') && e.name !== 'macros.gl' ? [p] : [];
    });
}

const browser = await launchBrowser();
const page = await browser.newPage();
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + x : ''}`);
await page.goto(`${BASE_URL}/index.html`);
await page.waitForTimeout(400);

const parse = (text) => page.evaluate(async (text) => {
    const m = await import('/core/gl/glformat.js');
    try {
        const p = m.parseGl(text);
        const s1 = m.serializeGl({ ...p, projectName: p.name });
        const s2 = m.serializeGl({ ...m.parseGl(s1), projectName: p.name });
        return { project: JSON.parse(JSON.stringify(p)), stable: s1 === s2, saved: s1 };
    } catch (e) {
        return { error: e.message };
    }
}, text);

// a library (macros.gl, drawings.gl, layouts.gl…): definitions only, read and written as one
const parseLibrary = (text) => page.evaluate(async (text) => {
    const m = await import('/core/gl/glformat.js');
    try {
        const lib = m.parseGlLibrary(text);
        const s1 = m.serializeGlLibrary(lib);
        const s2 = m.serializeGlLibrary(m.parseGlLibrary(s1));
        return { project: { slides: [] }, stable: s1 === s2, macros: lib.macros.length + (lib.layouts || []).length };
    } catch (e) {
        return { error: e.message };
    }
}, text);
const isLibrary = (text) => !/^\.slide\b/m.test(text) && /^\.(define|layout)\b/m.test(text);

// Round-trip of every file
const files = [...glFiles(FIXTURES_DIR), ...glFiles(join(REPO_DIR, 'Slides')), join(REPO_DIR, 'layouts', 'default.gl')]; // the app's layouts too
for (const file of files) {
    const text = readFileSync(file, 'utf8');
    if (isLibrary(text)) {
        const lib = await parseLibrary(text);
        check(`${relative(REPO_DIR, file)} (a library) round-trips`, lib.stable === true, lib.error || `${lib.macros} definitions`);
        continue;
    }
    const r = await parse(text);
    check(`${relative(REPO_DIR, file)} round-trips`, r.stable === true, r.error || `${r.project?.slides.length} slides`);
}

// What the feature fixture must contain after reading
const all = await parse(readFileSync(join(FIXTURES_DIR, 'everything.gl'), 'utf8'));
const p = all.project;
const s1 = p.slides[0].elements;
const s2 = p.slides[1].elements;
check('imports', JSON.stringify(p.imports) === '["macros.gl"]');
check('palette in order', p.palette.map(c => c.name).join(',') === 'primary,accent,dark,light');
check('project defaults (typed numbers)', p.defaults.text.fontSize === 32 && p.defaults.text.fontFamily === 'EB Garamond' && p.defaults.path.stroke === '@dark');
check('named styles', p.styles.text.title.fontSize === 64 && p.styles.shape.card.bg === '@light');
check('macro definition in the project file', p.macros.length === 1 && p.macros[0].name === 'badge' && p.macros[0].children.map(c => c.name).join(',') === 'dot,label');
check('text body: escaped dot line and blank line kept',
    s1[0].content === 'Results with **Markdown** and math $E = mc^2$\n.a line starting with a dot (escaped in the file)\n\n# a heading after a blank line',
    JSON.stringify(s1[0].content));
check('style reference on elements', s1[0].style === 'title' && s1[1].style === 'card');
check('theme color with opacity', s1[2].bg === '@accent/40');
check('path points', JSON.stringify(s1[3].points) === '[[0,1],[0.5,0],[1,0.6]]' && s1[3].curve === 'smooth');
check('group children', s2[0].type === 'group' && s2[0].children.length === 2 && s2[0].children[1].content === 'Inside a group');
check('macro instance with overrides + extra', s2[2].type === 'macro' && s2[2].ref === 'badge'
    && JSON.stringify(s2[2].overrides) === JSON.stringify([{ target: 'label', props: {}, body: 'Hot' }, { target: 'dot', props: { bg: '@primary/80' } }])
    && s2[2].extras.length === 1);
check('speaker notes', p.slides[0].notes === 'Speaker notes: start with the **result**.\n.a notes line starting with a dot' && p.slides[1].notes === undefined, JSON.stringify(p.slides[0].notes));
check('master slide', p.masters.length === 1 && p.masters[0].name === 'Footer' && p.masters[0].elements[0].content === '\\slidenumber / \\totalslides'
    && p.slides[0].master === 'none' && p.slides[1].master === undefined);
check('sections', p.slides[0].section === undefined && p.slides[1].section === 'Building blocks');
check('author and date', p.author === 'Ada Lovelace' && p.date === 'today');
check('sections and header written back', all.saved.includes('.section {Building blocks}\n\n.slide {Groups and macros}') && all.saved.includes('author:"Ada Lovelace" date:today'));
check('build steps', s1[0].step === undefined && s1[2].step === 2 && s1[3].step === 3);
check('notes and steps written back', all.saved.includes('.slide {Title} id:1 master:none\n.notes\n\tSpeaker notes') && all.saved.includes('id:4 step:2 x:600'));
check('escaped dot written back escaped', all.saved.includes('\t\\.a line starting with a dot'));

// Old files: unindented bodies are read as bodies
const legacy = await parse(readFileSync(join(FIXTURES_DIR, 'legacy-unindented.gl'), 'utf8'));
check('legacy: unindented body read', legacy.project.slides[0].elements[0].content === 'Body text written without indentation,\nas older versions of the app saved it.\n- a list item');
check('legacy: saved with indentation', legacy.saved.includes('\tBody text written without indentation,'));

// Friendly errors
const bad = await parse('.project {X}\n.element.text id:1 x:0 y:0 width:1 height:1\n');
check('error for element before any slide', /before any \.slide/.test(bad.error || ''), bad.error);

// ---------- Fixed: round-trip losses and text found by a scan ----------
{
    const r = await page.evaluate(async () => {
        await (await import('/ui/project.js')).createProject('Scan');
        const { state, serializeProject, parseProjectContent, applyProjectData } = await import('/core/state.js');
        const slide = state.slides[0];
        slide.notes = '\\.delta note\n.plain dot line';
        slide.elements = [
            { type: 'text', id: 5, x: 0, y: 0, width: 800, height: 100, content: '\\.alpha is the rate\n.beta starts here\n\\\\.two backslashes' },
            { type: 'columns', id: 6, x: 0, y: 200, width: 800, height: 100, columns: [{ width: 50, content: '\\.gamma here\n.column looks like one\n\\.column escaped' }, { width: 50, content: 'b' }] },
        ];
        const text = serializeProject();
        const back = parseProjectContent(text);
        const s2 = back.slides[0];
        const defs = parseProjectContent('.project {D} version:2\n.m = {\n\ta: 1,\n\n\tb: 2}\n.slide {A} id:1\n');
        return {
            text: s2.elements[0].content, col: s2.elements[1].columns[0].content, notes: s2.notes,
            again: (() => { applyProjectData(back); const n = (t) => t.replace(/ nextid:\d+/, ''); return n(serializeProject()) === n(text); })(),
            defs: defs.vars || defs.definitions || null, defsOk: Boolean(defs.slides && defs.slides.length === 1),
        };
    });
    check('\\. lines keep their backslash (text, columns, notes) and round-trip', r.text === '\\.alpha is the rate\n.beta starts here\n\\\\.two backslashes' && r.col === '\\.gamma here\n.column looks like one\n\\.column escaped' && r.notes === '\\.delta note\n.plain dot line' && r.again, JSON.stringify(r));
    check('a blank line inside a multi-line .name = … definition: still read', r.defsOk, JSON.stringify(r.defs));

    const html = await page.evaluate(async () => {
        const R = await import('/core/render.js');
        const { state } = await import('/core/state.js');
        state.slides[0].title = 'Budget: $5 and $10';
        const out = {
            md: R.renderMarkdownAndKatexToString({ content: '1986\\. A great year.' }),
            title: R.renderMarkdownAndKatexToString({ content: '\\slidetitle' }),
        };
        return out;
    });
    check('Markdown\'s \\. (1986\\. ) is not a list', !/<ol/.test(html.md) && /1986\. A great year/.test(html.md), html.md);
    check('a $ in a field value (the slide title) is a dollar, not math', !/katex/.test(html.title) && /\$5 and \$10/.test(html.title.replace(/<[^>]+>/g, '')), html.title);

    const macro = await page.evaluate(async () => {
        const { parseProjectContent, applyProjectData, serializeProject } = await import('/core/state.js');
        const gl = '.project {M} version:2\n.define {card} width:400 height:200\n\t.element.text name:title x:0 y:0 width:400 height:200\n\t\tDefault title\n.slide {A} id:1\n.macro.card id:2 x:0 y:0 width:400 height:200\n';
        const p = parseProjectContent(gl);
        p.slides[0].elements[0].overrides = [{ target: 'title', props: {}, body: '' }];
        applyProjectData(p);
        const text = serializeProject();
        const back = parseProjectContent(text);
        return { line: text.split('\n').find(l => l.includes('::title')), body: back.slides[0].elements[0].overrides[0]?.body };
    });
    check('a text emptied in a macro instance stays empty (body:"")', macro.body === '' && /::title body:""/.test(macro.line || ''), JSON.stringify(macro));
}

// ---------- document types (core/gl/doctypes.js): .project … type:slides ----------
const typed = await page.evaluate(async () => {
    const m = await import('/core/gl/glformat.js');
    const D = await import('/core/gl/doctypes.js');
    const tryParse = (t) => { try { return m.parseGl(t); } catch (e) { return { error: e.message }; } };
    const plain = tryParse('.project {P}\n.slide {S} id:1\n');
    const alias = tryParse('.project {P} type:slide\n.slide {S} id:1\n');
    const board = tryParse('.project {B} type:board\n.board {Plane}\n');
    const stray = tryParse('.project {P}\n.element.shape id:2 x:0 y:0 width:10 height:10\n');
    const state = await import('/core/state.js');
    state.applyProjectData(plain);
    const saved = state.serializeProject();
    return {
        types: D.docTypes().map(t => t.name), plain: plain.docType, alias: alias.docType, board: board.error, stray: stray.error,
        header: saved.split('\n').find(l => l.startsWith('.project')),
        reread: m.parseGl(saved).docType,
    };
});
check('document types: slides, page and site registered; no type: means slides; type:slide is the same', JSON.stringify(typed.types) === '["slides","page","site"]' && typed.plain === 'slides' && typed.alias === 'slides', JSON.stringify(typed));
check('type:slides is written first in the header and read back', /^\.project \{P\} type:slides glversion:2 /.test(typed.header) && typed.reread === 'slides', typed.header);
check('an unknown type: a clear message, not a parse error', /“board” document \(type:board\); this version of GluonSlides reads slides, page, site only/.test(typed.board || ''), typed.board);
check('an element before any container names the type\'s container', /appears before any \.slide/.test(typed.stray || ''), typed.stray);

// ---------- a box that isn't a number (x:NaN): where the canvas shows it, the type's size ----------
const nan = await page.evaluate(async () => {
    const m = await import('/tests/e2e/page-api.js');
    const { ElementRegistry } = await import('/core/registry.js');
    m.applyProjectData(m.parseProjectContent(`.project {N} version:2 width:1920 height:1080 nextid:300
.slide {Slide 5} id:229 master:none
.element.text id:230 x:NaN y:NaN width:NaN height:NaN
\tType **markdown** or math like $x^2 + y^2 = r^2$
.element.columns id:231 x:NaN y:NaN width:NaN height:NaN gap:48
\t.column width:34
\tLeft column
\t.column width:66
\tRight column
.element.text id:232 width:870 height:63
\tHung from a glue: no x, y (left alone)
`));
    m.resetSelection();
    const box = (e) => [e.x, e.y, e.width, e.height];
    const d = (t) => ElementRegistry.get(t).defaults({});
    const [t, c, hung] = m.state.slides[0].elements;
    const read = { text: box(t), textDefault: [0, 0, d('text').width, d('text').height], columns: box(c), columnsDefault: [0, 0, d('columns').width, d('columns').height], hung: box(hung) };
    const written = m.serializeProject();
    // NaN made while editing: the next change repairs it
    t.x = NaN; t.height = 'abc'; m.commit();
    return { ...read, written: written.includes('NaN'), edited: box(t), textH: d('text').height };
});
check('x:NaN read: at the top-left corner, the type\'s default size', JSON.stringify(nan.text) === JSON.stringify(nan.textDefault) && JSON.stringify(nan.columns) === JSON.stringify(nan.columnsDefault), JSON.stringify(nan));
check('…missing x and y (hung from a glue) left alone', nan.hung[0] === undefined && nan.hung[1] === undefined && nan.hung[2] === 870);
check('…written without NaN', !nan.written);
check('a box made NaN while editing: repaired on the next change', nan.edited[0] === 0 && nan.edited[3] === nan.textH, JSON.stringify(nan.edited));

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
