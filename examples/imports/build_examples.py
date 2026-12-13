"""Builds the example talks of the import dialog ("Try an example"), one small talk,
"Heat in a rod", in each format GluonSlides imports:

    beamer/talk.tex, talk.pdf (pdflatex), figures/rod.png
    slidev/slides.md, public/rod.png
    quarkdown/main.qd, talk.pdf (quarkdown --pdf), figures/rod.png
    deck/talk.key   a Keynote document, written here in its format (no table, one equation as a picture)
    deck/talk.pptx  its PowerPoint export (with the table, the equation as Office math)
    deck/talk.pdf   its PDF (LibreOffice, from the .pptx)

Run from the repository: python3 examples/imports/build_examples.py
(needs matplotlib, python-pptx, pdflatex, quarkdown and LibreOffice). The PDF example is beamer/talk.pdf.
"""

import io
import os
import shutil
import struct
import subprocess
import tempfile
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
W, H = 1920, 1080

TITLE = "Heat in a rod"
SUBTITLE = "An example talk to import"
MODEL = "The model"
BULLETS = ["Temperature u(x, t) along the rod", "Diffusion with conductivity κ", "Fixed temperatures at both ends"]
RESULTS = "Results"
TABLE = [["Mesh", "Error"], ["h = 0.1", "2.1e-3"], ["h = 0.05", "5.3e-4"], ["h = 0.025", "1.3e-4"]]
NOTE = "The error falls as"


def plot(path):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    import numpy as np
    x = np.linspace(0, 1, 200)
    fig, ax = plt.subplots(figsize=(6, 4), dpi=80)
    for t, c in ((0.0, "#d81e00"), (0.02, "#e8833a"), (0.05, "#2a9d8f"), (0.2, "#264653")):
        u = sum(4 / (np.pi * k) * np.sin(k * np.pi * x) * np.exp(-(k * np.pi) ** 2 * t) for k in range(1, 60, 2))
        ax.plot(x, u, color=c, lw=2, label=f"t = {t}")
    ax.set_xlabel("x")
    ax.set_ylabel("u(x, t)")
    ax.legend(frameon=False)
    for s in ("top", "right"):
        ax.spines[s].set_visible(False)
    fig.tight_layout()
    os.makedirs(os.path.dirname(path), exist_ok=True)
    fig.savefig(path)
    plt.close(fig)


def equation_png(path):
    """The note's equation as a picture (how a Keynote document holds an equation from MathType)."""
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig = plt.figure(figsize=(2.4, 0.6), dpi=100)
    fig.text(0.5, 0.5, r"$e \propto h^2$", ha="center", va="center", fontsize=24)
    fig.savefig(path, transparent=True)
    plt.close(fig)


# ---------- Beamer ----------

BEAMER = r"""\documentclass[aspectratio=169]{beamer}
\usetheme{default}
\setbeamertemplate{navigation symbols}{}
\usepackage{graphicx}
\title{Heat in a rod}
\subtitle{An example talk to import}
\date{}
\begin{document}

\begin{frame}
  \titlepage
\end{frame}

\begin{frame}{The model}
  \begin{itemize}
    \item Temperature $u(x,t)$ along the rod
    \item Diffusion with conductivity $\kappa$
    \item Fixed temperatures at both ends
  \end{itemize}
  \[ \partial_t u = \kappa \, \partial_{xx} u, \qquad u(0,t) = u(1,t) = 0 \]
\end{frame}

\begin{frame}{Results}
  \begin{columns}
    \column{0.55\textwidth}
      \includegraphics[width=\linewidth]{figures/rod}
    \column{0.4\textwidth}
      \begin{tabular}{ll}
        Mesh & Error \\ \hline
        $h = 0.1$ & $2.1\cdot 10^{-3}$ \\
        $h = 0.05$ & $5.3\cdot 10^{-4}$ \\
        $h = 0.025$ & $1.3\cdot 10^{-4}$
      \end{tabular}

      \bigskip
      The error falls as $e \propto h^2$.
  \end{columns}
\end{frame}

\end{document}
"""


