// What an exported page runs (export/html.js LIVE_FILES): the engine and the
// elements' live files, inlined in one scope with their imports removed.
// Their top-level names must never collide, and together they must run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_DIR } from './helpers.mjs';

const html = readFileSync(join(REPO_DIR, 'export', 'html.js'), 'utf-8');
const list = html.match(/export const LIVE_FILES = \[([\s\S]*?)\n\];/);
const FILES = list ? [...list[1].matchAll(/\['([^']+)'/g)].map(m => m[1]) : [];
// as export/html.js liveScript does
const strip = (js) => js.replace(/^import [^;]*;\s*$/gm, '').replace(/^export /gm, '');
const texts = FILES.map(f => strip(readFileSync(join(REPO_DIR, f), 'utf-8')));

test('the export inlines the engine first, then the elements\' live files', () => {
    assert.equal(FILES[0], 'core/liveEngine.js');
    assert.ok(FILES.includes('elements/plot/plot.live.js'), FILES.join(', '));
});

test('no top-level name declared in two of them', () => {
    const declared = new Map();
    const twice = [];
    FILES.forEach((f, i) => {
        for (const m of texts[i].matchAll(/^(?:async\s+)?(?:function\*?\s+(\w+)|(?:const|let|var|class)\s+(\w+))/gm)) {
            const name = m[1] || m[2];
            if (declared.has(name) && declared.get(name) !== f) twice.push(`${name}: ${declared.get(name)} and ${f}`);
            declared.set(name, f);
        }
    });
    assert.deepEqual(twice, []);
});

test('together they run as the exported page runs them, a plot drawn, a connector routed', () => {
    const run = new Function(`${texts.join('\n')}\nreturn { plotSvg, liveUpdate, compileFormula, connectorRoute };`);
    const { plotSvg, compileFormula, connectorRoute } = run();
    assert.deepEqual(connectorRoute([0, 0], [1, 0], [100, 50], [-1, 0], 'elbow').points, [[0, 0], [50, 0], [50, 50], [100, 50]]); // the lines attached to shapes, as in the editor
    assert.equal(compileFormula('1 + 1', 'python').exec({}), 2);
    assert.match(plotSvg({ width: 300, height: 200, lang: 'python', layers: [{ kind: 'curve', code: 'y = x', lang: 'python' }] }, {}), /^<svg/);
});
