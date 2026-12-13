"""Import an existing talk as a new GluonSlides project.

    import_talk(source, parent_folder, name, options)

source: a Beamer .tex, a Slidev .md, a Quarkdown .qd, a .zip of one of those projects (Overleaf's
download), a PowerPoint .pptx, a Keynote .key, or a .pdf; or several of those paths at
once, folders included (a talk split over many .tex / .md files: the
main one is found, the others are read from where they are). Creates
<parent>/<name>/ with figures/ (copied), macros.tex and bibliography.bib,
and returns the slides (see model.py); the page builds the project from
them and writes the .gl.
"""

import os
import re
import shutil
import tempfile
import zipfile

from ..project_io import project_paths, safe_name
from . import model
from .formats import BY_EXT, SOURCE_EXTS, SUPPORTED, names as format_names

SAME_DECK = 0.4  # mean share of a slide's words on its PDF page: the deck's own PDF, not another talk's


def _safe_extract(zf, dest):
    """Extract a zip without letting entries escape `dest` (../, absolute paths)."""
    root = os.path.realpath(dest)
    for info in zf.infolist():
        target = os.path.realpath(os.path.join(dest, info.filename))
        if not (target == root or target.startswith(root + os.sep)):
            continue
        if info.is_dir():
            os.makedirs(target, exist_ok=True)
            continue
        os.makedirs(os.path.dirname(target), exist_ok=True)
        with zf.open(info) as src, open(target, "wb") as out:
            shutil.copyfileobj(src, out)


def _is_main_tex(path):
    try:
        with open(path, encoding="utf-8", errors="replace") as f:
            text = f.read()
    except OSError:
        return False
    return "\\documentclass" in text and "\\begin{document}" in text


def _slidev_entry(mds):
    """The Slidev entry among .md files: slides.md (or the usual names), else one with a front matter."""
    for name in ("slides.md", "presentation.md", "index.md"):
        for p in mds:
            if os.path.basename(p).lower() == name:
                return p
    for p in mds:
        try:
            with open(p, encoding="utf-8", errors="replace") as f:
                if f.read(4) == "---\n":
                    return p
        except OSError:
            continue
    return mds[0] if mds else None


