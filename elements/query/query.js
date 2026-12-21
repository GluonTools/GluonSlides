// ============================================================
// elements/query/query.js — The query element: its three parts put
// together and registered (docs/flow.md, step 3).
//   query.lang.js    what it is in a .gl file, defaults
//   query.render.js  drawing it (editor, presenting, exported HTML)
//   query.editor.js  the toolbar entry and the property panel
// ============================================================

import { ElementRegistry } from '../../core/registry.js';
import { QueryLang } from './query.lang.js';
import { QueryRender } from './query.render.js';
import { QueryEditor } from './query.editor.js';

ElementRegistry.register({ lang: QueryLang, ...QueryRender, ...QueryEditor });
