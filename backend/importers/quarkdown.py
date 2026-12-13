"""Quarkdown (.qd, doctype slides) -> slides.

Quarkdown is Markdown with functions: `.name {argument} key:{value}`, and a body
indented under the call. What becomes what:
  .pagebreak, <<<, a # heading           a new slide (the heading its title; .autopagebreak maxdepth:{2}
                                         also breaks on ##, .noautopagebreak only on .pagebreak)
  Markdown, $ x $, $$$ … $$$             text with its math ($x$, $$ … $$); a line that is only
                                         $ x $ displayed, as Quarkdown does
  Markdown tables, .csv {file}           table elements
  ![alt](src), !(50%)[alt](src)          figures (copied into figures/), at their size
  .center, .align {center}               centred text
  .row, .column, .grid columns:{n}       columns
  .box {title} type:{tip}, .container    a framed box (its colour by its type, its border, background)
  .text {words} size:{huge} weight:{bold} the words with their size, weight, style, colour
  .fragment                              a build step
  .speakernote                           speaker notes
  .pagemargin {bottomcenter}             a master (.currentpage / .totalpages: the slide numbers)
  .tableofcontents                       the slide titles, listed
  .var {name} {value}, .function {name}  replaced where they are called
  .include {file.qd}                     read in its place
  .docname, .docauthors, .doclang …      the project's title and author
Other functions keep their content, with a note. Positions are estimated, as for
Slidev (with the compiled PDF they are checked against it).
"""

import csv
import os
import re

from . import model
from .slidev import BASE, CANVAS_W, K, W, Assets, Ctx, Layout, convert, set_base, text_height

NAME = r"[A-Za-z][A-Za-z0-9]*"
CONTENT_W = CANVAS_W - 2 * 56   # Slidev px across the text
SLIDE_H = round(W * 700 / 960)  # Quarkdown's slides: reveal.js's 960 x 700

BOX_COLOURS = {  # type -> (background, border)
    "tip": ("#ecfdf3", "#22a06b"), "note": ("#eef4ff", "#3b82f6"), "warning": ("#fff7e6", "#e8a33d"),
    "error": ("#fdecec", "#d64545"), "": ("#f4f4f5", "#a1a1aa"),
}
SIZES = {"tiny": 50, "small": 75, "normal": 100, "medium": 115, "larger": 130, "large": 150, "huge": 200}
META = {"docname", "docdescription", "doctype", "doclang", "docauthor", "docauthors", "theme", "numbering",
        "pageformat", "slides", "autopagebreak", "noautopagebreak", "font", "paragraphstyle", "captionposition",
        "pagemargin", "footer", "var", "function", "include", "localization", "doctypeoptions", "texmacro"}


# ---------- reading ----------

def read(path):
    with open(path, encoding="utf-8", errors="replace") as f:
        return f.read().replace("\r\n", "\n")


def find_entry(folder):
    """The main .qd of a folder (or of the first folder down holding one, as a zipped folder has it):
    main.qd, else the one with .doctype, else the first."""
    qds = []
    for root, dirs, files in os.walk(folder):
        dirs[:] = sorted(d for d in dirs if not d.startswith(".") and d not in ("node_modules", "quarkdown-output", "output"))
        qds = sorted(os.path.join(root, f) for f in files if f.lower().endswith(".qd"))
        if qds:
            break
    for p in qds:
        if os.path.basename(p).lower() == "main.qd":
            return p
    for p in qds:
        if re.search(r"^\.doc(type|name)\b", read(p), re.M):
            return p
    return qds[0] if qds else None


def expand_includes(path, depth=0):
    """The text with each `.include {file}` replaced by that file (relative to the one including it)."""
    text = re.sub(r"<!--.*?-->", "", read(path), flags=re.S)
    if depth > 8:
        return text
    here = os.path.dirname(path)

    def one(m):
        p = os.path.normpath(os.path.join(here, m.group(2)))
        if not os.path.isfile(p) and os.path.isfile(p + ".qd"):
            p += ".qd"
        if not os.path.isfile(p):
            return m.group(0)
        return "\n".join(m.group(1) + l for l in expand_includes(p, depth + 1).split("\n"))
    return re.sub(r"^([ \t]*)\.include\s*\{([^}]+)\}[ \t]*$", one, text, flags=re.M)


