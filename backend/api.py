"""The Api object exposed to JS as `pywebview.api`.

Method names, signatures and return dicts are the JS contract; keep them
stable. Logic lives in the sibling modules.
"""

import os
import webbrowser

import webview

from . import __version__, desktop, dialogs, figures, fonts, pdf_export, project_io, projectfiles, sandbox, share_zip, tables, updates, user_settings, variables
from .presentation import Presentation
from .importers import formats as import_formats
from .sandbox import guarded, check_root



def _project(folder):
    """The folder of a project opened (backend/sandbox.py). Empty (a project not saved yet):
    nothing to check, what it names must then be a file the user picked."""
    if folder:
        check_root(folder)


def _cancelled():
    return {"success": False, "error": "Cancelled"}

PROJECT_FILE_TYPES = ("Slide Project Files (*.gl)", "Legacy Projects (*.ssproj;*.json)", "All Files (*.*)")
FIGURE_FILE_TYPES = ("Figure Files (*.png;*.jpg;*.jpeg;*.svg;*.pdf;*.eps)", "All Files (*.*)")
PDF_FILE_TYPES = ("PDF Files (*.pdf)", "All Files (*.*)")
TABLE_FILE_TYPES = ("Tables (*.csv;*.tsv;*.txt)", "All Files (*.*)")
VARS_FILE_TYPES = ("Variables (*.json;*.csv)", "All Files (*.*)")
IMPORT_FILE_TYPES = import_formats.file_filter()  # several at once: a split talk + its PDF
FONT_FILE_TYPES = ("Font Files (*.ttf;*.otf;*.woff;*.woff2)", "All Files (*.*)")


