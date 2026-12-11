// Versions of a file (core/gl/versions.js), the format: .version {name}
// label: values: (the first the default); an element's ::name:value
// blocks under its own text, nested, hidden:yes; read, kept by the app
// and written back as they were; errors for what isn't declared;
// \:: for text starting so; the name a variable at its default;
// glversion: written, version: (older files) still read.
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
const out = [];
const check = (n, c, x = '') => out.push(`${c ? 'PASS' : 'FAIL'} ${n}${x !== '' ? ' — ' + x : ''}`);
const app = (fn, arg) => page.evaluate(fn, arg);

const BODY = `.slide {One} id:1
.element.text id:3 x:100 y:80 width:1200 height:120
	The model converges
	\\::lang:fr is text here
	::lang:fr
		Le modèle converge
	::audience:expert width:1400
		The loss is convex
		::lang:fr
			La perte est convexe
.element.shape id:4 x:10 y:10 width:100 height:100 visible:"=audience == 'expert'"
	::audience:general hidden:yes
`;
const GL = `.project {Versions} version:2 width:1920 height:1080 nextid:10
.version {lang} label:Language values:en,fr
.version {audience} values:general,expert
${BODY}`;

await page.goto(`${BASE_URL}/index.html`);
await page.waitForTimeout(300);
await app(async (gl) => { await (await import('/ui/project.js')).openProjectByPath('/x/V/V.gl', gl); }, GL);
await page.waitForTimeout(500);

const r = await app(async () => {
    const m = await import('/tests/e2e/page-api.js');
    const { inVersion } = await import('/core/gl/versions.js');
    const { allVariables } = await import('/core/variables.js');
    const el = m.state.slides[0].elements[0];
    const at = (c) => { const e = inVersion(el, c, { body: 'content' }); return [e.content.split('\n')[0], e.width]; };
    return {
        versions: m.state.versions,
        own: el.content,
        en: at({ lang: 'en', audience: 'general' }), fr: at({ lang: 'fr', audience: 'general' }),
        expert: at({ lang: 'en', audience: 'expert' }), frExpert: at({ lang: 'fr', audience: 'expert' }),
        hidden: inVersion(m.state.slides[0].elements[1], { lang: 'en', audience: 'general' })._versionHidden === true,
        shown: inVersion(m.state.slides[0].elements[1], { lang: 'en', audience: 'expert' })._versionHidden,
        vars: [allVariables().lang, allVariables().audience],
        written: m.serializeProject(),
    };
});
check('.version lines read: name, label, values (the first the default)', JSON.stringify(r.versions) === JSON.stringify([{ name: 'lang', label: 'Language', values: ['en', 'fr'] }, { name: 'audience', label: 'audience', values: ['general', 'expert'] }]), JSON.stringify(r.versions));
check('an element\'s own text: what comes before its blocks (\\:: is text)', r.own === 'The model converges\n::lang:fr is text here', JSON.stringify(r.own));
check('in a version: its block\'s text (French)', r.fr[0] === 'Le modèle converge' && r.fr[1] === 1200, JSON.stringify(r.fr));
check('…its block\'s settings too (expert: wider)', r.expert[0] === 'The loss is convex' && r.expert[1] === 1400, JSON.stringify(r.expert));
check('…nested: French inside expert wins, the expert width kept', r.frExpert[0] === 'La perte est convexe' && r.frExpert[1] === 1400, JSON.stringify(r.frExpert));
check('…no block for it: its own (English, general)', r.en[0] === 'The model converges' && r.en[1] === 1200, JSON.stringify(r.en));
check('hidden:yes: hidden in that version only', r.hidden && !r.shown, '');
check('a version\'s name: a variable, at its first value', JSON.stringify(r.vars) === '["en","general"]', JSON.stringify(r.vars));
const reread = await app(async (gl) => { const m = await import('/tests/e2e/page-api.js'); const p = m.parseProjectContent(gl); return m.serializeProject === undefined ? null : p.slides[0].elements[0].versions.length; }, r.written);
check('written back: .version lines after .project, blocks under the text, nested one level in', r.written.includes('.version {lang} label:Language values:en,fr\n.version {audience} values:general,expert\n')
    && r.written.includes('\tThe model converges\n\t\\::lang:fr is text here\n\t::lang:fr\n\t\tLe modèle converge\n\t::audience:expert width:1400\n\t\tThe loss is convex\n\t\t::lang:fr\n\t\t\tLa perte est convexe\n')
    && r.written.includes('\t::audience:general hidden:yes') && reread === 2, r.written.split('\n').filter(l => !l.startsWith('#')).slice(0, 18).join(' ⏎ '));