def beamer():
    d = os.path.join(HERE, "beamer")
    plot(os.path.join(d, "figures", "rod.png"))
    with open(os.path.join(d, "talk.tex"), "w") as f:
        f.write(BEAMER)
    with tempfile.TemporaryDirectory() as tmp:
        for _ in range(2):
            subprocess.run(["pdflatex", "-interaction=nonstopmode", "-output-directory", tmp, "talk.tex"],
                           cwd=d, check=True, capture_output=True)
        shutil.copyfile(os.path.join(tmp, "talk.pdf"), os.path.join(d, "talk.pdf"))


# ---------- Slidev ----------

SLIDEV = """---
theme: default
title: Heat in a rod
---

# Heat in a rod

An example talk to import

---

# The model

- Temperature $u(x,t)$ along the rod
- Diffusion with conductivity $\\kappa$
- Fixed temperatures at both ends

$$
\\partial_t u = \\kappa \\, \\partial_{xx} u, \\qquad u(0,t) = u(1,t) = 0
$$

---
layout: two-cols
---

# Results

<img src="/rod.png" class="w-110" />

::right::

| Mesh | Error |
| --- | --- |
| $h = 0.1$ | $2.1\\cdot 10^{-3}$ |
| $h = 0.05$ | $5.3\\cdot 10^{-4}$ |
| $h = 0.025$ | $1.3\\cdot 10^{-4}$ |

<v-click>

The error falls as $e \\propto h^2$.

</v-click>
"""


def slidev():
    d = os.path.join(HERE, "slidev")
    plot(os.path.join(d, "public", "rod.png"))
    with open(os.path.join(d, "slides.md"), "w") as f:
        f.write(SLIDEV)


# ---------- Quarkdown ----------

QUARKDOWN = """.docname {Heat in a rod}
.doctype {slides}
.doclang {English}
.theme {paperwhite} layout:{minimal}

.docauthors
  - An example talk to import

.function {result}
    words:
    .box {Result} type:{tip}
        .words

.center
    .text {Heat in a rod} size:{huge} weight:{bold}
    .br
    .text {An example talk to import} size:{larger}

# The model

- Temperature $ u(x,t) $ along the rod
- Diffusion with conductivity $ \\kappa $
- Fixed temperatures at both ends

$$$
\\partial_t u = \\kappa \\, \\partial_{xx} u, \\qquad u(0,t) = u(1,t) = 0
$$$

# Results

.row
    !(420)[Temperature profiles](figures/rod.png)

    .column
        | Mesh | Error |
        | --- | --- |
        | $ h = 0.1 $ | $ 2.1\\cdot 10^{-3} $ |
        | $ h = 0.05 $ | $ 5.3\\cdot 10^{-4} $ |
        | $ h = 0.025 $ | $ 1.3\\cdot 10^{-4} $ |

.fragment
    .result
        The error falls as $ e \\propto h^2 $.

.pagemargin {bottomcenter}
    .currentpage / .totalpages
"""


def quarkdown():
    d = os.path.join(HERE, "quarkdown")
    plot(os.path.join(d, "figures", "rod.png"))
    with open(os.path.join(d, "main.qd"), "w") as f:
        f.write(QUARKDOWN)
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(["quarkdown", "c", "main.qd", "--pdf", "-o", tmp], cwd=d, check=True, capture_output=True)
        pdf = next(os.path.join(r, n) for r, _, ns in os.walk(tmp) for n in ns if n.endswith(".pdf"))
        shutil.copyfile(pdf, os.path.join(d, "talk.pdf"))


# ---------- PowerPoint (the Keynote's export) ----------

MNS = "http://schemas.openxmlformats.org/officeDocument/2006/math"
ANS = "http://schemas.openxmlformats.org/drawingml/2006/main"
A14 = "http://schemas.microsoft.com/office/drawing/2010/main"


def omml(body, para=True):
    from lxml import etree
    inner = f"<m:oMathPara><m:oMath>{body}</m:oMath></m:oMathPara>" if para else f"<m:oMath>{body}</m:oMath>"
    return etree.fromstring(f'<a14:m xmlns:a14="{A14}" xmlns:m="{MNS}" xmlns:a="{ANS}">{inner}</a14:m>')


def mr(t, italic=True):
    sty = "" if italic else '<m:rPr><m:sty m:val="p"/></m:rPr>'
    return f"<m:r>{sty}<m:t>{t}</m:t></m:r>"


def sub(base, s):
    return f"<m:sSub><m:e>{base}</m:e><m:sub>{s}</m:sub></m:sSub>"


