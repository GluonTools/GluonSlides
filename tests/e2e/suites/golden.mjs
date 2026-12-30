// `gluonslides build` (backend/build.py) and golden outputs: decks built
// without the app's window must give, slide for slide, the HTML kept in
// tests/golden/expected/. This is the safety net of the refactoring: a
// change that alters what a deck exports fails here.
//
// Decks: tests/golden/decks/<name>/ (a folder each), and the tutorial and
// the example project, written out from types/slides/tutorial.js and ui/example.js.
// The comparison leaves out the inlined libraries (KaTeX's fonts, the
// viewer, the plot engine): code changes there are not output changes.
//
// After a change meant to alter the output, write the new expected files:
//   GOLDEN_UPDATE=1 node tests/e2e/run.mjs golden
// and look at the diff (git diff tests/golden/expected) before committing.
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_DIR, OUT_DIR, chromePath } from '../helpers.mjs';

const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + JSON.stringify(x) : ''}`);
const UPDATE = Boolean(process.env.GOLDEN_UPDATE);
const GOLDEN = join(REPO_DIR, 'tests', 'golden');
const WORK = join(OUT_DIR, 'golden');
const PYTHON = process.env.PYTHON || join(REPO_DIR, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');

rmSync(WORK, { recursive: true, force: true });
mkdirSync(WORK, { recursive: true });

// ---------- the decks, each in its own folder ----------
const decks = {};
for (const name of readdirSync(join(GOLDEN, 'decks'))) {
    cpSync(join(GOLDEN, 'decks', name), join(WORK, name), { recursive: true });
    decks[name] = join(WORK, name, `${name}.gl`);
}
const { TUTORIAL_GL, TUTORIAL_BIB, TUTORIAL_SAMPLE } = await import(join(REPO_DIR, 'types', 'slides', 'tutorial.js'));
mkdirSync(join(WORK, 'tutorial'), { recursive: true });
writeFileSync(join(WORK, 'tutorial', 'tutorial.gl'), TUTORIAL_GL.replaceAll('SAMPLE_FOLDER', '`(the sample folder)`'));
writeFileSync(join(WORK, 'tutorial', 'bibliography.bib'), TUTORIAL_BIB);
writeFileSync(join(WORK, 'tutorial', 'runs.csv'), TUTORIAL_SAMPLE);
decks.tutorial = join(WORK, 'tutorial', 'tutorial.gl');
const { exampleFiles } = await import(join(REPO_DIR, 'ui', 'example.js'));
for (const [rel, text] of Object.entries(exampleFiles())) {
    mkdirSync(join(WORK, 'example', rel, '..'), { recursive: true });
    writeFileSync(join(WORK, 'example', rel), text);
}
decks.example = join(WORK, 'example', 'example.gl');
cpSync(join(WORK, 'example', 'project.gl'), decks.example);
rmSync(join(WORK, 'example', 'project.gl'));

// ---------- building ----------
const listing = (dir) => readdirSync(dir, { recursive: true }).filter(f => statSync(join(dir, f)).isFile()).sort();
const build = (gl, extra = []) => spawnSync(PYTHON, [join(REPO_DIR, 'app.py'), 'build', gl, '--browser', chromePath(), ...extra], { encoding: 'utf-8', timeout: 240000 });

/** The export without what doesn't depend on the deck: big inlined libraries and code. */
function normalize(html) {
    return html
        .replace(/(<(style|script)\b[^>]*>)([\s\S]*?)(<\/\2>)/g, (m, open, tag, body, close) => (body.length > 10000 ? `${open}/* inlined: not compared */${close}` : m))
        .replace(/></g, '>\n<'); // a line per tag: readable diffs
}

for (const [name, gl] of Object.entries(decks)) {
    const folder = join(gl, '..');
    const before = listing(folder);
    const glText = readFileSync(gl, 'utf-8');
    const r = build(gl);
    const htmlPath = gl.replace(/\.gl$/, '.html');
    if (r.status !== 0 || !existsSync(htmlPath)) {
        check(`${name}: built`, false, (r.stderr || r.error?.message || '').slice(-800));
        continue;
    }
    const html = normalize(readFileSync(htmlPath, 'utf-8'));
    const expectedPath = join(GOLDEN, 'expected', `${name}.html`);
    if (UPDATE) {
        mkdirSync(join(GOLDEN, 'expected'), { recursive: true });
        writeFileSync(expectedPath, html);
        check(`${name}: expected output written (GOLDEN_UPDATE)`, true);
    } else if (!existsSync(expectedPath)) {
        check(`${name}: has an expected output (run with GOLDEN_UPDATE=1 once)`, false);
    } else {
        const expected = readFileSync(expectedPath, 'utf-8');
        const same = expected === html;
        let where = '';
        if (!same) {
            const a = expected.split('\n');
            const b = html.split('\n');
            const i = a.findIndex((line, k) => line !== b[k]);
            where = { line: i + 1, expected: (a[i] || '').slice(0, 300), got: (b[i] || '').slice(0, 300) };
            writeFileSync(join(WORK, `${name}.got.html`), html);
        }
        check(`${name}: the export is the expected one`, same, where);
    }
    const after = listing(folder);
    const added = after.filter(f => !before.includes(f));
    check(`${name}: the project is left as it was (only the HTML added)`, readFileSync(gl, 'utf-8') === glText && JSON.stringify(added) === JSON.stringify([`${name}.html`]), added);
}

// ---------- linked files follow their originals before compiling (--trust-originals: written by hand, never linked here) ----------
{
    const dir = join(WORK, 'linked');
    const orig = join(WORK, 'linked-originals');
    mkdirSync(join(dir, 'data'), { recursive: true });
    mkdirSync(join(dir, 'figures'), { recursive: true });
    mkdirSync(orig, { recursive: true });
    // the project's copies: old; the originals elsewhere: new (another size, so they count as changed)
    writeFileSync(join(dir, 'data', 'table.csv'), 'name,value\nold,1\n');
    writeFileSync(join(orig, 'table.csv'), 'name,value\nfreshrow,22\nsecond,33\n');
    writeFileSync(join(dir, 'data', 'curve.csv'), 'x,y\n0,0\n1,1\n');
    writeFileSync(join(orig, 'curve.csv'), 'x,y\n0,0\n1,4\n2,98765\n');
    const OLD_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';
    const NEW_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEUlEQVR42mP8z8DwnwEJMBIAACuJAfXkbCx3AAAAAElFTkSuQmCC';
    writeFileSync(join(dir, 'figures', 'pic.png'), Buffer.from(OLD_PNG, 'base64'));
    writeFileSync(join(orig, 'pic.png'), Buffer.from(NEW_PNG, 'base64'));
    const gl = join(dir, 'linked.gl');
    const q = (p) => JSON.stringify(p.split('\\').join('/'));
    const glText = `.project {Linked} version:2 width:1920 height:1080 nextid:20
