// What the unit tests share. They run the pure core (core/, the elements'
// languages, the document types) in Node, without a browser: node --test.
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** The document types and the elements' languages registered, as the app and compile.js do. */
export async function loadLanguages() {
    await import('../../types/index.js');
    await import('../../elements/lang.js');
}