def sup(base, s):
    return f"<m:sSup><m:e>{base}</m:e><m:sup>{s}</m:sup></m:sSup>"


def pptx(path, figure, with_table=True):
    from pptx import Presentation
    from pptx.dml.color import RGBColor
    from pptx.util import Emu, Pt
    prs = Presentation()
    prs.slide_width, prs.slide_height = Emu(12192000), Emu(6858000)
    px = lambda v: Emu(round(v * 12192000 / W))  # noqa: E731
    blank = prs.slide_layouts[6]

    def text(slide, x, y, w, h, words, size, bold=False, colour="1E293B"):
        tf = slide.shapes.add_textbox(px(x), px(y), px(w), px(h)).text_frame
        tf.word_wrap = True
        for i, line in enumerate(words if isinstance(words, list) else [words]):
            p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
            r = p.add_run()
            r.text = line
            r.font.size, r.font.bold, r.font.color.rgb = Pt(size), bold, RGBColor.from_string(colour)
            r.font.name = "Arial"
        return tf

    s = prs.slides.add_slide(blank)
    text(s, 160, 380, 1600, 160, TITLE, 66, bold=True)
    text(s, 160, 560, 1600, 100, SUBTITLE, 32, colour="64748B")

    s = prs.slides.add_slide(blank)
    text(s, 120, 80, 1680, 120, MODEL, 54, bold=True)
    text(s, 160, 260, 1600, 300, ["• " + b for b in BULLETS], 32)
    eq = s.shapes.add_textbox(px(360), px(640), px(1200), px(160))
    eq.text_frame.paragraphs[0]._p.append(omml(
        sub(mr("∂"), mr("t")) + mr("u") + mr("=") + mr("κ") + sub(mr("∂"), mr("xx")) + mr("u")))

    s = prs.slides.add_slide(blank)
    text(s, 120, 80, 1680, 120, RESULTS, 54, bold=True)
    s.shapes.add_picture(figure, px(120), px(240), px(900), px(600))
    if with_table:
        rows, cols = len(TABLE), 2
        table = s.shapes.add_table(rows, cols, px(1100), px(260), px(700), px(320)).table
        for i, row in enumerate(TABLE):
            for j, v in enumerate(row):
                table.cell(i, j).text = v
    note = text(s, 1100, 680, 700, 100, NOTE + " ", 30)
    note.paragraphs[0]._p.append(omml(mr("e") + mr("∝") + sup(mr("h"), mr("2", italic=False)), para=False))
    prs.save(path)


# ---------- Keynote ----------

class KeynoteWriter:
    """A Keynote document in its format: Snappy-framed protobuf objects in a zip (as backend/importers/keynote.py reads it)."""

    @staticmethod
    def varint(n):
        out = bytearray()
        while True:
            b = n & 0x7F
            n >>= 7
            out.append(b | (0x80 if n else 0))
            if not n:
                return bytes(out)

    def field(self, f, v):
        if isinstance(v, int):
            return self.varint(f << 3) + self.varint(v)
        if isinstance(v, float):
            return self.varint((f << 3) | 5) + struct.pack("<f", v)
        if isinstance(v, str):
            v = v.encode("utf8")
        return self.varint((f << 3) | 2) + self.varint(len(v)) + v

    def msg(self, *pairs):
        return b"".join(self.field(f, v) for f, v in pairs)

    def ref(self, ident):
        return self.msg((1, ident))

    def iwa(self, objects):
        body = bytearray()
        for ident, typ, payload in objects:
            info = self.msg((1, ident), (2, self.msg((1, typ), (3, len(payload)))))
            body += self.varint(len(info)) + info + payload
        raw = bytes(body)
        block = self.varint(len(raw))
        for k in range(0, len(raw), 60):
            chunk = raw[k:k + 60]
            block += bytes([(len(chunk) - 1) << 2]) + chunk
        return b"\x00" + len(block).to_bytes(3, "little") + block

    def geometry(self, x, y, w, h, flags=3):
        return self.msg((1, self.msg((1, float(x)), (2, float(y)))), (2, self.msg((1, float(w)), (2, float(h)))), (3, flags), (4, 0.0))


