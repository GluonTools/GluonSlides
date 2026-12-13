"""The compiled PDF of an imported talk as ground truth for its layout.

The Beamer / Slidev converters guess where things go from the source; the
PDF the author compiled shows where they really are. align_with_pdf()
takes an import result (model.py) and that PDF and:

  - matches slides to pages: Beamer numbers pages by frame (page labels),
    so a frame's overlay pages share a label and the last one (everything
    uncovered) is used; then slides and frames are paired in order by
    their words, allowing for slides or pages the other side doesn't have;
  - fixes the slide size when the PDF's aspect ratio differs;
  - places each text (and columns / table) element on the PDF text blocks
    holding its words, with the font size found there;
  - places figures on the page's images of the same shape, in order;
  - moves boxes (shapes) with the text they contain.

Content is never changed, only positions and sizes; anything not found in
the PDF keeps the converter's layout. Returns False (and changes nothing)
when the PDF does not look like this talk.
"""

import os
import re
from statistics import median

from . import extras, model

WORD = re.compile(r"[^\W\d_]{2,}|\d{2,}", re.UNICODE)
MIN_SLIDE_MATCH = 0.35  # share of a slide's words found on its page
MIN_BLOCK_SHARE = 0.6   # share of a block's words that belong to the element
MIN_ELEMENT_COVER = 0.5  # share of the element's words found in its blocks
TEXT_TYPES = ("text", "columns", "table")


# ---------- words ----------

def _strip_source(text):
    """Markdown / LaTeX source -> the words a reader sees."""
    t = re.sub(r"\$\$.*?\$\$|\$[^$]*\$", " ", text, flags=re.S)       # math (rendered as glyphs)
    t = re.sub(r"\\(cite|ref|label|eqref|url|includegraphics)\*?(\[[^\]]*\])?\{[^}]*\}", " ", t)
    t = re.sub(r"\\(textcolor|highlight|colorbox)\{[^{}]*\}", " ", t)        # a colour is not a word on the slide
    # a call on words, .style fontSize:50% {…} or .important {…}: its name and settings are not words on the slide
    t = re.sub(r'(?<![\w.])\.[A-Za-z][\w-]*(?:[ \t]+[A-Za-z]\w*:(?:"(?:[^"\\\n]|\\.)*"|[^\s{}"]+))*[ \t]*\{', " ", t)
    t = re.sub(r"\\[A-Za-z]+\*?", " ", t)                              # other commands: keep their arguments
    t = re.sub(r"</?(?!https?:|mailto:)[A-Za-z][^>]*>|!\[[^\]]*\]\([^)]*\)|\]\([^)]*\)", " ", t)  # html tags (not <https://…>), images, link targets
    t = re.sub(r"[<>]", " ", t)
    return t


def words(text):
    return [w.lower() for w in WORD.findall(text or "")]


MATH_FONT = re.compile(r"^(KaTeX_|MathJax|CM(MI|SY|EX|BSY)|LMMath|LatinModernMath|STIX|Symbol|Cambria ?Math|.*Emoji|Wingdings|MSAM|MSBM|rsfs|eufm|CMMIB)", re.I)
TEX_ROMAN = re.compile(r"^(CMR|LMRoman|LMR|SFRM|CMBX|CMTI|CMSL|CMCSC)\d*", re.I)
TEX_SANS = re.compile(r"^(CMSS|LMSans|SFSS|CMSSBX|CMSSI)\d*", re.I)
TEX_MONO = re.compile(r"^(CMTT|LMMono|SFTT)\d*", re.I)


def font_family(pdf_font):
    """The family a PDF's font name stands for ("ABCDEF+PTSerif-Bold" -> "PT Serif",
    "TimesNewRomanPSMT" -> "Times New Roman", "CMR10" -> "Computer Modern"); None for
    the fonts of equations, symbols and emoji."""
    name = pdf_font.split("+", 1)[-1]
    if not name or MATH_FONT.match(name) or re.match(r"Type3\b", name):  # (a browser's drawn glyphs: no family)
        return None
    if TEX_ROMAN.match(name):
        return "Computer Modern"
    if TEX_SANS.match(name):
        return "Latin Modern Sans"
    if TEX_MONO.match(name):
        return "Latin Modern Mono"
    name = re.split(r"[-,]", name)[0]
    name = re.sub(r"(PS)?MT$|PS$", "", name)
    name = re.sub(r"(Regular|Bold|Italic|Oblique|Light|Medium|Semibold|SemiBold|Black|Book)+$", "", name) or name
    # CamelCase to words, keeping capitals together: PTSerif -> PT Serif, TimesNewRoman -> Times New Roman
    name = re.sub(r"(?<=[a-z])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])", " ", name)
    return name.strip() or None


