"""Keynote (.key) to a GluonSlides project.

A .key file (Keynote 6 and later) is a zip: Index/*.iwa hold the document
as Apple's protobuf objects, each chunk Snappy-compressed; Data/ holds the
pictures (a picture's data id is the number at the end of its file name:
Data/plot-16077.jpg). There is no published schema: the fields used here
were read from documents (they match keynote-parser's .proto files):

  Document.iwa   KN.ShowArchive (type 2): 3 the slide tree (2: slide nodes,
                 in order), 4 the slide size
                 KN.SlideNodeArchive (type 4): 2 the slide, 4 skipped
  Slide-*.iwa    KN.SlideArchive (type 5): 7 its objects (in drawing order),
                 5 / 6 the title / body placeholders, 17 its template slide,
                 27 its notes
                 TSWP.ShapeInfoArchive (2011) and KN.PlaceholderArchive (7):
                 a text box: 1.1 its geometry, 2 its text
                 TSD.ImageArchive (3005): a picture: 11 its data id, 5 its
                 mask (the part shown), 100 an equation's LaTeX source
                 TSD.ShapeArchive (3004): a shape; TSD.GroupArchive (3008)
                 TSWP.StorageArchive (2001): 3 the text, 5 paragraph styles,
                 8 character styles (runs from a character on)
  DocumentStylesheet.iwa  the styles (2021 character, 2022 paragraph):
                 11 character properties (1 bold, 2 italic, 3 size, 5 font,
                 7 colour), 12 paragraph properties (1 alignment), 1.3 the
                 parent style

A geometry (TSD.GeometryArchive): 1 position, 2 size, 3 flags (0: the box
grows with its text, 1: fixed width, 3: fixed size), 4 angle.

What comes over: slides in order, text boxes (with bold, italic, colours
and size), equations (as LaTeX math), pictures (cropped as their mask
shows), shapes, groups, templates (as masters: logos, backgrounds) and
speaker notes. Builds, transitions, charts and tables are left out (a
warning says so).
"""

import io
import os
import re
import struct
import zipfile

from . import model

# ---------- the file: Snappy chunks of protobuf objects ----------


def _snappy(buf):
    pos, shift, size = 0, 0, 0
    while True:
        b = buf[pos]
        pos += 1
        size |= (b & 0x7F) << shift
        if b < 0x80:
            break
        shift += 7
    out = bytearray()
    while pos < len(buf):
        tag = buf[pos]
        pos += 1
        kind = tag & 3
        if kind == 0:
            n = tag >> 2
            if n >= 60:
                nb = n - 59
                n = int.from_bytes(buf[pos:pos + nb], "little")
                pos += nb
            n += 1
            out += buf[pos:pos + n]
            pos += n
            continue
        if kind == 1:
            n = ((tag >> 2) & 7) + 4
            off = ((tag >> 5) << 8) | buf[pos]
            pos += 1
        elif kind == 2:
            n = (tag >> 2) + 1
            off = int.from_bytes(buf[pos:pos + 2], "little")
            pos += 2
        else:
            n = (tag >> 2) + 1
            off = int.from_bytes(buf[pos:pos + 4], "little")
            pos += 4
        if off <= 0 or off > len(out):
            raise ValueError("bad Snappy data")
        for _ in range(n):
            out.append(out[-off])
    return bytes(out)


def _iwa(data):
    pos, out = 0, bytearray()
    while pos < len(data):
        if data[pos] != 0:
            raise ValueError("not an IWA chunk")
        n = int.from_bytes(data[pos + 1:pos + 4], "little")
        pos += 4
        out += _snappy(data[pos:pos + n])
        pos += n
    return bytes(out)


def _varint(b, p):
    r, s = 0, 0
    while True:
        x = b[p]
        p += 1
        r |= (x & 0x7F) << s
        if x < 0x80:
            return r, p
        s += 7


