"""Office math (OMML: <m:oMath> in a PowerPoint paragraph, Keynote's and Word's
equations) as LaTeX for KaTeX.

    omml_latex(o_math, colour_of=None, default=None) -> "\\frac{\\rho C_p}{\\lambda}"

The structures (fractions, scripts, roots, big operators, delimiters,
functions, accents, bars, braces, equation arrays, matrices) become their
LaTeX; letters and symbols their commands (∇ \\nabla, 𝐮 \\mathbf{u}); a
run's style (plain, bold, double-struck…) its \\mathrm / \\mathbf / \\mathbb.
Runs coloured other than `default` are kept as {\\color{#ff6321}…}, one
group for the parts of one colour that follow each other (`colour_of(rPr)`
gives a run's colour as #rrggbb).
"""
import re
import unicodedata

M = "{http://schemas.openxmlformats.org/officeDocument/2006/math}"
A = "{http://schemas.openxmlformats.org/drawingml/2006/main}"

SYMBOLS = {
    # Greek (ε, φ as they look: \varepsilon, \varphi)
    "α": r"\alpha", "β": r"\beta", "γ": r"\gamma", "δ": r"\delta", "ε": r"\varepsilon", "ϵ": r"\epsilon", "ζ": r"\zeta",
    "η": r"\eta", "θ": r"\theta", "ϑ": r"\vartheta", "ι": r"\iota", "κ": r"\kappa", "λ": r"\lambda", "μ": r"\mu", "ν": r"\nu",
    "ξ": r"\xi", "π": r"\pi", "ϖ": r"\varpi", "ρ": r"\rho", "ϱ": r"\varrho", "σ": r"\sigma", "ς": r"\varsigma", "τ": r"\tau",
    "υ": r"\upsilon", "φ": r"\varphi", "ϕ": r"\phi", "χ": r"\chi", "ψ": r"\psi", "ω": r"\omega",
    "Γ": r"\Gamma", "Δ": r"\Delta", "Θ": r"\Theta", "Λ": r"\Lambda", "Ξ": r"\Xi", "Π": r"\Pi", "Σ": r"\Sigma",
    "Υ": r"\Upsilon", "Φ": r"\Phi", "Ψ": r"\Psi", "Ω": r"\Omega",
    # operators, relations, arrows
    "∇": r"\nabla", "∂": r"\partial", "⋅": r"\cdot", "·": r"\cdot", "∙": r"\cdot", "×": r"\times", "÷": r"\div", "±": r"\pm",
    "∓": r"\mp", "∘": r"\circ", "⊗": r"\otimes", "⊕": r"\oplus", "∗": "*", "−": "-", "′": "'", "″": "''", "‴": "'''",
    "≤": r"\leq", "≥": r"\geq", "≠": r"\neq", "≈": r"\approx", "≃": r"\simeq", "≅": r"\cong", "≡": r"\equiv", "∼": r"\sim",
    "∝": r"\propto", "≪": r"\ll", "≫": r"\gg", "≔": r"\coloneqq", "∈": r"\in", "∉": r"\notin", "∋": r"\ni", "⊂": r"\subset",
    "⊆": r"\subseteq", "⊃": r"\supset", "⊇": r"\supseteq", "∪": r"\cup", "∩": r"\cap", "∖": r"\setminus", "∅": r"\emptyset",
    "∀": r"\forall", "∃": r"\exists", "¬": r"\neg", "∧": r"\wedge", "∨": r"\vee", "∞": r"\infty", "ℓ": r"\ell", "ℏ": r"\hbar",
    "→": r"\rightarrow", "←": r"\leftarrow", "↔": r"\leftrightarrow", "⇒": r"\Rightarrow", "⇐": r"\Leftarrow",
    "⇔": r"\Leftrightarrow", "⟶": r"\longrightarrow", "⟵": r"\longleftarrow", "↦": r"\mapsto", "⟹": r"\Longrightarrow",
    "↑": r"\uparrow", "↓": r"\downarrow", "…": r"\ldots", "⋯": r"\cdots", "⋮": r"\vdots", "⋱": r"\ddots",
    "⟨": r"\langle", "⟩": r"\rangle", "‖": r"\|", "⌈": r"\lceil", "⌉": r"\rceil", "⌊": r"\lfloor", "⌋": r"\rfloor",
    "∑": r"\sum", "∏": r"\prod", "∫": r"\int", "∬": r"\iint", "∭": r"\iiint", "∮": r"\oint", "⋃": r"\bigcup", "⋂": r"\bigcap",
    "ℝ": r"\mathbb{R}", "ℕ": r"\mathbb{N}", "ℤ": r"\mathbb{Z}", "ℚ": r"\mathbb{Q}", "ℂ": r"\mathbb{C}", "ℒ": r"\mathcal{L}",
    "°": r"^{\circ}", "\u00a0": " ", "\u2061": "", "\u2062": "", "\u2063": "", "\u200b": "",
    "{": r"\{", "}": r"\}", "#": r"\#", "%": r"\%", "$": r"\$", "_": r"\_", "^": r"\hat{}", "~": r"\sim", "\\": r"\backslash",
}
FUNCTIONS = {"sin", "cos", "tan", "cot", "sec", "csc", "arcsin", "arccos", "arctan", "sinh", "cosh", "tanh", "exp", "log", "ln",
             "lg", "min", "max", "sup", "inf", "lim", "liminf", "limsup", "arg", "det", "dim", "ker", "deg", "gcd", "Pr", "mod"}
