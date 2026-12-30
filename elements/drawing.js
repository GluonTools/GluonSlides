// ============================================================
// elements/drawing.js — Every element type for drawing only: its
// language and its drawing (<type>.lang.js, <type>.render.js), no
// editor. What compile.html registers (the app: elements/index.js).
// A new element type is added here too (the architecture suite checks
// that both lists name the same types).
// ============================================================

import { ElementRegistry } from '../core/registry.js';
import { TextLang } from './text/text.lang.js';
import { TextRender } from './text/text.render.js';
import { ColumnsLang } from './columns/columns.lang.js';
import { ColumnsRender } from './columns/columns.render.js';
import { TableLang } from './table/table.lang.js';
import { TableRender } from './table/table.render.js';
import { ShapeLang } from './shape/shape.lang.js';
import { ShapeRender } from './shape/shape.render.js';
import { FigureLang } from './figure/figure.lang.js';
import { FigureRender } from './figure/figure.render.js';
import { GroupLang } from './group/group.lang.js';
import { GroupRender } from './group/group.render.js';
import { PathLang } from './path/path.lang.js';
import { PathRender } from './path/path.render.js';
import { MacroLang } from './macro/macro.lang.js';
import { MacroRender } from './macro/macro.render.js';
import { PlotLang } from './plot/plot.lang.js';
import { PlotRender } from './plot/plot.render.js';
import { SliderLang } from './slider/slider.lang.js';
import { SliderRender } from './slider/slider.render.js';
import { CheckboxLang, NumberboxLang, TextboxLang, ChoiceLang } from './inputs/inputs.lang.js';
import { CheckboxRender, NumberboxRender, TextboxRender, ChoiceRender } from './inputs/inputs.render.js';
import { AnimationLang } from './animation/animation.lang.js';
import { AnimationRender } from './animation/animation.render.js';
import { ColorkeyLang } from './colorkey/colorkey.lang.js';
import { ColorkeyRender } from './colorkey/colorkey.render.js';
import { GlueLang } from './glue/glue.lang.js';
import { GlueRender } from './glue/glue.render.js';
import { ButtonLang } from './button/button.lang.js';
import { ButtonRender } from './button/button.render.js';
import { StepperLang } from './stepper/stepper.lang.js';
import { StepperRender } from './stepper/stepper.render.js';
import { QueryLang } from './query/query.lang.js';
import { QueryRender } from './query/query.render.js';

[
    [TextLang, TextRender], [ColumnsLang, ColumnsRender], [TableLang, TableRender],
    [ShapeLang, ShapeRender], [FigureLang, FigureRender], [GroupLang, GroupRender],
    [PathLang, PathRender], [MacroLang, MacroRender], [PlotLang, PlotRender],
    [SliderLang, SliderRender], [CheckboxLang, CheckboxRender], [NumberboxLang, NumberboxRender],
    [TextboxLang, TextboxRender], [ChoiceLang, ChoiceRender], [AnimationLang, AnimationRender],
    [ColorkeyLang, ColorkeyRender], [GlueLang, GlueRender], [ButtonLang, ButtonRender],
    [StepperLang, StepperRender], [QueryLang, QueryRender],
].forEach(([lang, render]) => ElementRegistry.registerDrawing({ lang, ...render }));