def fields(b):
    """A protobuf message as [(field, wire type, value)] (no schema needed)."""
    p, out = 0, []
    while p < len(b):
        key, p = _varint(b, p)
        f, w = key >> 3, key & 7
        if w == 0:
            v, p = _varint(b, p)
        elif w == 1:
            v, p = b[p:p + 8], p + 8
        elif w == 2:
            n, p = _varint(b, p)
            v, p = b[p:p + n], p + n
        elif w == 5:
            v, p = b[p:p + 4], p + 4
        else:
            raise ValueError(f"wire type {w}")
        out.append((f, w, v))
    return out


def _objects(data):
    """{identifier: (type, payload)} of an .iwa file (an object's first message)."""
    b, p, res = _iwa(data), 0, {}
    while p < len(b):
        n, p = _varint(b, p)
        info = fields(b[p:p + n])
        p += n
        ident = next(v for f, w, v in info if f == 1)
        first = None
        for f, w, v in info:
            if f != 2:
                continue
            mi = fields(v)
            typ = next(x for ff, ww, x in mi if ff == 1)
            length = next(x for ff, ww, x in mi if ff == 3)
            if first is None:
                first = (typ, b[p:p + length])
            p += length
        if first:
            res[ident] = first
    return res


def get(b, *path):
    """The first value at field path (bytes of a message, an int, …), or None."""
    for f in path:
        if b is None or not isinstance(b, (bytes, bytearray)):
            return None
        try:
            hit = [v for ff, w, v in fields(b) if ff == f]
        except (ValueError, IndexError):
            return None
        if not hit:
            return None
        b = hit[0]
    return b


def all_of(b, f):
    try:
        return [v for ff, w, v in fields(b) if ff == f]
    except (ValueError, IndexError):
        return []


def ref(b):
    """The identifier a TSP.Reference holds."""
    v = get(b, 1) if isinstance(b, (bytes, bytearray)) else None
    return v if isinstance(v, int) else None


def f32(v, default=0.0):
    return struct.unpack("<f", v)[0] if isinstance(v, (bytes, bytearray)) and len(v) == 4 else default


def _hex(c):
    """A TSP.Color (3 r, 4 g, 5 b floats) as #rrggbb, or None."""
    if not isinstance(c, (bytes, bytearray)):
        return None
    r, g, b = (f32(get(c, k), 0.0) for k in (3, 4, 5))
    return "#%02x%02x%02x" % tuple(max(0, min(255, round(x * 255))) for x in (r, g, b))


# ---------- the converter ----------

