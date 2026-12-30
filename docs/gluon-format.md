# The Gluon (`.gl`) format

A GluonSlides project is a plain-text `.gl` file. Everything you do in the editor is written to it, and everything in it can be written by hand or by a script and opened in the app. This page is the complete reference. The [user guide](user-guide.md) explains the features; here is how each one is written.

- [A complete example](#a-complete-example)
- [The project folder](#the-project-folder)
- [Lexical rules](#lexical-rules)
- [Directives](#directives)
  - [`.project`](#project) · [`.import`](#import) · [`.include`](#include) · [`.palette`](#palette) · [`.markdown`](#markdown) · [`.version`](#version) · [`.defaults.<type>`](#defaultstype) · [`.style.<type>`](#styletype) · [`.function`](#function) · [Variables: `.name = …`, `.vars`](#variables)
  - [`.master`](#master) · [`.section`](#section) · [`.slide`](#slide) · [`.notes`](#notes)
  - [Elements: `.<type>`](#elements-type) · [Components: `.function` with a frame, `.<name>`](#components-function-with-a-frame-name)
- [Parameters every element has](#parameters-every-element-has)
- [Colours](#colours)
- [Element types](#element-types): [text](#text) · [shape](#shape) · [figure](#figure) · [path](#path-lines-curves-polygons-connectors) · [columns](#columns) · [table](#table) · [group](#group) · [component instance](#component-instance)
- [What goes in text](#what-goes-in-text)
- [Writing `.gl` files from a script](#writing-gl-files-from-a-script)

## A complete example

```gl
# Gluon slide project — saved by GluonSlides
.import {macros.gl}
.project {My Talk} type:slides glversion:5 width:1920 height:1080 grid:20 darkmode:no citestyle:numeric nextid:20 author:"Ada Lovelace" date:today
.palette primary:#1d4ed8 accent:#f59e0b dark:#0f172a light:#f1f5f9
.defaults.text fontFamily:"EB Garamond" fontSize:36 fontColor:@dark
.style.text {title} fontSize:64 fontColor:@primary textAlign:left

.master {Default} id:1
.text id:2 x:1680 y:990 width:200 height:60 fontSize:24 textAlign:right
	\slidenumber / \totalslides

.section {Introduction}

.slide {Title} id:3 master:none
.text id:4 style:title x:160 y:380 width:1600 height:200
	# \presentationtitle
	\author · \date

.slide {Results} id:5
.notes
	Start with the headline number.
.text id:6 style:title x:100 y:60 width:1720 height:120
	Accuracy went from 71% to **93%**
.shape id:7 x:100 y:300 width:400 height:250 radius:24 bg:@accent/40
.figure id:8 step:2 x:700 y:300 width:900 height:600 filePath:figures/plot.png bg:transparent borderWidth:0
.path id:9 step:2 from:7@right to:8@left route:curved end:arrow x:500 y:425 width:200 height:175 strokeWidth:4
	0 0
	1 1
```

## The project folder

| Path | What it is |
|---|---|
| `Deck.gl` | the project: everything below the slides is referenced from here |
| `macros.tex` | LaTeX macros (`\newcommand`) used in math and text |
| `bibliography.bib` | BibTeX entries for `\cite` |
| `macros.gl` | reusable components (`.function {name} width:… height:…` blocks), imported with `.import {macros.gl}` |
| `layouts.gl` | slide layouts (`.layout` blocks), imported with `.import {layouts.gl}` ([layouts](layouts.md)) |
| `figures/` | pictures used by figures and Markdown images (copies of the originals) |
| `data/` | copies of linked CSV files (tables) and variable files (`.vars`) |
| `fonts/` | font files that travel with the project |

Paths in the `.gl` file (`filePath`, `.data`, `.import`, `![](…)`) are relative to the project folder.

**Only the project's folder is read.** Every file a project uses (figures, data files, a query's file, included and imported files, a site's pages) must be in its folder or a subfolder of it, links followed: a path out of it (`/etc/…`, `../other/…`, or a symbolic link pointing outside) is not read, and the panel says to copy the file in. A file from elsewhere comes in as a copy (`figures/`, `data/`), chosen in a dialog or dropped on the window; its `original` / `originalPath` is followed one way only (the copy is refreshed from it; nothing is ever written back). The originals you link on your computer are followed from then on; a project you receive that follows originals outside its folder asks once, listing them (*Follow them* / *Not now*), and until then its copies are used as they are. Exports (HTML, PDF, a site's pages) hold no path to an original; a shared `.zip` holds them only when *Relative paths* is chosen.

## Lexical rules

**Lines.** Every line that starts with `.` in the first column is a directive: `.name.subtype {argument} key:value key:value …`. Lines indented under a directive are its *body*.

**Indentation.** One level is one tab. Two spaces are also accepted for one level, but other widths are not: with four spaces, two are left over, which breaks nested blocks (groups, components). The app always writes tabs.

**The `{argument}`.** Some directives take one argument in braces: a title, a name or a file. Inside it, `\{`, `\}` and `\\` stand for `{`, `}` and `\`.

**Parameters.** `key:value`, separated by spaces. A value with spaces or `"` is quoted: `fontFamily:"EB Garamond"`, and inside quotes `\"` and `\\` are `"` and `\`. Keys are letters, digits and `_`. Order doesn't matter (the app writes a fixed order, so diffs stay small). Unknown keys on a known element type are ignored.

**Bodies.** The indented lines after an element are its body: the text of a text box, the points of a line, the children of a group, and so on. One level of indentation is removed. Blank lines inside a body are kept. A body line that starts with `.` (after the indentation) is written `\.` so it isn't read as a directive; the app adds and removes that escape.

**Comments.** A line starting with `#` is a comment when no element body is open: at the top of the file, and after `.project`, `.palette`, `.style`, `.defaults`, `.section`, `.slide` and `.master` lines, before the next element. Inside a body `#` is text (a Markdown heading).

**Ids.** Slides, masters and elements share one counter. Every id must be a positive whole number, unique in the file. Missing or repeated ids are replaced by new ones when the file is read, and `nextid` is raised above the largest id. Elements inside a component's definition have names instead of ids.

**Numbers.** Positions and sizes are in pixels of the slide (1920 × 1080 by default), with the origin at the top-left corner. Decimals are allowed.

**Yes / no.** Switches are written `yes` / `no`.

## Directives

### `.project`

The header. One per file.

```gl
.project {My Talk} type:slides glversion:5 width:1920 height:1080 grid:20 darkmode:no citestyle:numeric nextid:20

.slide {One} id:1
```

| Parameter | Values | Default | Meaning |
|---|---|---|---|
| `{…}` | text | `Untitled Project` | the project's name (`\presentationtitle`) |
| `type` | `slides` (also `slide`), `page`, `site` | `slides` | what kind of document this is: it says which directives hold the elements (for slides: [`.master`](#master), [`.section`](#section), [`.slide`](#slide), [`.notes`](#notes); for a page: [`.page`](#page); a site holds none: [`.home`, `.entry`](#site)). Everything else in this page is the same for every type. A file of a type this version doesn't know is refused with a message saying so |
| `glversion` | `2` to `5` | `2` | the edition of the Gluon format the file is written in (so a later GluonSlides can recognise older files); older files write it `version:2`, still read. A GluonSlides refuses a file of an edition newer than it reads, with a message saying to update, instead of reading it wrong (0.6.4 reads up to 3: elements written by their type alone; 0.6.5 reads 4: components written `.function {card} width:… height:…`, their instances `.card …`; 0.7.0 reads 5: [flow](flow.md), `.column` / `.row` / `.grid` with their objects nested, objects with no position in the slide's flow, `.flow`; it writes 5 only in a file using them, 4 otherwise) |
| `width`, `height` | pixels | `1920`, `1080` | slide size |
| `grid` | pixels, `0` = off | `20` | the editor's snapping grid |
| `darkmode` | `yes` / `no` | `no` | the editor's dark mode |
| `citestyle` | `numeric` / `authoryear` | `numeric` | citation style |
| `nextid` | number | largest id + 1 | the next free id |
| `author` | text | | shown by `\author` |
| `date` | `YYYY-MM-DD`, `today`, or any text | | shown by `\date` (`today`: the current day) |
| `equations` | `text` | (centred) | display equations follow the text's alignment instead of being centred |
| `poweredby` | `yes` | (none) | a page, a site: "Powered by GluonSlides" small under each exported page, linked to the repository (a new page or site starts with it) |

### `.import`

```gl
.import {macros.gl}
```

Reads another file (a *library*): its components and functions (`.function`), layouts (`.layout`) and theme (`.palette`, `.markdown`, `.defaults.<type>`, `.style.<type>`). A library holds only those and `.import` lines. The app writes imports above `.project`.

A **theme library** gives several files one look, e.g. the pages of a site and the talk about them:

```gl
# theme.gl
.palette primary:#0c4a6e accent:#f59e0b
.defaults.text fontFamily:"EB Garamond" fontColor:@primary
.style.text {title} fontSize:64 fontColor:@accent
```

A file importing it uses its colours, defaults and styles; what the file itself writes wins (a colour of the same name, a default's value, a style of the same name), and the file writes only its own. Several libraries: the later import wins. A library's style edited in the app (Project settings → Styles) is saved in the library, for every file that imports it; it can't be renamed or deleted from a project.

### `.include`

```gl
.include {entries.gl}
```

Reads another file's **records**: lines written like component instances (`.talk title:"…" date:2024-05 venue:…`, words in their body), one per talk, paper, job… They are not drawn where they are written: [queries](#query) draw them. An included file holds only such lines; `tags:"selected, ml"` is a list (comma separated). The app writes includes after the imports (edition 5).

### `.palette`

The project's theme colours, `name:colour`. Elements refer to them as `@name`. Without a `.palette` line the project uses the starter palette: `primary #1d4ed8`, `secondary #0f766e`, `accent #f59e0b`, `dark #0f172a`, `muted #64748b`, `light #f1f5f9`.

```gl
.project {Deck}
.palette primary:#1d4ed8 accent:#f59e0b dark:#0f172a light:#f1f5f9

.slide {One} id:1
```

### `.markdown`

Headings in a text's Markdown (`#`, `##` …): their size, times the text's font size, and their colour. Without it they are as browsers draw them: `#` twice the font size, `##` one and a half times, `###` 1.17 times. It applies to texts, columns, tables and buttons. A library can hold it (a shared look); the project's own settings win, one by one. In the app: Project settings → Defaults → Headings.

| Key | Value |
|---|---|
| `h1` … `h6` | a size, times the text's font size (`h1:1.6`) |
| `color` | the headings' colour (`@primary`, `#1d4ed8`) |

```gl
.project {Deck}
.markdown h1:1.6 h2:1.3 color:@primary
```

A [text style](#styletype) named `h1` … `h6` is that heading's look, over the `.markdown` line: its settings on words (`fontFamily`, `fontSize`, `fontColor`, `bg`, `bold`, `italic`, `underline`). `.style.text {h2} fontFamily:Montserrat fontColor:@accent italic:yes`.

### `.version`

Versions of the file: kinds of alternative it comes in (a language, an audience…), each with its values, the first one the default. Declared after `.project`; an element says what differs in a version in its body (below). The name is also a variable, whose value is the version shown (`visible:"=audience == 'expert'"`).

```gl
.project {Talk}
.version {lang} label:Language values:en,fr,de
.version {audience} label:Audience values:general,expert
```

| Key | Value |
|---|---|
| `{…}` | its name: a variable's (`lang`, `audience`) |
| `label` | what the app calls it (`Language`); the name if not given |
| `values` | its values, separated by commas, the first the default (letters, digits, `-`, `_`) |

**In an element's body**, under its own text: `::name:value` and the settings that differ in that version, then, one level further in, its text in that version (if it differs). Settings and text not given are the element's own. Blocks nest: a block inside another applies when both do, and wins over it. `hidden:yes` hides the element in that version.

```gl
.project {Talk}
.version {lang} label:Language values:en,fr
.version {audience} label:Audience values:general,expert
.slide {Results} id:1
.text id:3 x:100 y:80 width:1200 height:120
	The model converges
	::lang:fr
		Le modèle converge
	::audience:expert width:1400
		The loss is convex, so gradient descent converges
		::lang:fr
			La perte est convexe, donc la descente de gradient converge
.figure id:4 x:100 y:300 width:800 height:500 filePath:figures/chart-en.png
	::lang:fr filePath:figures/chart-fr.png
.shape id:5 x:100 y:900 width:300 height:80
	::audience:general hidden:yes
```

A block naming a version the project doesn't declare, or a value it doesn't have, is an error. A line of the element's own text that starts with `::name:` is written `\::name:`.

**Columns and tables** give their words in a version the same way. A column's words go under `.column` lines with no settings: the widths and alignment stay the element's own. A table's version gives only its rows; the widths, styles and linked file stay the element's own.

```gl
.project {Talk}
.version {lang} label:Language values:en,fr
.slide {Method} id:1
.columns id:6 x:100 y:300 width:1700 height:500
	.column width:60
	Method
	.column width:40
	Results
	::lang:fr
		.column
		Méthode
		.column
		Résultats
.table id:7 x:100 y:850 width:900 height:200
	| Model | Error |
	| A | 0.1 |
	::lang:fr
		| Modèle | Erreur |
		| A | 0,1 |
```

**Names and notes.** A slide's, a section's or a page's name in another version goes under its line: `::name:value {Name}`, one line each. `hidden:yes` there skips the slide in that version: it is not presented, counted or exported in it. Speaker notes take blocks as a text does.

```gl
.project {Talk}
.version {lang} label:Language values:en,fr
.version {audience} label:Audience values:general,expert
.section {Introduction}
	::lang:fr {Introduction}
.slide {Results} id:3
	::lang:fr {Résultats}
.notes
	Start with the headline number.
	::lang:fr
		Commencer par le chiffre clé.
.slide {The proof} id:4
	::audience:general hidden:yes
```

**To review.** `review:` on a block marks words translated by the machine (the Translations table's Translate) and not yet revised: `review:yes` all of them; on an object with several pieces of words, the pieces still to review (`content`, `label`, `col:2` a column, `cell:1,2` a table's cell, row then column). It changes nothing drawn or exported; the app takes it away when the words are edited or accepted.

```gl
.project {Talk}
.version {lang} label:Language values:en,fr
.slide {Results} id:3
	::lang:fr {Résultats} review:yes
.notes
	Start with the headline number.
	::lang:fr review:yes
		Commencer par le chiffre clé.
.text id:5 x:100 y:80 width:1200 height:120
	The model converges
	::lang:fr review:content
		Le modèle converge
.table id:6 x:100 y:300 width:800 height:200
	| Method | Error |
	| Ours | 0.1 |
	::lang:fr review:"cell:1,1 cell:2,1"
		| Méthode | Erreur |
		| Nôtre | 0.1 |
```

**A component's parts** are translated inside the instance's override: the part's text, then its blocks one level in. The part keeps its own text if none is given before the blocks.

```gl
.project {Talk}
.version {lang} label:Language values:en,fr
.function {card} width:900 height:600
	.text name:title x:0 y:0 width:900 height:120
		Title
.slide {Results} id:1
.card id:8 x:100 y:100 width:900 height:600
	::title
		Results
		::lang:fr
			Résultats
```

### Variables

Variables: values that text shows with `.name` and that formulas and [plots](#plot) use by their name. Written in the project, one per line, a value or a computation (Python syntax):

```gl
.project {Deck}
.alpha = 0.05
.method = 'Adam'
.runs = ['adam', 'sgd', 'ngd']
.res = {adam: 0.91, sgd: 0.85}
.cfg.lr = 0.01
.err_pct = err * 100
.best = max(res)
.total = err
	+ alpha
.vars {data/summary.json} sync:yes original:"/home/me/run/summary.json"

.slide {One} id:1
```

- `.name = expression`, at the start of a line: a number, a text in quotes (`'Adam'`), a list `[…]`, a **record** `{key: value}` (a named tuple: its fields are also variables, `res.adam`; nested records too, `cfg.opt.name`), or a computation of other variables (`err * 100`). Tab-indented lines after it continue the expression. Computations are **reactive**: each is computed after the names it uses, wherever it is written, and again when they change (a slider moving, a file rewritten, while presenting and in the exported HTML too). A cycle (`.a = b`, `.b = a`) is flagged on its names. A dotted name defines one field: `.cfg.lr = 0.01`.
- `.vars {file}`: the values of a JSON or CSV file in the project folder (usually `data/`). `sync:yes` (the default) copies `original` again when it changes, like a linked table; `sync:no` keeps the copy as it is.
- The older `.vars name:value …` is still read (a number, or a text).

A JSON file holds an object; nested objects give dotted names (`{"fit": {"a": 2}}` gives `fit.a`, and `fit` is a record), lists are skipped. A CSV file is either `name,value` rows (a first row `name,value` is a header), or a header row of names and rows of values, of which the last is used (a log your script appends to). Names use letters, digits, `_` and `.`.

**Records.** `res.adam` is a field by its name; `res[pick]` the field whose name is the value of `pick` (a choice). `keys(res)` lists the field names, `len(res)`, `sum(res)`, `mean(res)`, `max(res)`, `min(res)` work on its values, `'adam' in res` asks for a field. A formula writing `res.pick` where `res` has no field `pick` but a variable `pick` exists says *did you mean res[pick]?*.

**Who wins.** When the same name comes from several places: a file wins over a constant written here, an input ([slider](#slider), choice…) over both (a constant written here is then its default); a computation is computed over them. Several inputs of one name on different slides each start where they say, each time their slide is shown: on a slide, a variable is at the start of its last input on that slide or one before it (a variable only met later starts at its first input's start). A value moved by hand carries to the next slides until one with an input of that name.

**In text.** `.name` shows a variable (`.err_pct[%.1f]` with a number format, `.show[on|off]` with words for true and false, `.res[pick].acc` picked by another): a dot after a space, the start of a line or a bracket, then a name. Only an existing variable becomes its value: `.gl`, `data.csv`, `e.g.` stay text (the editor underlines an unknown `.word` faintly); a trailing full stop is not part of the name; `\.name` writes `.name` as it is; in `` `code` `` nothing is replaced. The older `\var{name}` still works.

### `.defaults.<type>`

The project's default look for an element type: `text`, `columns`, `table`, `shape`, `figure` or `path`. An element that doesn't set a value takes it from its named style, then from these defaults, then from the built-in look.

```gl
.project {Deck}
.defaults.text fontFamily:"EB Garamond" fontSize:32 fontColor:#0f172a
.defaults.shape bg:#e0f2fe borderCol:#0369a1
.defaults.path stroke:#0f172a strokeWidth:4

.slide {One} id:1
```

Only these properties are inherited:

| Type | Properties |
|---|---|
| `text` | `fontFamily fontSize fontColor textAlign verticalAlign bg borderCol borderWidth borderStyle` |
| `columns`, `table` | `fontFamily fontSize fontColor bg borderCol borderWidth borderStyle` |
| `shape`, `figure` | `bg borderCol borderWidth borderStyle` |
| `path` | `stroke strokeWidth dash fill` |

### `.style.<type>`

A named style (letters, digits, `-`, `_`; starting with a letter), used by elements with `style:name`. Same properties as `.defaults`.

```gl
.project {Deck}
.style.text {title} fontFamily:Montserrat fontSize:64 fontColor:@primary
.style.text {caption} fontSize:20 fontColor:#64748b

.slide {One} id:1
.text id:2 style:title x:100 y:80 width:1200 height:120
	Results
```

The order of precedence: the element's own value, then its style, then `.defaults`, then the built-in look.

A text style is also used on words inside a text, called by its name: `.title {these words}` (see [What goes in text](#what-goes-in-text)). On words a style sets `fontFamily`, `fontSize`, `fontColor`, `bg`, `bold`, `italic` and `underline` (`bold:yes`); the box settings (alignment, borders) stay the box's.

### `.function`

A function: words written once and used in any text by its name, with parameters, as in [Quarkdown](https://quarkdown.com/wiki/declaring-functions/). The first indented line names its parameters and ends with `:` (`:` alone for none): `color=@accent` gives one a default, `note?` makes one optional (empty when not given), and a default with spaces is quoted (`label="two words"`). The lines after it are its body, where `.name` is a parameter's value. In a project file or a library (`.import`).

```gl
.project {Deck}
.function {highlight}
	body:
	\.style fontColor:@accent bold:yes {.body}
.function {greet}
	to from:
	Hello **.to**, from .from

.slide {One} id:1
.text id:2 x:100 y:100 width:1200 height:300
	A .highlight {key point}. .greet {Bo} {Ana}, or .greet from:Ana {Bo}.
```

Called like a style on words: `.name`, then parameters by name (`from:Ana`), then the others in `{…}` in order (at least one `{…}`: `.sig {}` for a function without parameters). Its body takes the call's place, and the calls in it (`.style`, a text style, another function) are expanded in turn. A body line starting with a dot is written `\.` (as any body line). A function's name wins over a text style of the same name.

### `.master`

A master slide: elements drawn under every slide that uses it. It is written like a slide, and its elements follow it.

```gl
.project {Deck}

.master {Default} id:40
.text id:41 x:1680 y:990 width:200 height:60 fontSize:24 textAlign:right
	\slidenumber / \totalslides

.master {Plain} id:42

.slide {Title} id:1 master:none
.slide {Results} id:2
.slide {Appendix} id:3 master:Plain
```

Slides use the first master unless they say `master:none` or `master:<name>`. The app writes masters before the slides.

A master can list the [layouts](layouts.md) its slides are offered first: `.master {Default} id:40 layouts:title,text-figure,figure`.

### `.section`

`.section {Name}` starts a section: the slides after it belong to it, until the next `.section`. A bare `.section` ends the current one.

### `.slide`

```gl
.project {Deck}
.slide {Motivation} id:3 master:Plain
```

| Parameter | Meaning |
|---|---|
| `{…}` | the slide's title (`\slidetitle`); default `Slide N` |
| `id` | its id |
| `master` | `none`, or the name of a master; default the first master |
| `layout` | a [layout](layouts.md)'s name: its elements can hang from its glues (`on:`) |
| the layout's parameters | this slide's values (`split:40`) |

Elements after a `.slide` line belong to that slide, in drawing order: later lines are drawn on top.

On a slide with a layout, an element with `on:` hangs from one of the layout's glues: its position is the glue's, and isn't written. One with `x` / `y` is free, placed by hand:

```gl
.project {Deck}
.slide {Results} id:10 layout:text-figure split:40
.text id:11 on:text
	Adam converges faster than SGD on every run.
.shape id:13 on:figure ratio:1.333 bg:#93c5fd
.text id:14 x:1500 y:1000 width:300 height:50
	Data: run 42
```

### `.layout`

A slide layout: named glues, in percent of the slide, which the slides using it hang their objects from. In a project's `layouts.gl`, your own *My layouts* (for every project), or the app's `layouts/default.gl`, which has eleven (`title`, `section`, `title-content`, `text-figure`, `figure-text`, `two-columns`, `comparison`, `figure`, `two-figures`, `grid`, `rows`). See [layouts.md](layouts.md) for the whole reference.

```
.layout {quote} label:"A big quote" margin:10
	.glue {quote} x:"=margin" y:30 width:"=100 - 2*margin" height:50 dir:down pack:center accepts:text
```

### `.notes`

Speaker notes: an indented block right after the `.slide` line.

```gl
.project {Deck}
.slide {Results} id:3
.notes
	Start with the headline number.
	Then reveal the plot.
.text id:4 x:100 y:80 width:1200 height:120
	Accuracy went from 71% to **93%**
```

### `.page`

A long page (`type:page`): one per file, holding its elements. It is as wide as the header's `width` (1200 for a new page) and ends at its lowest element's bottom (an empty page: 600): the header's `height` is written for the record and recomputed on reading. An element with `step:2` (any step above 1) appears when the reader scrolls it into view; `until` is not used. Inside a [scroll stepper](#stepper) an element's `step` and `until` are that stepper's steps instead.

On a phone (a window narrower than 700 px) the exported page is laid out again, 600 wide: elements side by side go one under the other (the left one first; elements inside a shape stay inside it), a glue going across becomes a column, texts take the whole width. `reflow:no` on the `.page` line keeps the page as it is, scaled down to the window (not written otherwise); a glue's `narrow:row` keeps that glue as it is, scaled down.

```gl
.project {Results explained} type:page width:1200
.page {Results explained} id:1
.text id:2 x:60 y:40 width:1080 height:120
	# Results explained
.text id:3 x:60 y:1700 width:1080 height:300 step:2
	This fades in when scrolled to.
```

### Site

A site (`type:site`) ties pages and talks together; it draws nothing. Each file it lists stays complete (it opens, edits and exports on its own); the site adds one export of all of them, with a menu on each page: tabs on top (the default), a list on the side, or none.

```gl
.project {Lab notes} type:site
.import {theme.gl}
.menu place:side
.home {index.gl}
.section {Results}
.entry {method.gl} title:"How we measured"
.entry {results.gl}
.section {Talks}
.entry {talks/talk.gl}
```

| Line | Meaning |
|---|---|
| `.menu place:…` | where the menu goes: `top` (the default, not written): tabs, a group of two or more pages a tab with a dropdown, a group of one page a tab with the group's name, ☰ on a phone; `side`: a list down the left, groups as headings, with previous / next under each page (pages read in order); `none`: no menu |
| `.home {file}` | the home page: the site's name in the menu links to it; first in previous / next |
| `.section {Name}` | a group of the following entries (a bare `.section` ends it): a tab in the top menu, a heading in the side menu (*Group* in the app); kept with no entries too |
| `.entry {file} title:"…"` | a page or a talk, in order; `title` in the menu (else the page's title, else the project's name) |

**In several languages.** The site declares its languages (`.version {lang} …`) and gives a group's name or an entry's title in another language under its line, as a slide's name: `::lang:fr {Name}`. An entry with no `title` shows its page's title, in the page's own languages (the page's `.page {…}` with its `::lang:fr {…}`). The exported menu, groups and previous / next show the reader's language (each page's language menu; the language chosen carries from page to page).

```gl
.project {Lab notes} type:site
.version {lang} label:Language values:en,fr,es
.home {index.gl}
.section {Results}
	::lang:fr {Résultats}
	::lang:es {Resultados}
.entry {method.gl} title:"How we measured"
	::lang:fr {Comment nous avons mesuré}
	::lang:es {Cómo medimos}
.entry {results.gl}
```

Files are found from the site's folder, in it or its subfolders (`talks/talk.gl`): the app reads and writes only in the folders of the projects you open, so a page elsewhere (`../other/x.gl`) is reported as outside the site's folder (move it in; a plain link to it still works). Exported (`gluonslides build site.gl`, or HTML in the app), each becomes the `.html` next to its `.gl`; a talk is exported as always, without the menu, with a corner link back to the site's home page. The build warns about files that aren't there and about broken links in the pages.

### Elements: `.<type>`

An element of a slide or master is written by its type: `.text`, `.shape`, `.figure`, `.path`, `.columns`, `.table`, `.group`, `.plot`, `.slider`… (in a group's body too). Its parameters are described below. Inside a plot's body, `.text` and `.line` are its layers, not elements.

The longer form `.element.text …` (written up to 0.6.4, files of edition 2) is read the same, and written again in the short form when the file is saved. A file in the short form (edition 3) opens in 0.6.4 and later; 0.6.3 and earlier can't read it. An element of a type the app doesn't know is kept as it is, written `.element.<type>` with its parameters unchanged.

### Components: `.function` with a frame, `.<name>`

A reusable component: a [function](#function) whose line gives a frame, `.function {name} width:W height:H`, holds elements laid out in a W × H frame instead of words. Its first indented line names its parameters, as a function's does (`color=#e0f2fe` a default, `note?` optional; no line when it has none); its elements have a `name` (unique within it) instead of an id, and use a parameter as `.title` in their words and as `bg:.color` in a setting (not in a number: `width:.w` isn't read).

```gl
.project {Deck}
.function {card} width:600 height:400
	title color=#e0f2fe:
	.shape name:frame x:0 y:0 width:600 height:400 radius:24 bg:.color
	.text name:title x:30 y:20 width:540 height:80 fontSize:40
		\.title

.slide {Results} id:3
.card id:20 x:100 y:100 width:600 height:400 title:Results
.card id:21 x:800 y:100 width:900 height:600 color:#fee2e2
	This year
	.text x:10 y:10 width:200 height:40 fontSize:18
		Only on this instance
```

An instance is written `.<name>`, the component's name, with the parameters it gives after its own (`title:Results`); its words fill the first parameter not given on its line. Definitions can be in the project file or in an imported library. Each instance is drawn scaled to its own size, like a group. See [component instance](#component-instance) for overrides. A parameter's name can't be one of an element's own (`id`, `x`, `name`…), and a component named like a directive or an element type (`slide`, `text`) is placed as `.macro.slide`.

**A component that flows** (`.function {talk} flow`, [flow.md](flow.md)) has no frame: its parts have no positions and go one under the other (or as the `.row` / `.column` / `.grid` in it say), and an instance is as wide as it is given and as tall as its parts, unscaled. `gap` (12) and `padding` (0) on the `.function` line space its parts. A part that uses a parameter left empty (in its words, its `link`, any setting) is hidden, and a container left with nothing in it takes no room. An instance placed by flow (no position, or in a container) and changed in nothing writes neither an id nor a position:

```gl
.project {Talks} type:page
.function {talk} flow gap:8
	title date venue? slides?:
	.row
		.text
			**.title**
		.text width:200 textAlign:right
			.date
	.text
		.venue
	.button link:.slides
		Slides

.page {Talks} id:1
.talk title:"Nice talk" date:2026-05 venue:ENPC slides:talks/nice.gl
.talk title:Other date:2025-01
```

The second talk shows no venue and no *Slides* button. Its parts are edited in its definition (the source view): double-click doesn't open an instance that flows.

Files of edition 3 and before wrote a component `.define {card} width:600 height:400` (no parameters) and its instances `.macro.card …`; both are read, and written in the new form when the file is saved.

## Parameters every element has

These come first on an element's line, before the type's own parameters. Only `x`, `y`, `width` and `height` are always written (except for an element in a container or the slide's [flow](flow.md), or hanging from a [glue](layouts.md): its `x` / `y`, and its size unless it keeps its own).

| Parameter | Values | Meaning |
|---|---|---|
| `id` | number | unique id (none inside a component's definition) |
| `name` | letters, digits, `-`, `_` | a name: used by component overrides, by connectors (`{name}`) and by links (`#name`) |
| `style` | a style's name | the named style it uses |
| `step` | 2, 3, … | builds: appears at this step of the slide (step 1, from the start, isn't written) |
| `until` | ≥ `step` | disappears after this step: shown at steps `step`…`until` |
| `locked` | `yes` | can't be moved or resized in the editor (no effect on the slides) |
| `rotate` | degrees | turned clockwise about its centre (the editor turns a path's points instead of setting this) |
| `on` | a container's name (or id) | hangs from that container (a master's `body`, a layout's glue) when not nested under it: its position is the container's (`x`, `y` aren't written; nor `width`, `height` unless it keeps its own) |
| `ratio` | a number | a figure's proportions (width ÷ height), when its glue sizes it |
| `x`, `y` | pixels | top-left corner (of the unturned box) |
| `width`, `height` | pixels | size |
| `bg` | colour | background |
| `borderCol` | colour | border colour |
| `borderWidth` | pixels | border width |
| `borderStyle` | `solid` / `dashed` / `dotted` / `none` | border style |
| `opacity` | 0 to 1 | how opaque (1, not written, is solid) |
| `visible` | a formula | a condition on the variables: the element is shown only while it is true (`visible:"=mu > 0"`) |
| `link` | a target | a click on it goes there (below) |

`bg` and the border parameters are not used by `path`, `group` and component instances, which don't write them.

**Formulas.** Any number of an element (`x`, `y`, `width`, `height`, `rotate`, `opacity`, `fontSize`, `borderWidth`, and the element's own numbers) can be a formula of the [variables](#variables), written with `=` first: `x:"=860 + 300*mu"`, `rotate:"=30*mu"`, `width:"=200 + 50*sigma"`. Formulas use Python's syntax and functions, as in plots. The element is drawn with the formula's value; when a slider moves, it moves, turns, grows, fades or shows with it, on the canvas, while presenting and in the exported HTML (where position, size, rotation, opacity, visibility, font size and border width follow; other numbers keep their starting value). Dragging or resizing it in the editor changes the formula's constant (`860 + 300*mu` dragged 40 to the right becomes `900 + 300*mu`).

`step` and `until` count only for a slide's own elements: elements inside a group or a component appear with it.

**Links.** `link:` makes an object a link (several objects: group them and link the group); a text links words as Markdown does, `[the method](method.gl#results)`. A target is:

| Target | Goes to |
|---|---|
| `method.gl` | another file (a page or slides), from this file's folder (`../talk/talk.gl` too); exported, `method.html` |
| `method.gl#results` | the object named `results` in it (its slide, or scrolled to on a page) |
| `#results` | the object named `results` in this file |
| `https://…`, `mailto:…` | an address (opened in a new tab) |

```gl
.shape id:7 x:60 y:400 width:300 height:200 link:method.gl#results
.text id:8 x:60 y:700 width:600 height:100
	See [the results](#results) or [the paper](https://arxiv.org/abs/2401.00001).
```

The exported file follows them (an exported file opened with `#name` starts there). `gluonslides build` warns about a link to a file that isn't there or to a name no object has.

## Colours

A colour value is one of:

- `#rrggbb` (or `#rgb`);
- `@name`, a theme colour from `.palette`, which changes when the palette does;
- `transparent` or `none`;

optionally followed by `/NN`, the opacity in percent: `bg:@accent/40`, `fill:#000000/25`.

Text commands accept more: see [What goes in text](#what-goes-in-text).

## Element types

Values left out are inherited (see `.defaults`) or take the built-in value in the tables.

### text

A text box: Markdown, math, fields and text commands. The body is the text.

```gl
.project {Deck}
.slide {One} id:1
.text id:1 x:200 y:200 width:800 height:160 fontSize:42 fontFamily:sans-serif fontColor:#0f172a textAlign:center verticalAlign:center bg:transparent borderCol:transparent borderWidth:0 borderStyle:solid
	Welcome to **GluonSlides** with math: $x^2 + y^2 = r^2$
```

| Parameter | Values | Built-in | Meaning |
|---|---|---|---|
| `fontSize` | pixels | `32` (at 1920 wide) | font size |
| `fontFamily` | a font name (quoted if it has spaces), `sans-serif`, `serif`, `monospace` | `sans-serif` | font |
| `fontColor` | colour | `#0f172a` (`#f8fafc` in dark mode) | text colour |
| `bold`, `italic`, `underline` | `yes` / `no` | not set | the whole text bold, italic, underlined |
| `textAlign` | `left` / `center` / `right` | `center` | horizontal alignment |
| `verticalAlign` | `top` / `center` / `bottom` | `center` | vertical alignment |
| `bg`, `borderCol`, `borderWidth`, `borderStyle` | | `transparent`, `transparent`, `0`, `solid` | box |

### shape

Rectangles, rounded rectangles, ellipses, circles and dots. No body.

```gl
.project {Deck}
.slide {One} id:1
.shape id:2 x:100 y:300 width:400 height:300 radius:24 bg:#e0f2fe borderCol:#0369a1 borderWidth:2
.shape id:3 x:600 y:300 width:300 height:200 kind:ellipse bg:@accent
.shape id:4 kind:circle cx:1300 cy:450 r:150 bg:#fca5a5
```

| Parameter | Values | Built-in | Meaning |
|---|---|---|---|
| `kind` | `rect` / `ellipse` / `circle` | `rect` | the shape |
| `cx`, `cy`, `r` | pixels | | a circle's centre and radius: a circle is written with these instead of `x`, `y`, `width`, `height` (its box is found from them). A formula for `r` (`r:"=40*s"`) makes it grow about its centre |
| `radius` | pixels | `0` | corner radius (rectangles) |
| `lockAspect` | `yes` | | keeps its proportions when resized (dots; circles always do) |
| `bg` | colour, or a gradient | `#cbd5e1` | fill; a gradient in quotes, as in CSS: `bg:"linear-gradient(90deg, #e69138 0%, #990000 100%)"` (also `radial-gradient(…)`; its stops may be theme colours, `@accent`, `@accent/40`; a text's, a picture's and a table's `bg` take one too) |
| `borderCol`, `borderWidth`, `borderStyle` | | `#475569`, `2`, `solid` | outline |

### figure

A picture: PNG, JPEG, GIF, WebP, SVG, or a PDF / EPS page. Stored by path only; the image itself is never written into the `.gl` file. No body.

```gl
.project {Deck}
.slide {One} id:1
.figure id:3 x:400 y:150 width:600 height:450 filePath:figures/plot.png originalPath:/home/me/analysis/plot.png sync:yes bg:transparent borderCol:transparent borderWidth:0
```

| Parameter | Values | Meaning |
|---|---|---|
| `filePath` | path | the project's copy (in `figures/`), relative to the project folder |
| `originalPath` | path | where it was imported from |
| `sync` | `yes` | the copy is refreshed when the original changes (a plot your script rewrites) |
| `fileDark` | path | a version of the picture for dark backgrounds (a logo drawn in white), shown when `tone` says dark |
| `tone` | `auto` (default), `light`, `dark` | the background behind it, for `fileDark`: `auto` looks at what lies under the picture's centre on its slide and master (the topmost object with an opaque fill; else the page, dark in night mode) |
| `bg`, `borderCol`, `borderWidth`, `borderStyle` | | box; the built-in look is a light placeholder with a dashed border, so write `bg:transparent borderWidth:0` for a plain picture |

The picture is fitted inside the box, keeping its proportions.

### path (lines, curves, polygons, connectors)

Lines, arrows, curves, polylines, freehand strokes, and closed shapes (polygons, blobs). The body has the points, one per line: `x y` (or `x,y`) as fractions (0 to 1) of the element's box. Resizing the box reshapes the path.

```gl
.project {Deck}
.slide {One} id:1
.path id:9 x:200 y:200 width:500 height:300 curve:smooth end:arrow stroke:#0f172a strokeWidth:4
	0 0.8
	0.3 0.1
	1 0.2
.path id:10 x:900 y:200 width:300 height:300 closed:yes fill:#93c5fd stroke:#1d4ed8 strokeWidth:3
	0.5 0
	1 1
	0 1
```

| Parameter | Values | Built-in | Meaning |
|---|---|---|---|
| `stroke` | colour | `#0f172a` | line colour |
| `strokeWidth` | pixels | `4` | line width |
| `dash` | `solid` / `dashed` / `dotted` | `solid` | line style |
| `curve` | `straight` / `smooth` / `bezier` | `straight` | `smooth`: a spline through every point; `bezier`: the points are a cubic Bézier: start, then control, control, end for each segment |
| `closed` | `yes` | | closes the path (polygon, closed curve) |
| `fill` | colour | none | fill of a closed path |
| `start`, `end` | `none` / `arrow` / `dot` | `none` | what each end has |
| `data` | a CSV in the project | | its points from two columns of the file, fitted to the box and followed when the file changes (copied into `data/`, `original` followed, like plot data); no points in the body then |
| `xcol`, `ycol` | column names or numbers | the first two numeric columns | which columns of `data` |
| `yup` | `yes` / `no` | `yes` | y up, as in a plot (`no`: down, as on the slide) |
| `from`, `to` | `<id>@<side>` or `{<name>}@<side>` | | attached ends (connectors, below) |
| `route` | `straight` / `curved` / `elbow` | `straight` | how a connector goes between its ends |

**Connectors.** A path with `from` and/or `to` is attached to elements of the same slide (or the same group, master or component definition), including elements inside groups. The end names the element by id (`12`) or, when it has a unique `name`, by `{name}` (`{Model}`). The side is `top`, `right`, `bottom`, `left`, `center`, or `auto`, the side facing the other end (also used when `@side` is left out). The points are recomputed from the elements whenever the slide is drawn, so in a hand-written file they can be anything (`0 0` and `1 1`). If an end's element is gone, the line stays where it was last drawn.

```gl
.project {Deck}
.slide {One} id:1
.shape id:12 x:100 y:400 width:300 height:200
.shape id:13 name:Model x:1200 y:200 width:300 height:200
.path id:14 from:12@right to:{Model}@left route:elbow end:arrow x:0 y:0 width:10 height:10
	0 0
	1 1
```

A curved route stores its points as `curve:bezier`.

### columns

Text in 2–4 columns (files of earlier versions: the toolbar now adds a `.row` of `.column` containers with a text each, `share:` their widths; right-click → *Make it a row of columns* converts one). The body has one `.column` line per column, each followed by the column's text (Markdown, math and images, like a text box).

```gl
.project {Deck}
.slide {One} id:1
.columns id:12 x:100 y:200 width:1700 height:600 gap:40 divider:line
	.column width:60
	Left column, **Markdown** and $math$
	.column width:40 valign:center align:center
	Right column
```

| Parameter | Values | Built-in | Meaning |
|---|---|---|---|
| `gap` | pixels | `48` | space between columns |
| `divider` | `line` / `none` | `none` | a line between columns |
| `fontSize`, `fontFamily`, `fontColor` | | the project's text font | text |
| `bg`, `borderCol`, `borderWidth`, `borderStyle` | | transparent, none | box |

Each `.column` line takes:

| Parameter | Values | Default | Meaning |
|---|---|---|---|
| `width` | number | equal shares | relative width (60 and 40 split the space left by the gaps 60 % / 40 %) |
| `align` | `left` / `center` / `right` | `left` | horizontal alignment |
| `valign` | `top` / `center` / `bottom` | `top` | vertical alignment |

Text before the first `.column` line goes into the first column. A column's text line that itself starts with `.column` is written `\\.column`.

### table

The body has optional settings lines (`.data`, `.widths`, `.row`, `.col`, `.cell`), then the rows as Markdown-style lines `| a | b | c |`.

```gl
.project {Deck}
.slide {One} id:1
.table id:30 x:100 y:300 width:1200 height:400 header:yes borders:horizontal stripes:yes
	.data {data/results.csv} sync:yes original:"/home/me/run/results.csv"
	.widths 40,30,30
	.row 1 bold:yes bg:#eeeeee
	.col 3 align:right format:%.2e
	.cell 2,3 color:#cc0000
	| Method | Iterations | Error |
	| NGD | 120 | 0.00123 |
```

| Parameter | Values | Built-in | Meaning |
|---|---|---|---|
| `header` | `yes` / `no` | `yes` | the first row is a header |
| `borders` | `horizontal` / `all` / `none` | `horizontal` | rules: horizontal (as in papers), all cell borders, or none |
| `stripes` | `yes` / `no` | `no` | striped rows |
| `headerBg` | colour | transparent | header background |
| `ruleColor` | colour | the text colour | colour of the rules |
| `fontSize`, `fontFamily`, `fontColor` | | `28`, `sans-serif`, dark | text |
| `bg`, `borderCol`, `borderWidth`, `borderStyle` | | transparent, none | box |

Body lines:

| Line | Meaning |
|---|---|
| `.data {file} sync:yes original:"path" rows:N` | a linked CSV: `file` is the project's copy in `data/`, `original` the file it follows, `sync:no` stops following, `rows` how many rows of a big file are shown (default 20, header included) |
| `.widths 40,30,30` | relative column widths |
| `.row N …`, `.col N …`, `.cell R,C …` | the style of row N, column N, or the cell in row R, column C (counting from 1) |
| `\| a \| b \|` | a row of cells |

Style parameters: `style:<text style>` (a [text style](#styletype)'s settings on words, the other parameters over it), `bold:yes`, `italic:yes`, `color:<colour>`, `bg:<colour>`, `align:left|center|right`, and, for columns, `format`: `%.2f` (fixed), `%.3e` (scientific), `%.4g` (significant digits), `%d` (whole number), `%.1%` (percent). Formats apply only to cells that are numbers.

Cells hold Markdown and math. In a cell, `|` is written `\|` and a line break `<br>`. The cells are always written, also for a linked table, so the file is complete on its own.

### group

Elements grouped together. The body has the children, one level deeper, in the group's own frame: `frameWidth` × `frameHeight` drawn at `width` × `height`. Resizing the group scales everything in it; only the group's line changes.

```gl
.project {Deck}
.slide {One} id:1
.group id:10 x:200 y:100 width:800 height:400 frameWidth:400 frameHeight:200
	.text id:11 x:0 y:0 width:400 height:100 fontSize:32
		Text of the child (one more tab)
	.shape id:12 x:0 y:120 width:400 height:80
```

| Parameter | Meaning |
|---|---|
| `frameWidth`, `frameHeight` | the size of the frame the children are laid out in (here they are drawn at 2×) |

Children are element lines (and component instances); other directives aren't allowed inside a group.

### plot

A plot: **layers** drawn on shared axes, computed from formulas and data with the project's [variables](#variables). Moving a [slider](#slider) redraws it, on the canvas, while presenting and in an exported HTML. The body is kept exactly as written: a line per layer, `.kind key:value …`, followed by that layer's formula or rows.

```gl
.project {Deck}
.slide {Gauss} id:1
.slider id:41 x:100 y:900 width:600 height:70 var:mu min:-3 max:3 increment:0.1 value:0 label:"$\mu$"
.slider id:42 x:800 y:900 width:600 height:70 var:sigma min:0.5 max:3 increment:0.1 value:1 label:"$\sigma$"
.plot id:40 x:100 y:100 width:1200 height:700 lang:python xmin:-6 xmax:6 ymin:0 ymax:0.85 xlabel:"$x$"
	.hist samples:3000 bins:40 density:yes color:@muted label:"samples"
	y = normal(mu, sigma)
	.curve color:@primary width:4 label:"$\mathcal{N}(\mu,\sigma^2)$"
	s2 = sigma**2
	y = exp(-(x - mu)**2 / (2*s2)) / sqrt(2*pi*s2)
	.fill from:mu-sigma to:mu+sigma color:@primary opacity:0.2
	y = exp(-(x - mu)**2 / (2*sigma**2)) / sqrt(2*pi*sigma**2)
	.vline x:mu label:"μ"
	.curve color:@muted dash:dashed label:"standard" lang:latex
	\frac{1}{\sqrt{2\pi}} e^{-x^2/2}
```

| Parameter | Values | Built-in | Meaning |
|---|---|---|---|
| `lang` | `python` / `latex` / `matplotlib` | `python` | how the formulas are written (a layer can say its own); `matplotlib`: the body is a script (below) |
| `xmin`, `xmax`, `ymin`, `ymax` | numbers or formulas | from the layers | the ranges; one left out is found from the layers at the starting values, then kept while sliders move; a formula (`xmin:"=mu - 3"`) follows the variables |
| `xscale`, `yscale` | `log` | linear | logarithmic axes (ticks at powers of 10) |
| `xticks`, `yticks` | `pi` | numbers | ticks at multiples of π (π/2, π, 3π/2…) |
| `aspect` | `equal` | | the same unit on x and y (a circle is round); the ranges grow to fit the box |
| `xlabel`, `ylabel` | text (Markdown and math) | | axis labels |
| `labelStyle` | a [text style](#styletype)'s name | | the labels' and the title's look |
| `grid` | `yes` / `no` | `yes` | grid lines |
| `legend` | `yes` / `no` | `yes` | the legend of the layers that have a `label` |
| `samples` | number | `400` | points computed per curve (a layer can say its own) |
| `fontSize`, `fontFamily`, `fontColor` | | `28`, `sans-serif`, dark | tick labels, axis labels and legend; `fontColor` also draws the axes |

**Layers.** Every layer takes `color` (a colour, `@theme` too; else one of a set), `label` (Markdown and math, for the legend; on markers, plain text next to them), `lang`, and `hidden:yes` (kept but not drawn, also when presenting and exporting). Lines take `width` and `dash` (`dashed` / `dotted`); areas take `opacity`. Parameters marked *formula* may be a number or a formula of the variables (`x:mu`, `from:mu-sigma`). Every number setting of a layer (`samples`, `bins`, `seed`, `width`, `opacity`, `size`, `levels`…) may also be a formula, written with `=` and quoted: `samples:"=100*n"`. The settings that must be whole numbers (`samples`, `seed`, `bins`, `levels`, `resolution`, `grid`) are rounded to the nearest; write `floor(…)` or `ceil(…)` for the other ways.

**Visible when.** `visible:"=model == 'Gaussian'"` draws a layer only while the condition holds (a choice, a checkbox, a comparison: `'SGD' in opts`, `show`, `mu > 0`); its row in the legend comes and goes with it, on the canvas, presenting and in the exported HTML. `hidden:yes` wins over it.

| Layer | Its lines | Parameters |
|---|---|---|
| `.curve` | `y = …` in `x` (helper lines first) | `samples` |
| `.fill` | `y = …` the top, and optionally `y0 = …` the bottom (else 0) | `from`, `to` (*formula*; else the x range), `opacity` (0.3) |
| `.parametric` | `x = …` and `y = …` in `t` | `from`, `to` (*formula*; 0 and 2π), `samples` |
| `.vline`, `.hline` | none | `x` / `y` (*formula*), `label`; dashed unless `dash:solid` |
| `.point` | none | `x`, `y` (*formula*), `size` (7), `label` |
| `.text` | none | `x`, `y` (*formula*), `label` (the text), `align` (`left` / `center` / `right`), `size` |
| `.points` | rows `x, y` (or `x, y, err`), or `data:{file}` | `x`, `y`, `yerr`: columns by name or number (from 1); `size` (5). With one column, x is 1, 2, 3… |
| `.line` | as `.points` | `markers:yes` adds the points |
| `.hist` | one number per row, `data:{file}` with `column`, or a formula of samples | `bins` (30), `density:yes` (area 1; else counts), `from`, `to` (*formula*; else the x range), `samples` (draws of the formula; 1000), `seed` (1), `opacity` |
| `.bar` | rows `name, value` (names make a category axis) or `number, value` | `x`, `y` (columns), `barwidth` (0.8), `offset` (to put several sets side by side) |
| `.heatmap` | `z = …` in `x` and `y` | `colormap` (`viridis`, `magma`, `coolwarm`, `blues`, `gray`), `zmin`, `zmax` (else found once), `resolution` (120 cells across), `colorbar` (`yes` / `no`), `opacity` |
| `.contour` | `z = …` in `x` and `y` | `levels` (how many, 10) or `at:"0.5, 1, 2"` (which values, *formulas*), `colormap` (else `color`), `resolution` (100) |
| `.quiver` | `u = …` and `v = …` in `x` and `y` | `grid` (16 arrows across), `scale` (else the longest arrow fits a cell) |

Text before any layer line is a first `.curve` (comments there belong to the first layer). Rows are separated by commas, semicolons or tabs (or spaces); a first row of names only is a header, and `#` starts a comment.

**Long format**: a data layer (`.points`, `.line`, `.bar`, `.hist`) with `group:<column>` becomes one layer per value of that column, in the order they come: `.line data:{data/runs.csv} x:step y:loss group:run` draws a line per run, each its own colour, its value as its legend label (after the layer's `label`, if any). x and y (a histogram's `column`) default to the other columns. `show` picks which are drawn: written (`show:"adam, sgd"`) or a formula (`show:"=pick"`, a choice; with several at once, the ones ticked); the legend follows, and the axes fit every group so they don't jump.

**Data files**: `data:{data/run.csv}` reads a CSV of the project folder (the panel's *＋ Data file…* copies one into `data/` and writes `original:"…"`, so the copy follows the file your script rewrites, like a linked table). Columns are chosen by their header's name (`x:step y:loss`, quoted if they have spaces) or by number, or by a variable naming one: `y:"=run"`, with a choice whose options are the file's header, draws the column chosen (the axes then fit each column instead of staying as at the start). A big file is thinned to what draws the same picture, on the canvas and in an exported HTML: a line keeps, in each pixel column, its first, lowest, highest and last point (peaks are never lost); points keep one per pixel cell; histograms and bars keep up to 20 000 rows, evenly spread. Only the columns a layer uses are kept, when they are named in the header.

**Histograms of a formula**: with `samples:N`, the formula is drawn N times: random functions give the samples (`y = normal(mu, sigma)`). The draws are seeded (`seed`), so moving a slider moves the same draws instead of making new noise; `i` is the draw's number (0 to N−1).

**`lang:python`**: Python's syntax: `+ - * / // % **`, comparisons, `and` `or` `not`, `a if c else b`, `#` comments, a line ending in an operator or inside brackets continuing on the next. Functions: `exp log log10 log2 sqrt abs sin cos tan asin acos atan atan2 sinh cosh tanh floor ceil round min max pow sign erf erfc gamma factorial clip where heaviside sinc hypot`, constants `pi e tau inf nan`. Random draws: `normal(mu, sigma)` (also `gauss`, `randn()`), `uniform(a, b)`, `rand()`, `exponential(scale)`, `lognormal`, `poisson(lam)`, `binomial(n, p)`, `randint(a, b)`. `math.`, `np.`, `numpy.`, `np.random.` and `random.` in front of a name are ignored, so formulas copied from a script work as they are.

**`lang:latex`**: the formula as you would typeset it: `\frac{a}{b}`, `\sqrt{…}` and `\sqrt[n]{…}`, `x^{2}`, `e^{…}` (the exponential), `\exp`, `\ln` and `\log` (natural), `\sin` and the other functions (with or without brackets: `\sin x`), `|x|`, `\left( … \right)`, `\cdot`, `\times`, products without a sign (`2\pi\sigma^2`), Greek letters (`\mu` is the variable `mu`), subscripts as part of a name (`x_0`, `\sigma_{1}`), `\pi`, `\infty`. Lines (or `\\`) can be `y = …` or `\sigma_2 = …` helpers; `f(x) = …` is the curve.

Formulas are read by the app's own small parser: they can compute numbers and nothing else, so a shared file or an exported presentation can't run code. A mistake (an unknown name, a missing column, a bracket) is written on the plot in red, with the layer and line.

#### Plots written with matplotlib

With `lang:matplotlib` the body is a script in matplotlib and numpy, as you would write it in Python, using the project's variables by name. GluonSlides reads it itself (it is not run as Python), turns each call into the layers above, and reads it again whenever a slider moves, also in the exported HTML.

```gl
.project {Deck}
.slide {Gauss} id:1
.slider id:41 x:100 y:960 width:600 height:70 var:mu min:-3 max:3 increment:0.1 value:0 label:"$\mu$"
.plot id:40 x:100 y:60 width:1400 height:880 lang:matplotlib
	import numpy as np
	import matplotlib.pyplot as plt

	x = np.linspace(-5, 5, 400)
	fig, ax = plt.subplots()
	ax.hist(np.random.normal(mu, 1, 2000), bins=40, density=True, alpha=0.4, label='samples')
	ax.plot(x, np.exp(-(x - mu)**2 / 2) / np.sqrt(2*np.pi), 'C0', lw=2, label=r'$\mathcal{N}(\mu, 1)$')
	ax.axvline(mu, ls='--', color='k')
	for k in range(3):
	    ax.plot(x, 0.1 * np.sin(x + k), label=f'k = {k}')
	ax.set_xlabel('$x$')
	ax.set_title(f'$\\mu = {mu:.1f}$')
	ax.legend()
```

What it reads:

- **Python**: assignments (also `a, b = …` and `+=`), `for` and `if` / `elif` / `else` blocks, list comprehensions, f-strings, texts, lists and tuples, keyword arguments, `import numpy as np` / `import matplotlib.pyplot as plt` (other modules are refused). No `def`, `while` or dictionaries.
- **numpy**: arrays with element-wise arithmetic and comparisons (masks: `x[x > 0]`), slicing (`X[::5, ::5]`), `linspace`, `arange`, `meshgrid`, `zeros` / `ones` / `full`, the math functions (`exp`, `sin`, `sqrt`, `log`…), `sum`, `mean`, `std`, `min`, `max`, `cumsum`, `diff`, `clip`, `where`, `interp`, `trapz`, `polyval`…, and `np.random`: `normal`, `uniform`, `rand`, `randn`, `exponential`, `poisson`, `binomial`, `randint`, `seed`. The draws are seeded: the same every time, so a slider moves them smoothly.
- **matplotlib** (`plt.…` or the axes of `fig, ax = plt.subplots()`): `plot` (with format strings like `'r--'` and `'o'`), `scatter`, `errorbar`, `fill_between` (also `where=`), `hist`, `bar`, `axvline`, `axhline`, `text`, `imshow`, `pcolormesh`, `contourf`, `contour`, `quiver`, `colorbar`; `xlim`, `ylim`, `xlabel`, `ylabel`, `title`, `xscale` / `yscale` (and `loglog`, `semilogy`), `legend`, `grid`, `axis('off')`, `axis('equal')`, `set_aspect`, and the `set_…` names of the axes. Colours: `'C0'`…`'C9'` (matplotlib's cycle, also used when none is given), `'r'`, `'k'`…, `'tab:blue'`, CSS names, `'#hex'`, `(r, g, b)`; `alpha`, `lw`, `ls`, `marker`, `ms`, `label`, `cmap` (viridis, magma, coolwarm, Blues, gray… shown with the nearest of the app's maps).
- As in matplotlib, there is a legend only when the script calls `legend()`, and no grid unless it calls `grid()`. One plot per element: `plt.subplots(2, 1)` is refused (put two plots on the slide).

Anything else (`twinx`, annotations with arrows, styles…) is written on the plot with its line, as are mistakes. In the panel, *Written as: a matplotlib script* shows the script in an editor (colours, suggestions after `np.`, `np.random.` and `plt.`, the line of a mistake marked) instead of the layer cards.

### slider

A slider that sets a variable. Plots that use it are redrawn and values in text that show it (`\var{mu}`, also inside `$…$`) change as it moves, while presenting, in the presenter view (the audience's screen follows) and in an exported HTML. In the PDF export everything is at the starting values.

```gl
.project {Deck}
.slide {One} id:1
.slider id:41 x:100 y:900 width:600 height:70 var:mu min:-3 max:3 increment:0.1 value:0 label:"$\mu$" format:%.1f
```

| Parameter | Values | Built-in | Meaning |
|---|---|---|---|
| `var` | a name | | the variable it sets |
| `min`, `max`, `increment` | numbers | `0`, `1`, `0.01` | the range and the slider's steps (`step:` is the click it appears at, like any element; in older files a slider's or number box's `step:` without `increment:` is its increment) |
| `value` | number | `min` | where it starts, each time its slide is shown (moving it doesn't change the file; see [who wins](#variables)) |
| `label` | text (Markdown and math) | | shown before it |
| `format` | `%.2f`, `%.3e`, `%d`, `%.1%`… | a short number | how the value after it is shown |
| `showValue` | `yes` / `no` | `yes` | show the value after it |
| `accent` | colour | blue | the slider's colour |
| `fontSize`, `fontFamily`, `fontColor` | | | its label and value |

### checkbox, numberbox, textbox, choice

Other inputs that set a variable, like the slider: on the canvas, while presenting, in the presenter view (the audience's screen follows) and in the exported HTML. Using them doesn't change the file; `value` is where they start.

```gl
.project {Deck}
.slide {Inputs} id:1
.checkbox id:3 var:show value:yes label:"Show the fit" x:100 y:100 width:500 height:60
.numberbox id:4 var:n min:1 max:1000 increment:1 value:200 label:"Samples" x:100 y:200 width:500 height:70
.textbox id:5 var:who value:"Ada" label:"Name" x:100 y:300 width:500 height:70
.choice id:6 var:opts options:"Adam, SGD, NGD" value:"Adam, NGD" multiple:yes label:"Methods" x:100 y:400 width:400 height:220
```

| Element | Its variable | Parameters |
|---|---|---|
| `checkbox` | true / false | `value` (`yes` / `no`: ticked at the start) |
| `numberbox` | a number | `min`, `max` (kept inside), `increment`, `value` |
| `textbox` | a text | `value` |
| `choice` | the option chosen (a text), or with `multiple:yes` the options chosen (a list; Ctrl+click in the list) | `options` (separated by commas), `value` (the option(s) chosen at the start, separated by commas); or `source` and `use` (below) |

All take `var`, `label` (Markdown and math), `accent` (a colour), `fontSize`, `fontFamily`, `fontColor`. In formulas a checkbox is `True` / `False` (1 / 0 in arithmetic), a text is compared with `==` / `!=` (`who == 'Ada'`), and a list answers `in` (`'SGD' in opts`, `'SGD' not in opts`). In text `\var{show}` shows *true* / *false*, `\var{show}[on|off]` your own words, a list its options separated by commas.

**A choice's options from a file**, so they match what your experiment wrote:

```gl
.choice id:7 var:run source:data/runs.csv use:header original:"/home/me/exp/runs.csv" x:100 y:900 width:500 height:70
.choice id:8 var:opt source:data/results.json use:keys x:700 y:900 width:500 height:70
```

| `use` | The options |
|---|---|
| `header` (a CSV's default) | the column names |
| `column:<name>` (or a number) | the values of that column, each once, in order |
| `keys` (a JSON's default) | the keys of the object (a list: its items) |
| `keys:<path>` | the keys (or items) of what is at `a.b` inside it |

A file of names only (one per line, or one row) gives those names. `skip:"step"` leaves some options out. The file is copied into `data/` (`original` is followed when your script rewrites it, like a linked table). The options it gave are also kept in `options`, which an export or an unreadable file falls back to.

**Picking by a variable.** In formulas and in `\var{…}`, `name[key]` makes a name from another variable's value: with `results.json` = `{"adam": {"acc": 0.91}, "sgd": {"acc": 0.85}}` (variables `results.adam.acc`, `results.sgd.acc`) and a choice `opt`, `results[opt].acc` is the chosen one's (`\var{results[opt].acc}[%.2f]` in text; `results['adam'].acc` with a written key). On a list, `opts[0]` is an element (`opts[-1]` the last). Only Python formulas take it.

### button

A button: its label (the indented body, Markdown and math) on a shape, and what a click does. For now a click follows its `link:` (another file, a named object, an address: see links); setting a variable or running something will be added to it.

```gl
.project {Deck}
.slide {Start} id:1
.button id:3 shape:pill x:100 y:600 width:420 height:110 link:method.gl#results
	Read the **results**
```

| Parameter | Values |
|---|---|
| `shape` | `rounded` (the default), `pill`, `rect`, `ellipse` |
| `fontSize`, `fontFamily`, `fontColor` | its label's font |
| `bg`, `borderCol`, `borderWidth`, `borderStyle` | its colours (a new one: `bg:@primary`, white text) |

Exported, it looks lighter when hovered and pressed when clicked, can be reached with Tab and pressed with Enter or Space.

### colorkey

A colour key: keys (the runs of a file, written ones) each with a colour, shared by plots and objects so a run has the same colour everywhere. On the slide it is a legend; a click on a key turns it off and on while presenting.

```gl
.colorkey id:30 var:runcol keys:"adam, sgd, ngd" x:1500 y:100 width:320 height:220
	sgd: #000000
```

| Parameter | Meaning |
|---|---|
| `var` | its variable: `runcol.adam` is adam's colour (`runcol[run]` in formulas), `runcol.shown` the keys on (all at the start) |
| `keys` | the keys, separated by commas; or `source`, `use`, `skip`, `original` as a [choice](#checkbox-numberbox-textbox-choice) takes its options from a file |
| `legend` | `no`: not shown on the slide (a chip in the editor) |
| `clickable` | `no`: the legend's keys can't be turned off |
| `label` | a title over the legend |
| `only` | the keys the legend lists: `"=pick"` (a choice) shows only the runs picked; the others are hidden |

The body gives colours set by hand (`sgd: #000000`, `adam: @primary`); a key without one takes the theme colour of its place. A body listing every key (`sgd`, `adam`, `ngd`, one per line) gives the order too.

Use it with `colors:runcol` on a plot layer with `group:` (each value its colour) and `show:"=runcol.shown"` (the legend's clicks show and hide the runs), or in any colour setting: `bg:"=runcol[pick]"`.

**Colours as formulas.** The colours of an object (`bg`, `borderCol`, `fontColor`, a line's `stroke` and `fill`, an input's `accent`) and a plot layer's `color` can be formulas giving a colour: `"=runcol[pick]"`, `"='#dc2626' if err > 0.1 else '@primary'"`, `"=palette(2)"` (the third theme colour), `"=cmap(err, 0, 0.1, 'magma')"` (a colour along a colour map: `viridis`, `magma`, `coolwarm`, `blues`, `gray`). Formulas are always written quoted.

### column, row, grid (flow containers; glue)

A container arranges the objects nested under it, in order: a column one under the other, a row side by side, a grid in `cols` columns, row after row. It is **as big as its content**: its height is what its objects need, plus its padding; it takes the width it is given (its column's, its share of a row, its own `width`, else the slide's). Nothing is written about where an object in it goes. Seen only while editing. See [flow.md](flow.md).

```gl
.column id:10 x:100 y:700 width:800 padding:20 gap:10
	.text id:11
		# Results
	.row id:12 gap:24
		.figure id:13 filePath:figures/loss.png
		.text id:14 width:300
			Adam converges faster.
	.grid id:15 cols:3
		.shape id:16 width:100 height:100
```

An object in a container with no size is sized by it: a text as wide as the column and as tall as its words, a picture as wide as the column keeping its proportions; in a row, the objects with no width share what the others leave. An object that writes a `width` (and/or `height`) keeps it, and the container only places it.

`size:fixed` makes it a **fixed box** (the glue of older files, which wrote it `.glue … dir:down` / `dir:right` / `wrap:yes`, still read): its `x`, `y`, `width`, `height` are kept as written, and it sizes what hangs from it unless `fit:none`.

```gl
.row id:20 name:row x:100 y:600 width:1700 height:300 size:fixed gap:40 fit:none
	.shape id:21 width:400 height:200
	.shape id:22 width:200 height:200
```

| Parameter | Values | Meaning |
|---|---|---|
| `gap` | pixels (24) | between objects |
| `padding` | pixels (0), or `"top right bottom left"` (`"vertical horizontal"`) | inside it, around its objects |
| `align` | `start` / `center` / `end` (`start` for a column, `center` for a row or a grid) | across it |
| `pack` | `start` (default) / `center` / `end` / `spread` | along it, when it is bigger than its content |
| `cols`, `rows` | numbers | a grid's columns and rows (default: the square root of the number of objects; one given, the other what it leaves) |
| `minHeight` | pixels | at least this tall (a container drawn in the editor writes the height drawn); taller when its content needs it |
| `widths` | numbers, comma separated | a grid's columns' shares (`widths:60,40`: 60% and 40%; default equal); dragging the handles between its columns writes them |
| `share` | a number | a container in a row: its part of the width left (shares 60 and 40: 60% and 40%; default 1); containers in a row are as tall as the row; dragging the handle between two writes their shares as their widths |
| `bg`, `borderCol`, `borderWidth`, `borderStyle`, `radius` | as a shape's | the container's look: a box behind its objects (in the slides and the export; none by default) |
| `size` | `content` (default) / `fixed` | fixed: a box of its own size, as written |
| `dir` | `down` / `right` | a grid's order: `right` (default) row after row, `down` column after column (`.grid rows:2 dir:down`) |
| `fit` | `fill` (default) / `none` | a fixed box: fill: constrained to it — its width (height), shrunk together when too many; their size not written. none: objects keep their own size (written) |
| `accepts` | `text`, `media`, `input`, `any`, element types | what new objects go to it first |
| `narrow` | `column`, `row` | a page on a phone: its objects one under the other (`column`, the default), or the container as it is, scaled down (`row`) |

An object can also hang from a container by its name, written elsewhere (`on:body`: a master's or a layout's).

### The slide's flow: objects with no position

An element written with no `x` / `y` (and in no container) goes into the **slide's flow**: a column filling the slide less the theme's padding, its objects one under the other in the order written. A page's flow is as tall as its content (the page grows). A container named `body` (the slide's, its layout's or its master's) is the slide's flow instead.

```gl
.flow padding:"200 96 64 96" gap:28 align:start

.slide {Results} id:10
.text id:11
	Adam converges faster than SGD on every run.
.figure id:12 filePath:figures/loss.png
```

`.flow` (in the project or a library it imports) sets it: `padding`, `gap`, `align`. Without it, a slide leaves 200 at the top for the master's title and 96 at the sides (scaled to the slide's width); a page 64 and 96.

### query

Draws records one under the other, like a [component that flows](#components-function-with-a-frame-name): as wide as its place, as tall as what it found, from the files the project [includes](#include) and more (in the slide's flow, with no position; or placed by hand at a width).

```gl
.query from:talk where:"'selected' in tags" sort:-date limit:5
.query from:talk group:year as:list format:"**.title**, .venue"
.query from:.bib sort:-year
.query from:data/runs.csv as:table columns:"name, score" original:"/home/me/exp/runs.csv"
```

| Parameter | |
|---|---|
| `from` | a kind of record (`talk`: the `.talk` lines of the included files), `.bib` (the project's bibliography: one record per entry, its fields and `key`), or a `.csv` / `.json` file of the project (a row, an object) |
| `original` | `from` a file: the file elsewhere its copy in `data/` follows (the panel's *📄 Data file…* copies one in and writes it), like a linked table |
| `where` | a formula (the language of [variables](#variables), as *Visible when*) over the record's fields and the project's variables: `year >= 2020 and 'selected' in tags`. A field a record lacks is empty |
| `sort` | fields, comma separated; `-` for the largest first (`sort:-date,title`). Numbers compare as numbers, the rest as words |
| `group` | a field: a heading (`### value`) before each of its values (sorted by it first) |
| `limit` | the first N |
| `as` | a component (its parameters taken from the fields of the same name, the record's words for the first not given), `table` (with `columns:`), or `list` (one line per record, `format:` with the fields by name; a `.bib` entry's line is its full reference). By default the component named like the kind, else a table for a data file, else a list |
| `gap`, `padding` | between the records (16), around them |

What it draws is the query's: not saved, not edited on the canvas (the records are edited in their file).

### animation

Variables that move by themselves while presenting, all in step. In the editor it is a dashed chip saying what it does; in the slide show and the exports it is invisible. The body has a line per variable:

```gl
.project {Deck}
.slide {Moving} id:1
.animation id:20 duration:3 easing:inout repeat:once step:2 x:1400 y:900 width:400 height:120
	mu: -2 -> 2
	sigma: 1 -> 0.5
	phase = 2*pi*t/4
```

- `name: from -> to`: from one value to the other over the duration (both may be formulas of the variables);
- `name = …`: a formula of `t` (seconds since it started) and `p` (the eased progress, 0 to 1), and of the variables.

| Parameter | Values | Built-in | Meaning |
|---|---|---|---|
| `duration` | seconds | none | how long; without one it goes on until it stops (formula lines only) |
| `easing` | `linear` / `in` / `out` / `inout` | `linear` | its pace: steady, speeding up, slowing down, smooth |
| `repeat` | `once` / `loop` / `bounce` | `once` | once, again and again, or back and forth |
| `afterwards` | `keep` / `reset` | `keep` | when it stops, its variables keep their values, or go back to the start |

It starts when its slide is shown, or at its build step (`step:2`: the second click; an animation counts as a build), and stops after `until`, at its end, or when the slide is left. Moving one of its variables by hand (a slider) stops it. The PDF shows each step's page as the animations end there (a loop: as it starts).

### stepper

A scroll stepper, on a page only: a stretch of the page (its box) that counts steps as the reader scrolls through it. It is invisible on the published page; in the editor it is a band with a mark where each step starts. The elements whose top left corner is inside it are *in* it: their `step` and `until` are its steps (shown from step `step`, hidden after step `until`), and they hide again when the reader scrolls back. Its body moves variables with the scrolling, as an [animation](#animation)'s does over time:

```gl
.stepper id:30 x:640 y:1400 width:500 height:1500 steps:3 pin:yes
	a: 0 -> 360
	n = step
.text id:31 x:680 y:1420 width:420 height:180 until:1
	First
.text id:32 x:680 y:1420 width:420 height:180 step:2
	Then
.shape id:33 x:810 y:1660 width:160 height:160 rotate:"=a"
```

- `name: from -> to`: from one value at its top to the other at its bottom;
- `name = …`: a formula of `p` (and `t`, the same: the progress, 0 to 1), `step` (its step now) and the variables.

| Parameter | Values | Built-in | Meaning |
|---|---|---|---|
| `steps` | a number | `3` | how many steps; the band is cut in as many equal parts |
| `pin` | `yes` / `no` | `no` | `yes`: the elements in it stay on screen while the band scrolls by (a figure that changes as the text beside it goes on) |

A step starts when its part's top reaches the middle of the window; `p` is 0 when the middle of the window is at the band's top and 1 at its bottom. In the editor its variables follow the canvas's scrolling the same way. On a phone a pinned stepper and what it holds are scaled down as they are; otherwise what it holds is laid out in it, like a card's content.

### component instance

`.<name>` places an instance of the component `<name>` (see [components](#components-function-with-a-frame-name)), scaled to `width` × `height`; any other `.<word>` at a line's start is one, and a component that isn't defined is drawn as a placeholder. Its line gives the component's parameters by name. Its body has, in this order:

1. **Words**: lines filling the component's first parameter not given on the line (a line starting with `.` or `::` is written `\.` / `\::`).
2. **Overrides**, one per element of the definition, addressed by name: `::name key:value …`, optionally followed by an indented body that replaces that element's text (or points). `::name hidden:yes` hides it on this instance.
3. **Extra elements** that only this instance has: ordinary element lines (in the definition's frame).

```gl
.project {Deck}
.function {card} width:600 height:400
	title=Title:
	.shape name:frame x:0 y:0 width:600 height:400 bg:#e0f2fe
	.text name:title x:30 y:20 width:540 height:80 fontSize:40
		\.title
	.text name:badge x:450 y:20 width:120 height:50 fontSize:20
		New

.slide {Results} id:3
.card id:21 x:800 y:100 width:900 height:600
	Results
	::frame bg:#fee2e2
	::badge hidden:yes
```

An override of a name the definition no longer has is shown as a warning in the editor, and a missing definition as a placeholder; neither is an error.

An instance's `tone` (`auto`, `light`, `dark`) says the background behind it to its pictures that have a `fileDark`: all its parts use the same version, chosen from what lies under the instance's centre.

**Built-in components** come with the app, in every project, and are not written into its files: `powered-by` ("Powered by", the GluonSlides icon and name, linked to the repository; their black or white drawings by the background, `tone`). A project or a library it imports that defines a component of the same name uses its own. Their pictures are named `gluon:<name>` (no file).

```gl
.project {Deck}
.slide {Thanks} id:9
.powered-by id:30 x:1300 y:740 width:520 height:262 link:https://github.com/GluonTools/GluonSlides
```

## What goes in text

The body of a text box, a column or a table cell:

- **Markdown**: `**bold**`, `*italic*`, lists, headings (`#`), links, `![](figures/plot.png)` images.
- **Math** with KaTeX: `$…$` inline, `$$…$$` displayed (centred unless the project says `equations:text`). Macros from `macros.tex` work. `\htmlStyle{opacity:0.3}{…}` draws part of an equation faint (only an opacity is accepted there; Slidev's highlighted rows are imported so).
- **Text commands**: `\textcolor{colour}{…}`, `\highlight{colour}{…}`, `\colorbox{colour}{…}`, `\textbf{…}`, `\textit{…}`, `\emph{…}`, `\underline{…}`, `\texttt{…}`. Colours here may also be CSS / xcolor names (`red`, `ForestGreen`), theme colours (`@accent`) and xcolor mixes (`red!60`, `red!50!blue`). Macros from `macros.tex` whose definition uses these commands work in text too.
- **Functions**: `.highlight {words}`, a [function](#function) declared in the project or a library: its body, with the words in place of its parameter.
- **Styles on words**: `.style key:value … {words}`, with `fontFamily`, `fontSize` (a number is pixels like the box's; `120%` or `1.2em` relative to the text around), `fontColor`, `bg` (a highlight), `bold:yes`, `italic:yes`, `underline:yes`; colours as in the text commands. A [text style](#styletype) is called by its name, `.important {words}`, and some of its values may be changed for once: `.important fontColor:@accent {words}`. Calls nest and their words can hold Markdown, math, variables and commands, within a paragraph. The dot goes where a variable's would (at the start, after a space or a bracket); `\.style` is written as it is. A text line starting with a call is written `\.important {…}` in the file (the escape of any body line starting with a dot).
- **Fields**, replaced on each slide: `\slidenumber`, `\totalslides`, `\slidetitle`, `\sectiontitle`, `\presentationtitle`, `\author`, `\date`, `\tableofcontents`.
- **Variables**: `.name`, or `.name[%.2f]` with a format (`%.2f`, `%.3e`, `%.4g`, `%d`, `%.1%`), or `.name[on|off]` (words for true / false), shows a [variable](#variables)'s value, in text and inside math; one moved by an input or an animation changes in place while presenting. Only existing variables are replaced (`.gl` stays text); `\.name` keeps a dot-word as written. The older `\var{name}` works too (an unknown name there shows as `[? name]`).
- **Citations**: `\cite{key}`, `\citep`, `\citet`, `\parencite`, `\textcite`, `\fullcite`, `\cite[p.~5]{key}`, and `\printbibliography` (optionally `[9-]`, `[1-8]`, `[5]`), from `bibliography.bib`.
- HTML, such as `<span style="color:red">…</span>`.

The file keeps all of these as you wrote them: they are only resolved when drawing and exporting.

## Writing `.gl` files from a script

A script can produce a whole talk (one slide per experiment, a table per results file) and the app opens it like any other project. Some tips:

- **The minimum** is a `.project` line and one `.slide`. Every element needs `x`, `y`, `width` and `height`; everything else can be left out, and then follows the project's `.defaults` (or the built-in look). Writing less makes the file easier to restyle later.
- **Ids**: give each slide and element a unique positive number and set `nextid` above the largest. If you leave ids out (or repeat one), the app numbers them when it opens the file; it writes them on the next save. Connectors need ids or unique `name`s to point at.
- **Figures**: put the pictures in the project's `figures/` folder and use `filePath:figures/name.png`. Add `originalPath:/path/to/plot.png sync:yes` to have the copy follow the original, and `bg:transparent borderWidth:0` for a plain picture.
- **Tables from results**: write the rows as `| … |` lines, or link a CSV with `.data {data/results.csv} sync:yes original:"/path/results.csv"` (copy the file into `data/` too).
- **Text**: indent each line of a body with one tab. Escape a line that starts with `.` as `\.`.
- **Builds**: `step:2` on an element shows it on the first click.
- **Look**: put fonts, sizes and colours in `.defaults` and `.style` lines and theme colours in `.palette`, rather than on each element.
- The app rewrites the file in its own order the first time it saves (fixed parameter order, tabs, ids). Comments are not kept.
