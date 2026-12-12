"""What a PowerPoint text looks like where it doesn't say: the styles it inherits.

A run without its own size, font, colour, bold… takes them from, in order:
  the shape's own list style (<a:lstStyle> in its text body),
  for a placeholder: the layout's placeholder, then the master's placeholder,
  then the master's text styles (<p:txStyles>: titleStyle for titles,
  bodyStyle for the other placeholders, otherStyle for the rest),
  then the presentation's <p:defaultTextStyle>;
each at the paragraph's level (<a:lvl2pPr> for level 1), else its <a:defPPr>.
Theme fonts (+mj-lt, +mn-lt) are the theme's major / minor fonts; scheme
colours go through the master's colour map (tx1 -> dk1 …) and their
lumMod / lumOff / shade / tint.
"""

import colorsys

NS = {"a": "http://schemas.openxmlformats.org/drawingml/2006/main",
      "p": "http://schemas.openxmlformats.org/presentationml/2006/main"}
A = "{%s}" % NS["a"]

TITLES = {"title", "ctrTitle"}
OTHERS = {"dt", "ftr", "sldNum"}
PRESET = {"black": "000000", "white": "ffffff", "red": "ff0000", "green": "008000", "blue": "0000ff",
          "yellow": "ffff00", "gray": "808080", "grey": "808080", "orange": "ffa500"}


def _hex(rgb):
    return "#" + "".join(f"{max(0, min(255, round(c * 255))):02x}" for c in rgb)


