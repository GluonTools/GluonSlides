"""What the start screen manages besides opening projects.

Downloaded components (backend/importers/extras.py, backend/translator.py), in the
user's data folder: how much space each takes, and removing one (it is downloaded
again when needed).

    extras_usage()            -> {"success", "items": [{id, label, detail, bytes}], "total"}
    remove_extra(id)          -> {"success"} / {"success": False, "error"}

A project deleted for good (after the start screen asked): its folder, only when it
is the project's own folder.

    project_delete_info(path) -> {"success", "folder", "files", "bytes"} / {"success": False, "error"}
    delete_project(path)      -> {"success", "folder"} / {"success": False, "error"}
"""

import glob
import os
import re
import shutil
import sys

LANGUAGES = {"en": "English", "fr": "French", "de": "German", "es": "Spanish", "it": "Italian", "pt": "Portuguese",
             "pb": "Portuguese (Brazil)", "nl": "Dutch", "zh": "Chinese", "zt": "Chinese (traditional)", "ja": "Japanese",
             "ko": "Korean", "ru": "Russian", "ar": "Arabic", "pl": "Polish", "sv": "Swedish", "tr": "Turkish",
             "uk": "Ukrainian", "ca": "Catalan", "el": "Greek", "cs": "Czech", "da": "Danish", "fi": "Finnish",
             "hi": "Hindi", "id": "Indonesian", "ga": "Irish", "hu": "Hungarian", "ro": "Romanian", "sk": "Slovak"}


def folder_size(path):
    """Bytes and files under `path` (links not followed)."""
    total = files = 0
    for root, dirs, names in os.walk(path):
        for n in names:
            p = os.path.join(root, n)
            try:
                if not os.path.islink(p):
                    total += os.path.getsize(p)
                    files += 1
            except OSError:
                pass
    return total, files


# ---------- downloaded components ----------

def _components():
    """{id: (label, detail, [paths])} of what is downloaded now."""
    from .importers import extras
    base = extras.extras_dir()
    out = {}
    pdf = sorted(glob.glob(os.path.join(base, "pymupdf-*")))
    if pdf:
        out["pymupdf"] = ("PDF import", "PyMuPDF: reads PDFs (imports, a compiled PDF used to place things)", pdf)
    eq = os.path.join(base, "equations")
    if os.path.isdir(eq):
        out["equations"] = ("Equations reader", "The model (ONNX) that turns pictures of equations into LaTeX", [eq])
    tr = os.path.join(base, "translate")
    engine = [p for p in (os.path.join(tr, "site"), os.path.join(tr, "index.json")) if os.path.exists(p)]
    if engine:
        out["translate"] = ("Translator", "The offline translation engine (its language models below)", engine)
    for model in sorted(glob.glob(os.path.join(tr, "models", "*_*"))):
        a, _, b = os.path.basename(model).partition("_")
        out[f"translate-model:{a}_{b}"] = (f"Translation {LANGUAGES.get(a, a)} → {LANGUAGES.get(b, b)}",
                                           "A language model of the offline translator", [model])
    return out


def extras_usage():
    try:
        items = []
        for ident, (label, detail, paths) in _components().items():
            size = sum(folder_size(p)[0] if os.path.isdir(p) else os.path.getsize(p) for p in paths)
            items.append({"id": ident, "label": label, "detail": detail, "bytes": size})
        return {"success": True, "items": items, "total": sum(i["bytes"] for i in items)}
    except Exception as e:
        return {"success": False, "error": str(e), "items": [], "total": 0}


def remove_extra(ident):
    """Removes one downloaded component (only those listed by extras_usage)."""
    found = _components().get(str(ident))
    if not found:
        return {"success": False, "error": "This component is not downloaded."}
    try:
        for p in found[2]:
            if os.path.isdir(p):
                shutil.rmtree(p)
            else:
                os.remove(p)
    except OSError as e:
        hint = " Close GluonSlides and try again (it is in use)." if sys.platform == "win32" else ""
        return {"success": False, "error": f"Could not remove it: {e}.{hint}"}
    if ident == "equations":
        from .importers import extras
        extras._reader = None  # loaded again (downloaded first) when next needed
    return {"success": True}


# ---------- deleting a project ----------

COMMON_FOLDERS = {"desktop", "documents", "downloads", "pictures", "music", "videos", "movies", "public",
                  "templates", "onedrive", "dropbox", "google drive", "icloud drive", "repos", "projects", "src"}
PROJECT_LINE = re.compile(r"^\.project\b", re.M)


def _is_project_file(path):
    try:
        with open(path, encoding="utf-8", errors="replace") as f:
            return bool(PROJECT_LINE.search(f.read(200000)))
    except OSError:
        return False


def _deletable_folder(gl_path):
    """The project's own folder, or why it is not deleted: (folder, None) / (None, reason)."""
    gl_path = os.path.abspath(str(gl_path or ""))
    if not gl_path.lower().endswith(".gl") or not os.path.isfile(gl_path):
        return None, "The project file is not there any more."
    folder = os.path.dirname(gl_path)
    real = os.path.realpath(folder)
    home = os.path.realpath(os.path.expanduser("~"))
    if real == os.path.dirname(real) or home.startswith(real.rstrip(os.sep) + os.sep) or real == home:
        return None, f"The project is in {folder}, which is not the project's own folder: delete its file yourself."
    if os.path.dirname(real) == home and os.path.basename(real).lower() in COMMON_FOLDERS:
        return None, f"The project is in {folder}, which is not the project's own folder: delete its file yourself."
    from .user_settings import config_dir
    from .importers import extras
    for keep in (str(config_dir()), extras.extras_dir()):
        k = os.path.realpath(keep)
        if real == k or k.startswith(real.rstrip(os.sep) + os.sep):
            return None, "That folder holds GluonSlides' own files."
    others = [n for n in os.listdir(folder) if n.lower().endswith(".gl") and os.path.join(folder, n) != gl_path
              and _is_project_file(os.path.join(folder, n))]
    if others:
        return None, f"Its folder holds other projects too ({', '.join(sorted(others)[:3])}): delete its files yourself."
    if os.path.exists(os.path.join(folder, ".git")):
        return None, "Its folder is a git repository: delete it yourself."
    return folder, None


def project_delete_info(gl_path):
    folder, why = _deletable_folder(gl_path)
    if not folder:
        return {"success": False, "error": why}
    size, files = folder_size(folder)
    return {"success": True, "folder": folder, "files": files, "bytes": size}


def delete_project(gl_path):
    folder, why = _deletable_folder(gl_path)
    if not folder:
        return {"success": False, "error": why}
    try:
        shutil.rmtree(folder)
    except OSError as e:
        return {"success": False, "error": f"Could not delete {folder}: {e}"}
    from .user_settings import remove_recent_project
    remove_recent_project(gl_path)
    return {"success": True, "folder": folder}
