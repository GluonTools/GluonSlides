"""`gluonslides build`: a project to HTML (and PDF) without opening a window.

    gluonslides build Talk.gl                 Talk.html next to Talk.gl (one file,
                                              with every .gl it links to)
    gluonslides build site.gl --files         a folder of files: the site's pages in
                                              site_html/ next to it (to put online)
    gluonslides build Talk.gl --pdf           Talk.html and Talk.pdf
    gluonslides build Talk.gl --pdf -o out/   in out/ instead

The app's own code does the work, so the result is what File > Export
gives: a small local server hands the app's files to a headless
Chromium-family browser (the one PDF export already uses), and answers
the page's calls to Python (window.pywebview.api) with the same Api the
window uses. Only calls that read the project, and that copy linked
files from their originals again (as the app does), are answered: the
.gl file is never written. The page is compile.html, which loads the model, the elements'
drawing and the export but no editor (compile.js): it builds the
project as an object, exports it, and posts the HTML back.
"""

import argparse
import json
import os
import subprocess
import sys
import tempfile
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from . import APP_DIR

# What the page may ask while building: reading the project and following
# its linked files. Anything else (saving, dialogs, the clipboard…) gets
# NOT_HERE instead.
ALLOWED = {
    "get_inspector_settings", "get_user_layouts", "get_ui_prefs", "get_version",
    "load_project_at", "load_text_file", "load_figure_data_uri", "refresh_linked_figures",
    "read_vars_file", "refresh_vars", "read_plot_data", "refresh_plot_data",
    "read_table_file", "refresh_tables",
    "list_project_fonts", "list_system_fonts", "system_font_faces", "system_font_license",
    "list_project_files", "unused_project_files", "screen_count",
}
QUIET = {  # harmless answers for what the page asks at start
    "get_recent_projects": [],
    "get_startup_file": {"path": None},
    "take_dropped_paths": [],
    "check_for_update": {"success": False, "error": "not while building"},
}
NOT_HERE = {"success": False, "error": "not available while building"}

TIMEOUT_S = 180


class _Build:
    """What the page sends back: the HTML, warnings, errors."""

    def __init__(self):
        self.done = threading.Event()
        self.html = None
        self.files = None  # a site: [{file, path, html}], in its folder
        self.bundled = 1  # how many .gl files the one HTML file holds
        self.holds = []
        self.error = None
        self.warnings = []
        self.log = []


def _bridge_script(api, project_path, files=False):
    methods = sorted(n for n in dir(api) if not n.startswith("_") and callable(getattr(api, n)))
    return (
        "<script>window.__gluonBuild = " + json.dumps({"path": project_path, "methods": methods, "files": files}) + ";</script>\n"
        '<script src="ui/headless-bridge.js"></script>\n'
    )


def _handler(api, build, project_path, files=False):
    class Handler(SimpleHTTPRequestHandler):
        def __init__(self, *a, **kw):
            super().__init__(*a, directory=str(APP_DIR), **kw)

        def log_message(self, *a):  # quiet
            pass

        def end_headers(self):
            self.send_header("Cache-Control", "no-store")
            super().end_headers()

        def do_GET(self):
            if self.path.split("?")[0] in ("/", "/compile.html"):
                html = (APP_DIR / "compile.html").read_text(encoding="utf-8")
                # the bridge first: compile.js finds the project there
                html = html.replace("<head>", "<head>\n" + _bridge_script(api, project_path, files), 1)
                return self._send(200, html.encode("utf-8"), "text/html; charset=utf-8")
            return super().do_GET()

        def do_POST(self):
            body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
            data = json.loads(body or b"null")
            path = self.path
            if path.startswith("/__build/api/"):
                name = path.rsplit("/", 1)[1]
                if name in QUIET:
                    result = QUIET[name]
                elif name in ALLOWED:
                    try:
                        result = getattr(api, name)(*(data or []))
                    except Exception as e:  # the page gets it as a failed call
                        result = {"success": False, "error": str(e)}
                else:
                    result = NOT_HERE
                return self._send(200, json.dumps(result).encode("utf-8"), "application/json")
            if path == "/__build/log":
                build.log.append(str(data))
            elif path == "/__build/result":
                build.html = data.get("html")
                build.files = data.get("files")
                build.bundled = data.get("bundled") or 1
                build.holds = data.get("holds") or []
                build.warnings = data.get("warnings") or []
                build.done.set()
            elif path == "/__build/error":
                build.error = str(data)
                build.done.set()
            return self._send(200, b"{}", "application/json")

        def _send(self, code, payload, ctype):
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)

    return Handler