def keynote(path, figure, equation):
    k = KeynoteWriter()
    m, r = k.msg, k.ref
    table = lambda *entries: m(*[(1, m((1, start), (2, r(obj)))) for start, obj in entries])  # noqa: E731
    colour = lambda rgb: m((1, 1), (3, rgb[0] / 255), (4, rgb[1] / 255), (5, rgb[2] / 255), (6, 1.0))  # noqa: E731
    styles = [
        (500, 2022, m((11, m((3, 66.0), (7, colour((30, 41, 59))))))),    # title
        (501, 2022, m((11, m((3, 32.0), (7, colour((100, 116, 139))))))),  # subtitle
        (502, 2022, m((11, m((3, 54.0), (7, colour((30, 41, 59))))))),    # heading
        (503, 2022, m((11, m((3, 32.0), (7, colour((30, 41, 59))))))),    # body
        (504, 2021, m((11, m((1, 1))))),                                 # bold
    ]
    ident = [1000]

    def new():
        ident[0] += 1
        return ident[0]

    def text_box(objs, x, y, w, h, words, style, bold=False):
        box, st = new(), new()
        objs.append((box, 2011, m((1, m((1, m((1, k.geometry(x, y, w, h, flags=3)))))), (2, r(st)))))
        chars = table((0, style), (0, 504)) if bold else table((0, style))
        objs.append((st, 2001, m((3, words), (5, table((0, style))), (8, chars))))
        return box

    def picture(objs, x, y, w, h, data):
        pic = new()
        objs.append((pic, 3005, m((1, m((1, k.geometry(x, y, w, h)))), (11, r(data)))))
        return pic

    def equation_obj(objs, x, y, w, h, latex):
        pic = new()
        objs.append((pic, 3005, m((1, m((1, k.geometry(x, y, w, h)))), (100, latex))))
        return pic

    def slide(sid, drawables):
        objs = drawables[1]
        ids = drawables[0]
        payload = m(*[(7, r(i)) for i in ids], *[(42, r(i)) for i in ids])
        return [(sid, 5, payload)] + objs

    slides = []
    objs = []
    ids = [text_box(objs, 160, 380, 1600, 160, TITLE, 500, bold=True), text_box(objs, 160, 560, 1600, 100, SUBTITLE, 501)]
    slides.append(slide(100, (ids, objs)))
    objs = []
    ids = [text_box(objs, 120, 80, 1680, 120, MODEL, 502, bold=True),
           text_box(objs, 160, 260, 1600, 300, "\n".join("• " + b for b in BULLETS), 503),
           equation_obj(objs, 360, 640, 1200, 160, r"\partial_t u = \kappa\, \partial_{xx} u")]
    slides.append(slide(200, (ids, objs)))
    objs = []
    # Results: the plot, the note with its equation as a picture (from MathType); the table is not in the document
    ids = [text_box(objs, 120, 80, 1680, 120, RESULTS, 502, bold=True),
           picture(objs, 120, 240, 900, 600, 777),
           text_box(objs, 1100, 680, 400, 100, NOTE, 503),
           picture(objs, 1480, 700, 200, 50, 778)]
    slides.append(slide(300, (ids, objs)))
    doc = [(1, 2, m((3, m(*[(2, r(10 + i)) for i in range(3)])), (4, m((1, float(W)), (2, float(H))))))]
    doc += [(10 + i, 4, m((2, r(sid)))) for i, sid in enumerate((100, 200, 300))]
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("Index/Document.iwa", k.iwa(doc))
        z.writestr("Index/DocumentStylesheet.iwa", k.iwa(styles))
        for s in slides:
            z.writestr(f"Index/Slide-{s[0][0]}.iwa", k.iwa(s))
        z.write(figure, "Data/rod-777.png")
        z.write(equation, "Data/equation-778.png")


def deck():
    d = os.path.join(HERE, "deck")
    os.makedirs(d, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        fig, eq = os.path.join(tmp, "rod.png"), os.path.join(tmp, "equation.png")
        plot(fig)
        equation_png(eq)
        pptx(os.path.join(d, "talk.pptx"), fig)
        keynote(os.path.join(d, "talk.key"), fig, eq)
        subprocess.run(["soffice", "--headless", "--convert-to", "pdf", "--outdir", tmp, os.path.join(d, "talk.pptx")],
                       check=True, capture_output=True)
        shutil.copyfile(os.path.join(tmp, "talk.pdf"), os.path.join(d, "talk.pdf"))


if __name__ == "__main__":
    beamer()
    slidev()
    quarkdown()
    deck()
    print("Built in", HERE)
