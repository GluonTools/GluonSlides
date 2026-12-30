# Developer notes

How the code is organised and how to extend it. To run and test it, see [Getting started](../README.md#getting-started) and [Tests](../README.md#tests) in the README, and [tests/README.md](../tests/README.md).

## Architecture in one minute

```
app.py              launcher: snap env fix, library download, the window, --self-check / --smoke-test / --debug
main.js             entry point: wires index.html controls (data-action) to the modules
compile.js, compile.html  `app.py build`: a project to HTML without the editor
index.html, style.css, text-styles.css

layouts/default.gl  the slide layouts that come with the app (read at start by core/layouts.js)

types/              document types (.project … type:slides), each a module of its own: the rest
                    of the app asks a type (core/gl/doctypes.js, export/doctypes.js,
                    editor/docEditor.js) and never tests its name (the architecture suite checks)
  index.js          one import per type's language (the format)
  exports.js        one import per type's export (the app and the build)
  <name>/lang.js    its directives, read and written; what it is (noun, kind, can…) (no state, no DOM)
  <name>/export.js  its HTML (registerDocExport: export/doctypes.js)
  <name>/tutorial.js  its tutorial (a .gl text, or a site's files)
  <name>/editor/    its editor parts (registerDocEditor: editor/docEditor.js), loaded by main.js;
                    source.js its lines in the source view, tours.js its "Show me how" tours
  page/editor/minimap.js  a page's minimap and outline
  page/sheets.js    a page's PDF on A4 sheets, no object cut at a sheet's end
  site/site.js      a site's list of files: order, sections, each page's menu
  slides/editor/    the slides type's editor parts:
    slideList.js      the sidebar: thumbnails, sections, reordering; choosing, adding, deleting slides
    masters.js        the master under a slide on the canvas; editing a master; a slide's master
    slidePanel.js     the panel with nothing selected: section, master, layout, speaker notes
    steps.js          builds: an object's step fields and label, what the step view steps through
    layouts.js        a slide's layout: the panel's pictures and parameters, editing and saving layouts, a master's layouts
    pages.js          copying and pasting slides (Ctrl+C / X / V with no object selected)

core/               the model and what works on it (no editor UI)
  state.js          the open document (`state`) and the .gl <-> state boundary
  project.js        a project as an object of its own (from a .gl and its files), not opened
  registry.js       element plugin registry + contract validation
  gl/glformat.js    the .gl format: serializer and parser, driven by each element's gl block
                    and by the file's document type
  gl/doctypes.js    the document type registry and its contract
  render.js         shared styling, Markdown/KaTeX rendering
  texSpans.js       where a text's braces and math are (braceEnd, mathSpans), read one way everywhere
  background.js     a box's bg: a colour or a gradient (theme colours as its stops), read and written
  factoring.js      after an import, what repeats offered as the project's own (colour macros, text styles, components)
  inkFit.js         after an import, each text moved so that its words land where the talk's PDF has them
  textCommands.js   \textcolor, \highlight, \textbf ... and text macros in text
  inlineCalls.js    styles on words (.style key:value {…}, .<text style> {…}) and functions (.<function> {…}): found, expanded to spans / bodies (pure; render.js gives it the project)
  fields.js         \slidenumber, \sectiontitle, \tableofcontents ...
  citations.js      BibTeX parsing, \cite and \printbibliography
  bibPages.js       long reference lists continued on extra slides
  defaults.js       project defaults and named styles (the cascade)
  colors.js         theme colours (palette), colour values with opacity
  fonts.js          built-in, project and system fonts, licences
  geometry.js       drag/resize/snap math, smart guides, rotation
  arrange.js        align, distribute, layer order, lock, rotated boxes
  connectors.js     lines attached to shapes (from / to / route)
  variables.js      variables: .vars values and files, \var{…} in text, slider values
  liveEngine.js     no imports (inlined into exports): formula readers (python, latex),
                    the safe calculator, colours and colour maps, results kept, live
                    updates (liveUpdate: an element adds its part with registerLive),
                    sliders and inputs, connectors in a page, animations
                    (the plots: elements/plot/plot.live.js; the matplotlib reader:
                    elements/plot/plot.mpl.js)
  (ui/followVariable.js: right-click "Follow a variable…" / "Make something follow this…")
  bindings.js       settings given by formulas of the variables ("=…"): values, the
                    constant moved by a drag, live updates while a slider moves
  plotSchema.js     each plot layer's settings (types, defaults, help): read by the
                    layer cards, the source view's suggestions and the checks
  plotLayers.js     a plot's body edited one layer at a time (rewrites only what changed)
  plotData.js       CSV files plots draw: read, cached, followed
  steps.js          builds: step / until
  masters.js        master slides
  macros.js         components (macros in the code): definitions, instances and overrides
  builtinMacros.js  the app's own macros (Powered by), in every project, never written to its
                    files; builtinAssets.js their images, generated by
                    packaging/make_builtin_assets.py
  shortcuts.js      the changeable keyboard shortcuts (commands, default keys, matching)
  pyApi.js          the Python side (window.pywebview.api): there, or awaited
  prefs.js          interface choices kept between runs (panes, shortcuts, tour seen)
editor-core/        the editing session of the open document, for any document type
                    (imports core/ only); index.js is its API
  session.js        where the editor is (slide, master, entered group) and the selection
  history.js        undo / redo
  edits.js          commit() / change(): the one way an edit is committed (what changed, by comparison; the redraw asked)
  saving.js         what each commit records (formulas, undo, autosave), the save indicator
  liveText.js liveTokens.js  typing in a box: the words' look shown, their marks only where the cursor is
editor/             the editing UI
  editor.js         the canvas (the page being edited), groups, adding objects, drawing
                    after a commit (renderEditor); for any document type; provides
                    elements' editing with its services (elements/host.js); re-exports
                    what moved to its two parts below
  propertiesPanel.js  the properties panel: what it shows, a value typed (updateProp),
                    styles, the macro and arrange sections
  canvasHandles.js  the mouse on the canvas: handles, rotating, lines attached to shapes,
                    select / drag / resize / double-click (renderInteractiveElements)
                    new objects: addElement(type, variant, { at }) (no at: the middle of
                    the view, free; at: its top-left there, hung from the glue there)
  docEditor.js      what a document type adds to the editor (the contract at its top)
  clipboard.js      cut / copy / paste / delete, and the editor's key handler
  projectTransfer.js  what pasted objects bring from another project (figures, tables, macros, styles)
  toolbar.js        the toolbar, built from the registry's categories and variants
  tools.js          drawing tools (lines, curves, freehand, boxes)
  marquee.js        rectangle selection
  zoom.js           zooming into the slide (Ctrl+wheel, keys, the control), the workspace scrolling, panning
  groupOps.js macroOps.js   group / ungroup; make and detach components
  formatBar.js      the bar over selected words (bold, italic, colours)
  addHere.js        right-click → Add here: the toolbar's kinds, then their entries, or the search
                    box; the object at the click, hung from the glue there
  pickUnder.js      objects under others: right-click → Select (the list under the pointer),
                    Tab / Shift+Tab
  textAutocomplete.js  the suggestion list in text boxes (the bodyText providers)
  fileDrop.js       files dropped on the window
  projectChrome.js  the project-wide controls (theme, slide size, grid, citation style), canvas grid
  inspector/        the .gl source view (bottom drawer)
    index.js          drawer + two-way sync with the canvas; goes where a Ctrl+click points
    providers/        what the code editor knows of the project, registered in order (index.js):
                      plot, text (citations, variables, fields), layouts, the document type's
                      (doctype.js: the open type's `source` part), format, macros
    glNavigation.js   line <-> slide/element mapping
    settings.js       inspector settings + popover
    contextMenu.js    the right-click menu (Go to Gluon file, element entries, addCanvasMenuItems;
                      openMenu for menus of its kind)
code-editor/        the .gl code editor, knowing only text (no app module): what it
                    suggests, colours as variables and goes to comes from providers
  codeEditor.js     CodeMirror 5 wrapper + .gl syntax mode
  tokenizer.js      the .gl tokenizer used by the syntax mode
  providers.js      the provider registry (contract at its top), directive names, glHints
  params.js         suggestions for key:value lines, for providers
ui/                 windows, dialogs and chrome
  project.js        create / open / sample project, recents, start screen
  tabs.js           several projects open in tabs
  panes.js          hiding and resizing the side panes
  modals.js         new-project, components and bibliography dialogs
  projectSettings.js  Project settings (presentation, defaults, styles, colours, versions)
  importTalk.js     Import Talk dialog
  importFormats.js  the formats a talk is imported from, one table (backend: importers/formats.py)
  formatIcons.js    an icon for each of them (our own drawings, not the products' logos)
  homeManage.js     start screen: a recent forgotten or moved to the Trash, the downloaded components' sizes
  present.js        Present / presenter view from the editor
  busy.js           busy bar, placeholders, progress bars
  colorPicker.js selectMenu.js   colour fields; styled dropdowns
  updateNotice.js   "a new version is available"
  help.js           the ? menu and the keyboard shortcuts dialog
  tour.js           the spotlight that runs a tour
  tours.js          "Show me how": the tours (and those types and elements bring)
  palette.js paletteSources.js  the search box (Ctrl+K) and what it finds
  headless-bridge.js  only for `app.py build`: the page's calls to Python go to the build
elements/           one folder per element type, each self-registering
  index.js          one import per type (the app: the whole element)
  drawing.js        every type's language and drawing only (compile.html)
  host.js           what elements' editing asks of the editor (colour field, redraw, busy
                    overlay, go to a variable, formula input): the editor provides it
  fields.js         property panel controls from a language's parameters
  clickedWord.js    double-click: the clicked word selected in the source
  text/ shape/ figure/ path/ columns/ table/ group/ macro/ plot/ slider/ inputs/ animation/ stepper/
                    (plot/layerCards.js: a plot's layers as cards in its panel)
  figure/toLatex.js   "Convert to LaTeX" on a picture
export/
  html.js           the interactive HTML presentation
  pdf.js            vector PDF via headless Chromium
  index.js          export buttons -> files in the project folder
present/
  viewer.js         the slide show (inlined into every exported HTML)
  audience.html     the audience window of the presenter view
backend/            Python, exposed to the page as pywebview.api
  api.py            the Api class: every call the page makes
  project_io.py dialogs.py figures.py tables.py variables.py fonts.py pdf_export.py
  presentation.py   presenter view: the second window
  desktop.py        system clipboard, dropped file paths, --debug logging
  net.py            HTTPS with the system's certificates
  updates.py        checks GitHub for a newer release
  user_settings.py  recents, inspector settings, interface prefs (~/.config/gluonslides)
  storage.py        the downloaded components' sizes and removal; a project's own folder moved to the Trash
  vendor_libs.py    downloads JS/CSS libs listed in dependencies.yaml
  build.py          `app.py build`: a project to HTML / PDF without the window (below)
  snap_env.py       undoes env leaked by snap-packaged terminals
  importers/        Import Talk
    __init__.py       finding the sources, running the importer, the PDF and equation steps
    formats.py        the formats in one table (labels, extensions, where a tool writes its PDF)
    beamer.py slidev.py quarkdown.py pptx.py keynote.py pdf.py   one converter per format
    pptx_text.py      PowerPoint text looks inherited from layout, master and theme
    pptx_draw.py      PowerPoint freeforms and connectors as SVG
    omml.py           Office math (PowerPoint, Keynote's .pptx export) -> LaTeX
    combine.py        a Keynote .key with its .pptx export: the .pptx fills the .key's gaps
    groundtruth.py    the compiled PDF as ground truth (positions, sizes, colours, fonts, missing figures)
    references.py     references written in the slides -> \cite and BibTeX (Crossref optional)
    equations.py      pictures of equations -> LaTeX text boxes
    latex_ocr.py      the LaTeX-OCR model with onnxruntime + numpy
    extras.py         optional components (PyMuPDF, the equation model): download and load (sizes, removal: storage.py)
    model.py          the slide / element dicts importers return, colours, lengths
    progress.py       how far the running import is
examples/imports/   the import dialog's example talks, one per format (build_examples.py makes them)
packaging/          the installable app: PyInstaller recipe, build.py, icons, installers
tests/              e2e/ (the editor in headless Chrome), backend/ (Python unittest)
```

The in-memory model is plain JS objects; `.gl` is a projection applied only at the file boundary (`serializeProject` / `deserializeProject`), which keeps rendering, selection, and history logic format-agnostic. Element modules mostly talk to the editor through DOM events (`slide-content-changed`, `slide-thumbnail-changed`); the imports they still make of `editor/` and `ui/` are listed below, to be removed. Importers return the same slide and element dicts as the editor's state (`backend/importers/model.py`); the page gives ids to the elements that have none and writes the `.gl` file.

## Document types

A `.gl` file says what kind of document it is: `.project {Talk} type:slides` (no `type` means slides). The language is shared: the header, variables, palette, defaults, styles, macros, layouts and every element read and write the same way whatever the type. A type adds the directives that hold the elements and says how they are read and written; for slides, `types/slides/lang.js`: `.master`, `.section`, `.slide` and `.notes`. `core/gl/glformat.js` reads the type from the `.project` line first, then hands those directives to it, and asks it to write its part after the language's own blocks. The contract is at the top of `core/gl/doctypes.js`; `types/index.js` registers the types (one import each), and the source view colours their directives (`setDocumentDirectives` in `code-editor/tokenizer.js`) and suggests them (each type's editor `source` part, `types/<name>/editor/source.js`, asked through `editor/inspector/providers/doctype.js`).

