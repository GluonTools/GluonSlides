# Flow: rows, columns, grids, queries (design note)

What we are building, in four steps, so that a file can be a list of what it
says, with where things go decided by a theme (a library it imports). The aim:
a personal web page and a CV written as a list of entries (`.talk title:… date:…`),
the same entries laid out by two themes; and slides that need no positions,
as in Slidev.

Status: **all four steps done** (branch `flow`).

## Step 1: flow containers

### In the file

```gl
.slide {Results} id:10
.column gap:24 padding:40
	.text
		# Results
	.row gap:32 align:center
		.figure filePath:figures/loss.png
		.text
			Adam converges faster than SGD on every run.
	.grid cols:3 gap:16
		.figure filePath:figures/a.png
		.figure filePath:figures/b.png
		.figure filePath:figures/c.png
.text id:20 x:1500 y:1000 width:300 height:50
	Data: run 42
```

- `.column`, `.row` and `.grid` are containers. Their children are their indented body, in order:
  - a column puts them one under the other;
  - a row puts them side by side;
  - a grid puts them in `cols` columns, row after row.
- **A container is as big as its content.** It takes the width it is given:
  - inside a column, the column's width (less its padding);
  - inside a row, its share of the row;
  - on the slide, its own `width`, else the slide's flow area.
  
  Its height is what its children need, plus its padding. Nothing is written about where a child goes.
- **Children:**
  - A child with no size is sized by its container. A text is as wide as the column and as tall as its words (measured as drawn). A picture is as wide as the column, keeping its proportions.
  - In a row, children with no width share what the others leave.
  - A child that writes a `width` (and/or `height`) keeps it, and the container only places it. That is also what resizing a child in the editor does.
- **Settings:**

  | Setting | Values | Meaning |
  |---|---|---|
  | `gap` | pixels (24) | between children |
  | `padding` | pixels (0), or `"top right bottom left"` | inside the container, around its children |
  | `align` | `start` · `center` · `end` (`start` for columns, `center` for rows) | across the direction |
  | `pack` | `start` · `center` · `end` · `spread` | along it, when the container is bigger than its content |
  | `cols` | number (grid) | its columns; the default is the square root of the number of children |
  | `size` | `content` (default) · `fixed` | fixed: the container's `x`, `y`, `width` and `height` are kept as written, and it does not grow |

  More settings: `rows` (a grid's rows; `dir:down` fills it column after column), `minHeight` (at least this tall; drawn containers write the height drawn), `share` (a container's part of a row: columns of text are a `.row` of `.column share:60` containers), and a look: `bg`, `borderCol`, `borderWidth`, `borderStyle`, `radius` (a box behind its objects). Containers in a row are as tall as the row.
- **Hung by hand, an object keeps its size** (added into a container, drawn in it, dropped on it, from the menu: its size is written as its own); a text takes the container's width, a picture keeps its proportions.
- **The slide's own flow.** An element written with no `x`/`y` (and outside any container) goes into the slide's flow: a column filling the slide less the theme's padding. The theme sets this flow with a line of its own, in the project or a library it imports:

  ```gl
  .flow padding:"200 96 64 96" gap:28 align:start
  ```

  When the slide's master has a container named `body`, that container is the slide's flow instead (the title stays on the master). So a slide can be:

  ```gl
  .slide {Results} id:10
  .text
  	Adam converges faster than SGD on every run.
  .figure filePath:figures/loss.png
  ```

  with no position at all. A page works the same way (its flow is as tall as its content, so the page grows), and so does a master.
- **Free objects stay.** An object with `x`/`y` is placed by hand, over the flow, as now.
- **Old files:**
  - `.glue … dir:down` is read as a fixed column (`size:fixed`), `dir:right` as a row, `wrap:yes` as a grid.
  - `on:name` still hangs an object from a container by its name (a master's `body`, a layout's glues).
  - When the file is saved, a container on the slide is written as `.column` / `.row` / `.grid`, with what hangs from it nested under it.
  - Layouts (`.layout` with `.glue` lines) stay as they are for now.