BIG = {"∑": r"\sum", "∏": r"\prod", "∐": r"\coprod", "∫": r"\int", "∬": r"\iint", "∭": r"\iiint", "∮": r"\oint",
       "⋃": r"\bigcup", "⋂": r"\bigcap", "⋁": r"\bigvee", "⋀": r"\bigwedge", "⨁": r"\bigoplus", "⨂": r"\bigotimes"}
DELIMS = {"(": "(", ")": ")", "[": "[", "]": "]", "{": r"\{", "}": r"\}", "|": "|", "‖": r"\|", "⟨": r"\langle", "⟩": r"\rangle",
          "〈": r"\langle", "〉": r"\rangle", "⌈": r"\lceil", "⌉": r"\rceil", "⌊": r"\lfloor", "⌋": r"\rfloor", "": "."}
ACCENTS = {"\u0302": r"\hat", "\u0303": r"\tilde", "\u0304": r"\bar", "\u0305": r"\overline", "\u20d7": r"\vec", "\u0307": r"\dot",
           "\u0308": r"\ddot", "\u030c": r"\check", "\u0301": r"\acute", "\u0300": r"\grave", "\u0306": r"\breve", "\u20d6": r"\overleftarrow",
           "^": r"\hat", "~": r"\tilde", "˜": r"\tilde", "ˆ": r"\hat", "¯": r"\bar", "→": r"\vec"}
STYLES = {"p": r"\mathrm", "b": r"\mathbf", "bi": r"\boldsymbol"}
SCRIPTS = {"double-struck": r"\mathbb", "script": r"\mathcal", "fraktur": r"\mathfrak", "sans-serif": r"\mathsf", "monospace": r"\mathtt"}
ALNUM_FONTS = [("BOLD ITALIC", r"\boldsymbol"), ("BOLD SCRIPT", r"\mathcal"), ("BOLD FRAKTUR", r"\mathfrak"),
               ("SANS-SERIF", r"\mathsf"), ("MONOSPACE", r"\mathtt"), ("DOUBLE-STRUCK", r"\mathbb"), ("SCRIPT", r"\mathcal"),
               ("FRAKTUR", r"\mathfrak"), ("BOLD", r"\mathbf"), ("ITALIC", "")]

TEXT_ESCAPES = {"\\": r"\textbackslash{}", "{": r"\{", "}": r"\}"}  # inside \text{…}
MIXED = object()  # parts of several colours
BIG_OP = re.compile(r"\\(sum|prod|coprod|int|iint|iiint|oint|bigcup|bigcap|bigvee|bigwedge|bigoplus|bigotimes)(\\limits)?(_\{.*\})?")


def _matching(tex, i):
    """The index after the brace closing the one at tex[i] (escaped braces skipped), or -1."""
    depth, j = 0, i
    while j < len(tex):
        if tex[j] == "\\":
            j += 2
            continue
        depth += {"{": 1, "}": -1}.get(tex[j], 0)
        j += 1
        if depth == 0:
            return j
    return -1