# ---------- calls ----------

def braced(s, i):
    """The text inside the braces opening at s[i] (nested braces kept) and the index after them."""
    depth, j = 0, i
    while j < len(s):
        if s[j] == "{":
            depth += 1
        elif s[j] == "}":
            depth -= 1
            if depth == 0:
                return s[i + 1:j], j + 1
        j += 1
    return None, i


def read_call(s, i):
    """A call at s[i] ('.name {a} key:{b}'): (name, [positional], {named}, end) or None."""
    m = re.compile(r"\.(" + NAME + r")").match(s, i)
    if not m:
        return None
    name, j = m.group(1), m.end()
    pos, named = [], {}
    while True:
        k = j
        while k < len(s) and s[k] in " \t":
            k += 1
        if k < len(s) and s[k] == "{":
            v, e = braced(s, k)
            if v is None:
                break
            pos.append(v)
            j = e
            continue
        km = re.compile(r"([A-Za-z]\w*):\{").match(s, k)
        if km:
            v, e = braced(s, km.end() - 1)
            if v is None:
                break
            named[km.group(1).lower()] = v
            j = e
            continue
        break
    return name, pos, named, j


def indent_of(line):
    line = line.expandtabs(4)
    return len(line) - len(line.lstrip())


def dedent(lines):
    lines = [l.expandtabs(4) for l in lines]
    n = min((indent_of(l) for l in lines if l.strip()), default=0)
    return [l[n:] if l.strip() else "" for l in lines]


# Calls that are words: one alone on a line inside a paragraph stays in it
INLINE_CALLS = {"text", "br", "emoji", "currentpage", "totalpages"}


def parse(text):
    """Top-level items: ("md", text) and ("call", name, pos, named, body text)."""
    lines = text.split("\n")
    items, md, i = [], [], 0

    def flush():
        if any(l.strip() for l in md):
            items.append(("md", "\n".join(md)))
        md.clear()
    while i < len(lines):
        line = lines[i]
        stripped = line.strip()
        call = read_call(stripped, 0) if stripped.startswith(".") else None
        if call and not stripped[call[3]:].strip():
            name, pos, named, _ = call
            base = indent_of(line)
            j = i + 1
            body = []
            while j < len(lines) and (not lines[j].strip() or indent_of(lines[j]) > base):
                body.append(lines[j])
                j += 1
            while body and not body[-1].strip():
                body.pop()
                j -= 1
            # a lone line in the middle of a paragraph (.text {…}, .br): words of that paragraph
            if not body and name.lower() in INLINE_CALLS and md and md[-1].strip():
                md.append(line)
                i += 1
                continue
            flush()
            items.append(("call", name, pos, named, "\n".join(dedent(body))))
            i = j if body else i + 1
            continue
        if stripped == "<<<":
            flush()
            items.append(("call", "pagebreak", [], {}, ""))
            i += 1
            continue
        md.append(line)
        i += 1
    flush()
    return items


# ---------- Markdown and math ----------

def math(md):
    """Quarkdown's math as GluonSlides': $$$ … $$$ and a line that is only $ x $ displayed, $ x $ inline."""
    md = re.sub(r"^([ \t]*)\$\$\$[ \t]*\n(.*?)\n[ \t]*\$\$\$[ \t]*$",
                lambda m: f"{m.group(1)}$$\n{m.group(2).strip()}\n{m.group(1)}$$", md, flags=re.S | re.M)
    md = re.sub(r"^([ \t]*(?:(?:[-*+]|\d+\.)[ \t]+)?)\$[ \t]+([^$\n]+?)[ \t]+\$[ \t]*$",
                lambda m: f"{m.group(1)}$$\n{m.group(2)}\n$$" if not m.group(1).strip() else f"{m.group(1)}${m.group(2)}$",
                md, flags=re.M)
    return re.sub(r"(?<![\\$])\$[ \t]+([^$\n]+?)[ \t]+\$(?!\$)", r"$\1$", md)


