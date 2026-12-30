"""Per-user settings (recent projects, .gl inspector settings).

Stored in the platform config dir (e.g. ~/.config/gluonslides on Linux).
Files left in the repo root by older versions are copied over on first use.
"""

import json
import os
import re
import shutil
from pathlib import Path

from platformdirs import user_config_dir

from . import APP_DIR

RECENTS_FILE = "recents.json"
INSPECTOR_FILE = "gl_inspector_settings.json"
USER_LAYOUTS_FILE = "layouts.gl"  # the user's slide layouts, for every project (core/layouts.js)
PREFS_FILE = "ui_prefs.json"  # small choices of the interface (hidden panes, last folder...)
TRUSTED_FILE = "trusted_originals.json"  # per project folder: the originals outside it it may follow (backend/sandbox.py)
MAX_RECENTS = 10


def config_dir():
    """Per-user config directory (overridable via GLUONSLIDES_CONFIG_DIR)."""
    return Path(os.environ.get("GLUONSLIDES_CONFIG_DIR") or user_config_dir("gluonslides"))


def settings_path(filename):
    """Path of a settings file, migrating a legacy repo-root copy if needed."""
    path = config_dir() / filename
    legacy = APP_DIR / filename
    if not path.exists() and legacy.is_file():
        path.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(legacy, path)
    return path


def _read_json(path):
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def _write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)


def get_inspector_settings():
    path = settings_path(INSPECTOR_FILE)
    if not path.exists():
        return {"success": True, "settings": None}
    try:
        data = _read_json(path)
        if not isinstance(data, dict):
            return {"success": True, "settings": None}
        return {"success": True, "settings": data}
    except Exception as e:
        return {"success": False, "error": str(e), "settings": None}


def save_inspector_settings(settings_data):
    path = settings_path(INSPECTOR_FILE)
    try:
        parsed = json.loads(settings_data) if isinstance(settings_data, str) else settings_data
        if not isinstance(parsed, dict):
            return {"success": False, "error": "Invalid settings payload."}
        _write_json(path, parsed)
        return {"success": True, "path": str(path)}
    except Exception as e:
        return {"success": False, "error": str(e)}


_PROJECT_TYPE = re.compile(r"^\.project\b.*?(?:^|\s)type:([\w-]+)", re.M)


def project_type(project_path):
    """The document type a .gl declares on its .project line (type:page), else 'slides'."""
    try:
        with open(project_path, encoding="utf-8", errors="replace") as f:
            head = f.read(8192)
    except OSError:
        return "slides"
    m = _PROJECT_TYPE.search(head)
    return {"slide": "slides"}.get(m.group(1), m.group(1)) if m else "slides"


_PROJECT_NAME = re.compile(r"^\.project\s*\{([^}]*)\}", re.M)
_SITE_ENTRY = re.compile(r"^\.(home|entry)\s*\{([^}]*)\}(.*)$", re.M)
_ENTRY_TITLE = re.compile(r"(?:^|\s)title:(?:\"([^\"]*)\"|(\S+))")


def site_pages(site_path):
    """The pages and talks a site lists (.home, then its .entry lines in order) that
    exist: [{name, path, type}], named by their title in the site, else their own name."""
    try:
        with open(site_path, encoding="utf-8", errors="replace") as f:
            text = f.read()
    except OSError:
        return []
    folder = os.path.dirname(os.path.abspath(site_path))
    found = sorted(_SITE_ENTRY.finditer(text), key=lambda m: m.group(1) != "home")
    pages, seen = [], set()
    for m in found:
        path = os.path.normpath(os.path.join(folder, m.group(2).strip()))
        if path in seen or not os.path.isfile(path):
            continue
        seen.add(path)
        t = _ENTRY_TITLE.search(m.group(3))
        name = (t.group(1) or t.group(2)) if t else None
        if not name:
            try:
                with open(path, encoding="utf-8", errors="replace") as f:
                    own = _PROJECT_NAME.search(f.read(8192))
                name = own.group(1).strip() if own else None
            except OSError:
                name = None
        pages.append({"name": name or os.path.splitext(os.path.basename(path))[0],
                      "path": path, "type": project_type(path), "home": m.group(1) == "home"})
    return pages


