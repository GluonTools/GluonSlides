"""PowerPoint (.pptx) -> slides.

  text boxes, placeholders   text boxes (paragraphs, bullets and numbering,
                             bold / italic / underline, colour, size, font,
                             alignment, links)
  pictures                   figures (saved into figures/)
  rectangles, rounded, ovals shapes (fill, outline); their text on top
  lines, connectors          lines (arrowheads)
  tables                     Markdown tables
  groups                     their contents, placed through the group
  layout / master shapes     master slides (one per layout used)
  backgrounds (solid)        a full-slide rectangle at the back
  notes, sections            notes, sections
  click animations           build steps
Freeforms and curved / elbow connectors become exact SVG pictures
(pptx_draw.py); cropped pictures are cropped. Charts and SmartArt are
not converted (a placeholder
box, and a warning).
"""

import os
import re

from pptx import Presentation
from pptx.enum.dml import MSO_COLOR_TYPE, MSO_FILL
from pptx.enum.shapes import MSO_AUTO_SHAPE_TYPE, MSO_SHAPE_TYPE, PP_PLACEHOLDER
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.opc.constants import RELATIONSHIP_TYPE as RT

from . import model
from . import pptx_draw

NS = {"a": "http://schemas.openxmlformats.org/drawingml/2006/main",
      "p": "http://schemas.openxmlformats.org/presentationml/2006/main",
      "p14": "http://schemas.microsoft.com/office/powerpoint/2010/main"}

THEME_KEYS = {"TEXT_1": "dk1", "BACKGROUND_1": "lt1", "TEXT_2": "dk2", "BACKGROUND_2": "lt2", "DARK_1": "dk1",
              "LIGHT_1": "lt1", "DARK_2": "dk2", "LIGHT_2": "lt2", "HYPERLINK": "hlink",
              **{f"ACCENT_{n}": f"accent{n}" for n in range(1, 7)}}

DEFAULT_PT = {PP_PLACEHOLDER.TITLE: 40, PP_PLACEHOLDER.CENTER_TITLE: 44, PP_PLACEHOLDER.SUBTITLE: 24,
              PP_PLACEHOLDER.BODY: 24, PP_PLACEHOLDER.OBJECT: 24}


