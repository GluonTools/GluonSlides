// ============================================================
// elements/colorkey/colorkey.live.js — A colour key's part of an exported
// page (export/html.js LIVE_FILES inlines it after the engine): a legend
// with only:"=pick" shows the keys the variable lists now. The legend's
// keys are controls (data-glinput, data-gltype="keys"): reading and
// clicking them is the engine's, as for every control.
// ============================================================

import { within, variableValue, compileFormula, registerLive } from '../../core/liveEngine.js';

/** A colour key's legend with only:"=pick": the keys not listed now hidden. */
function liveOnly(root, vars) {
    within(root, '[data-glonly]').forEach(node => {
        const code = node.getAttribute('data-glonly');
        let v = variableValue(code, vars);
        if (v === undefined) {
            const f = compileFormula(code, 'python');
            if (f.error || f.names.some(n => !(n in vars))) return;
            try { v = f.exec(Object.assign(Object.create(null), vars)); } catch (e) { return; }
        }
        const list = (Array.isArray(v) ? v : [v]).map(String);
        node.querySelectorAll('[data-glkey]').forEach(k => { const out = !list.includes(k.getAttribute('data-glkey')); k.classList.toggle('unlisted', out); k.style.display = out ? 'none' : 'flex'; });
    });
}

registerLive((root, vars) => liveOnly(root, vars));