def size_px(spec):
    """An image's width from Quarkdown's size (50%, 200, 200x100, 8cm): Slidev px, or None."""
    w = (spec or "").split("x")[0].strip()
    m = re.fullmatch(r"(\d+(?:\.\d+)?)\s*(%|px|cm|mm|in)?", w)
    if not m:
        return None
    v, unit = float(m.group(1)), m.group(2) or "px"
    return {"%": v / 100 * CONTENT_W, "px": v, "cm": v * 37.8, "mm": v * 3.78, "in": v * 96}[unit]


IMAGE = re.compile(r"!(?:\(([^)]*)\))?\[([^\]]*)\]\(([^)\s]+)(?:\s+\"[^\"]*\")?\)")


class Converter:
    def __init__(self, entry, folder, linked):
        self.entry, self.root = entry, os.path.dirname(entry)
        self.warnings = []
        self.assets = Assets(self.root, folder, linked, self.warnings)
        self.vars, self.funcs = {}, {}
        self.meta = {"name": "", "authors": [], "theme": "", "type": ""}
        self.autodepth = 1
        self.margins = []           # (position, md) of .pagemargin: the master
        self.slides = []            # [{"title", "blocks", "ctx"}]
        self.unknown = set()
        self.expanding = set()      # the talk's own functions being expanded (one calling itself is not again)
        self.new_slide()

    # ----- slides -----
    def new_slide(self):
        ctx = Ctx(self.root, self.assets, self.warnings)
        self.slides.append({"title": "", "blocks": [], "ctx": ctx})

    def cur(self):
        return self.slides[-1]

    def page_break(self):
        s = self.cur()
        if s["blocks"] or s["title"]:
            self.new_slide()

    # ----- words -----
    def inline(self, md, depth=0):
        """Inline calls (.text, .br, page numbers, variables, functions) and the math, as GluonSlides' Markdown."""
        out, i = [], 0
        while i < len(md):
            if md[i] == "." and (i == 0 or not re.match(r"[\w.\\]", md[i - 1])):
                call = read_call(md, i)
                if call:
                    rep = self.inline_call(*call[:3], depth)
                    if rep is not None:
                        out.append(rep)
                        i = call[3]
                        continue
            out.append(md[i])
            i += 1
        return math("".join(out))

    def inline_call(self, name, pos, named, depth):
        low = name.lower()
        if low == "br":
            return "\n\n"
        if low == "currentpage":
            return "\\slidenumber"
        if low == "totalpages":
            return "\\totalslides"
        if low == "text" and pos:
            return self.styled(self.inline(pos[0], depth + 1), named)
        if name in self.vars and not pos:
            return self.vars[name]
        if name in self.funcs and name not in self.expanding and depth < 8:
            text = self.expand(name, pos, named, "").strip()
            if "\n" in text:
                return None
            self.expanding.add(name)
            try:
                return self.inline(text, depth + 1)
            finally:
                self.expanding.discard(name)
        if low in ("emoji",) and pos:
            return pos[0]
        return None

    @staticmethod
    def styled(words, named):
        if named.get("weight") in ("bold", "bolder", "semibold"):
            words = f"**{words}**"
        if named.get("style") == "italic":
            words = f"*{words}*"
        props = []
        size = (named.get("size") or "").lower()
        if size in SIZES and SIZES[size] != 100:
            props.append(f"fontSize:{SIZES[size]}%")
        if named.get("color"):
            props.append(f"fontColor:{named['color']}")
        if named.get("decoration") in ("underline", "underover"):
            props.append("underline:yes")
        return f".style {' '.join(props)} {{{words}}}" if props else words

    # ----- functions -----
    def expand(self, name, pos, named, body):
        """A user function's body with its parameters replaced (the body argument fills the last one left)."""
        params, text = self.funcs[name]
        values = {}
        args = list(pos)
        for p in params:
            key = p.rstrip("?")
            if key.lower() in named:
                values[key] = named[key.lower()]
            elif args:
                values[key] = args.pop(0)
        missing = [p.rstrip("?") for p in params if p.rstrip("?") not in values]
        if missing and body:
            values[missing[-1]] = body
        lines = []
        for line in text.split("\n"):
            m = re.fullmatch(r"([ \t]*)\.(" + NAME + r")[ \t]*", line)
            if m and m.group(2) in values:  # a whole line: the value, indented as it is
                lines.extend(m.group(1) + v if v.strip() else "" for v in values[m.group(2)].split("\n"))
                continue
            for k, v in values.items():
                line = re.sub(r"(?<![\w.])\." + k + r"\b(?![{:])", lambda _: v.replace("\n", " "), line)
            lines.append(line)
        return "\n".join(lines)

    def define(self, pos, body):
        if not pos:
            return
        lines = body.split("\n")
        params = []
        if lines and re.fullmatch(r"\s*([A-Za-z][\w?]*(\s+[A-Za-z][\w?]*)*)?\s*:\s*", lines[0]):
            params = lines[0].strip().rstrip(":").split()
            lines = lines[1:]
        self.funcs[pos[0].strip()] = (params, "\n".join(dedent(lines)))

    # ----- blocks -----
    def run(self, text, depth=0):
        """Top-level: items into the slides."""
        for item in parse(text):
            if item[0] == "md":
                self.markdown(item[1], top=True)
            else:
                self.cur()["blocks"].extend(self.call(*item[1:], top=True, depth=depth))

    def blocks_of(self, text, depth=0):
        """A body's blocks (not at the top: no new slides)."""
        out = []
        for item in parse(text):
            if item[0] == "md":
                out.extend(self.markdown(item[1], top=False))
            else:
                out.extend(self.call(*item[1:], top=False, depth=depth))
        return out

    def markdown(self, md, top):
        """Markdown: headings that break pages (at the top), images on their own lines, the rest via Slidev's converter."""
        ctx = self.cur()["ctx"]
        out, chunk = [], []

        def flush():
            text = "\n".join(chunk).strip("\n")
            chunk.clear()
            if text.strip():
                text = IMAGE.sub(lambda m: self.image_md(m), self.inline(text))
                got = convert(text, ctx)
                if top:
                    self.cur()["blocks"].extend(got)
                else:
                    out.extend(got)
        for line in md.split("\n"):
            h = re.match(r"^(#{1,6})\s+(.*?)\s*#*\s*$", line)
            if top and h and len(h.group(1)) <= self.autodepth:
                flush()
                self.page_break()
                self.cur()["title"] = self.inline(h.group(2))
                ctx = self.cur()["ctx"]
                continue
            if top and h and not self.cur()["title"] and not self.cur()["blocks"] and not any(l.strip() for l in chunk):
                self.cur()["title"] = self.inline(h.group(2))  # a slide starting with a smaller heading: its title
                continue
            imgs = list(IMAGE.finditer(line))
            if imgs and not IMAGE.sub("", line).strip():
                flush()
                got = [self.image_block(m) for m in imgs]
                if len(got) > 1:
                    got = [{"kind": "columns", "gap": 16, "step": ctx.step,
                            "cols": [{"md": None, "blocks": [g], "natural": g["width"] or 0} for g in got]}]
                (self.cur()["blocks"] if top else out).extend(got)
                continue
            chunk.append(line)
        flush()
        return out

    def image_block(self, m):
        ctx = self.cur()["ctx"]
        return {"kind": "image", "src": m.group(3), "width": size_px(m.group(1)), "step": ctx.step, "center": True}

    def image_md(self, m):
        rel = self.assets.copy(m.group(3), self.root) or model.missing_figure_path(m.group(3))
        return f"![{m.group(2)}]({rel})"

    def call(self, name, pos, named, body, top=False, depth=0):
        low = name.lower()
        ctx = self.cur()["ctx"]
        if depth > 12:
            return []
        if name in self.funcs and name in self.expanding:
            note = f".{name} calls itself: left out where it does."
            if note not in self.warnings:
                self.warnings.append(note)
            return []
        if name in self.funcs:
            text = self.expand(name, pos, named, body)
            self.expanding.add(name)
            try:
                if top:
                    self.run(text, depth + 1)
                    return []
                return self.blocks_of(text, depth + 1)
            finally:
                self.expanding.discard(name)
        if low in META:
            self.meta_call(low, pos, named, body)
            return []
        if low == "pagebreak":
            if top:
                self.page_break()
            return []
        if low in ("center", "align"):
            where = "center" if low == "center" else (pos[0].strip().lower() if pos else "left")
            got = self.blocks_of(body, depth + 1)
            for b in walk(got):
                b["align"] = where if where in ("center", "right") else b.get("align")
            return got
        if low == "row":
            cols = [self.blocks_of(item_text, depth + 1) for item_text in self.children(body)]
            cols = [c for c in cols if c]
            if len(cols) < 2:
                return cols[0] if cols else []
            return [{"kind": "columns", "gap": 24, "step": ctx.step,
                     "cols": [{"md": None, "blocks": c, "natural": 0} for c in cols]}]
        if low == "grid":
            n = max(1, int(re.sub(r"\D", "", named.get("columns", "2")) or 2))
            items = [self.blocks_of(t, depth + 1) for t in self.children(body)]
            cols = [[b for k, it in enumerate(items) if k % n == j for b in it] for j in range(n)]
            return [{"kind": "columns", "gap": 24, "step": ctx.step, "cols": [{"md": None, "blocks": c, "natural": 0} for c in cols]}]
        if low in ("column", "clip", "float", "figure", "collapse"):
            return self.blocks_of(body, depth + 1)
        if low == "box":
            colours = BOX_COLOURS.get((named.get("type") or "").lower(), BOX_COLOURS[""])
            return self.boxed(pos[0] if pos else "", body, colours[0], colours[1], depth)
        if low == "container":
            got = self.boxed("", body, named.get("background") or "transparent",
                             named.get("border") or ("#a1a1aa" if named.get("borderwidth") else "transparent"), depth)
            if (named.get("borderstyle") or "").lower() in ("dashed", "dotted"):
                for b in got:
                    if b.get("props"):
                        b["props"]["borderStyle"] = named["borderstyle"].lower()
            if (named.get("alignment") or "").lower() == "center":
                for b in walk(got):
                    b["align"] = "center"
            return got
        if low == "fragment":
            saved = ctx.step
            ctx.step = ctx.next_step()
            got = self.blocks_of(body, depth + 1)
            ctx.step = saved
            return got
        if low == "speakernote":
            ctx.notes.append(self.inline(body).strip())
            return []
        if low == "tableofcontents":
            return [{"kind": "toc", "step": ctx.step}]
        if low in ("code", "mermaid"):
            if low == "mermaid":
                self.warnings.append("A Mermaid diagram was kept as its code (it is not drawn).")
            lang = pos[0] if pos and low == "code" else ("mermaid" if low == "mermaid" else "")
            return convert(f"```{lang}\n{body}\n```", ctx)
        if low == "csv" and pos:
            p = os.path.normpath(os.path.join(self.root, pos[0]))
            try:
                with open(p, newline="", encoding="utf-8", errors="replace") as f:
                    rows = [r for r in csv.reader(f) if r]
            except OSError:
                self.warnings.append(f"Table file not found: {pos[0]}")
                return []
            return [{"kind": "table", "rows": rows, "step": ctx.step}] if rows else []
        if low == "whitespace":
            return []
        if low == "text" and pos:  # a line of its own
            return self.markdown(self.styled(pos[0], named), top=False)
        if low in ("br", "currentpage", "totalpages") or name in self.vars:
            return self.markdown(self.inline_call(name, pos, named, depth) or "", top=False)
        self.unknown.add(name)
        got = self.blocks_of(body, depth + 1) if body.strip() else []
        if not got and pos:
            got = self.markdown(pos[0], top=False)
        return got

    def boxed(self, title, body, bg, border, depth):
        """A framed box: one text when its content is words, else its title framed above its content."""
        inner = self.blocks_of(body, depth + 1)
        head = f"**{self.inline(title)}**" if title.strip() else ""
        props = {"bg": bg, "borderCol": border, "borderWidth": 3 if border != "transparent" else 0, "radius": 12}
        ctx = self.cur()["ctx"]
        if all(b["kind"] == "text" for b in inner) and len({b.get("step", 1) for b in inner}) <= 1:
            md = "\n\n".join([head] + [b["md"] for b in inner] if head else [b["md"] for b in inner])
            return [{"kind": "text", "md": md, "step": inner[0]["step"] if inner else ctx.step, "props": props, "boxed": True}]
        out = [{"kind": "text", "md": head, "step": ctx.step, "props": props, "boxed": True}] if head else []
        return out + inner

    @staticmethod
    def children(body):
        """A body's items: each call (with its own body) or paragraph."""
        out = []
        for item in parse(body):
            if item[0] == "md":
                out.extend(p for p in re.split(r"\n\s*\n", item[1]) if p.strip())
            else:
                name, pos, named, sub = item[1:]
                head = f".{name}" + "".join(f" {{{p}}}" for p in pos) + "".join(f" {k}:{{{v}}}" for k, v in named.items())
                out.append(head + ("\n" + "\n".join("    " + l for l in sub.split("\n")) if sub.strip() else ""))
        return out

    def meta_call(self, low, pos, named, body):
        first = (pos[0].strip() if pos else "")
        if low == "docname":
            self.meta["name"] = first
        elif low == "doctype":
            self.meta["type"] = first.lower()
        elif low == "docauthor":
            self.meta["authors"].append(first)
        elif low == "docauthors":
            self.meta["authors"] += [re.sub(r"^[-*+]\s*", "", l).strip() for l in body.split("\n")
                                     if re.match(r"^\s*[-*+]\s+\S", l) and indent_of(l) == min(indent_of(x) for x in body.split("\n") if x.strip())]
        elif low == "theme":
            self.meta["theme"] = first
        elif low == "var" and len(pos) >= 2:
            self.vars[first] = self.inline(pos[1])
        elif low == "var" and len(pos) == 1 and body:
            self.vars[first] = self.inline(body)
        elif low == "function":
            self.define(pos, body)
        elif low == "autopagebreak":
            self.autodepth = int(re.sub(r"\D", "", named.get("maxdepth", "1")) or 1)
        elif low == "noautopagebreak":
            self.autodepth = 0
        elif low in ("pagemargin", "footer"):
            self.margins.append(((first or "bottomcenter").lower(), self.inline(body or "")))

    # ----- the result -----
    def layout(self, slide, n):
        ctx, blocks, title = slide["ctx"], slide["blocks"], slide["title"]
        for b in blocks:
            if b["kind"] == "toc":
                titles = [re.sub(r"[*$\\]", "", s["title"]) for s in self.slides[n + 1:] if s["title"]]
                b.update(kind="text", md="\n".join(f"- {t}" for t in titles))
        els = []
        fs = BASE
        margin_x = 56 * K
        width = W - 2 * margin_x
        tsize = 36 * K
        engine = QdLayout(self.assets, fs)
        set_base(blocks, self.root)
        flow = [b for b in blocks if b["kind"] not in ("abs", "arrow")]
        need = sum(engine.height(b, width) for b in flow)
        th = tsize * 1.5 if title else 0
        avail = SLIDE_H - 2 * 40 * K - th
        scale = min(1.0, avail / need / 1.05) if need else 1.0
        if scale < 1:
            engine.fs = fs * max(0.55, scale)
            if scale < 0.6:
                self.warnings.append(f"A slide ({re.sub(r'[*$]', '', title) or 'untitled'}) was very full and is shown smaller.")
            need = sum(engine.height(b, width) for b in flow)
        # Quarkdown centres a slide's content on the page (reveal.js): the title with it
        y = max(40 * K, (SLIDE_H - need - th) / 2)
        centred = bool(flow) and all(b.get("align") == "center" for b in flow)
        if title:
            els.append(model.text(margin_x, y, width, th, f"**{title}**", tsize, align="center" if centred else "left",
                                  valign="center"))
            y += th
        place(engine, blocks, margin_x, y, width, els)
        out = {"title": re.sub(r"[*$\\]", "", title) or f"Slide {n + 1}", "elements": els}
        notes = [x for x in ctx.notes if x]
        if notes:
            out["notes"] = "\n\n".join(notes)
        return out

    def master(self):
        els = []
        for where, md in self.margins:
            if not md.strip():
                continue
            top = where.startswith("top")
            align = "right" if where.endswith("right") else "left" if where.endswith("left") else "center"
            y = 16 * K if top else SLIDE_H - 40 * K
            els.append(model.text(40 * K, y, W - 80 * K, 30 * K, md.strip(), 14 * K, colour="#555555", align=align, valign="center"))
        return [{"name": "Quarkdown", "elements": els}] if els else []

    def convert(self):
        self.run(expand_includes(self.entry))
        slides = [s for s in self.slides if s["blocks"] or s["title"]]
        self.slides = slides
        out = [self.layout(s, n) for n, s in enumerate(slides)]
        if self.meta["type"] and self.meta["type"] != "slides":
            self.warnings.append(f"This Quarkdown document is a {self.meta['type']} document: each page break makes a slide.")
        if self.meta["theme"]:
            self.warnings.append(f"Quarkdown's theme ({self.meta['theme']}) is not converted: the slides are white; "
                                 "choose a theme in GluonSlides.")
        if self.unknown:
            names = ", ".join("." + n for n in sorted(self.unknown)[:8])
            self.warnings.append(f"Quarkdown functions not converted (their content kept): {names}.")
        return {
            "title": self.meta["name"] or (out[0]["title"] if out else ""), "author": ", ".join(a for a in self.meta["authors"] if a),
            "date": "", "width": W, "height": SLIDE_H, "slides": out, "masters": self.master(), "macros": "", "bib": "",
            "warnings": sorted(set(self.warnings), key=self.warnings.index),
        }