class Converter:
    def __init__(self, path, folder):
        self.prs = Presentation(path)
        self.folder = folder
        self.warnings = []
        sw, sh = self.prs.slide_width, self.prs.slide_height
        ratio = sw / sh
        if abs(ratio - 16 / 9) < 0.02:
            self.W, self.H = 1920, 1080
        elif abs(ratio - 4 / 3) < 0.02:
            self.W, self.H = 1280, 960
        else:
            self.W, self.H = 1920, round(1920 / ratio)
        self.k = self.W / sw                     # px per EMU
        self.next_id = 10000                     # ids given here, for connectors to name their shapes
        self.shape_ids = {}                      # this slide: PowerPoint shape id -> element id
        self.links = []                          # this slide: (connector element, start (id, site), end (id, site))
        self.pt = self.W / (sw / 12700)          # px per point
        self.theme = self._theme_colours()
        self.images = 0

    # ---------- colours ----------

    def _theme_colours(self):
        out = {}
        try:
            master = self.prs.slide_masters[0]
            theme = master.part.part_related_by(RT.THEME)
            from lxml import etree
            root = etree.fromstring(theme.blob)
            scheme = root.find(".//a:clrScheme", NS)
            for child in scheme:
                name = etree.QName(child).localname
                srgb = child.find("a:srgbClr", NS)
                sysc = child.find("a:sysClr", NS)
                if srgb is not None:
                    out[name] = "#" + srgb.get("val").lower()
                elif sysc is not None and sysc.get("lastClr"):
                    out[name] = "#" + sysc.get("lastClr").lower()
        except Exception:
            pass
        return out

    def colour(self, color_format, default=None):
        try:
            if color_format.type == MSO_COLOR_TYPE.RGB:
                return "#" + str(color_format.rgb).lower()
            if color_format.type == MSO_COLOR_TYPE.SCHEME:
                key = THEME_KEYS.get(color_format.theme_color.name)
                return self.theme.get(key, default)
        except Exception:
            pass
        return default

    def style_colour(self, shape, ref):
        """The colour of the shape's theme style (<p:style><a:fillRef idx="1"><a:schemeClr val="accent1"/>):
        what a shape left at PowerPoint's default look is drawn with; None if none."""
        r = shape._element.find(f"p:style/a:{ref}", NS)
        if r is None or r.get("idx") in (None, "0"):
            return None
        scheme = r.find("a:schemeClr", NS)
        rgb = r.find("a:srgbClr", NS)
        if rgb is not None:
            return "#" + rgb.get("val").lower()
        if scheme is not None:
            v = scheme.get("val")
            return self.theme.get({"tx1": "dk1", "bg1": "lt1", "tx2": "dk2", "bg2": "lt2"}.get(v, v))
        return None

    def fill(self, shape):
        try:
            f = shape.fill
            if f.type == MSO_FILL.SOLID:
                return self.colour(f.fore_color, "#cccccc")
            if f.type == MSO_FILL.BACKGROUND:
                return "transparent"
            if f.type is None and shape._element.find("p:spPr/a:noFill", NS) is None:
                return self.style_colour(shape, "fillRef") or "transparent"  # the theme's default look
        except Exception:
            pass
        return "transparent"

    def line(self, shape):
        try:
            ln = shape.line
            if ln.fill.type == MSO_FILL.SOLID:
                return self.colour(ln.color, "#000000"), max(1.0, (ln.width or 12700) * self.k)
            if ln.fill.type is None and shape._element.find("p:spPr/a:ln/a:noFill", NS) is None:
                c = self.style_colour(shape, "lnRef")  # the theme's default outline
                if c:
                    return c, max(1.0, (ln.width or 12700) * self.k)
        except Exception:
            pass
        return "transparent", 0

    # ---------- text ----------

    def run_colour(self, run):
        try:
            f = run.font
            return self.colour(f.color) if f.color and f.color.type is not None else None
        except Exception:
            return None

    def run_md(self, run, base=None, box=None, before=""):
        """A run's words in Markdown; what it has of its own over the box
        (`box`: its colour and font) as .style … {…}: its colour, size
        (relative to the box's `base` pt, so the box can still be resized
        as a whole), font, underline. Bold and italic stay Markdown."""
        box = box or {}
        t = model.md_escape(run.text)
        if not t.strip():
            return t
        lead, core, trail = re.match(r"^(\s*)(.*?)(\s*)$", t, re.S).groups()
        f = run.font
        if f.bold:
            core = f"**{core}**"
        if f.italic:
            core = f"*{core}*"
        c = self.run_colour(run)
        colour = c if c and c != (box.get("colour") or "#000000") else None
        size = None
        try:
            if base and f.size and abs(f.size.pt - base) > 0.4:
                size = f.size.pt / base
        except Exception:
            pass
        family = f.name if f.name and box.get("family") and f.name != box.get("family") else None
        look = model.styled(core, {
            "fontColor": colour, "fontSize": f"{round(size * 100)}%" if size else None,
            "fontFamily": family, "underline": "yes" if f.underline else None,
        }, (before + lead)[-1:])
        if look:
            core = look
        else:  # joined to a word before it: as LaTeX and HTML, which may be anywhere
            if f.underline:
                core = f"<u>{core}</u>"
            if colour:
                core = model.coloured(model.escape_braces(core), colour)
            if size:
                core = f'<span style="font-size:{size:.2f}em">{core}</span>'
        try:
            if run.hyperlink and run.hyperlink.address:
                core = f"[{core}]({run.hyperlink.address})"
        except Exception:
            pass
        return lead + core + trail

    def text_of(self, tf, bulleted_default):
        """(markdown, first size pt or None, alignment, colour)."""
        lines, size, align, numbers = [], None, "left", {}
        # the box's size: the one most of its characters have
        chars = {}
        for p in tf.paragraphs:
            for r in p.runs:
                if r.font.size and r.text.strip():
                    chars[r.font.size.pt] = chars.get(r.font.size.pt, 0) + len(r.text)
        base = max(chars, key=chars.get) if chars else None
        size = base
        box = self.box_look(tf)
        for p in tf.paragraphs:
            text = ""
            for r in p.runs:
                text += self.run_md(r, base, box, text[-1:])
            text = text.rstrip()
            # fields: the slide number (shown as <number> / ‹#›) and the date
            for fld in p._p.findall("a:fld", NS):
                kind = fld.get("type") or ""
                if kind == "slidenum":
                    text = (text + " " if text else "") + "\\slidenumber"
                elif kind.startswith("datetime"):
                    text = (text + " " if text else "") + "\\date"
            ppr = p._p.find("a:pPr", NS)
            bullet = bulleted_default
            numbered = False
            if ppr is not None:
                if ppr.find("a:buNone", NS) is not None:
                    bullet = False
                if ppr.find("a:buChar", NS) is not None:
                    bullet = True
                if ppr.find("a:buAutoNum", NS) is not None:
                    bullet, numbered = True, True
            level = p.level or 0
            if not text:
                lines.append("")
                continue
            if bullet:
                indent = "    " * level
                if numbered:
                    numbers[level] = numbers.get(level, 0) + 1
                    text = f"{indent}{numbers[level]}. {text}"
                else:
                    text = f"{indent}- {text}"
            lines.append(text)
            if p.alignment in (PP_ALIGN.CENTER,):
                align = "center"
            elif p.alignment in (PP_ALIGN.RIGHT,):
                align = "right"
        md = "\n".join(lines).strip("\n")
        md = re.sub(r"\n{3,}", "\n\n", md)
        return md, size, align, box["colour"]

    def box_look(self, tf):
        """The box's own colour (only if every run has it: else it stays on
        its runs) and font (the one most of its characters have)."""
        colours, fonts = [], {}
        for p in tf.paragraphs:
            for r in p.runs:
                if r.text.strip():
                    colours.append(self.run_colour(r))
                    if r.font.name:
                        fonts[r.font.name] = fonts.get(r.font.name, 0) + len(r.text)
        colour = colours[0] if colours and all(c == colours[0] for c in colours) else None
        return {"colour": colour, "family": max(fonts, key=fonts.get) if fonts else None}

    # ---------- shapes ----------

    def convert_shapes(self, shapes, out, xf, slide_steps=None, in_layout=False):
        for sh in shapes:
            first = len(out)
            self.convert_shape(sh, out, xf, slide_steps, in_layout)
            if len(out) > first and not in_layout:
                main = out[first]
                main.setdefault("id", self.new_id())
                self.shape_ids[sh.shape_id] = (main["id"], pptx_draw.preset_of(sh._element))

    # PowerPoint's connection sites: boxes 0 top, 1 left, 2 bottom, 3 right; ellipses
    # eight, from the top-left going round anticlockwise (diagonals: the nearer side)
    SITES = {0: "top", 1: "left", 2: "bottom", 3: "right"}
    ELLIPSE_SITES = {0: "top", 1: "left", 2: "left", 3: "bottom", 4: "bottom", 5: "right", 6: "right", 7: "top"}

    def attach_links(self):
        """Connectors of this slide: their ends name the elements of the shapes they join."""
        for el, start, end in self.links:
            for key, cxn in (("from", start), ("to", end)):
                if cxn and cxn[0] in self.shape_ids:
                    target, prst = self.shape_ids[cxn[0]]
                    sites = self.ELLIPSE_SITES if prst == "ellipse" else self.SITES
                    el[key] = f"{target}@{sites.get(cxn[1], 'auto')}"
            if not el.get("from") and not el.get("to"):
                el.pop("route", None)

    def new_id(self):
        self.next_id += 1
        return self.next_id

    def convert_shape(self, sh, out, xf, slide_steps, in_layout):
        x, y, w, h = xf(sh)
        timing = (slide_steps or {}).get(sh.shape_id, {})
        step = timing.get("step", 1)
        extra = {"step": step} if step > 1 else {}
        if timing.get("until") is not None and timing["until"] >= step:
            extra["until"] = timing["until"]
        # turned in PowerPoint: turned here too (pictures drawn as SVG and lines turn their own way)
        rot = pptx_draw.transform_of(sh._element)[0]
        if rot and sh.shape_type != MSO_SHAPE_TYPE.GROUP:
            extra["rotate"] = round(((rot + 180) % 360) - 180, 1)
        st = sh.shape_type
        if in_layout and sh.is_placeholder:
            return  # layout placeholders only shape the slides' own
        if st == MSO_SHAPE_TYPE.GROUP:
            self.convert_shapes(sh.shapes, out, self.group_transform(sh, xf), slide_steps, in_layout)
            return
        if st == MSO_SHAPE_TYPE.PICTURE or (sh.is_placeholder and hasattr(sh, "image")):
            try:
                rel = self.save_image(sh.image, self.crop_of(sh))
                if rel.endswith((".emf", ".wmf")):  # browsers can't show these: the PDF's picture, if given
                    n = self.fallback_id()
                    out.append(model.figure(x, y, w, h, rel, missing=rel, _fallback=n, _keep=True, **extra))
                else:
                    out.append(model.figure(x, y, w, h, rel, **extra))
            except Exception as e:
                self.warnings.append(f"A picture could not be read ({e}).")
            return
        if getattr(sh, "has_table", False) and sh.has_table:
            out.append(self.table(sh, x, y, w, h, extra))
            return
        if getattr(sh, "has_chart", False) and sh.has_chart:
            self.warnings.append("A chart was not converted (placeholder box).")
            self.not_converted(out, "chart", "Chart", x, y, w, h, extra)
            return
        if st in (MSO_SHAPE_TYPE.LINE,) or sh.__class__.__name__ == "Connector":
            out.append(self.connector(sh, xf, extra))
            return
        if st == MSO_SHAPE_TYPE.FREEFORM or sh._element.find(".//a:custGeom", NS) is not None:
            d = pptx_draw.custom_paths(sh._element, w, h)
            if d:
                out.append(self.drawing(sh, d, (x, y, w, h), extra))
            else:
                self.warnings.append("A freeform drawing was not converted.")
            if sh.has_text_frame and sh.text_frame.text.strip():
                md, size, align, colour = self.text_of(sh.text_frame, False)
                out.append(model.text(x, y, w, h, md, (size or 18) * self.pt, colour=colour or "#000000", align=align, **extra))
            return
        if st not in (MSO_SHAPE_TYPE.AUTO_SHAPE, MSO_SHAPE_TYPE.TEXT_BOX, MSO_SHAPE_TYPE.PLACEHOLDER, None):
            if "graphicFrame" in sh._element.tag:
                self.warnings.append("A SmartArt or embedded object was not converted.")
                self.not_converted(out, "object", "SmartArt / object", x, y, w, h, extra)
            return
        # an auto shape, text box or placeholder: its outline / fill, then its text
        if st in (MSO_SHAPE_TYPE.AUTO_SHAPE, MSO_SHAPE_TYPE.TEXT_BOX, MSO_SHAPE_TYPE.PLACEHOLDER, None):
            fill = self.fill(sh)
            border, bw = self.line(sh)
            dash = sh._element.find(".//a:ln/a:prstDash", NS)
            dashed = dash is not None and dash.get("val") not in (None, "solid")
            if fill != "transparent" or bw:
                kind, radius = "rect", 0
                try:
                    ast = sh.auto_shape_type
                    if ast == MSO_AUTO_SHAPE_TYPE.OVAL:
                        kind = "ellipse"
                    elif ast == MSO_AUTO_SHAPE_TYPE.ROUNDED_RECTANGLE:
                        adj = sh.adjustments[0] if len(sh.adjustments) else 0.1667
                        radius = adj * min(w, h)
                except Exception:
                    pass
                out.append(model.shape(x, y, w, h, fill=fill, border=border, border_w=bw, kind=kind, radius=radius,
                                       dashed=dashed, **extra))
        if sh.has_text_frame and sh.text_frame.text.strip():
            ph = sh.placeholder_format.type if sh.is_placeholder else None
            bulleted = ph in (PP_PLACEHOLDER.BODY, PP_PLACEHOLDER.OBJECT)
            md, size, align, colour = self.text_of(sh.text_frame, bulleted)
            size = size or DEFAULT_PT.get(ph, 18)
            # text PowerPoint shrinks to fit its box (Autofit): as shown
            fit = sh._element.find(".//a:bodyPr/a:normAutofit", NS)
            if fit is not None and fit.get("fontScale"):
                size *= int(fit.get("fontScale")) / 100000
            if ph in (PP_PLACEHOLDER.CENTER_TITLE, PP_PLACEHOLDER.SUBTITLE) and align == "left":
                align = "center"  # PowerPoint's default for title-slide placeholders
            anchor = sh.text_frame.vertical_anchor
            valign = "center" if anchor == MSO_ANCHOR.MIDDLE or (anchor is None and ph in (PP_PLACEHOLDER.TITLE, PP_PLACEHOLDER.CENTER_TITLE)) \
                else "bottom" if anchor == MSO_ANCHOR.BOTTOM else "top"
            family = self.box_look(sh.text_frame)["family"]
            out.append(model.text(x, y, w, h, md, size * self.pt, colour=colour or "#000000", align=align,
                                  valign=valign, family=family, **extra))

    def group_transform(self, group, outer):
        gx, gy, gw, gh = outer(group)
        xfrm = group._element.find(".//a:xfrm", NS)
        ch_off = xfrm.find("a:chOff", NS) if xfrm is not None else None
        ch_ext = xfrm.find("a:chExt", NS) if xfrm is not None else None
        if ch_off is None or ch_ext is None or not int(ch_ext.get("cx")) or not int(ch_ext.get("cy")):
            return outer
        cx0, cy0 = int(ch_off.get("x")), int(ch_off.get("y"))
        sx, sy = gw / int(ch_ext.get("cx")), gh / int(ch_ext.get("cy"))

        def inner(sh):
            return (gx + ((sh.left or 0) - cx0) * sx, gy + ((sh.top or 0) - cy0) * sy, (sh.width or 0) * sx, (sh.height or 0) * sy)
        return inner

    def connector(self, sh, xf, extra):
        x, y, w, h = xf(sh)
        extra = {k: v for k, v in extra.items() if k != "rotate"}  # lines turn their points
        st = sh._element.find(".//a:stCxn", NS)
        en = sh._element.find(".//a:endCxn", NS)
        if st is not None or en is not None:
            # attached in PowerPoint: an attached line here (core/connectors.js)
            prst = pptx_draw.preset_of(sh._element)
            colour, width = self.line(sh)
            start, end = pptx_draw.arrows_of(sh._element)
            dash = sh._element.find(".//a:ln/a:prstDash", NS)
            el = model.path([(x, y), (x + w, y + h)], stroke=colour if colour != "transparent" else "#000000", width=width or 2,
                            start="arrow" if start else "none", end="arrow" if end else "none",
                            dash="dashed" if dash is not None and dash.get("val") not in (None, "solid") else "solid", **extra)
            el["route"] = "curved" if prst.startswith("curved") else ("elbow" if prst.startswith("bent") else "straight")
            cxn = lambda c: (int(c.get("id")), int(c.get("idx") or 0)) if c is not None else None
            self.links.append((el, cxn(st), cxn(en)))
            return el
        if not pptx_draw.is_plain_line(sh._element):
            d = pptx_draw.connector_path(pptx_draw.preset_of(sh._element), w, h, sh._element)
            extent = pptx_draw.connector_extent(pptx_draw.preset_of(sh._element), w, h, sh._element)
            return self.drawing(sh, d, (x, y, w, h), extra, pptx_draw.arrows_of(sh._element), extent)
        try:
            bx, by, ex, ey = sh.begin_x, sh.begin_y, sh.end_x, sh.end_y
            x0, y0 = xf(sh)[:2]
            left, top = min(bx, ex), min(by, ey)
            scale_x = w / max(1, abs(ex - bx)) if abs(ex - bx) else self.k
            scale_y = h / max(1, abs(ey - by)) if abs(ey - by) else self.k
            p0 = (x0 + (bx - left) * scale_x, y0 + (by - top) * scale_y)
            p1 = (x0 + (ex - left) * scale_x, y0 + (ey - top) * scale_y)
        except Exception:
            p0, p1 = (x, y), (x + w, y + h)
        p0, p1 = pptx_draw.rotated_endpoints(sh._element, p0, p1)
        colour, width = self.line(sh)
        ln = sh._element.find(".//a:ln", NS)
        start = end = "none"
        if ln is not None:
            if ln.find("a:headEnd", NS) is not None and ln.find("a:headEnd", NS).get("type", "none") != "none":
                start = "arrow"
            if ln.find("a:tailEnd", NS) is not None and ln.find("a:tailEnd", NS).get("type", "none") != "none":
                end = "arrow"
        return model.path([p0, p1], stroke=colour if colour != "transparent" else "#000000", width=width or 2,
                          start=start, end=end, **extra)

    def table(self, sh, x, y, w, h, extra):
        """A table element: the cells (Markdown), PowerPoint's header row and banded rows."""
        rows, size = [], None
        for r in sh.table.rows:
            cells = []
            for c in r.cells:
                md, s, _, _ = self.text_of(c.text_frame, False)
                size = size or s
                cells.append(md)
            rows.append(cells)
        n = max((len(r) for r in rows), default=1)
        rows = [r + [""] * (n - len(r)) for r in rows] or [[""]]
        widths = [c.width for c in sh.table.columns]
        total = sum(widths) or 1
        el = {"type": "table", "x": round(x), "y": round(y), "width": round(w), "height": round(h), "rows": rows,
              "header": "yes" if sh.table.first_row else "no", "borders": "all",
              "stripes": "yes" if sh.table.horz_banding else "no",
              "fontSize": round((size or 18) * self.pt), **extra}  # 18 pt: PowerPoint's table default
        if len(set(widths)) > 1:
            el["widths"] = [round(cw / total * 100, 1) for cw in widths]
        return el

    def fallback_id(self):
        self.fallbacks = getattr(self, "fallbacks", 0) + 1
        return self.fallbacks

    def not_converted(self, out, name, label, x, y, w, h, extra):
        """Something not converted: the PDF's picture of it if a PDF is given
        (a `missing` figure), else a dashed box saying what it was."""
        n = self.fallback_id()
        out.append(model.figure(x, y, w, h, f"figures/{name}-{n}.png", missing=name, _fallback=n, **extra))
        out.append(model.shape(x, y, w, h, border="#999999", border_w=2, dashed=True, _fallback=n, **extra))
        out.append(model.text(x, y, w, h, f"*{label} (not imported)*", 18 * self.pt / 2, align="center",
                              valign="center", _fallback=n, **extra))

    def crop_of(self, sh):
        """The picture's crop (srcRect): fractions cut from (left, top, right, bottom), or None."""
        rect = sh._element.find(".//a:srcRect", NS)
        if rect is None:
            return None
        crop = tuple(max(0.0, float(rect.get(k) or 0) / 100000) for k in ("l", "t", "r", "b"))
        return crop if any(crop) and crop[0] + crop[2] < 1 and crop[1] + crop[3] < 1 else None

    def save_image(self, image, crop=None):
        self.images += 1
        ext = (image.ext or "png").lower()
        if ext in ("wmf", "emf"):
            self.warnings.append("A Windows metafile picture (.emf/.wmf) may not show; replace it with a PNG.")
        data = image.blob
        if crop and ext not in ("svg", "wmf", "emf"):
            # PowerPoint shows part of the picture: keep that part only
            try:
                import io
                from PIL import Image
                with Image.open(io.BytesIO(data)) as im:
                    W, H = im.size
                    box = (round(crop[0] * W), round(crop[1] * H), round(W - crop[2] * W), round(H - crop[3] * H))
                    buf = io.BytesIO()
                    im.crop(box).save(buf, format="PNG")
                    data, ext = buf.getvalue(), "png"
            except Exception:
                pass
        rel = f"figures/image-{self.images}.{ext}"
        dest = os.path.join(self.folder, rel)
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        with open(dest, "wb") as f:
            f.write(data)
        return rel

    def save_svg(self, svg):
        self.images += 1
        rel = f"figures/drawing-{self.images}.svg"
        dest = os.path.join(self.folder, rel)
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        with open(dest, "w", encoding="utf-8") as f:
            f.write(svg)
        return rel

    def drawing(self, sh, d, box, extra, arrows=(False, False), extent=None):
        """A shape drawn as an SVG picture (pptx_draw.py) -> a figure element."""
        extra = {k: v for k, v in extra.items() if k != "rotate"}  # the picture holds its turn
        fill = self.fill(sh)
        stroke, sw = self.line(sh)
        svg, (fx, fy, fw, fh) = pptx_draw.svg_picture(d, box, sh._element, fill, stroke, sw, arrows, extent)
        return model.figure(fx, fy, fw, fh, self.save_svg(svg), **extra)

    # ---------- slides ----------

    def xf(self, sh):
        return ((sh.left or 0) * self.k, (sh.top or 0) * self.k, (sh.width or 0) * self.k, (sh.height or 0) * self.k)

    def background(self, holder):
        try:
            f = holder.background.fill
            if f.type == MSO_FILL.SOLID:
                c = self.colour(f.fore_color)
                if c and c != "#ffffff":
                    return model.shape(0, 0, self.W, self.H, fill=c, locked="yes")
        except Exception:
            pass
        return None

    def click_steps(self, slide):
        """shape id -> {"step", "until"?}, from the slide's click animations:
        an entrance makes it appear at that step, an exit makes the step
        before it its last one."""
        steps = {}
        timing = slide._element.find("p:timing", NS)
        if timing is None:
            return steps
        step = 1
        for ctn in timing.iter("{%s}cTn" % NS["p"]):
            kind = ctn.get("presetClass")
            if ctn.get("nodeType") == "clickEffect" and kind in ("entr", "exit"):
                step += 1
            if kind in ("entr", "exit"):
                for tgt in ctn.iter("{%s}spTgt" % NS["p"]):
                    entry = steps.setdefault(int(tgt.get("spid")), {"step": 1})
                    if kind == "entr" and "entered" not in entry:
                        entry.update(step=step, entered=True)
                    elif kind == "exit" and "until" not in entry:
                        entry["until"] = step - 1
        return steps

    def sections(self):
        """slide id -> section name (PowerPoint's sections)."""
        out = {}
        for sec in self.prs.part._element.iter("{%s}section" % NS["p14"]):
            for sid in sec.iter("{%s}sldId" % NS["p14"]):
                out[int(sid.get("id"))] = sec.get("name")
        return out

    def convert(self):
        masters, used = [], {}
        sections = self.sections()
        slides = []
        from . import progress
        for n, slide in enumerate(self.prs.slides):
            progress.report("Converting the slides", n, len(self.prs.slides))
            layout = slide.slide_layout
            name = layout.name or "Layout"
            key = str(layout.part.partname)
            if key not in used:
                els = []
                bg = self.background(layout.slide_master)
                if bg:
                    els.append(bg)
                self.convert_shapes(layout.slide_master.shapes, els, self.xf, in_layout=True)
                self.convert_shapes(layout.shapes, els, self.xf, in_layout=True)
                unique = name
                k = 2
                while any(m["name"] == unique for m in masters):
                    unique = f"{name} {k}"
                    k += 1
                used[key] = unique
                masters.append({"name": unique, "elements": els})
            els = []
            bg = self.background(slide) if not slide.follow_master_background else None
            if bg:
                els.append(bg)
            self.shape_ids, self.links = {}, []
            self.convert_shapes(slide.shapes, els, self.xf, self.click_steps(slide))
            self.attach_links()
            title = ""
            try:
                if slide.shapes.title is not None:
                    title = slide.shapes.title.text_frame.text.strip().split("\n")[0]
            except Exception:
                pass
            s = {"title": title or f"Slide {n + 1}", "elements": els, "master": used[key]}
            if slide._element.get("show") == "0":
                s["hidden"] = True  # hidden in PowerPoint: kept, but not in its PDF
            if slide.has_notes_slide:
                notes = slide.notes_slide.notes_text_frame.text.strip() if slide.notes_slide.notes_text_frame else ""
                if notes:
                    s["notes"] = notes
            if slide.slide_id in sections:
                s["section"] = sections[slide.slide_id]
            slides.append(s)
        # masters' order: the most used first (it becomes the default)
        counts = {m["name"]: sum(1 for s in slides if s["master"] == m["name"]) for m in masters}
        masters.sort(key=lambda m: -counts[m["name"]])
        core = self.prs.core_properties
        return {
            "title": (core.title or "").strip(),
            "author": (core.author or "").strip(),
            "date": "",
            "width": self.W, "height": self.H,
            "slides": slides,
            "masters": masters,
            "macros": "",
            "bib": "",
            "warnings": sorted(set(self.warnings), key=self.warnings.index),
        }


def import_pptx(path, folder):
    return Converter(path, folder).convert()
