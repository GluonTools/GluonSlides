"""
Where the app reads and writes: inside the folders of the projects opened.

- The roots: the folders of the projects opened or made (registered here by
  the backend itself when it opens or makes one, never on the page's word),
  and their subfolders. A call naming another folder is refused, whatever
  the page asks: a file someone sent can't make the app read or write
  elsewhere.
- A path a project names (a figure, a data file, a query's file) must be in
  its folder. Paths are compared once links are followed (realpath): a
  symbolic link pointing outside is outside.
- A file from elsewhere comes in only as a copy (figures/, data/), from a
  file the user picked in a dialog or dropped this session, or from an
  original they trust: one they linked on this computer, or one a project
  they opened follows and they allowed (user_settings: trusted originals).
"""

import os

from . import user_settings

_roots = set()    # real paths of the projects' folders
_picked = set()   # real paths of files the user picked (dialogs, drops) this session
_trust_all = False  # gluonslides build --trust-originals: every original followed (this run)

# what the system's default app may open: documents, never programs or scripts
OPENABLE = {".html", ".htm", ".pdf", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg",
            ".csv", ".tsv", ".json", ".txt", ".md", ".gl", ".tex", ".bib", ".zip"}


class OutsideProject(PermissionError):
    pass


def real(path):
    return os.path.realpath(os.path.expanduser(str(path or "")))


def is_inside(path, folder):
    """Is `path` inside `folder` (or `folder` itself), links followed?"""
    if not path or not folder:
        return False
    p, f = real(path), real(folder)
    try:
        return p == f or os.path.commonpath([p, f]) == f
    except ValueError:  # another drive (Windows)
        return False


# ---------- the roots ----------

def allow_folder(folder):
    """A project's folder: the app may read and write in it."""
    if folder and os.path.isdir(folder):
        _roots.add(real(folder))


def allow_project_file(path):
    """The folder of a project file opened (a .gl that is there)."""
    if path and str(path).lower().endswith((".gl", ".ssproj", ".json")) and os.path.isfile(path):
        allow_folder(os.path.dirname(os.path.abspath(path)))


def in_a_root(path):
    return any(is_inside(path, r) for r in _roots)


def check_root(folder):
    """`folder` must be (in) a project's folder opened; its real path."""
    if not folder or not in_a_root(folder):
        raise OutsideProject(f"{folder or '(no folder)'}: outside the project's folder (only the folders "
                             "of the projects you open are read and written: a site's pages, included files "
                             "and data files go in its folder)")
    return real(folder)


def trust_all_originals(on=True):
    """gluonslides build --trust-originals: the user, running the build, follows every original."""
    global _trust_all
    _trust_all = bool(on)


def forget_roots():
    """(tests)"""
    global _trust_all
    _roots.clear()
    _picked.clear()
    _trust_all = False


# ---------- paths a project names ----------

def local(project_folder, path):
    """The absolute path of `path` (relative to the project, or absolute), only if it is inside
    the project's folder once links are followed; else OutsideProject, saying what to do."""
    p = str(path or "")
    if os.path.isabs(p) and real(p) in _picked:
        return p  # chosen by the user in a dialog (shown before it is copied in)
    if not project_folder:
        raise OutsideProject("Save the project first: its files are read from its folder.")
    full = os.path.abspath(p if os.path.isabs(p) else os.path.join(project_folder, p))
    if not is_inside(full, project_folder):
        raise OutsideProject(f"{os.path.basename(p) or p}: outside the project's folder. "
                             "Only files in it are read: choose it with the panel's file button (Replace…, 📄 Data file…) to copy it in.")
    return full


# ---------- files from elsewhere ----------

def picked(paths):
    """Files the user chose in a dialog or dropped: they may be copied into a project."""
    for p in paths or []:
        if p:
            _picked.add(real(p))
    return paths


def may_copy(project_folder, source):
    """May `source` be copied into the project? In it, in another project opened (an object
    copied from it), picked by the user this session, or an original they trust for it."""
    return (is_inside(source, project_folder) or in_a_root(source) or real(source) in _picked
            or is_trusted(project_folder, source))


def is_trusted(project_folder, original):
    """May the project follow `original` (re-copy it when it changes)? In the project, picked
    this session, or trusted for this project on this computer."""
    if not original:
        return False
    if _trust_all or is_inside(original, project_folder) or real(original) in _picked:
        return True
    return real(original) in user_settings.trusted_originals(real(project_folder))


def trust(project_folder, originals):
    """The originals outside the project it may follow from now on (on this computer)."""
    outside = [real(o) for o in originals or [] if o and not is_inside(o, project_folder)]
    if outside:
        user_settings.add_trusted_originals(real(project_folder), outside)


def guarded(fn):
    """An Api method whose refusals (OutsideProject) answer {"success": False, "error"}."""
    import functools

    @functools.wraps(fn)
    def call(*args, **kwargs):
        try:
            return fn(*args, **kwargs)
        except OutsideProject as e:
            return {"success": False, "error": str(e), "outside": True}
    return call


def may_open(path):
    """May the system's default app open `path`? A document (OPENABLE) or a folder, in a project's folder."""
    if not in_a_root(path):
        return False
    return os.path.isdir(path) or os.path.splitext(real(path))[1].lower() in OPENABLE