def walk(blocks):
    for b in blocks or []:
        yield b
        yield from walk(b.get("blocks"))
        for c in b.get("cols") or []:
            yield from walk(c.get("blocks"))


def place(engine, blocks, x, y, width, out):
    """Slidev's layout, then each element's own alignment and frame."""
    start = len(out)
    y = engine.place(blocks, x, y, width, out, engine.assets.root)
    # the blocks that made the new elements, in order (texts, tables, figures)
    made = [b for b in walk(blocks) if b["kind"] in ("text", "table", "image") and (b["kind"] != "image" or b.get("rel"))]
    for b, el in zip(made, out[start:]):
        if b.get("align") and el["type"] == "text":
            el["textAlign"] = b["align"]
        if b.get("props") and el["type"] == "text":
            el.update(b["props"])
        whole = whole_size(el.get("content") or "") if el["type"] == "text" else None
        if whole:  # a text all in one size: the box's own
            el["fontSize"], el["content"] = round(el["fontSize"] * whole[0] / 100), whole[1]
    return y


WHOLE_SIZE = re.compile(r"\.style fontSize:(\d+)%((?: [A-Za-z]+:\S+)*) \{(.*)\}", re.S)


def whole_size(md):
    """A text that is one `.style fontSize:N% … {words}`: (N, the words, with the other settings kept)."""
    md = md.strip()
    m = WHOLE_SIZE.fullmatch(md)
    if not m:
        return None
    inside, end = braced(md, m.start(3) - 1)
    if inside is None or end != len(md):  # (one call around all of it, not two side by side)
        return None
    rest = m.group(2).strip()
    return int(m.group(1)), (f".style {rest} {{{m.group(3)}}}" if rest else m.group(3))


class QdLayout(Layout):
    """A framed box is taller than its words: its padding, and a gap after it."""

    def height(self, b, width, spacing=True):
        whole = whole_size(b["md"]) if b["kind"] == "text" else None
        h = text_height(whole[1], width, self.fs * whole[0] / 100) if whole else super().height(b, width, spacing)
        return h * 1.1 + 0.8 * self.fs if b.get("boxed") else h


def import_quarkdown(entry, project_folder, linked=True):
    if os.path.isdir(entry):
        entry = find_entry(entry)
    from . import progress
    progress.report("Converting the slides", 0, 0)
    return Converter(entry, project_folder, linked).convert()