check('glversion: written (version: of older files still read)', /^\.project \{Versions\} type:slides glversion:2 /m.test(r.written) && !/ version:/.test(r.written), (r.written.match(/^\.project.*$/m) || [''])[0]);

// kept through an edit and undo (the project's state)
const kept = await app(async () => {
    const m = await import('/tests/e2e/page-api.js');
    const h = await import('/editor-core/history.js');
    m.state.slides[0].elements[0].x = 300;
    (await import('/editor-core/edits.js')).commit();
    if (h.undo) h.undo();
    return { versions: m.state.versions.length, blocks: m.state.slides[0].elements[0].versions.length };
});
check('kept by the app (after an edit and undo)', kept.versions === 2 && kept.blocks === 2, JSON.stringify(kept));

// errors
const bad = await app(async () => {
    const m = await import('/tests/e2e/page-api.js');
    const msg = (t) => { try { m.parseProjectContent(t); return 'parsed'; } catch (e) { return e.message; } };
    return {
        undeclared: msg('.project {X}\n.slide {S} id:1\n.element.text id:2\n\ta\n\t::lang:fr\n\t\tb\n'),
        value: msg('.project {X}\n.version {lang} values:en,fr\n.slide {S} id:1\n.element.text id:2\n\ta\n\t::lang:es\n\t\tb\n'),
        after: msg('.project {X}\n.version {lang} values:en,fr\n.slide {S} id:1\n.element.text id:2\n\ta\n\t::lang:fr\n\t\tb\n\tc\n'),
        noValues: msg('.project {X}\n.version {lang}\n'),
        twice: msg('.project {X}\n.version {lang} values:en\n.version {lang} values:fr\n'),
        badKey: msg('.project {X}\n.version {lang} values:en default:fr\n'),
    };
});
check('a version the project doesn\'t declare: an error naming it, with its line', /^Line 5: ::lang:fr — the project has no version “lang”/.test(bad.undeclared), bad.undeclared);
check('…a value it doesn\'t have: an error listing its values', /^Line 6: .*“es” is not one of the project's lang: en, fr/.test(bad.value), bad.value);
check('…the element\'s own text after a block: an error saying where it goes', /^Line 8: the object's own text goes before its versions/.test(bad.after), bad.after);
check('….version without values, twice, or with a setting it doesn\'t take: errors', /needs its values/.test(bad.noValues) && /declared twice/.test(bad.twice) && /takes label and values, not default/.test(bad.badKey), JSON.stringify([bad.noValues, bad.twice, bad.badKey]));

// a macro instance's ::part overrides are not versions
const macro = await app(async () => {
    const m = await import('/tests/e2e/page-api.js');
    try {
        const p = m.parseProjectContent('.project {X}\n.define {badge} width:100 height:50\n\t.element.text name:title x:0 y:0 width:100 height:50\n\t\tHi\n.slide {S} id:1\n.macro.badge id:2 x:0 y:0 width:100 height:50\n\t::title\n\t\tHello\n');
        return JSON.stringify(p.slides[0].elements[0].versions || null);
    } catch (e) { return 'error: ' + e.message; }
});
check('a macro\'s ::part overrides: not read as versions (no colon after the name)', macro === 'null', macro);

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