def resolve_sources(source):
    """What to import from `source` (a path, or a list of files / folders):
    {"path": file to convert, "ext": its kind, "pdfs": candidate compiled
    PDFs of it (given along, or next to the main .tex / .md)} or {"error"}.
    A .zip stays a .zip (extracted later)."""
    paths = [os.path.abspath(p) for p in ([source] if isinstance(source, str) else [p for p in (source or []) if p])]
    if not paths:
        return {"error": "Choose the talk to import."}
    missing = [p for p in paths if not os.path.exists(p)]
    if missing:
        return {"error": f"File not found: {missing[0]}"}
    files = [p for p in paths if os.path.isfile(p)]
    folders = [p for p in paths if os.path.isdir(p)]
    by_ext = lambda e: [p for p in files if p.lower().endswith(e)]
    pdfs = by_ext(".pdf")

    def with_pdf(main, ext):
        """Candidate compiled PDFs of the talk, best first: given along, or
        next to the main file (not in subfolders: those are figures). The
        ground-truth step checks they really are the talk."""
        stem = os.path.splitext(os.path.basename(main))[0].lower()
        here = os.path.dirname(main)
        near = sorted(os.path.join(here, f) for f in os.listdir(here) if f.lower().endswith(".pdf"))
        fmt = BY_EXT[ext]
        for sub in fmt.pdf_folders:  # where the tool writes its PDF (Quarkdown: quarkdown-output/)
            for root, _dirs, names in os.walk(os.path.join(here, sub)):
                near += sorted(os.path.join(root, f) for f in names if f.lower().endswith(".pdf"))
        cands = []
        for p in pdfs + near:
            if p not in cands:
                cands.append(p)
        # given along first, then the one named like the talk
        cands.sort(key=lambda p: (p not in pdfs, os.path.splitext(os.path.basename(p))[0].lower() not in (stem, *fmt.pdf_names)))
        return {"path": main, "ext": ext, "pdfs": cands}

    # one file: as it is (a lone PDF is the talk itself)
    if len(paths) == 1 and files:
        ext = os.path.splitext(files[0])[1].lower()
        if ext not in SUPPORTED:
            return {"error": f"Choose {format_names()}."}
        if ext == ".tex":
            return with_pdf(files[0], ext) if _is_main_tex(files[0]) else {"path": files[0], "ext": ext, "pdfs": []}
        if ext in (".md", ".qd", ".pptx"):  # a PowerPoint's PDF: pictures of what can't be converted
            return with_pdf(files[0], ext)
        return {"path": files[0], "ext": ext, "pdfs": []}

    # a Keynote package (a folder named .key: older Keynote, or not saved as one file)
    for folder in folders:
        if folder.rstrip("/\\").lower().endswith(".key"):
            return {"path": folder, "ext": ".key", "pdfs": []}

    # several files, or folders: the main .tex, else the Slidev entry, else a zip / pptx / key / pdf
    from .beamer import find_main_tex
    from .slidev import find_entry
    mains = [p for p in by_ext(".tex") if _is_main_tex(p)]
    for folder in folders:
        m = find_main_tex(folder)
        if m:
            mains.append(m)
    if mains:
        return with_pdf(mains[0], ".tex")
    from .quarkdown import find_entry as find_qd
    qd = by_ext(".qd")
    for folder in folders:
        if not qd and find_qd(folder):
            qd = [find_qd(folder)]
    if qd:
        mains_qd = [p for p in qd if os.path.basename(p).lower() == "main.qd"] or qd
        return with_pdf(mains_qd[0], ".qd")
    entry = _slidev_entry(by_ext(".md"))
    for folder in folders:
        entry = entry or find_entry(folder)
    if entry:
        return with_pdf(entry, ".md")
    if by_ext(".key") and by_ext(".pptx"):
        # a Keynote talk and its PowerPoint export: the .key first, the .pptx fills its gaps
        return dict(with_pdf(by_ext(".key")[0], ".key"), companion=by_ext(".pptx")[0])
    for ext in (".zip", ".pptx", ".key", ".pdf"):
        found = by_ext(ext)
        if found:
            return with_pdf(found[0], ext) if ext in (".pptx", ".key") else {"path": found[0], "ext": ext, "pdfs": []}
    if by_ext(".tex"):
        return {"error": "None of these .tex files is the main one (with \\documentclass and \\begin{document}): add it too."}
    return {"error": "No talk found there: a Beamer .tex, a Slidev slides.md, a Quarkdown .qd, a .zip, a .pptx, a Keynote .key or a .pdf."}


EXAMPLES = [  # the import dialog's "Try an example" (examples/imports/build_examples.py builds them): id, label, project name, files
    ("beamer", "Beamer (.tex with its PDF)", "Heat in a rod - Beamer", ["beamer/talk.tex", "beamer/talk.pdf"]),
    ("slidev", "Slidev (slides.md)", "Heat in a rod - Slidev", ["slidev/slides.md"]),
    ("quarkdown", "Quarkdown (.qd with its PDF)", "Heat in a rod - Quarkdown", ["quarkdown/main.qd", "quarkdown/talk.pdf"]),
    ("pptx", "PowerPoint (.pptx with its PDF)", "Heat in a rod - PowerPoint", ["deck/talk.pptx", "deck/talk.pdf"]),
    ("key", "Keynote (.key alone)", "Heat in a rod - Keynote", ["deck/talk.key"]),
    ("key-pptx-pdf", "Keynote + its .pptx + its PDF (all together)", "Heat in a rod - Keynote PowerPoint PDF",
     ["deck/talk.key", "deck/talk.pptx", "deck/talk.pdf"]),
    ("pdf", "PDF (a Beamer talk's)", "Heat in a rod - PDF", ["beamer/talk.pdf"]),
]


