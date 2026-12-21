# Tests

There are three kinds of tests. None opens the real app window or needs a project of yours.

| Kind | Where | What it exercises | Run with |
|---|---|---|---|
| **Unit (Node)** | `tests/unit/` | The pure core without a browser, in a fraction of a second: the `.gl` format read and written, formulas and variables, plots and the plot results kept, the document's parts an edit's commit compares, components, the import's factoring, gradients, typing in a box (its tokens), braces and math spans | `npm run test:unit` |
| **End-to-end (browser)** | `tests/e2e/` | The editor itself, from a user's point of view: clicking, dragging, typing, menus, the `.gl` text, exports | `npm run test:e2e` |
| **Backend (Python)** | `tests/backend/` | The Python functions the editor calls through `pywebview.api`: files, figures, fonts, PDF, settings, each talk import, the start screen's housekeeping | `npm run test:backend` |

## Running them

One-time setup, from the repository root:

```bash
npm install          # installs playwright-core (the browser driver), nothing else
```

Requirements: Node.js 18+, Python 3 (the project's `.venv` for the backend tests), and Google Chrome or Chromium installed. If the browser isn't found, set `CHROME_PATH=/path/to/chrome`.

```bash
npm test                         # the unit tests, then all end-to-end suites
npm run test:unit                # the unit tests only (a fraction of a second)
npm run test:e2e                 # the end-to-end suites only
npm test -- macros lines-curves  # only some suites
npm test -- --verbose            # list every check, not just failures
npm run test:backend             # backend tests (under a second)
```

Output looks like this; the exit code is 1 if any check fails or a suite crashes:

```
ok   macros             35 passed  (4.6s)
FAIL shapes             25 passed, 1 failed  (3.2s)
       FAIL locked circle stays square on edge drag — 400x380
```

## On GitHub

`.github/workflows/tests.yml` runs everything on a fresh Ubuntu machine for every push and pull request (and by hand: *Actions → Tests → Run workflow*). It installs the Python packages from `uv.lock` (`uv sync --locked`) and the driver from `package-lock.json` (`npm ci`), downloads the app's libraries and fonts (`python -m backend.vendor_libs`, which fails if one can't be downloaded), then runs the backend and browser tests with the machine's Google Chrome. The result shows as ✓ / ✗ next to the commit; when browser tests fail, their screenshots are attached to the run as *test-screenshots*.

To run the same steps locally in a clean copy:

```bash
git clone --branch <branch> . /some/empty/folder && cd /some/empty/folder
uv sync --locked && npm ci && uv run python -m backend.vendor_libs
npm run test:backend && npm test
```

The local `Slides/` projects are not in git, so the `file-format` suite has fewer checks there.

## Unit tests (`tests/unit/`)

The core that needs no page (`core/`, the elements' languages `elements/*/*.lang.js`, the document types) loaded in Node and tested with its built-in runner (`node --test`, no dependency). One file per subject, `<subject>.test.mjs`; `helpers.mjs` registers the types and languages (`loadLanguages()`) as the app does. Prefer a unit test for anything decided by the core alone (a formula, a plot's ranges, a `.gl` line read or written, what an edit changed): it runs in milliseconds and points at the function. Keep the end-to-end suites for what needs the editor (clicks, panels, drawing). A core module that touches the page (`document`) when merely loaded or called guards it (`typeof document !== 'undefined'`), so it stays testable here.

## End-to-end tests (`tests/e2e/`)