- Format edition 5, written only in a file using flow (a container or glue, an object in the slide's flow, `.flow`): 0.6.5 can't open those; a file using none is still written 4.

### In the model and the code

- The model stays flat. A container is a `glue` element (`dir`, `wrap`, the new `padding`, `size`, `cols`). Each child keeps `on:` pointing to it. Nesting exists only in the file: reading flattens it, writing nests it again. So selection, undo, copy and paste, and the glue editing (dragging into and out of a container, reordering) keep working as they do.
- A container read without an id or a name gets an internal name, which is not written. Its children are written inside it, so they don't need to name it.
- `core/layouts.js` lays out in two passes:
  1. sizes: a container's height for a width, recursively, with texts measured as now and cached;
  2. places: each container at its box, its children in order.

  Fixed glue keeps the current arranging.
- The editor:
  - a container's dashed outline while editing (as glue now);
  - dragging a child inside its container reorders it;
  - dragging it out frees it;
  - resizing it writes its size;
  - Add → Row / Column / Grid;
  - a slide with no positions edits like any other.
- Phone reflow: a row becomes a column (as a glue going across does now).

### As built (step 1)

- `core/gl/glue.js`: `FLOW_ROOT` (`@flow`, the `on:` of an object in the slide's flow; never written), `CONTAINER_DIRECTIVES`, `isFlow`, `paddingOf`, `ownSize` / `setOwnSize` (`el.ownSize`: `width`, `height` or `both`, the sizes the file gave; the writer writes only those), `findGlue` resolving `@flow` (a container named `body`, else the virtual flow).
- `core/gl/glformat.js`: `.column` / `.row` / `.grid` read as `glue` (`size:content`); a container's body parsed by its language (`_children`), flattened after reading (`flattenContainers`, the children's `on:` its id or name); writing nests what hangs from a container of the same list (`serializeGlElements`), loops written flat with their `on:`. `.flow` is kept as `defaults.flow` (so libraries' themes merge it) and written as `.flow`.
- `core/layouts.js`: `flowRootOf(slide)` (virtual, in `gluesOf` unless a `body` exists), `flowSettings` (`.flow`, else the document type's `flow`: `types/slides/lang.js` scaled to the slide, `types/page/lang.js` growing), `contentHeight` / `measure` (cached per layout pass) and `placeFlow`; a container in a fixed glue is measured like a text.
- A picture's own proportions: `elements/figure/figure.js` decodes it and tells `core/layouts.js` (`setNaturalRatio`).
- The editor: the slide's flow is offered (menus, outlines while dragging) only when the slide uses it; an object in it moves about in it when dragged (it can't be dragged out of it, as it covers the slide: *Free it* does that); resizing an object in a container gives it its own width (`ownSize`), in a fixed glue it frees it as before. Add → **Flow**: Column, Row, Grid (content), and the fixed boxes. Adding (`hangAdded`): after the selected object when it hangs from a container or glue, at the end of the selected container, at the end of the slide's flow when nothing is selected and the slide uses it, else free; drawing (`hangDrawn`): into the container drawn in, at the size drawn. An empty container keeps its height and shows a hint (`_empty`, set by the layout). The panel: Size, Padding, Columns.
- Tests: `tests/unit/gl-format.test.mjs` (flow), `tests/e2e/suites/flow.mjs`.
- Not yet: containers inside groups, reordering by dragging inside a nested container (dropping on it puts it at the place dropped, as glue does).

## Step 2: components that flow

- `.function {talk} flow` declares a component whose parts are laid out by flow (a column by default, or a `.row`/`.column` inside it) instead of a fixed W × H frame. It is as wide as it is given and as tall as its content.
- A parameter can be used in a link (`link:.slides`). A part whose words or link use a parameter that is empty is hidden (no slides, so no "Slides" button).
- An instance placed by flow writes no `id` and no position: `.talk title:"…" date:2026-05 venue:"…"`. Its id is made when the file is read and written only once something on it is changed by hand (an override).

### As built (step 2)

- `core/gl/glformat.js`: the word `flow` on a `.function` line (`isFlowLine`, the directive's raw rest handed to the reader), `gap` and `padding` kept on the definition; its parts flattened like a slide's (`flowParts`: a container without a name gets one, `_autoName`, not written); written back nested, sized by the flow unless they keep their own (`withSizer`). A bare instance (`writtenBare`: hanging, no overrides, nothing added) writes no id, and the header's `nextid` is then one more than the largest id written (`writtenNextId`), so the file reads back the same.
- `core/layouts.js`: `layoutComponent(macro, parts, width)` lays the parts out as a little slide of their own (`_flow`: its gap and padding, growing), empty containers taking no room (`kidsOf`, `_skip`); `measure` and fixed glues size an instance by it (`flowComponentOf`, through `setComponentResolver`, set by `core/macros.js`: it imports this module); a free instance gets its height in `applyLayouts`.
- `core/macros.js` `resolveInstance`: parts using an empty parameter hidden (`usesEmpty`), the parts laid out at the instance's width (`flowHeight`); `elements/macro/macro.render.js` draws them unscaled.
- Not yet: editing a flowing instance's parts on the canvas (`editor/groupOps.js` refuses), and the source view finding a bare instance's line (it goes by id).

## Step 3: `.include` and `.query`

- `.include {entries.gl}` reads another file's entries as **records**. They are not drawn where they are written; queries draw them.
- `.query from:<source> where:"…" sort:<field> group:<field> limit:N as:<component>`:
  - **`from`**: a kind of record (`talk`), a `.bib` file (one record per entry, its fields as parameters), a CSV or JSON file.
  - **`where`**: a condition in the formula language (as *Visible when*): `invited in tags`, `year >= 2020`. It may use the page's variables, so an input on the exported page can filter it.
  - **`sort`**: a field, `-` for descending (`sort:-date`).
  - **`group`**: a field, a heading per value (the theme's `h3` look).
  - **`limit`**: the first N.
  - **`as`**: a component (fields matched to its parameters by name), or `table` (with `columns:`).
- What a query draws is read-only on the canvas: a double-click opens the record's line, and the panel edits the record's parameters in its own file.

### As built (step 3)

- `core/gl/glformat.js`: `.include {file}` read into `project.includes` and written after the imports; a file using it, or a query, is edition 5.
- `core/query.js`: `readRecords` (an included file's component lines: `{ kind, fields, text }`), `queryRecords` (the source: a kind from `p._records`, `.bib` from `p.bibEntries`, a `.csv` / `.json` through `core/plotData.js`; `where` compiled by `core/liveEngine.js`, the record's fields over the project's starting variables, a missing field empty; `sort` with `-`; `group` sorting by it first; `limit`), `queryParts` (instances of the component, a table or a list, `### value` headings for groups, all in the flow of a little component).
- `core/macros.js`: `loadIncludedRecords` (with the libraries), `resolveQuery` (laid out by `layoutComponent` at the query's width, room for a message when nothing is found); the layout resolver hands queries there, so `core/layouts.js` measures a query as a component that flows.
- `elements/query/`: the element (panel: From, Where, Sort by, Group by, At most, Drawn as; Add → Flow → Query), drawn unscaled like a flowing instance; in the editor, what nothing found or a mistake says.
- Not yet: `from:` a `.bib` file other than the project's; a query filtered by an input on the exported page (queries are drawn with the variables where they start); a found entry opening its line in the included file on double-click.

## Step 4: the CV

A page as wide as an A4 sheet, with its own theme (`cv.gl`), including `entries.gl` and querying it (`where:"selected in tags"`), printed through the page's PDF on A4 sheets (no entry cut at a sheet's end).

```gl
# cv.gl
.project {CV} type:page width:794
.import {cv-theme.gl}
.include {entries.gl}
.text
	# Your Name
.query from:article where:"selected in tags" sort:-year group:year as:article
.query from:talk sort:-date limit:10 as:talk
```

### As built (step 4)

- `ui/cvExample.js`: **📄 Example: a CV and a web page from one list** on the start screen (`openCvExampleProject` in `ui/project.js`) writes a folder: `entries.gl` (`.job`, `.degree`, `.paper`, `.talk` lines, "Your Name"), `CV.gl` (a page 794 wide, A4, importing `cv-theme.gl`: its palette, type, `.flow` margins and the four components) and `web.gl` (1200 wide, importing `web-theme.gl`: talks as cards, papers). Both pages hold only headings and queries (`where:"'selected' in tags"` for the short lists).
- `types/page/export.js` `sheetsLayout`: printed, a query's entries are what sheets break between (not the query as a whole), a group's heading kept with the entry after it; an entry moved further than its query is placed inside it (`.gl-query-parts > :nth-child(k)`).
- The records' fields are written as in the design (`tags:"selected, invited"`); a condition on them quotes its words (`'selected' in tags`), as formulas do.