def examples_dir():
    from .. import APP_DIR
    return os.path.join(str(APP_DIR), "examples", "imports")


def import_examples():
    """The example talks: [{id, label, name, paths}] (those whose files are there)."""
    base = examples_dir()
    out = []
    for ident, label, name, rels in EXAMPLES:
        paths = [os.path.join(base, *r.split("/")) for r in rels]
        if all(os.path.isfile(p) for p in paths):
            out.append({"id": ident, "label": label, "name": name, "paths": paths})
    return out


def _is_example(path):
    root = os.path.realpath(examples_dir())
    return os.path.realpath(path).startswith(root + os.sep)


class NeedsExtra(Exception):
    """The import needs a component downloaded first (asked in the dialog)."""

    def __init__(self, extra, message, error):
        super().__init__(error)
        self.extra, self.message, self.error = extra, message, error


def _convert(path, ext, folder, found, pdfs, options, linked=True):
    """One talk converted into `folder`, checked against its compiled PDF: (result, the PDF used or why not)."""
    if ext == ".tex":
        from .beamer import import_beamer
        result = import_beamer(path, folder, linked=linked)
        return result, _apply_ground_truth(result, pdfs, folder)
    if ext == ".md":
        from .slidev import import_slidev
        result = import_slidev(path, folder, linked=linked)
        return result, _apply_ground_truth(result, pdfs, folder)
    if ext == ".qd":
        from .quarkdown import import_quarkdown
        result = import_quarkdown(path, folder, linked=linked)
        return result, _apply_ground_truth(result, pdfs, folder)
    from .model import finish_fallbacks
    if ext == ".key":
        from .keynote import import_keynote
        result = import_keynote(path, folder)
        if found.get("companion"):  # its PowerPoint export fills its gaps
            _fill_from_pptx(result, found["companion"], folder)
        used = _pptx_pictures_from_pdf(result, pdfs, folder)
        if found.get("companion"):
            finish_fallbacks(result)
        return result, used
    if ext == ".pptx":
        from .pptx import import_pptx
        result = import_pptx(path, folder)
        used = _pptx_pictures_from_pdf(result, pdfs, folder)
        finish_fallbacks(result)
        return result, used
    from . import extras
    if extras.load_pymupdf() is None:
        raise NeedsExtra("pymupdf", extras.PYMUPDF_MESSAGE, "PDF import needs an extra component.")
    from .pdf import import_pdf
    return import_pdf(path, folder, mode=options.get("pdfMode", "editable")), ""


def import_talk(source, parent_folder, name, options=None):
    from . import progress
    progress.report("Starting", 0, 0)
    try:
        return _import_talk(source, parent_folder, name, options)
    finally:
        progress.reset()