.slide {One} id:1
.table id:2 x:100 y:100 width:800 height:300 header:yes
\t.data {data/table.csv} sync:yes original:${q(join(orig, 'table.csv'))}
\t| name | value |
\t| old | 1 |
.plot id:3 x:100 y:500 width:800 height:500
\t.line data:{data/curve.csv} original:${q(join(orig, 'curve.csv'))} x:x y:y
.figure id:4 x:1000 y:100 width:400 height:300 filePath:figures/pic.png originalPath:${q(join(orig, 'pic.png'))} sync:yes
`;
    writeFileSync(gl, glText);
    // not linked on this computer: not followed, the copies used, the originals named
    const plain = build(gl);
    const before = existsSync(join(dir, 'linked.html')) ? readFileSync(join(dir, 'linked.html'), 'utf-8') : '';
    check('linked, originals not trusted: built from the copies, nothing copied', plain.status === 0 && before.includes('>old<') && !before.includes('freshrow')
        && readFileSync(join(dir, 'data', 'table.csv'), 'utf-8').includes('old,1'), (plain.stderr || '').slice(-500));
    check('…the originals not followed named in a warning', /not followed, outside the project's folder/.test(plain.stderr) && plain.stderr.includes('table.csv') && plain.stderr.includes('pic.png'), (plain.stderr || '').slice(-500));
    const r = build(gl, ['--trust-originals']);
    const html = existsSync(join(dir, 'linked.html')) ? readFileSync(join(dir, 'linked.html'), 'utf-8') : '';
    check('linked: built', r.status === 0 && html.length > 0, (r.stderr || '').slice(-500));
    check('linked: a table shows its original\'s cells', html.includes('freshrow') && !/>old</.test(html));
    check('linked: a plot draws its data file\'s original', html.includes('98765'));
    check('linked: a figure shows its original', html.includes(NEW_PNG) && !html.includes(OLD_PNG));
    check('linked: the copies in the project follow their originals', readFileSync(join(dir, 'data', 'table.csv'), 'utf-8').includes('freshrow')
        && readFileSync(join(dir, 'data', 'curve.csv'), 'utf-8').includes('98765')
        && readFileSync(join(dir, 'figures', 'pic.png')).toString('base64') === NEW_PNG);
    check('linked: the .gl file is not written', readFileSync(gl, 'utf-8') === glText);
}

// ---------- the same twice; a PDF; a missing file ----------
const first = readFileSync(decks.features.replace(/\.gl$/, '.html'), 'utf-8');
const again = build(decks.features, ['--pdf']);
const second = existsSync(decks.features.replace(/\.gl$/, '.html')) ? readFileSync(decks.features.replace(/\.gl$/, '.html'), 'utf-8') : '';
check('building twice gives the same HTML, byte for byte', again.status === 0 && first === second);
const pdf = decks.features.replace(/\.gl$/, '.pdf');
check('--pdf writes a PDF too', existsSync(pdf) && readFileSync(pdf).subarray(0, 5).toString() === '%PDF-', again.stderr.slice(-300));
const missing = build(join(WORK, 'nothing-here.gl'));
check('a missing file: an error, exit code 1', missing.status === 1 && /no such file/.test(missing.stderr), missing.stderr);
const help = execFileSync(PYTHON, [join(REPO_DIR, 'app.py'), 'build', '--help'], { encoding: 'utf-8' });
check('build --help', help.includes('--pdf') && help.includes('--output'));

console.log(out.join('\n'));
console.log('--- errors ---\n(none)');
