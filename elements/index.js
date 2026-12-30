// ============================================================
// elements/index.js — THE REGISTRY HOOKUP.
// This is the ONLY file you edit when adding a new element type:
// one import line + one register call. The import itself triggers
// registration (each element module self-registers).
// ============================================================

import './text/text.js';
import './columns/columns.js';
import './table/table.js';
import './shape/shape.js';
import './figure/figure.js';
import './group/group.js';
import './path/path.js';
import './macro/macro.js';
import './plot/plot.js';
import './slider/slider.js';
import './inputs/inputs.js';
import './animation/animation.js';
import './colorkey/colorkey.js';
import './glue/glue.js';
import './query/query.js';
import './button/button.js';
import './stepper/stepper.js';

// Future elements: add the import here. If you forget, the app
// throws at startup telling you the type is missing — loud, not silent.
