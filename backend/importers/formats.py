"""The formats a talk is imported from: one table that the rest reads (the dialog's
file filter, the formats named in messages, where a compiled PDF of the talk can be).
The page has its own copy for its icons (ui/formatIcons.js), checked against this one
by the tests.

    FORMATS       each: id, label, ext, pdf_folders, pdf_names
    SUPPORTED     every extension a talk can be given in (archives included)
    BY_EXT        ext -> Format
    file_filter() the open dialog's filter
    names()       "a Beamer .tex, a Slidev .md, …" for messages
"""

from collections import namedtuple

# pdf_folders: subfolders the tool writes its PDF into; pdf_names: names its PDF export takes
Format = namedtuple("Format", "id label ext pdf_folders pdf_names")

FORMATS = (
    Format("beamer", "Beamer", ".tex", (), ()),
    Format("slidev", "Slidev", ".md", (), ("slides-export",)),
    Format("quarkdown", "Quarkdown", ".qd", ("quarkdown-output", "output"), ()),
    Format("pptx", "PowerPoint", ".pptx", (), ()),
    Format("key", "Keynote", ".key", (), ()),
    Format("pdf", "PDF", ".pdf", (), ()),
)
ARCHIVES = (".zip",)  # a zipped project of a source format (Overleaf's download, a zipped folder)
SOURCE_EXTS = (".tex", ".md", ".qd")  # what a zip can hold
SUPPORTED = tuple(f.ext for f in FORMATS) + ARCHIVES
BY_EXT = {f.ext: f for f in FORMATS}


def file_filter():
    """The open dialog's file types: every talk at once (several files: a split talk and its PDF)."""
    return ("Talks (" + ";".join("*" + e for e in SUPPORTED) + ")", "All Files (*.*)")


def names():
    """The formats as a message names them."""
    parts = [f"a {f.label} {f.ext}" if f.label.upper() != f.ext[1:].upper() else f"a {f.ext}" for f in FORMATS]
    last_source = max(i for i, f in enumerate(FORMATS) if f.ext in SOURCE_EXTS)
    parts[last_source] += " (or a .zip of one of these)"
    return ", ".join(parts[:-1]) + " or " + parts[-1]