def _import_talk(source, parent_folder, name, options=None):
    from . import progress
    options = options or {}
    found = resolve_sources(source)
    if found.get("error"):
        return {"success": False, "error": found["error"]}
    source, ext = found["path"], found["ext"]
    # Pictures of equations read back to LaTeX (PowerPoint, PDF): an optional component
    want_equations = bool(options.get("equations")) and ext in (".pptx", ".pdf")
    if want_equations:
        from . import extras as _extras
        if _extras.load_equation_reader() is None:
            return {"success": False, "needs_extra": "equations", "extra_message": _extras.EQUATIONS_MESSAGE,
                    "error": "Recognising equations needs an extra component."}
    ground_truth = found.get("pdfs", []) if options.get("usePdf", True) else []
    target = os.path.join(parent_folder or "", safe_name(name))
    if os.path.isdir(target) and os.listdir(target):
        return {"success": False, "error": "A folder with this name already exists there: choose another name."}
    paths = project_paths(parent_folder, name)
    if not paths.get("success"):
        return paths
    folder = paths["folder"]

    def failed(res):
        """The import gave nothing: its folder (made for it, empty before) goes, so the name stays free."""
        shutil.rmtree(folder, ignore_errors=True)
        return res
    try:
        if ext == ".zip":
            with tempfile.TemporaryDirectory(prefix="gluon-import-") as tmp:
                progress.report("Unpacking the zip", 0, 0)
                with zipfile.ZipFile(source) as zf:
                    _safe_extract(zf, tmp)
                inner = resolve_sources([tmp])
                if inner.get("error") or inner["ext"] not in SOURCE_EXTS:
                    return failed({"success": False, "error": "No LaTeX document (\\documentclass ... \\begin{document}), Slidev slides.md or Quarkdown .qd in the zip."})
                pdfs = inner.get("pdfs", []) if options.get("usePdf", True) else []
                result, ground_truth_used = _convert(inner["path"], inner["ext"], folder, inner, pdfs, options, linked=False)
        else:  # a source's figures linked to the talk's (not to the app's examples)
            result, ground_truth_used = _convert(source, ext, folder, found, ground_truth, options, linked=not _is_example(source))
    except NeedsExtra as e:
        return failed({"success": False, "needs_extra": e.extra, "extra_message": e.message, "error": e.error})
    except ImportError as e:
        return failed({"success": False, "error": f"Missing component for this import: {e}", "missing": str(e)})
    except Exception as e:  # a converter bug must not leave the app stuck
        return failed({"success": False, "error": f"Could not import {os.path.basename(source)}: {type(e).__name__}: {e}"})
    if not result.get("slides"):
        return failed({"success": False, "error": "No slides were found in that file."})
    if want_equations:
        from . import extras as _extras
        from .equations import recognise_equations
        reader = _extras.load_equation_reader()
        if reader is not None:
            n = recognise_equations(result, folder, reader, lambda i, t: progress.report("Reading the equations", i, t))
            if n:
                result.setdefault("warnings", []).append(
                    f"{n} picture{'s' if n > 1 else ''} of equations turned into LaTeX (named “Recognised equation”): check them; "
                    "the pictures are still in figures/.")
    # references written as text -> \cite and bibliography.bib (Beamer cites already)
    if ext != ".tex" and not re.search(r"@\w+\s*\{", result.get("bib") or ""):
        try:
            from .references import cite_references
            refs = cite_references(result, lookup=bool(options.get("lookupReferences")),
                                   report=lambda i, t: progress.report("Looking up the references", i, t))
            if refs["entries"]:
                online = f"; {refs['completed']} completed from Crossref" if options.get("lookupReferences") else \
                    " (tick “Look up references online” to complete them from Crossref)"
                result.setdefault("warnings", []).append(
                    f"{refs['entries']} reference{'s' if refs['entries'] > 1 else ''} found in the text, now in bibliography.bib"
                    + (f"; {refs['cites']} in the slides became \\cite (author-year)" if refs["cites"] else "") + online + ": check them.")
        except Exception as e:  # never lose the import for this
            result.setdefault("warnings", []).append(f"Could not read the references: {type(e).__name__}: {e}")
    # Slidev's v-marks not drawn (no PDF, or their words not found in it)
    left = sum(len(s.pop("marks", None) or []) for s in result.get("slides") or [])
    if left:
        result.setdefault("warnings", []).append(
            f"{left} v-mark{'s' if left > 1 else ''} (circles, boxes, underlines drawn on words) not drawn: "
            "they are placed from the compiled PDF, where their words are.")
    try:
        _talk_fonts(result, folder)
    except Exception as e:  # never lose the import for this
        result.setdefault("warnings", []).append(f"Could not look at the talk's fonts: {type(e).__name__}: {e}")
    out = {"success": True, "path": paths["path"], "folder": folder, "project": result, "source": source}
    if ext in (".tex", ".md", ".qd", ".zip", ".pptx", ".key"):
        out["ground_truth"] = ground_truth_used
    return out


