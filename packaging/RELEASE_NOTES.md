## What's new in 0.7.0

**Slides with no positions.** Write a slide as what it says (a title, a text, a figure) with no `x` / `y`: the objects go one under the other in the slide's flow, below the master's title, a text as tall as its words and a picture keeping its proportions; what follows a text moves down when it grows. `.column`, `.row` and `.grid` arrange what is nested under them and are as big as their content, with `gap`, `padding` and `align`; add them from the toolbar's **Flow** menu. The theme sets the flow's margins (`.flow padding:"200 96 64 96" gap:28`). A page's flow makes it as long as its content.
- **Components that flow:** `.function {talk} flow` has no frame; each `.talk title:… date:…` is as wide as its place and as tall as its parts, and a part using a parameter left empty is hidden. Such lines need no id and no position.
- **Entries in their own file:** `.include {entries.gl}` reads a file of entries without drawing them, and a **query** (Add → Flow → Query) draws those you choose where it is: `.query from:talk where:"'selected' in tags" sort:-date limit:5`, each with the component of its kind, grouped with a heading if asked. A query can also list the bibliography (`from:.bib`) or a CSV's rows as a table.
- **A CV and a web page from one list:** the start screen's new example writes your jobs, degrees, papers and talks once (`entries.gl`) and shows them twice: a CV as wide as an A4 sheet, and a personal web page, each with its own look. Printed, a page breaks between a query's entries, never through one.
- **Columns you can drag:** the handles between a row's or a grid's columns change their widths, as with the old text columns; a row's panel sets how many columns it has, a grid's its columns and rows.
- **Builds, step by step:** a slide that builds up has a step bar over the canvas, a segment per step and *All*, the steps looked at in yellow. ← / → go through the steps and on to the next slide; Shift+click or Ctrl+← / → take a run of steps. The other steps' objects are faint and let clicks through to what is under them, and what you add appears at the step shown. A thumbnail says how many steps its slide has. On a page, the same bar goes through a scroll stepper's steps.
- **Safer with files from others:** a file someone sends can no longer run code through a container's colours, an included file's name or an object's background (they reached the page unescaped). A component that holds itself, even through another component or a query, no longer stops the whole talk drawing: it says "Component loop". The CV example never writes into a folder that already holds files (a "CV" folder of yours is left alone: it makes "CV 2"). A row's Columns on a master change the master, not the slide. A component placed by the flow that a line is attached to keeps its id, so the line still finds it after saving.
- **Only the project's folder is read and written:** figures, data files, a query's file, included files and a site's pages must be in the project's folder; a path out of it, or a symbolic link pointing outside, is refused with what to do. A file from elsewhere comes in as a copy of one you chose or dropped, and its original is followed one way only. A query reads a .csv / .json the same way (**📄 Data file…** in its panel copies it into `data/`). A project you receive that follows files outside its folder asks once, listing them, before following them. Exports never hold the path of an original.
- **Help on any line of the .gl file:** right-click a line of the source view → *Help: .query* shows that directive's documentation in a panel beside the editor (offline), the parameter under the cursor highlighted, with a link to the same place online. **Ctrl+click** on a query's `from:talk` goes to the component drawing those entries, on `from:.bib` to the bibliography, and on any file (`filePath:`, `.data {…}`, a query's data file) offers to open it, its folder or its original's folder.
- A colour key whose keys come from a file now follows that file when it changes, like a choice's options.
- A macro of `macros.tex` colouring with a `#` colour whose first digit is a number (`\textcolor{#1d4ed8}{#1}`) draws that colour again; the `#1` was read as the macro's parameter.
- With many containers on a slide, an object's right-click menu has one *Hang from…* entry opening their list, instead of one entry each pushing the rest (Go to Gluon file…) out of reach; a menu taller than the window scrolls.
- Glue is now a fixed container (`.column … size:fixed`); `.glue` lines are still read. A file using them is saved as format edition 5, which 0.6.5 can't open; other files open there as before.

## What's new in 0.6.5

**Imported talks that look like the original.** Import a PowerPoint, Keynote or Slidev talk together with its PDF, and each text is placed where the PDF has its words, with the PDF's font, colour and opacity. On the two talks used for testing, most texts now land within a few pixels of the original.
- **PowerPoint:** text takes the looks it doesn't set itself from its layout, master and theme, as PowerPoint does. Equations made in PowerPoint, or by Keynote and exported to `.pptx`, become LaTeX with their colours; equations shown as pictures are read as LaTeX. A picture cut into pieces is read as one equation, and plots are left as pictures. Gradients, outlines, dashes and freeform shapes are kept.
- **Slidev:** `v-mark` marks and highlighted equation rows (`{1|2|all}`) are kept, one build step per click.
- **References and fonts:** references written in the slides become citations, with their entries in `bibliography.bib`, optionally completed from Crossref. The talk's fonts are copied into the project when their licence allows; a note lists the ones missing.
- **Keynote with its PowerPoint export:** give the `.key`, the `.pptx` exported from it and the PDF together, and each fills the others' gaps. The `.key` is the main source; the `.pptx` gives the charts and tables Keynote's file doesn't let us read, and the equations kept there as pictures; the PDF places the texts. If the two files are not the same talk, only the `.key` is used, and the import says so.
- **Quarkdown:** a Quarkdown talk (`.qd`) imports too: its slides and titles, text and math, boxes, rows and columns, sized images, tables, fragments as build steps, speaker notes, the page numbers in a master, and your own `.function`s and `.var`s replaced where they are used. With its compiled PDF each text goes where Quarkdown put it.
- **Example talks:** *Or try an example* in the import dialog brings a small talk in each format (Beamer, Slidev, Quarkdown, PowerPoint, Keynote, Keynote with its `.pptx` and PDF, PDF), to see what each import gives before trying yours. Each format has its icon, on the start screen's Import button and in the dialog.
- **What repeats:** when the import is done, you are offered what comes back across the talk. A colour used in many equations can become a macro (`\cblue{…}`), a look given to many words a text style, and a shape with words in it that comes back (a numbered badge, a labelled box) a component whose words and colour change from place to place. Each comes with how many places use it and a name you can change; untick what you'd rather keep as it is.

**The start screen tidies up.** What to do is on the left and the recent projects on the right, with room to see them; the app opens maximized. The **⋯** on a recent project forgets it, or moves its folder to the Trash after asking *Are you sure?* (only a project's own folder, holding nothing but the project's files: never your home or Documents folder, a folder with other things in it, other projects or a git repository, nor a project open in a tab). *Downloaded components* shows the space each downloaded extra takes (PDF import, equations reader, translator and its language models), with a bar each, and removes the ones you no longer need.

**Typing in a box shows how it will look.** Bold, colours, sizes, headings and equations are drawn in place as you type. A part's marks (`**`, `\textcolor`, LaTeX) show only while the cursor is in it, and the `.gl` file keeps them. The box has its own Ctrl+Z, format bar included.

**Styles on words, functions and components.**
- **Styles on words:** select some words and use the format bar, or write `.style fontColor:@accent fontSize:120% {these words}`. A named text style is called as `.important {these words}`.
- **Functions:** `.function {highlight}` defines your own command for words, with parameters that can have defaults (`color=@accent`) or be optional (`note?`).
- **Components:** a `.function` with a frame holds objects, and each copy is written `.card title:Results`, with a field per parameter in the properties panel.
- **Text styles in more places:** a text style named `h1` … `h6` sets that heading's look, and table rows, cells and plot labels can take a text style.
- **Pasting:** pasting into another project brings the functions and styles the words use.
- **Whole boxes:** a box can be bold, italic or underlined as a whole.

**Zoom into a slide.** Ctrl+wheel (or a pinch) zooms around the pointer, Ctrl+= / Ctrl+- step in and out, Ctrl+0 fits again; zoomed, Space+drag or the middle button moves around. A control at the bottom right shows the zoom. Objects that sit close together can now be picked and placed precisely.

**Gradient backgrounds.** A box's or shape's background can be a gradient: the colour picker has a *Gradient* tab where you drag stops on a bar, click to add one, and choose linear or radial and the angle. Stops can be theme colours, which follow a theme change.

- **Ctrl+click on a link** in the source view follows it: to the object, the other file, or the address in the browser.
- **Printing a page:** its PDF goes on A4 sheets as wide as the page, and an object that would be cut at a sheet's end starts the next sheet.
- **Fixes:** a PDF exported from Keynote keeps its equations (as pictures; they were dropped). A talk with its own macros no longer freezes on a slide with `\notag` in an `aligned` equation. A macro in `macros.tex` with a colour like `\color{#ff0000}` in it now works (KaTeX took the `#` for a parameter).
- **Fixes found before the release:** pressing Delete on a gradient stop no longer also deletes the selected object; the import dialog can no longer import twice or open the previous import for new files; a Quarkdown function that calls itself no longer hangs the import; PowerPoint equations with a coloured aligned row or an unusual bracket now show; (Smith 2020a) and (Smith 2020b) stay two references; a failed import no longer blocks its name; a repeating gradient now paints.
- **File format:** `.gl` files are now written in the short form (`.text …`), format edition 4. This version still reads older files; 0.6.4 and earlier cannot open files saved by this one.

## What's new in 0.6.4

**Share a talk as a zip.** The new **📦 Zip** button (next to HTML and PDF) puts the project in one `.zip` for a colleague who has GluonSlides: the `.gl` file, the files it links to (a site's pages), and every figure, data file, library, font, `macros.tex` and `bibliography.bib` it uses, so the same talk opens and builds on their computer. Files the talk uses from elsewhere on your computer are copied in. You choose what happens to the copies that follow a file elsewhere (a figure kept in sync with your script's output, a linked table):

- **Only local files** (the default): only the copies go, and nothing in the zip tells how your folders are organised.
- **Relative paths**: they keep following, written relative to the project (`../../results/plot.png`), so on a computer laid out the same they still update.

A report lists what was removed or rewritten, files not found, and fonts installed only on your computer.

- **No paths in an exported HTML.** Pictures and data are embedded, and plots no longer carry the paths of their data files and originals.
- **Right-click in the source view** opens the folder of the file path under the pointer (a figure, a data file, an import), the file itself when it is in the project, or the folder of the `.gl` file.
- Figures and data linked with a relative path (`../results/plot.png`) now follow their original too.
- When a master slide is edited from the properties panel, every slide's thumbnail shows the change at once (they could stay stale).
- Elements can be written shorter in a `.gl` file: `.text …` for `.element.text …`, `.shape …`, `.plot …` and so on. This version reads both; the next one will write the short form (so it is worth updating: older versions can't read it).
- A file written by a newer GluonSlides is refused with a message saying to update, instead of being opened half-read (and damaged if saved).
- Under the hood, the editor was reorganised so that every change goes through one path and the screen redraws what the change touched; this makes the next features safer to build.

## What's new in 0.6.3

**Large talks are fast again.** On a 57-slide seminar with 40 plots and 28 figures, going to another slide took 4 to 7 seconds; it now takes a few hundredths of a second, and the talk opens about four times sooner. Only the thumbnails you can see are drawn, and one is drawn again only when what it shows changed; a plot is computed once and shared by the slide and its thumbnail; texts and formulas already typeset are reused; pictures are read in the background after the first slides show. Moving with the arrow keys keeps the current thumbnail in view, and in the source view the slide follows the cursor once it stops (holding an arrow key no longer redraws at every object it passes).

**Find and replace.** Ctrl+F finds, Ctrl+R finds and replaces: in the words you wrote (names, notes, texts, labels, columns, table cells) or in the whole `.gl` text; match case, whole words, regular expressions (`$1` in the replacement); in the whole talk, this section or this slide. Replace all is one undo step, and a replacement that would break the file is refused.

- In the source view, Ctrl+Z goes on into the app's history once its own is used up (each applied edit a step), and Ctrl+Y redoes.
- Selecting an object on a slide with plots no longer computes the plots again (a click on a slide with step-by-step curves went from a third of a second to a few hundredths).
- The source view closes when another project is opened or shown (it showed the previous one).
- If something looks wrong on screen, Ctrl+K → *Draw without caches* draws everything again each time: if the problem goes away, please report it.

Everything new in 0.6.0 (pages and sites, one file in several versions and languages, links and buttons, the search box…) is described on [its release page](https://github.com/agussomacal/GluonSlides/releases/tag/v0.6.0).

## Download

| System | File | Or, without installing |
|---|---|---|
| Windows 10/11 (64-bit) | `GluonSlides-…-windows-x64-setup.exe` | `…-windows-x64.zip` |
| macOS (Apple Silicon: M1 and later) | `GluonSlides-…-macos-arm64.dmg` | |
| Linux (64-bit) | `GluonSlides-…-linux-x86_64.AppImage` | `…-linux-x86_64.tar.gz` |

These builds are not signed yet, so the system warns the first time you open them.

### Windows

1. Run `…-setup.exe`. If Windows says *"Windows protected your PC"*: click **More info → Run anyway**.
2. It installs for your user only (no administrator rights), adds GluonSlides to the Start menu, and optionally a desktop shortcut. Uninstall it from *Settings → Apps*.

Without installing: unzip `…-windows-x64.zip` anywhere and double-click `GluonSlides\GluonSlides.exe`.

The window uses Microsoft Edge WebView2, included in Windows 10 and 11.

### macOS

1. Open the `.dmg` and drag **GluonSlides** to **Applications**.
2. Open it. macOS says it can't check the app: click **Done** (not *Move to Bin*).
3. Open **System Settings → Privacy & Security**, scroll down and click **Open Anyway** next to *GluonSlides*, then confirm.

If macOS says the app *"is damaged"*, run this once in Terminal, then open it again:

```bash
xattr -dr com.apple.quarantine /Applications/GluonSlides.app
```

### Linux

Make the AppImage executable (file properties → *Allow executing as program*, or `chmod +x GluonSlides-*.AppImage`) and double-click it. On first start it adds GluonSlides to your applications menu; to undo, delete `~/.local/share/applications/gluonslides.desktop`.

If double-clicking does nothing, run it from a terminal to see why. Where FUSE isn't available (some containers), `./GluonSlides-*.AppImage --appimage-extract-and-run` works; or use the `.tar.gz`:

```bash
tar xzf GluonSlides-*-linux-x86_64.tar.gz
./GluonSlides/GluonSlides
```

It uses the desktop's own GTK and WebKitGTK. If the window doesn't open, install them (Ubuntu/Debian: `sudo apt install gir1.2-webkit2-4.1`; Fedora: `sudo dnf install webkit2gtk4.1`). Tested on Ubuntu 22.04 and later.

### All systems

- Exporting a **vector PDF** uses Chrome, Chromium or Edge if one is installed; otherwise an image-based PDF is made.
- **PDF/EPS figures** need Poppler (`pdftoppm`).
- Recent projects and settings are kept in your user folder, not in the app: deleting the app keeps them.

Problems? Please open an issue with your system, what you did, and what happened.