A type is a module (`types/<name>/`), and nothing outside it tests its name: the rest of the app asks it. Its language (`lang.js`) says what it is: `noun` (what a page of it is called: 'slide'), `kind` and `icon` ('presentation', for New presentation), `onePage` (one page per file, titled as the file), `can` ({ present, preview, pdf, folder, reflow, footer }: `docCan(name, what)`), `newFile(name, h)` (a new file's own data; `h.starter` when the user made it with New, not a tutorial or a test, with `h.builtinInstance(name, w, h)` to place a built-in macro: a presentation's second slide with Powered by), `keeps` (what it holds besides the format's: a site's list); `placeName` names a page for messages and links. Its export (`export.js`, registered with `export/doctypes.js`; contract at its top): `html(p, shared, opts)` (`export/html.js` makes what every type shares: styles, math, fonts, the versions' menu, the live script) and, for a type made of other files, `files`, `nav` and `folder`; `menuTitle` / `menuTitles` (its title in a site's menu). Its editor parts (`editor/docEditor.js`): the sidebar and canvas parts below, plus `source`, `tutorial` (opened by `ui/project.js` `openTutorial(type)`), `tours` and `paletteEntries` (what the search box finds in it: slides, headings). `tests/e2e/suites/architecture.mjs` fails on a comparison with a type's name outside `types/` (declaring one is fine: an element's `docTypes: ['page']`). A file whose type isn't registered is refused with a message naming it.