GENERIC_FAMILIES = {"sans-serif", "serif", "monospace", "cursive", "fantasy", "system-ui", "inherit", ""}
FAMILY_IN_TEXT = re.compile(r'fontFamily:(?:"([^"]+)"|([^\s{}"]+))')


def fonts_used(result):
    """The font families the imported talk uses (its texts' and their words'), most used first."""
    count = {}

    def add(family, n=1):
        first = str(family or "").split(",")[0].strip().strip("'\"")
        if first.lower() not in GENERIC_FAMILIES:
            count[first] = count.get(first, 0) + n

    def visit(elements):
        for el in elements or []:
            text = el.get("content") or ""
            add(el.get("fontFamily"), max(1, len(text)))
            for m in FAMILY_IN_TEXT.finditer(text):
                add(m.group(1) or m.group(2))
            visit(el.get("children"))
            for col in el.get("columns") or []:
                for m in FAMILY_IN_TEXT.finditer(col.get("content") or ""):
                    add(m.group(1) or m.group(2))
    for s in result.get("slides") or []:
        visit(s.get("elements"))
    for m in result.get("masters") or []:
        visit(m.get("elements"))
    return sorted(count, key=count.get, reverse=True)


def _talk_fonts(result, folder):
    """The talk's fonts travel with it: each family installed here with an open licence
    (OFL, Apache…) is copied into the project's fonts/ (regular, bold, italics); one that
    is neither built in nor installed is named in a warning, with what draws it meanwhile."""
    from .. import fonts as F
    here = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    builtin_dir = os.path.join(here, "libs", "fonts")
    # Fontsource files: <id>-latin-400-normal.woff2…
    builtin = {re.sub(r"-(latin|cyrillic|greek|vietnamese)\b.*$", "", f) for f in os.listdir(builtin_dir)} if os.path.isdir(builtin_dir) else set()
    copied, missing = [], []
    for family in fonts_used(result):
        if family.lower().replace(" ", "-") in builtin:
            continue
        found = [(style, path) for style, path in F._system_font_candidates(family) if os.path.isfile(path)]
        if not found:
            missing.append(family)
            continue
        if not F.font_license(found[0][1]).get("open"):
            continue  # stays a font of this computer (exports embed it where its licence allows)
        faces = {}  # regular / bold, upright / italic: the first file of each
        for style_name, path in found:
            weight, style = F._weight_style(style_name)
            if weight in (400, 700):
                faces.setdefault(("bold" if weight >= 600 else "regular", style), path)
        F.import_font_files(folder, sorted(set(faces.values())) or [found[0][1]])
        copied.append(family)
    result["fonts"] = {"copied": copied, "missing": missing}
    if missing:
        names = ", ".join(missing[:6]) + (" …" if len(missing) > 6 else "")
        result.setdefault("warnings", []).append(
            f"Font{'s' if len(missing) > 1 else ''} not on this computer: {names}. The texts in "
            f"{'them' if len(missing) > 1 else 'it'} are drawn in a similar font meanwhile; install "
            f"{'them' if len(missing) > 1 else 'it'} or add the font files in Project settings → Fonts.")


def _apply_ground_truth(result, pdfs, folder):
    """Corrects the converted slides with the compiled PDF (see groundtruth.py).
    Returns the PDF's name when it was used, "" when there was none, or why not."""
    if not pdfs or not result.get("slides"):
        return ""
    from . import extras
    if extras.load_pymupdf() is None:
        result.setdefault("warnings", []).append(
            f"{os.path.basename(pdfs[0])} was not used to check the layout: that needs the PDF component (import a PDF once to get it).")
        return "needs-pymupdf"
    from .groundtruth import align_with_pdf
    failed = False
    for pdf in pdfs:  # the next candidate when one can't be read
        try:
            if align_with_pdf(result, pdf, folder):
                return os.path.basename(pdf)
        except Exception as e:  # never lose the import for this
            result.setdefault("warnings", []).append(f"Could not compare with {os.path.basename(pdf)}: {type(e).__name__}: {e}")
            failed = True
    return "failed" if failed else ""


