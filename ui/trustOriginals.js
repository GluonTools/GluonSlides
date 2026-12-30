// ============================================================
// ui/trustOriginals.js — "This project follows files outside its folder":
// asked once per project and session (core/untrusted.js) when a project
// names originals it isn't allowed to follow on this computer (one
// received from someone, one whose files were linked elsewhere). Its
// copies in figures/ and data/ are used as they are until the user says
// "Follow them" (backend: trust_originals, remembered for this project on
// this computer); then they are refreshed at once.
// ============================================================

import { state, pyApi } from '../core/state.js';
import { onUntrusted } from '../core/untrusted.js';
import { syncLinkedFigures } from '../elements/figure/figure.js';
import { syncLinkedTables } from '../elements/table/table.js';
import { refreshDataFiles } from '../core/plotData.js';
import { syncVarFiles } from '../core/variables.js';

const SHOWN = 8;

/** The dialog: resolves true when the user chose to follow them. */
export function askTrustOriginals(folder, originals) {
    return new Promise(resolve => {
        const backdrop = document.createElement('div');
        backdrop.className = 'modal-backdrop show';
        backdrop.id = 'trust-originals-modal';
        backdrop.innerHTML = `
            <div class="modal" style="max-width: 560px;">
                <h3>Files outside this project</h3>
                <p class="trust-text"></p>
                <ul class="trust-list prop-hint" style="max-height: 180px; overflow:auto; word-break: break-all;"></ul>
                <p class="prop-hint">Only follow files you expect this project to use. You can also link a file again
                    (Replace… or ＋ Data file… in its panel): the one you choose is followed.</p>
                <div class="modal-actions">
                    <button class="btn btn-secondary" data-trust="no">Not now</button>
                    <button class="btn btn-primary" data-trust="yes">Follow them</button>
                </div>
            </div>`;
        const name = String(folder).split(/[/\\]/).pop();
        backdrop.querySelector('.trust-text').textContent =
            `“${name}” copies ${originals.length === 1 ? 'a file' : `${originals.length} files`} from outside its folder. `
            + 'Its copies are used as they are; follow the originals to copy them again when they change (on this computer):';
        const list = backdrop.querySelector('.trust-list');
        originals.slice(0, SHOWN).forEach(o => {
            const li = document.createElement('li');
            li.textContent = o;
            list.appendChild(li);
        });
        if (originals.length > SHOWN) {
            const li = document.createElement('li');
            li.textContent = `… and ${originals.length - SHOWN} more`;
            list.appendChild(li);
        }
        document.body.appendChild(backdrop);
        const done = (ok) => { backdrop.remove(); resolve(ok); };
        backdrop.querySelector('[data-trust="no"]').onclick = () => done(false);
        backdrop.querySelector('[data-trust="yes"]').onclick = () => done(true);
    });
}

/** Asks when a project names originals it may not follow yet; follows them if the user agrees. */
export function initTrustOriginals() {
    onUntrusted(async (folder, originals) => {
        if (!(await askTrustOriginals(folder, originals))) return;
        const api = pyApi();
        const res = api && typeof api.trust_originals === 'function'
            ? await api.trust_originals(folder, originals).catch(e => ({ success: false, error: e.message }))
            : null;
        if (!res || !res.success) {
            alert(`Could not follow them: ${res ? res.error : 'the app is not ready'}`);
            return;
        }
        if (state.projectFolder !== folder) return; // another project since: refreshed when it is shown
        await Promise.all([
            syncLinkedFigures(),
            syncLinkedTables({ force: true }),
            refreshDataFiles(state, { all: true }),
            syncVarFiles({ force: true }),
        ]);
    });
}