def build_html(project_path, browser=None, timeout_s=TIMEOUT_S, verbose=False, files=False, trust_originals=False):
    """The project's exported HTML: {success, html, warnings, log} or {success: False, error}.

    One file, with every .gl the project links to; `files`: the project's
    file alone (a site: {files: [...]}, its pages in one folder).
    """
    from .api import Api
    from .pdf_export import find_chromium_browser

    project_path = os.path.abspath(project_path)
    if not os.path.isfile(project_path):
        return {"success": False, "error": f"no such file: {project_path}"}
    browser = browser or find_chromium_browser()
    if not browser:
        return {"success": False, "error": "no Chromium-family browser found (Chrome, Chromium or Edge)"}

    api = Api()
    from . import sandbox
    sandbox.allow_project_file(project_path)  # the project given: its folder is read (and nothing outside it)
    sandbox.trust_all_originals(trust_originals)  # else only the originals trusted in the app are followed
    build = _Build()
    server = ThreadingHTTPServer(("127.0.0.1", 0), _handler(api, build, project_path, files))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_address[1]}/compile.html"
    profile = tempfile.mkdtemp(prefix="gluon-build-")
    cmd = [browser, "--headless=new", "--disable-gpu", "--no-sandbox", "--disable-dev-shm-usage",
           "--no-first-run", "--window-size=1600,1000", url]
    if "snap" not in browser:  # a snap browser can't write a profile in /tmp: it keeps its own
        cmd.insert(1, f"--user-data-dir={profile}")
    proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                            creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0)
    try:
        finished = build.done.wait(timeout_s)
    finally:
        proc.terminate()
        try:
            proc.wait(10)
        except subprocess.TimeoutExpired:
            proc.kill()
        server.shutdown()
        server.server_close()
    if verbose:
        for line in build.log:
            print(f"[page] {line}", file=sys.stderr)
    if not finished:
        return {"success": False, "error": f"the page did not finish within {timeout_s} s", "log": build.log}
    if build.error:
        return {"success": False, "error": build.error, "log": build.log}
    return {"success": True, "html": build.html, "files": build.files, "bundled": build.bundled, "holds": build.holds, "warnings": build.warnings, "log": build.log}


def main(argv):
    parser = argparse.ArgumentParser(prog="gluonslides build", description="Export a .gl project to HTML (and PDF) without opening the app.")
    parser.add_argument("project", help="the project's .gl file")
    parser.add_argument("--html", action="store_true", help="write the HTML (the default)")
    parser.add_argument("--pdf", action="store_true", help="also write a PDF (vector, printed by the browser)")
    parser.add_argument("--files", action="store_true", help="a folder of files (to put online) instead of one file: this file alone, linking to the others' .html; a site: its pages in one folder, <site>_html next to it (or -o)")
    parser.add_argument("-o", "--output", help="a folder for the results, or the HTML file's path")
    parser.add_argument("--trust-originals", action="store_true", help="follow every original the project's copies name, also outside its folder (by default only those followed in the app on this computer)")
    parser.add_argument("--browser", help="the Chromium-family browser to use (found by itself otherwise)")
    parser.add_argument("--verbose", action="store_true", help="show the page's messages")
    args = parser.parse_args(argv)

    if not getattr(sys, "frozen", False):
        from .vendor_libs import check_and_install_dependencies
        check_and_install_dependencies()

    project = Path(args.project).expanduser().resolve()
    out = Path(args.output).expanduser().resolve() if args.output else project.parent
    html_path = out if out.suffix.lower() == ".html" else out / f"{project.stem}.html"
    res = build_html(str(project), browser=args.browser, verbose=args.verbose, files=args.files, trust_originals=args.trust_originals)
    if not res["success"]:
        print(f"build failed: {res['error']}", file=sys.stderr)
        for line in res.get("log") or []:
            print(f"[page] {line}", file=sys.stderr)
        return 1
    if res.get("files") is not None:  # a site (type:site): its pages in one folder, <site>_html next to it (or -o)
        if args.pdf:
            print("--pdf: not for a site (build its pages one by one)", file=sys.stderr)
        for f in res["files"]:
            target = (out / f["file"]) if args.output else Path(f["path"]).resolve()
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(f["html"], encoding="utf-8")
            print(target)
        for w in res["warnings"]:
            print(f"warning: {w}", file=sys.stderr)
        return 0
    html_path.parent.mkdir(parents=True, exist_ok=True)
    html_path.write_text(res["html"], encoding="utf-8")
    print(html_path)
    if res.get("bundled", 1) > 1:
        print(f"  one file holding {', '.join(res.get('holds') or [])}")
    for w in res["warnings"]:
        print(f"warning: {w}", file=sys.stderr)
    if args.pdf:
        from .pdf_export import print_html_to_pdf
        printed = html_path
        if res.get("bundled", 1) > 1:  # the PDF is of this file alone, not of the files it links to
            alone = build_html(str(project), browser=args.browser, verbose=args.verbose, files=True, trust_originals=args.trust_originals)
            if not alone["success"]:
                print(f"PDF failed: {alone['error']}", file=sys.stderr)
                return 1
            tmp = tempfile.NamedTemporaryFile("w", suffix=".html", delete=False, encoding="utf-8", dir=str(html_path.parent))
            tmp.write(alone["html"])
            tmp.close()
            printed = Path(tmp.name)
        try:
            pdf = print_html_to_pdf(str(printed), str(html_path.with_suffix(".pdf")), browser=args.browser)
        finally:
            if printed != html_path:
                printed.unlink(missing_ok=True)
        if not pdf.get("success"):
            print(f"PDF failed: {pdf.get('error')}", file=sys.stderr)
            return 1
        print(pdf["path"])
    return 0
