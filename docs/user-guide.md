# GluonSlides user guide

What the editor can do and how. The [Gluon format reference](gluon-format.md) has the file format; [developer notes](developer.md) explain the code.

- [Editing](#editing)
  - [Basics](#basics)
  - [Arranging: align, guides, layers, lock](#arranging-align-guides-layers-lock)
  - [Groups](#groups)
  - [Project defaults](#project-defaults)
  - [Styles and theme colors](#styles-and-theme-colors)
  - [Integrated source editor](#integrated-source-editor)
  - [Find](#find)
- [Text](#text)
  - [Fonts](#fonts)
  - [Coloured and formatted text](#coloured-and-formatted-text)
  - [Fields and sections](#fields-and-sections)
  - [Bibliography (`.bib`)](#bibliography-bib)
- [Figures and data](#figures-and-data)
  - [Figures: pasting and linked files](#figures-pasting-and-linked-files)
  - [Columns](#columns)
  - [Tables](#tables)
  - [Variables: values from your results](#variables-values-from-your-results)
  - [Interactive plots and sliders](#interactive-plots-and-sliders)
- [Drawing](#drawing)
  - [Shapes](#shapes)
  - [Lines & curves](#lines--curves)
  - [Connectors and rotation](#connectors-and-rotation)
- [Structure: masters and components](#structure-masters-and-components)
  - [Master slides](#master-slides)
  - [Rows, columns and the slide's flow](#rows-columns-and-the-slides-flow)
  - [Layouts and glue](#layouts-and-glue)
  - [Components (reusable pieces)](#components-reusable-pieces)
- [Presenting and exporting](#presenting-and-exporting)
  - [Presenting, builds and speaker notes](#presenting-builds-and-speaker-notes)
  - [Exporting](#exporting)
- [Importing a talk](#importing-a-talk)
  - [Importing a talk (Beamer, Slidev, Quarkdown, PowerPoint, Keynote, PDF)](#importing-a-talk-beamer-slidev-quarkdown-powerpoint-keynote-pdf)
- [Projects and tabs](#projects-and-tabs)
  - [The start screen](#the-start-screen)
  - [Slides, pages and sites](#slides-pages-and-sites)
  - [Versions: languages and audiences](#versions-languages-and-audiences)
  - [Several projects: tabs](#several-projects-tabs)
- [Help and shortcuts](#help-and-shortcuts)
  - [The search box: Ctrl+K](#the-search-box-ctrlk)
  - [Help menu and keyboard shortcuts](#help-menu-and-keyboard-shortcuts)

## Editing

### Basics

**Adding**: the toolbar (or the search box, Ctrl+K) puts a new object in the middle of what the canvas shows, free (also on a slide with a layout; drag it onto a glue to hang it), a second one a little lower and to the right. **Right-click → ＋ Add here** puts it where you clicked instead (its top-left corner, on the grid): choose a kind (Text, Shapes, Plots…), then what to add (← Back), or *Search…* to type it; clicked inside a glue, it hangs from that glue. On an empty part of the canvas *Add here* comes first in the menu, on an object after the object's own entries. Lines and curves are drawn: their tool starts.

Select an object with a click; **Ctrl+click** (or dragging a rectangle on an empty part of the slide) selects several. **An object under others**: right-click where they overlap, and the menu ends with **Select**, every object under the pointer from the top one down (by name, or kind and first words; more than three: *Select among N overlapping objects*, their list to scroll); or select any object and press **Tab** for the next one in drawing order (the one drawn over it), **Shift+Tab** for the previous, around to the start, which also reaches an object hidden completely. Drag to move, drag the handles to resize (**Shift** keeps the proportions), the round handle above to turn. **Double-click** a text to edit it (the double-clicked word is selected), a group or a component instance to edit inside it; **Esc** or a click outside finishes. The **properties panel** on the right shows what is selected; with nothing selected it shows the slide (title, section, master, speaker notes). **Right-click** a slide or an object for *Go to Gluon file*; a slide's thumbnail for *Add a slide after this one*; an object for *Hang from …* a glue or *Free it* ([layouts](#layouts-and-glue)); a picture for *Convert to LaTeX*.

Everything can be undone (**Ctrl+Z** / **Ctrl+Shift+Z**), objects and slides can be cut, copied and pasted (also between projects, see [tabs](#several-projects-tabs)), and the project is saved by itself as you work.

**Zooming into a slide**, to reach objects that sit close together: **Ctrl+wheel** (or a pinch on a trackpad) zooms around the pointer, **Ctrl+=** / **Ctrl+-** zoom in and out, and **Ctrl+0** fits the slide to the view again. Zoomed, the view scrolls: use its scrollbars, hold **Space** and drag, or drag with the middle button. The control at the bottom right of the canvas shows the zoom (100 % is the slide fitted to the view); a click on the percentage fits it again. Everything works as usual while zoomed (selecting, dragging, resizing, typing; the handles keep their size). Another project or slide size starts fitted. A page fits its width and scrolls instead.

### Arranging: align, guides, layers, lock

The **Arrange** part of the properties panel works on the selected objects:

- **Align**: one object is aligned on the slide (or in the group being edited); several are aligned to each other (left, centre, right, top, middle, bottom edges of the box around them).
- **Distribute evenly** (three or more): equal gaps from left to right or top to bottom; the two outer objects stay put.
- **Layer**: *To front*, *Forward*, *Backward*, *To back*, also **Ctrl+]** / **Ctrl+[** (one step) and **Ctrl+Shift+]** / **Ctrl+Shift+[** (all the way). The order is the order of the lines in the `.gl` file: later lines are drawn on top.
- **🔒 Locked** (**Ctrl+Shift+L**): the object can't be moved or resized by dragging, arrow keys, align or distribute. Dragging on it draws a selection rectangle instead, so a full-slide background never gets in the way; a click still selects it. In the file: `locked:yes`.

**Smart guides**: while moving or resizing, the edges and centre of what you drag snap to the edges and centres of the other objects (the master's too) and of the slide, and a pink line shows what it lines up with. A guide wins over the grid on its axis; hold **Alt** to place freely, without guides or grid.

### Groups

Select several elements (drag a box on empty canvas space, or Ctrl+click) and press **Ctrl+G**. A group keeps its children in its own coordinate frame, so resizing the group scales everything inside it (positions, sizes, fonts, borders) while only the group's line changes in the file:

```
.group id:10 x:200 y:100 width:800 height:400 frameWidth:400 frameHeight:200
	.text id:11 x:0 y:0 width:400 height:100 fontSize:32 ...
		Text body of the child (one more tab)
	.shape id:12 x:0 y:120 width:400 height:80 ...
```

Here the children live in a 400×200 frame drawn at 800×400, i.e. at 2× scale. Double-click a group to edit its children (Esc or a click outside to finish); **Ctrl+Shift+G** ungroups and bakes the scale into the children.

### Project defaults

**⚙ Project settings** (sidebar) sets the project's defaults for text (font, size, color, alignment), shapes (fill, border) and lines (stroke, width, style). They work like CSS: an element's own value wins, otherwise the project default applies, otherwise the built-in one. New elements store no style values, so they follow the defaults, and changing a default updates every element that inherits it. In the properties panel inherited fields are tagged *default*; overridden ones get a ↺ to return to the default. In `.gl`:

```
.project {Deck} ...
.defaults.text fontFamily:"EB Garamond" fontSize:32 fontColor:#0f172a
.defaults.shape bg:#e0f2fe borderCol:#0369a1
.defaults.path stroke:#0f172a strokeWidth:4
```

Older projects store every value in each element; *Use project defaults for existing elements* (in the dialog) makes elements whose values are just the standard ones follow the defaults, keeping values you changed on purpose. Elements inside components inherit the defaults too.

### Styles and theme colors

**Named styles** (Project settings → *Styles*) are reusable looks such as *title* or *caption*, for text, shapes and lines. A text style named *h1* … *h6* is the look of that level of Markdown heading (`#`, `##`…) in every text; a table's row, column or cell (**Text style** in its panel) and a plot's labels (**Labels' text style**) can take a text style too. Pick one in the properties panel (**Style**); **＋** next to it turns the selected element's look into a new style. Changing a style updates every element using it. The cascade is: element's own value → its style → project default → built-in. Field tags in the panel show where an inherited value comes from (the style's name, or *default*).

**Headings** in a text (lines starting with `#`, `##`, `###`) are, as in browsers, twice and one and a half times the text's font size. Project settings → *Defaults* → *Headings* sets other sizes (times the font size) and a colour for them, in every text of the project (`.markdown h1:1.6 h2:1.3 color:@primary` in `.gl`; a theme library can hold it too).

**Theme colors** (Project settings → *Colors*) are the project's palette. Every color field offers them first, then *None* and *＋ Custom…*. Elements refer to them by name, so changing a theme color updates all its uses; renaming one updates the references, and removing one keeps the look (its uses get the color itself). **Opacity** is a separate slider in each color field, so no extra semi-transparent colors are needed.

**Gradients.** A box's or a shape's background colour field has two tabs, *Solid* and *Gradient*. *Gradient* starts from the colour you had, going to a lighter one. The bar shows the stops: drag a stop's handle to move it (or ←/→, Shift for steps of 10), click the bar to add one, and select a stop to give it a theme colour, any colour and an opacity (*Remove stop*, or Delete, while there are more than two). *Linear* has an angle (→ ↓ ↘ ↗ or any number of degrees), *Radial* spreads from the middle, and ⇄ reverses the colours. Theme colours stay theme colours in a gradient, so changing them changes it. Going back to *Solid* keeps the colour nearest the middle. In the `.gl` it is written as in CSS: `bg:"linear-gradient(90deg, @accent 0%, @accent/40 100%)"`.

```
.palette primary:#1d4ed8 accent:#f59e0b dark:#0f172a light:#f1f5f9
.style.text {title} fontFamily:Montserrat fontSize:64 fontColor:@primary
.text id:3 style:title x:100 y:80 width:1200 height:120
	Results
.shape id:4 x:100 y:300 width:400 height:300 bg:@accent/40
```

`@accent` is a theme color, `/40` means 40% opacity.

### Integrated source editor

The editor includes a built-in **source view with syntax highlighting** for `.gl` files (**Ctrl+E**, *Help → The .gl file of this project*, or right-click a slide or an object → *Go to Gluon file*, which opens it at that line), so you can flip between the canvas and the code that generates it. Adjust coordinates by typing instead of dragging, batch-rename colors, or paste in a slide written by a colleague — the canvas re-renders from the text instantly. Tabs switch between the project file and imported libraries.

**Autocomplete** suggests what can come next, from the live element types and components: directives after `.`, an element's parameters, enum values (and colors already used in the file) after `key:`, a component's parameters on an instance line, and its element names after `::` inside an instance (`.card …`). **Enter** or **Tab** accepts a suggestion; Ctrl+Space shows them on demand.

**Variables** are coloured in the source view: `\var{name}` in text, and in a plot's body every name that is a variable (in its formulas and in settings like `x:mu`). Typing in a plot's formula suggests them, with their values. **Ctrl+click** a variable's name (in the source view, in a plot's formula or script editor, or *a slider* in Project settings → Variables) goes to where it is defined: the slider, selected on its slide, or Project settings → Variables, at the file or the value it comes from. In the source view, **Ctrl+click** also goes to other definitions: on a component or drawing instance (`.badge`), to its `.function {badge}` line; on a slide's `layout:` (or a master's `layouts:`), to its `.layout` (a built-in one is shown in `layouts.gl` as comments to copy); on an `.import {file}`, to that file; on a link (`link:talk.gl#results`, or `[words](target)` in a text), where it leads: the object, the other file, the address in the browser; on a query's `from:talk` or `as:talk`, the component drawing those entries (or, with none, the entries in their file), on `from:.bib` the bibliography; on a file (`filePath:`, `.data {…}`, a query's `from:data/runs.csv`), a menu to open it (a file of the project), its folder, or its original's folder.

**Help on any line.** Right-click a line of the source view → **❓ Help: .query** (with the parameter under the cursor: *Help: .query — where:*) shows that directive's part of the format's documentation in a panel beside the editor, the parameter's row highlighted and its short description on top. A plot's layer (`.line`) or a table's `.data` shows its element's part; a component's instance, how instances work. Links in it open their part in the panel; *Read it online* opens the whole format at that place. **Esc** closes it. It works offline (the documentation comes with the app).

**Right-click** in the source view also opens, in the system's file manager, the folder of the `.gl` file shown; on a file path (a figure, a data file, an import), also the folder holding that file, and for a file inside the project the file itself.

### Find

**Ctrl+F** finds, **Ctrl+R** finds and replaces. By default it looks in the **Text**: what you wrote (slides' and sections' names, notes, text boxes, labels, columns, table cells), in the version shown. **The whole .gl** looks in the project's whole `.gl` text instead: formulas, settings and file names too (from the source view, Ctrl+F looks there). Each match is shown where it is: the object selected on its slide (also on a master slide, or inside a group, which is opened), flashed. A match that isn't on a slide (project settings, component definitions) opens the source view at it, and while the source view is open it follows every match. **Enter** / **Shift+Enter**: next / previous; **Aa**: match case; **Word**: whole words only; **.\***: a regular expression (`$1`… in the replacement); **Whole talk / This section / This slide**: where to look; **{ }**: show it in the source view; **Esc**: close. In the replacement field, **Enter** replaces the match shown and goes to the next, **Ctrl+Enter** (or **All**) replaces them all, as one undo step. A replacement in the whole `.gl` is applied as an edit in the source view: if the file would not read afterwards, nothing is replaced.

The [Gluon format reference](gluon-format.md) describes everything the file can hold.

## Text

**Alignment of new text boxes.** A new text box starts with the horizontal alignment you last chose for a text box; before you choose one, it follows the project's default text alignment (Project settings → Defaults), and with none set it is left-aligned.

### Fonts

The font list of a text box (searchable, each name shown in its own font) has:

- **Default:** sans-serif, serif, monospace (the reader's defaults).
- **Built-in:** open fonts shipped with the app (downloaded once into `libs/fonts`): Inter, Roboto, Lato, Open Sans, Source Sans 3, Montserrat, Merriweather, Source Serif 4, EB Garamond, Playfair Display, Computer Modern (the LaTeX look), Fira Code, JetBrains Mono.
- **Project fonts:** `.ttf`, `.otf`, `.woff` or `.woff2` files in the project's `fonts/` folder (**＋ Add font files…** copies them there), so they travel with the project.
- **This computer:** fonts installed on your system.

Exports embed every font the presentation uses (not the generic defaults), so the HTML and PDF look the same on any computer. The licence of a chosen font is shown under the font list (with a warning when it is not an open licence); fonts whose licence forbids embedding are never embedded, and exports tell you which fonts were left out or are not openly licensed. In `.gl`, names with spaces are quoted: `fontFamily:"EB Garamond"`.

### Coloured and formatted text

Text (text boxes, columns, table cells) takes Markdown, math, and the LaTeX commands you already use in math:

```
The \textcolor{red}{important} step, in a \textcolor{@accent}{theme colour}, \textcolor{red!60}{lighter}.
\highlight{yellow}{Marked words}, \textbf{bold}, \emph{italic}, \underline{underlined}, \texttt{code}.
```

Colours are CSS / xcolor names (`red`, `ForestGreen`), `#hex`, theme colours (`@accent`, which follow the palette) and xcolor mixes (`red!60` is 60% red and 40% white, `red!50!blue`). Commands nest and their text can hold Markdown and math. **Your macros work in text too** when they use these commands: with `\newcommand{\important}[1]{\textcolor{red}{\textbf{#1}}}` in `macros.tex`, write `\important{this}` and restyle every use in one place (macros for math only, like `\R`, stay in `$…$`). While editing, **select some words** (or double-click one) and a small bar offers bold and italic, written in Markdown (`**…**`, `*…*`), underline, the theme colours and highlights, written as the commands above, **A+** and **A−** (larger and smaller than the text around: `.style fontSize:120% {…}`, pressed again it changes that size), a row with the project's text styles and functions (`.important {…}`), a **Font ▾** menu (the project's fonts and the usual ones: `.style fontFamily:… {…}`), and ✕ to remove them; pressed again, B, I, U, a colour or a style takes its mark away. **While you type, the box shows the look, not the marks**: bold words are bold, coloured words coloured, larger words larger, headings and equations drawn as they will be; a part's marks (`**`, `\textcolor{red}{`, `$x^2$`) show only while the cursor is inside it, so they can be edited, and are hidden again when it leaves (an equation is typeset once the cursor leaves it). The file keeps the marks: the `.gl` and the source view show them as written. Ctrl+Z and Ctrl+Shift+Z in a box undo and redo the typing and the format bar's changes. Typing `\` suggests the commands. (HTML such as `<span style="color:red">` still works; imports now write `\textcolor`.)

**Styles on words.** `.style fontColor:red fontSize:120% {these words}` sets the font, its size (a number is pixels, `120%` or `1.2em` relative to the text around), colour, a highlight (`bg:yellow`), `bold:yes`, `italic:yes` or `underline:yes` on some words. A text style of the project (Project settings → styles, or `.style.text {important} fontColor:red bold:yes` in the source) is called by its name: `.important {these words}`, and changing the style changes every use; `.important fontSize:90% {…}` changes one value for once. The settings are never translated, only the words. Typing `.` in a text suggests `.style` and the text styles; after `.style ` the settings. Fonts named this way are embedded in exports like the others. `\.style` is written as it is.

**Functions.** Words you use often, with a hole or two, are a function: in the source view write

```
.function {highlight}
	body:
	\.style fontColor:@accent bold:yes {.body}
```

and `.highlight {these words}` in any text gives them that look; change the function and every use follows. The first line names the parameters (`to from:`; `from=me` gives one a default, `note?` makes one optional), the body uses them as `.to`, `.from`; call with `.greet {Bo} {Ana}` (in order) or `.greet from:Ana {Bo}` (by name). A function can hold Markdown, math, variables, styles on words and calls to other functions, and may live in a library (`.import {theme.gl}`) to share it between files. Typing `.` in a text suggests the functions; Ctrl+click on a call in the source view goes to its `.function`.

**Display equations** (`$$…$$`) are centred in their box, as in LaTeX, whatever the text's alignment. To have them follow the text instead (left in a left-aligned box, like LaTeX's `fleqn`), choose it in Project settings → Presentation (`equations:text` in the `.project` line).

### Fields and sections

Text can contain **fields**, commands replaced by their value on each slide (on the canvas, in thumbnails, when presenting and in exports; the `.gl` file keeps the command):

| Field | Shows |
|---|---|
| `\slidenumber` / `\totalslides` | 7 / 24 (as presented: continuation pages of long reference lists count, build steps don't) |
| `\slidetitle` | the slide's name |
| `\sectiontitle` | the slide's section |
| `\presentationtitle`, `\author`, `\date` | the project name, and the author and date from **Project settings → Presentation** (`date:today` always shows the current day) |
| `\tableofcontents` | the sections, the current one in bold |

They mix with normal text and Markdown (`**\slidenumber**`, `Page \slidenumber of \totalslides`) and take the text box's font and style. **Fields ▾** in the toolbar adds a text box with a field already placed where it usually goes (slide number bottom right, a footer, a title page, a table of contents...), and typing `\` in a text box or in the inspector suggests them.

**Sections** group slides. With nothing selected, the properties panel shows the slide's **Section**: a name typed there applies from this slide on (to the following slides that were in the same section), so it both starts a new section and renames one. The sidebar shows a header per section; click it to fold the section's slides. In the file a section starts with `.section {Name}` (a bare `.section` ends it):

```
.project {Thesis defence} ... author:"Ada Lovelace" date:2026-06-30

.section {Introduction}

.slide {Motivation} id:3
.text id:4 x:40 y:1010 width:1840 height:50 fontSize:20
	\presentationtitle · \sectiontitle · \slidenumber / \totalslides
```

### Bibliography (`.bib`)

**📚 Bibliography (.bib)** in the sidebar opens the project's BibTeX entries, which are saved as `bibliography.bib` in the project folder (you can also edit that file directly, or drop in one exported from Zotero, JabRef, etc.). In any text element:

| Command | Numeric | Author–year |
|---|---|---|
| `\cite{key}`, `\citep{key}`, `\parencite{key}` | [1] | (Smith, 2020) |
| `\citet{key}`, `\textcite{key}` | Smith [1] | Smith (2020) |
| `\cite{a,b}` | [1, 2] | (Smith, 2020; Doe & Lee, 2019) |
| `\cite[p.~5]{key}` | [1, p. 5] | (Smith, 2020, p. 5) |
| `\fullcite{key}` | the full reference | |
| `\printbibliography` | the list of every cited work, in order of first citation | |
| `\printbibliography[9-]`, `[1-8]`, `[5]` | part of the list (numbers in citation order) | |

**Long reference lists:** when the list does not fit in its text box, the box shows what fits (with a "continues on +N slides" badge) and the rest continues on copies of that slide (same title, logo and layout) when presenting and in the HTML and PDF exports. Nothing extra is saved in the `.gl` file, and the split follows the bibliography as it changes. To choose the split yourself, put `\printbibliography[1-8]` on one slide and `\printbibliography[9-]` on another.

The selector next to the button switches the style between numeric and author–year; it is stored in the project header as `citestyle:numeric` or `citestyle:authoryear`. References are formatted from the BibTeX fields (authors as "Gödel, K.", year, title, journal or book, volume(number), pages), with LaTeX accents and symbols decoded (`G{\"o}del` → Gödel, `--` → –). Citations are resolved only when drawing and exporting: the `.gl` file keeps the commands as you typed them.

**Autocomplete:** typing `\cite{` (or any of the commands above, or a comma inside one) lists the bibliography entries, both in a text box on the canvas and in the `.gl` inspector. Typing filters by key, author or title; Enter or Tab inserts the key and the closing brace.

**Missing keys:** a key that is not in the bibliography shows as a red `[? key]`, the Bibliography button shows a ⚠ count, the dialog lists the keys, and exports warn about them.

```
.text id:5 x:100 y:200 width:1200 height:100
	Earlier results \cite{einstein1905} were confirmed later \cite{knuth1984,lamport1994}.
.text id:6 x:100 y:800 width:1200 height:200 fontSize:20
	\printbibliography
```

## Figures and data

### Figures: pasting and linked files

While an image or a table is being imported (a large PDF figure takes a moment), a box on the slide shows where it will appear.

**Ctrl+V** with an image in the clipboard (a screenshot, an image copied from a browser or another program) saves it into the project's `figures/` folder as `pasted-<date-time>.png` and adds it to the slide, centred and in proportion. Image *files* copied in a file manager are imported like dropped files (below). **Text** copied from elsewhere (a paper, a web page, an email) becomes a new text box, sized to fit, when you are not editing one. Objects copied inside the app still paste as objects: copying them replaces what the system clipboard held.

**Dropping image files** (PNG, JPG, SVG, PDF…) from a file manager onto the window adds each one as a figure where it was dropped; dropped on an existing figure, it replaces that figure's image. Other files are refused; the window never opens a dropped file in place of the editor. Images dragged straight from a web page can't be dropped: copy the image and paste it with Ctrl+V.

**Dropping a CSV or JSON file** opens a small panel where it was dropped, with a preview of the file: make a **▦ Table** (following the file, or its cells copied in once), a **📈 Plot** or a **📋 Choice** (its column names, a column's values, or a JSON's keys); a JSON can also become **𝑥 Variables**. For a plot, pick a kind (line, points, bars, histogram), the x column and the y columns to draw, one line each (*wide* format); or, for a file in *long* format (`run, step, loss`: a column of names that repeat), one line per value of that column; the panel guesses which, and you can switch. **Let me choose … while presenting** adds a choice under the plot to pick the column, or the run, shown (*several at once* with Ctrl+click). A plot also comes with a **🎨 colour key** that gives each line (or each run, in long format) its colour, the same in every plot using it: hidden while presenting (a chip in the editor) unless you tick *shown as a legend*, where a click shows and hides them. The panel opens in the middle of the window (drag its title to move it), and a dashed frame on the slide shows where the result will go, centred where you dropped. Nothing is copied until you press **Add**; **Enter** makes the same kind of thing as last time, **Esc** cancels. Dropped on a plot, the file is added to it as a layer.

**Only files in the project's folder are read.** Figures, data files, a query's file, included files and a site's pages must be in the project's folder (or a subfolder); a path out of it, or a symbolic link pointing outside, is not read, and the panel says so. A file from elsewhere comes in as a copy, chosen with the panel's button (**📁 Browse**, **Replace…**, **📄 Data file…**) or dropped on the window, and its original is followed one way only: the copy is refreshed, the original never touched. Originals you link are followed from then on. A project you receive (or one whose files were linked on another computer) that follows files outside its folder asks once, listing them: **Follow them** (remembered for that project on this computer) or **Not now** (its copies are used as they are; link a file again with **Replace…** to follow the one you choose). Exports (HTML, PDF, a site's pages) never hold the path of an original.

**Files are copied once.** Linking or importing a file that the project already has, the same original or a file with the same content in `data/` or `figures/` (compared by size, then by a SHA-256 fingerprint), reuses that copy instead of making `run_1.csv`. A file already inside the project folder is used where it is. Two different originals that happen to be equal today (two experiments' `results.csv`) still get a copy each, so each follows its own. **🗂 Project files** in the sidebar lists every file of `figures/` and `data/` with what uses it (*slide 2 · plot*; a click goes there), the ones nothing uses, and **the same file twice** (*same content as run.csv*). The button shows how many could be cleaned up. ↗ opens a file, 📁 its folder (*Open figures/*, *Open data/*: the folder). **Merge** makes what uses a duplicate use the other copy and deletes it (only when both follow the same original, or none); **🔗 Merge all safe duplicates** does that for every such one at once; unused files can be ticked and moved to the trash (it asks once more). Removed files go to the project's `.trash/` folder: *Recently removed* lists them with **Restore** (a merged file comes back and what used it uses it again) and *Empty the trash* deletes them for good. **Project settings → Files** lists the unused ones too.

**Big drawings live in `drawings.gl`.** A path of more than 20 points (an imported outline, a logo, a long freehand stroke) is kept out of the slides: imports move them to the project's drawings library, `drawings.gl` (a library of components), each distinct drawing defined once, and the slide keeps one line, an instance (`.drawing-3 x:… y:… width:… height:…`). For an existing project, **🧹 Move big drawings to drawings.gl** in 🗂 Project files does it. Double-click an instance to edit inside it, as with any component.

**A path drawn from a CSV**: a path's panel has **📄 Points from a CSV file…**: the line (or shape) takes its points from two columns (an outline, a trajectory, a contour your script writes), fitted to its box, y up as in a plot, and follows the file when it changes. **✕** keeps the points as they are, without the file.

A figure imported from a file elsewhere (**📁 Browse**, dropping or pasting a file) is copied into `figures/` and stays **linked** to the original: when the original changes, for example a plot your analysis script just regenerated, the copy is updated and the slide redrawn within a few seconds, without touching anything. The figure's panel has *Update when the original file changes* (on for new imports) and **↻ Reload from the original**. In the file this is `sync:yes` on the figure, next to its `filePath` (the project's copy) and `originalPath`.

### Columns

**Text ▾** in the toolbar (its ▾; the button itself adds a text box) has columns: a **row of columns**, each a column container holding a text (see [Rows, columns and the slide's flow](#rows-columns-and-the-slides-flow)). Each column's width is its *Share* (60 and 40: 60% and 40%); it can hold anything (texts, figures, plots, another row), have a background and border, and align what it holds; the columns are as tall as the row.

```
.row width:1600 gap:40
	.column share:60
		.text
			Left column, **Markdown** and $math$
	.column share:40 pack:center
		.text textAlign:center
			Right column
```

Files of earlier versions have a columns element, text only (below): it is read and edited as before, and right-click → **Make it a row of columns** turns it into one. Text in 2–4 columns: one box, each column edited like a text box (Markdown, math, lists, citations, and images with `![](figures/plot.png)`). Double-click a column to edit it (**Tab** / **Shift+Tab**: next / previous column; **Esc** or a click outside: done); drag the handles on the dividers to change the widths, or pick a preset (50/50, 60/40, 30/70...) in the panel, with the gap, a divider line, and each column's horizontal and vertical alignment. Without a font of their own, columns use the project's text font.

```
.columns id:12 x:100 y:200 width:1700 height:600 gap:40 divider:line
	.column width:60
	Left column, **Markdown** and $math$
	.column width:40 valign:center align:center
	Right column
```

Widths are relative (here 60% / 40% of the space left by the gap). Markdown images work in ordinary text boxes too; they are loaded from the project folder like figures and embedded in exports.

### Tables

**Text ▾** in the toolbar has three ways to add a table: **Table (draw it)**, drag a box on the slide and get the grid that fits it (a click gives the usual 3×3); **Table from a CSV file…**, linked to the file (below); and **Table from pasted cells…**, a box to paste cells copied from a spreadsheet, a CSV or a Markdown table into. Cells hold Markdown and math. Double-click a cell to edit it (**Tab** / **Shift+Tab**: next / previous cell, and Tab in the last cell adds a row; **Enter**: the cell below; **Esc** or a click outside: done). A click picks the cell the panel works on: add or delete rows and columns there, and style the cell, its row or its column (bold, italics, colour, background, alignment, and a number format for a column such as `%.2f`, `%.3e`, `%.1%`). The table has a header row, borders (horizontal rules as in papers, all, or none), striped rows, a header background and line colour; drag the handles on its top edge to change column widths. **Pasting cells** copied from a spreadsheet makes a table. **Dropping a CSV file** on a table makes that table follow the file; dropped elsewhere, it asks what to make (below).

**Import CSV...** copies a file's cells into the table. **Link CSV...** makes the table follow the file: it is copied into the project's `data/` folder and, like a linked figure, the copy is updated when the original changes (a results file your script rewrites), with ↻ Reload and **Unlink** (keep the cells, stop following). A linked table's cells are edited in the file; its styling is kept when the data changes. A big file (results with thousands of rows) shows its first 20 rows, header included; *Rows from the file* in the panel shows more or fewer (`rows:N` on the `.data` line).

```
.table id:30 x:100 y:300 width:1200 height:400 header:yes borders:horizontal stripes:yes
	.data {data/results.csv} sync:yes original:"/home/me/run/results.csv"
	.widths 40,30,30
	.row 1 bold:yes bg:#eeeeee
	.col 3 align:right format:%.2e
	.cell 2,3 color:#cc0000
	| Method | Iterations | Error |
	| NGD | 120 | 0.00123 |
```

Rows and columns count from 1. The cells are always written, also for a linked table, so the project is complete on its own (a `|` in a cell is `\|`, a line break `<br>`).

### Variables: values from your results

Numbers in your text can come from your results instead of being typed: write `.err` in any text box, column or table cell (also inside math: `$\sigma = .sigma$`), or `.err[%.2e]` with a format (`%.2f`, `%.3e`, `%.4g`, `%d`, `%.1%`). Typing a dot after a space lists the variables with their values. Only a variable that exists is replaced, so `.gl` or `data.csv` stay as written (an unknown `.word` is faintly underlined in the editor); `\.name` keeps the dot-word as it is. The older `\var{err}` works too.

**Variables written in the project** are `.name = expression` lines in the file (Project settings → Variables shows them as rows): a value, `.alpha = 0.05`, `.method = 'Adam'` (texts in quotes; the panel adds them when you type plain words), a list, a record `.res = {adam: 0.91, sgd: 0.85}` (its fields are variables too: `res.adam`, or `res[pick]` for the one a choice picks; `keys(res)` lists them), or a computation, `.err_pct = err * 100`, recomputed whenever what it uses changes: a slider, a file your script rewrites, while presenting and in the exported HTML.

**📊 Example: results that update** on the start screen creates a project to try this with: a folder with `data/runs.csv`, `data/summary.json` and the script that writes them, `make_results.py`, and slides that read them (a plot per run with a colour key, a choice of run with its numbers). Run the script again (`python make_results.py` in that folder) and the slides change by themselves.

**Project settings → Variables** is where they come from:

- **From files**: *＋ Link a JSON or CSV file…* copies a file your script writes into the project's `data/` folder and follows it, like a linked table: rerun the analysis and the numbers on the slides update. A JSON object gives its keys (nested ones as `fit.a`); a CSV gives `name,value` rows, or a header of names and the last row of values (a log your script appends to). ↻ reads it again; ✕ stops using it.
- **Written here**: values you just want in one place (a sample size, a date), with *＋ Add a value*.
- **All variables** lists every name, its value and where it comes from. A file wins over a written value, a slider over both.

In the file: `.alpha = 0.05` and `.vars {data/summary.json} sync:yes` (see the [format reference](gluon-format.md#variables)).

### Interactive plots and sliders

**Plots ▾** in the toolbar adds a plot already holding one kind of layer (a curve, an area, a parametric curve, points or a line from data, a histogram, bars, a heatmap, contour lines, arrows), an empty plot, or a matplotlib script. **Interactive ▾** adds what sets variables: a **slider**, a **checkbox** (true / false), a **number box**, a **text box**, a **choice** from a list (one option, or several with Ctrl+click), and an **animation**.

**Moving an input.** On the canvas an input works once it is selected: a first click selects it (and a drag moves it), then clicks tick, slide, type or choose. Dragging its label always moves it, and so does holding **Shift**. While presenting and in the export they simply work.

**Inputs.** All of them set the variable named in their panel, and start where *Starts at* (or *Starts ticked*, *Starts with*) says. In formulas a checkbox is `True` / `False`, a text is compared (`who == 'Ada'`), several choices answer `in` (`'SGD' in opts`); in text, `\var{show}[shown|hidden]` picks words for true and false. Using them on the canvas, while presenting or in the exported HTML doesn't change the file. Typing in a text or number box keeps the keys (the slide show doesn't move) until Enter or Esc. A **choice can take its options from a file** (*📄 Options from a file…* in its panel): a CSV's column names or a column's values, a JSON's keys; they follow the file when your script rewrites it. Then a plot can draw the column chosen (in a data layer's card, the y column list also offers `= run`), and text can show the value of the option chosen: `\var{results[opt].acc}` is `results.sgd.acc` when `opt` is *sgd*.

**Animations** move variables by themselves while presenting, all in step: in their panel, a row per variable, either *from → to* (over the duration, at a pace: steady, speeding up, slowing down, smooth; once, in a loop or back and forth) or *= a formula of t* (seconds) and p (its progress). On the slide an animation is a small dashed chip, invisible when presenting; it starts when the slide shows, or at its *Appears at step* (a click), and stops after *Disappears after step*, at its end, or when you leave the slide; its variables keep where they got to (or go back, if *Afterwards* says so). Grabbing a slider of the same variable stops it. **▶ Preview** plays it on the canvas, and the scrubber shows any moment. The PDF shows where the animations end at each step.

**Right-click a field of the panel** (a number, a colour, *Visible when*, a plot layer's setting) → **ƒ Follow a variable…** opens its formula box right there; **Stop following** (when it has one) keeps the value it gives now. The suggestions fit the field: numbers for a number, colours for a colour (and colour keys as `runcol[…]`; inside the brackets, what picks a key), everything for a condition.

**Making things follow a variable.** Right-click any object → **Follow a variable…**: type to find the setting (Radius, X, Opacity, Visible when…), Enter, then write the formula in a field that starts at the value it has now and lists every variable; the object moves as you type, Enter keeps it, Esc puts it back. Right-click an input or an animation → **Make something follow this…**, then click the object: the same, with the formula started with that variable. On a plot the list shows the plot's own settings (size, opacity, the axis ranges…), a line, then its layers: click one (or →) to see that layer's settings (samples, bins, width, *Visible when*…), ← or Backspace to go back; typing a name also finds it in the layers (*Histogram › Bins*).

A slider's start is kept inside its range: changing *From* or *To* moves it in if needed. A slider (or any input) sets its variable (*Variable* in its panel, `mu` say); plots that use it are redrawn as it moves, and text showing it with `\var{mu}` changes too. It works on the canvas (drag the knob: the slider itself stays put), while presenting, in the presenter view (the audience's screen follows), and in the exported HTML, which needs nothing installed. The PDF export shows the starting values. The same variable can have a slider on several slides, each with its own start: arriving on a slide sets its sliders to their starts (every time), and a slide without one keeps the value from before.

A plot is made of **layers** on the same axes: a histogram of samples, the density curve over it, a shaded region, a line at the mean… In its panel each layer is a **card** showing its kind, colour and name, with buttons to hide it (👁: kept in the file, not drawn, also when presenting), draw it earlier or later (↑ ↓: later layers are on top), duplicate it (⧉) or delete it (✕). Click a card to open its settings: colour, width and line style, ranges that can be numbers or variables (`mu - sigma`), bins, sample count and seed, colour map, the data file (*Choose…* copies a CSV into `data/` and follows it; its columns are then offered in menus)… and its **formula**, in a small editor that colours functions, variables and the layer's own coordinate (`x`, `t`…), suggests names as you type (Ctrl+Space too), and marks in red the line of a mistake (an unknown name is underlined). **＋ Layer** adds a new one, already open:

- **Curves and areas**: a curve `y = …`; an *area* under it (or between `y` and `y0`) from one value to another, both possibly variables (a probability region that follows the sliders); a *parametric* curve `x = …`, `y = …` in `t` (circles, orbits).
- **Markers**: vertical and horizontal lines, points and texts at values or variables (`x:mu`).
- **Data**: *points* (with error bars), a *line*, *bars* by category (`Adam, 0.91`) and *histograms*, from rows typed in the box or from a CSV file. A histogram can also **sample a formula**: `samples:2000` draws `y = normal(mu, sigma)` that many times, and since the draws are seeded the bars slide smoothly with the slider instead of flickering. In a layer's card every number can be a formula: `=100*n` in *Samples* (whole numbers are rounded to the nearest; `floor(…)`/`ceil(…)` otherwise), and **Visible when** takes a condition (`model == 'Gaussian'`) to show a curve only for one choice of a dropdown; its legend row follows. Data in **long format** (one column naming the series: `run, step, loss`) is drawn one line per run with *One per value of* `run` (`group:run`), each coloured and in the legend; *Only show* picks some (`adam, sgd`, or `=pick` for a choice).
- **2D**: a *heatmap* of `z = …` in `x` and `y` with a colour bar (colour maps viridis, magma, coolwarm, blues, gray), *contour* lines (how many, or at which values), and *arrows* of a field `u = …`, `v = …`.

The cards write the plot's text, which stays readable in the source view (Ctrl+E): a line per layer with its settings, then its formula or rows. Changing a setting rewrites only that layer's line; formulas, comments and blank lines stay as typed. You can also edit the text there: typing `.` in a plot's body suggests the layers, a space after a layer the settings it takes (with what they do), a setting's `:` its values (colour maps, theme colours, the data file's columns, variables), and a formula the functions and variables.

```
.hist samples:3000 bins:40 density:yes color:@muted label:"samples"
y = normal(mu, sigma)
.curve color:@primary width:4 label:"$\mathcal{N}(\mu,\sigma^2)$"
y = exp(-(x - mu)**2 / (2*sigma**2)) / sqrt(2*pi*sigma**2)
.vline x:mu label:"μ"
```

**Formulas** chooses how formulas are written: *Python* (`x**2`, `exp(…)`, `np.sin(…)`, `np.random.normal(…)`: copied from a script, they work as they are) or *LaTeX* (`\frac{1}{\sqrt{2\pi\sigma^2}} e^{-\frac{(x-\mu)^2}{2\sigma^2}}`: the same text you show on the slide); a layer can also say `lang:` itself. The panel also has the x and y ranges (empty: found from the layers, then kept while sliders move), log axes, ticks at multiples of π, equal proportions (a circle stays round), axis labels (Markdown and math), text size and colour, grid and legend. A mistake (an unknown name, a missing column, a bracket) is written on the plot in red, with its layer and line.

**Or write it as matplotlib.** *Written as → A matplotlib script* replaces the cards with a script editor: write the plot as you would in Python, `x = np.linspace(…)`, `plt.hist(np.random.normal(mu, 1, 2000), bins=40)`, `ax.plot(x, …, 'C0--', label=…)`, `plt.legend()`, using the project's variables by name. GluonSlides reads the script itself (numpy arrays included), so sliders move it on the canvas, while presenting and in the exported HTML, with nothing to install. The common calls are understood (lines, scatter, error bars, areas, histograms, bars, vertical and horizontal lines, text, images and heatmaps, contours, arrows, labels, limits, log scales, legend, `axis('off')`); anything else is written on the plot with its line. See the [format reference](gluon-format.md#plots-written-with-matplotlib) for the list.

**Objects that follow the variables.** Any number in an object's panel (X, Y, width, height, rotation, opacity, font size…) can be a formula: type `=` and then, for example, `860 + 300*mu`. The variables and functions are suggested as you type, the value the formula gives now is shown under the field (or what's wrong with it), and the field is marked **ƒ**. A plain number typed in replaces the formula. **Visible when** takes a condition (`mu > 0`): the object shows only while it is true; in the editor it stays faintly visible, dashed, so you can still select it. Moving a slider moves, turns, grows, fades and shows these objects on the canvas, while presenting and in the exported HTML; lines and arrows attached to them follow too (and hide with them). Dragging or resizing such an object changes the formula's constant: `860 + 300*mu` dragged 40 pixels to the right becomes `900 + 300*mu`. In the file: `x:"=860 + 300*mu"`.

**Colours that follow.** A **🎨 Colour key** (*Interactive ▾*) gives each key a colour: the runs of a CSV column, a choice's options, or keys you write. In its panel each key has its colour (the theme colours in order, or one you pick), ↑ ↓ to reorder, **🔀 Shuffle** and **↺ Palette order**. On the slide it is a legend, and a click on a key turns it off and on while presenting. A long-format plot layer with *Colours from* `runcol` draws each run in its colour, the same in every plot, and *Only show* `=runcol.shown` hides the runs turned off in the legend. In any colour picker of an object or a plot layer, **ƒ Follow a variable** shows each colour key's colours: click one and the colour follows it (`=runcol['adam']`), or type a formula there. *Colours from* on a long-format layer lists the colour keys. Any colour can be a formula too (right-click → *Follow a variable…* → *Fill colour*): `=runcol[pick]` tints a box like the run chosen in a dropdown, `=cmap(err, 0, 0.1, 'magma')` reddens it as the error grows, `=palette(2)` is the third theme colour.

Formulas are read by GluonSlides' own small calculator, never run as code, so a presentation someone sends you can only draw. These plots are for figures that move or follow your results; for a publication figure, your own plotting script and a [linked figure](#figures-pasting-and-linked-files) remain the right tool. See the [format reference](gluon-format.md#plot) for every layer, parameter, function and command.

## Drawing

### Shapes

The **Shapes ▾** menu adds a rectangle, rounded rectangle, ellipse, circle or dot (and the drawn closed shapes described below). The first five are all `.shape`, with optional parameters that are only written when set: `kind:ellipse`, `radius:24` (corner radius), and `lockAspect:yes` (keep proportions; dots use it). Holding **Shift** while resizing keeps any element's proportions.

A **circle** is described by its centre and radius: its panel has *Radius*, *Centre x* and *Centre y* (and the file says `kind:circle cx:960 cy:500 r:150`). Dragging it moves its centre, resizing it changes its radius, and a radius given by a formula of a slider (`=40*s`) makes it grow and shrink about its centre. *Shape* in the panel turns a rectangle or an ellipse into a circle (about the same centre) and back.

### Lines & curves

The **Lines & curves ▾** menu draws open paths: lines, arrows, curves, curved arrows and freehand strokes. Their closed versions (polygon, closed curve, freehand shape) are in **Shapes ▾**; they are the same element with `closed:yes` and a fill. Pick one, then draw on the slide: drag for lines and arrows (Shift: 45° angles); click to place each point of a curve or polygon and double-click (or Enter) to finish, or click the first point to close; hold the mouse button and draw for freehand. A dashed preview shows every placed point while you draw. Esc cancels.

They are all `.path`. The points are the body, one per line, as fractions (0–1) of the element's box, so resizing the box reshapes the path:

```
.path id:9 x:200 y:200 width:500 height:300 curve:smooth end:arrow stroke:#0f172a strokeWidth:4
	0 0.8
	0.3 0.1
	1 0.2
```

Optional parameters: `curve:smooth` (a spline through every point; default straight), `closed:yes` with `fill:#hex`, `dash:dashed|dotted`, `start`/`end:arrow|dot`. A selected path shows its points: drag them to reshape, double-click the line to add a point, double-click a point to remove it; corner handles scale the whole path (Shift keeps proportions). Freehand strokes are simplified to a few points and drawn as smooth curves, so they can be edited the same way.

### Connectors and rotation

**Lines attached to shapes.** Drag an end of a line or arrow over a shape: dots show its sides and centre, and dropped on one the end is attached; the line then follows the shape when it moves, resizes or turns. A line drawn from one shape to another attaches to both; dragged off, an end comes loose. The panel shows what each end is attached to, the **route** (straight, curved, elbow) and *detach*. In the file:

```
.path id:30 from:12@right to:{Model}@left route:elbow end:arrow ...
```

An end names the shape by id or, when it has a unique name, by `{name}`; sides are `top`, `right`, `bottom`, `left`, `center` or `auto` (the side facing the other end). Pasting shapes together with their connector keeps them connected; a connector pasted alone stays on its shapes on the same slide. PowerPoint connectors come in attached.

**Rotation.** The round handle above a selected object turns it (**Shift**: 15° steps; square angles stick), or type the angle in the panel (`rotate:30` in the file). Turned objects resize along their own sides; aligning and the guides use the box they cover; connectors attach to their turned sides. Lines turn their points. PowerPoint rotations are kept.

## Structure: masters and components

### Master slides

A **master slide** holds what every slide shows: a background, a logo, a footer with `\slidenumber`... With no object selected, the slide panel has **Master slide**: *Create a master slide* the first time, then a choice of master (or *None*, e.g. for the title slide), **✎ Edit** and **＋** (a new master). Editing a master happens on the canvas, like a slide (a teal frame and a banner show it; **Esc** or *Done* returns). On slides, master elements are drawn underneath and cannot be selected; fields show each slide's own values.

```
.master {Default} id:40
.text id:41 x:1680 y:990 width:200 height:60 fontSize:24 textAlign:right
	\slidenumber / \totalslides

.slide {Title} id:1 master:none
.slide {Results} id:2
.slide {Appendix} id:3 master:Plain
```

Slides use the first master unless they say `master:none` or `master:Name`.

### Rows, columns and the slide's flow

An object written with no position goes into the **slide's flow**: one under the other, from below the master's title, as wide as the slide less its margins. A text is as tall as its words, a picture keeps its proportions, and when a text grows, what follows it moves down. So a slide can be just what it says:

```gl
.slide {Results} id:10
.text
	Adam converges faster than SGD on every run.
.figure filePath:figures/loss.png
```

Inside it, **.column**, **.row** and **.grid** arrange what is nested under them, and are as big as their content: in a row, objects share its width; a grid has `cols` columns. `gap` and `padding` set the spacing, `align` where each object sits across. Add them from the toolbar's **Flow** menu (drawn: as wide as you draw them; empty, they keep the height drawn), and change them in their panel. What you add goes where you are: with an object in a row or column selected, right after it; with a container selected, at its end; with nothing selected on a slide using the flow, at the end of the flow; a shape drawn inside a container goes into it, at the size drawn. Drag the **handles between the columns** of a selected row or grid to change their widths (a row's columns get shares, a grid its `widths:`). A selected row's panel sets how many **Columns** it has (more adds empty ones; fewer moves what the last ones held into the last one kept); a grid's sets its Columns, Rows and the order they fill in, and starts with 2 columns. An object that writes a `width` keeps it; resizing one in a row or column gives it its own width (it stays in it). Right-click a free object for *Hang from the slide's flow*, and *Free it* to place it by hand again. The theme sets the flow's margins with a `.flow padding:"200 96 64 96" gap:28` line (in the project or a library it imports); a master's container named `body` is the flow instead. A page's flow makes the page as long as its content. The details: [flow.md](flow.md).

### Layouts and glue

A **glue** is a box that arranges the objects hanging from it: one under the other (or side by side), aligned; it sizes them to fit (*constrained to the glue*, the default), or keeps each one's own size. A **layout** is a set of glues: with no object selected, the slide panel shows a picture of each layout (the master's first) and its settings for this slide, such as the column split. The slide's title comes from the master (a text showing `\slidetitle`; the panel offers to add it), so layouts never add a second title. New slides keep the layout of the slide before; the layout's empty glues show **＋ Text** / **＋ Figure** buttons.

Drag an object onto another glue to hang it there (the glues show while you drag), or right-click it: *Hang from …* / *Free it*. Drop it outside them — or resize it, or nudge it with the arrow keys — and it becomes **free**, placed by hand; the note that appears, or its panel, hangs it again. Hold **Alt** while dragging to keep it as it is. Draw your own fixed glues with the toolbar's **Flow** menu (*Fixed box: a column / a row*), and set how they arrange in their panel.

Eleven layouts come with the app (`layouts/default.gl`). **✎ Edit this layout** puts a layout's glues on the slide to change, then **Save the layout** (every slide using it) or **Save as new**; a slide's own glues can be saved as a layout too — **to this project** (its `layouts.gl`) or **for all my projects** (*My layouts*, in your settings folder; one named like an app layout replaces it everywhere). **✎ This project's layouts** / **✎ My layouts** (or *Project files › Libraries*, also for `drawings.gl` and `macros.gl`) open them as text in the source editor. A slide can **make its layout its own** to change it there only, and a master can say which layouts it offers (**Layouts it offers**, while editing it). The details: [layouts.md](layouts.md).

### Components (reusable pieces)

Select some objects (or a group), type a name under **Make Component** in the properties panel and press Enter. The objects are saved as a component in `macros.gl` and replaced by an *instance*; insert more instances from the **Components ▾** menu (each shown with a small preview). Every instance follows its definition.

A component can have **parameters**, like a function on words ([Coloured and formatted text](#coloured-and-formatted-text)): what changes from one instance to the next (a card's title, its colour). Its definition names them on its first line (`title color=#e0f2fe:`) and its elements use them, `.title` in a text, `bg:.color` in a setting. Each instance gives them on its line (`.card … title:Results color:#fee2e2`), or a title as its words; the instance's properties show a field for each, empty for the default.

Editing on the canvas:

- **Double-click an instance** (or *Edit this instance*) to move, restyle, add or delete its elements. Changes are saved as overrides of that instance only: a moved element becomes `::name x:…`, a deleted one `::name hidden:yes`, a new one an extra element. The selected element shows its `::name` and what is overridden, with *Reset to component*.
- **Edit definition (all instances)** opens the component itself: every instance follows. Element names (used by overrides) can be renamed there.
- **Go to definition** opens its `.function {name} width:… height:…` block in the source view; the instance's properties also list its element names.

**Components that flow** have no frame: `.function {talk} flow` lists its parts with no positions (one under the other, or in its `.row` / `.column`), and each instance is as wide as its place and as tall as its parts. A part using a parameter left empty is hidden (a talk without slides has no *Slides* button), and `link:.slides` uses a parameter in a link. Written with no position, `.talk title:"Nice talk" date:2026-05` lines go one under the other in the page's or slide's flow: a list of entries, placed by the component. Edit their parts in the definition (the source view); the panel edits each instance's parameters.

**Queries: entries kept in their own file.** `.include {entries.gl}` reads a file of entries (`.talk title:… date:… tags:"selected, ml"`, one per line) without drawing them; a **query** (**Add → Flow → Query**) draws them where it is: `.query from:talk where:"'selected' in tags" sort:-date limit:5`. Each found entry is drawn with the component named like its kind (`as:` another, `as:table` with `columns:`, or `as:list` with `format:".title, .venue"`), one under the other; `group:year` puts a heading before each year. `from:.bib` lists the project's bibliography, `from:data/talks.csv` a data file's rows (**📄 Data file…** in its panel copies a .csv or .json into `data/`, followed when it changes, like a figure). The same entries can be shown by several pages (a web page, a CV), each with its own components. What a query shows is redrawn when the entries change; it is edited in its panel (From, Where, Sort by…), the entries in their file.

To edit the entries, Ctrl+click the `.include {entries.gl}` line in the source view (</>): the file opens in a tab of its own, its comments kept; Apply redraws the queries and it is saved with the page. An entries file isn't a project: open the page that includes it.

**📄 Example: a CV and a web page from one list** on the start screen makes a folder to try this with: `entries.gl` lists jobs, degrees, papers and talks once; `CV.gl` (as wide as an A4 sheet, its look in `cv-theme.gl`) and `web.gl` (a web page, its look in `web-theme.gl`) show them with queries. Add a line to `entries.gl` and both follow. Export → PDF prints the CV on A4 sheets, breaking between entries, never through one.

**Powered by** (in the **Components ▾** menu of every project): "Powered by", the GluonSlides icon and name, for a closing slide. A click on it, presenting or in the exported file, opens the project's page. Its drawings are black on a light background and white on a dark one, chosen by what is behind it (the slide, its master, a shape under it, night mode); *Background* in its properties sets *Light* or *Dark* yourself, for a photograph behind it. It is the app's own: nothing is added to your files, and a component of yours called `powered-by` replaces it (*Edit definition* on it makes that copy in your project for you). A new presentation starts with it in the middle of its second slide, after a blank first one: delete that slide, or move it to the end. A new page or site has it small under each exported page instead, like a footnote; Project settings → Presentation → *Powered by GluonSlides under the exported page* turns it off (`poweredby:yes` in the `.project` line); a page exported with its site follows the site's setting.

```
# macros.gl
.function {card} width:600 height:400
	title color=#e0f2fe:
	.shape name:frame x:0 y:0 width:600 height:400 radius:24 bg:.color
	.text name:title x:30 y:20 width:540 height:80 fontSize:40
		\.title
```

```
# Deck.gl
.import {macros.gl}
.project {Deck} ...

.slide {Results} id:3
.card id:20 x:100 y:100 width:600 height:400 title:Methods
.card id:21 x:800 y:100 width:900 height:600 color:#fee2e2
	Results
	::title fontSize:48
	.text x:10 y:10 width:200 height:40 fontSize:18
		Only on this instance
```

- `.function {name} width:W height:H` holds elements laid out in a W×H frame, after its parameters' line; an instance is drawn scaled to its own size, like a group. Definitions can live in the project file itself or in any imported file (`.import {file.gl}`); `macros.gl` is just where **Make Component** puts them. Files before 0.6.5 wrote `.define {name} …` and `.macro.name …`: they are read, and written in the new form when saved.
- Elements inside a definition have a `name` instead of an id. In an instance, `::name key:value` overrides properties of that element, an indented body replaces its text, and `hidden:yes` hides it. The instance's words come first, then the overrides, then any extra elements that only this instance has.
- Overrides whose element no longer exists in the definition are flagged (⚠) instead of silently dropped; a missing component shows a placeholder.
- **Detach** turns an instance into an ordinary group with the overrides applied; **Reset all overrides** returns it to the definition.

## Presenting and exporting

### Presenting, builds and speaker notes

**◧** and **◨** at the ends of the toolbar hide the slides pane and the properties pane (**Ctrl+Alt+1**, **Ctrl+Alt+2**), to give the slide the whole window, for instance next to another window. **Drag a pane's inner edge** to make it wider or narrower (dragged nearly shut it hides; a double-click gives the usual width back). Both are remembered.

**▶ Present** (top right of the toolbar, or **Shift+F5**) starts the slide show from the current slide; **F5** starts from the first one. It shows exactly what the HTML export shows, full screen. **Esc** returns to the editor on the slide where you stopped.

| Keys | |
|---|---|
| → ↓ Space PageDown Enter, click | next step or slide |
| ← ↑ PageUp Backspace, right-click | back |
| Home / End | first / last slide |
| a number, then Enter | go to that slide |
| B or . / W or , | black / white screen (any key returns) |
| S | presenter view |
| F | full screen (in the exported HTML) |
| T / R, + / − | presenter view: pause / reset the timer, notes size |

**Builds:** select an object and set **Appears at step** in the properties panel: at step 2 it appears on the first click, at step 3 on the second, and so on (like Beamer's `\pause`). **Disappears after step** makes it go again after that step (shown at steps 2–3, say: Beamer's `\only<2-3>`, Slidev's `v-switch`), for content that replaces other content in the same place. A purple badge on the canvas shows the steps ("2", "2–3", "1 only"), and a thumbnail how many steps its slide has. **The step bar** (in the toolbar, on a slide that builds up) shows and edits the slide at one step: a segment per step and *All*, the steps looked at in yellow. Click a step to see it: its objects are drawn as usual, the other steps' objects faint, and clicks go through them to what is underneath; what you add then appears at that step. Click it again (or *All*) to see everything. **Shift+click** another step looks at the run from one to the other. With nothing selected, **← / →** go to the previous / next step, and past a slide's last step to the next slide at its first (← back to the previous slide at its last); **Ctrl+← / →** add one more step on that side (every step is *All*); **↑ / ↓** still go a slide at a time. It only changes the view: nothing is written to the file but the step of what you add. A slide chosen in the list starts with *All*. The PDF export works like the slide show: each step becomes a page of its own (a slide with three steps gives three pages), so the PDF can be presented the same way.

**Speaker notes:** with nothing selected, the properties panel shows the current slide's notes.

**Presenter view** (**🗒 Presenter view** in the toolbar, or **S** while presenting): this window shows the current slide, the next step, your notes, a timer (**T** pauses, **R** resets) and the clock, and a second window shows the slides to the audience. With two screens connected, **Present** starts in the presenter view by itself and puts the audience window full screen on the other screen. With one screen the audience window opens normally: drag it to the projector and press **F**. (On Wayland apps can't place their windows, so you may have to drag it there as well.) Without an audience window the presenter view works as a rehearsal mode. Navigating in either window moves both; **Black** blanks only the audience's screen.

The exported HTML has the presenter view too: open it in a browser and press **S** (allow the pop-up). The exported file contains the speaker notes, so remove them before sharing it if they are private.

```
.slide {Results} id:3
.notes
	Start with the headline number.
	Then reveal the plot.
.text id:4 x:100 y:80 width:1200 height:120
	Accuracy went from 71% to **93%**
.figure id:5 step:2 x:100 y:250 width:900 height:600 filePath:figures/plot.png
.figure id:6 step:2 until:3 x:100 y:250 width:900 height:600 filePath:figures/plot-old.png
```

`.notes` (indented text after the `.slide` line) holds the notes; `step:N` on an element is the step at which it appears (step 1, the default, is not written).

### Exporting

**Export** (toolbar): **HTML** makes one file that plays the presentation in any browser (keyboard navigation, presenter view, the fonts embedded; pages and talks it links to are in it too; a page or a site can also be a folder of files: [Slides, pages and sites](#slides-pages-and-sites)); **PDF** a vector PDF made with Chrome, Chromium or Edge if one is installed (otherwise from pictures of the slides), one page per build step.

**📦 Zip** (next to HTML and PDF, or *Share as a zip* in Ctrl+K) puts the project in one `.zip` to send to someone who has Gluon: the `.gl` file, the files it links to (a site's pages), and every figure, data file, imported library, font (`fonts/`), `macros.tex` and `bibliography.bib` they use, so that the same talk opens and builds on their computer. A file the talk uses from elsewhere on your computer (a library imported by its full path, a figure not copied into the project) is copied in (`shared/`, `figures/`, `data/`) and its path rewritten. What you choose is what happens to the copies that follow a file elsewhere (a figure kept in sync with a script's output, a linked table or data file):

- **Only local files** (the default): only the copies go; they stop following their originals, and nothing in the zip tells where your files are.
- **Relative paths**: they keep following, their originals written relative to the project (`../../results/plot.png`), so on a computer laid out the same they still update. (On Windows, one on another drive can't be written relative to the project: it is removed.)

The report lists what was removed or rewritten, the files not found, and the fonts installed on your computer only (not in the zip).

**From the command line**, without opening the app: `gluonslides build Talk.gl` writes `Talk.html` next to the project, and `--pdf` adds `Talk.pdf`; `-o folder/` puts them elsewhere. As in the app, the HTML is one file holding every `.gl` the project links to (a site: `gluonslides build site.gl` → `site.html`); `--files` writes a folder of files instead (a site: all its pages in `site_html/` next to `site.gl`, or in the `-o` folder, to put online). It is the same export as the toolbar's (it runs the app's page in a hidden Chrome, Chromium or Edge, which must be installed), so a script can rebuild the slides after the results change: `python make_results.py && gluonslides build Talk.gl --pdf`. The project is only read: linked figures, tables and data files are refreshed as when it is opened (from the originals followed in the app on this computer; the others are named in a warning, and `--trust-originals` follows them all for that build), and nothing else is written. From the source, run `python app.py build Talk.gl` (`build --help` lists the options). On Windows the installed app has no console, so its messages are not shown; the exit code still says whether it worked (0) or not (1).

## Importing a talk

### Importing a talk (Beamer, Slidev, Quarkdown, PowerPoint, Keynote, PDF)

**⬇ Import Talk...** on the start screen (with an icon for each format it reads: Beamer, Slidev, Quarkdown, PowerPoint, Keynote, PDF; the same icons mark the dialog's formats, the files you chose and the examples) turns an existing talk into a new project (in a folder you choose, with the figures copied into `figures/`). Drop it on the dialog or choose it: the `.zip` (as Overleaf downloads it), the project folder, or **all its files at once**. A talk split over several `.tex` or `.md` files is fine: the main one is found and the others are read from where they are.

**Try it first:** *Or try an example* in the dialog fills it with a small example talk, *Heat in a rod*, in each format: Beamer with its PDF, Slidev, Quarkdown with its PDF, PowerPoint with its PDF, Keynote alone, Keynote with its `.pptx` and PDF together, and a PDF. Choose where to save it and import it to see what each way gives. (The examples are in the app's `examples/imports/` folder; `build_examples.py` there makes them again.)

**Have the talk in several forms? Give them all.** The more of them, the closer the copy: the dialog suggests what to add (a `.pptx` alone: its PDF, and the `.key` if it was made in Keynote).

**Keynote** (`.key`, Keynote 6 or later: a single file; a package folder must be saved again as one file from Keynote): slides in order, text boxes with their sizes, colours, bold and italics, bullets, shapes (rounded boxes, circles, drawn outlines, with their fill, border and opacity), groups, pictures (cropped as their mask shows), speaker notes, and the template's logos and backgrounds as a master. **Equations** come over as LaTeX, not pictures: Keynote keeps their source, so an equation inside a sentence becomes `$…$` there and one on its own line `$$…$$` (xcolor names such as `OliveGreen` become their colour). Builds, transitions, charts and tables are not converted (the import says so). Text may wrap a little differently, as the fonts differ.

**With the compiled PDF.** If the PDF of the talk comes along (in the zip or the folder, next to the main file, or chosen with it), it is used as the ground truth for the layout: slides are paired with its pages (Beamer numbers pages by frame; each element is looked for on the overlay page of the last step it is shown at), text, columns and tables are moved onto the PDF's text and take its font sizes, figures go where its pictures are, and boxes, formulas and rules move with what they belong to. Only positions and sizes change, never the content; a PDF that isn't this talk is ignored. **Figures missing from the source** (a zip without its `figures/`, an image that moved) are taken from the PDF: the picture or drawing the PDF shows where the figure goes is saved as `figures/<its name>.png` at twice the slide's resolution. Without a PDF a missing figure stays a placeholder of the right name and place, to drop the file into. It needs the PDF component (below). The dialog's *Use the compiled PDF* turns it off.

**Keynote with its PowerPoint export (and PDF).** Give the `.key` and the `.pptx` exported from it together (File → Export To → PowerPoint), and the PDF too if you have it. The `.key` is the main source; the `.pptx` fills what it lacks. First the two are checked to be the same talk: the slides, in order, must share most of their words (hidden slides aside); if they don't, only the `.key` is used, and the import says why. Then, object by object, matched by their place and words: a chart, table or line the Keynote import leaves out is taken from the `.pptx`; an equation the Keynote document holds as a picture (made with MathType, say) becomes the `.pptx`'s LaTeX at its place; a text whose equations were lost takes the `.pptx`'s words, and the pictures of those equations beside it go. Pictures it brings are copied into `figures/` (named `pptx-…`). The PDF then places the texts as below. The import tells you how many objects came from the `.pptx`.

**PowerPoint and Keynote with their PDF.** A deck exported as PDF next to the `.pptx` or `.key` (or chosen with it) is used too, slide by slide: each text is drawn as GluonSlides draws it and moved so that its words land where the PDF has them (by its left edge, middle or right edge as it is aligned; by its top, middle or bottom as it is anchored), and widened when it would wrap onto more lines than there. A text all in one colour on the page takes that colour. Charts, SmartArt and other objects not converted are cut from the page as pictures. Without the PDF the texts keep PowerPoint's own boxes, less its margins inside them.

**Fonts.** The fonts the talk uses travel with the project: one installed on your computer under an open licence (OFL, Apache…) is copied into the project's `fonts/`; one that isn't installed is named in the import's warnings (its texts are drawn in a similar font until you install it or add its files in *Project settings → Fonts*).


- **Beamer**: the `.tex`, or the `.zip` of the LaTeX project as Overleaf downloads it (the main file is found). Frames become slides with their titles, `\section`s become sections (with section slides if the talk has `\AtBeginSection`), the title page is rebuilt, and the footer's page number and the frame-title bar go on a master slide. Text keeps bold, italics and colours; math stays LaTeX (`align*` becomes `aligned`), and the document's macros (`\newcommand`, `\DeclareMathOperator`) go into `macros.tex` with colour names resolved; `itemize`/`enumerate`, `\includegraphics`, `tcolorbox` and Beamer blocks are converted; `columns` (also nested) become a columns element (separate boxes when a column reveals content step by step) and `tabular` a table element (header and rules from its `\hline`s / `\midrule`s, all borders with `|` in the column spec); `\cite` and the `.bib` are kept. Overlays (`\pause`, `\item<2->`, `\only`, `\onslide`, `\includegraphics<2>`) become build steps; content Beamer shows only for some steps (`\only<1-2>`, `\includegraphics<1>`, rows of an equation) disappears after its last step (`until`), so a later version takes its place. LaTeX's own layout isn't available, so positions are estimated and a frame that is too full is shown smaller: a good draft to tidy, not a pixel copy. TikZ drawings are not converted (a placeholder shows where they were).
- **Slidev**: the `slides.md` (or the `.zip` of the project). Slidev is Markdown with KaTeX like GluonSlides' text, so text and math are kept as they are; coloured `<span>`s and MDC `[text]{style="color:…"}` become `\textcolor`. Slides follow `---` and frontmatter, with `src:` pages included and `hide: true` skipped; `# Title` becomes the slide title; `<div class="grid grid-cols-N">` and `layout: two-cols` (`::right::`) become a columns element (or boxes per column when clicks are inside); Markdown tables become tables; `<div class="absolute left-…px bottom-…px">` boxes and `<Arrow>`s are placed exactly (Slidev's 980 × 552 canvas); `<img>` and `background:` become figures; `v-click`, `<v-click>` and `<v-clicks>` become build steps; `v-switch`, `v-click-hide` and `v-click="[a, b]"` become content shown only for some steps, in one place (also when moved into place with `v-motion`); the last HTML comment of a slide becomes its notes; the KaTeX macros of `setup/katex.ts` go into `macros.tex`. An equation whose rows are highlighted click by click (`$${1|2|all}`) becomes one equation a click at the same place, the other rows faint as Slidev shows them; `v-mark` (a circle, box, underline, highlight or line drawn on words) is drawn as a shape on its words at its click when the compiled PDF is given (it shows where the words are). With the PDF the theme's look is read from it too: each text's font (Seriph's PT Serif), colour, a paragraph the theme dims (its opacity) and titles the theme doesn't set in bold; displayed equations go where the PDF has them. Slidev's `<PoweredBySlidev>` badge is left out; other Vue components are listed as not converted.
- **Quarkdown** `.qd` (the main file, a folder holding it, or a `.zip`; `.include`d files are read from where they are): slides break where Quarkdown breaks pages (`.pagebreak`, `<<<` and each `#` heading, which becomes the slide's title; `.autopagebreak maxdepth:{2}` breaks on `##` too, `.noautopagebreak` only on `.pagebreak`), and are 1920 × 1400 like Quarkdown's (reveal.js's 960 × 700). Text and math are kept: `$ x $` becomes `$x$`, a line that is only `$ x $` and `$$$ … $$$` are displayed. `.text {…} size:{huge} weight:{bold} style:{italic} color:{…} decoration:{underline}` keeps its look (a line all in one size takes that size), `.center` and `.align` centre, `.row`, `.column` and `.grid columns:{n}` become columns, `.box {title} type:{tip}` (note, warning, error) a framed box in its colour, `.container` a box with its background and border (dashed too), sized images `!(50%)[alt](figures/x.png)` figures at that width, Markdown tables and `.csv {file}` tables, `.fragment` a build step, `.speakernote` notes, `.tableofcontents` the list of the slides after it, `.pagemargin {bottomcenter}` a master with its words (`.currentpage / .totalpages` the slide numbers). `.var` and your own `.function`s are replaced where they are called. The document's name and authors become the project's title and author. Other functions keep their content and are listed in the import's notes; the theme is not converted (slides are white: choose a theme in GluonSlides). With the compiled PDF (given along, next to the `.qd`, or in its `quarkdown-output/` or `output/` folder; `quarkdown c main.qd --pdf` makes it) each text goes where the PDF has it.
- **PowerPoint** `.pptx`: text boxes and placeholders (paragraphs, bullet and numbering levels, bold, italics, underline, colours including theme colours, sizes, fonts, alignment, links, superscripts and subscripts; what a text doesn't say itself, it takes from its slide layout, the master and the theme, as PowerPoint does: a title's font and size, the theme's fonts, the master's colours; a box whose words are all bold is `bold:yes`; the words whose colour, size, font or underline differ from their box's keep it as a style on them, `.style fontColor:#c00000 fontSize:80% {…}`), pictures (saved into `figures/`, cropped as shown), rectangles, rounded rectangles and ovals (fill, gradient fill, outline) with their text, lines and connectors (arrowheads, dashes), pictures' outlines, tables (as table elements, with PowerPoint's header row and banded rows), groups, solid and gradient backgrounds, speaker notes, PowerPoint's sections, and click animations (entrances as build steps, exits as the step it disappears after). The shapes of each slide layout used (a logo, a footer line) become a master slide. Freeforms (drawn shapes) become paths to edit (`curve:bezier`, their points draggable; a freeform drawn in several pieces stays an exact SVG picture), curved or elbow connectors exact SVG pictures, text keeps its mixed sizes, text PowerPoint shrinks to fit is shrunk as shown, and the slide number field becomes `\slidenumber`. **Equations** made with PowerPoint's equation editor, or by Keynote and exported to `.pptx`, become LaTeX (`$\frac{\rho C_p}{\lambda}$`): fractions, scripts, roots, sums and integrals with their limits, brackets, functions, accents, matrices and aligned rows, with their colours (`{\color{#ff6321}…}`); an equation alone on its line keeps its place (displayed when PowerPoint centres it, else where the box's words go, never cut over two lines). Charts, SmartArt and Windows metafile pictures can't be converted: with the deck's **PDF** (exported from PowerPoint or Google Slides, next to the `.pptx` or chosen with it) they are taken from it as pictures at their place; without it a dashed box says what was there.
- **PDF**: three ways, chosen in the dialog. *Editable* (default): text blocks become text boxes (bold, italics, colours, sizes, fonts), rectangles, rounded boxes and ellipses become shapes, lines and polygons become lines and paths, embedded pictures become figures; equations (lines set in a math font: TeX's, Cambria Math, STIX as Keynote and MathType use; a PDF doesn't keep their LaTeX) and dense vector drawings such as plots become pictures of that region. *Picture with editable text*: each page as a picture with its text removed, and the text as editable boxes on top. *Pages as pictures*: exact, not editable. In all three, content repeated on most pages (a logo, the footer, the frame-title bar) becomes a master slide, with page numbers as `\slidenumber / \totalslides`, and consecutive pages of one frame (Beamer overlays, `\pause`) become one slide with build steps (content gone on a later page disappears after its last one). PDF import uses PyMuPDF (AGPL-3.0): the app downloads it (about 25 MB, from PyPI, its SHA-256 checked) the first time, after asking, with a progress bar (if your system's certificates are not found by the app's own Python, the usual system certificate files are tried); from source, `uv sync --extra pdf`.

A progress bar shows how far the import is (frames converted, the compiled PDF being read). **Equations in pictures** (PowerPoint, PDF): with *Turn pictures of equations into LaTeX* in the dialog, each picture that looks like a formula is read by a LaTeX-OCR model (pix2tex's, MIT, as converted to ONNX by RapidLaTeXOCR, Apache-2.0) running on your computer; when the model is sure, the picture becomes an editable `$\displaystyle …$` text box named “Recognised equation” (check them: most are exact, some have a slip such as α for x; colours inside the equation are not read). Single letters are left as pictures, and so are plots (a picture with axes). Pictures that overlap (an equation pasted in pieces) are read together as one equation, the same picture used again is read once, and each equation is sized so that it fills its picture's place. The tick is on by default once the component is downloaded. **For one picture**, right-click it and choose **∑ Convert to LaTeX** (also a button in the figure's panel): the picture is read whatever the model's confidence, and replaced by the text box, with a note to check it when the model was unsure; Ctrl+Z brings the picture back. The component (ONNX Runtime and the model, about 220 MB) is downloaded once, after asking, each file checked against its SHA-256.

**References** (PowerPoint, Keynote, Slidev, PDF): references written in the slides become citations. One in a sentence, `[Gruhlke, Robert, Anthony Nouy, and Philipp Trunschke. 2024]` or `(Smith et al., 2020)`, becomes `\cite{gruhlke2024}` and the talk cites author-year, so it still reads “(Gruhlke et al., 2024)”; a list of references on a slide (`[2025] Nouy, Anthony, … “Title.” (2024)`, `(1998) S. Amari.`) stays as you wrote it, and each of its entries goes into `bibliography.bib` with its authors, title and link, shared with the citations of the same author and year. With *Look up the references online (Crossref)* ticked, each entry is completed from Crossref (journal, volume, pages, DOI) when Crossref's answer is clearly the same work (same year and first author); only the references are sent. Beamer talks keep their own `\cite`s.

**What repeats** (any import): when the import is done, the dialog lists what comes back across the talk, each with how many places use it, ticked:

- a colour used in four or more equations (`{\color{blue}…}`) as a macro (`\cblue{…}`, written in `macros.tex` after the talk's own);
- a look given to words three or more times (`.style fontColor:#c00000 {…}`) as a named text style (`.red {…}`);
- a shape with words in it (a numbered badge, a box with a label) found in three or more places, its words or its colour changing, as a component: `.function {badge} width:94 height:94` in the project, each place `.badge color:#d81e00` with its words (`**2**`). Its first text that changes is its parameter `label`, the shape's colour, when it changes, `color`. Groups copied unchanged (a header repeated on the next slides) are left as they are.

Each name can be changed in its field before opening; a name already used, a LaTeX command (`\frac`) or a word of the format (`.text`) is refused, and **Open project** waits until it is changed. Untick what you'd rather keep as it is; **Open project** applies the rest.

The import lists anything worth checking (a figure not found, a very full slide, content that Beamer hides again later, slides not found in the compiled PDF).

## Projects and tabs

### The start screen

The app opens maximized. On the start screen, what to do (new document, open, import, tutorial, example, the downloaded components) is on the left and the recent projects fill the right.

**Forgetting or deleting a project.** The **⋯** at the end of a recent project offers *Forget* (it leaves the list; its files stay where they are) and *Delete…*, which asks again (*Are you sure?*), naming its folder with its number of files and size, before moving the folder and everything in it to the system's Trash (it can be restored from there). Only a project's own folder is deleted, one holding nothing but what a project holds (its `.gl` files, `figures/`, `fonts/`, `data/`, `macros.tex`, `bibliography.bib`, its exports): a folder with anything else in it (other folders, other kinds of files, another project, a git repository), your home folder or a folder straight in it (Documents, Downloads, the Desktop…), or one holding GluonSlides' own files is refused, with why (forget it and delete the file yourself). A project open in a tab is not deleted: close its tab first.

**Downloaded components.** On the left, under the buttons, *Downloaded components* lists the extras the app downloaded when first needed: the PDF import (PyMuPDF), the equations reader (its ONNX model), the offline translator and each language model it downloaded, each with a bar for the space it takes on disk and its size, and their total. **Remove** frees that space (after asking); it is downloaded again the next time it is needed.

### Slides, pages and sites

The start screen makes three kinds of document: **New slides** (a presentation), **New page** (a long page that scrolls: an interactive post, a web page) and **New site** (a list tying pages and talks together). The file says which it is (`.project … type:page`) and opening it brings up its editor; the recent projects show each one's kind (▭ slides, ▯ page, ⧉ site) and the chips above them (**All**, **Slides**, **Pages**, **Sites**) filter them. A site lists its pages and talks under it (its home page first): a click opens one.

**Sites.** A site lists pages (and talks) in order, in groups, as cards: a click selects one (the properties pane: its title in the menu, whether it is the home page or an entry, its group), a double-click opens it in a tab, click-hold-drag moves it (a group's heading moves with its pages; dropped under a heading, a page joins that group), a right-click offers Open, Make it the home page, Move to a group, Copy link and Remove from the site (the file stays). **＋ New page** and **＋ New talk** make a `.gl` next to the site's, sharing its folder (figures, bibliography, fonts); **Add existing…** picks one; **＋ Group** adds a group, named in place (double-click it to rename). With no card selected, the pane sets **the menu**: **Tabs on top** (the default: each page outside a group is a tab, a group of two or more pages a tab with a dropdown, a group of one page a tab with the group's name; ☰ on a phone), **A list on the side** (groups as headings, with previous / next under each page: for pages read in order, like a course) or **None** (link the pages yourself, with buttons). Talks get a corner link back to the site. **HTML** exports the whole site, each page with the menu: as **one file** (`site.gl` → `site.html`, holding every page and talk, to send or share), or as **a folder of files** to put online: a folder named after the site, next to it (`site.gl` → `site_html/`), holding every page and talk side by side, the home page as `index.html` and the others by name (`talks/talk.gl` → `talk.html`; a name used twice gets `-2`). The links between them (the menu, links in texts, buttons) are rewritten to their places in the folder, so it works as it is: upload it, or zip it and send it. Figures and math fonts are inside each file, so nothing else is needed. A link to a page that isn't in the site is reported (it would not be in the folder). **▶ Preview** shows the site as exported, without exporting, starting at the selected page. A site has no PDF: its pages and talks each have theirs. Pages stay files of their own: exported alone they have no menu. To give them one look, have them import the same theme library. Every exported file is named after its `.gl` (`method.gl` → `method.html`), so links between them work. **A site in several languages**: add the languages in the site's **Project settings → Versions**; the 🌐 **Translations** table then lists the menu's titles (groups' names, entries' own titles) to translate. An entry without a title of its own shows its page's title, translated in the page. On the exported site the menu follows the reader's language, and the language chosen on one page stays on the next.

**Links by copying.** Right-click a tab (or a site's card) → **Copy link to this file**, or an object → **Copy link to this object** (an object without a name is named from its text: links go to names). Then right-click an object → **Paste link**, right-click the canvas → **Paste link as a button** or **as a text**, press Ctrl+V on the canvas (a text with the link) or while typing in a text to insert `[title](target)`. **Buttons** (Interactive → 🔘 Button) are their own objects: a label on a shape (rounded, pill, rectangle, ellipse; colours from the theme) whose **Link to** says where a click goes; exported they look hovered and pressed, and can be reached with Tab and pressed with Enter. The address is worked out from the file you paste into (`method.gl#results`, `../talks/talk.gl`, `#results` in the same file).

**Links.** Any object can link to another file (a page or slides: `method.gl`), to an object in it (`method.gl#results`: the object named *results*, Name in the panel), to one here (`#results`) or to an address (`https://…`): select it and fill **Link to** in the panel (it suggests this file's named objects). In a text, write a link as in Markdown: `[the method](method.gl)`. On the canvas a linked object shows 🔗: click it to go there (another file opens in a tab), or use **Open ↗** next to the field; Alt+click follows a link in a text (a plain click just selects). In the exported HTML a click follows them. Exported as **one file** (the default), the file holds every `.gl` the page links to, and what those link to: a click shows the other page inside it, the address says which (`site.html#method`), the browser's Back works, a talk opens full screen with ← Back (or Esc), and a link to a file that isn't there is reported at export and when clicked. Exported as **a folder of files**, links to `.gl` files point to their `.html`: put each next to the others (a site does this for you: its folder holds all its pages, links rewritten). While presenting, a link to another file ends the show and opens it.

A page is 1200 wide; the canvas fits the window's width and scrolls, always a screen past the content (more as you scroll), so you can keep going down even on an empty page. The exported page ends under the lowest object: a dashed line marks where. New objects go in the middle of the part shown (or where you right-click → *Add here*). The sidebar shows the page's **minimap**, the whole page drawn small with a frame on the part the canvas shows (a click or a drag on it scrolls there; scrolling moves the frame), and under it the **outline**: texts that start with `#` (headings), a click goes there. Select an object and set **On the page** to *Appears when scrolled into view* to have it fade in as the reader reaches it (its animations start then). A **scroll stepper** (Interactive ▾ → Scroll stepper) goes further: a band down the page, cut in steps by its marks. Objects in it (their top left inside the band) get **Appears at step** and **Until step** in the panel: on the published page they show at those steps as the reader scrolls through, and hide again going back. The **step bar** in the toolbar goes through a stepper's steps as through a slide's (the stepper selected, or holding what is selected; a page's only stepper without selecting): the objects of the steps looked at are drawn as usual, the stepper's other objects faint and clicked through, so one lying under another is easy to reach, and what you add in the stepper appears at that step. Its lines move variables with the scrolling (`k: 0.5 -> 4` from its top to its bottom, or `n = step`), so plots, texts and formulas such as a rotation `=a` follow; its scrubber in the panel, and scrolling the canvas, show them in the editor. **While scrolling: what it holds stays on screen** pins its objects until the band has gone by (a figure that changes as the text beside it goes on). **HTML** (bottom left) exports the page: as one file with every page and talk it links to (to share), or a folder of files (to put online); on a narrower screen it is scaled down to fit, and on a phone (under 700 px) it is laid out again so the text stays readable: objects side by side go one under the other (the left one first), a glue going across becomes a column, texts take the whole width, objects inside a shape (a card) stay inside it. With nothing selected, **On a phone** in the panel can keep the page as it is, scaled down, instead; a glue's own **On a phone** can keep that glue as it is (a row of icons). **▶ Preview → Phone** shows it. **PDF** prints it on A4 sheets as wide as the page, without cutting an object at a sheet's end: one that would be cut starts the next sheet, and what follows it moves down with it (an object taller than a sheet is cut). **▶ Preview** (toolbar, or **F5**) shows it as exported without writing anything, unsaved changes included: links to other pages work inside it, and the bar on top switches between full, tablet and phone width. **Esc** returns to the editor. Everything else (text, figures, plots, sliders, variables, components, styles) works as on slides.

### Versions: languages and audiences

A file can come in several **versions**: languages (English, Français…) or any other kind you name (an audience: general, expert). **Project settings → Versions** sets them up: **＋ Language** (the language the file is written in, and one to add), or **＋ Another kind of version** (its name, what it is called, its values). The first value is the default; ↑ reorders, renaming a value renames it everywhere, ✕ (click twice) removes it and what objects say for it. Only the versions declared there exist.

Each version gets a selector in the toolbar: it chooses the version **shown and edited** (choosing does not change the file). In a version other than the default:

- **What you type is in that version**: a text's words, a button's label, the labels of a plot or a field. The default's words stay as they were.
- **Settings are shared**: moving or resizing a box moves it in every version. To give a setting its own value in this version, click **🌐** next to it in the panel; the field is then tagged (FR) and **↺** takes it back to the shared value. Once a version has its own position or size, dragging the object changes that version's.
- **On the canvas**, objects that differ in this version are tagged (FR), and a text with no words yet in the language shown is outlined (it shows the default's). The toolbar says how many are left **to translate**.

**Right-click** an object → **See in version…** lists every version's values (✓ the one shown, • where the object differs): choosing one shows the file in it with the object selected, ready to edit there.

Columns and tables are translated like texts: in another language, typing in a column or a cell writes that language's words. A column's width stays the same in every language. A component's parts (a card's title) are translated in the instance.

**Slide names, sections and notes** are translated the same way. With French shown, type in the slide's name, its **Section** or its **Speaker notes**, and you write the French. The slide list shows the names in the language shown, with a dotted underline on those not translated yet. `\slidetitle`, `\sectiontitle` and the table of contents follow. To leave a slide out of a version (a proof only for experts), write `hidden:yes` under the slide in that version (see [the format](gluon-format.md#version)). The slide list then greys it, and it is skipped there when presenting and exporting.

**The Translations table** (🌐 **Translations** in the sidebar, or click **N to translate** in the toolbar) lists every piece of text in a row: slide names, sections, notes, texts, labels, columns and table cells. The default language's words come first, then a column for each other language. Type a translation in its cell; an empty cell shows the default's words greyed. **Only what is missing** filters the rows, the search finds a word, and a click on where a text is takes you there. **Export CSV** writes `talk-translations.csv` next to the project to hand to a translator (a column per language), and **Import CSV** writes their translations back in. Rows are matched by object, so a text changed since the export still gets its translation.

**Translate** (at the top of a language's column) translates everything still missing in that language from the default's words, on your computer: nothing is sent anywhere. The first time it asks to download the translator (about 25 MB) and a model for the pair of languages (about 65 MB; a pair without its own model goes through English, two models). Math, `\var{…}`, citations, code, addresses and a line's `#` or `-` are kept as written; words in **bold**, *italic*, `\textbf{…}`, `\textcolor{…}{…}`, `.style … {…}` or a link's text are translated and stay inside their marks. **↻** in a cell (shown when the mouse is over it) translates that row again from the default's words, replacing what is there (if you erased too much, or want the machine's version back). It gives a first draft: each translation is marked **to review** (a dashed blue cell with a ✓, a dotted blue outline on the canvas, **N to review** in the toolbar), and the mark is kept in the file (`review:yes`) until you edit the translation or accept it as it is (✓ in the table, or right-click the object → **Translation revised**). **Only what is missing or to review** shows the rows still to look at. Exports ignore the mark. A translation is also marked **to review** when its original changes (you edit the English after translating: the French says the old words).

Components say what differs in a version the same way. If a component (one of this file's, or one from a file it imports) names a language or a value this file doesn't declare, the app says so when the file opens, and **Project settings → Versions** lists each one with where it comes from: **＋ Add** the language here, or **Remove from the component** (in an imported file, that changes the file for every project importing it).

**Exporting.** **HTML** asks which values to include, all ticked at first. With more than one, the file holds them all and the reader chooses at the top right. It starts in the language given in the address (`talk.html?lang=fr`), then the one the reader last chose, then their browser's language, and otherwise the default. Leave one value ticked and the file is in that one, with no menu. A page has its own height and phone layout in each language. **PDF** asks which versions too, and makes one PDF for each: `talk.pdf` in the default, `talk.fr.pdf` in French.

**Presenting** starts in the version shown in the editor. The presenter view has a menu for each version in its bar, and **L** switches to the next language: the audience's screen and the speaker notes follow at once, and slides not in that language are skipped.

The version's name is also a variable (`lang`, `audience`): `visible:"=audience == 'expert'"` shows an object only to experts. In the file, an object says what differs in a version in its body (`::lang:fr`, see [the format](gluon-format.md#version)).

### Several projects: tabs

Opening, creating or importing a project while one is open puts it in a **tab** of its own (the strip at the top; **+** opens the start screen for another one, **×** or **Ctrl+W** closes, **Ctrl+Tab** goes to the next). Opening a project that is open already shows its tab. Leaving a tab saves its project; each keeps its own undo history. Objects and slides **copied in one tab paste into another** with what they use: figures and images in text are copied into the project's `figures/` (still following their original), linked tables into `data/`, and component definitions, named styles, the functions and text styles their words call, and theme colours the project lacks are added.

## Help and shortcuts

### The search box: Ctrl+K

**Ctrl+K**, or the field at the top right, opens a box where you type what you want; Enter does it:

- **an object to add**: *text* lists Text first, then columns, tables…; *grid* finds the tables, *arrow* the lines (each object answers to a few other words too). It is added as from the toolbar;
- **how to do something**: *how languages*, *help styles*, or just *component*: the "Show me how" tours;
- **a command**: *present*, *export pdf*, *group*, *night*, with its keyboard shortcut shown;
- **a place**: *styles* opens Project settings on Styles; *bibliography*, *project files*;
- **in your file**: a slide by its name, an object by its name (or a page's heading), a variable (its slider or checkbox is selected).

Letters need not be next to each other (*colm* finds columns), and what you pick often comes first. Its shortcut can be changed like the others.

### Help menu and keyboard shortcuts

The **?** button at the right end of the toolbar opens **Help**:

- **Quick tour**: spotlights the parts of the window one after the other (the toolbar, the slides, the canvas, the properties, the source). It starts by itself the first time the editor opens.
- **Show me how…** (**Ctrl+K**, then *how …*): short tours, one task each: languages and translations, styles, components, builds, master slides and fields, making something follow a variable, figures and tables that follow your files, citations, exporting, presenting, a page, the .gl file, tables, plots. The tour opens what it talks about for you (Project settings on the right tab, a toolbar menu, the right-click menu) and lights it up, one step at a time (Next / Back, Esc stops). A tour about an object uses one of yours, or opens a scratch project with one: it never changes your file.
- **Tutorial presentation**: a short presentation that teaches by doing: each slide explains something and has objects to try it on. It opens in a new tab and is not saved (it's a scratch project). In the app it comes with a sample CSV, `runs.csv`, in a temporary folder that its *Try it* slide names: drop the file on that slide to see what it can become. The start screen's **🎓 Tutorial** button offers it too, with the two below.
- **Tutorial: a page**: a page that teaches pages by doing (the minimap and outline, objects where you are, appearing on scroll, a plot with a slider, a glue that becomes a column on a phone, links and buttons, Preview and export). Not saved, like the presentation.
- **Tutorial: a site**: a small site (a home page, a group of pages, a talk) written in a temporary folder and opened: its pages explain the cards, the menu, links between files, Preview and the exports, and the site in several languages (its menu's titles translated).

The three tutorials are written in English, French and Spanish, one file each: they open in the computer's language when it is one of them, and **Language** in the toolbar switches. Each is also an example of a file in several languages (Ctrl+E shows the `::lang:fr` blocks).
- **Keyboard shortcuts** (**Ctrl+/** or **F1**): every shortcut, and the keys of every command can be changed there: click a shortcut, press the new keys; ↺ goes back to the default. Your choices are kept between runs. A combination already used by another command is pointed out.
- **The .gl file of this project** (**Ctrl+E**): the source view.
- **Gluon format reference**: opens [the reference of the `.gl` format](gluon-format.md) on GitHub.

On macOS, Ctrl in the shortcuts below means Cmd.

| Command | Default keys |
|---|---|
| Undo | Ctrl+Z |
| Find in the project | Ctrl+F |
| Find and replace | Ctrl+R |
| Redo | Ctrl+Shift+Z, Ctrl+Y |
| Cut / Copy / Paste | Ctrl+X / Ctrl+C / Ctrl+V |
| Delete | Delete, Backspace |
| Group / Ungroup | Ctrl+G / Ctrl+Shift+G |
| Lock / unlock | Ctrl+Shift+L |
| Forward / Backward | Ctrl+] / Ctrl+[ |
| To front / To back | Ctrl+Shift+] / Ctrl+Shift+[ |
| Hide / show the slides pane | Ctrl+Alt+1 |
| Hide / show the properties pane | Ctrl+Alt+2 |
| Show / hide the .gl file (source) | Ctrl+E |
| Next / previous tab | Ctrl+Tab / Ctrl+Shift+Tab |
| Close tab | Ctrl+W |
| Present from the first slide | F5 |
| Present from the current slide | Shift+F5 |
| Keyboard shortcuts | Ctrl+/, F1 |
| The search box: add, do, find, show me how | Ctrl+K |

These keys are fixed (listed in the dialog too):

| Keys | |
|---|---|
| Arrows | move the selection (Alt: by one pixel, without snapping); with nothing selected, change slide |
| Shift+↑ / Shift+↓ | select more slides |
| Esc | finish editing; leave a group, a component or a master; close a menu |
| Enter, Tab, Shift+Tab | in a table or columns being edited: next cell or column |
| Shift while resizing or drawing | keep proportions, 45° angles, 15° turns |
| Alt while dragging | place freely, without guides or grid |
| Ctrl+click | add to the selection |
| Tab / Shift+Tab | an object selected: the next / previous object (drawing order) |
| Right-click → Select | an object under others (all those under the pointer) |
| Double-click | edit a text, a cell or a column; enter a group or a component instance |
| While presenting | see [Presenting](#presenting-builds-and-speaker-notes) |