class Converter:
    def __init__(self, path, folder):
        self.path = path
        self.folder = folder
        self.objs = {}
        self.warnings = []
        self.skipped = {}
        self.images = 0
        self.saved = {}       # data id -> figures/… path
        self.masters = {}     # template slide id -> master name

    # ----- reading -----

    def load(self):
        self.zip = zipfile.ZipFile(self.path)
        for name in self.zip.namelist():
            if name.endswith(".iwa"):
                try:
                    self.objs.update(_objects(self.zip.read(name)))
                except Exception:
                    self.warnings.append(f"Part of the file could not be read ({os.path.basename(name)}).")
        self.data_files = {}
        for name in self.zip.namelist():
            m = re.match(r"^Data/(.+)-(\d+)\.(\w+)$", name)
            if m:
                self.data_files[int(m.group(2))] = name

    def obj(self, ident):
        return self.objs.get(ident, (None, None))

    # ----- styles -----

    def _style_props(self, sid, key, seen=None):
        """Properties `key` (11 character, 12 paragraph) of a style, its parents' filling in: {field: value}."""
        seen = seen or set()
        if sid is None or sid in seen:
            return {}
        seen.add(sid)
        typ, p = self.obj(sid)
        if p is None:
            return {}
        parent = ref(get(p, 1, 3))
        props = dict(self._style_props(parent, key, seen))
        own = get(p, key)
        if isinstance(own, (bytes, bytearray)):
            for f, w, v in fields(own):
                props[f] = v
        return props

    def char_props(self, para_style, char_style):
        props = self._style_props(para_style, 11)
        props.update(self._style_props(char_style, 11))
        return props

    # ----- text -----

    @staticmethod
    def _table(b):
        """An attribute table (entries 1: from character, 2: object): [(start, id)], sorted."""
        out = []
        for e in all_of(b, 1):
            start = get(e, 1) or 0
            out.append((start if isinstance(start, int) else 0, ref(get(e, 2))))
        return sorted(out, key=lambda t: t[0])

    @staticmethod
    def _at(table, i):
        cur = None
        for start, v in table:
            if start <= i:
                cur = v
            else:
                break
        return cur

    def storage(self, sid):
        """A text: (markdown content, font size, colour, alignment, lines, longest line)."""
        typ, p = self.obj(sid)
        if p is None or typ != 2001:
            return None
        raw = b"".join(v for v in all_of(p, 3) if isinstance(v, (bytes, bytearray))).decode("utf8", "replace")
        # paragraphs end at \n; \u2028 is a line break inside one (same length: the indices stay)
        starts = [0] + [i + 1 for i, ch in enumerate(raw) if ch == "\n"]
        text = raw.replace("\u2028", "\n")
        if not text.strip():
            return None
        paras = self._table(get(p, 5) or b"")
        chars = self._table(get(p, 8) or b"")
        lists = self._table(get(p, 7) or b"")
        # drawings anchored in the text (an object-replacement character each): equations become math there
        anchored = dict(self._table(get(p, 9) or b""))
        inline = {}
        for i, ch in enumerate(text):
            if ch != "\ufffc" or i not in anchored:
                continue
            at, ap = self.obj(anchored[i])
            dt, dp = self.obj(ref(get(ap, 1))) if ap is not None and at == 2003 else (None, None)
            latex = self.equation_latex(dp) if dp is not None and dt == 3005 else None
            if latex is None:
                continue
            _, _, ew, eh, _, _ = self.geometry(get(dp, 1))
            line_start = text.rfind("\n", 0, i) + 1
            line_end = text.find("\n", i)
            line = text[line_start:line_end if line_end >= 0 else len(text)]
            alone = line.replace("\ufffc", "", 1).strip() == "" and line.count("\ufffc") == 1
            inline[i] = (f"$$\n{latex}\n$$" if alone else f"${latex}$", ew, eh)
        if not text.replace("\ufffc", "").strip() and not inline:
            return None  # nothing but drawings that aren't equations
        # a bullet (or a number) at the start of each listed paragraph
        bullets, numbers = {}, {}
        for a in starts:
            if a >= len(raw) or raw[a] == "\n":
                continue
            label = self.list_label(self._at(lists, a), numbers)
            if label:
                bullets[a] = label
        # runs of characters with the same look
        runs = []
        bounds = sorted({0, len(text), *[s for s, _ in paras if s < len(text)], *[s for s, _ in chars if s < len(text)],
                         *[a for a in bullets if a < len(text)], *inline, *[a + 1 for a in inline]})
        for a, b in zip(bounds, bounds[1:]):
            props = self.char_props(self._at(paras, a), self._at(chars, a))
            runs.append((a, text[a:b], props))
        # the box's font size and colour: those of most characters
        sizes, colours = {}, {}
        for _, t, props in runs:
            n = len(t.strip())
            if not n:
                continue
            size = round(f32(props.get(3), 0) or 0)
            if size:
                sizes[size] = sizes.get(size, 0) + n
            c = _hex(props.get(7))
            if c:
                colours[c] = colours.get(c, 0) + n
        size = max(sizes, key=sizes.get) if sizes else 32
        colour = max(colours, key=colours.get) if colours else "#000000"
        align = {0: "left", 1: "right", 2: "center", 3: "left", 4: "left"}.get(
            self._style_props(self._at(paras, 0), 12).get(1, 0) if paras else 0, "left")
        out = []
        for a, t, props in runs:
            if a in inline:
                out.append(inline[a][0])
                continue
            if a in bullets:
                lead = len(t) - len(t.lstrip(" \t"))
                out.append(t[:lead] + bullets[a] + " ")
                t = t[lead:]
            out.append(self._styled(t, props, colour))
        content = "".join(out).replace("\ufffc", "")
        # a paragraph's leading spaces and tabs (typed to indent it): gone, but a list item's (its level)
        content = "\n".join(l if re.match(r"\s*([-*+]|\d+\.)\s", l) else l.lstrip(" \t") for l in content.split("\n"))
        content = re.sub(r"\n{3,}", "\n\n", content).strip("\n")
        # how big the text is: per line, its characters and its equations (their own sizes)
        widths, height, pos = [], 0.0, 0
        for line in text.split("\n"):
            eqs = [inline[pos + k] for k, ch in enumerate(line) if ch == "\ufffc" and pos + k in inline]
            chars_ = len(line.replace("\ufffc", ""))
            widths.append(chars_ + sum(e[1] for e in eqs) / (size * 0.55))
            height += max([size * 1.3] + [e[2] * 1.15 for e in eqs])
            pos += len(line) + 1
        longest = max(widths) if widths else 0
        lines_equiv = height / (size * 1.3)
        return content, size, colour, align, lines_equiv, longest + (2 if bullets else 0)

    @staticmethod
    def equation_latex(dp):
        """An equation's LaTeX (TSD.ImageArchive field 100), made for KaTeX: align as aligned,
        \\bold as \\mathbf, xcolor's named colours (OliveGreen…) as their values. None if not one."""
        latex = get(dp, 100)
        if not isinstance(latex, (bytes, bytearray)) or not latex.strip():
            return None
        src = latex.decode("utf8", "replace").strip()
        src = re.sub(r"\\begin\{(align\*?|equation\*?|eqnarray\*?|gather\*?)\}", r"\\begin{aligned}", src)
        src = re.sub(r"\\end\{(align\*?|equation\*?|eqnarray\*?|gather\*?)\}", r"\\end{aligned}", src)
        src = src.replace("\\bold{", "\\mathbf{")

        def colour(m):
            name = m.group(2)
            hexv = model.NAMED.get(name) or model.NAMED.get(name.lower())
            return f"{m.group(1)}{{#{hexv}}}" if hexv else m.group(0)
        src = re.sub(r"(\\color|\\textcolor)\{([A-Za-z]+)\}", colour, src)
        return re.sub(r"\n\s*\n+", "\n", src)

    def list_label(self, lid, numbers):
        """A paragraph's bullet: its list style's at level 0 (2: a character, 3: a number), or ''."""
        typ, p = self.obj(lid)
        if p is None or typ != 2023:
            return ""
        kinds = [v for v in all_of(p, 11) if isinstance(v, int)]
        kind = kinds[0] if kinds else 0
        if kind == 2:
            chars = [v for v in all_of(p, 16) if isinstance(v, (bytes, bytearray))]
            ch = chars[0].decode("utf8", "replace").strip() if chars else ""
            return model.md_escape(ch or "•")
        if kind == 3:
            numbers[lid] = numbers.get(lid, 0) + 1
            return f"{numbers[lid]}."
        return ""

    @staticmethod
    def _styled(t, props, base_colour):
        """A run as Markdown: **bold**, *italic*, \\textcolor{#…}{…}, line by line (marks can't span lines)."""
        bold = props.get(1) == 1
        italic = props.get(2) == 1
        colour = _hex(props.get(7))
        out = []
        for k, line in enumerate(t.split("\n")):
            if k:
                out.append("\n")
            if not line.strip():
                out.append(line)
                continue
            lead = line[:len(line) - len(line.lstrip())]
            trail = line[len(line.rstrip()):]
            core = model.md_escape(line.strip())
            if bold and italic:
                core = f"***{core}***"
            elif bold:
                core = f"**{core}**"
            elif italic:
                core = f"*{core}*"
            if colour and colour != base_colour:
                core = model.coloured(core, colour)
            out.append(lead + core + trail)
        return "".join(out)

    # ----- geometry -----

    @staticmethod
    def geometry(drawable):
        g = get(drawable, 1)
        pos, size = get(g, 1), get(g, 2)
        x, y = f32(get(pos, 1)), f32(get(pos, 2))
        w, h = f32(get(size, 1)), f32(get(size, 2))
        flags = get(g, 3) or 0
        angle = f32(get(g, 4))
        return x, y, w, h, flags if isinstance(flags, int) else 0, angle

    # ----- objects -----

    def drawable(self, ident, out, dx=0.0, dy=0.0, in_template=False):
        typ, p = self.obj(ident)
        if p is None:
            return
        if typ == 7 and in_template:
            return  # a template's placeholder (its sample text): the slides have their own
        if typ in (2011, 7):
            info = get(p, 1) if typ == 7 else p
            self.text_box(info, out, dx, dy, placeholder=typ == 7)
        elif typ == 3005:
            self.picture(p, out, dx, dy)
        elif typ == 3004:
            self.shape(p, out, dx, dy)
        elif typ == 3008:
            gx, gy, *_ = self.geometry(get(p, 1))
            for child in all_of(p, 2):
                self.drawable(ref(child), out, dx + gx, dy + gy, in_template)
        else:
            self.skipped[typ] = self.skipped.get(typ, 0) + 1

    def text_box(self, info, out, dx, dy, placeholder=False):
        shape = get(info, 1)
        drawable = get(shape, 1)
        x, y, w, h, flags, angle = self.geometry(drawable)
        # the shape under the text (a filled or outlined box, a circle…), if it shows
        drawn = self.shape(shape, out, dx, dy)
        st = self.storage(ref(get(info, 2)))
        if not st:
            return
        content, size, colour, align, lines, longest = st
        if re.fullmatch(r"\$\$\n[\s\S]*\n\$\$", content.strip()):
            size = max(10, round(size * 0.75))  # only an equation: KaTeX draws math larger than Keynote
        if flags in (0, 2) or w < 2:   # grows with its text: about its size
            w = max(w, longest * size * 0.55 + size)
        if flags in (0, 1) or h < 2:
            h = max(h, lines * size * 1.3 + size * 0.3)
        extra = {}
        if angle:
            extra["rotate"] = round(-angle, 1)
        out.append(model.text(x + dx, y + dy, w, h, content, size, colour, align=align,
                              valign="center" if drawn else "top", **extra))

    def picture(self, p, out, dx, dy):
        x, y, w, h, flags, angle = self.geometry(get(p, 1))
        extra = {"rotate": round(-angle, 1)} if angle else {}
        src = self.equation_latex(p)
        if src is not None:
            # an equation on its own: its LaTeX, as math (sized from its picture)
            n = max(1, src.count("\\\\") + 1)
            size = max(14, min(72, h / (n * 1.6)))
            out.append(model.text(x + dx, y + dy, max(w, 40), max(h, 30), f"$$\n{src}\n$$", size, "#000000", align="center",
                                  valign="center", **extra))
            return
        data_id = ref(get(p, 11)) or ref(get(p, 12))
        rel = self.save_data(data_id)
        if not rel:
            self.warnings.append("A picture's file is missing from the Keynote document.")
            return
        mask = ref(get(p, 5))
        mt, mp = self.obj(mask)
        if mp is not None and mt == 3006:
            mx, my, mw, mh, *_ = self.geometry(get(mp, 1))
            if mw > 1 and mh > 1 and w > 1 and h > 1 and (mx > 0.5 or my > 0.5 or mw < w - 0.5 or mh < h - 0.5):
                crop = (max(0.0, mx / w), max(0.0, my / h), max(0.0, (w - mx - mw) / w), max(0.0, (h - my - mh) / h))
                cropped = self.crop(rel, crop)
                if cropped:
                    rel = cropped
                    x, y, w, h = x + max(0.0, mx), y + max(0.0, my), min(mw, w), min(mh, h)
        out.append(model.figure(x + dx, y + dy, w, h, rel, **extra))

    def look(self, shape):
        """A shape's fill, outline (colour, width) and opacity from its style (TSD.ShapeStylePropertiesArchive):
        1 fill (1 a colour), 2 stroke (1 colour, 2 width, 6 pattern: 2 none), 3 opacity."""
        st, sp = self.obj(ref(get(shape, 2)))
        props = get(sp, 1, 11) if sp is not None else None
        if not isinstance(props, (bytes, bytearray)):
            return None, None, 0.0, 1.0
        fill = _hex(get(props, 1, 1))
        stroke, width = None, 0.0
        sk = get(props, 2)
        if isinstance(sk, (bytes, bytearray)):
            pattern = get(sk, 6, 1)
            width = f32(get(sk, 2), 0.0)
            if pattern != 2 and width > 0:
                stroke = _hex(get(sk, 1))
        op = get(props, 3)
        opacity = f32(op, 1.0) if op is not None else 1.0
        return fill, stroke, width if stroke else 0.0, opacity

    @staticmethod
    def outline(shape):
        """The shape's outline (TSD.PathSourceArchive, field 3): ('round', radius fraction) for a
        rounded rectangle, ('ellipse',), ('path', [segments], natural w, h, closed) or ('rect',)."""
        src = get(shape, 3)
        if not isinstance(src, (bytes, bytearray)):
            return ("rect",)
        scalar = get(src, 4)
        if isinstance(scalar, (bytes, bytearray)):
            kind, r = get(scalar, 1) or 0, f32(get(scalar, 2), 0.0)
            nat = get(scalar, 3)
            nw = f32(get(nat, 1), 0.0) if nat else 0.0
            return ("round", r, nw) if kind == 0 and r > 0 else ("rect",)
        bez = get(src, 5)
        if isinstance(bez, (bytes, bytearray)):
            segs = []
            for e in all_of(get(bez, 3) or b"", 1):
                t = get(e, 1) or 0
                pts = [(f32(get(q, 1)), f32(get(q, 2))) for q in all_of(e, 2)]
                segs.append((t, pts))
            if not segs:
                return ("rect",)
            kinds = [t for t, _ in segs]
            closed = 5 in kinds
            curves = [t for t in kinds if t == 4]
            lines = [t for t in kinds if t == 2]
            if closed and len(curves) == 4 and not lines:
                return ("ellipse",)
            if closed and len(lines) == 4 and not curves and len(segs) <= 6:
                return ("rect",)
            return ("path", segs, closed)
        return ("rect",)

    @staticmethod
    def trace(segs, x, y, w, h):
        """A Bézier outline fitted to the box: (points, curve). Exact: with curves, the points are
        start + (control, control, end) per segment ("bezier"; a line is a curve with its controls
        at its ends); without, a polyline. The box is the outline's own extent (curves sampled)."""
        segments, cur, start = [], None, None
        has_curve = any(t == 4 for t, _ in segs)
        for t, q in segs:
            if t == 1 and q:
                if cur is not None and has_curve:
                    segments.append(("L", cur, q[-1]))  # the next part: joined by a line
                cur = start = q[-1]
            elif t == 2 and q and cur is not None:
                segments.append(("L", cur, q[-1]))
                cur = q[-1]
            elif t == 4 and len(q) >= 3 and cur is not None:
                segments.append(("C", cur, q[-3], q[-2], q[-1]))
                cur = q[-1]
            elif t == 5 and cur is not None and start is not None and cur != start:
                segments.append(("L", cur, start))
                cur = start
        if not segments:
            return None, None
        # the extent of what is drawn (curves sampled, not their control points)
        drawn = [segments[0][1]]
        for sg in segments:
            if sg[0] == "L":
                drawn.append(sg[2])
            else:
                p0, c1, c2, p3 = sg[1:]
                for k in range(1, 9):
                    u = k / 8
                    a, b, c, d = (1 - u) ** 3, 3 * u * (1 - u) ** 2, 3 * u * u * (1 - u), u ** 3
                    drawn.append((a * p0[0] + b * c1[0] + c * c2[0] + d * p3[0], a * p0[1] + b * c1[1] + c * c2[1] + d * p3[1]))
        xs, ys = [p[0] for p in drawn], [p[1] for p in drawn]
        x0, y0 = min(xs), min(ys)
        sx = w / ((max(xs) - x0) or 1)
        sy = h / ((max(ys) - y0) or 1)
        fit = lambda pt: (x + (pt[0] - x0) * sx, y + (pt[1] - y0) * sy)
        if not has_curve:
            pts = [fit(segments[0][1])] + [fit(sg[2]) for sg in segments]
            return pts, "straight"
        pts = [fit(segments[0][1])]
        for sg in segments:
            if sg[0] == "L":
                pts += [fit(sg[1]), fit(sg[2]), fit(sg[2])]
            else:
                pts += [fit(sg[2]), fit(sg[3]), fit(sg[4])]
        return pts, "bezier"

    def shape(self, shape, out, dx, dy):
        """A shape (TSD.ShapeArchive) as an element, if it shows (a fill or an outline). True if drawn."""
        x, y, w, h, flags, angle = self.geometry(get(shape, 1))
        fill, stroke, width, opacity = self.look(shape)
        if not fill and not stroke:
            return False
        extra = {}
        if angle:
            extra["rotate"] = round(-angle, 1)
        if opacity < 0.99:
            extra["opacity"] = round(opacity, 2)
        form = self.outline(shape)
        if form[0] == "path":
            pts, curve = self.trace(form[1], x + dx, y + dy, max(w, 1), max(h, 1))
            if not pts or len(pts) < 2:
                return False
            out.append(model.path(pts, stroke=stroke or "none", width=width or 0, closed=form[2] and bool(fill),
                                  fill=fill or "none", curve=curve, **extra))
            return True
        if w < 2 or h < 2:
            return False
        kind = "ellipse" if form[0] == "ellipse" else "rect"
        radius = 0
        if form[0] == "round":
            radius = form[1] * (w / form[2]) if form[2] else form[1]
        out.append(model.shape(x + dx, y + dy, w, h, fill=fill or "transparent", border=stroke or "transparent",
                               border_w=width, kind=kind, radius=min(radius, min(w, h) / 2), **extra))
        return True

    # ----- files -----

    def save_data(self, data_id):
        if data_id in self.saved:
            return self.saved[data_id]
        name = self.data_files.get(data_id)
        if not name:
            return None
        base = re.sub(r"-\d+(\.\w+)$", r"\1", os.path.basename(name))
        base = re.sub(r"[^\w.\- ]+", "_", base).strip() or f"image-{data_id}.png"
        rel = f"figures/{base}"
        n = 1
        while os.path.exists(os.path.join(self.folder, rel)):
            stem, ext = os.path.splitext(base)
            rel = f"figures/{stem}_{n}{ext}"
            n += 1
        dest = os.path.join(self.folder, rel)
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        with open(dest, "wb") as f:
            f.write(self.zip.read(name))
        self.saved[data_id] = rel
        self.images += 1
        return rel

    def crop(self, rel, crop):
        """The part of a picture its mask shows, as a new file (None: kept whole)."""
        try:
            from PIL import Image
            src = os.path.join(self.folder, rel)
            with Image.open(src) as im:
                W, H = im.size
                box = (round(crop[0] * W), round(crop[1] * H), round(W - crop[2] * W), round(H - crop[3] * H))
                if box[2] - box[0] < 2 or box[3] - box[1] < 2:
                    return None
                stem = os.path.splitext(rel)[0]
                out = f"{stem}-cropped.png"
                k = 1
                while os.path.exists(os.path.join(self.folder, out)):
                    out = f"{stem}-cropped-{k}.png"
                    k += 1
                im.crop(box).save(os.path.join(self.folder, out), format="PNG")
                return out
        except Exception:
            return None

    # ----- slides -----

    def slide_elements(self, sp, in_template=False):
        """Its objects, in drawing order: what it draws (42) when listed, else what it owns (7); placeholders apart."""
        drawn = [ref(d) for d in all_of(sp, 42)] or [ref(d) for d in all_of(sp, 7)]
        placeholders = {ref(get(sp, f)) for f in (5, 6, 20)}
        out = []
        for d in drawn:
            if d in placeholders:
                continue
            self.drawable(d, out, in_template=in_template)
        return out

    @staticmethod
    def plain(content):
        """A text's first line as plain words (a slide title): no math, no marks."""
        t = re.sub(r"\$\$[\s\S]*?\$\$|\$[^$\n]*\$", " ", content)
        t = re.sub(r"\\textcolor\{[^}]*\}", "", t)
        t = re.sub(r"[*{}\\]", "", t)
        line = next((l for l in t.split("\n") if l.strip()), "")
        return re.sub(r"\s+", " ", line).strip()[:80]

    def placeholder_text(self, pid):
        typ, p = self.obj(pid)
        if p is None or typ != 7:
            return None
        info = get(p, 1)
        st = self.storage(ref(get(info, 2)))
        return (info, st) if st else None

    def master_for(self, template_id):
        if template_id is None:
            return None
        if template_id in self.masters:
            return self.masters[template_id]["name"]
        typ, tp = self.obj(template_id)
        if tp is None:
            return None
        elements = self.slide_elements(tp, in_template=True)
        if not elements:
            self.masters[template_id] = {"name": None}
            return None
        name = f"Keynote {len([m for m in self.masters.values() if m.get('name')]) + 1}"
        self.masters[template_id] = {"name": name, "elements": elements}
        return name

    def notes(self, sp):
        nid = ref(get(sp, 27))
        typ, np_ = self.obj(nid)
        if np_ is None:
            return ""
        st = self.storage(ref(get(np_, 1)))
        return st[0] if st else ""

    def convert(self):
        self.load()
        show = next((p for typ, p in self.objs.values() if typ == 2 and get(p, 4) is not None and get(p, 3) is not None), None)
        if show is None:
            raise ValueError("This is not a Keynote document (or a very old one: open it in Keynote and save it again).")
        W = f32(get(show, 4, 1), 1920.0) or 1920.0
        H = f32(get(show, 4, 2), 1080.0) or 1080.0
        slides = []
        for node in all_of(get(show, 3), 2):
            nt, np_ = self.obj(ref(node))
            if np_ is None or nt != 4:
                continue
            if get(np_, 4) == 1:  # skipped in the slide show
                continue
            st, sp = self.obj(ref(get(np_, 2)))
            if sp is None or st != 5:
                continue
            elements = []
            title = ""
            # what the slide draws (field 42, in order): a placeholder not in it is hidden (Title / Body unticked)
            drawn = {ref(d) for d in all_of(sp, 42)}
            for field in (5, 6):  # title and body placeholders, when shown and holding text
                pid = ref(get(sp, field))
                if drawn and pid not in drawn:
                    continue
                ph = self.placeholder_text(pid)
                if ph:
                    before = len(elements)
                    self.text_box(ph[0], elements, 0, 0, placeholder=True)
                    if field == 5 and len(elements) > before:
                        title = self.plain(ph[1][0])
            elements.extend(self.slide_elements(sp))
            if not title:
                # the largest text in the top third (not an equation, not a lone number)
                tops = [e for e in elements if e.get("type") == "text" and not e["content"].startswith("$$")
                        and e["y"] < H / 3 and len(re.sub(r"[^A-Za-z]", "", e["content"])) > 2]
                if tops:
                    big = max(e["fontSize"] for e in tops)
                    best = min((e for e in tops if e["fontSize"] >= 0.8 * big), key=lambda e: e["y"])  # the highest of the largest
                    title = self.plain(best["content"])
            slide = {"title": title or f"Slide {len(slides) + 1}", "elements": elements}
            master = self.master_for(ref(get(sp, 17)))
            slide["master"] = master or "none"
            notes = self.notes(sp)
            if notes:
                slide["notes"] = notes
            slides.append(slide)
        if self.skipped:
            n = sum(self.skipped.values())
            self.warnings.append(f"{n} object{'s' if n > 1 else ''} (charts, tables, videos, lines…) could not be converted and were left out.")
        self.warnings.append("Builds and transitions are not converted: add steps in GluonSlides (Appears at step).")
        props_title = os.path.splitext(os.path.basename(self.path))[0]
        return {
            "title": props_title, "width": round(W), "height": round(H),
            "slides": slides,
            "masters": [{"name": m["name"], "elements": m["elements"]} for m in self.masters.values() if m.get("name")],
            "warnings": self.warnings,
        }


def import_keynote(path, folder):
    """A Keynote .key file (or a .key package folder holding Index/) into `folder`."""
    if os.path.isdir(path):
        raise ValueError("This Keynote document is a package folder: open it in Keynote and save it as a single file (File → Save As).")
    return Converter(path, folder).convert()