class Api:
    def __init__(self):
        # Leading underscore: pywebview does not expose it to JS.
        self._presentation = Presentation()
        self._dropped = desktop.DroppedFiles()
        self._startup_file = None  # set by app.py: a .gl given on the command line

    # --- per-user settings -------------------------------------------------

    def get_inspector_settings(self):
        """Load persisted .gl inspector and syntax highlight settings."""
        return user_settings.get_inspector_settings()

    def save_inspector_settings(self, settings_data):
        """Persist .gl inspector and syntax highlight settings."""
        return user_settings.save_inspector_settings(settings_data)

    def get_recent_projects(self):
        """Recent projects, minus those whose files no longer exist."""
        return user_settings.get_recent_projects()

    def add_recent_project(self, name, path):
        """Add or move a project to the top of the recents list."""
        return user_settings.add_recent_project(name, path)

    def forget_recent_project(self, path):
        """Remove a project from the recents (its files stay)."""
        return user_settings.remove_recent_project(path)

    def project_delete_info(self, path):
        """The folder a project's deletion would remove, with its files and size (or why it would not)."""
        from . import storage
        return storage.project_delete_info(path)

    def delete_project(self, path):
        """Deletes a project's folder for good (the start screen asked first)."""
        from . import storage
        return storage.delete_project(path)

    def extras_usage(self):
        """The downloaded components and the space each takes."""
        from . import storage
        return storage.extras_usage()

    def remove_extra(self, ident):
        """Removes a downloaded component (downloaded again when needed)."""
        from . import storage
        return storage.remove_extra(ident)

    # --- projects ----------------------------------------------------------

    def select_folder(self, start=None):
        """Native folder picker (opening in `start`, else the usual projects folder)."""
        path = dialogs.ask_folder(start or user_settings.default_project_parent())
        return {"success": True, "path": path} if path else _cancelled()

    def create_project(self, name, parent=None):
        """A subfolder named after the project in `parent` (asked for when not
        given): the path of the project file to create."""
        parent = parent or dialogs.ask_folder(user_settings.default_project_parent())
        if not parent:
            return _cancelled()
        res = project_io.project_paths(parent, name)
        if res.get("success"):
            sandbox.allow_folder(res["folder"])
            user_settings.remember_project_parent(parent)
        return res

    def create_example_project(self, name, files, parent=None):
        """A new project folder (in `parent`, asked for when not given) holding `files`
        ({relative path: text}: the .gl, data, a script): the path of its .gl."""
        parent = parent or dialogs.ask_folder(user_settings.default_project_parent())
        if not parent:
            return _cancelled()
        # a folder of its own: never one already holding something (a "CV" folder of the
        # user's would have its files replaced): "CV 2", "CV 3"… instead
        res = project_io.project_paths(parent, project_io.free_folder_name(parent, name))
        if not res.get("success"):
            return res
        try:
            os.makedirs(res["folder"], exist_ok=True)
            sandbox.allow_folder(res["folder"])
            gl = os.path.basename(res["path"])
            projectfiles.write_files(res["folder"], {(gl if k == "project.gl" else k): v for k, v in (files or {}).items()})
            user_settings.remember_project_parent(parent)
            return res
        except Exception as e:
            return {"success": False, "error": str(e)}

    def scratch_folder(self, files):
        """A temporary folder holding `files` (the tutorial's: dropping a file there needs a folder)."""
        import tempfile
        try:
            folder = tempfile.mkdtemp(prefix="gluon-tutorial-")
            projectfiles.write_files(folder, files)
            sandbox.allow_folder(folder)
            return {"success": True, "folder": folder}
        except Exception as e:
            return {"success": False, "error": str(e)}

    def get_user_layouts(self):
        """The user's slide layouts for every project (layouts.gl in their settings folder)."""
        return user_settings.get_user_layouts()

    def save_user_layouts(self, text):
        return user_settings.save_user_layouts(text)

    def get_ui_prefs(self):
        """The interface's saved choices, and where new projects go by default."""
        return {"success": True, "prefs": user_settings.get_ui_prefs(),
                "defaultParent": user_settings.default_project_parent()}

    def set_ui_pref(self, key, value):
        return user_settings.set_ui_pref(key, value)

    @guarded
    def save_project_data(self, path, content):
        """Silently write project data (.gl text) — used by autosave."""
        check_root(os.path.dirname(os.path.abspath(path or "")))
        return project_io.save_project_data(path, content)

    def open_project_at(self, path):
        """The user opens the project file at `path` (a recent one, a link Ctrl+clicked, the file
        given at start): its folder becomes one the app may read and write in; its raw text."""
        sandbox.allow_project_file(path)
        return self.load_project_at(path)

    @guarded
    def load_project_at(self, path):
        """Load a project file from a known path (raw text): in the folder of a project opened
        (a site's pages, a project another one copies from)."""
        check_root(os.path.dirname(os.path.abspath(path or "")))
        return project_io.load_project_at(path)

    def load_project(self):
        """Open dialog to pick a project file."""
        path = dialogs.ask_open(PROJECT_FILE_TYPES)
        return self.open_project_at(path) if path else _cancelled()

    # --- generic files -----------------------------------------------------

    def save_file(self, content, default_filename="presentation.html", file_type="html", start_dir=None):
        """Save dialog for a text file of the given type (extension enforced)."""
        ext = "." + (file_type or "html").lstrip(".").lower()
        file_types = (f"{ext[1:].upper()} Files (*{ext})", "All Files (*.*)")
        path = dialogs.ask_save(default_filename, file_types, start_dir)
        if not path:
            return _cancelled()
        if not path.lower().endswith(ext):
            path = os.path.splitext(path)[0] + ext
        return project_io.write_file(path, content)

    def save_share_zip(self, files, texts, folders=None, default_filename="project.zip", start_dir=None):
        """Save dialog, then the project to share as a .zip (planned by export/share.js)."""
        path = dialogs.ask_save(default_filename, ("ZIP Files (*.zip)", "All Files (*.*)"), start_dir)
        if not path:
            return _cancelled()
        if not path.lower().endswith(".zip"):
            path += ".zip"
        # files copied in: only from the folders of the projects opened
        inside = lambda items: [f for f in items or [] if sandbox.in_a_root(os.path.expanduser((f or {}).get("from") or ""))]
        res = share_zip.write_share_zip(path, inside(files), texts, inside(folders))
        if res.get("success"):
            res["missing"] = res.get("missing", []) + [f.get("zip") for f in files or [] if f not in inside(files)]
        return res

    @guarded
    def save_text_file(self, folder_path, filename, content):
        """Silently save a text file inside the given folder (in a project's folder)."""
        check_root(os.path.join(folder_path or "", filename or ""))
        return project_io.save_text_file(folder_path, filename, content)

    @guarded
    def load_text_file(self, folder_path, filename):
        """Silently load a text file from the given folder (in a project's folder)."""
        check_root(os.path.join(folder_path or "", filename or ""))
        return project_io.load_text_file(folder_path, filename)

    @guarded
    def save_direct_file(self, folder_path, filename, content):
        """Save a file in an existing project folder without a dialog."""
        check_root(os.path.join(folder_path or "", filename or ""))
        return project_io.save_direct_file(folder_path, filename, content)

    def open_file_with_system(self, file_path):
        """Open a file using the OS default viewer or browser: a document or a folder of a
        project opened, never a program."""
        if not sandbox.may_open(file_path):
            return {"success": False, "error": f"{os.path.basename(str(file_path or ''))}: not opened (only documents in the project's folder)"}
        return project_io.open_file_with_system(file_path)

    # --- PDF export --------------------------------------------------------

    def save_pdf_from_images(self, image_data_list, default_filename="presentation.pdf", start_dir=None):
        """Fallback path: save dialog, then build a PDF from slide images."""
        path = dialogs.ask_save(default_filename, PDF_FILE_TYPES, start_dir)
        return pdf_export.images_to_pdf(image_data_list, path) if path else _cancelled()

    @guarded
    def save_direct_pdf_from_images(self, folder_path, filename, image_data_list):
        """Build a PDF from slide images in the project folder, no dialog."""
        check_root(os.path.join(folder_path or "", filename or ""))
        if not folder_path or not os.path.exists(folder_path):
            return {"success": False, "error": "Project folder not set or does not exist."}
        return pdf_export.images_to_pdf(image_data_list, os.path.join(folder_path, filename))

    @guarded
    def print_html_to_pdf(self, html_path, pdf_path=None, wait_ms=4000):
        """Render an HTML file to a vector PDF via headless Chromium/Edge."""
        check_root(html_path)
        if pdf_path:
            check_root(pdf_path)
        return pdf_export.print_html_to_pdf(html_path, pdf_path, wait_ms)

    @guarded
    def print_html_text_to_pdf(self, folder_path, pdf_name, html, wait_ms=4000):
        """Print an HTML text to <folder>/<pdf_name> (a vector PDF): written to a
        file of its own in the folder for the printing, removed afterwards, so
        no exported .html is replaced."""
        check_root(os.path.join(folder_path or "", pdf_name or ""))
        return pdf_export.print_html_text_to_pdf(folder_path, pdf_name, html, wait_ms)

    # --- figures -----------------------------------------------------------

    @guarded
    def load_figure_data_uri(self, project_folder, file_path):
        """Load a figure image from disk into a data URI."""
        _project(project_folder)
        return figures.load_figure_data_uri(project_folder, file_path)

    @guarded
    def import_figure(self, project_folder, source_path, linked=None):
        """Copy an external figure into the project's figures/ folder (not again if it is there)."""
        _project(project_folder)
        return figures.import_figure(project_folder, source_path, linked)

    @guarded
    def save_figure_data(self, project_folder, data_uri, name_hint=""):
        """Save a pasted image into <project>/figures/."""
        _project(project_folder)
        return figures.save_figure_data(project_folder, data_uri, name_hint)

    @guarded
    def refresh_linked_figures(self, project_folder, items):
        """Re-copy linked figures whose original file changed; returns the updated ones."""
        _project(project_folder)
        return figures.refresh_linked_figures(project_folder, items)

    # --- version and updates ------------------------------------------------

    def get_version(self):
        return {"success": True, "version": __version__}

    def check_for_update(self):
        """Is a newer release published on GitHub? (nothing is downloaded)"""
        return updates.check_for_update()

    def set_update_preferences(self, check=None, skipped=None):
        """check: look for updates at start; skipped: a version not to mention again."""
        return updates.set_preferences(check=check, skipped=skipped)

    def get_startup_file(self):
        """The project to open at start (double-clicked .gl file), once."""
        path, self._startup_file = self._startup_file, None
        return {"success": True, "path": path}

    def read_clipboard(self):
        """The image (data URI), image files (paths) or text on the system clipboard."""
        res = desktop.read_clipboard()
        if isinstance(res, dict) and res.get("paths"):
            sandbox.picked(res["paths"])  # files the user copied: like a drop
        return res

    def set_clipboard_text(self, text):
        """Replace the system clipboard (objects copied in the app)."""
        return desktop.set_clipboard_text(text)

    def take_dropped_paths(self):
        """Full paths of the files just dropped on the window (once): the user chose them."""
        return {"success": True, "paths": sandbox.picked(self._dropped.take())}

    # --- variables: JSON / CSV files (backend/variables.py) -------------------

    def select_vars_file(self):
        """Pick a JSON or CSV file of variables."""
        path = dialogs.ask_open(VARS_FILE_TYPES)
        sandbox.picked([path])
        return {"success": True, "path": path} if path else _cancelled()

    @guarded
    def read_vars_file(self, project_folder, path):
        """The variables of a file: {"success", "values": {name: value}, "mtime"}."""
        _project(project_folder)
        return variables.read_vars_file(project_folder, path)

    @guarded
    def link_vars_file(self, project_folder, source, linked=None):
        """Copy a variable file into <project>/data/ (not again if it is there); its variables."""
        _project(project_folder)
        return variables.link_vars_file(project_folder, source, linked)

    @guarded
    def refresh_vars(self, project_folder, items):
        """Re-copy variable files whose original changed; the values of those that changed."""
        _project(project_folder)
        return variables.refresh_vars(project_folder, items)

    # --- plot data: CSV files for plots (backend/tables.py) --------------------

    @guarded
    def read_plot_data(self, project_folder, path):
        """A CSV's rows for a plot (header apart, thinned when huge)."""
        _project(project_folder)
        return tables.read_plot_data(project_folder, path)

    @guarded
    def link_plot_data(self, project_folder, source, linked=None):
        """Copy a CSV into <project>/data/ for a plot (not again if it is there); its rows."""
        _project(project_folder)
        return tables.link_plot_data(project_folder, source, linked)

    @guarded
    def unused_project_files(self, project_folder, text=""):
        """Files of data/ and figures/ the project's text doesn't name: {"success", "files": [{"path", "size"}]}."""
        _project(project_folder)
        try:
            return {"success": True, "files": projectfiles.unused_files(project_folder, None, text)}
        except Exception as e:
            return {"success": False, "error": str(e)}

    @guarded
    def list_project_files(self, project_folder, text=""):
        """Every file of figures/ and data/, which the project's text names, and which are the same file twice."""
        _project(project_folder)
        try:
            return {"success": True, "files": projectfiles.list_files(project_folder, text)}
        except Exception as e:
            return {"success": False, "error": str(e)}

    @guarded
    def open_project_file(self, project_folder, rel, folder_only=False):
        """Opens a file of the project (or, folder_only, the folder holding it; a folder itself) with the system."""
        _project(project_folder)
        try:
            path = projectfiles.project_path(project_folder, rel)
            if folder_only and not os.path.isdir(path):
                path = os.path.dirname(path)
            if os.path.isdir(path) is False and not os.path.exists(path):
                return {"success": False, "error": f"{rel}: not found"}
            return project_io.open_file_with_system(path)
        except Exception as e:
            return {"success": False, "error": str(e)}

    def open_containing_folder(self, project_folder, path):
        """Opens the folder holding `path` (relative to the project folder, or absolute) in the
        system's file manager. Only a folder is ever opened: a path written in a shared file
        may name anything, and opening a folder runs nothing."""
        try:
            if not os.path.isabs(path or ""):
                _project(project_folder)
            full = os.path.abspath(path if os.path.isabs(path) else os.path.join(project_folder or "", path))
            folder = full if os.path.isdir(full) else os.path.dirname(full)
            if not os.path.isdir(folder):
                return {"success": False, "error": f"{path}: its folder was not found"}
            return project_io.open_file_with_system(folder)
        except Exception as e:
            return {"success": False, "error": str(e)}

    @guarded
    def delete_project_files(self, project_folder, paths, note=None):
        """Moves files of data/ and figures/ into the project's .trash/ (they can be restored)."""
        _project(project_folder)
        return {"success": True, **projectfiles.delete_files(project_folder, paths, note=note)}

    @guarded
    def list_project_trash(self, project_folder):
        """What the project's .trash/ holds."""
        _project(project_folder)
        try:
            return {"success": True, "entries": projectfiles.list_trash(project_folder)}
        except Exception as e:
            return {"success": False, "error": str(e)}

    @guarded
    def restore_project_files(self, project_folder, ids):
        """Puts files of .trash/ back."""
        _project(project_folder)
        try:
            return {"success": True, **projectfiles.restore_files(project_folder, ids)}
        except Exception as e:
            return {"success": False, "error": str(e)}

    @guarded
    def empty_project_trash(self, project_folder):
        """Deletes what .trash/ holds for good."""
        _project(project_folder)
        return {"success": True, **projectfiles.empty_trash(project_folder)}

    @guarded
    def refresh_plot_data(self, project_folder, items):
        """Re-copy plot data files whose original changed; the rows of those that changed."""
        _project(project_folder)
        return tables.refresh_plot_data(project_folder, items)

    # --- tables: CSV files (backend/tables.py) --------------------------------

    def select_table_file(self):
        """Pick a CSV / TSV file for a table."""
        path = dialogs.ask_open(TABLE_FILE_TYPES)
        sandbox.picked([path])
        return {"success": True, "path": path} if path else _cancelled()

    @guarded
    def read_table_file(self, project_folder, path, max_rows=None):
        """The first `max_rows` rows of a CSV (all when None) and how many it has."""
        _project(project_folder)
        return tables.read_table_file(project_folder, path, max_rows)

    @guarded
    def link_table_file(self, project_folder, source, max_rows=None, linked=None):
        """Copy a CSV into <project>/data/ and return its first rows (a linked table)."""
        _project(project_folder)
        desktop.debug(f"[table] linking {source} into {project_folder}")
        res = tables.link_table_file(project_folder, source, max_rows, linked)
        desktop.debug(f"[table] linked: {res.get('success')} {res.get('error', '')} {len(res.get('rows') or [])} rows")
        return res

    def debug_log(self, message):
        """The page's own steps, printed with --debug."""
        desktop.debug(f"[page] {message}")
        return {"success": True}

    @guarded
    def refresh_tables(self, project_folder, items):
        """Re-copy linked CSVs whose original changed; return the cells that changed."""
        _project(project_folder)
        return tables.refresh_tables(project_folder, items)

    # --- importing talks (backend/importers/) -------------------------------

    def select_import_file(self):
        """Pick a Beamer .tex/.zip, a .pptx or a .pdf to import."""
        path = dialogs.ask_open(IMPORT_FILE_TYPES)
        sandbox.picked([path])
        return {"success": True, "path": path} if path else _cancelled()

    def select_import_files(self):
        """Pick the talk's files: one, or all of a talk split over several (and its PDF)."""
        paths = dialogs.ask_open_many(IMPORT_FILE_TYPES)
        sandbox.picked(paths)
        return {"success": True, "paths": paths} if paths else _cancelled()

    def select_import_folder(self):
        """Pick the talk's project folder."""
        path = dialogs.ask_folder()
        sandbox.picked([path])
        return {"success": True, "paths": [path]} if path else _cancelled()

    def discard_import(self, folder, path):
        """Removes what a cancelled import created: its new project folder (only if `path`,
        the project file it wrote, is in it)."""
        import shutil
        try:
            check_root(folder)
            folder, path = os.path.abspath(folder or ""), os.path.abspath(path or "")
            if not folder or os.path.dirname(path) != folder or not os.path.isdir(folder):
                return {"success": False, "error": "not an import's folder"}
            shutil.rmtree(folder)
            return {"success": True}
        except Exception as e:
            return {"success": False, "error": str(e)}

    def import_talk(self, source, parent_folder, name, options=None):
        """Convert `source` (a path or a list of files / folders) into a new project
        folder <parent>/<name>/; returns its slides."""
        from . import importers
        sources = source if isinstance(source, (list, tuple)) else [source]
        for src in sources:  # chosen in the import dialog (or one of its examples)
            if not (sandbox.real(src) in sandbox._picked or sandbox.in_a_root(src) or importers._is_example(src)):
                return {"success": False, "error": f"{os.path.basename(str(src or ''))}: choose it in the import dialog"}
        res = importers.import_talk(source, parent_folder, name, options or {})
        if res.get("success"):
            sandbox.allow_folder(res.get("folder"))
            user_settings.remember_project_parent(parent_folder)
        return res

    def import_progress(self):
        """How far the running import is: {"stage", "done", "total"}."""
        from .importers import progress
        return {"success": True, **progress.get()}

    @guarded
    def read_equation(self, project_folder, element):
        """A picture element read back to LaTeX: {"success", "element" (the text
        element replacing it), "sure", "unsure"}, or needs_extra "equations"."""
        _project(project_folder)
        from .importers import extras
        from .importers.equations import read_figure
        reader = extras.equation_reader()
        if reader is None:
            return {"success": False, "needs_extra": "equations", "extra_message": extras.EQUATIONS_MESSAGE,
                    "error": "Reading equations needs an extra component."}
        res = read_figure(project_folder, element or {}, reader)
        desktop.debug(f"[equation] {res.get('success')} {res.get('sure', '')} {res.get('error', '')}")
        return res

    def import_examples(self):
        """The example talks of the import dialog: [{id, label, paths}]."""
        from .importers import import_examples
        try:
            examples = import_examples()
            for ex in examples:  # the app's own example talks: they may be imported
                sandbox.picked(ex.get("paths") or [])
            return {"success": True, "examples": examples}
        except Exception as e:
            return {"success": False, "error": str(e), "examples": []}

    def extras_installed(self):
        """Which optional components are there: {"equations": bool} (the import dialog ticks
        "Turn pictures of equations into LaTeX" by default when it is)."""
        from .importers import extras
        try:
            return {"success": True, "equations": extras.equations_installed()}
        except Exception as e:
            return {"success": False, "error": str(e), "equations": False}

    def install_extra(self, name):
        """Download an optional component (PDF import; translate:fr:en a translator), after the user agreed."""
        if str(name).startswith("translate:"):
            from . import translator
            _, src, dst = (str(name).split(":") + ["", ""])[:3]
            return translator.install(src, dst)
        from .importers import extras
        return extras.install(name)

    def translate_texts(self, src, dst, texts):
        """Texts translated offline from language src to dst: {"success", "texts"}; or
        needs_extra "translate:src:dst" (with extra_message) when the translator or a model is missing."""
        from . import translator
        try:
            need = translator.missing(src, dst)
        except Exception as e:
            return {"success": False, "error": f"Could not find the translation models (offline?): {e}"}
        if need is None:
            return {"success": False, "error": f"There is no offline model to translate {src}→{dst}."}
        if need["packages"] or need["models"]:
            return {"success": False, "needs_extra": f"translate:{src}:{dst}",
                    "extra_message": translator.message(src, dst, need), "error": "Translating needs an extra component."}
        try:
            return {"success": True, "texts": translator.translate(src, dst, list(texts or []))}
        except Exception as e:
            desktop.debug(f"[translate] {src}->{dst}: {e!r}")
            return {"success": False, "error": f"Translation failed: {e}"}

    def select_figure_file(self):
        """Open dialog to pick a figure file; returns its path and data URI."""
        path = dialogs.ask_open(FIGURE_FILE_TYPES)
        if not path:
            return _cancelled()
        sandbox.picked([path])
        loaded = figures.load_figure_data_uri(None, path)
        if not loaded.get("success"):
            return {"success": False, "error": f"Could not load figure: {loaded.get('error')}"}
        return loaded

    # --- originals a project follows (backend/sandbox.py) -----------------------

    @guarded
    def trust_originals(self, project_folder, originals):
        """The user allows the project to follow these originals outside its folder (on this
        computer): its copies are refreshed from them from now on."""
        check_root(project_folder)
        sandbox.trust(project_folder, [o for o in originals or [] if isinstance(o, str)])
        return {"success": True}

    # --- fonts -------------------------------------------------------------

    @guarded
    def list_project_fonts(self, project_folder):
        """Font files in <project>/fonts/ (family, weight, style, data_uri)."""
        _project(project_folder)
        return fonts.list_project_fonts(project_folder)

    @guarded
    def import_font_files(self, project_folder):
        """Pick font files and copy them into <project>/fonts/."""
        _project(project_folder)
        paths = webview.windows[0].create_file_dialog(
            webview.OPEN_DIALOG, allow_multiple=True, file_types=FONT_FILE_TYPES)
        if not paths:
            return _cancelled()
        return fonts.import_font_files(project_folder, list(paths))

    def list_system_fonts(self):
        """Font families installed on this computer."""
        return fonts.list_system_fonts()

    def system_font_faces(self, family):
        """Regular/italic/bold faces of an installed family, for embedding in exports."""
        return fonts.system_font_faces(family)

    def system_font_license(self, family):
        """Licence text/URL and embedding permission of an installed family."""
        return fonts.system_font_license(family)

    def open_url(self, url):
        """Open an http(s) link (e.g. a font licence) in the default browser."""
        if not isinstance(url, str) or not url.lower().startswith(("http://", "https://")):
            return {"success": False, "error": "Only http(s) links can be opened."}
        webbrowser.open(url)
        return {"success": True}

    # --- presenter view: the audience window ------------------------------

    def screen_count(self):
        """How many screens are connected (2+: the audience gets its own)."""
        return self._presentation.screen_count()

    def open_audience_window(self, html):
        """Show `html` (the exported presentation) in the audience window."""
        return self._presentation.open(html, self)

    def get_audience_html(self):
        """Called by present/audience.html to get the presentation."""
        return {"success": True, "html": self._presentation.html}

    def close_audience_window(self):
        return self._presentation.close()

    def audience_control(self, message):
        """App -> audience window: navigation."""
        return self._presentation.control(message)

    def audience_event(self, message):
        """Audience window -> app: position and key presses."""
        return self._presentation.event(message)