`run.mjs` serves the repository with `python3 -m http.server` on a free port and runs each file in `suites/` in a headless Chrome, driven by [playwright-core](https://playwright.dev).

Each suite:

1. **Opens the app** (`index.html`) exactly as the desktop window does: same HTML, JavaScript and CSS.
2. **Replaces the Python backend** where needed: `window.pywebview.api` is swapped for a small fake (defined at the top of the suite) that keeps files in memory. This makes tests fast and repeatable, and lets them simulate situations that are hard to create for real (a missing `macros.gl`, a font whose licence forbids embedding...).
3. **Acts like a user**: real mouse moves, clicks (held as long as a person would where it matters), drags, typing, keyboard shortcuts.
4. **Checks the result** in three places: the app's state (the document and its editing session: `tests/e2e/page-api.js` re-exports `core/state.js` and `editor-core/`), what is drawn (computed styles, positions, fonts actually loaded), and the saved `.gl` text or exported HTML.

It prints one line per check, `PASS name` or `FAIL name — details`, plus any JavaScript errors the page raised (those also fail the suite).

### The suites

| Suite | What it checks |
|---|---|
| `add-here` | Where new objects go: the toolbar and the search box in the middle of the view, free (a slide with a layout too), the next one moved, never off a busy slide, a page scrolled down: in view; right-click → Add here: the kinds, their entries, ← Back, Search (only what can be added), the top-left at the click, on the grid, hung from the glue clicked in; Select at the end of the menu, more than three in their own scrolled list; a group entered: kept inside its frame |
| `pick-under` | An object under others: right-click → Select (at the end of the menu) lists those under the pointer, top first (names, kind and first words), choosing selects it, marked next time, not shown for one; Tab / Shift+Tab through the objects in drawing order and around, not while typing in a field or a text; the page tutorial's stacked cards; not while a dialog is open |
| `page` | The page document type: New page on the start screen, its .gl (type:page, one .page), its height following its content, the outline, a canvas that fits the width and scrolls, "Appears when scrolled into view", new objects where it is scrolled to, the exported page (scaled to a narrow window, reveals on scrolling), `.page` in the source view, recents by type |
| `theme-library` | A library holding a palette, defaults and styles shared by a page and a deck: the project's own win and are the only ones it writes; a library's style is not deleted from a project, and edited it is saved in the library |
| `welcome` | The start window: recent projects appear however and whenever the Python bridge becomes ready (empty bridge at start, missed ready event, slow or failing first call, no bridge at all), opening a recent project, Open before the bridge is ready, names shown as text |
| `selection` | Rubber-band selection (drag on empty space, Ctrl to add), clicking to deselect, autosave timing |
| `groups` | Grouping (Ctrl+G), resizing scales the contents, double-click to edit inside, drag in a stretched group, Esc, ungroup bakes the scale, undo, export, paste |
| `properties-panel` | Every kind of control in the properties panel (numbers, colors, selects, checkboxes), multi-selection, figure buttons; no inline handlers or globals |
| `shapes` | Shape variants (rectangle, rounded, ellipse, circle, dot), keeping proportions (locked or Shift), resize from corners of ellipses, toolbar menus |
| `lines-curves` | Drawing lines/arrows/curves/polygons/freehand, point and corner handles, add/remove points, stroke options, export, strokes scaling in groups |
| `drawing-tools` | Drawing with human-speed clicks: the preview stays visible and shows every point, double-click/Enter/closing on the first point, no stray clicks |
| `macros` | Components (macros in the code): Make a component, the Components menu, parameters drawn and given in the panel's fields (written back as `.card … title:…`), overrides (`::name`), hidden/extra elements, editing `macros.gl`, save and reopen, missing library, Detach, loops |
| `site` | The site type: its .gl (lines in order, `.menu`) and the list's edits, the menu (tabs on top with dropdowns for groups, a list on the side with previous / next, none; addresses; in a browser: dropdown on hover and focus, ☰ on a phone, the side list beside the page; a talk's link back), New site, the cards (kinds read from the files, click: the properties pane, double-click: open, drag a page or a section with its pages, the right-click menu, ＋ Section, New page / talk next to the site, remove), links by copying (a card, a tab, an object; pasted on an object, as a button or a text, while typing), the app's Export HTML of the whole site (a folder of files, and one file), and `app.py build site.gl` (`--files`, and one file) |
| `button` | The button element: its .gl read and written back, added from the Interactive menu, drawn with its label, its panel (Label, Shape), exported focusable with its link and the hover / pressed looks, Enter on it following the link in a deck |
| `slide-clipboard` | Slides copied, cut and pasted (new ids, glues followed), not while a master is edited, finding an object on a master or on a slide |
| `bundle` | One-file export: a page and the files it links to (transitively) in one file, a file alone without a shell, shared blocks stored once, no local paths; opened in a browser: links switch inside it, the address, Back, a deck from a link (← Back, Esc), a missing file said; ▶ Preview in the app (unsaved edits, links inside, phone width, an outside address, Esc) and Export HTML's choice |
| `links` | Links: what a target is and its exported address, link: on any object read and written, the 🔗 badge and the panel's Link to, a file opened at its named object, a click on a link in text not leaving the app (Alt+click follows), the build's check of broken links, the exported page and deck following them |
| `macro-editing` | Editing an instance on the canvas (changes become overrides), Reset to macro, Edit definition, Go to definition, menu thumbnails, autocomplete |
| `powered-by` | The built-in Powered by macro: in every project's Macros menu, placed with its link, light or dark drawings by what is behind it (a shape, a text box, the master, night mode; `tone` said), not written into the project, exported with the right image embedded, a project macro of the same name wins; a new presentation's second slide; a page's footnote in its export (poweredby, Project settings); Edit definition changes a copy in the project, never the app's; a page exported with its site follows the site's setting; detached, no `_tone` kept |
| `dropdowns` | The styled option lists (mouse, keyboard, Esc, click outside) |
| `fonts` | Font list sections, search, previews, built-in/project/system fonts on the canvas and embedded in exports |
| `font-licences` | Licence notices under the font list, not embedding restricted fonts, export warnings |
| `font-inheritance` | The chosen font reaches the text (and thumbnails); math keeps its fonts; the UI keeps its own font |
| `project-defaults` | Project defaults: inheritance, the settings dialog, overriding and ↺, converting old projects, undo, export, macros |
| `project-object` | A deck compiled from its object (`core/project.js`) while another project with clashing names is open exports exactly as the deck opened; the open project is left as it was |
| `panel-labels` | Labels stay on one line, so fields never move when a value becomes overridden |
| `styles-colors` | Named styles and theme colors: the color picker, opacity, editing/renaming/removing colors, styles from elements, cascade, file format, export |
| `presenting` | Build steps (field, badge, saving), speaker notes, Present mode (keys, steps, black screen, go to slide, Esc back on the right slide, F5/Shift+F5), the exported viewer, printing and the PDF (one page per step, also in the image-based fallback); the presenter view: two screens, S to switch, both windows following each other, Black only for the audience, timer, the audience page (`present/audience.html`), and S in the exported HTML |
| `citations` | BibTeX accents and names, `\cite` / `\citet` / `\citep` with page notes in both styles, the reference list, unknown keys (highlight, ⚠ count, dialog, export warning), `\cite{` autocomplete on the canvas and in the inspector, long reference lists continuing on extra slides (canvas badge, export, PDF, presenting) and `\printbibliography[from-to]` |
| `fields` | Fields (`\slidenumber`, `\sectiontitle`, `\tableofcontents`...) per slide on the canvas, thumbnails and exports, numbering with continuation pages, sections (`.section`, Section field, sidebar headers and folding), Fields ▾, Project settings → Presentation, `\` autocomplete on the canvas and in the inspector |
| `masters` | Master slides: creating and editing one on the canvas, drawn under every slide (canvas, thumbnails, export), fields with each slide's values, `master:none` and several masters, rename/delete, the `.gl` format, undo, slide shortcuts off while editing one |
| `figures` | Pasting an image (saved into `figures/`, centred, in proportion), copy/paste of objects unaffected, linked figures redrawn when the original changes (periodic check, once per change), the sync option and ↻, figures on master slides loaded |
| `markdown-math` | Math in text boxes reaches KaTeX untouched by Markdown: `\\` row breaks, `*` and `_` in formulas, math in lists and tables, escaped `\$` (outside and inside math) |
| `import-talk` | Import Talk dialog (fake backend): file and folder, PDF options only for PDFs, the format icons, the example talks, the tip to add a deck's other exports, building and opening the project (size, author, steps, sections, notes, masters, macros, bibliography), texts placed where the talk's PDF has them, warnings before opening (the files locked then, a double click opening once, Close opening as imported), what repeats offered (colour macros, text styles, components; names changed or refused), an aligned with `\notag`, the PDF component asked for first (and declining), errors |
| `cv` | The CV example (`ui/cvExample.js`): its entries, the CV's and the web page's queries and components (two themes), all in the flow; printed on A4 sheets with many talks, no entry cut by a sheet's end |
| `columns` | Columns element: adding it, 60/40 drawing, editing one column (double-click, Tab, Esc, click outside), dragging a divider, presets and column count (text kept), alignment, the `.gl` format (`.column` lines, escaping) read back, Markdown images from the project, export, the project's text font |
| `tables` | Table element: adding it, editing cells (Tab, Enter, Esc, a row added past the end), picking a cell, rows and columns, row / column / cell styles, number formats, borders and stripes, column widths, the `.gl` format (escaped `|`, line breaks) read back, CSV import, a linked CSV that changes, unlinking, pasting spreadsheet cells, export |
| `open-file` | Started with a `.gl` file (double-click): the page asks the backend for it and opens the project; without one the start screen stays |
| `update-notice` | "A new version is available": the notice and its buttons (Download, Skip this version, Don't check, ×), the version and checkbox on the start screen, no notice when up to date |
| `paste-drop` | In the app (fake backend): Ctrl+V of a screenshot, of copied image files or of text (a new text box) through the backend, Ctrl+C replacing the system clipboard, Ctrl+V in a text field left alone; dropped files never opening in the window (also when given only as `file://` uris, or as a web address), images added where dropped and linked to the original (also when the backend sends the drop, without duplicates), replacing a figure, non-images refused, text dragged into a text field left alone |
| `arrange` | Align on the slide and to each other, distribute, undo, layer order (buttons, disabled states, Ctrl+[ ]), locking (no drag/arrows/align, a drag on it selects with a rectangle, a click selects it, `locked:yes`, Ctrl+Shift+L), smart guides while moving, resizing and moving several, Alt to place freely |
| `golden` | `app.py build` (headless, the real backend, through `compile.html`: no editor loaded): the decks of `tests/golden/decks/`, the tutorial and the example export exactly as `tests/golden/expected/` (inlined libraries left out); the project left as it was; linked tables, plot data and figures following their originals (outside the project) before compiling, their copies updated, the `.gl` not written; the same HTML twice; `--pdf`; a missing file; `--help`. `GOLDEN_UPDATE=1` writes new expected files |
| `code-editor` | The code editor's providers (`code-editor/`): asked in order, directive names gathered from all, the format's / the document type's (its editor's `source` part, through `providers/doctype.js`) / macros' / layouts' / variables' / plot's suggestions, Ctrl+click definitions, a provider added and removed from outside; and the registry run in Node, without the app |
| `architecture` | The import rules between folders (no browser): no new breach beyond `tests/e2e/architecture-known.txt`, and no line there that no longer happens; the compile page reaches no editor or interface, and draws the same element types as the app |
| `format-node` | The `.gl` format in Node, no browser (`core/gl/`, `elements/lang.js`): every test file reads and writes back stably, and the elements whose type has a language come out as in the app |
| `file-format` | The `.gl` files in `fixtures/` (and your local `Slides/` projects, if present) parse, keep their content and round-trip; friendly errors |
| `bindings` | Settings given by formulas of the variables (`core/bindings.js`, `"=…"`): read and written, computed, typed in the panel with suggestions, a plain number replacing one, a drag moving the formula's constant, visibility conditions, a slider moving them on the canvas and in the exported HTML |
| `choice-files` | A choice's options from a file (a CSV's header or a column's values, a JSON's keys), a plot's column picked by a variable (`y:"=run"`), names picked by others in formulas and text (`results[opt].acc`) |
| `circles` | Circles by centre and radius (`kind:circle`, `cx` / `cy` / `r`): drawn from them, growing about the centre when `r` follows a slider, moved and resized by their centre and radius; a slider starting outside its range starts at the nearest end |
| `colorkey` | The colour key (`elements/colorkey`) and colour formulas: keys and their colours, its variable (`runcol.adam`, `runcol.shown`), the clickable legend, plots and objects coloured by it, `palette()` and `cmap()`; the panel, the .gl, the export |
| `caches` | The drawing caches (`core/caches.js`): thumbnails, typeset texts, plots and pictures kept; turned off and on (Ctrl+K), remembered; what invalidates them (`core/events.js`) |
| `edits` | An edit committed (`editor-core/edits.js`): what changed found by comparing, one undo step per change, the redraw asked (a panel being typed in kept) |
| `export-paths` | An exported HTML names no path of the computer it was made on (pictures and data embedded, links to originals left out) |
| `functions` | Functions (`.function {name}`, `core/inlineCalls.js`): called on words by name or in order, from the project or a library, written back as typed; the source view colours, suggests and goes to them |
| `inline-styles` | Styles on words (`.style key:value {…}`, named text styles): drawn as spans with variables, math and Markdown inside; on a whole box; headings, table parts and plot labels taking text styles; the export |
| `live-preview` | Typing in a box shows the words' look (bold, colours, sizes, headings, equations typeset), their marks only where the cursor is; the box's own Ctrl+Z; the format bar's fonts |
| `live-fixes` | Small things the live engine and the format get right: hidden connectors, a script plot's title, reversed axis limits, a slider's range |
| `share-zip` | 📦 Share as a zip: the dialog, what is written (no path of this computer, outside files copied in, fonts), links to originals removed or made relative |
| `short-elements` | Elements written by their type alone (`.text …`): a talk written so opens; the source view finds and colours them |
| `slide-starts` | Inputs start where their slide sets them at each visit: on the canvas, thumbnails and the exported HTML |
| `source-menu` | The source view's right-click menu: Open a project file or its folder |
| `home-manage` | The start screen's housekeeping (`ui/homeManage.js`, fake backend): ⋯ forgets a recent or moves its folder to the Trash after "Are you sure?" (folder, files, size; a refusal said), the dialog's focus; Downloaded components with their sizes and bars, removed after asking; the Import button's format icons |
| `zoom` | Zooming into the slide (`editor/zoom.js`): Ctrl + wheel around the pointer, the workspace scrolling, objects dragged and clicked at that zoom (handles their size), Space + drag and the middle button moving the view, Ctrl + = / - / 0 and the control, Ctrl + wheel never zooming the window, another slide size fitting again, a page without zoom |
| `connectors` | Lines attached to shapes (`core/connectors.js`): ends following their shapes, straight / curved / elbow routes, attaching and detaching by dragging an end, pasted shapes keeping their connector |
| `data-drop` | A CSV or JSON dropped on a slide (`ui/dataDrop.js`): a table, a plot (wide or long format, with a choice while presenting) or a choice; nothing copied until chosen; Enter repeats the last kind; dropped on a plot: a layer |
| `definitions` | Variables written as `.name = expression`: values, computations, records as dotted names, `keys()`, `res[pick]`; `.name` in text; the "did you mean" hint; the round trip; Project settings → Variables; the export |
| `docs-examples` | Every ` ```gl ` block of `docs/gluon-format.md` is read by the parser, and every parameter on an `.element` line is one the type reads; complete files are read back unchanged |
| `drawings` | Big paths moved to `drawings.gl` as one definition with instances on the slides (`core/drawings.js`), offered by 🗂 Project files; a path drawn from two columns of a CSV and followed like plot data |
| `equation-to-latex` | Right-click a picture → Convert to LaTeX (`elements/figure/toLatex.js`): pictures only, the component asked for first, the text box keeping the picture's id, place, step and name; undo brings the picture back |
| `example` | 📊 Example: results that update (`ui/example.js`): its folder and script; rewriting the files changes the slides; the script runs and writes what the slides read |
| `field-follow` | Formula suggestions fitting the field (`ui/formulaField.js`: numbers, colours, conditions, records), and right-click a panel field → Follow a variable… / Stop following (`ui/followVariable.js`), for objects and plot layers |
| `find-variables` | Find (Ctrl+F, `ui/find.js`) over the project's text; variables coloured in the source view, Ctrl+click to their definition, suggestions in a plot formula |
| `help` | Help (`ui/help.js`, `ui/tour.js`): the tutorial presentation opens from the start screen and is a valid project; the ? menu (a tutorial per kind of file); the shortcuts dialog changes a key; the quick tour walks through; Ctrl+E shows the .gl |
| `interactive` | Interactive ▾: checkbox, number box, text box, choice (one or several), animations; texts, booleans and lists in formulas and `\var{}`; Plots ▾; Follow a variable… and Make something follow this… |
| `layer-cards` | A plot's layer cards (`elements/plot/layerCards.js`, `core/plotLayers.js`, `core/plotSchema.js`): a change rewrites only its layer's line, hide / move / duplicate / delete, unknown settings flagged, the formula editor (colours, suggestions, errors on the line) |
| `flow` | Flow (`docs/flow.md`): objects with no position in the slide's flow, `.column` / `.row` / `.grid` as big as their content (padding, shares of a row, a grid's cells), written nested and read back the same, `.flow`, old `.glue` lines, a master's `body`, a page growing, resizing a child, the menu, Add → Flow, the panel |
| `layouts` | Glue and layouts (`core/layouts.js`, `elements/glue/`, `editor/layoutEditing.js`): objects hanging from glues, rows, columns, nesting, the layouts, the panels, dragging on and off a glue (Alt: unchanged), new slides keeping the layout, `layouts.gl`, the export |
| `markdown-style` | Headings' sizes and colour (`core/markdownStyle.js`, `.markdown`): the defaults, the line read and written (from a library too), in the editor, the export and Project settings → Defaults → Headings |
| `matplotlib` | Plots written with matplotlib and numpy (`core/mplEngine.js`): calls as layers, element-wise arrays, the same draws each time, unsupported and unsafe names reported with their line; on the canvas, with a slider, its script editor, the .gl, the export |
| `palette` | The search box, Ctrl+K (`ui/palette.js`, `ui/paletteSources.js`, `core/fuzzy.js`): the ranking, the field at the top right, what it finds (objects to add, tours, commands, places, slides, named objects, variables, macros) and running them, the most picked first; every Show me how tour (`ui/tours.js`, those types and elements bring) runs to its end, something lit at each step, the file unchanged; a scratch project when the file lacks what a tour needs; a page's tour opens a page |
| `panes` | Hiding the side panes (◧ / ◨, Ctrl+Alt+1 / 2): the canvas grows, the choice remembered |
| `plot-clip` | A plot's drawing stays inside its rectangle, also with a hidden plot of the same size first on the page (its own `<svg>`, no clip-path by id) |
| `plot-follow` | A plot's settings following variables: a layer's numbers as formulas, Visible when (the legend follows), axis ranges; the layer cards; Follow a variable… listing a plot's settings and layers |
| `plot-layers` | Every ＋ Layer template draws (fills, parametric curves, markers, error bars, histograms, bars, heatmaps, contours, arrows, log and π ticks); a linked data file followed; the export redraws them |
| `project-files` | 🗂 Project files (`ui/projectFiles.js`): what uses each file, unused ones, duplicates merged, open, delete; the sidebar's count |
| `query` | Queries (`core/query.js`, `elements/query/`): an included file's records drawn as instances of the component of their kind, where / sort / limit, in the page's flow, a list when there is no component, nothing found, written back; group with headings, `.bib`, a table, exported |
| `reflow` | A page on a phone (`core/reflow.js`, `types/page/export.js`): objects one under the other, a glue across as a column (`narrow:row` keeps it), what a shape holds kept inside it; the export switching under 700 px in a browser; `.page reflow:no`; the panel's On a phone |
| `rotation` | `rotate:N` (panel, handle, Shift 15°): drawn turned on the canvas and in exports, resized along its own sides, aligned by the box it covers, connectors on its turned sides, lines turning their points |
| `site-languages` | A site in several languages: its menu's titles translated under `.entry` / `.section`, an entry without a title showing its page's translated title; a real build (one file), the menu in the reader's language, the choice kept from page to page |
| `stepper` | A page's scroll stepper (`elements/stepper`, `core/stepper.js`): pages only, its marks on the canvas, objects at their steps on the published page (and hidden again going back), variables moving with the scrolling (in the editor too), `pin:yes`, on a phone |
| `steps-until` | Objects that disappear again (`until:`): the .gl, the panel, the step badge, the step preview, the show and the print hiding them |
| `tabs` | Several projects in tabs (`ui/tabs.js`): opening, switching (saving the one left), + for the start screen, closing; pasting from another tab brings figures, macros, styles and colours (`editor/projectTransfer.js`) |
| `text-commands` | LaTeX-style commands in text (`core/textCommands.js`): `\textcolor` (CSS, xcolor, theme, mixed), `\highlight`, `\textbf` / `\emph`…, macros using them, math left to KaTeX; the format bar (`editor/formatBar.js`) |
| `translate` | Machine translation (`core/translateText.js`, `editor/translations.js`): what must not be translated kept (math, commands, Markdown), lost marks recovered; Translate in the Translations table (download asked, `review:` marks); editing or accepting takes the mark away; the canvas and toolbar show what is to review (the backend's translator faked: `tests/backend` has the real one's pieces) |
| `tutorials` | The tutorials (`types/<name>/tutorial.js`, opened by `ui/project.js` `openTutorial`): each a valid file of its kind, links going somewhere, fitting a phone, exported without warnings; in English, French and Spanish (texts fitting their boxes in each), opened in the computer's language |
| `variables-plots` | Variables, plots and sliders: Python and LaTeX formulas giving the same numbers and running no code, `\var{…}` in text and math, the .gl, a slider moving the curve on the canvas and in the export |
| `versions` | Versions, the format (`core/gl/versions.js`): `.version {name} label: values:`, `::name:value` blocks (nested, `hidden:yes`), read and written back as they were, errors for what isn't declared, `\::`, the name a variable, `glversion:` (and older `version:`) |
| `versions-editor` | Versions in the editor (`editor/versionsUi.js`, `core/versionView.js`): a selector per version, words typed going to the version shown, shared settings unless 🌐 (↺ back), tags on what differs, a drag moving a version's own position, Project settings → Versions |
| `versions-export` | Versions in the export (`export/versions.js`): one file with every value (what differs written per variant), the menus at the top right, the first shown (`?lang=`, the last chosen, the browser's language, the default), one value fixed, a page's height and phone layout per version, PDF and presenting in the version shown, the HTML button's ticks |
| `versions-names` | Names and notes per version (`core/versionTexts.js`, `core/translations.js`, `editor/translations.js`): slides', sections' and pages' names, notes, `hidden:yes` skipping a slide; the viewer skipping it and presenting with a menu and L; one PDF per version; the Translations table (rows, typing, only missing, CSV out and in) |

### Fixtures

`tests/e2e/fixtures/` holds test projects:

- `everything.gl` uses every feature of the format (palette, defaults, styles, a macro definition, groups, paths, overrides, escaped body lines, speaker notes, build steps, sections, author and date, a master slide).
- `legacy-unindented.gl` is in the format older versions saved (text bodies not indented).

If a change to the format makes `file-format` fail, either the change broke reading old files or the fixture needs updating on purpose.

### Writing a new suite

Copy a short suite (e.g. `panel-labels.mjs`) into `suites/`. The essentials:

```js
import { launchBrowser, BASE_URL } from '../helpers.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const out = [];
const check = (name, ok, details = '') => out.push(`${ok ? 'PASS' : 'FAIL'} ${name}${details !== '' ? ' — ' + details : ''}`);

