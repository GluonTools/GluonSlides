<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="packaging/icon-dark.png"><img src="packaging/icon.png" alt="GluonSlides icon: a balloon made of many small coloured balloons carrying a basket" height="140"></picture>
  <picture><source media="(prefers-color-scheme: dark)" srcset="packaging/wordmark-dark.svg"><img src="packaging/wordmark.svg" alt="GluonSlides" height="140"></picture>
</p>

# GluonSlides

[![Tests](https://github.com/GluonTools/GluonSlides/actions/workflows/tests.yml/badge.svg)](https://github.com/GluonTools/GluonSlides/actions/workflows/tests.yml)
<!-- footprint-ai:start -->
[![AI footprint](.footprint-ai/badge.svg)](.footprint-ai/SUMMARY.md)
<!-- footprint-ai:end -->

A local-first, freeform presentation builder with a twist: **your slides live in a Quarkdown-inspired text format** that you can read, edit, and version-control — while a full drag-and-drop editor keeps everything in sync.

GluonSlides runs entirely on your machine (Python + pywebview, no cloud, no accounts) and treats the `.gl` project file as the single source of truth: every drag, resize, and property change in the GUI is serialized back into clean, human-readable text.

Slides come first, and the same editor and format also make **pages** (a long page that scrolls, for a write-up or a project page) and **sites** (pages and talks tied together by a menu), with the same texts, figures, plots and sliders ([three kinds of file](#three-kinds-of-file)).

## Download

**[⬇ Download the latest version](https://github.com/GluonTools/GluonSlides/releases/latest)**: Windows, macOS (Apple Silicon) and Linux. Nothing else to install: no Python, no terminal. Test versions (pre-releases) are on the [list of all releases](https://github.com/GluonTools/GluonSlides/releases).

| System | File | Then |
|---|---|---|
| Windows 10/11 | `…-windows-x64-setup.exe` | run it: Start menu entry, no admin rights needed |
| macOS | `…-macos-arm64.dmg` | drag to Applications, open |
| Linux | `…-linux-x86_64.AppImage` | make it executable, double-click (it adds itself to the menu) |

The builds aren't signed yet, so the first start shows a warning; the release page says what to click. At start the app checks whether a newer version is published (it only asks GitHub for the latest release number; nothing is downloaded) and shows a note with a link; turn it off with the checkbox on the start screen. Once installed, double-clicking a `.gl` project opens it in GluonSlides (Windows: an installer option, on by default; macOS: the app declares the type; Linux: the AppImage registers it on first start). To run from source instead, see [Getting started](#getting-started).

## Highlights

- 🖱️ **Visual slide editor**: drag, resize, turn, multi-select, snap-to-grid and smart guides, align and distribute, layers and locking, groups, cut/copy/paste and full undo/redo. New objects appear in the middle of the view, or where you right-click (*Add here*); objects hidden under others are one right-click (*Select*) or Tab away.
- 📝 **Markdown + LaTeX in every text box**: `**bold**`, lists, inline and display math with KaTeX, your `macros.tex` macros, `\textcolor` and other LaTeX text commands, and a format bar over selected words.
- 📚 **Bibliography and citations, as in LaTeX**: keep your BibTeX entries in the project's `bibliography.bib` (or drop in the one exported from Zotero or JabRef), cite with `\cite`, `\citet`, `\citep` (with autocomplete while typing), numeric or author–year style, and `\printbibliography` for the reference list: a long list continues on extra slides by itself. Missing keys are flagged before you present ([details](docs/user-guide.md#bibliography-bib)).
- 🔤 **The Gluon format (`.gl`)**: the project is a readable text file, with a source view inside the app. Diff it, version it, generate it from a script.
- 🧩 **Reusable pieces**: master slides, fields (`\slidenumber`, `\sectiontitle`, a table of contents), named styles, theme colours, components (with parameters and per-instance overrides).
- 🧲 **Layouts and glue**: a glue is a box or a line that arranges the objects hanging from it (a row, a column, a grid); a layout is a set of glues. Pick one for a slide and its objects take their places, no positions to set by hand. Eleven come with the app; save your own for a project or for all of them ([details](docs/layouts.md)).
- 📈 **Your data, straight in**: drop a CSV (or a JSON) of results on a slide and choose what it becomes: a **table**, a **plot** (lines, points, bars, histograms; one line per column, or one per run for long-format data like `run, step, loss`) or a **choice** of its columns or runs. Tick *let me choose while presenting* and a dropdown under the plot switches what is shown, live, in the exported HTML too. Everything stays **linked**: rerun your analysis and the table, the plot and the choices update. A **colour key** gives each run its colour in every plot, with a legend you click to show and hide runs. Files are copied into the project once (the same file is never copied twice), and **🗂 Project files** shows what uses each file and cleans up the rest. Try **📊 Example: results that update** on the start screen: rerun its script and watch the slides change ([details](docs/user-guide.md#tables)).
- 🎚️ **Live numbers and interactive plots**: `\var{err}` shows a value from your results (a JSON or CSV file your script writes, followed like linked figures). **Plots** of formulas (written in Python or LaTeX) and data: curves, shaded areas, parametric curves, points with error bars, bars, histograms (also sampled from a formula), heatmaps, contour lines and vector fields, edited as cards or written as a **matplotlib script** (`plt.plot`, `np.random.normal`…), all driven by **sliders, checkboxes, number and text boxes, choices and timed animations** while you present and in the exported HTML. A choice can take its options from a file, and pick what is shown: a column (`y:"=run"`), the runs drawn (`show:"=pick"`), a value by key (`\var{results[opt].acc}`). Any object, and any setting of a plot, can follow a variable too: a position, size, rotation, opacity, visibility, a histogram's bins (`=860 + 300*mu`).
- 📊 **Columns and tables**: text in columns; tables from a CSV, pasted cells or drawn, and tables **linked** to a results file that update when your script rewrites it, like linked figures.
- ➡️ **Drawing**: shapes, lines, arrows, curves, freehand, and **connectors** that stay attached to shapes as they move.
- 📤 **Export to HTML and PDF**: an interactive HTML presentation, or a vector PDF; math, fonts and builds included. Also **from the command line**, without opening the app: `gluonslides build Talk.gl --pdf` (linked figures and data refreshed first), so a script can rebuild the slides when its results change. **📦 Zip** packs the project with every file it uses for a colleague who has Gluon, without the paths of your computer (or with links to the originals made relative, to stay in sync on a similar layout); an exported HTML names no path either ([details](docs/user-guide.md#exporting)).
- 🌐 **Pages and sites, too**: a page scrolls instead of advancing, its objects fading in as the reader reaches them; a site ties pages and talks together with a menu (tabs on top or a list on the side). Objects link to other files and to named objects in them, and buttons do the same. Export as one HTML file holding everything (to send), or as a folder to put online; **▶ Preview** shows it at full, tablet or phone width without exporting.
- 🗣️ **One file, several versions**: the same talk or page in several languages, or for several audiences (general, expert), without copies to keep in step. Each object says only what differs in a version (its words, a setting, hidden), and a selector in the toolbar chooses the one shown and edited. The **Translations** table lists every text with a column per language (and a CSV to hand to a translator); **Translate** fills in what is missing on your computer (offline models, downloaded once), each translation marked *to review* until you check it. Export one HTML file where the reader picks the language (their browser's at first), a PDF per language, or present and switch language live with **L** ([details](#one-file-several-versions)).
- 📥 **Import your existing talks**: Beamer (`.tex` or the Overleaf `.zip`), Slidev, Quarkdown, PowerPoint, Keynote and PDF become editable projects (Keynote's equations come over as LaTeX). Give the compiled PDF too and it is used as the ground truth for the layout and to recover missing figures. Pictures of equations can be read back to LaTeX (an optional component that runs on your computer). A Keynote talk given with its `.pptx` export and PDF uses all three. Example talks in each format are in the import dialog.
- ▶️ **Present from the app**: builds (objects that appear and disappear click by click), a presenter view with notes, next slide and timer, the audience on a second screen.
- 🗂️ **Several projects in tabs**, with copy and paste between them (figures, tables, components and styles come along).
- ❓ **Help built in**: a quick tour, a tutorial for each kind of file (slides, a page, a site) that teaches by doing, in English, French and Spanish (each one also an example of a file in several languages), a search box (Ctrl+K) to add, do or find anything by typing, with short "Show me how" tours that open the settings for you, and keyboard shortcuts you can change.

## The Gluon (`.gl`) format

Instead of an opaque JSON blob, a GluonSlides project is a text file heavily inspired by [Quarkdown](https://quarkdown.com/)'s function-call syntax:

```
# Gluon slide project — saved by GluonSlides
.project {My Deck} glversion:4 width:1920 height:1080 grid:20 darkmode:no nextid:3

.slide {Introduction} id:1
.text id:1 x:200 y:200 width:800 height:160 fontSize:42 fontFamily:sans-serif fontColor:#0f172a textAlign:center verticalAlign:center bg:transparent borderCol:transparent borderWidth:0 borderStyle:solid
	Welcome to **GluonSlides** with math: $x^2 + y^2 = r^2$

.shape id:2 x:100 y:900 width:300 height:40 bg:#3366ff borderCol:#1e40af borderWidth:2 borderStyle:solid

.slide {Results} id:2
.figure id:3 x:400 y:150 width:600 height:450 filePath:figures/plot.png originalPath:/home/me/plot.png bg:transparent borderCol:transparent borderWidth:0 borderStyle:dashed
```

Figures are stored by path only (imported images are copied into the project's `figures/` folder); image data is loaded at runtime and never written into the `.gl` file.

The rules are simple:

- `.project` is the header: name, canvas size, grid, theme, citation style, and the next available ID (slides and elements share one ID counter).
- Each `.slide {Title}` starts a slide.
- Each `.<type> id:n k:v k:v ...` (`.text`, `.shape`, `.figure`…) places an element; the parameters are exactly the properties you see in the editor's right-hand panel.
- Lines following a `.text` directive are its body — Markdown and LaTeX verbatim.

Because the format is deterministic (fixed property order, stable IDs, no timestamps), the file plays nicely with `git diff`, and every position change in the GUI translates into a tiny, reviewable edit. You can also hand-edit the file and reopen it — the parser reports friendly, actionable errors.

The [Gluon format reference](docs/gluon-format.md) describes every directive and parameter, with tips for writing `.gl` files from a script.

## Three kinds of file

The first line of a `.gl` file says what it is:

| File | First line | What it is | Exported as |
|---|---|---|---|
| Slides (the default) | `.project {My talk}` | a presentation: slides, masters, builds, presenter view | an HTML slide show, a PDF |
| Page | `.project {Notes} type:page` | one long page, 1200 wide, as tall as its content | an HTML page (scaled to the reader's screen), a PDF on A4 sheets that cut no object |
| Site | `.project {Lab notes} type:site` | a list of pages and talks, in groups | every page with the site's menu: one HTML file, or a folder |

A page holds the same objects as a slide:

```
.project {Method} type:page width:1200
.page {The method} id:1
.text id:2 x:60 y:40 width:1000 height:100
	# How we measured, see [the results](results.gl)
```

A site has no content of its own; it lists files that stay complete on their own (each opens, edits and exports alone):

```
.project {Lab notes} type:site
.menu place:side
.home {index.gl}
.section {Results}
.entry {method.gl} title:"How we measured"
.entry {results.gl}
.entry {talks/talk.gl}
```

The start screen makes either (**New slides**, **New page**, **New site**); in a site, **＋ New page** and **＋ New talk** add files next to it. More in the user guide ([slides, pages and sites](docs/user-guide.md#slides-pages-and-sites)) and the format reference ([`.page`](docs/gluon-format.md#page), [sites](docs/gluon-format.md#site)).

## One file, several versions

A file can declare versions (a language, an audience…), the first value the default. An object, a slide's name or the speaker notes say what differs under their own text; everything else is shared, so moving a box moves it in every version:

```gl
.project {Talk}
.version {lang} label:Language values:en,fr
.version {audience} label:Audience values:general,expert

.slide {Results} id:3
	::lang:fr {Résultats}
.text id:5 x:100 y:80 width:1200 height:120
	The model converges
	::lang:fr
		Le modèle converge
	::audience:expert width:1400
		The loss is convex, so gradient descent converges
.figure id:6 x:100 y:300 width:800 height:500 filePath:figures/proof.png
	::audience:general hidden:yes
```

Add languages in **Project settings → Versions**, then pick the one shown in the toolbar: what you type goes to it, and texts not translated yet are outlined (**N to translate**). The **🌐 Translations** table shows every piece of text side by side; **Translate** at the top of a language translates what is missing offline (math, citations and Markdown kept as written) and marks each result `review:` in the file until it is edited or accepted. Exports hold every version (the reader chooses at the top right) or only those you tick; the PDF makes one file per language (`talk.fr.pdf`). More in the user guide ([versions](docs/user-guide.md#versions-languages-and-audiences)) and the format reference ([`.version`](docs/gluon-format.md#version)).

## Documentation

- **[User guide](docs/user-guide.md)**: everything the editor does: editing, text, figures and tables, drawing, masters, layouts and components, presenting and exporting (also from the command line), importing talks, pages and sites, links, versions and translations, tabs, the search box, help and shortcuts.
- **[Gluon format reference](docs/gluon-format.md)**: the `.gl` file, directive by directive.
- **[Developer notes](docs/developer.md)**: how the code is organised, and adding an element type.
- In the app: **Ctrl+K** (type what you want, or *how …* for a short tour) and the **?** button in the toolbar (quick tour, tutorials for slides, a page and a site, keyboard shortcuts).

## Getting started

Requirements: Python 3 with GTK bindings (Linux: `sudo apt install python3-gi python3-gi-cairo gir1.2-gtk-3.0`) and the packages in `pyproject.toml` / `dependencies.yaml`.

```bash
uv run app.py      # or: python3 app.py
```

On first start, missing JS/CSS libraries from `dependencies.yaml` are downloaded into `libs/`. Recent projects and inspector settings are stored per user (`~/.config/gluonslides` on Linux).

Create a project (pick a folder — you get `MyDeck.gl` plus a `macros.tex` for your LaTeX macros), add elements from the toolbar, and export with the HTML/PDF buttons. Autosave runs continuously; your project file always reflects the current canvas.

`python3 app.py MyDeck.gl` opens that project directly. `python3 app.py --version` prints the version; `--self-check` checks that the files, libraries and Python packages are all there without opening a window; `--smoke-test` opens the window, checks the page started and closes it.

## Building the installable app

The app can be bundled, with Python, its packages and the JavaScript libraries and fonts, into a program that runs without `uv` or a terminal (PyInstaller, recipe in `packaging/`). Build on the system you are building for:

```bash
uv sync --group build
uv run python packaging/build.py          # --smoke: also open the built app once
uv run python packaging/build.py --archive --package   # + download file and installer
```

`--package` makes the installer: an AppImage on Linux (downloads `appimagetool`), a `…-setup.exe` on Windows (needs [Inno Setup 6](https://jrsoftware.org/isinfo.php); recipe in `packaging/windows/`). The app's icon is `packaging/icon.png` (and `icon.svg`), drawn by `packaging/make_icon.py`: a balloon made of many small balloons in nine colours, the 3 × 3 colour pairs carried by gluons. The icon is CC0 (public domain, see `packaging/ICON-LICENSE`); the build makes the Windows `.ico` and macOS `.icns` from it.

The result is `dist/GluonSlides/` (on macOS `dist/GluonSlides.app`), about 60 MB (25 MB compressed) on Linux. The build runs the app's `--self-check` on it, which also does each kind of backend work once (project file, figures, PDF, fonts), so a package missing from the bundle shows up there. Packages the app doesn't use are left out (see `UNUSED` in the recipe). Recent projects and settings stay in the user's config folder, never inside the app.

- **Windows** uses the Edge WebView2 built into Windows 10/11; **macOS** its own WebKit.
- **Linux** uses the desktop's own WebKitGTK, GTK and system libraries (`gir1.2-webkit2-4.1`, normally installed with the desktop), not bundled copies.
- Exporting a vector PDF needs Chrome, Chromium or Edge installed; without one, the image-based PDF is used. PDF/EPS *figures* need Poppler (`pdftoppm`).
- Unsigned builds show a warning on first start (see `packaging/RELEASE_NOTES.md` for what to click on each system).

### Releases

`.github/workflows/release.yml` builds all three on GitHub's machines (Linux on Ubuntu 22.04, Windows, macOS on Apple Silicon), runs `--self-check` and opens each built app once:

- **Push a version tag** (`git tag v0.2.0 && git push origin v0.2.0`): the builds are published on a Release page, with `packaging/RELEASE_NOTES.md` as instructions. The tag must match `__version__` in `backend/__init__.py` (and `pyproject.toml`). A tag with a suffix, like `v0.2.0-rc1`, makes a pre-release for testing.
- **Run it by hand** (*Actions → Release builds → Run workflow*): the builds are attached to the run as downloads, with no Release.

## Roadmap

What comes next, roughly in order:

- **Imports that match the original** (done). With the talk's PDF (Beamer, Slidev, Quarkdown, PowerPoint, Keynote), each text is placed where the PDF has its words, with the PDF's colour, font and opacity; marks (`v-mark`) and highlighted equation rows kept; PowerPoint text takes its looks from its layout, master and theme; PowerPoint equations (and Keynote's, exported to `.pptx`) as LaTeX from their Office math, equations read from pictures (pieces read as one, plots left as pictures); references in the text become `\cite` with their entries (Crossref optional); the talk's fonts copied into the project when their licence allows. Then the *factoring* pass: a colour used over and over in equations is offered as a macro in `macros.tex` (`\cblue{…}`), a look that comes back on words as a text style, a shape with words in it that comes back with other words or another colour (a numbered badge, a labelled box) as a component with parameters, each with how many places use it and its name to change.
  - **TODO: factoring into layouts.** Slides sharing an arrangement as a layout; groups of objects without a shape around them (an icon and its caption) as components.
  - **TODO: the importers' loose ends** (found in the review before 0.6.5):
    - Slidev and Quarkdown share one flow layout of their own (Quarkdown borrows Slidev's internals and measures on its 980 px canvas).
    - The Quarkdown import ties each block's settings (alignment, frame, size) to the element it made, not to its order among them (columns written in Markdown or arrows could shift them).
    - A PowerPoint deck with several slide masters: each slide's theme colours and fonts from its own master (only the first is read now).
    - A zipped talk kept inside its folder: `.include`, `.csv` and pictures given by an absolute path are not read from elsewhere on the disk; a size limit on what a zip unpacks to.
- **TODO: plots from pictures.** *Gluonize a plot*: on a figure that is a plot (a matplotlib PNG, a PDF page), read its axes (ticks, log scales), its series (colours, dashes, markers) and its legend, write the values to a CSV in `data/` with a note of what could not be read, and replace the picture by a native plot over that CSV, in the theme's colours, with a 50/50 overlay of the two to check before accepting. Then every result plot of a talk shares one style, legend and colours, and can be re-coloured or split across build steps.
  - Also: a `group:` layer that `show:` narrows to one value keeps the layer's own `color:` and `label:` (now each group takes a palette colour and the value as its label).
- **TODO: build steps as pages to edit.** A slide with many clicks (`step:`, `until:`) packs every state on one canvas, where objects of different clicks overlap and can no longer be reached. The editor could show the steps as a sequence of parallel slides, each a view of one click that depends on the original (not a copy): an object moved or edited in one of them changes the original slide, and a new object gets that click. To think through before building.
- **Speed on large talks** (done in 0.6.3: thumbnails drawn only in view and only when changed, plots computed once, typeset texts kept, pictures read in the background). Still to watch: the first visit of a slide with a large heatmap or contour (~0.2 s), and opening a talk with many pictures in the desktop app (they pass through the Python bridge).
- **TODO: a talk split into files.** As in Slidev (`src:` pages), a section or even a single slide could live in its own `.gl` file that the talk includes (`.import` today only brings components, functions, styles and layouts). Each part stays self-consistent (its components, citations, data and figures next to it), can be reused in another talk as it is, and is small enough to read, diff and review on its own. The editor would still show and edit the whole talk as one, and write each change back to the file it came from.
- **Styles inside a text, and functions** (done: the short elements, the styles on words, `.function`, the format bar, components, PowerPoint runs kept as styles on words). Shorter elements: `.text`, `.shape`, `.figure`… instead of `.element.text` (the long form still read). Styles on words, written in the text: `.style fontColor:@accent fontSize:120% {these words}` (sizes in % are relative to the text around), a named text style called by its name (`.style.text {important} …`, then `.important {these words}`), the same style usable on a whole box (`style:important`). `.function {name}` declares a function with parameters, as in Quarkdown (`body:` on its first line, `.body` in it), called inline (`.highlight {words}`), in the project or in a library. The format bar applies a style to the selected words; the box's own settings are where its text starts from. The LaTeX text commands (`\textcolor`, `\textbf`…) keep working.
- **Flow: rows, columns, grids, queries** ([docs/flow.md](docs/flow.md); all four steps done). Objects with no position flow down the slide (the theme sets the margins); `.column` / `.row` / `.grid` are as big as their content, their objects nested under them in the file; glue becomes a fixed container. Components flow (`.talk title:… date:…` with no position, as tall as their parts); `.include` and `.query` draw records kept in other files, a `.bib` or a CSV, sorted, grouped, filtered. **📄 Example: a CV and a web page from one list** shows it: one file of entries, a CV printed on A4 and a personal page, each with its own theme.
- **Infinite canvas**: a new kind of document, a board without pages.
- **Dashboards**: `gluon serve` to publish a file read-only, then buttons that set variables and run actions.
- **The live engine split by element** (done: `core/liveEngine.js` keeps the formula language and what the core uses; the plots, the colour keys and the lines attached to shapes have their own live files, the latter one copy for the editor and the export). Later: an exported page carrying only the live files of the elements it has.
- **What you see while typing in a box (live preview)** (done: styles, colours and sizes on words, Markdown bold, italics and headings, equations typeset in place; the box's own undo; a font per word in the format bar). Editing a text box shows the words' look, as in Google Slides; a part's marks show only while the cursor is in it (as Obsidian, Typora and logseq-live-math do), and the `.gl` keeps them. Still to do: lists and block quotes drawn while typing; per-symbol colours inside an equation.
- **TODO: a Gluon syntax for gradients.** A `bg` takes a CSS gradient for now (`bg:"linear-gradient(90deg, #e69138 0%, #990000 100%)"`, from PowerPoint imports and the colour picker's *Gradient* tab). To rethink in Gluon's own terms: shorter to write and read, theme colours (`@accent`, `@accent/40`) as its stops, and the CSS form still read.
- **Zooming** (done: Ctrl+wheel, pinch, Ctrl+= / - / 0, Space+drag, the control). Still to do: the zoom kept per tab and per slide, zooming a page (it fits its width now), a zoom on the selection.
- Smaller: a second look at how pages reflow on narrow screens.

## Tests

```bash
npm install            # once: the browser driver for the end-to-end tests
npm test               # end-to-end tests: the editor driven in a headless Chrome
npm run test:backend   # Python backend tests
```

Every push and pull request runs both on GitHub (the *Tests* workflow, badge at the top). See [tests/README.md](tests/README.md) for what each kind of test covers and how to add one.

## License

The code is under the GPL-3.0: see [LICENSE](LICENSE). The icon is CC0 (public domain): see [packaging/ICON-LICENSE](packaging/ICON-LICENSE).