def _split_colour_groups(tex):
    r"""A coloured group holding a row's & or \\ split at them, each piece in the colour
    ({\color{red}a&=b} -> {\color{red}a}&{\color{red}=b}): KaTeX can't have them inside braces."""
    out, i, head = [], 0, "{\\color{"
    while i < len(tex):
        end = _matching(tex, i) if tex.startswith(head, i) else -1
        if end < 0:
            step = 2 if tex[i] == "\\" else 1
            out.append(tex[i:i + step])
            i += step
            continue
        close = tex.index("}", i + len(head))
        colour, body = tex[i + len(head):close], _split_colour_groups(tex[close + 1:end - 1])
        pieces, k, last = [], 0, 0  # [(piece, separator after it)]
        while k < len(body):
            if body.startswith("\\\\", k):
                pieces.append((body[last:k], " \\\\ "))
                k = last = k + 2
            elif body[k] == "\\":
                k += 2
            elif body[k] == "{":
                k = max(k + 1, _matching(body, k))
            elif body[k] == "&":
                pieces.append((body[last:k], "&"))
                k = last = k + 1
            else:
                k += 1
        pieces.append((body[last:], ""))
        out.append("".join((head + colour + "}" + pc + "}" if pc.strip() else pc) + sep for pc, sep in pieces))
        i = end
    return "".join(out)




def _close(a, b):
    """Two #rrggbb colours that look the same (a step or two apart)."""
    try:
        return all(abs(int(a[i:i + 2], 16) - int(b[i:i + 2], 16)) <= 3 for i in (1, 3, 5))
    except (TypeError, ValueError, IndexError):
        return False


def _val(el, name, default=None):
    """The m:val of child m:<name> of el (None if there is no such child)."""
    if el is None:
        return default
    c = el.find(M + name)
    if c is None:
        return default
    return c.get(M + "val", default if default is not None else "")


def join(*parts):
    """LaTeX pieces put together, a space where a command's name would run into a letter."""
    out = ""
    for p in parts:
        if not p:
            continue
        if re.search(r"\\[A-Za-z]+$", out) and re.match(r"[A-Za-z]", p):
            out += " "
        out += p
    return out


def _char(ch):
    """One character as LaTeX, and the font command its math-alphanumeric form asks for."""
    if ch in SYMBOLS:
        return SYMBOLS[ch], ""
    if "\U0001d400" <= ch <= "\U0001d7ff":  # 𝐮, 𝑥, 𝔼, 𝒜…
        name = unicodedata.name(ch, "")
        base = unicodedata.normalize("NFKC", ch)
        font = next((cmd for key, cmd in ALNUM_FONTS if key in name), "")
        return SYMBOLS.get(base, base), font
    return ch, ""


def _text(t, style=None, script=None, plain_text=False):
    """A run's text as LaTeX."""
    if plain_text:  # m:nor: words, as text
        return r"\text{" + "".join(TEXT_ESCAPES.get(ch, ch) for ch in t) + "}"
    if style == "p" and re.fullmatch(r"[A-Za-z]{2,}", t):
        return "\\" + t if t in FUNCTIONS else r"\mathrm{" + t + "}"
    pieces = []  # [font command, latex]
    for ch in t:
        if ch == " ":
            continue
        latex, font = _char(ch)
        if font == "" and ch.isascii() and ch.isalpha():
            font = SCRIPTS.get(script, STYLES.get(style, ""))
        elif font == "" and ch.isascii() and ch.isdigit() and style in ("b", "bi"):
            font = r"\mathbf"
        if pieces and pieces[-1][0] == font and font:
            pieces[-1][1] += latex
        else:
            pieces.append([font, latex])
    return join(*[f"{font}{{{latex}}}" if font else latex for font, latex in pieces])