def element_source(el):
    if el.get("type") == "text":
        return el.get("content") or ""
    if el.get("type") == "columns":
        return "\n".join(c.get("content") or "" for c in el.get("columns") or [])
    if el.get("type") == "table":
        return "\n".join(" ".join(r) for r in el.get("rows") or [])
    return ""


def element_words(el):
    return set(words(_strip_source(element_source(el))))


def slide_words(slide):
    out = set(words(_strip_source(slide.get("title") or "")))
    for el in slide.get("elements") or []:
        out |= element_words(el)
    return out


# ---------- the PDF ----------

class Page:
    """Text blocks and images of one PDF page, in slide pixels."""

    def opacity(self, bbox, colour):
        return _opacity(self.pix, bbox, colour)

    def __init__(self, page, scale):
        self.blocks = []
        try:  # the page drawn, to see how opaque its words really are (CSS opacity is not in their colour)
            from PIL import Image
            pix = page.get_pixmap(matrix=_zoom(page), alpha=False)
            self.pix = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
        except Exception:
            self.pix = None
        math_lines = []  # lines set only in math fonts: displayed equations (not math inside a sentence)
        for b in page.get_text("dict")["blocks"]:
            if b.get("type") != 0:
                continue
            for line in b["lines"]:
                inked = [s for s in line["spans"] if s["text"].strip(" \t\n\u200b")]
                if inked and all(MATH_FONT.match((s.get("font") or "").split("+", 1)[-1]) and "moji" not in s.get("font", "") for s in inked):
                    math_lines.append([v * scale for v in _union([s["bbox"] for s in inked])])
            spans = [s for line in b["lines"] for s in line["spans"] if s["text"].strip()]
            text = " ".join(s["text"] for s in spans)
            ws = set(words(text))
            if not ws:
                continue
            chars, colours, fonts = {}, {}, {}
            bold = sum(len(sp["text"].strip()) for sp in spans
                       if (sp.get("flags", 0) & 16 or re.search(r"bold|black|heavy|semibold", sp.get("font") or "", re.I))
                       and font_family(sp.get("font") or ""))
            for sp in spans:
                k = round(sp["size"], 1)
                n = len(sp["text"].strip())
                chars[k] = chars.get(k, 0) + n
                c = "#%06x" % (sp.get("color") or 0)
                colours[c] = colours.get(c, 0) + n
                fam = font_family(sp.get("font") or "")
                if fam:
                    fonts[fam] = fonts.get(fam, 0) + n
            top = max(colours, key=colours.get)
            main_font = max(fonts, key=fonts.get) if fonts else None
            lines = []  # each line on its own: a block holding several texts' words is split (match_blocks)
            for line in b["lines"]:
                lsp = [sp for sp in line["spans"] if sp["text"].strip()]
                lw = set(words(" ".join(sp["text"] for sp in lsp)))
                if lw:
                    lines.append({"box": [v * scale for v in line["bbox"]], "words": lw, "size": max(sp["size"] for sp in lsp) * scale})
            self.blocks.append({"lines": lines, "box": [v * scale for v in b["bbox"]], "words": ws,
                                "size": max(chars, key=chars.get) * scale,
                                # its colour when nearly all its letters have it, else None
                                "colour": top if colours[top] >= 0.9 * sum(colours.values()) else None,
                                # its font (not the equations' or emoji's) when most of its letters have it
                                "font": main_font if main_font and fonts[main_font] >= 0.7 * sum(fonts.values()) else None,
                                # share of its words' letters (not equations') in bold
                                "bold": bold / max(1, sum(fonts.values())) if fonts else None})
            if self.pix is not None and self.blocks[-1]["colour"]:
                self.blocks[-1]["opacity"] = self.opacity(b["bbox"], self.blocks[-1]["colour"])
        self.pix = None  # drawn page no longer needed
        self.math = _clusters(math_lines)
        self.images = []
        area = page.rect.width * page.rect.height
        for im in page.get_image_info():
            x0, y0, x1, y1 = im["bbox"]
            if (x1 - x0) * (y1 - y0) > 0.01 * area:
                self.images.append([x0 * scale, y0 * scale, x1 * scale, y1 * scale])
        self.words = set().union(*(b["words"] for b in self.blocks)) if self.blocks else set()


ZOOM = 2  # the page drawn at twice its points to read its colours: strokes of small text still reach their colour