def get_recent_projects():
    """Recent projects whose files still exist; prunes the file only if needed."""
    path = settings_path(RECENTS_FILE)
    if not path.exists():
        return {"success": True, "projects": []}
    try:
        projects = _read_json(path)
        if not isinstance(projects, list):
            projects = []
        valid = [
            p for p in projects
            if isinstance(p, dict) and p.get("path") and os.path.exists(p["path"])
        ]
        if len(valid) != len(projects):
            _write_json(path, valid)
        # what kind each is, read from the file (it can change: the list keeps name and path only)
        out = []
        for p in valid:
            kind = project_type(p["path"])
            entry = dict(p, type=kind)
            if kind == "site":  # its pages under it
                entry["pages"] = site_pages(p["path"])
            out.append(entry)
        return {"success": True, "projects": out}
    except Exception as e:
        return {"success": False, "error": str(e), "projects": []}


def add_recent_project(name, project_path):
    """Move/insert a project at the top of the recents list."""
    path = settings_path(RECENTS_FILE)
    try:
        projects = _read_json(path) if path.exists() else []
        if not isinstance(projects, list):
            projects = []
    except Exception:
        projects = []

    projects = [p for p in projects if isinstance(p, dict) and p.get("path") != project_path]
    projects.insert(0, {"name": name, "path": project_path})
    try:
        _write_json(path, projects[:MAX_RECENTS])
        return {"success": True}
    except Exception as e:
        return {"success": False, "error": str(e)}


def remove_recent_project(project_path):
    """Forgets a project (its files stay where they are)."""
    path = settings_path(RECENTS_FILE)
    try:
        projects = _read_json(path) if path.exists() else []
        if not isinstance(projects, list):
            projects = []
        target = os.path.abspath(project_path)
        _write_json(path, [p for p in projects if isinstance(p, dict) and p.get("path")
                           and os.path.abspath(p["path"]) != target])
        return {"success": True}
    except Exception as e:
        return {"success": False, "error": str(e)}


# ---------- Interface preferences ----------
# The page's own storage is not kept between runs (pywebview's private
# mode), so small choices live here.

def get_ui_prefs():
    try:
        path = settings_path(PREFS_FILE)
        data = _read_json(path) if path.exists() else {}
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def set_ui_pref(key, value):
    prefs = get_ui_prefs()
    if value is None:
        prefs.pop(key, None)
    else:
        prefs[key] = value
    try:
        _write_json(settings_path(PREFS_FILE), prefs)
        return {"success": True}
    except Exception as e:
        return {"success": False, "error": str(e)}


def default_project_parent():
    """Where new projects go by default: the folder last used to create or
    import one, else the folder holding the most recent project's folder."""
    last = get_ui_prefs().get("lastParent")
    if last and os.path.isdir(last):
        return last
    recents = get_recent_projects().get("projects") or []
    for p in recents:
        parent = os.path.dirname(os.path.dirname(p["path"]))
        if parent and os.path.isdir(parent):
            return parent
    return None


def remember_project_parent(folder):
    if folder and os.path.isdir(folder):
        set_ui_pref("lastParent", os.path.abspath(folder))


def get_user_layouts():
    """The user's own slide layouts (.layout blocks), for every project."""
    path = config_dir() / USER_LAYOUTS_FILE
    try:
        text = path.read_text(encoding="utf-8") if path.is_file() else ""
        return {"success": True, "text": text, "path": str(path)}
    except Exception as e:
        return {"success": False, "error": str(e), "text": ""}


def save_user_layouts(text):
    path = config_dir() / USER_LAYOUTS_FILE
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(str(text or ""), encoding="utf-8")
        return {"success": True, "path": str(path)}
    except Exception as e:
        return {"success": False, "error": str(e)}


# ---------- originals a project may follow (backend/sandbox.py) ----------

def trusted_originals(project_real):
    """The originals outside project folder `project_real` it may re-copy (real paths)."""
    try:
        path = config_dir() / TRUSTED_FILE
        data = _read_json(path) if path.exists() else {}
        got = data.get(project_real) if isinstance(data, dict) else None
        return set(got) if isinstance(got, list) else set()
    except Exception:
        return set()


def add_trusted_originals(project_real, originals):
    path = config_dir() / TRUSTED_FILE
    try:
        data = _read_json(path) if path.exists() else {}
        if not isinstance(data, dict):
            data = {}
    except Exception:
        data = {}
    have = data.get(project_real) if isinstance(data.get(project_real), list) else []
    data[project_real] = sorted(set(have) | set(originals))
    _write_json(path, data)