The editor works on "the page being edited" and asks the open document's type for the rest through `editor/docEditor.js`: its sidebar, how the canvas sits in the workspace, where a new object goes, what is drawn with the page (a slide's master), marks on objects (steps), its panel parts and panel events (a slide's layout), the keys that move between pages and when they don't apply (a master being edited), copying and pasting pages (`copyPages`, `pastePages`), and where search looks (`places()`: a deck's slides, then its masters). Hanging objects from glues stays the editor's (`editor/layoutEditing.js`, any type); the source view finds pages by each type's `container` directive. The slides type's parts are in `types/slides/editor/` (registered by its `index.js`, loaded by `main.js`). The editor never imports a type (the architecture suite checks it); `document.body.dataset.docType` says which is open, for the stylesheet (a page hides Present and the slide size).

The second type is the **page** (`type:page`): `types/page/lang.js` (one `.page`, kept as `project.slides[0]` so the generic code works on it unchanged), `types/page/editor/` (the minimap, `minimap.js`: the page drawn small with `buildStaticElement` and a frame on the part shown, redrawn through `refreshCurrentPage`, resized through `fitSidebar`; the outline, a canvas that fits the width and scrolls, a screen past the page's end and more as you scroll: `fitCanvas`, the end marked: `decorateCanvas`, "Appears when scrolled into view": its `step`), `types/page/export.js` (dispatched from `getExportHtmlString`: the page scaled to the reader's width, and under `NARROW.below` switched to the layout `core/reflow.js` `narrowLayout` works out for a phone (rows stacked, glues as columns through `arrange`, texts measured with `textHeight`; written as `.gl-narrow` CSS, a scaled object drawn at its size with `scale`), reveals with an `IntersectionObserver`; scroll steppers (`elements/stepper/`, rules in `core/stepper.js`: an object is in the smallest stepper holding its top left, `stepperOf`): the export marks its objects `data-glin` / `data-gls` / `data-glu`, a script toggles `gl-step-off` by the step at the middle of the window, pins with `translate`, and sends the progress to the live engine (`gluon-stepper`, values by `animationAt` with `step` added); in the editor the page's canvas sends `page-scrolled` (the part shown) and the stepper sets its variables live; a type limited to some documents says `docTypes` (the toolbar filters on it); the animations' engine is the slides', told the page is "slide 0, every step" and skipping what isn't revealed yet) and its lines in the source view (`types/page/editor/source.js`, asked when the file's `.project` line says `type:page`: `ctx.docType()`). Its height follows its content: a type's optional `size(project)`, applied by `applyDocumentSize` (`core/state.js`) on loading, after each edit, before drawing and exporting. The third type is the **site** (`type:site`, `types/site/`): no containers, its lines in `project.site.items` (home, sections, entries, in order); `types/site/site.js` orders and edits them (`moveItem`: a section with its pages, `setHome`, `moveToSection`) and makes each page's menu (`siteNav`, addresses relative to the page); `types/site/export.js` `buildSite` exports every file with it, for a folder of files: all in one folder next to the site (`siteFolderName`: `site.gl` → `site_html/`), named by `siteFolderFiles` (home `index.html`, the others by name, `-2` when taken), every relative `href` / `data-gl-link` that reached a site file next to its `.gl` rewritten to its name there (`build --files`: `compile.js` returns `{ folder, files }`, `backend/build.py` writes them, under `-o` if given; the app's Export HTML → A folder of files; `save_text_file` makes the folder). The default export is one file (`export/bundle.js` `buildBundle`): the project (a site: its pages, with the menu) and every `.gl` reached through links, each exported as alone, kept in a shell that shows one at a time in a frame (`srcdoc`), switching on the frames' `gluon-link` messages (`export/links.js`), with `history` for the address (`#key`) and Back; `<style>`/`<script>` blocks over 2 kB shared by the files are stored once; paths are relative to the files' common folder. A file linking to nothing is its own export, no shell. `ui/preview.js` (▶ Preview, pages and sites) shows that bundle in a full-screen frame built from the open project (`bundleOpenProject` in `export/index.js`: unsaved changes included), with a width switch. The HTML button's choice (one file / a folder of files, pages and sites) is `ui/exportMenu.js`. **Share as a zip** (`ui/shareZip.js`, the 📦 Zip button): `export/share.js` `planShare` (pure, unit-tested) takes the `.gl` files the one-file export would hold (`collect` in `export/bundle.js`), each with its text, its imported libraries' texts and the other files to take, and returns the zip's texts and the files to copy: the files every element names (`files(el)` of its lang, the plot's layers' `data:` included; `fileRefs`), Markdown images, variable files and imports; one outside the common folder copied in (`shared/`, `figures/`, `data/`) and its path rewritten; the links to originals (`originalPath:`, `original:`, a `link:` to a file outside, on directive lines only) removed (mode `local`) or made relative to the `.gl` (mode `relative`; one on another drive removed). `backend/share_zip.py` writes it (no path outside the zip). The backend follows an original written relative to the project (`projectfiles.original_path`). Linked files: each element type says once which files it copied from elsewhere and the original each follows, in its lang's `links(el)` (`[{ copy, original, kind: 'figure' | 'table' | 'data', follow }]`, core/gl/elements.js); `core/projectLinks.js` `projectLinks(p)` gathers them (the project's variable files too) and every list reads it: `linkedCopies` (sent with each link, so a file linked again reuses its copy), the refreshes (`core/linkedFiles.js` figures and tables, `core/plotData.js` data files), Project files. An element's 📄 button for a data file is `elements/dataFile.js` `pickDataFile`; the backend follows every kind of original through one function, `projectfiles.follow_original` (newer or another size: copied; `untrusted` otherwise answered). A test (e2e `local-files`) fails when a type with an `original` parameter has no `links`. Where the backend reads and writes: `backend/sandbox.py`. The roots are the folders of the projects the user opened, made or imported (registered by the backend itself: `open_project_at`, the open dialog, `create_project`, `create_example_project`, `scratch_folder`, `import_talk`, `build`), and every `Api` method naming a folder checks it (`@guarded`, `check_root`; real paths, so a symbolic link pointing out is outside). A path a project names goes through `sandbox.local` (in its folder only). Files from elsewhere are copied in (`projectfiles.copy_into`) only when picked (dialogs, drops, clipboard file paths), in a root, or trusted; linking one trusts it for that project (`user_settings` `trusted_originals.json`). Refreshes answer `untrusted` (originals outside, on this computer, not trusted): `core/untrusted.js` gathers them and `ui/trustOriginals.js` asks once per project and session (`trust_originals`); a build names them in a warning (`--trust-originals` follows them all). `open_file_with_system` opens only documents (`OPENABLE`) and folders in a root. An exported HTML names no path of the computer either: pictures and data are embedded, and a plot's layers keep only their file's name, without its original (`withoutPaths` in `elements/plot/plot.render.js`; checked by `tests/e2e/suites/export-paths.mjs` for every kind of linked file). The **button** element (`elements/button/`) is the element for actions: its click is its `link:` for now (`export/links.js` also presses a focused `.gl-button` on Enter / Space); pasting a copied link offers a button or a text (`editor/linkClipboard.js` `pasteAsButton`, `pasteAsText`; Ctrl+V on the canvas: a text). Its editor parts draw no canvas (`fitCanvas` returns true, `beforeCanvas` shows the cards: click, double-click, drag, right-click through `openMenu` of `editor/inspector/contextMenu.js`). Links made by copying: `editor/linkClipboard.js` (the canvas menu gets its entries through `addCanvasMenuItems`; tabs and the site's cards call `copyLinkTo`). Links (`core/links.js`): an object's `link:` and the Markdown links in texts; `parseLink`/`exportHref` (a `.gl` exports as `.html`), `checkLinks` for the build (`compile.js`); `core/render.js` marks them (`data-gl-link`, `data-gl-name`, text links' `data-gl-target`); `export/links.js` follows them in the exported file; `editor/links.js` in the editor (the 🔗 badge, Alt+click, the panel's Open; a type's `showElement` part brings the object into view). Files share a look through theme libraries (`core/theme.js`): a library's `.palette`, `.markdown` (headings' sizes and colour: `core/markdownStyle.js`, CSS synced into the editor by `renderEditor` and added to the exports' text styles), `.defaults`, `.style` are kept by file (`p._libraryThemes`, merged into `p.theme`), never written in the project file; `palette(p)`, `projectStyle`, `getStyle`, `styleNames` put the project's own on top. The start screen creates either (`createProject(name, folder, type)`), and the recents carry each file's type (read from its `.project` line by the backend). **Versions** (`.version`, `::name:value` blocks: `core/gl/versions.js`, in `core/gl/` because `*.lang.js` may import only from there): the editor's choice is `state._versionChoice` (never saved; `chosen(p)` puts it over the defaults, and variables read it). An object is seen in the version shown through `core/versionView.js` `versionView`, a Proxy: reading gives the version's values; writing its words (`isWordsKey`: a plain-text body, `WORDS_PARAMS`) in a version other than the default goes to that version's block (`targetBlock` makes missing blocks in the order versions are declared), a key a block already gives goes to that block, anything else to the object. `forDrawing` (`core/defaults.js`), the editor's `updateProp` and its panel all go through it, so the canvas's own text editing needs nothing else. A drag lifts what a version gives for x/y/width/height onto the object while it moves and puts it back after (`liftVersionGeometry`, `settleVersionGeometry`). Columns and tables (bodies their type reads) give a version's words through their lang's `versionBody(el)` (what a block holds: a column's words, a table's rows) and optional `readVersionBody(text, out)` (columns: the words over the object's widths); they are edited in place, so in a version other than the default the view hands out a working copy of the body, written into the block by `flushVersionEdits` (called first thing at each commit, `recordChange`); what in it is not words goes to the object through the lang's optional `shareFromVersion(value, el)` (columns: a column's width, shared by every version). `combos`, `comboKey` and `withChoice` (the project shown in a version while a function runs) are in `core/gl/versions.js`, for the exports and the Translations table alike. Macro parts: an override's text may hold blocks (`core/macros.js` `overrideBody` splits them onto the expanded part, `diffElement` writes them back). `editor/versionsUi.js`: the toolbar's selectors, canvas tags, the panel's 🌐 / ↺, right-click → See in version…; `core/versionEdits.js`: what Project settings → Versions does (blocks follow renames, removals); `core/languages.js`: languages' names. The export (`export/versions.js`): `exportedValues` (the dialog's ticks, `'shown'` for PDF and presenting, else all), every combination drawn through `withEachCombo` (the choice set, formulas applied, a page's height and `narrowLayout` worked out in each), objects merged by `mergeVariants` (the same in all: once; otherwise each variant tagged `data-glv` with its combinations' keys, `lang=fr&audience=expert`); `versionsMenu` gives the top-right menu and the script setting `html[data-glversion]`, `gl-von` on the variants shown, `window.GLUON_VERSION` and the `gluon-version` event (the live engine sets the variables, a page refits); a page's narrow CSS is scoped by `html[data-glversion]`. `pageHeight` (types/page/lang.js) reads the version shown. Names and notes: `.slide` / `.section` / `.page` are body directives whose body is name blocks (`readNameBlocks`, `nameBlockLines`: the name in `params.title`, so `inVersion` / `slideIn` resolve it); a section's blocks live on its first slide (`slide.sectionVersions`); notes keep their blocks in their text (`splitNotes`, `joinNotes`, `notesIn`). `core/versionTexts.js` reads and writes them in the version shown (the slide list, the panel, `core/fields.js`). The export drops a slide skipped in a combination from it (the slide div tagged `data-glv` with the combinations it is in, numbering per combination) and writes the notes per combination when they differ; `present/viewer.js` skips slides not in the version shown (`skipped`, `nextShown`), reads the notes for it, builds the presenter's menu from `window.GluonVersions` (`versionsMenu`'s script: `set(choice, from)`), L cycles the language, and the windows tell each other (`gluon-control` action `version` / `gluon-version`; ui/present.js relays them and starts the next view in the last one). PDF per version: `export/index.js` `exportPdfPerVersion` prints each combination with the editor shown in it. The Translations table: `core/translations.js` (`translationEntries`: a row per piece of text and context, read and written with the project shown in that language, so writes go through `versionView` / `versionTexts`; `translationsCsv`, `applyTranslationsCsv`), `editor/translations.js` the window. Machine translation: `backend/translator.py` (Argos Translate models run by CTranslate2 and SentencePiece, downloaded on first use into the extras folder like the other optional components: `missing`, `install`, `translate`; a pair without a model goes through English; `Api.translate_texts` answers `needs_extra: "translate:en:fr"` until they are there, `install_extra` downloads them), `core/translateText.js` (`prepareText`: each line's words a segment, what must not be translated swapped for `{0}`, `{1}`…; words inside marks around them (`**…**`, `\textbf{…}`, a link's text) translated as a segment of their own and put back as one mark, and the sentence also sent with them in place: their translation found in it (whole words, a leading article dropped) is wrapped there instead, keeping its grammar; `translateTexts` sends the segments, puts the marks back and translates piece by piece a segment whose marks the model lost), `ui/extraDownload.js` (the download's question and progress). A machine translation is marked `review:` on its block (`core/gl/versions.js` `toReview`, `setReview`: `yes`, or the pieces still to review: `content`, `label`, `col:2`, `cell:1,2`); `inVersion` ignores it; `versionView` takes it away when words are written (`wordsPiece`, `changedPieces` for columns and cells edited in place), `versionTexts` when a name or notes are set; rows of the table have `read(lang).review` and `setReview(lang, on)`. `markOutdated` (core/translations.js, called at each commit; its baseline `p._baseWords` taken again by `renderEditor` after opening or an undo) marks translations to review when the default's words they translate change. `core/versionEdits.js` walks every holder of blocks (`eachHolder`: objects, slides' and sections' names, notes, the project's macros, macro parts) when a value is renamed or removed; `undeclaredInMacros` (core/gl/versions.js) lists macros' blocks naming undeclared versions (not an error: libraries are shared), shown on opening, in Project settings → Versions (`dropFromMacro`) and as `build` warnings.

## Import rules

`tests/e2e/suites/architecture.mjs` reads every module's imports and checks the rules the code is moving towards:

- `core/` doesn't import `editor/`, `editor-core/`, `ui/`, `elements/` or `export/`;
- `editor-core/` imports `core/` only (it is the same for any document type);
- `editor/` doesn't import `types/`: a document type's editor parts come through `editor/docEditor.js`; neither does `ui/` import a type's editor parts (Present goes to a slide with `goToPage`);
- no module outside `types/` compares with a type's name (`=== 'page'`): it asks the type (`docCan`, `noun`, `onePage`, its export, its editor parts);
- no module reads the editing session off the document (`state.selectedElementIndex`…: it is `session.selectedElementIndex`);
- `elements/` don't import `ui/` or `editor/`;
- `export/` uses `core/` only; `present/` (the viewer) imports nothing of the app;
- the code editor (`code-editor/`) imports nothing outside its folder, even through other modules: what it knows of a document comes from providers;
- an element's language (`*.lang.js`) uses `core/gl/` only, and its drawing (`*.render.js`) no editor, interface or global state;
- the pure modules (`liveEngine.js`, `plot.live.js`, `plot.mpl.js`, `glformat.js`, `tokenizer.js`…, listed in the suite) don't reach `core/state.js`, even through other modules.

There are no breaches today: `tests/e2e/architecture-known.txt` is empty, and must stay so. An element's editing that needs something of the editor or the interface asks `elements/host.js` for it (and the editor provides it), as a colour field kind is registered with `elements/fields.js`.

## The project being drawn

The open project is `state` (`core/state.js`), but what draws and exports doesn't assume it: those functions take the project as their last parameter, `p`, which defaults to `state` (`resolveColor(v, p)`, `forDrawing(el, p)`, `resolveVars(text, p)`, `exportElementMarkup(el, p)`, `renderContext(mode, p)`, `getExportHtmlString(options, p)`…). The editor leaves it out; a compile passes the project it builds. `core/project.js` builds one without opening it: `projectFromText(gl, { path })`, then `loadProjectFiles(p)` for macros.tex, the bibliography, imported libraries, variable files, fonts and images (`loadProject(path)` does both). What is kept between draws is kept per project: the numbering on the project object, data and variable files by project folder, render contexts and measured text heights in a `WeakMap` by project. Images: the open project's come from the figure module, another's from `p.images`.

When you add code on the drawing path, take `p` and pass it on rather than reading `state`. `tests/e2e/suites/project-object.mjs` exports a deck from its object while a project with clashing names (palette, styles, macros, variables, TeX macros, bibliography, slide size, dark mode) is open, and compares it with the deck opened and exported; a `state.` left on the way makes it fail.

## The document and its editing session

`state` (`core/state.js`) is the open document only: what is saved, as any project object. Where the editor is in it and what it does with it are the **session**'s (`editor-core/session.js`): the slide shown (`session.currentSlideIndex`), the master being edited, the group entered, the selection, the undo history (`editor-core/history.js`) and whether it changed since saved (`editor-core/saving.js`). An edit changes the document and then commits, the only way to: `commit({ redraw })` after it, or `change(() => …, { redraw })` around it, commits nested in it joined into one undo step (`editor-core/edits.js`). The commit records the change (`recordChange`: formulas follow, macro sessions sync, an undo checkpoint, an autosave), finds what changed by comparing the document with the last commit, part by part (`snapshotParts` in `core/state.js`: each slide and master by id, their order, each setting), and sends `EVENT.edited` `{ changed, redraw }`; the editor draws again what `redraw` asks: `'all'`, `'panel'` (the page, its thumbnail, the properties panel), `'canvas'` (the page and its thumbnail: a field being typed in is kept), `'none'`; when what changed reaches beyond the page edited (a master, a setting, another page), the other pages' thumbnails are brought up to date too (in place, by their keys), the panel kept. A redraw by hand right after a commit is refused by the architecture test: the commit is asked for it. Each tab keeps a document and a session (`ui/tabs.js`); the clipboards and the recent projects belong to neither (`editor/clipboard.js`, `ui/project.js`). After loading data into the document (`applyProjectData`), the editor puts its session back: `resetSelection()` (the first slide) or `resetSelection({ reset: false })` (the same slide). Core modules that need the editor's position are told it rather than reading it (`setEditedSlide` in `core/fields.js`: which slide a field drawn outside a slide's context is on).

## The code editor and its providers

The format's edition: `GL_FORMAT_VERSION` (written in `.project … glversion:`) and `GL_FORMAT_READS` (the newest read); `parseGl` refuses a newer one before reading anything (`refuseNewerEdition`), so a change to the format bumps the edition written, after a release that reads it; or, when the new edition is needed only by files using something new, writes it in those files only (edition 5, flow: `usesFlow` in `core/gl/glformat.js`). Elements may be written by their type alone (`.text …` read as `.element.text …`): `shortElementTypes()` in `core/gl/glformat.js` gives the types (every registered one that isn't a directive already), the parser turns such a line into `.element.<type>`, and the source view is given them (`setElementDirectives`, `code-editor/tokenizer.js`; inside a body a plot's layer or a table's part of the same name wins). The source view's editor (`code-editor/`) knows text only. Everything it knows of a document comes from **providers** registered with `code-editor/providers.js` (the contract is at its top): `complete(ctx)` answers suggestions at the cursor (or leaves them to the next provider), `definition(ctx)` says what a Ctrl+click is on (`{ kind, name }`: the host goes there), `variables()` names what is coloured as a variable, `directives()` adds directive names offered at a line start. Providers are asked in the order they registered, so the more specific go first. The app's are in `editor/inspector/providers/` (registered by its `index.js`); a document type adds its own (its editor's `source` part, asked by `providers/doctype.js` in a file of that type), and an element or a plug-in can register one too. Without the app (another editor, a VS Code extension) the same editor works with other providers: `tests/e2e/suites/code-editor.mjs` runs `code-editor/providers.js` in Node. A right-click in the editor goes to the host's `onContextMenu({ line, ch, text }, event)` option (`createGlCodeEditor`); the app's (`editor/inspector/index.js` `fileMenu`) reads the file path under the pointer (`code-editor/pathAt.js` `pathAt`, unit-tested) and offers to open it (`open_project_file`, only for a path inside the project: `insideProject`, as a shared file may name anything) or the folder holding it (`Api.open_containing_folder`, which opens folders only), and the folder of the `.gl` shown.

## Building without the window (`app.py build`)

`backend/build.py` exports a project from the command line. It starts a small local server that serves the app's files and a headless Chromium-family browser (the one the PDF export uses) on `compile.html`: a page with the app's libraries and styles but no editor. `ui/headless-bridge.js`, put first in it by the server, turns `window.pywebview.api` into calls to the server (answered by the same `Api` class as in the window, but only the calls that read the project: saving, dialogs and the clipboard get an error). Then `compile.js` (the build's entry, as `main.js` is the app's) loads the model (`core/`), the elements' languages and drawing (`elements/drawing.js`, which registers them with `ElementRegistry.registerDrawing`) and the export, builds the project as an object (`core/project.js`), loads the fonts, exports it once to start reading the plots' data files, again with them, and posts the HTML back. `--pdf` then prints the HTML as the PDF export does. Before compiling, linked figures, tables and data files follow their originals as in the app while the editor is open (`core/linkedFiles.js`, `refreshDataFiles` in `core/plotData.js`; variable files too): a changed original is copied into the project's folder again. The `.gl` file is never written. The architecture suite checks that nothing `compile.html` loads reaches the editor or the interface.

**Golden outputs.** `tests/e2e/suites/golden.mjs` builds the decks of `tests/golden/decks/`, the tutorial and the example project that way, and compares each export with `tests/golden/expected/<name>.html` (leaving out the inlined libraries). Any change to what a deck exports fails it: when the change is meant, write the new files with `GOLDEN_UPDATE=1 npm test -- golden` and read `git diff tests/golden/expected` before committing. The export is deterministic for this (no random ids: a plot is kept inside its rectangle by a nested `<svg>`, not a clip path).

## Adding a new element type

Elements are plugins: a folder under `elements/` and one import line in `elements/index.js`, nothing else in the app. An element comes in three parts, so that the format can be read and written without the editor (in Node, by a command-line compiler, by another app on the same format):

| file | what it is | may use |
|---|---|---|
| `<type>.lang.js` | what the element is in a `.gl` file: its parameters (the schema), defaults, the rules of its model | `core/gl/` only: no state, no DOM |
| `<type>.render.js` | drawing it in the editor, presenting and exported HTML | the element and the render context `ctx.rx` (`core/draw.js`); no editor, interface or global state |
| `<type>.editor.js` | toolbar entries and presets, the property panel, handles, menu entries | the editor's contract (`elements/fields.js` builds controls from the schema) |
| `<type>.js` | puts them together: `ElementRegistry.register({ lang, ...render, ...editor })` (`lang` is required) | |

`elements/shape/` is the example to copy. Its language:

```javascript
import { registerElementLang, BOX, BOX_STYLE } from '../../core/gl/elements.js';

export const ShapeLang = registerElementLang({
    type: 'shape',                       // written .shape
    params: {                            // written key:value, in this order
        ...BOX,                          // x, y, width, height
        kind: { kind: 'choice', label: 'Shape', values: ['rect', 'ellipse', 'circle'], labels: ['Rectangle', 'Ellipse', 'Circle'] },
        radius: { kind: 'number', label: 'Corner Radius', min: 0 },
        lockAspect: { kind: 'yesno', label: 'Keep proportions when resizing' },
        ...BOX_STYLE,                    // bg, borderCol, borderWidth, borderStyle
    },
    body: null,                          // the property written as the indented body
    defaults: ({ scale, dark }) => ({ x: 0, y: 0, width: Math.round(400 * scale), height: Math.round(300 * scale), bg: dark ? '#334155' : '#cbd5e1' }),
    omit: (el) => ...,                   // optional: parameters not written for this element
    afterParse(el) { ... },              // optional: completes an element just read
    syncGeometry(el) { ... },            // optional: model rules (a circle's centre and its box)
    propChanged(el, prop, before) { ... },
});
```

A field's `kind` is `number`, `text`, `color`, `choice` (with `values`, and `labels` to show), `yesno` or `file`; numbers are read back as numbers. A `color` parameter is a colour everywhere without more: the palette follows it (renaming `@primary` renames it), a colour formula paints it, the source view suggests colours for it, and its panel field is the colour picker (`core/gl/elements.js` `COLOR_PARAMS`). A body of its own (table rows, path points) is `serializeBody(el)` / `parseBody(text, el)`; a directive other than `element.<type>` is `directive(el)`. The whole contract is at the top of `core/gl/elements.js`. Add the language to `elements/lang.js` too (what Node imports).

The panel builds its controls from the schema, so labels, choices and limits are written once:

```javascript
import { fieldControl, fieldRow } from '../fields.js';
properties(el) {
    const field = (name, opts) => fieldControl(ShapeLang, name, el, opts);
    return fieldRow(field('kind'), field('radius', { disabled: el.kind === 'ellipse' })) + field('lockAspect');
},
```

Each control is a `.prop-control` with `data-prop="<name>"`, which the editor reads and writes: no event handlers. Controls only the app can draw (a colour's picker) come from what it registers with `registerFieldKind(kind, fn)`: elements don't import the interface, and another app on the same format registers its own. For buttons that run element code, add an `actions` object:

```javascript
properties(el) {
    return `<button class="btn btn-secondary" data-element-action="reset" data-arg="12">Reset</button>`;
},
actions: {
    reset: (elIndex, arg) => { /* runs on click; arg === '12' */ },
},
```

The toolbar entry appears by itself: the toolbar is generated from the registry and grouped by each element's `category` (`text`, `shapes`, `lines`, `media`, …); a category with several entries, or an element with several `variants` (presets: `preset(scale, { dark })`), becomes a dropdown. Geometry, selection, drag, resize and undo come from the editor.

**Drawing gets what it needs.** `renderDom(domEl, el, ctx)` and `exportInner(el, ctx)` read the open project only through `ctx.rx`, the render context (its contract is at the top of `core/draw.js`): the variables' values, colours, fonts, Markdown and maths, the project's images and data files, a child element drawn, a macro instance's elements, an input's starting value. The app's context is `core/renderContext.js`; a command-line compiler or another app on the format gives its own. What only the editor does stays in `<type>.js` around the drawing: typing in a text or a table cell, a slider that works on the canvas, double-click to enter a group. `shape` also has a `shape.editor.js` for its toolbar presets and panel; the others keep those in `<type>.js`.

**Where things are.** Every element type has its language and its drawing (the import-rules suite checks both exist); `tests/e2e/suites/format-node.mjs` reads every test file in Node and in the app and checks they are written identically. A `defaults()` of the element's own builds on `ElementRegistry.langDefaults(lang)` when a new element depends on the open project (a fresh variable name, the slide's choice).

Only the parameters listed are written and read; the common head (`id`, `name`, `style`, `step`, `until`, `locked`, `rotate`) is handled for every type. Add an example of the new element to [docs/gluon-format.md](gluon-format.md): `tests/e2e/suites/docs-examples.mjs` checks that every example there parses and uses only keys the type reads.

### Right-click entries

An element can add entries to the right-click menu (`editor/inspector/contextMenu.js`), under *Go to Gluon file*:

```javascript
contextMenu: [
    { icon: '∑', label: 'Convert to LaTeX', when: (el) => isPicture(el), run: (el) => convert(el) },
],
```

`when` (optional) decides whether the entry is shown for that element; `run` gets the element.

Entries that depend on where the click was, not on one element, come from `addCanvasMenuItems(fn, { first | last })`: `fn({ event, at, el })` returns entries (`{ icon, label, run, current, title }`, `{ heading }`, or `'-'`), put before *Go to Gluon file* (`first`), after the element's entries (the default), or at the end (`last`). `editor/addHere.js` (first on an empty part of the canvas) and `editor/pickUnder.js` (Select, last) are built so. An entry may open a menu of its own in the same place with `openMenu(at, entries, { scroll })` (`scroll`: a long list scrolls); a click inside it doesn't close it, even when its entries redraw it.

### Other optional members

`category` and `variants` (toolbar entries and presets, drawn with `create: 'drag' | 'points' | 'freehand' | 'box'`), `handles` / `dragHandle` (extra handles such as a path's points), `typeLabel`, `exportStyle`, `boxResize`, `boxStyle`, `toolbar: false`, `commitEditing` (finish an edit in progress). The full list is at the top of `core/registry.js`.

### A "Show me how" tour

`tour: { title, keywords, steps }` gives the element its own tour, found by typing in the Ctrl+K box (`ui/palette.js`) and run on an object of its type: one of the file's is selected, else a scratch project with one opens (the tour never adds to the user's file). It is data, so it stays checkable: each step is `{ do, target, around, title, text }`, `target` a selector (or a list: the first one shown), `do` one of the named actions of `ui/tours.js` (`settings:<tab>`, `menu:<category>`, `context`, `select`, `deselect`… and their `:close`). Tours not about one element are written in `ui/tours.js`. The `palette` suite runs every tour and fails when a step lights up nothing, so a change in the window that breaks a tour is caught.

## The Ctrl+K box

`ui/palette.js` is the box (the field at the top right and the list); `core/fuzzy.js` ranks (the title, then keywords, then letters in order; what is picked often comes first); `ui/paletteSources.js` says what it finds: the toolbar's entries (`editor/toolbar.js` `toolbarEntries`, with `KEYWORDS`: what else each is called), the tours, the shortcuts' commands (run by pressing their keys, so a changed shortcut still works), the window's buttons (main.js's actions), Project settings' tabs, the file's slides, named objects, a page's headings and variables. Each source returns only what applies now. Another source: `addPaletteSource(fn)`. `openPalette(query, { only, pick, placeholder })` opens it for one purpose: only the entries `only(entry)` keeps, and the one chosen given to `pick(entry)` instead of run (right-click → Add here → Search…: only what can be added, `entry.add` = `{ type, variant }`, added at the click).

### Live files

What an exported page runs is `core/liveEngine.js` and, after it, the elements' live files (`elements/<type>/<type>.live.js`: the plots' layers, evaluation, drawing, kept results, following the sliders; the colour keys' `only:` filter), and `core/connectors.live.js`: the lines attached to shapes, where a side is and the route between two ends, the one copy the editor (`core/connectors.js` imports it) and the export use, and the lines following shapes moved by formulas, listed in `export/html.js` `LIVE_FILES`. The export inlines them in one function with their `import` lines removed, so a live file imports from the engine only, and no two of them may declare the same top-level name (`tests/unit/live-files.test.mjs` checks it and runs them together as the page does). A live file adds what it redraws when values change with `registerLive((root, vars) => …)`. The matplotlib reader (`elements/plot/plot.mpl.js`) is inlined after them in a block of its own, only when a plot uses it. What the core itself needs stays in the engine (the colour maps for `cmap()`; animations, whose tracks `core/variables.js` reads and whose values `core/stepper.js` asks; the controls' protocol: reading a control (`data-glslider`, `data-glinput`), its start, binding it to its variable, shared by sliders, inputs and colour keys): `core/` never imports an element.