def _fill_from_pptx(result, pptx, folder):
    """The Keynote's gaps filled from its PowerPoint export (see combine.py), noted in the warnings."""
    from . import progress
    from .combine import fill_from_pptx
    from .pptx import import_pptx
    progress.report(f"Reading {os.path.basename(pptx)}", 0, 0)
    try:
        with tempfile.TemporaryDirectory(prefix="gluon-pptx-") as tmp:
            note = fill_from_pptx(result, import_pptx(pptx, tmp), tmp, folder, os.path.basename(pptx))
    except Exception as e:  # never lose the Keynote import for this
        note = f"{os.path.basename(pptx)} was not used: {type(e).__name__}: {e}"
    result.setdefault("warnings", []).append(note)


def _pptx_pictures_from_pdf(result, pdfs, folder):
    """A PowerPoint or Keynote deck exported as PDF, slides and pages one to one
    (hidden slides are not exported):
      - what the import could not convert (charts, SmartArt, .emf pictures) is cut
        from the PDF page of its slide, at the same place;
      - each text gets the box of its words on the page (`ink`), where the editor
        then puts what it draws (core/inkFit.js), and the page's colour if it is all one.
    Returns the PDF's name when it was used."""
    if not pdfs or not result.get("slides"):
        return ""
    from . import extras
    if extras.load_pymupdf() is None:
        result.setdefault("warnings", []).append(
            f"{os.path.basename(pdfs[0])} was not used to place the texts as shown there: that needs the PDF component (import a PDF once to get it).")
        return "needs-pymupdf"
    from . import progress
    from .groundtruth import Page, mark_ink, save_region, slide_words, words
    fitz = extras.load_pymupdf()
    shown = [s for s in result["slides"] if not s.get("hidden")]
    for pdf in pdfs:
        try:
            doc = fitz.open(pdf)
        except Exception:
            continue
        try:
            # hidden slides are usually left out of the PDF (PowerPoint), sometimes not (Google Slides)
            slides = shown if doc.page_count == len(shown) else result["slides"]
            if doc.page_count != len(slides) or doc[0].rect.width <= doc[0].rect.height:
                continue
            same = [len(sw & set(words(doc[i].get_text()))) / len(sw)
                    for i, sw in enumerate(slide_words(s) for s in slides) if sw]
            if same and sum(same) / len(same) < SAME_DECK:
                continue  # another talk
            scale = (result.get("width") or model.SLIDE_W) / doc[0].rect.width
            got, inked = [], 0
            for i, s in enumerate(slides):
                progress.report(f"Comparing with {os.path.basename(pdf)}", i, len(slides))
                for e in s.get("elements") or []:
                    if e.get("type") == "figure" and e.get("missing"):
                        rel = re.sub(r"\.(emf|wmf)$", ".png", e["filePath"], flags=re.I)
                        save_region(doc[i], (e["x"], e["y"], e["x"] + e["width"], e["y"] + e["height"]), scale, folder, rel)
                        e["filePath"] = rel
                        got.append(e.pop("missing"))
                inked += mark_ink(s.get("elements") or [], Page(doc[i], scale))
            if got:
                result.setdefault("warnings", []).append(
                    f"{len(got)} chart{'s' if len(got) > 1 else ''} / object{'s' if len(got) > 1 else ''} not converted shown as "
                    f"pictures from {os.path.basename(pdf)}.")
            result["groundTruth"] = {"pdf": os.path.basename(pdf), "slides": len(slides), "texts": 0,
                                     "figures": len(got), "recovered": len(got), "inked": inked}
            return os.path.basename(pdf)
        finally:
            doc.close()
    return ""