await page.goto(`${BASE_URL}/index.html`);
await page.evaluate(async () => (await import('/ui/project.js')).openSampleProject());
// ... act like a user, then:
check('something works', true);

console.log(out.join('\n'));
console.log('--- errors ---\n' + (errors.join('\n') || '(none)'));
await browser.close();
```

Suites can import the app's own modules inside `page.evaluate(...)` (as above) to set up a situation quickly or to read the state. Screenshots go to `tests/e2e/output/` (ignored by git).

## Backend tests (`tests/backend/`)

Plain Python `unittest` tests that call the backend modules directly, in temporary folders:

| Area | Checks |
|---|---|
| Project files | save/load round-trip, empty files, side files can't escape the project folder |
| Figures | import into `figures/` with unique names, re-importing, loading as data URIs, saving pasted images, re-copying linked figures whose original changed |
| PDF | the image-based PDF fallback produces one page per slide |
| Fonts | style names, licences of built-in fonts, restricted fonts are not embeddable, project fonts, system font list |
| User settings | recent projects (missing ones dropped), inspector settings — in a temporary config folder, never your real one |
| Snap environment | variables leaked by snap terminals are removed, normal environments untouched |
| Desktop | the clipboard image as a PNG data URI, copied image files as paths, text, which navigations would leave the app, the fallback without GTK, dropped file paths taken once and forgotten when old |
| Updates | version comparison, newer / same / older release, a skipped version, the check turned off (no request), offline |
| Beamer import | a small talk using each feature (`fixtures/beamer/`): size, metadata, sections and section slides, master with title bar and page number, formatting, math and notes, overlays as steps, alternating images, nested columns, boxes, tables, citations, bibliography, macros; from a `.zip` (and a zip entry can't escape), errors |
| Slidev import | a small deck (`fixtures/slidev/`): included pages, hidden slides, separators, KaTeX macros, cover background, title and notes, MDC spans, grids and two-cols as columns, tables, clicks as steps (also in a grid), absolute boxes and arrows placed exactly, from a `.zip` |
| PowerPoint import | a deck built by `pptx_fixture.py` (python-pptx): size and metadata, layouts as masters with their shapes, background, sections, notes, bullets/numbering/formatting/links, shapes, lines, tables, groups, pictures, click animations as steps |
| PDF import | a PDF built by `pdf_fixture.py` (PyMuPDF; skipped without it): text runs, colours, sizes, shapes, ellipse, line, math and dense drawings as pictures, the master with logo and page numbers, overlay pages merged into steps, the other two modes |
| Keynote import | a `.key` written by the test (its archive's objects): slides, texts, shapes, pictures, indented paragraphs; with its `.pptx` export: gaps filled from the `.pptx`, another talk's `.pptx` ignored |
| Quarkdown import | a small `.qd` talk: page breaks, titles, math, variables, the talk's own functions (one calling itself expanded once), boxes, rows, fragments as steps, notes, the master with page numbers, includes, unknown functions kept; a `.text` line in a paragraph, two sizes on a line, a zipped folder |
| PowerPoint details | text looks inherited from layout, master and theme; freeforms as paths, gradients, outlines, dashes; Office math (OMML) as LaTeX that KaTeX reads |
| Talk's PDF | texts placed where the compiled PDF has their words, colours, fonts and opacity; Slidev with its PDF (highlighted rows, v-marks); fonts copied when their licence allows; equations from pictures; STIX fonts as equations |
| References | references written in slides become `\cite` and BibTeX entries (two works of one year kept apart), Crossref only completing the same work |
| Import sources | which file is the talk among several files, folders and zips; the formats' tables agree (backend and page); a failed import leaves no folder |
| Examples | each example talk of the import dialog imports |
| Storage | a recent forgotten; a project's own folder moved to the Trash, any other refused (home, standard folders, other projects, a git repository, anything a project does not hold); the downloaded components measured and removed |
| Extras | the PDF component download: a wrong file is refused (nothing installed), a pinned wheel per system matching `uv.lock` |
| Tables (CSV) | delimiters and quoting, reading, linking into `data/`, refreshing a changed original |
| Presenter view | the audience window: which screen it goes to, full screen or not, messages both ways, closing (pywebview faked) |

Tests that need something the machine may not have (a TrueType font, the downloaded built-in fonts) are skipped rather than failed.

## What is not covered

- The **real desktop window** (pywebview + WebKitGTK): the end-to-end tests use Chrome with the same page. GTK-specific behaviour (native dialogs, the snap environment fix in practice, the real clipboard and drag and drop) is checked by hand.
- **Vector PDF export** end to end (it needs a headless Chrome writing a file): its HTML input is covered by the suites; the PDF step was checked manually.