class TextStyles:
    def __init__(self, prs):
        self.prs = prs
        master = prs.slide_masters[0]
        self.master = master._element
        from lxml import etree
        from pptx.opc.constants import RELATIONSHIP_TYPE as RT
        try:
            self.theme = etree.fromstring(master.part.part_related_by(RT.THEME).blob)
        except Exception:
            self.theme = None
        self.scheme = {}
        scheme = self.theme.find(".//a:clrScheme", NS) if self.theme is not None else None
        for child in (scheme if scheme is not None else []):
            name = etree.QName(child).localname
            srgb, sysc = child.find("a:srgbClr", NS), child.find("a:sysClr", NS)
            if srgb is not None:
                self.scheme[name] = srgb.get("val").lower()
            elif sysc is not None and sysc.get("lastClr"):
                self.scheme[name] = sysc.get("lastClr").lower()
        cmap = self.master.find("p:clrMap", NS)
        self.clr_map = dict(cmap.attrib) if cmap is not None else \
            {"bg1": "lt1", "tx1": "dk1", "bg2": "lt2", "tx2": "dk2"}
        self.fonts = {}
        for key, tag in (("+mj-lt", "majorFont"), ("+mn-lt", "minorFont")):
            el = self.theme.find(f".//a:fontScheme/a:{tag}/a:latin", NS) if self.theme is not None else None
            if el is not None and el.get("typeface"):
                self.fonts[key] = el.get("typeface")
        styles = self.master.find("p:txStyles", NS)
        self.tx_styles = {k: styles.find(f"p:{k}", NS) if styles is not None else None
                          for k in ("titleStyle", "bodyStyle", "otherStyle")}
        self.default_style = prs._element.find("p:defaultTextStyle", NS)

    # ---------- colours ----------

    def scheme_hex(self, name):
        """A scheme colour's name (tx1, accent2, lt2…) as hex, through the colour map."""
        return self.scheme.get(self.clr_map.get(name, name))

    def colour_of(self, holder):
        """The colour an element holding a <a:solidFill> (or the colour element
        itself) gives, as #rrggbb, or None."""
        if holder is None:
            return None
        fill = holder.find("a:solidFill", NS) if not holder.tag.endswith(("srgbClr", "schemeClr", "sysClr", "prstClr")) else None
        el = holder
        if fill is not None:
            el = next(iter(fill), None)
        elif not holder.tag.endswith(("srgbClr", "schemeClr", "sysClr", "prstClr")):  # a gradient stop: its colour
            el = next((c for c in holder if c.tag.endswith(("srgbClr", "schemeClr", "sysClr", "prstClr"))), None)
        if el is None:
            return None
        tag = el.tag.replace(A, "")
        val = el.get("val")
        base = {"srgbClr": lambda: val, "schemeClr": lambda: self.scheme_hex(val),
                "sysClr": lambda: el.get("lastClr"), "prstClr": lambda: PRESET.get(val)}.get(tag, lambda: None)()
        if not base:
            return None
        rgb = [int(base[i:i + 2], 16) / 255 for i in (0, 2, 4)]
        for mod in el:
            kind, v = mod.tag.replace(A, ""), int(mod.get("val", "100000")) / 100000
            if kind in ("lumMod", "lumOff"):
                h, l, s = colorsys.rgb_to_hls(*rgb)
                l = l * v if kind == "lumMod" else l + v
                rgb = list(colorsys.hls_to_rgb(h, max(0, min(1, l)), s))
            elif kind == "shade":
                rgb = [c * v for c in rgb]
            elif kind == "tint":
                rgb = [c + (1 - c) * (1 - v) for c in rgb]
        return _hex(rgb)

    def gradient(self, grad, flat=False):
        """A <a:gradFill> as a CSS gradient (linear at its angle, else radial),
        or with `flat`, its middle colour; None if it has no stops."""
        stops = []
        for gs in grad.findall("a:gsLst/a:gs", NS):
            c = self.colour_of(gs)
            if c:
                stops.append((int(gs.get("pos", "0")) / 1000, c))
        if not stops:
            return None
        stops.sort()
        if flat or len(stops) == 1:
            return stops[len(stops) // 2][1]
        lin = grad.find("a:lin", NS)
        parts = ", ".join(f"{c} {round(p, 1):g}%" for p, c in stops)
        if lin is not None or grad.find("a:path", NS) is None:
            ang = (int(lin.get("ang", "0")) / 60000 if lin is not None else 0) + 90  # 0 = to the right; CSS 90deg
            return f"linear-gradient({round(ang % 360, 1):g}deg, {parts})"
        return f"radial-gradient(circle, {parts})"

    # ---------- the chain of list styles ----------

    def chain(self, shape):
        """The list styles a shape's text takes from, own first."""
        out = []
        body = shape._element.find(".//p:txBody", NS)
        if body is None:
            body = shape._element.find(".//a:txBody", NS)
        own = body.find("a:lstStyle", NS) if body is not None else None
        if own is not None:
            out.append(own)
        ph_type = None
        if getattr(shape, "is_placeholder", False):
            try:
                ph_el = shape._element.find(".//p:nvPr/p:ph", NS)
                ph_type = ph_el.get("type", "obj") if ph_el is not None else "obj"
            except Exception:
                ph_type = "obj"
            base = shape
            for _ in range(2):  # the layout's placeholder, then the master's
                try:
                    base = base._base_placeholder
                except Exception:
                    base = None
                if base is None:
                    break
                ls = base._element.find("p:txBody/a:lstStyle", NS)
                if ls is not None:
                    out.append(ls)
            kind = "titleStyle" if ph_type in TITLES else "otherStyle" if ph_type in OTHERS else "bodyStyle"
            if self.tx_styles.get(kind) is not None:
                out.append(self.tx_styles[kind])
        if self.default_style is not None:
            out.append(self.default_style)
        if ph_type is None and self.tx_styles.get("otherStyle") is not None:
            out.append(self.tx_styles["otherStyle"])
        return out

    def body_props(self, shape):
        """The text body's <a:bodyPr> settings, own first then the placeholders'
        it comes from (anchor…)."""
        out = {}
        holders = [shape]
        if getattr(shape, "is_placeholder", False):
            base = shape
            for _ in range(2):
                try:
                    base = base._base_placeholder
                except Exception:
                    base = None
                if base is None:
                    break
                holders.append(base)
        for h in holders:
            bp = h._element.find(".//a:bodyPr", NS)
            if bp is None:
                continue
            for k, v in bp.attrib.items():
                out.setdefault(k, v)
        return out

    def level(self, chain, lvl, ppr=None):
        """The paragraph look at level `lvl` (0-based): size (pt), bold,
        italic, underline, colour, family, align, bullet ('none' | 'char' |
        'num' | None), the paragraph's own <a:pPr> first."""
        look = {}
        sources = ([ppr] if ppr is not None else []) + [
            el for ls in chain
            for el in (ls.find(f"a:lvl{lvl + 1}pPr", NS), ls.find("a:defPPr", NS)) if el is not None]
        for p in sources:
            if "align" not in look and p.get("algn"):
                look["align"] = {"ctr": "center", "r": "right", "just": "left", "l": "left"}.get(p.get("algn"), "left")
            if "bullet" not in look:
                if p.find("a:buNone", NS) is not None:
                    look["bullet"] = "none"
                elif p.find("a:buAutoNum", NS) is not None:
                    look["bullet"] = "num"
                elif p.find("a:buChar", NS) is not None:
                    look["bullet"] = "char"
            self._run_look(p.find("a:defRPr", NS), look)
        return look

    def _run_look(self, rpr, look):
        if rpr is None:
            return look
        if "size" not in look and rpr.get("sz"):
            look["size"] = int(rpr.get("sz")) / 100
        for key, attr in (("bold", "b"), ("italic", "i")):
            if key not in look and rpr.get(attr) is not None:
                look[key] = rpr.get(attr) in ("1", "true")
        if "underline" not in look and rpr.get("u") is not None:
            look["underline"] = rpr.get("u") != "none"
        if "colour" not in look:
            c = self.colour_of(rpr)
            if c:
                look["colour"] = c
        if "family" not in look:
            latin = rpr.find("a:latin", NS)
            if latin is not None and latin.get("typeface"):
                look["family"] = self.font(latin.get("typeface"))
        if "baseline" not in look and rpr.get("baseline"):
            look["baseline"] = int(rpr.get("baseline")) / 1000
        return look

    def font(self, typeface):
        """A typeface name, the theme's fonts (+mj-lt, +mn-lt) as their names."""
        if typeface and typeface.startswith("+"):
            return self.fonts.get(typeface[:3] + "-lt") or self.fonts.get(typeface)
        return typeface

    def run(self, run, para_look):
        """A run's look: its own settings over its paragraph's."""
        own = self._run_look(run._r.find("a:rPr", NS), {})
        return {**para_look, **own}