class Converter:
    def __init__(self, colour_of=None, default=None):
        self.colour_of = colour_of or (lambda rpr: None)
        self.default = (default or "").lower() or None

    # ---------- colours ----------

    def wrap(self, tex, colour):
        """tex in its colour, unless it is the text's own."""
        if colour in (None, MIXED) or colour == self.default or _close(colour, self.default) or not tex.strip():
            return tex
        return r"{\color{" + colour + "}" + tex + "}"

    @staticmethod
    def same(colours):
        """The one colour of these parts (None: no coloured part), else MIXED."""
        real = {c for c in colours if c is not None}
        return MIXED if len(real) > 1 or MIXED in real else (real.pop() if real else None)

    def seq(self, nodes):
        """A row of parts: (latex, colour); parts of one colour that follow each other in one group."""
        items = [self.node(n) for n in nodes]
        items = [(t, c) for t, c in items if t]
        colour = self.same([c for _, c in items])
        if colour is not MIXED:
            return join(*[t for t, _ in items]), colour
        out, run, run_colour = [], [], None
        for t, c in items + [("", "\0end")]:
            key = c if c is not None else run_colour  # an uncoloured part joins the group around it
            if run and key != run_colour:
                out.append(self.wrap(join(*run), run_colour))
                run = []
            run_colour = key
            run.append(t)
        return join(*out), MIXED

    def args(self, *texts_colours):
        """The arguments of a structure: in one colour, given as they are (the structure takes it);
        else each in its own."""
        colour = self.same([c for _, c in texts_colours])
        if colour is MIXED:
            return [self.wrap(t, c) for t, c in texts_colours], MIXED
        return [t for t, _ in texts_colours], colour

    def part(self, el, name):
        """Child m:<name> of el (its contents as a row)."""
        c = el.find(M + name)
        return self.seq(list(c)) if c is not None else ("", None)

    # ---------- the structures ----------

    def node(self, el):
        tag = el.tag.replace(M, "")
        handler = getattr(self, "m_" + tag, None)
        if handler is not None:
            return handler(el)
        if tag.endswith("Pr"):  # properties
            return "", None
        return self.seq(list(el))  # a container (m:e, m:num…): its contents

    def m_r(self, el):
        t = "".join(x.text or "" for x in el.findall(M + "t"))
        rpr = el.find(M + "rPr")
        style = _val(rpr, "sty")
        script = _val(rpr, "scr")
        plain_text = rpr is not None and rpr.find(M + "nor") is not None
        arpr = el.find(A + "rPr")
        if style is None and arpr is not None and arpr.get("b") in ("1", "true"):
            style = "bi" if arpr.get("i") in ("1", "true") else "b"
        colour = self.colour_of(arpr) if arpr is not None else None
        # no colour of its own: the text's (not one that joins a coloured group around it)
        return _text(t, style, script, plain_text), (colour.lower() if colour else self.default)

    def m_f(self, el):
        (num, den), colour = self.args(self.part(el, "num"), self.part(el, "den"))
        kind = _val(el.find(M + "fPr"), "type", "bar")
        if kind == "lin":
            return join(num, "/", den), colour
        if kind == "noBar":
            return r"\genfrac{}{}{0pt}{}{" + num + "}{" + den + "}", colour
        return r"\frac{" + num + "}{" + den + "}", colour

    @staticmethod
    def base(e):
        """A script's base: braced when it is more than one symbol."""
        return e if re.fullmatch(r"[A-Za-z0-9]|\\[A-Za-z]+|\\[A-Za-z]+\{[^{}]*\}", e) else "{" + e + "}"

    def m_sSup(self, el):
        (e, sup), colour = self.args(self.part(el, "e"), self.part(el, "sup"))
        return self.base(e) + "^{" + sup + "}", colour

    def m_sSub(self, el):
        (e, sub), colour = self.args(self.part(el, "e"), self.part(el, "sub"))
        return self.base(e) + "_{" + sub + "}", colour

    def m_sSubSup(self, el):
        (e, sub, sup), colour = self.args(self.part(el, "e"), self.part(el, "sub"), self.part(el, "sup"))
        return self.base(e) + "_{" + sub + "}^{" + sup + "}", colour

    def m_sPre(self, el):
        (sub, sup, e), colour = self.args(self.part(el, "sub"), self.part(el, "sup"), self.part(el, "e"))
        return "{}_{" + sub + "}^{" + sup + "}" + e, colour

    def m_rad(self, el):
        (deg, e), colour = self.args(self.part(el, "deg"), self.part(el, "e"))
        hide = _val(el.find(M + "radPr"), "degHide") in ("1", "on", "true")
        return (r"\sqrt{" if hide or not deg else r"\sqrt[" + deg + "]{") + e + "}", colour

    def m_nary(self, el):
        pr = el.find(M + "naryPr")
        op = _val(pr, "chr", "∫") or "∫"
        (sub, sup, e), colour = self.args(self.part(el, "sub"), self.part(el, "sup"), self.part(el, "e"))
        tex = BIG.get(op, SYMBOLS.get(op, op))
        if _val(pr, "limLoc") == "undOvr" and tex in (r"\int", r"\iint", r"\iiint", r"\oint"):
            tex += r"\limits"
        if sub and _val(pr, "subHide") not in ("1", "on", "true"):
            tex += "_{" + sub + "}"
        if sup and _val(pr, "supHide") not in ("1", "on", "true"):
            tex += "^{" + sup + "}"
        return join(tex, e), colour

    def m_d(self, el):
        pr = el.find(M + "dPr")
        beg, end, sep = (_val(pr, k, d) for k, d in (("begChr", "("), ("endChr", ")"), ("sepChr", "|")))
        parts = [self.seq(list(e)) for e in el.findall(M + "e")]
        texts, colour = self.args(*parts) if parts else ([], None)
        # a bracket \left can't take (⟦, ⦃…): written as it is around \left. … \right.
        sep_tex = (r"\middle" + DELIMS[sep]) if sep in DELIMS else SYMBOLS.get(sep, sep)
        inner = join(*[x for i, t in enumerate(texts) for x in (sep_tex if i else "", t)])
        if not inner and not beg and not end:
            return "", None
        left = (r"\left" + DELIMS[beg],) if beg in DELIMS else (SYMBOLS.get(beg, beg), r"\left.")
        right = (r"\right" + DELIMS[end],) if end in DELIMS else (r"\right.", SYMBOLS.get(end, end))
        return join(*left, inner, *right), colour

    def m_func(self, el):
        (name, e), colour = self.args(self.part(el, "fName"), self.part(el, "e"))
        bare = re.sub(r"\\mathrm\{([A-Za-z]+)\}", r"\1", name)
        if re.fullmatch(r"[A-Za-z]+", bare):
            name = "\\" + bare if bare in FUNCTIONS else r"\operatorname{" + bare + "}"
        return join(name, e), colour

    def m_limLow(self, el):
        (e, lim), colour = self.args(self.part(el, "e"), self.part(el, "lim"))
        if BIG_OP.fullmatch(e):  # a sum with its limits as Keynote writes it: \sum_{i=1}
            return e + "_{" + lim + "}", colour
        if lim.strip("{} ") in ("¯", "_", "\u0332", "\\_"):  # a lone bar below: underlined
            return r"\underline{" + e + "}", colour
        if re.fullmatch(r"\\(lim|min|max|sup|inf|arg\\,?min|arg\\,?max|liminf|limsup)|\\operatorname\{\w+\}", e):
            return e + "_{" + lim + "}", colour
        return r"\underset{" + lim + "}{" + e + "}", colour

    def m_limUpp(self, el):
        (e, lim), colour = self.args(self.part(el, "e"), self.part(el, "lim"))
        if BIG_OP.fullmatch(e) and "^" not in e:  # \sum_{i=1}^{N}
            return e + "^{" + lim + "}", colour
        mark = lim.strip("{} ")
        if mark in ACCENTS:  # a lone hat, tilde, arrow above: an accent (as Keynote writes û)
            return ACCENTS[mark] + "{" + e + "}", colour
        return r"\overset{" + lim + "}{" + e + "}", colour

    def m_acc(self, el):
        ch = _val(el.find(M + "accPr"), "chr", "\u0302") or "\u0302"
        e, colour = self.part(el, "e")
        cmd = ACCENTS.get(ch, r"\hat")
        if cmd in (r"\hat", r"\tilde") and len(re.sub(r"\\[A-Za-z]+\s*|[{}]", "x", e)) > 1:
            cmd = r"\widehat" if cmd == r"\hat" else r"\widetilde"
        return cmd + "{" + e + "}", colour

    def m_bar(self, el):
        e, colour = self.part(el, "e")
        return (r"\underline{" if _val(el.find(M + "barPr"), "pos", "top") == "bot" else r"\overline{") + e + "}", colour

    def m_groupChr(self, el):
        pr = el.find(M + "groupChrPr")
        ch = _val(pr, "chr", "⏟") or "⏟"
        e, colour = self.part(el, "e")
        if ch in ACCENTS and ch not in ("→",):  # a combining hat, tilde… over it (as Keynote writes accents)
            return ACCENTS[ch] + "{" + e + "}", colour
        if ch in ("⏞", "︷"):
            return r"\overbrace{" + e + "}", colour
        if ch in ("⏟", "︸"):
            return r"\underbrace{" + e + "}", colour
        arrow = SYMBOLS.get(ch, ch)
        return (r"\overset{" + arrow + "}{" + e + "}" if _val(pr, "pos", "bot") == "top" else r"\underset{" + arrow + "}{" + e + "}"), colour

    def m_box(self, el):
        return self.part(el, "e")

    def m_borderBox(self, el):
        e, colour = self.part(el, "e")
        return r"\boxed{" + e + "}", colour

    def m_phant(self, el):
        e, colour = self.part(el, "e")
        return r"\phantom{" + e + "}", colour

    def m_eqArr(self, el):
        rows = [self.seq(list(e)) for e in el.findall(M + "e")]
        texts, colour = self.args(*rows) if rows else ([], None)
        if not any("&" in t for t in texts):  # rows on the left, as Office shows them
            texts = ["&" + t for t in texts]
        return r"\begin{aligned}" + _split_colour_groups(r" \\ ".join(texts)) + r"\end{aligned}", colour

    def m_m(self, el):
        rows, colours = [], []
        for mr in el.findall(M + "mr"):
            cells = [self.seq(list(e)) for e in mr.findall(M + "e")]
            colours += [c for _, c in cells]
            rows.append(cells)
        colour = self.same(colours)
        body = r" \\ ".join(" & ".join(t if colour is not MIXED else self.wrap(t, c) for t, c in cells) for cells in rows)
        # its placeholders hidden: an aligned written as a matrix (Keynote's align: an empty first column for &)
        if _val(el.find(M + "mPr"), "plcHide") in ("1", "on", "true"):
            return r"\begin{aligned}" + body + r"\end{aligned}", colour
        return r"\begin{matrix}" + body + r"\end{matrix}", colour

    def m_oMath(self, el):
        return self.seq(list(el))

    def m_oMathPara(self, el):
        maths = [self.m_oMath(o) for o in el.findall(M + "oMath")]
        texts, colour = self.args(*maths) if maths else ([], None)
        if len(texts) > 1:  # equations one under the other: their rows lined up on the left, or each centred
            # (Office's default, centerGroup: the block centred, its rows lined up on the left)
            if _val(el.find(M + "oMathParaPr"), "jc") == "center":
                return r"\begin{gathered}" + r" \\ ".join(texts) + r"\end{gathered}", colour
            return r"\begin{aligned}" + r" \\ ".join("&" + t for t in texts) + r"\end{aligned}", colour
        return (texts[0] if texts else ""), colour


def _escape_amp(tex):
    """An & outside an aligned / matrix is a character, not a column."""
    out, depth = [], 0
    for piece in re.split(r"(\\begin\{(?:aligned|matrix|gathered)\}|\\end\{(?:aligned|matrix|gathered)\})", tex):
        if piece.startswith("\\begin{"):
            depth += 1
        elif piece.startswith("\\end{"):
            depth -= 1
        elif depth == 0:
            piece = re.sub(r"(?<!\\)&", r"\\&", piece)
        out.append(piece)
    return "".join(out)


def omml_latex(o_math, colour_of=None, default=None):
    """An <m:oMath> or <m:oMathPara> as LaTeX (in its colours: those other than `default`)."""
    conv = Converter(colour_of, default)
    tex, colour = conv.node(o_math)
    tex = conv.wrap(tex, colour)
    return _escape_amp(re.sub(r"\s+", " ", tex).strip())