def _zoom(page):
    """The matrix drawing a page at ZOOM (PyMuPDF is loaded: the page is one of its)."""
    return extras.load_pymupdf().Matrix(ZOOM, ZOOM)


def _opacity(img, bbox, colour):
    """How opaque text of `colour` drawn in `bbox` (PDF points) looks on the drawn page
    `img` (a Pillow image at ZOOM): the pixel furthest from the background towards the
    colour declared, against that colour (1 = as declared)."""
    x0, y0, x1, y1 = (int(v * ZOOM) for v in bbox)
    x0, y0 = max(0, x0), max(0, y0)
    x1, y1 = min(img.width, x1), min(img.height, y1)
    if x1 - x0 < 4 or y1 - y0 < 4:
        return None
    edge = [img.getpixel((x, y)) for x in range(x0, x1, max(1, (x1 - x0) // 40)) for y in (y0, y1 - 1)] \
        + [img.getpixel((x, y)) for y in range(y0, y1, max(1, (y1 - y0) // 10)) for x in (x0, x1 - 1)]
    bg = tuple(sorted(c[i] for c in edge)[len(edge) // 2] for i in range(3))  # the median of its border
    want = tuple(int(colour[i:i + 2], 16) for i in (1, 3, 5))
    ch = max(range(3), key=lambda i: abs(want[i] - bg[i]))
    span = want[ch] - bg[ch]
    if abs(span) < 80:
        return None  # too close to the background to tell
    lo, hi = img.crop((x0, y0, x1, y1)).getextrema()[ch]
    far = (lo if span < 0 else hi) - bg[ch]
    return max(0.0, min(1.0, far / span))


def frame_groups(doc):
    """The pages of each frame, one per step: runs of equal page labels
    (Beamer numbers pages by frame, overlays included), or one page each."""
    labels = []
    for i in range(doc.page_count):
        try:
            labels.append(doc[i].get_label() or "")
        except Exception:
            labels.append("")
    if not any(labels):
        return [[i] for i in range(doc.page_count)]
    groups = []
    for i, lab in enumerate(labels):
        if groups and lab and labels[i - 1] == lab:
            groups[-1].append(i)
        else:
            groups.append([i])
    return groups


def frame_pages(doc):
    """The page index showing each frame complete: its last page."""
    return [g[-1] for g in frame_groups(doc)]


def page_for(el, group):
    """The page of a frame to look for an element on: the last step it is
    shown at (content that disappears is not on the frame's last page)."""
    until = el.get("until")
    if isinstance(until, (int, float)) and until >= 1:
        return group[min(int(until), len(group)) - 1]
    return group[-1]


def pair_slides(slide_sets, page_sets):
    """Pairs slides with pages in order, maximising the words they share
    (either side may have extra ones): [(slide index, page index, score)]."""
    n, m = len(slide_sets), len(page_sets)
    sim = [[(len(s & p) / len(s)) if s else 0.0 for p in page_sets] for s in slide_sets]
    best = [[0.0] * (m + 1) for _ in range(n + 1)]
    for i in range(n - 1, -1, -1):
        for j in range(m - 1, -1, -1):
            take = sim[i][j] + best[i + 1][j + 1] if sim[i][j] >= MIN_SLIDE_MATCH else -1
            best[i][j] = max(take, best[i + 1][j], best[i][j + 1])
    pairs, i, j = [], 0, 0
    while i < n and j < m:
        if sim[i][j] >= MIN_SLIDE_MATCH and best[i][j] == sim[i][j] + best[i + 1][j + 1]:
            pairs.append((i, j, sim[i][j]))
            i, j = i + 1, j + 1
        elif best[i][j] == best[i + 1][j]:
            i += 1
        else:
            j += 1
    return pairs


# ---------- placing ----------

def _union(boxes):
    return [min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes)]


def _inside(inner, outer, slack=4):
    return (inner["x"] >= outer["x"] - slack and inner["y"] >= outer["y"] - slack
            and inner["x"] + inner["width"] <= outer["x"] + outer["width"] + slack
            and inner["y"] + inner["height"] <= outer["y"] + outer["height"] + slack)


def match_blocks(elements, page):
    """{id(el): (el, the page's text blocks holding its words)} for the text-like elements found there."""
    texts = [(el, element_words(el)) for el in elements if el.get("type") in TEXT_TYPES]
    texts = [(el, ws) for el, ws in texts if ws]
    # a block holding most words of several texts (a title and its subtitle, set close): its lines, each a block
    page_blocks = []
    for b in page.blocks:
        holders = [el for el, ws in texts if len(ws & b["words"]) >= max(1, 0.6 * len(ws))]
        if len(holders) > 1 and len(b.get("lines") or []) > 1:
            page_blocks.extend(dict(b, box=l["box"], words=l["words"], size=l["size"], bold=None) for l in b["lines"])
        else:
            page_blocks.append(b)
    owner = {}  # block index -> element
    for bi, b in enumerate(page_blocks):
        best, best_key = None, None
        for el, ws in texts:
            inter = len(ws & b["words"])
            if inter / len(b["words"]) < MIN_BLOCK_SHARE:
                continue
            centre = el.get("y", 0) + el.get("height", 0) / 2
            key = (inter, -abs(centre - (b["box"][1] + b["box"][3]) / 2))
            if best_key is None or key > best_key:
                best, best_key = el, key
        if best is not None:
            owner[bi] = best
    found = {}
    for el, ws in texts:
        blocks = [page_blocks[bi] for bi, o in owner.items() if o is el]
        if blocks and len(ws & set().union(*(b["words"] for b in blocks))) / len(ws) >= MIN_ELEMENT_COVER:
            found[id(el)] = (el, blocks)
    return found


def _clusters(lines):
    """Lines of displayed math gathered into equations: lines close above one another
    (a fraction, the rows of an aligned block) that overlap across. Boxes, top to bottom."""
    out = []
    for box in sorted(lines, key=lambda b: (b[1], b[0])):
        for c in out:
            gap = box[1] - c[3]
            if gap < 0.6 * (box[3] - box[1]) and box[0] < c[2] and box[2] > c[0]:
                c[:] = [min(c[0], box[0]), min(c[1], box[1]), max(c[2], box[2]), max(c[3], box[3])]
                break
        else:
            out.append(list(box))
    return sorted(out, key=lambda b: b[1])


def mark_math(elements, page, H, shown_from=1):
    """Gives each text that is only displayed equations the box of the equation the page
    shows in the same order down the page (`ink`), the editor then fits it there. States
    of one equation (Slidev's highlighted rows, the same box at different clicks) share it.
    Only what the page shows: steps up to `shown_from`. Returns how many."""
    eqs = [el for el in elements if el.get("type") == "text" and not element_words(el)
           and re.search(r"\$\$|\\\[|\\begin\{", el.get("content") or "")
           and (el.get("step") or 1) <= shown_from and "ink" not in el]
    places = {}
    for el in eqs:
        places.setdefault((el.get("x"), el.get("y"), el.get("width")), []).append(el)
    groups = sorted(places.values(), key=lambda g: g[0].get("y", 0))
    free = list(page.math)
    n = 0
    for g in groups:
        el = g[0]
        top = el.get("y", 0)
        cands = [c for c in free if c[0] < el["x"] + el["width"] and c[2] > el["x"] and abs(c[1] - top) < 0.25 * H]
        if not cands:
            continue
        c = min(cands, key=lambda c: abs(c[1] - top))
        free.remove(c)
        for e in g:
            e["ink"] = [round(v, 1) for v in c]
            n += 1
    return n


def mark_ink(elements, page):
    """Gives each text found on the page the box of its words there (`ink`, slide pixels):
    the editor moves the text so that what it draws lands there (core/inkFit.js). A text in
    one colour on the page that the import gave another takes the page's; one with no font
    of its own, the page's (a theme's). Returns how many."""
    n = 0
    for el, blocks in match_blocks(elements, page).values():
        if el.get("type") != "text":
            continue
        el["ink"] = [round(v, 1) for v in _union([b["box"] for b in blocks])]
        seen = [b["opacity"] for b in blocks if b.get("opacity") is not None]
        if seen and el.get("opacity") is None and max(seen) < 0.85 and max(seen) - min(seen) < 0.15:
            el["opacity"] = round(sum(seen) / len(seen), 2)  # dimmed there (a theme's subtitle, a CSS opacity)
        bolds = [b["bold"] for b in blocks if b.get("bold") is not None]
        whole = re.fullmatch(r"\*\*([^*]+)\*\*", (el.get("content") or "").strip())
        if whole and bolds and max(bolds) < 0.2:
            el["content"] = whole.group(1)  # bold here, not there (a title in a theme's regular weight)
        fonts = {b.get("font") for b in blocks}
        if not el.get("fontFamily") and len(fonts) == 1 and None not in fonts:
            el["fontFamily"] = fonts.pop()  # the source didn't say (a Slidev / Beamer theme's): the PDF's
        colours = {b["colour"] for b in blocks}
        if len(colours) == 1 and None not in colours:
            c = colours.pop()
            if (el.get("fontColor") or "").lower() != c and not re.search(r"\\textcolor|fontColor:", el.get("content") or ""):
                el["fontColor"] = c
        n += 1
    return n


def place_text(elements, page, W, H):
    """Moves text-like elements onto their blocks; returns {id(el): (dx, dy)} moved."""
    found = match_blocks(elements, page)
    moved = {}
    for el, blocks in found.values():
        x0, y0, x1, y1 = _union([b["box"] for b in blocks])
        fs = median([b["size"] for b in blocks])
        # Text that is only Markdown headings: the PDF's size is the heading's,
        # which the browser draws larger than the box's size (# 2x, ## 1.5x, ### 1.17x)
        if el.get("type") == "text":
            lines = [l.strip() for l in re.sub(r"\$\$.*?\$\$", "", el.get("content") or "", flags=re.S).split("\n") if l.strip()]
            levels = [len(re.match(r"^(#{1,6})\s", l).group(1)) for l in lines if re.match(r"^#{1,6}\s", l)]
            if lines and len(levels) == len(lines):
                fs /= {1: 2.0, 2: 1.5, 3: 1.17}.get(min(levels), 1.0)
        before = (el["x"], el["y"])
        kind = el.get("type")
        if kind in ("text", "columns", "table") and (not el.get("fontSize") or abs(fs - el["fontSize"]) > 0.15 * el["fontSize"]):
            el["fontSize"] = round(fs)
        size = el.get("fontSize") or fs
        pad = 0.15 * size
        align = el.get("textAlign") or el.get("align") or "left"
        w = el.get("width", 0)
        if kind == "table":
            w = max(w, x1 - x0 + 2 * pad)  # cells with only math have no words: never narrower
        w = min(w, W)
        # across: the text's own alignment decides which edge (or the centre) is kept
        if kind == "text" and align == "center":
            x = (x0 + x1) / 2 - w / 2
        elif kind == "text" and align == "right":
            x = x1 + pad - w
        else:
            x = x0 - pad
            if x + w > W:
                w = W - x  # narrower rather than moved off its margin
        if kind == "columns":
            x = el.get("x", 0)  # the first block found may be in any column: only move down
        x = max(0, min(W - w, x))
        # down: vertically centred text (a title in its box) keeps its box, centred on the PDF's
        if kind == "text" and el.get("verticalAlign") == "center":
            h = el.get("height", 0)
            y = (y0 + y1) / 2 - h / 2
        else:
            y = y0 - pad
            h = max(el.get("height", 0), y1 - y0 + 2 * pad, 1.2 * size)
        y = max(0, min(H - h, y))
        el["x"], el["y"], el["width"], el["height"] = round(x), round(y), round(w), round(min(h, H))
        moved[id(el)] = (el["x"] - before[0], el["y"] - before[1])
    return moved


def place_figures(elements, page):
    """Figures onto page images of a similar shape, in reading order."""
    figs = sorted((el for el in elements if el.get("type") == "figure" and el.get("width") and el.get("height")),
                  key=lambda e: (e["y"], e["x"]))
    images = sorted(page.images, key=lambda b: (b[1], b[0]))
    used, n = set(), 0
    placed = {}
    for el in figs:
        key = (el["x"], el["y"], el["width"], el["height"])
        if key in placed:  # a figure that replaces another on a later step: same place
            el["x"], el["y"], el["width"], el["height"] = placed[key]
            continue
        ratio = el["width"] / el["height"]
        for k, b in enumerate(images):
            if k in used:
                continue
            w, h = b[2] - b[0], b[3] - b[1]
            if h > 0 and abs(w / h - ratio) / ratio < 0.25:
                used.add(k)
                placed[key] = (round(b[0]), round(b[1]), round(w), round(h))
                el["x"], el["y"], el["width"], el["height"] = placed[key]
                n += 1
                break
    # Columns holding only images (a row of plots): onto a row of as many page images
    md_img = re.compile(r"!\[[^\]]*\]\([^)]*\)")
    for el in elements:
        if el.get("type") != "columns":
            continue
        cols = [c.get("content") or "" for c in el.get("columns") or []]
        k = sum(len(md_img.findall(c)) for c in cols)
        if not k or any(md_img.sub("", c).strip() for c in cols):
            continue
        free = [b for i, b in enumerate(images) if i not in used]
        for a in free:
            row = sorted((b for b in free if abs(b[1] - a[1]) < 0.3 * (a[3] - a[1])), key=lambda b: b[0])
            if len(row) == k:
                x0, y0, x1, y1 = _union(row)
                pad = 0.02 * (x1 - x0)
                el["x"], el["y"] = round(x0 - pad), round(y0 - pad)
                el["width"], el["height"] = round(x1 - x0 + 2 * pad), round(y1 - y0 + 2 * pad)
                used.update(images.index(b) for b in row)
                n += k
                break
    return n


def follow_text(elements, moved, before):
    """Boxes (shapes) that held a moved text element move with it."""
    for el in elements:
        if el.get("type") != "shape" or id(el) in moved:
            continue
        box = before.get(id(el))
        for other in elements:
            if id(other) in moved and box and _inside(before[id(other)], box):
                dx, dy = moved[id(other)]
                el["x"] += dx
                el["y"] += dy
                break


def follow_above(elements, moved, before):
    """Elements with no words to match (formulas, unmatched figures) keep
    their place under the nearest moved element above them in the same
    column: they move down (or up) with it."""
    anchors = [el for el in elements if id(el) in moved]
    for el in elements:
        if id(el) in moved or (el.get("x"), el.get("y")) != (before[id(el)]["x"], before[id(el)]["y"]):
            continue  # placed already (or moved with its text)
        b = before[id(el)]
        best = None
        for a in anchors:
            ab = before[id(a)]
            overlap = min(ab["x"] + ab["width"], b["x"] + b["width"]) - max(ab["x"], b["x"])
            if ab["y"] <= b["y"] and overlap > 0.3 * min(ab["width"], b["width"]) and (best is None or ab["y"] > before[id(best)]["y"]):
                best = a
        if best is not None:
            el["y"] = max(0, el["y"] + moved[id(best)][1])
            moved[id(el)] = (0, moved[id(best)][1])


def rescale_height(result, new_h):
    """The PDF has another aspect ratio: the slide height follows it."""
    old_h = result.get("height") or new_h
    k = new_h / old_h
    for s in (result.get("slides") or []) + (result.get("masters") or []):
        for el in s.get("elements") or []:
            if "y" in el:
                el["y"] = round(el["y"] * k)
            if "height" in el:
                el["height"] = round(el["height"] * k)
    result["height"] = new_h


# ---------- all together ----------

# ---------- figures the source didn't have: the PDF's picture of them ----------

MD_IMAGE = re.compile(r"!\[[^\]]*\]\(([^)\s]+)\)")


def figure_regions(fpage, scale):
    """Where the page has figures, in slide pixels: its pictures and the
    regions dense with drawing (plots, diagrams included as PDF / TikZ)."""
    from .pdf import dense_regions
    area = fpage.rect.width * fpage.rect.height
    out = []
    for im in fpage.get_image_info():
        x0, y0, x1, y1 = im["bbox"]
        if 0.01 * area < (x1 - x0) * (y1 - y0) < 0.8 * area:
            out.append((x0, y0, x1, y1))
    try:
        for r in dense_regions(fpage.get_drawings(), fpage):
            if (r[2] - r[0]) * (r[3] - r[1]) > 0.01 * area and not any(_overlap(r, o) > 0.5 for o in out):
                out.append(tuple(r))
    except Exception:
        pass
    return [tuple(v * scale for v in r) for r in out]


def _overlap(a, b):
    """Share of the smaller box covered by the other."""
    w = min(a[2], b[2]) - max(a[0], b[0])
    h = min(a[3], b[3]) - max(a[1], b[1])
    if w <= 0 or h <= 0:
        return 0.0
    small = min((a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1])) or 1
    return w * h / small


def _box(el):
    return (el.get("x", 0), el.get("y", 0), el.get("x", 0) + el.get("width", 0), el.get("y", 0) + el.get("height", 0))


def save_region(fpage, box, scale, folder, rel):
    """The region (slide pixels) of the PDF page as a PNG at `rel` in the project."""
    import pymupdf as fz
    clip = fz.Rect(*(v / scale for v in box)) & fpage.rect
    pix = fpage.get_pixmap(matrix=fz.Matrix(2 * scale, 2 * scale), clip=clip, alpha=False)
    dest = os.path.join(folder, rel)
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    pix.save(dest)


def fill_missing(elements, fpage, scale, folder):
    """Figures not found in the source (placeholders with `missing`), and
    Markdown images of columns whose files are missing: taken from the
    page, where it shows a figure nobody else uses. Returns the names filled."""
    if not folder:
        return []
    regions = figure_regions(fpage, scale)
    taken = [_box(el) for el in elements if el.get("type") == "figure" and not el.get("missing")]
    free = [r for r in regions if not any(_overlap(r, t) > 0.5 for t in taken)]
    filled = []
    # placeholders: the free region nearest to where the converter put them
    for el in sorted((e for e in elements if e.get("type") == "figure" and e.get("missing")), key=lambda e: (e["y"], e["x"])):
        if not free:
            break
        cx, cy = el["x"] + el["width"] / 2, el["y"] + el["height"] / 2
        best = min(free, key=lambda r: abs((r[0] + r[2]) / 2 - cx) + abs((r[1] + r[3]) / 2 - cy))
        free.remove(best)
        save_region(fpage, best, scale, folder, el["filePath"])
        el["x"], el["y"] = round(best[0]), round(best[1])
        el["width"], el["height"] = round(best[2] - best[0]), round(best[3] - best[1])
        filled.append(el.pop("missing"))
    # columns of images (a row of plots) whose files are missing: a row of as many regions
    for el in elements:
        if el.get("type") != "columns":
            continue
        rels = [r for c in el.get("columns") or [] for r in MD_IMAGE.findall(c.get("content") or "")]
        absent = [r for r in rels if not os.path.isfile(os.path.join(folder, r))]
        if not absent:
            continue
        for a in list(free):
            row = sorted((r for r in free if abs(r[1] - a[1]) < 0.3 * (a[3] - a[1])), key=lambda r: r[0])
            if len(row) == len(rels):
                for rel, r in zip(rels, row):
                    if rel in absent:
                        save_region(fpage, r, scale, folder, rel)
                        filled.append(rel)
                x0, y0 = min(r[0] for r in row), min(r[1] for r in row)
                x1, y1 = max(r[2] for r in row), max(r[3] for r in row)
                el["x"], el["y"], el["width"], el["height"] = round(x0), round(y0), round(x1 - x0), round(y1 - y0)
                for r in row:
                    free.remove(r)
                break
    return filled


def mark_elements(mark, rects):
    """A Slidev v-mark as GluonSlides elements around the words' boxes (slide pixels):
    an underline, a circle (an ellipse round them), a box, a highlight behind them,
    a line through them, or two crossing lines; at the mark's click."""
    x0, y0, x1, y1 = _union(rects)
    w, h = x1 - x0, y1 - y0
    colour, kind = mark["colour"], mark["kind"]
    extra = {"step": mark["step"]} if mark.get("step", 1) > 1 else {}
    extra["name"] = f"Mark ({kind})"
    stroke = max(2.0, round(h * 0.08, 1))
    if kind == "circle":
        return [model.shape(x0 - 0.12 * w, y0 - 0.35 * h, 1.24 * w, 1.7 * h, border=colour, border_w=stroke, kind="ellipse", **extra)]
    if kind in ("box", "square", "bracket"):
        pad = 0.18 * h
        return [model.shape(x0 - pad, y0 - pad, w + 2 * pad, h + 2 * pad, border=colour, border_w=stroke, **extra)]
    if kind == "highlight":
        return [model.shape(x0 - 2, y0, w + 4, h, fill=colour, opacity=0.4, **extra)]  # (one transparency, not two)
    if kind == "strike-through":
        return [model.path([(x0, (y0 + y1) / 2), (x1, (y0 + y1) / 2)], stroke=colour, width=stroke, **extra)]
    if kind == "crossed-off":
        return [model.path([(x0, y0), (x1, y1)], stroke=colour, width=stroke, **extra),
                model.path([(x0, y1), (x1, y0)], stroke=colour, width=stroke, **extra)]
    return [model.path([(x0, y1 + 0.08 * h), (x1, y1 + 0.08 * h)], stroke=colour, width=stroke, **extra)]  # underline


def draw_marks(slide, fpage, scale):
    """The slide's v-marks (slidev.py take_marks) drawn where `fpage` has their words; returns how many."""
    n = 0
    for mark in slide.pop("marks", None) or []:
        found = []
        try:
            found = fpage.search_for(mark["text"])
        except Exception:
            pass
        if not found:
            continue
        # the first place the words are, all its lines (a mark across a line break)
        first = [found[0]]
        for r in found[1:]:
            if r.y0 - first[-1].y1 < 0.6 * (r.y1 - r.y0) and r.y0 >= first[-1].y0:
                first.append(r)
            else:
                break
        rects = [[r.x0 * scale, r.y0 * scale, r.x1 * scale, r.y1 * scale] for r in first]
        slide.setdefault("elements", []).extend(mark_elements(mark, rects))
        n += 1
    return n


def align_with_pdf(result, pdf_path, folder=None):
    fitz = extras.load_pymupdf()
    if fitz is None:
        return False
    slides = result.get("slides") or []
    doc = fitz.open(pdf_path)
    try:
        return _align(result, doc, pdf_path, folder, slides)
    finally:
        doc.close()


def _align(result, doc, pdf_path, folder, slides):
    if doc.page_count == 0 or doc.page_count < 0.6 * len(slides):
        return False
    rect = doc[0].rect
    if rect.width <= rect.height:
        return False  # a portrait page: an article / a figure, not slides
    W = result.get("width") or model.SLIDE_W
    scale = W / rect.width
    from . import progress
    name = pdf_path.replace("\\", "/").split("/")[-1]
    groups = frame_groups(doc)
    read = {}  # page index -> Page (every overlay page: content may disappear before the last)
    for n, i in enumerate(i for g in groups for i in g):
        progress.report(f"Reading {name}", n, doc.page_count)
        read[i] = Page(doc[i], scale)
    pages = [read[g[-1]] for g in groups]
    pairs = pair_slides([slide_words(s) for s in slides], [p.words for p in pages])
    worded = [s for s in slides if slide_words(s)]
    if not pairs or len(pairs) < 0.6 * len(worded):
        return False  # not this talk

    new_h = round(rect.height * scale)
    if abs(new_h - (result.get("height") or new_h)) > 0.02 * new_h:
        rescale_height(result, new_h)
    H = result["height"] if result.get("height") else new_h

    texts = figures = inked = marks = 0
    recovered = []
    for n, (si, pi, _score) in enumerate(pairs):
        progress.report(f"Placing things as in {name}", n, len(pairs))
        elements = slides[si].get("elements") or []
        before = {id(el): {k: el.get(k, 0) for k in ("x", "y", "width", "height")} for el in elements}
        # each element on the page of the last step it is shown at
        moved = {}
        for idx in sorted({page_for(el, groups[pi]) for el in elements}):
            subset = [el for el in elements if page_for(el, groups[pi]) == idx]
            moved.update(place_text(subset, read[idx], W, H))
            inked += mark_ink(subset, read[idx])  # then the editor fits what it draws onto the page's words
            inked += mark_math(subset, read[idx], H, shown_from=1 if len(groups[pi]) == 1 else 10 ** 6)
            figures += place_figures([el for el in subset if not el.get("missing")], read[idx])
            got = fill_missing(subset, doc[idx], scale, folder)
            recovered.extend(got)
            figures += len(got)
        texts += len(moved)
        for el in elements:  # placed figures are anchors too
            if el.get("type") == "figure" and (el["x"], el["y"]) != (before[id(el)]["x"], before[id(el)]["y"]):
                moved[id(el)] = (el["x"] - before[id(el)]["x"], el["y"] - before[id(el)]["y"])
        follow_text(elements, moved, before)  # boxes around moved text first
        follow_above(elements, moved, before)  # then formulas, rules, the rest
        marks += draw_marks(slides[si], doc[groups[pi][-1]], scale)

    paired = {si for si, _pi, _s in pairs}
    missing = [s.get("title") or f"slide {i + 1}" for i, s in enumerate(slides) if i not in paired and slide_words(s)]
    result["groundTruth"] = {"pdf": name, "slides": len(pairs), "texts": texts, "figures": figures, "recovered": len(recovered), "inked": inked, "marks": marks}
    if recovered:
        # "not found" no more: say where they came from instead
        names = {r.split("/")[-1].rsplit(".", 1)[0] for r in recovered}
        result["warnings"] = [w for w in result.get("warnings", [])
                              if not (re.match(r"^(Figure|Image) not found: ", w) and w.split(": ", 1)[1].replace("\\", "/").split("/")[-1].rsplit(".", 1)[0] in names)]
        result["warnings"].append(f"{len(recovered)} figure{'s' if len(recovered) > 1 else ''} not in the source taken from {name} "
                                  f"(pictures of them at twice the slide's resolution): {', '.join(sorted(set(r.split('/')[-1] for r in recovered))[:6])}")
    if missing:
        shown = ", ".join(f"“{t}”" for t in missing[:5]) + (" …" if len(missing) > 5 else "")
        result.setdefault("warnings", []).append(
            f"Not found in {name} (layout as converted): {shown}")
    return True
