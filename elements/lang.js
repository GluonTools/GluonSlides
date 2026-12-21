// ============================================================
// elements/lang.js — Every element type's language (what it is in a .gl
// file), without drawing or editing: what reads and writes .gl files
// outside the app (Node, tests, a future command-line compiler) imports.
// The app gets them through elements/index.js (each element's wiring
// file imports its own .lang.js).
// ============================================================

import './shape/shape.lang.js';
import './group/group.lang.js';
import './macro/macro.lang.js';
import './text/text.lang.js';
import './columns/columns.lang.js';
import './table/table.lang.js';
import './figure/figure.lang.js';
import './path/path.lang.js';
import './plot/plot.lang.js';
import './slider/slider.lang.js';
import './inputs/inputs.lang.js';
import './glue/glue.lang.js';
import './query/query.lang.js';
import './animation/animation.lang.js';
import './colorkey/colorkey.lang.js';
import './button/button.lang.js';
import './stepper/stepper.lang.js';
