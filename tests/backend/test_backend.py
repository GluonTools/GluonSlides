"""Backend tests: the Python side the editor calls through pywebview.api.

They run the backend modules directly, in temporary folders, without
opening a window. Run from the repository root:

    npm run test:backend
    # or: python3 -m unittest discover -s tests/backend -t . -v
"""

import base64
import glob
import io
import json
import os
import re
import shutil
import zipfile
import struct
import subprocess
import sys
import tempfile
import unittest
import time
from pathlib import Path
from unittest import mock

from PIL import Image

from backend import desktop, figures, tables, updates, fonts, pdf_export, presentation, project_io, snap_env, user_settings, sandbox

REPO = Path(__file__).resolve().parents[2]


def png_bytes(color="red", size=(4, 4)):
    buf = io.BytesIO()
    Image.new("RGB", size, color).save(buf, format="PNG")
    return buf.getvalue()


def a_system_ttf():
    """Some TrueType file on this machine, or None."""
    if shutil.which("fc-match"):
        path = subprocess.run(["fc-match", "-f", "%{file}", "sans"], capture_output=True, text=True).stdout
        if path.lower().endswith(".ttf") and os.path.isfile(path):
            return path
    found = glob.glob("/usr/share/fonts/**/*.ttf", recursive=True)
    return found[0] if found else None


class TempDirTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="gluon-test-")
        # Settings (trusted originals, prefs) go to a folder of the test's own, never the user's.
        config = mock.patch.dict(os.environ, {"GLUONSLIDES_CONFIG_DIR": os.path.join(self.tmp, ".config")})
        config.start()
        self.addCleanup(config.stop)
        sandbox.forget_roots()
        self.addCleanup(sandbox.forget_roots)

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)


class CopyIntoProjectTest(TempDirTest):
    """Saving/loading project and side files (macros.tex, .bib, macros.gl...)."""

    def test_project_round_trip(self):
        path = os.path.join(self.tmp, "Deck.gl")
        text = ".project {Deck}\n.slide {One} id:1\n"
        self.assertTrue(project_io.save_project_data(path, text)["success"])
        res = project_io.load_project_at(path)
        self.assertTrue(res["success"])
        self.assertEqual(res["content"], text)

    def test_empty_project_file_is_an_error(self):
        path = os.path.join(self.tmp, "Empty.gl")
        Path(path).write_text("  \n")
        self.assertFalse(project_io.load_project_at(path)["success"])

    def test_side_files_stay_inside_the_project_folder(self):
        self.assertTrue(project_io.save_text_file(self.tmp, "macros.gl", "x")["success"])
        made = os.path.join(self.tmp, "site_html")
        self.assertTrue(project_io.save_text_file(made, "index.html", "x")["success"])  # the folder made
        self.assertTrue(os.path.isfile(os.path.join(made, "index.html")))
        self.assertEqual(project_io.load_text_file(self.tmp, "macros.gl")["content"], "x")
        for bad in ("../escape.txt", "sub/dir.txt", "/etc/passwd", "..", ""):
            self.assertFalse(project_io.save_text_file(self.tmp, bad, "x")["success"], bad)
        self.assertFalse(os.path.exists(os.path.join(os.path.dirname(self.tmp), "escape.txt")))

    def test_missing_side_file(self):
        self.assertFalse(project_io.load_text_file(self.tmp, "bibliography.bib")["success"])


class ProjectFilesTest(TempDirTest):
    """Copying into the project only when needed (backend/projectfiles.py), and cleaning up."""

    def setUp(self):
        super().setUp()
        self.project = os.path.join(self.tmp, "project")
        os.makedirs(self.project)

    def write(self, rel, text):
        path = os.path.join(self.tmp, rel)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        Path(path).write_text(text)
        return path

    def test_the_rules(self):
        from backend.projectfiles import copy_into
        a = self.write("exp_a/results.csv", "x,y\n1,2\n")
        b = self.write("exp_b/results.csv", "x,y\n1,2\n")      # the same content, another original
        c = self.write("elsewhere/renamed.csv", "x,y\n1,2\n")  # the same content, no link
        sandbox.picked([a, b, c])  # chosen in the panel's dialog
        first = copy_into(self.project, a, "data")
        self.assertEqual(first, "data/results.csv")
        # the same original again: its copy
        self.assertEqual(copy_into(self.project, a, "data"), first)
        # the same content under another name, nothing linking it elsewhere: that file
        self.assertEqual(copy_into(self.project, c, "data"), first)
        # the same content but data/results.csv follows exp_a: exp_b gets its own copy
        linked = [{"copy": first, "original": a}]
        self.assertEqual(copy_into(self.project, b, "data", linked), "data/results_1.csv")
        # exp_a linked, its copy not refreshed yet (the original changed): still its copy
        Path(a).write_text("x,y\n1,3\n")
        self.assertEqual(copy_into(self.project, a, "data", linked), first)
        # a file already in the project: used where it is
        inside = os.path.join(self.project, "results", "fit.csv")
        os.makedirs(os.path.dirname(inside))
        Path(inside).write_text("1,2\n")
        self.assertEqual(copy_into(self.project, inside, "data"), "results/fit.csv")
        self.assertEqual(sorted(os.listdir(os.path.join(self.project, "data"))), ["results.csv", "results_1.csv"])

    def test_tables_variables_and_plot_data_share_it(self):
        from backend import tables, variables
        src = sandbox.picked([self.write("exp/run.csv", "step,loss\n1,0.9\n")])[0]
        rels = {tables.link_table_file(self.project, src)["relative_path"],
                tables.link_plot_data(self.project, src)["relative_path"],
                variables.link_vars_file(self.project, src)["relative_path"]}
        self.assertEqual(rels, {"data/run.csv"})

    def test_unused_files_and_deleting(self):
        from backend.projectfiles import unused_files, delete_files
        os.makedirs(os.path.join(self.project, "data"))
        os.makedirs(os.path.join(self.project, "figures"))
        for rel in ("data/used.csv", "data/old_1.csv", "figures/old.png"):
            Path(os.path.join(self.project, rel)).write_text("x")
        unused = [f["path"] for f in unused_files(self.project, ["data/used.csv"])]
        self.assertEqual(unused, ["data/old_1.csv", "figures/old.png"])
        # named in the project's text (a picture in a text box): used
        unused = [f["path"] for f in unused_files(self.project, None, 'see ![](figures/old.png) and {data/used.csv}')]
        self.assertEqual(unused, ["data/old_1.csv"])
        res = delete_files(self.project, ["data/old_1.csv", "../outside.txt", "Gluon.gl"], note={"merged_into": "data/used.csv"})
        self.assertEqual(res["deleted"], ["data/old_1.csv"])
        self.assertEqual(len(res["errors"]), 2)
        self.assertFalse(os.path.exists(os.path.join(self.project, "data", "old_1.csv")))
        # in the trash, with its note; restored where it was
        from backend.projectfiles import list_trash, restore_files, empty_trash
        trash = list_trash(self.project)
        self.assertEqual([(e["path"], e["note"]) for e in trash], [("data/old_1.csv", {"merged_into": "data/used.csv"})])
        # the trash isn't a project file
        self.assertNotIn(".trash", " ".join(f["path"] for f in unused_files(self.project, [])))
        got = restore_files(self.project, [trash[0]["id"]])
        self.assertEqual([r["path"] for r in got["restored"]], ["data/old_1.csv"])
        self.assertTrue(os.path.exists(os.path.join(self.project, "data", "old_1.csv")))
        self.assertEqual(list_trash(self.project), [])
        # a file of that name there since: restored under another name
        delete_files(self.project, ["data/old_1.csv"])
        Path(os.path.join(self.project, "data", "old_1.csv")).write_text("new")
        got = restore_files(self.project, [list_trash(self.project)[0]["id"]])
        self.assertEqual(got["restored"][0]["path"], "data/old_1_1.csv")
        delete_files(self.project, ["data/old_1_1.csv"])
        empty_trash(self.project)
        self.assertFalse(os.path.exists(os.path.join(self.project, ".trash")))


class ExampleProjectTest(TempDirTest):
    """An example (the CV, the live one) goes in a folder of its own: never over a folder already holding files."""

    def setUp(self):
        super().setUp()
        # the folder used is remembered: in a temporary config folder, not the user's
        patcher = mock.patch.dict(os.environ, {"GLUONSLIDES_CONFIG_DIR": os.path.join(self.tmp, "config")})
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_existing_folder_is_left_alone(self):
        from backend.api import Api
        mine = os.path.join(self.tmp, "CV")
        os.makedirs(mine)
        Path(mine, "bibliography.bib").write_text("@book{mine, title={Mine}}", encoding="utf-8")
        res = Api().create_example_project("CV", {"project.gl": ".project {CV}\n", "bibliography.bib": ""}, self.tmp)
        self.assertTrue(res["success"], res)
        self.assertEqual(os.path.basename(res["folder"]), "CV 2")
        self.assertTrue(res["path"].endswith(os.path.join("CV 2", "CV 2.gl")))
        self.assertEqual(Path(mine, "bibliography.bib").read_text(encoding="utf-8"), "@book{mine, title={Mine}}")

    def test_empty_folder_is_used(self):
        from backend.api import Api
        os.makedirs(os.path.join(self.tmp, "CV"))
        res = Api().create_example_project("CV", {"project.gl": ".project {CV}\n"}, self.tmp)
        self.assertEqual(os.path.basename(res["folder"]), "CV")


class ShareZipTest(TempDirTest):
    """backend/share_zip.py: the zip a project is shared in; originals written relative to the project followed."""

    def test_zip_written(self):
        from backend import share_zip
        Path(self.tmp, "a.png").write_bytes(b"png")
        os.makedirs(os.path.join(self.tmp, "fonts"))
        Path(self.tmp, "fonts", "F.ttf").write_bytes(b"ttf")
        Path(self.tmp, "fonts", ".hidden").write_bytes(b"x")
        out = os.path.join(self.tmp, "talk.zip")
        res = share_zip.write_share_zip(out, [
            {"zip": "talk/figures/a.png", "from": os.path.join(self.tmp, "a.png")},
            {"zip": "talk/figures/gone.png", "from": os.path.join(self.tmp, "gone.png")},
            {"zip": "talk/talk.gl", "from": os.path.join(self.tmp, "old.gl")},  # the text wins
        ], {"talk/talk.gl": ".project {T}\n"}, [{"zip": "talk/fonts", "from": os.path.join(self.tmp, "fonts")}, {"zip": "talk/none", "from": os.path.join(self.tmp, "none")}])
        self.assertTrue(res["success"], res)
        self.assertEqual(res["missing"], ["talk/figures/gone.png"])
        with zipfile.ZipFile(out) as z:
            self.assertEqual(sorted(z.namelist()), ["talk/figures/a.png", "talk/fonts/F.ttf", "talk/talk.gl"])
            self.assertEqual(z.read("talk/talk.gl").decode(), ".project {T}\n")
        self.assertFalse(os.path.exists(out + ".part"))

    def test_no_path_outside_the_zip(self):
        from backend import share_zip
        for bad in ["../x.gl", "/etc/x", "a/../../x", "C:/x", ""]:
            res = share_zip.write_share_zip(os.path.join(self.tmp, "x.zip"), [], {bad: "x"})
            self.assertFalse(res["success"], bad)
        self.assertFalse(os.path.exists(os.path.join(self.tmp, "x.zip")))

    def test_relative_originals_followed(self):
        project = os.path.join(self.tmp, "talks", "demo")
        results = os.path.join(self.tmp, "results")
        os.makedirs(os.path.join(project, "figures"))
        os.makedirs(os.path.join(project, "data"))
        os.makedirs(results)
        Image.new("RGB", (4, 4), "red").save(os.path.join(results, "plot.png"))
        Path(results, "run.csv").write_text("a,b\n1,2\n")
        # a project received: its originals are followed once the user allows it
        item = [{"filePath": "figures/plot.png", "originalPath": "../../results/plot.png"}]
        self.assertEqual(figures.refresh_linked_figures(project, item)["untrusted"], [os.path.join(results, "plot.png")])
        self.assertFalse(os.path.exists(os.path.join(project, "figures", "plot.png")))
        sandbox.trust(project, [os.path.join(results, "plot.png"), os.path.join(results, "run.csv")])
        res = figures.refresh_linked_figures(project, [{"filePath": "figures/plot.png", "originalPath": "../../results/plot.png"}])
        self.assertEqual([u["filePath"] for u in res["updated"]], ["figures/plot.png"])
        self.assertTrue(os.path.isfile(os.path.join(project, "figures", "plot.png")))
        tables.refresh_tables(project, [{"src": "data/run.csv", "original": "../../results/run.csv", "mtime": 0}])
        self.assertEqual(Path(project, "data", "run.csv").read_text(), "a,b\n1,2\n")


class SandboxTest(TempDirTest):
    """backend/sandbox.py: only the folders of the projects opened are read and written; files
    from elsewhere come in as copies of what the user chose; originals followed once trusted."""

    def setUp(self):
        super().setUp()
        self.project = os.path.join(self.tmp, "talk")
        self.outside = os.path.join(self.tmp, "elsewhere")
        os.makedirs(os.path.join(self.project, "data"))
        os.makedirs(self.outside)
        Path(self.project, "talk.gl").write_text(".project {Talk}\n")
        Path(self.project, "data", "in.csv").write_text("a,b\n1,2\n")
        self.secret = os.path.join(self.outside, "secret.csv")
        Path(self.secret).write_text("k,v\npass,123\n")

    def api(self):
        from backend.api import Api
        return Api()

    def test_paths_a_project_names(self):
        self.assertTrue(tables.read_table_file(self.project, "data/in.csv")["success"])
        for path in (self.secret, "../elsewhere/secret.csv", "data/../../elsewhere/secret.csv"):
            res = tables.read_table_file(self.project, path)
            self.assertFalse(res["success"], path)
            self.assertIn("outside the project", res["error"])
        self.assertFalse(tables.read_plot_data(self.project, self.secret).get("rows"))
        self.assertIsNone(figures.load_figure_data_uri(self.project, self.secret).get("data_uri"))
        # picked in a dialog: shown before it is copied in
        sandbox.picked([self.secret])
        self.assertTrue(tables.read_table_file(self.project, self.secret)["success"])

    @unittest.skipIf(os.name == "nt", "symbolic links")
    def test_symbolic_links(self):
        os.symlink(self.secret, os.path.join(self.project, "data", "link.csv"))
        os.symlink(self.outside, os.path.join(self.project, "out"))
        os.symlink(os.path.join(self.project, "data", "in.csv"), os.path.join(self.project, "alias.csv"))
        self.assertFalse(tables.read_table_file(self.project, "data/link.csv")["success"])  # points out
        self.assertFalse(tables.read_table_file(self.project, "out/secret.csv")["success"])
        self.assertTrue(tables.read_table_file(self.project, "alias.csv")["success"])      # points in
        sandbox.allow_folder(self.project)
        self.assertFalse(self.api().load_text_file(os.path.join(self.project, "out"), "secret.csv")["success"])

    def test_copies_only_of_what_the_user_chose(self):
        from backend.projectfiles import copy_into
        with self.assertRaises(sandbox.OutsideProject):
            copy_into(self.project, self.secret, "data")
        self.assertFalse(tables.link_table_file(self.project, self.secret)["success"])
        self.assertFalse(os.path.exists(os.path.join(self.project, "data", "secret.csv")))
        sandbox.picked([self.secret])
        self.assertEqual(copy_into(self.project, self.secret, "data"), "data/secret.csv")
        # linked: trusted for this project from now on (another session)
        sandbox.forget_roots()
        self.assertTrue(sandbox.is_trusted(self.project, self.secret))
        self.assertFalse(sandbox.is_trusted(self.outside, os.path.join(self.tmp, "x")))

    def test_originals_followed_once_trusted(self):
        item = {"src": "data/in.csv", "original": "../elsewhere/secret.csv", "mtime": 0}
        res = tables.refresh_tables(self.project, [item])
        self.assertEqual(res["untrusted"], [self.secret])
        self.assertEqual(Path(self.project, "data", "in.csv").read_text(), "a,b\n1,2\n")  # not copied
        # an original that isn't on this computer: nothing to ask
        gone = {"src": "data/in.csv", "original": "/no/such/file.csv", "mtime": 0}
        self.assertEqual(tables.refresh_tables(self.project, [gone])["untrusted"], [])
        api = self.api()
        self.assertFalse(api.trust_originals(self.project, [self.secret])["success"])  # not opened
        self.assertTrue(api.open_project_at(os.path.join(self.project, "talk.gl"))["success"])
        self.assertTrue(api.trust_originals(self.project, [self.secret])["success"])
        res = api.refresh_tables(self.project, [item])
        self.assertEqual(res["untrusted"], [])
        self.assertIn("pass", Path(self.project, "data", "in.csv").read_text())
        # kept in the settings folder (the test's own)
        self.assertTrue(os.path.isfile(os.path.join(self.tmp, ".config", user_settings.TRUSTED_FILE)))

    def test_api_only_in_projects_opened(self):
        api = self.api()
        gl = os.path.join(self.project, "talk.gl")
        self.assertFalse(api.load_project_at(gl)["success"])          # not opened yet
        self.assertFalse(api.save_text_file(self.project, "x.txt", "x")["success"])
        self.assertTrue(api.open_project_at(gl)["success"])
        self.assertTrue(api.load_project_at(gl)["success"])
        self.assertTrue(api.save_text_file(os.path.join(self.project, "site-out"), "index.html", "x")["success"])
        self.assertTrue(api.load_text_file(self.project, "talk.gl")["success"])
        for folder, name in ((self.outside, "secret.csv"), (self.project, "../elsewhere/secret.csv"), ("/", "etc")):
            self.assertFalse(api.load_text_file(folder, name)["success"], (folder, name))
        self.assertFalse(api.save_text_file(self.outside, "x.txt", "x")["success"])
        self.assertFalse(os.path.exists(os.path.join(self.outside, "x.txt")))
        self.assertFalse(api.save_project_data(os.path.join(self.outside, "x.gl"), ".project {X}\n")["success"])
        self.assertFalse(api.list_project_files(self.outside)["success"])
        self.assertFalse(api.read_table_file(self.outside, "secret.csv")["success"])
        self.assertFalse(api.print_html_to_pdf(os.path.join(self.outside, "a.html"))["success"])

    def test_what_the_system_may_open(self):
        api = self.api()
        sandbox.allow_folder(self.project)
        script = os.path.join(self.project, "run.sh")
        Path(script).write_text("echo hi\n")
        html = os.path.join(self.project, "talk.html")
        Path(html).write_text("<p>x</p>")
        with mock.patch.object(project_io, "open_file_with_system", return_value={"success": True}) as opener:
            self.assertFalse(api.open_file_with_system(script)["success"])        # a program: never
            self.assertFalse(api.open_file_with_system(self.secret)["success"])   # outside
            self.assertTrue(api.open_file_with_system(html)["success"])
            self.assertTrue(api.open_file_with_system(self.project)["success"])   # a folder
        self.assertEqual([c[0][0] for c in opener.call_args_list], [html, self.project])

    def test_share_zip_copies_only_from_projects_opened(self):
        api = self.api()
        sandbox.allow_folder(self.project)
        out = os.path.join(self.project, "share.zip")
        files = [{"zip": "data/in.csv", "from": os.path.join(self.project, "data", "in.csv")},
                 {"zip": "data/secret.csv", "from": self.secret}]
        with mock.patch.object(dialogs_module(), "ask_save", return_value=out):
            res = api.save_share_zip(files, {"talk.gl": ".project {Talk}\n"}, [{"zip": "fonts", "from": self.outside}])
        self.assertTrue(res["success"], res)
        self.assertEqual(sorted(zipfile.ZipFile(out).namelist()), ["data/in.csv", "talk.gl"])
        self.assertIn("data/secret.csv", res["missing"])

    def test_imports_only_what_was_chosen(self):
        res = self.api().import_talk(self.secret, self.tmp, "Stolen")
        self.assertFalse(res["success"])
        self.assertFalse(os.path.exists(os.path.join(self.tmp, "Stolen")))


def dialogs_module():
    from backend import dialogs
    return dialogs


class ContainingFolderTest(TempDirTest):
    """Api.open_containing_folder: the folder of a path the source view shows, only ever a folder."""

    def opened(self, project, path):
        from backend.api import Api
        with mock.patch.object(project_io, "open_file_with_system", return_value={"success": True}) as opener:
            res = Api().open_containing_folder(project, path)
        return res, (opener.call_args[0][0] if opener.called else None)

    def test_folders_opened(self):
        project = os.path.join(self.tmp, "talk")
        outside = os.path.join(self.tmp, "results")
        os.makedirs(os.path.join(project, "figures"))
        os.makedirs(outside)
        Path(project, "figures", "a.png").write_bytes(b"x")
        Path(outside, "b.png").write_bytes(b"x")
        sandbox.allow_folder(project)  # opened
        # a file of the project: its folder, not the file
        self.assertEqual(self.opened(project, "figures/a.png")[1], os.path.join(project, "figures"))
        # an original outside it, relative or absolute: its folder too
        self.assertEqual(self.opened(project, "../results/b.png")[1], outside)
        self.assertEqual(self.opened(project, os.path.join(outside, "b.png"))[1], outside)
        # a file that is gone, in a folder that is there: the folder
        self.assertEqual(self.opened(project, "figures/gone.png")[1], os.path.join(project, "figures"))

    def test_nothing_opened_without_a_folder(self):
        res, opened = self.opened(self.tmp, "no/such/folder/a.png")
        self.assertFalse(res["success"])
        self.assertIsNone(opened)


class ProjectFileListTest(TempDirTest):
    """Project files: every file of figures/ and data/, named or not, duplicates found."""

    def test_list_and_duplicates(self):
        from backend.projectfiles import list_files, project_path
        os.makedirs(os.path.join(self.tmp, "data"))
        os.makedirs(os.path.join(self.tmp, "figures"))
        for rel, text in (("data/a.csv", "1,2\n"), ("data/a_1.csv", "1,2\n"), ("data/z.csv", "1,2\n"), ("data/b.csv", "3,4\n"), ("figures/p.png", "1,2\n")):
            Path(os.path.join(self.tmp, rel)).write_text(text)
        files = {f["path"]: f for f in list_files(self.tmp, "uses data/z.csv")}
        self.assertEqual(sorted(files), ["data/a.csv", "data/a_1.csv", "data/b.csv", "data/z.csv", "figures/p.png"])
        # the one the project names is kept; the others are the same as it; another folder isn't compared
        self.assertEqual((files["data/z.csv"]["same_as"], files["data/a.csv"]["same_as"], files["data/a_1.csv"]["same_as"]), (None, "data/z.csv", "data/z.csv"))
        self.assertEqual((files["data/b.csv"]["same_as"], files["figures/p.png"]["same_as"]), (None, None))
        self.assertTrue(files["data/z.csv"]["named"] and not files["data/a.csv"]["named"])
        with self.assertRaises(ValueError):
            project_path(self.tmp, "../elsewhere.txt")

    def test_write_files_stays_inside(self):
        from backend.projectfiles import write_files
        self.assertEqual(write_files(self.tmp, {"data/runs.csv": "a,b\n", "make_results.py": "print(1)\n"}), ["data/runs.csv", "make_results.py"])
        self.assertEqual(Path(os.path.join(self.tmp, "data", "runs.csv")).read_text(), "a,b\n")
        with self.assertRaises(ValueError):
            write_files(self.tmp, {"../escape.txt": "x"})


class KeynoteWriter:
    """A small Keynote document built in its format (Snappy-framed protobuf objects in a zip)."""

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
        """objects: [(identifier, type, payload)] -> an .iwa file (literal-only Snappy)."""
        body = bytearray()
        for ident, typ, payload in objects:
            info = self.msg((1, ident), (2, self.msg((1, typ), (3, len(payload)))))
            body += self.varint(len(info)) + info + payload
        raw = bytes(body)
        block = self.varint(len(raw))
        for k in range(0, len(raw), 60):  # literal chunks of up to 60 bytes
            chunk = raw[k:k + 60]
            block += bytes([(len(chunk) - 1) << 2]) + chunk
        return b"\x00" + len(block).to_bytes(3, "little") + block

    def geometry(self, x, y, w, h, flags=3, angle=0.0):
        return self.msg((1, self.msg((1, float(x)), (2, float(y)))), (2, self.msg((1, float(w)), (2, float(h)))), (3, flags), (4, float(angle)))

    def make_key(self, path):
        m, r = self.msg, self.ref
        table = lambda *entries: m(*[(1, m((1, start), (2, r(obj)))) for start, obj in entries])
        text_box = lambda geo, storage: m((1, m((1, m((1, geo))))), (2, r(storage)))
        doc = [
            (1, 2, m((3, m((2, r(10)))), (4, m((1, 1920.0), (2, 1080.0))))),   # the show: one slide node, its size
            (10, 4, m((2, r(100)))),                                          # the node: slide 100
        ]
        styles = [
            (500, 2022, m((11, m((3, 40.0), (7, m((1, 1), (3, 0.0), (4, 0.0), (5, 1.0))))))),  # 40 pt, blue
            (501, 2021, m((11, m((1, 1))))),                                  # bold
        ]
        slide = [
            (100, 5, m((5, r(110)), (7, r(101)), (7, r(103)), (7, r(106)), (42, r(101)), (42, r(103)), (42, r(106)))),  # title placeholder 110 not drawn
            (101, 2011, text_box(self.geometry(100, 200, 900, 0, flags=1), 102)),
            # "Loss is ￼ now": bold from 8, an equation anchored at 8
            (102, 2001, m((3, "Loss is \ufffc now"), (5, table((0, 500))), (8, table((0, 500), (8, 501))), (9, table((8, 104))))),
            (104, 2003, m((1, r(105)))),
            (105, 3005, m((1, m((1, self.geometry(0, 0, 80, 30)))), (100, "{\\color{OliveGreen}L(\\theta)}"))),
            (103, 3005, m((1, m((1, self.geometry(1000, 300, 400, 300)))), (11, r(777)))),  # a picture: Data/plot-777.png
            # paragraphs indented with spaces and a tab (not a block of code in Markdown)
            (106, 2011, text_box(self.geometry(100, 600, 900, 0, flags=1), 107)),
            (107, 2001, m((3, "Ex.\n      Faster results\n\n\tHybrid modeling"), (5, table((0, 500))), (8, table((0, 500))))),
            (110, 7, m((1, text_box(self.geometry(0, 0, 300, 70), 111)), (2, 2))),
            (111, 2001, m((3, "Hidden author"))),
        ]
        with zipfile.ZipFile(path, "w") as z:
            z.writestr("Index/Document.iwa", self.iwa(doc))
            z.writestr("Index/DocumentStylesheet.iwa", self.iwa(styles))
            z.writestr("Index/Slide-100.iwa", self.iwa(slide))
            z.writestr("Data/plot-777.png", png_bytes())



class KeynoteImportTest(KeynoteWriter, TempDirTest):
    """Keynote .key (backend/importers/keynote.py): the document of KeynoteWriter, converted."""

    def test_a_slide_with_text_an_equation_and_a_picture(self):
        from backend.importers.keynote import import_keynote
        from backend.importers import resolve_sources
        key = os.path.join(self.tmp, "talk.key")
        self.make_key(key)
        self.assertEqual(resolve_sources(key)["ext"], ".key")
        out = os.path.join(self.tmp, "out")
        os.makedirs(out)
        res = import_keynote(key, out)
        self.assertEqual((res["width"], res["height"], len(res["slides"])), (1920, 1080, 1))
        els = res["slides"][0]["elements"]
        text = next(e for e in els if e["type"] == "text")
        indented = next(e for e in els if e["type"] == "text" and "Ex." in e["content"])
        self.assertEqual(indented["content"], "Ex.\nFaster results\n\nHybrid modeling")
        # the size and colour of the paragraph style, bold from character 8, the equation inline as LaTeX (its colour as hex)
        self.assertEqual((text["fontSize"], text["fontColor"]), (40, "#0000ff"))
        self.assertIn("Loss is $", text["content"])
        self.assertIn("\\color{#3c8031}L(\\theta)", text["content"])
        self.assertIn("**now**", text["content"])
        fig = next(e for e in els if e["type"] == "figure")
        self.assertEqual((fig["filePath"], fig["x"], fig["width"]), ("figures/plot.png", 1000, 400))
        self.assertTrue(os.path.exists(os.path.join(out, "figures", "plot.png")))
        # the title placeholder isn't drawn on the slide: left out
        self.assertFalse(any("Hidden author" in e.get("content", "") for e in els))
        self.assertEqual(res["slides"][0]["title"], "Loss is now")  # its words, not its math

    def test_not_a_keynote_file(self):
        from backend.importers.keynote import import_keynote
        bad = os.path.join(self.tmp, "bad.key")
        with zipfile.ZipFile(bad, "w") as z:
            z.writestr("Index/Document.iwa", self.iwa([(1, 999, b"")]))
        with self.assertRaises(ValueError):
            import_keynote(bad, self.tmp)


class FiguresTest(TempDirTest):
    """Importing figures into <project>/figures/ and loading them as data URIs."""

    def test_import_copies_once_and_names_others_uniquely(self):
        src_dir = os.path.join(self.tmp, "outside")
        os.makedirs(src_dir)
        src = os.path.join(src_dir, "plot.png")
        Path(src).write_bytes(png_bytes())
        project = os.path.join(self.tmp, "project")
        os.makedirs(project)

        sandbox.picked([src])
        first = figures.import_figure(project, src)
        second = figures.import_figure(project, src)
        self.assertTrue(first["success"] and second["success"])
        self.assertEqual(first["relative_path"], "figures/plot.png")
        self.assertEqual(second["relative_path"], "figures/plot.png")  # the same file: its copy
        self.assertTrue(first["data_uri"].startswith("data:image/png;base64,"))
        # another picture of the same name: a copy of its own
        other_dir = os.path.join(self.tmp, "other")
        os.makedirs(other_dir)
        other = os.path.join(other_dir, "plot.png")
        Path(other).write_bytes(png_bytes(color="green"))
        sandbox.picked([other])
        self.assertEqual(figures.import_figure(project, other)["relative_path"], "figures/plot_1.png")
        self.assertEqual(sorted(os.listdir(os.path.join(project, "figures"))), ["plot.png", "plot_1.png"])

    def test_reimporting_a_file_already_in_figures(self):
        project = self.tmp
        os.makedirs(os.path.join(project, "figures"))
        inside = os.path.join(project, "figures", "a.png")
        Path(inside).write_bytes(png_bytes())
        res = figures.import_figure(project, inside)
        self.assertTrue(res["success"], res.get("error"))
        self.assertEqual(res["relative_path"], os.path.join("figures", "a.png"))

    def test_load_relative_to_project(self):
        os.makedirs(os.path.join(self.tmp, "figures"))
        Path(self.tmp, "figures", "b.png").write_bytes(png_bytes("blue"))
        res = figures.load_figure_data_uri(self.tmp, "figures/b.png")
        self.assertTrue(res["success"])
        self.assertTrue(res["data_uri"].startswith("data:image/png;base64,"))
        self.assertFalse(figures.load_figure_data_uri(self.tmp, "figures/missing.png")["success"])


    def test_save_pasted_image(self):
        uri = "data:image/png;base64," + base64.b64encode(png_bytes()).decode()
        first = figures.save_figure_data(self.tmp, uri, "pasted-20260101")
        second = figures.save_figure_data(self.tmp, uri, "pasted-20260101")
        self.assertTrue(first["success"], first.get("error"))
        self.assertEqual(first["relative_path"], os.path.join("figures", "pasted-20260101.png"))
        self.assertEqual(second["relative_path"], os.path.join("figures", "pasted-20260101_1.png"))
        self.assertEqual(Path(self.tmp, first["relative_path"]).read_bytes(), png_bytes())
        # Odd names are cleaned; other content types refused.
        odd = figures.save_figure_data(self.tmp, uri, "../../etc/pass wd.png")
        self.assertEqual(odd["relative_path"], os.path.join("figures", "pass-wd.png"))
        self.assertFalse(figures.save_figure_data(self.tmp, "data:text/html;base64,PGI+", "x")["success"])
        self.assertFalse(figures.save_figure_data("", uri, "x")["success"])

    def test_linked_figure_follows_its_original(self):
        src_dir = os.path.join(self.tmp, "analysis")
        os.makedirs(src_dir)
        original = os.path.join(src_dir, "plot.png")
        Path(original).write_bytes(png_bytes("red"))
        project = os.path.join(self.tmp, "project")
        os.makedirs(project)
        sandbox.picked([original])
        rel = figures.import_figure(project, original)["relative_path"]
        sandbox.forget_roots()  # another session: followed because linking trusted it
        item = [{"filePath": rel, "originalPath": original}]

        self.assertEqual(figures.refresh_linked_figures(project, item)["updated"], [])  # unchanged

        Path(original).write_bytes(png_bytes("blue", size=(8, 8)))  # the script made a new plot
        later = os.stat(original).st_mtime + 5
        os.utime(original, (later, later))
        res = figures.refresh_linked_figures(project, item)
        self.assertEqual([u["filePath"] for u in res["updated"]], [rel])
        self.assertTrue(res["updated"][0]["data_uri"].startswith("data:image/png;base64,"))
        self.assertEqual(Path(project, rel).read_bytes(), Path(original).read_bytes())

        self.assertEqual(figures.refresh_linked_figures(project, item)["updated"], [])  # copied once
        os.remove(original)
        self.assertEqual(figures.refresh_linked_figures(project, item)["updated"], [])  # missing original: kept


class PdfTest(TempDirTest):
    """The raster PDF fallback (images -> PDF pages)."""

    def test_images_to_pdf(self):
        uris = [f"data:image/png;base64,{base64.b64encode(png_bytes(c)).decode()}" for c in ("red", "green")]
        out = os.path.join(self.tmp, "deck.pdf")
        self.assertTrue(pdf_export.images_to_pdf(uris, out)["success"])
        data = Path(out).read_bytes()
        self.assertTrue(data.startswith(b"%PDF"))
        self.assertEqual(data.count(b"/Type /Page\n") + data.count(b"/Type /Page "), 2)

    def test_missing_html_for_vector_pdf(self):
        self.assertFalse(pdf_export.print_html_to_pdf(os.path.join(self.tmp, "none.html"))["success"])


class FontsTest(TempDirTest):
    """Project fonts, licence reading and the helpers behind the font list."""

    def test_style_names(self):
        self.assertEqual(fonts._weight_style("Bold Italic"), (700, "italic"))
        self.assertEqual(fonts._weight_style("SemiBold"), (600, "normal"))
        self.assertEqual(fonts._weight_style("Regular"), (400, "normal"))
        self.assertEqual(fonts._names_from_filename("/x/MyFont-SemiBoldItalic.woff2"), ("My Font", "Semi Bold Italic"))

    def test_builtin_font_licence(self):
        woff2 = REPO / "libs" / "fonts" / "eb-garamond-latin-400-normal.woff2"
        if not woff2.is_file():
            self.skipTest("built-in fonts not downloaded yet (start the app once)")
        lic = fonts.font_license(str(woff2))
        self.assertTrue(lic["open"])
        self.assertTrue(lic["embeddable"])

    def test_restricted_font_is_not_embeddable(self):
        ttf = a_system_ttf()
        if not ttf or fonts.TTFont is None:
            self.skipTest("no TrueType font or fontTools available")
        font = fonts.TTFont(ttf)
        font["OS/2"].fsType = 0x0002  # "restricted licence embedding"
        for rec in font["name"].names:
            if rec.nameID == 13:  # licence description
                rec.string = "Commercial licence, all rights reserved"
            if rec.nameID == 14:  # licence URL
                rec.string = "https://foundry.example/eula"
        path = os.path.join(self.tmp, "Restricted-Regular.ttf")
        font.save(path)
        lic = fonts.font_license(path)
        self.assertFalse(lic["embeddable"])
        self.assertEqual(lic["embedding"], "restricted")
        self.assertFalse(lic["open"])

    def test_project_fonts(self):
        ttf = a_system_ttf()
        if not ttf:
            self.skipTest("no TrueType font on this machine")
        res = fonts.import_font_files(self.tmp, [ttf, os.path.join(self.tmp, "not-a-font.txt")])
        self.assertTrue(res["success"])
        self.assertEqual(len(res["fonts"]), 1)
        face = res["fonts"][0]
        self.assertTrue(face["family"])
        self.assertTrue(face["data_uri"].startswith("data:font/"))
        self.assertIn("license", face)
        self.assertTrue(os.path.isfile(os.path.join(self.tmp, "fonts", os.path.basename(ttf))))

    def test_system_font_list(self):
        res = fonts.list_system_fonts()
        self.assertTrue(res["success"])
        self.assertIsInstance(res["families"], list)


class UserSettingsTest(TempDirTest):
    """Recent projects and inspector settings, in a temporary config folder."""

    def test_default_project_folder(self):
        with mock.patch.dict(os.environ, {"GLUONSLIDES_CONFIG_DIR": self.tmp}):
            talks = os.path.join(self.tmp, "talks")
            os.makedirs(os.path.join(talks, "One"))
            Path(talks, "One", "One.gl").write_text(".project {One} version:2\n")
            self.assertIsNone(user_settings.default_project_parent())
            user_settings.add_recent_project("One", os.path.join(talks, "One", "One.gl"))
            self.assertEqual(user_settings.default_project_parent(), talks)  # where the last project is
            other = os.path.join(self.tmp, "elsewhere")
            os.makedirs(other)
            user_settings.remember_project_parent(other)
            self.assertEqual(user_settings.default_project_parent(), other)  # the folder last used wins
            user_settings.set_ui_pref("hiddenPanes", ["slides"])
            self.assertEqual(user_settings.get_ui_prefs()["hiddenPanes"], ["slides"])

    def test_user_layouts(self):
        """The user's slide layouts for every project: layouts.gl in the config folder."""
        self.assertEqual(user_settings.get_user_layouts()["text"], "")  # none yet
        text = ".layout {quote} margin:10\n\t.glue {quote} x:10 y:30 width:80 height:50\n"
        self.assertTrue(user_settings.save_user_layouts(text)["success"])
        got = user_settings.get_user_layouts()
        self.assertEqual(got["text"], text)
        self.assertTrue(got["path"].endswith("layouts.gl"))

    def test_default_layouts_shipped(self):
        """The app's layouts are a file next to the app (and packaged with it)."""
        from backend import APP_DIR as app_dir
        default = Path(app_dir) / "layouts" / "default.gl"
        self.assertTrue(default.is_file())
        self.assertIn(".layout {text-figure}", default.read_text(encoding="utf-8"))
        spec = (Path(app_dir) / "packaging" / "gluonslides.spec").read_text(encoding="utf-8")
        self.assertIn('"layouts"', spec)

    def setUp(self):
        super().setUp()
        env = mock.patch.dict(os.environ, {"GLUONSLIDES_CONFIG_DIR": os.path.join(self.tmp, "config")})
        # Old settings files in the repo root would otherwise be copied in.
        legacy = mock.patch.object(user_settings, "APP_DIR", Path(self.tmp) / "no-legacy")
        env.start()
        legacy.start()
        self.addCleanup(env.stop)
        self.addCleanup(legacy.stop)

    def test_recents(self):
        project = os.path.join(self.tmp, "A.gl")
        Path(project).write_text(".project {A}\n")
        self.assertTrue(user_settings.add_recent_project("A", project)["success"])
        self.assertTrue(user_settings.add_recent_project("Gone", os.path.join(self.tmp, "deleted.gl"))["success"])
        recents = user_settings.get_recent_projects()["projects"]
        self.assertEqual([r["name"] for r in recents], ["A"])  # missing files are dropped
        self.assertEqual(recents[0]["type"], "slides")  # no type: slides
        page = os.path.join(self.tmp, "P.gl")
        Path(page).write_text("# a comment\n.project {P} type:page width:1200\n.page {P} id:1\n")
        user_settings.add_recent_project("P", page)
        self.assertEqual({r["name"]: r["type"] for r in user_settings.get_recent_projects()["projects"]}, {"P": "page", "A": "slides"})
        # a site: its pages under it (home first, the site's title, else the page's own name; missing files left out)
        os.makedirs(os.path.join(self.tmp, "talks"))
        Path(self.tmp, "talks", "T.gl").write_text(".project {My talk}\n")
        site = os.path.join(self.tmp, "S.gl")
        Path(site).write_text('.project {S} type:site\n.section {Results}\n.entry {talks/T.gl}\n.entry {P.gl} title:"The page"\n.entry {gone.gl}\n.home {A.gl}\n')
        user_settings.add_recent_project("S", site)
        s = next(r for r in user_settings.get_recent_projects()["projects"] if r["name"] == "S")
        self.assertEqual(s["type"], "site")
        self.assertEqual([(p["name"], p["type"], p["home"]) for p in s["pages"]], [("A", "slides", True), ("My talk", "slides", False), ("The page", "page", False)])
        self.assertEqual(s["pages"][1]["path"], os.path.join(self.tmp, "talks", "T.gl"))

    def test_inspector_settings(self):
        self.assertTrue(user_settings.save_inspector_settings('{"tabSize": 4}')["success"])
        self.assertEqual(user_settings.get_inspector_settings()["settings"], {"tabSize": 4})
        self.assertFalse(user_settings.save_inspector_settings("[1, 2]")["success"])


class StorageTest(TempDirTest):
    """The start screen's housekeeping (backend/storage.py): a recent forgotten, a project
    deleted (only its own folder), the downloaded components measured and removed."""

    def setUp(self):
        super().setUp()
        env = {"GLUONSLIDES_CONFIG_DIR": os.path.join(self.tmp, "config"), "GLUONSLIDES_DATA_DIR": os.path.join(self.tmp, "data")}
        self.env = mock.patch.dict(os.environ, env)
        self.env.start()
        self.addCleanup(self.env.stop)
        self.project("config", "recents.json", text="[]")  # (not the repo's old copy)
        from backend import storage
        self.trashed = []
        trash = mock.patch.object(storage, "_trash", side_effect=lambda f: (self.trashed.append(f), shutil.rmtree(f)))
        trash.start()
        self.addCleanup(trash.stop)

    def project(self, *parts, text=".project {Talk} version:2\n"):
        p = Path(self.tmp, *parts)
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text)
        return str(p)

    def test_forget_and_delete_a_project(self):
        from backend import storage
        gl = self.project("talks", "Talk", "Talk.gl")
        self.project("talks", "Talk", "figures", "plot.png", text="x" * 1000)
        self.project("talks", "Talk", "shapes.gl", text=".function {badge}\n")  # a library: not another project
        user_settings.add_recent_project("Talk", gl)
        user_settings.remove_recent_project(gl)
        self.assertEqual(user_settings.get_recent_projects()["projects"], [])
        self.assertTrue(os.path.exists(gl))  # forgotten, not deleted
        info = storage.project_delete_info(gl)
        self.assertEqual((info["folder"], info["files"]), (os.path.dirname(gl), 3))
        self.assertGreater(info["bytes"], 1000)
        user_settings.add_recent_project("Talk", gl)
        self.assertTrue(storage.delete_project(gl)["success"])
        self.assertEqual(self.trashed, [os.path.dirname(gl)])  # to the Trash, not deleted for good
        self.assertFalse(os.path.exists(os.path.dirname(gl)))
        self.assertTrue(os.path.isdir(os.path.join(self.tmp, "talks")))  # only its folder
        self.assertEqual(user_settings.get_recent_projects()["projects"], [])

    def test_a_folder_that_is_not_the_projects_own_stays(self):
        from backend import storage
        shared = self.project("talks", "A.gl")
        self.project("talks", "B.gl", text=".project {B} version:2\n")
        self.assertIn("other projects", storage.delete_project(shared)["error"])
        repo = self.project("repo", "Talk.gl")
        os.makedirs(os.path.join(self.tmp, "repo", ".git"))
        self.assertIn("git", storage.delete_project(repo)["error"])
        with mock.patch.dict(os.environ, {"HOME": os.path.join(self.tmp, "home")}):
            home_gl = self.project("home", "Talk.gl")
            docs_gl = self.project("home", "Documents", "Talk.gl")
            self.assertFalse(storage.delete_project(home_gl)["success"])
            self.assertFalse(storage.delete_project(docs_gl)["success"])
        self.assertTrue(all(os.path.exists(p) for p in (shared, repo, home_gl, docs_gl)))
        self.assertFalse(storage.delete_project(os.path.join(self.tmp, "nothing.gl"))["success"])

    def test_a_folder_holding_anything_else_stays(self):
        """Saved in a folder of repositories or unrelated files: refused, whatever its place."""
        from backend import storage
        loose = self.project("work", "notes.gl")
        self.project("work", "site", "index.js", text="x")            # a folder a project has no use for
        self.project("work", "report.docx", text="x")                 # a file a project does not make
        self.project("work", "figures", "plot.png", text="x")
        err = storage.delete_project(loose)["error"]
        self.assertIn("site/", err)
        self.assertIn("report.docx", err)
        nested = self.project("repos", "notes.gl")
        self.project("repos", "data", "other", "Other.gl")             # a project deeper down
        self.assertIn("other projects", storage.delete_project(nested)["error"])
        inner_git = self.project("deep", "notes.gl")
        os.makedirs(os.path.join(self.tmp, "deep", "figures", "lib", ".git"))
        self.assertIn(".git", storage.delete_project(inner_git)["error"])
        self.assertEqual(self.trashed, [])
        self.assertTrue(all(os.path.exists(p) for p in (loose, nested, inner_git)))

    def test_downloaded_components_measured_and_removed(self):
        from backend import storage
        data = os.path.join(self.tmp, "data", "extras")
        self.project("data", "extras", "pymupdf-1.28.2", "pymupdf", "lib.so", text="x" * 3000)
        self.project("data", "extras", "equations", "models", "model.onnx", text="x" * 5000)
        self.project("data", "extras", "translate", "site", "ct2.so", text="x" * 2000)
        self.project("data", "extras", "translate", "models", "en_fr", "model.bin", text="x" * 4000)
        got = storage.extras_usage()
        sizes = {i["id"]: i["bytes"] for i in got["items"]}
        self.assertEqual(sizes, {"pymupdf": 3000, "equations": 5000, "translate": 2000, "translate-model:en_fr": 4000})
        self.assertEqual(got["total"], 14000)
        self.assertIn("English → French", next(i["label"] for i in got["items"] if i["id"] == "translate-model:en_fr"))
        self.assertTrue(storage.remove_extra("translate-model:en_fr")["success"])
        self.assertTrue(os.path.isdir(os.path.join(data, "translate", "site")))  # the engine stays
        self.assertTrue(storage.remove_extra("pymupdf")["success"])
        self.assertFalse(os.path.exists(os.path.join(data, "pymupdf-1.28.2")))
        self.assertFalse(storage.remove_extra("../../config")["success"])  # only what it lists
        self.assertEqual({i["id"] for i in storage.extras_usage()["items"]}, {"equations", "translate"})


class SnapEnvTest(unittest.TestCase):
    """Undoing variables leaked by snap-packaged terminals (VSCodium snap)."""

    def test_snap_paths_are_removed_and_originals_restored(self):
        env = {
            "GTK_PATH": "/snap/codium/495/usr/lib/x86_64-linux-gnu/gtk-3.0",
            "XDG_DATA_HOME": "/home/me/snap/codium/495/.local/share",
            "XDG_DATA_DIRS": "/snap/codium/495/usr/share:/usr/share",
            "XDG_DATA_DIRS_VSCODE_SNAP_ORIG": "/usr/share",
            "GIO_MODULE_DIR_VSCODE_SNAP_ORIG": "",
            "GIO_MODULE_DIR": "/home/me/snap/codium/common/.cache/gio-modules",
            "SNAP_NAME": "codium",
            "HOME": "/home/me",
        }
        snap_env.sanitize_snap_environment(env)
        self.assertEqual(env, {"XDG_DATA_DIRS": "/usr/share", "HOME": "/home/me"})

    def test_normal_environment_is_untouched(self):
        env = {"GTK_PATH": "/usr/lib/gtk-3.0", "HOME": "/home/me"}
        snap_env.sanitize_snap_environment(env)
        self.assertEqual(env, {"GTK_PATH": "/usr/lib/gtk-3.0", "HOME": "/home/me"})


class PresentationTest(unittest.TestCase):
    """The audience window of the presenter view (pywebview is faked)."""

    class FakeWindow:
        def __init__(self, x=0, y=0, width=1200, height=750, url="http://127.0.0.1:5000/index.html"):
            self.x, self.y, self.width, self.height, self.url = x, y, width, height, url
            self.js = []
            self.destroyed = False
            self.events = mock.Mock()
            self.events.closed = []

        def get_current_url(self):
            return self.url

        def evaluate_js(self, code):
            self.js.append(code)

        def destroy(self):
            self.destroyed = True

    class Screen:
        def __init__(self, x, y, width, height):
            self.x, self.y, self.width, self.height = x, y, width, height

    def setUp(self):
        self.main = self.FakeWindow()
        self.created = []

        def create_window(title, url, **kwargs):
            win = self.FakeWindow(url=url)
            win.kwargs = kwargs
            win.events.closed = mock.MagicMock()
            self.created.append(win)
            return win

        fake = mock.Mock(windows=[self.main], screens=[self.Screen(0, 0, 1920, 1080)], create_window=create_window)
        patcher = mock.patch.object(presentation, "webview", fake)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.webview = fake
        self.pres = presentation.Presentation()

    def test_one_screen_opens_a_normal_window(self):
        res = self.pres.open("<html>deck</html>", js_api=None)
        self.assertTrue(res["success"])
        self.assertFalse(res["fullscreen"])
        win = self.created[0]
        self.assertEqual(win.url, "http://127.0.0.1:5000/present/audience.html")
        self.assertNotIn("fullscreen", win.kwargs)
        self.assertEqual(self.pres.html, "<html>deck</html>")

    def test_second_screen_gets_the_audience_full_screen(self):
        projector = self.Screen(1920, 0, 1280, 720)
        self.webview.screens = [self.Screen(0, 0, 1920, 1080), projector]
        res = self.pres.open("x", js_api=None)
        self.assertTrue(res["fullscreen"])
        self.assertIs(self.created[0].kwargs["screen"], projector)
        self.assertTrue(self.created[0].kwargs["fullscreen"])
        self.assertEqual(self.pres.screen_count()["count"], 2)

    def test_audience_screen_is_the_one_without_the_app(self):
        laptop = self.Screen(1280, 0, 1920, 1080)
        self.webview.screens = [self.Screen(0, 0, 1280, 720), laptop]
        self.main.x = 0  # app window on the first screen
        self.pres.open("x", js_api=None)
        self.assertIs(self.created[0].kwargs["screen"], laptop)

    def test_messages_both_ways(self):
        self.pres.open("x", js_api=None)
        self.pres.control({"type": "gluon-control", "action": "goto", "slide": 2, "step": 1})
        self.assertIn('"slide": 2', self.created[0].js[-1])
        self.assertIn("gluonAudience", self.created[0].js[-1])
        self.pres.event({"type": "gluon-position", "slide": 3})
        self.assertIn("gluon-remote", self.main.js[-1])
        self.assertIn('"slide": 3', self.main.js[-1])

    def test_close_and_reopen(self):
        self.pres.open("x", js_api=None)
        self.pres.close()
        self.assertTrue(self.created[0].destroyed)
        self.assertFalse(self.pres.control({"action": "next"})["success"])
        self.pres.open("y", js_api=None)
        self.assertEqual(len(self.created), 2)

    def test_user_closing_the_audience_window_tells_the_app(self):
        self.pres.open("x", js_api=None)
        self.pres._on_closed()
        self.assertIn("gluon-audience-closed", self.main.js[-1])
        self.assertIsNone(self.pres.window)


class DesktopTest(TempDirTest):
    """System clipboard (Ctrl+V on the canvas) and dropped file paths."""

    def test_file_drops_are_taken_from_webkit(self):
        # files known from the drag: the app takes the drop (WebKitGTK froze on a .csv)
        self.assertTrue(desktop.take_over_drop(["/home/me/runs.csv"], 100.0, 101.0))
        self.assertFalse(desktop.take_over_drop([], 100.0, 101.0))  # text into a text field: WebKit's
        self.assertFalse(desktop.take_over_drop(["/old.png"], 100.0, 200.0))  # stale: an earlier drag

    def test_clipboard_screenshot_becomes_a_png_data_uri(self):
        with mock.patch.object(desktop, "_read_with_gtk", return_value={"png": png_bytes()}):
            res = desktop.read_clipboard()
        self.assertTrue(res["success"])
        self.assertTrue(res["data_uri"].startswith("data:image/png;base64,"))
        self.assertEqual(base64.b64decode(res["data_uri"].split(",", 1)[1]), png_bytes())

    def test_copied_image_files_give_their_paths(self):
        img = os.path.join(self.tmp, "my plot.png")
        txt = os.path.join(self.tmp, "notes.txt")
        for p in (img, txt):
            Path(p).write_bytes(b"x")
        uris = ["file://" + img.replace(" ", "%20"), "file://" + txt]
        self.assertEqual(desktop._image_files(desktop._paths_from_uris(uris)), [img])
        with mock.patch.object(desktop, "_read_with_gtk", return_value={"paths": [img]}):
            self.assertEqual(desktop.read_clipboard(), {"success": True, "paths": [img]})

    def test_clipboard_text(self):
        with mock.patch.object(desktop, "_read_with_gtk", return_value={"text": "Hello\nworld"}):
            self.assertEqual(desktop.read_clipboard(), {"success": True, "text": "Hello\nworld"})

    def test_navigation_away_from_the_app_is_blocked(self):
        app = "http://127.0.0.1:8123/index.html"
        block = desktop.should_block_navigation
        self.assertTrue(block(app, "file:///home/me/plot.png", False))       # a dropped file
        self.assertTrue(block(app, "file:///home/me/plot.png", True))
        self.assertTrue(block(app, "https://example.org/pic.png", False))    # a dropped web image
        self.assertFalse(block(app, "http://127.0.0.1:8123/index.html", False))  # reload
        self.assertFalse(block(app, "https://example.org/", True))            # a link
        self.assertFalse(block(app, "about:srcdoc", False))                   # Present mode's frame

    def test_nothing_on_the_clipboard(self):
        with mock.patch.object(desktop, "_read_with_gtk", return_value={}):
            self.assertEqual(desktop.read_clipboard(), {"success": True})

    def test_falls_back_to_a_command_without_gtk(self):
        with mock.patch.object(desktop, "_read_with_gtk", side_effect=ImportError("no gi")), \
                mock.patch.object(desktop, "_read_with_command", return_value={"png": png_bytes()}):
            self.assertIn("data_uri", desktop.read_clipboard())

    def test_dropped_paths_are_taken_once(self):
        drops = desktop.DroppedFiles()
        drops.on_drop({"dataTransfer": {"files": [
            {"name": "a.png", "pywebviewFullPath": "/data/a.png"},
            {"name": "b.png"},  # no path known
        ]}})
        self.assertEqual(drops.take(), ["/data/a.png"])
        self.assertEqual(drops.take(), [])

    def test_old_drops_are_forgotten(self):
        drops = desktop.DroppedFiles()
        drops.on_drop({"dataTransfer": {"files": [{"name": "a.png", "pywebviewFullPath": "/data/a.png"}]}})
        with mock.patch.object(desktop.time, "monotonic", return_value=desktop.time.monotonic() + 60):
            self.assertEqual(drops.take(), [])

    def test_api_exposes_them(self):
        from backend.api import Api
        api = Api()
        for name in ("read_clipboard", "set_clipboard_text", "take_dropped_paths"):
            self.assertTrue(callable(getattr(api, name)))
        self.assertEqual(api.take_dropped_paths(), {"success": True, "paths": []})


class OtherSystemsClipboardTest(unittest.TestCase):
    """macOS / Windows clipboard (simulated here): Pillow for images, commands for text."""

    def test_image_on_macos_or_windows(self):
        from PIL import ImageGrab
        for platform in ("darwin", "win32"):
            with mock.patch.object(desktop.sys, "platform", platform), \
                    mock.patch.object(ImageGrab, "grabclipboard", return_value=Image.new("RGB", (3, 2), "blue")):
                res = desktop.read_clipboard()
            self.assertTrue(res["data_uri"].startswith("data:image/png;base64,"), platform)

    def test_files_copied_in_explorer(self):
        from PIL import ImageGrab
        with tempfile.TemporaryDirectory() as tmp:
            img = os.path.join(tmp, "plot.png")
            Path(img).write_bytes(b"x")
            with mock.patch.object(desktop.sys, "platform", "win32"), \
                    mock.patch.object(ImageGrab, "grabclipboard", return_value=[img, os.path.join(tmp, "a.txt")]):
                self.assertEqual(desktop.read_clipboard(), {"success": True, "paths": [img]})

    def test_text_through_pbpaste_and_powershell(self):
        from PIL import ImageGrab
        for platform, out, expected_cmd in (("darwin", b"hello", "pbpaste"), ("win32", b"hello\r\n", "powershell")):
            done = subprocess.CompletedProcess([], 0, stdout=out)
            with mock.patch.object(desktop.sys, "platform", platform), \
                    mock.patch.object(ImageGrab, "grabclipboard", return_value=None), \
                    mock.patch.object(desktop.subprocess, "run", return_value=done) as run:
                self.assertEqual(desktop.read_clipboard(), {"success": True, "text": "hello"}, platform)
            self.assertEqual(run.call_args[0][0][0], expected_cmd)

    def test_setting_text(self):
        for platform, expected_cmd in (("darwin", "pbcopy"), ("win32", "powershell")):
            with mock.patch.object(desktop.sys, "platform", platform), \
                    mock.patch.object(desktop.subprocess, "run") as run:
                self.assertEqual(desktop.set_clipboard_text("GluonSlides objects"), {"success": True})
            self.assertEqual(run.call_args[0][0][0], expected_cmd)
            self.assertEqual(run.call_args[1]["input"], b"GluonSlides objects")


class UpdatesTest(TempDirTest):
    """'A new version is available' (nothing is downloaded): GitHub faked."""

    def setUp(self):
        super().setUp()
        patcher = mock.patch.dict(os.environ, {"GLUONSLIDES_CONFIG_DIR": self.tmp})
        patcher.start()
        self.addCleanup(patcher.stop)

    @staticmethod
    def release(tag):
        return lambda: {"tag_name": tag, "html_url": f"https://github.com/x/releases/tag/{tag}"}

    def test_versions_are_compared_as_numbers(self):
        self.assertEqual(updates.parse_version("v0.10.0"), (0, 10, 0))
        self.assertGreater(updates.parse_version("v0.10.0"), updates.parse_version("0.9.9"))
        self.assertEqual(updates.parse_version("v1.2.0-rc1"), (1, 2, 0))
        self.assertIsNone(updates.parse_version("latest"))

    def test_newer_release(self):
        r = updates.check_for_update("0.2.1", self.release("v0.3.0"))
        self.assertTrue(r["newer"])
        self.assertEqual((r["version"], r["current"]), ("0.3.0", "0.2.1"))
        self.assertTrue(r["url"].endswith("v0.3.0"))

    def test_same_or_older_release(self):
        self.assertFalse(updates.check_for_update("0.2.1", self.release("v0.2.1"))["newer"])
        self.assertFalse(updates.check_for_update("0.2.1", self.release("v0.2.0"))["newer"])

    def test_skipped_version_is_not_mentioned_again(self):
        updates.set_preferences(skipped="0.3.0")
        self.assertFalse(updates.check_for_update("0.2.1", self.release("v0.3.0"))["newer"])
        self.assertTrue(updates.check_for_update("0.2.1", self.release("v0.4.0"))["newer"])

    def test_turned_off_means_no_request(self):
        updates.set_preferences(check=False)
        asked = mock.Mock(side_effect=AssertionError("GitHub was asked"))
        r = updates.check_for_update("0.2.1", asked)
        self.assertFalse(r["newer"])
        self.assertFalse(r["check"])
        asked.assert_not_called()

    def test_offline_is_quiet(self):
        def offline():
            raise OSError("no network")
        r = updates.check_for_update("0.2.1", offline)
        self.assertTrue(r["success"])
        self.assertFalse(r["newer"])
        self.assertIn("no network", r["error"])


BEAMER_FIXTURE = REPO / "tests" / "backend" / "fixtures" / "beamer"


class BeamerImportTest(TempDirTest):
    """Beamer .tex / .zip -> slides (backend/importers/beamer.py), on a small talk using each feature."""

    def setUp(self):
        super().setUp()
        from backend.importers import import_talk
        self.import_talk = import_talk
        res = import_talk(str(BEAMER_FIXTURE / "talk.tex"), self.tmp, "Test Talk")
        self.assertTrue(res["success"], res)
        self.res, self.p = res, res["project"]
        self.slides = {s["title"]: s for s in self.p["slides"]}

    def texts(self, title):
        return [e for e in self.slides[title]["elements"] if e["type"] == "text"]

    def test_document_settings(self):
        self.assertEqual((self.p["width"], self.p["height"]), (1920, 1080))  # aspectratio=169
        self.assertEqual((self.p["title"], self.p["author"], self.p["date"]), ("A Test Talk", "Ana, Bo", "2026"))
        self.assertTrue(self.res["path"].endswith(os.path.join("Test Talk", "Test Talk.gl")))

    def test_slides_sections_and_section_slides(self):
        titles = [s["title"] for s in self.p["slides"]]
        self.assertEqual(titles, ["A Test Talk", "Intro", "First x^2 frame", "Columns", "End", "References"])
        self.assertEqual(self.slides["Columns"]["section"], "Intro")
        self.assertEqual(self.slides["References"]["section"], "End")
        self.assertEqual(self.slides["Intro"]["master"], "Plain")  # \AtBeginSection slide

    def test_masters_title_bar_and_page_number(self):
        beamer = next(m for m in self.p["masters"] if m["name"] == "Beamer")
        bar = next(e for e in beamer["elements"] if e["type"] == "shape")
        self.assertEqual(bar["bg"], "#d9d9d9")  # \setbeamercolor{frametitle}{bg=barbg}
        self.assertIn("\\slidenumber / \\totalslides", [e.get("content") for e in beamer["elements"]])
        title = self.texts("Columns")[0]
        self.assertEqual((title["content"], title["textAlign"]), ("Columns", "center"))

    def test_text_formatting_math_and_notes(self):
        body = [e["content"] for e in self.texts("First x^2 frame")]
        self.assertIn("Some **bold** and *italic* text with $a_k + \\R$ inline.", body)
        self.assertIn("$$\\argmin_{x \\in \\R} \\cL(x)$$", body)
        self.assertEqual(self.slides["First x^2 frame"]["notes"], "Say hello first.")
        self.assertEqual(self.texts("First x^2 frame")[0]["fontFamily"], "Inter")

    def test_overlays_become_steps(self):
        steps = {e["content"]: e.get("step", 1) for e in self.texts("First x^2 frame")}
        self.assertEqual((steps["- One"], steps["- Two"], steps["- Three"]), (1, 2, 3))
        self.assertEqual(steps["$$\\argmin_{x \\in \\R} \\cL(x)$$"], 2)  # after \pause
        # a row shown from step 2: two versions, the first gone when the second comes
        rows = [e for e in self.texts("Columns") if "aligned" in e["content"]]
        self.assertEqual([(e.get("step", 1), e.get("until")) for e in rows], [(1, 1), (2, None)])
        self.assertIn("\\phantom{c }", rows[0]["content"])
        self.assertEqual(rows[1]["bg"], "transparent")  # no covering needed
        figs = [e for e in self.slides["Columns"]["elements"] if e["type"] == "figure"]
        # \includegraphics<1> then <2->: the first is gone at step 2, same place
        self.assertEqual([(f.get("step", 1), f.get("until")) for f in figs], [(1, 1), (2, None)])
        self.assertEqual((figs[0]["x"], figs[0]["y"]), (figs[1]["x"], figs[1]["y"]))

    def test_alternating_images_share_their_place(self):
        figs = [e for e in self.slides["Columns"]["elements"] if e["type"] == "figure"]
        self.assertEqual([f["filePath"] for f in figs], ["figures/plot.png", "figures/plot2.png"])
        self.assertEqual([f.get("step", 1) for f in figs], [1, 2])
        self.assertEqual((figs[0]["x"], figs[0]["y"]), (figs[1]["x"], figs[1]["y"]))
        self.assertAlmostEqual(figs[0]["height"] / figs[0]["width"], 0.75, places=2)
        for f in ("plot.png", "plot2.png"):
            self.assertTrue(os.path.isfile(os.path.join(self.tmp, "Test Talk", "figures", f)))
        self.assertTrue(figs[0]["originalPath"].endswith("plot.png") and figs[0]["sync"] == "yes")

    def test_nested_columns_become_a_columns_element_inside_their_column(self):
        inner = next(e for e in self.slides["Columns"]["elements"] if e["type"] == "columns")
        self.assertEqual([c["content"] for c in inner["columns"]], ["Inner left", "Inner right"])
        self.assertEqual([c["width"] for c in inner["columns"]], [50, 50])
        fig = next(e for e in self.slides["Columns"]["elements"] if e["type"] == "figure")
        self.assertLess(inner["x"] + inner["width"], fig["x"] + 2)  # within the 0.6 column

    def test_boxes_tables_citations_bibliography(self):
        box = next(e for e in self.slides["Columns"]["elements"] if e["type"] == "shape")
        self.assertEqual((box["borderStyle"], box["borderCol"], box["bg"]), ("dashed", "#d8e2ec", "#ffffff"))  # colorV!20!white
        contents = [e["content"] for e in self.texts("Columns")]
        self.assertIn("Boxed note, see \\cite{smith2020}.", contents)
        table = next(e for e in self.slides["Columns"]["elements"] if e["type"] == "table")
        self.assertEqual(table["rows"], [["$x$", "one"], ["$y$", "two"]])
        self.assertEqual((table["header"], table["borders"]), ("no", "none"))  # no rules in the tabular
        self.assertIn("\\printbibliography", [e["content"] for e in self.texts("References")])
        self.assertIn("@article{smith2020", self.p["bib"])

    def test_macros_for_katex(self):
        m = self.p["macros"]
        self.assertIn("\\newcommand{\\R}{\\mathbb{R}}", m)
        self.assertIn("\\newcommand{\\colorV}{\\color{#3e6e9e}}", m)  # colour name resolved
        self.assertIn("\\newcommand{\\argmin}{\\operatorname*{arg\\,min}}", m)
        self.assertIn("\\newcommand{\\pair}[2]", m)

    def test_from_a_zip_like_overleaf(self):
        import zipfile
        z = os.path.join(self.tmp, "talk.zip")
        with zipfile.ZipFile(z, "w") as zf:
            for f in BEAMER_FIXTURE.rglob("*"):
                if f.is_file():
                    zf.write(f, f.relative_to(BEAMER_FIXTURE))
            zf.writestr("../escape.txt", "must not be written outside")
        res = self.import_talk(z, self.tmp, "From Zip")
        self.assertTrue(res["success"], res)
        self.assertEqual(len(res["project"]["slides"]), 6)
        fig = next(e for s in res["project"]["slides"] for e in s["elements"] if e["type"] == "figure")
        self.assertEqual((fig["originalPath"], fig.get("sync")), ("", None))  # a temporary copy: not linked
        self.assertFalse(os.path.exists(os.path.join(os.path.dirname(self.tmp), "escape.txt")))

    def test_errors(self):
        self.assertFalse(self.import_talk(os.path.join(self.tmp, "nope.tex"), self.tmp, "X")["success"])
        doc = os.path.join(self.tmp, "a.docx")
        Path(doc).write_text("x")
        self.assertIn("Choose", self.import_talk(doc, self.tmp, "X")["error"])
        again = self.import_talk(str(BEAMER_FIXTURE / "talk.tex"), self.tmp, "Test Talk")
        self.assertIn("already exists", again["error"])  # never mixed into an earlier import


class PptxImportTest(TempDirTest):
    """PowerPoint -> slides (backend/importers/pptx.py), on a deck built by tests/backend/pptx_fixture.py."""

    def setUp(self):
        super().setUp()
        import sys as _sys
        _sys.path.insert(0, str(REPO / "tests" / "backend"))
        import pptx_fixture
        from backend.importers import import_talk
        src = pptx_fixture.build(os.path.join(self.tmp, "deck.pptx"))
        res = import_talk(src, self.tmp, "Deck")
        self.assertTrue(res["success"], res)
        self.p = res["project"]
        self.title, self.content = self.p["slides"]

    def els(self, slide, kind):
        return [e for e in slide["elements"] if e["type"] == kind]

    def test_deck_settings_and_titles(self):
        self.assertEqual((self.p["width"], self.p["height"]), (1920, 1080))
        self.assertEqual((self.p["title"], self.p["author"]), ("Imported Deck", "Ana"))
        self.assertEqual([s["title"] for s in self.p["slides"]], ["Imported Deck", "Content"])

    def test_layouts_become_masters_with_their_shapes(self):
        names = {m["name"]: m for m in self.p["masters"]}
        self.assertEqual(set(names), {"Title Slide", "Title and Content"})
        self.assertEqual([e["bg"] for e in names["Title and Content"]["elements"]], ["#aa0000"])  # the layout's logo
        self.assertEqual(self.content["master"], "Title and Content")

    def test_background_sections_notes(self):
        bg = self.els(self.title, "shape")[0]
        self.assertEqual((bg["bg"], bg["width"], bg["height"], bg.get("locked")), ("#102030", 1920, 1080, "yes"))
        self.assertEqual((self.title["section"], self.content["section"]), ("Opening", "Main"))
        self.assertEqual(self.content["notes"], "Speaker notes here")

    def test_text_bullets_formatting_links(self):
        body = next(e["content"] for e in self.els(self.content, "text") if "First point" in e["content"])
        lines = body.split("\n")
        self.assertEqual(lines[0], "- First point")
        self.assertEqual(lines[1], "    - .style fontSize:88% {**bold sub**}")  # level 2: 28 pt under 32 (the master's)
        self.assertEqual(lines[2], '- [.style fontColor:#ff0000 {red link}](https://example.org)')
        self.assertEqual(lines[3], "1. Numbered")
        boxed = next(e for e in self.els(self.content, "text") if e["content"] == "In a box")
        self.assertEqual(boxed["textAlign"], "center")
        self.assertEqual(boxed["fontSize"], 40)  # 20 pt on a 13.33 in wide slide -> 1920 px

    def test_shapes_lines_tables_groups_pictures(self):
        shapes = self.els(self.content, "shape")
        kinds = [(s["kind"], s["bg"]) for s in shapes]
        self.assertIn(("rect", "#228844"), kinds)
        self.assertIn(("ellipse", "#ffcc00"), kinds)
        rounded = next(s for s in shapes if s["bg"] == "#8888ff")
        self.assertGreater(rounded.get("radius", 0), 0)
        self.assertIn(("rect", "#aa0000"), kinds)  # inside a group
        line = self.els(self.content, "path")[0]
        self.assertEqual((line.get("end"), line["stroke"]), ("arrow", "#333333"))
        table = self.els(self.content, "table")[0]
        self.assertEqual(table["rows"], [["h1", "h2"], ["a", "b"]])
        self.assertEqual((table["header"], table["stripes"]), ("yes", "yes"))  # python-pptx default table style
        fig = self.els(self.content, "figure")[0]
        self.assertTrue(os.path.isfile(os.path.join(self.tmp, "Deck", fig["filePath"])))
        self.assertAlmostEqual(fig["width"] / fig["height"], 2.0, places=1)

    def test_click_animations_become_steps(self):
        fig = self.els(self.content, "figure")[0]
        oval = next(s for s in self.els(self.content, "shape") if s["kind"] == "ellipse")
        self.assertEqual((fig.get("step"), oval.get("step")), (2, 3))
        self.assertEqual(fig.get("until"), 3)  # it exits on the 3rd click: last shown at step 3


class PptxInheritTest(TempDirTest):
    """Text that takes its look from the layout, the master and the theme
    (backend/importers/pptx_text.py)."""

    def test_inherited_looks(self):
        import sys as _sys
        _sys.path.insert(0, str(REPO / "tests" / "backend"))
        import pptx_fixture
        from backend.importers import import_talk
        src = pptx_fixture.build_inherited(os.path.join(self.tmp, "deck.pptx"))
        res = import_talk(src, self.tmp, "Inherit", {})
        self.assertTrue(res["success"], res)
        els = [e for e in res["project"]["slides"][0]["elements"] if e["type"] == "text"]
        title = next(e for e in els if e["content"] == "Inherited")
        # 50 pt from the layout, at 1920 / 960 pt -> 2 px per pt
        self.assertEqual((title["fontSize"], title["textAlign"], title["verticalAlign"]), (100, "center", "bottom"))
        self.assertEqual(title["fontFamily"], "Rubik")  # +mj-lt: the theme's major font
        self.assertEqual(title["fontColor"], "#123456")  # tx2 -> lt2 through the colour map
        body = next(e for e in els if "Plain words" in e["content"])
        self.assertEqual((body.get("bold"), body["content"]), ("yes", "- Plain words"))  # the master's bold, on the box
        raised = next(e for e in els if e["content"].startswith("E = mc"))
        self.assertEqual(raised["content"], "E = mc<sup>2</sup>")
        self.assertIn("Line one<br>Line&emsp;&emsp;two", [e["content"] for e in els])  # a line break kept, a tab as a wide space


    def test_gradients_outlines_dashes(self):
        """A gradient fill → bg:linear-gradient(…) (a slide's too); a picture's outline → its border; a dashed line."""
        import sys as _sys
        _sys.path.insert(0, str(REPO / "tests" / "backend"))
        import pptx_fixture
        from lxml import etree
        from pptx import Presentation
        from pptx.dml.color import RGBColor
        from pptx.enum.dml import MSO_LINE_DASH_STYLE
        from pptx.enum.shapes import MSO_CONNECTOR, MSO_SHAPE
        from pptx.util import Inches, Pt
        from backend.importers import import_talk
        A = "http://schemas.openxmlformats.org/drawingml/2006/main"
        prs = Presentation()
        prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)
        s = prs.slides.add_slide(prs.slide_layouts[6])
        box = s.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(1), Inches(1), Inches(3), Inches(1))
        box.fill.gradient()
        stops = box.fill.gradient_stops
        stops[0].color.rgb, stops[1].color.rgb = RGBColor(0xE6, 0x91, 0x38), RGBColor(0x99, 0x00, 0x00)
        box.fill.gradient_angle = 0
        pic = s.shapes.add_picture(pptx_fixture.png((0, 128, 0)), Inches(5), Inches(1), Inches(2), Inches(1))
        pic.line.color.rgb = RGBColor(0x59, 0x59, 0x59)
        pic.line.width = Pt(3)
        line = s.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Inches(1), Inches(4), Inches(6), Inches(4))
        line.line.dash_style = MSO_LINE_DASH_STYLE.DASH
        bg = s.background.fill
        bg.gradient()
        bg.gradient_stops[0].color.rgb, bg.gradient_stops[1].color.rgb = RGBColor(0xFF, 0xFF, 0xFF), RGBColor(0, 0, 0)
        src = os.path.join(self.tmp, "g.pptx")
        prs.save(src)
        res = import_talk(src, self.tmp, "Grad", {})
        self.assertTrue(res["success"], res)
        els = res["project"]["slides"][0]["elements"]
        fills = [e["bg"] for e in els if e["type"] == "shape"]
        self.assertTrue(fills[0].startswith("linear-gradient("), fills)  # the slide's, at the back
        self.assertIn("linear-gradient(90deg, #e69138 0%, #990000 100%)", fills)
        fig = next(e for e in els if e["type"] == "figure")
        self.assertEqual((fig["borderCol"], fig["borderWidth"]), ("#595959", 6))  # 3 pt at 2 px per pt
        dashed = next(e for e in els if e["type"] == "path")
        self.assertEqual(dashed["dash"], "dashed")


class OmmlTest(TempDirTest):
    """Office math (OMML) in a PowerPoint text as LaTeX (backend/importers/omml.py): Keynote writes its
    equations so in a .pptx, PowerPoint inside <mc:AlternateContent> with a picture as fallback."""

    MNS = "http://schemas.openxmlformats.org/officeDocument/2006/math"
    ANS = "http://schemas.openxmlformats.org/drawingml/2006/main"

    def math(self, body):
        from lxml import etree
        return etree.fromstring(f'<m:oMath xmlns:m="{self.MNS}" xmlns:a="{self.ANS}">{body}</m:oMath>')

    @staticmethod
    def r(t, colour=None, sty=None):
        rpr = f'<m:rPr><m:sty m:val="{sty}"/></m:rPr>' if sty else ""
        fill = f'<a:rPr><a:solidFill><a:srgbClr val="{colour}"/></a:solidFill></a:rPr>' if colour else ""
        return f"<m:r>{rpr}{fill}<m:t>{t}</m:t></m:r>"

    def latex(self, body, default="#000000"):
        from backend.importers.omml import omml_latex
        from backend.importers.pptx_text import TextStyles
        colour = lambda rpr: TextStyles.colour_of(self.styles, rpr)  # noqa: E731
        return omml_latex(self.math(body), colour, default)

    def setUp(self):
        super().setUp()
        from pptx import Presentation
        from backend.importers.pptx_text import TextStyles
        self.styles = TextStyles(Presentation())

    def test_structures(self):
        r = self.r
        self.assertEqual(self.latex(r("P") + r("e") + r("=") + f"<m:f><m:num>{r('ρ')}<m:sSub><m:e>{r('C')}</m:e><m:sub>{r('p')}</m:sub></m:sSub></m:num><m:den>{r('λ')}</m:den></m:f>"),
                         r"Pe=\frac{\rho C_{p}}{\lambda}")
        # Keynote's sum: the operator with its limits under and over it
        self.assertEqual(self.latex(f"<m:limUpp><m:e><m:limLow><m:e>{r('∑')}</m:e><m:lim>{r('i=1')}</m:lim></m:limLow></m:e><m:lim>{r('N')}</m:lim></m:limUpp>"),
                         r"\sum_{i=1}^{N}")
        self.assertEqual(self.latex(f'<m:nary><m:naryPr><m:chr m:val="∫"/></m:naryPr><m:sub>{r("Ω")}</m:sub><m:sup/><m:e>{r("f")}{r("dx")}</m:e></m:nary>'),
                         r"\int_{\Omega}fdx")
        # Keynote's hat: a lone combining accent above; a bold letter by its style
        self.assertEqual(self.latex(f"<m:limUpp><m:e>{r('u', sty='b')}</m:e><m:lim>{r(chr(0x302))}</m:lim></m:limUpp>"), r"\hat{\mathbf{u}}")
        self.assertEqual(self.latex(f'<m:d><m:dPr><m:begChr m:val="{{"/><m:endChr m:val="}}"/></m:dPr><m:e>{r("x")}</m:e></m:d>'), r"\left\{x\right\}")
        self.assertEqual(self.latex(f"<m:func><m:fName>{r('exp', sty='p')}</m:fName><m:e>{r('x')}</m:e></m:func>"), r"\exp x")
        self.assertEqual(self.latex(f'<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>{r("2")}</m:e></m:rad>'), r"\sqrt{2}")
        self.assertEqual(self.latex(r("∇") + r("⋅") + r("u") + r("&amp;")), r"\nabla\cdot u\&")
        # Keynote's aligned: a matrix with hidden placeholders, an empty first column for &
        rows = "".join(f"<m:mr><m:e/><m:e>{r(t)}</m:e></m:mr>" for t in ("a=1", "b=2"))
        self.assertEqual(self.latex(f'<m:m><m:mPr><m:plcHide m:val="on"/></m:mPr>{rows}</m:m>'), r"\begin{aligned} & a=1 \\ & b=2\end{aligned}")

    def test_what_katex_could_not_read(self):
        """An aligned row in a colour (its & outside the colour's braces), a bracket \\left can't take, a
        backslash in words: KaTeX reads each."""
        r = self.r
        rows = f'<m:eqArr><m:e>{r("a", "FF0000")}{r("&amp;=b", "FF0000")}</m:e><m:e>{r("c")}{r("&amp;=d")}</m:e></m:eqArr>'
        aligned = self.latex(rows)
        self.assertIn(r"{\color{#ff0000}a}&{\color{#ff0000}=b}", aligned.replace("#FF0000", "#ff0000"))
        odd = self.latex(f'<m:d><m:dPr><m:begChr m:val="⟦"/><m:endChr m:val="⟧"/></m:dPr><m:e>{r("x")}</m:e></m:d>')
        self.assertIn(r"\left.", odd)
        words = self.latex('<m:r><m:rPr><m:nor/></m:rPr><m:t>a\\b</m:t></m:r>')
        self.assertIn(r"\textbackslash{}", words)
        katex = REPO / "libs" / "katex.min.js"
        if not katex.is_file() or not shutil.which("node"):
            self.skipTest("KaTeX or node not here")
        script = ("const m={exports:{}};require('vm').runInNewContext(require('fs').readFileSync(process.argv[1],'utf8'),"
                  "{module:m,exports:m.exports});for(const t of JSON.parse(process.argv[2]))"
                  "m.exports.renderToString(t,{throwOnError:true,displayMode:true});console.log('ok')")
        res = subprocess.run(["node", "-e", script, str(katex), json.dumps([aligned, odd, words])], capture_output=True, text=True, timeout=60)
        self.assertEqual(res.stdout.strip(), "ok", res.stderr[-500:] + "\n" + aligned + "\n" + odd + "\n" + words)

    def test_colours_kept_other_than_the_texts_own(self):
        r = self.r
        self.assertEqual(self.latex(r("L") + r("(") + r("θ", "FF0000") + r(")") + r("=") + r("0")), r"L({\color{#ff0000}\theta})=0")
        # one colour for a whole structure: one group around it
        frac = f"<m:f><m:num>{r('1', '0000FF')}</m:num><m:den>{r('Pe', '0000FF')}</m:den></m:f>"
        self.assertEqual(self.latex(r("x") + frac), r"x{\color{#0000ff}\frac{1}{Pe}}")
        # the whole equation in the text's colour (or a step away from it): no \color
        self.assertEqual(self.latex(r("x", "D71E00"), default="#d81e00"), "x")

    def deck(self):
        """A .pptx with a Keynote-style equation in a paragraph and a PowerPoint-style one in mc:AlternateContent."""
        from copy import deepcopy
        from lxml import etree
        from pptx import Presentation
        from pptx.util import Inches
        prs = Presentation()
        slide = prs.slides.add_slide(prs.slide_layouts[6])
        A14 = "http://schemas.microsoft.com/office/drawing/2010/main"
        MC = "http://schemas.openxmlformats.org/markup-compatibility/2006"
        frac = f"<m:f><m:num>{self.r('a')}</m:num><m:den>{self.r('b', 'FF0000')}</m:den></m:f>"

        def put_math(box, para=True, jc=None):
            p = box.text_frame.paragraphs[0]._p
            pr = f'<m:oMathParaPr><m:jc m:val="{jc}"/></m:oMathParaPr>' if jc else ""
            inner = f"<m:oMathPara>{pr}<m:oMath>{frac}</m:oMath></m:oMathPara>" if para else f"<m:oMath>{frac}</m:oMath>"
            p.append(etree.fromstring(f'<a14:m xmlns:a14="{A14}" xmlns:m="{self.MNS}" xmlns:a="{self.ANS}">{inner}</a14:m>'))

        keynote = slide.shapes.add_textbox(Inches(1), Inches(1), Inches(3), Inches(1))
        put_math(keynote, para=False)
        office = slide.shapes.add_textbox(Inches(1), Inches(3), Inches(3), Inches(1))
        put_math(office)
        sp = office._element
        alt = etree.fromstring(f'<mc:AlternateContent xmlns:mc="{MC}"><mc:Choice xmlns:a14="{A14}" Requires="a14"/><mc:Fallback/></mc:AlternateContent>')
        sp.addprevious(alt)
        alt[0].append(sp)  # the math's box in mc:Choice
        alt[1].append(deepcopy(sp))  # (PowerPoint puts a picture here: never shown twice)
        path = os.path.join(self.tmp, "src", "math.pptx")
        os.makedirs(os.path.dirname(path), exist_ok=True)
        prs.save(path)
        return path

    def test_equations_in_a_deck_keynote_and_powerpoint(self):
        from backend.importers import import_talk
        res = import_talk(self.deck(), self.tmp, "Math", {})
        self.assertTrue(res["success"], res)
        texts = [e["content"] for e in res["project"]["slides"][0]["elements"] if e["type"] == "text"]
        # in the line (Keynote): set as the words are, never cut; displayed (PowerPoint): $$
        self.assertEqual(texts, [r"$\displaystyle{\frac{a}{{\color{#ff0000}b}}}$", "$$\n" + r"\frac{a}{{\color{#ff0000}b}}" + "\n$$"])


class PptxDrawingsTest(TempDirTest):
    """PowerPoint shapes without an element of their own (backend/importers/pptx_draw.py),
    cropped pictures, mixed sizes, fields, and a chart taken from the deck's PDF."""

    def setUp(self):
        super().setUp()
        import sys as _sys
        _sys.path.insert(0, str(REPO / "tests" / "backend"))
        import pptx_fixture
        from backend.importers import import_talk
        self.import_talk = import_talk
        os.makedirs(os.path.join(self.tmp, "src"))
        self.src = pptx_fixture.build_drawings(os.path.join(self.tmp, "src", "deck.pptx"))

    def run_import(self, source, name):
        res = self.import_talk(source, self.tmp, name, {})
        self.assertTrue(res["success"], res)
        return res, res["project"]["slides"][0]["elements"]

    def test_cropped_pictures_freeforms_connectors_text(self):
        res, els = self.run_import(self.src, "Plain")
        figs = [e for e in els if e["type"] == "figure"]
        with Image.open(os.path.join(res["folder"], figs[0]["filePath"])) as im:
            self.assertEqual(im.size, (200, 100))  # the middle half, as shown
            self.assertEqual(im.getpixel((100, 50)), (0, 128, 0))
        svgs = [f for f in figs if f["filePath"].endswith(".svg")]
        self.assertEqual(len(svgs), 1)  # the curved connector
        self.assertIn(" C", Path(res["folder"], svgs[0]["filePath"]).read_text())
        # the freeform (one piece): a path to edit, its points a cubic Bézier through the triangle's corners
        tri = next(e for e in els if e["type"] == "path" and e.get("curve") == "bezier")
        self.assertEqual((tri.get("closed"), tri["fill"].lower()), ("yes", "#ccddee"))
        self.assertEqual(len(tri["points"]), 10)  # start, then 3 pieces of 3
        px = 1920 / 13.333  # per inch
        corners = [(round(tri["x"] + p[0] * tri["width"]), round(tri["y"] + p[1] * tri["height"])) for p in tri["points"][::3]]
        self.assertEqual(corners, [(round(4 * px), round(px)), (round(6 * px), round(3 * px)), (round(4 * px), round(3 * px)), (round(4 * px), round(px))])
        texts = [e["content"] for e in els if e["type"] == "text"]
        self.assertIn("Bibliography &#91;4&#93; costs 5\\$ .style fontSize:50% {small print}", texts)
        self.assertIn("\\slidenumber", texts)
        # no PDF: the chart is a dashed box saying so
        self.assertTrue(any("Chart (not imported)" in t for t in texts))
        self.assertFalse(any(f.get("missing") for f in figs))

    def test_freeform_arcs_and_pieces(self):
        """custGeom → a Bézier run: an arc as cubic pieces ending where it ends; several pieces → None (a picture)."""
        from lxml import etree
        from backend.importers import pptx_draw
        A = "http://schemas.openxmlformats.org/drawingml/2006/main"
        arc = etree.fromstring(
            f'<sp xmlns:a="{A}"><a:custGeom><a:pathLst><a:path w="100" h="100" fill="none">'
            '<a:moveTo><a:pt x="100" y="50"/></a:moveTo>'
            '<a:arcTo wR="50" hR="50" stAng="0" swAng="10800000"/></a:path></a:pathLst></a:custGeom></sp>')
        bez = pptx_draw.custom_bezier(arc, 200, 200)  # a half circle, drawn twice as large
        self.assertEqual((len(bez["points"]), bez["closed"], bez["filled"]), (7, False, False))  # two 90° pieces
        end, mid = bez["points"][-1], bez["points"][3]
        self.assertAlmostEqual(end[0], 0, places=6)
        self.assertAlmostEqual(end[1], 100, places=6)
        self.assertAlmostEqual(mid[0], 100, places=6)
        self.assertAlmostEqual(mid[1], 200, places=6)  # the bottom of the circle
        two = etree.fromstring(
            f'<sp xmlns:a="{A}"><a:custGeom><a:pathLst><a:path w="10" h="10">'
            '<a:moveTo><a:pt x="0" y="0"/></a:moveTo><a:lnTo><a:pt x="5" y="5"/></a:lnTo>'
            '<a:moveTo><a:pt x="8" y="8"/></a:moveTo><a:lnTo><a:pt x="9" y="9"/></a:lnTo></a:path></a:pathLst></a:custGeom></sp>')
        self.assertIsNone(pptx_draw.custom_bezier(two, 10, 10))

    def test_connectors_attached_in_powerpoint_come_attached(self):
        _res, els = self.run_import(self.src, "Links")
        boxes = [e for e in els if e["type"] == "shape" and e.get("kind", "rect") == "rect" and e["width"] < 400 and e["y"] > 700]
        link = next(e for e in els if e["type"] == "path" and e.get("from"))
        self.assertEqual((link["from"], link["to"], link["route"]), (f"{boxes[0]['id']}@right", f"{boxes[1]['id']}@left", "straight"))

    def test_a_runs_own_look_as_a_style_on_its_words(self):
        """A run's colour, size, font and underline over the box's: .style … {…}; glued to a word: the older forms."""
        from pptx import Presentation
        from pptx.dml.color import RGBColor
        from pptx.util import Inches, Pt
        prs = Presentation()
        s = prs.slides.add_slide(prs.slide_layouts[6])
        p = s.shapes.add_textbox(Inches(1), Inches(1), Inches(8), Inches(1)).text_frame.paragraphs[0]
        for text, font, colour, under in [("Plain words and ", "Arial", None, False), ("a quote", "Times New Roman", None, True),
                                          (" then H", "Arial", None, False), ("2", "Arial", RGBColor(0xCC, 0, 0), False)]:
            r = p.add_run()
            r.text, r.font.name, r.font.size, r.font.underline = text, font, Pt(20), under
            if colour:
                r.font.color.rgb = colour
        path = os.path.join(self.tmp, "src", "runs.pptx")
        prs.save(path)
        _res, els = self.run_import(path, "Runs")
        box = next(e for e in els if e["type"] == "text")
        self.assertEqual(box["fontFamily"], "Arial")
        self.assertEqual(box["content"], 'Plain words and .style fontFamily:"Times New Roman" underline:yes {a quote} then H\\textcolor{#cc0000}{2}')

    def test_the_decks_pdf_gives_the_chart(self):
        try:
            import pymupdf as fz
        except ImportError:
            self.skipTest("PyMuPDF not installed")
        doc = fz.open()
        p = doc.new_page(width=960, height=540)
        p.insert_text((72, 300), "Bibliography [4] costs 5$ small print", fontsize=14)
        p.draw_rect(fz.Rect(576, 288, 864, 504), color=(0, 0, 1), fill=(0.6, 0.7, 0.9))  # the chart as drawn
        doc.save(os.path.join(self.tmp, "src", "deck.pdf"))  # next to the .pptx: used
        res, els = self.run_import(self.src, "WithPdf")
        texts = [e.get("content") for e in els if e["type"] == "text"]
        self.assertFalse(any("Chart (not imported)" in (t or "") for t in texts))
        chart = next(e for e in els if e["type"] == "figure" and "chart" in e["filePath"])
        self.assertTrue(os.path.isfile(os.path.join(res["folder"], chart["filePath"])))
        self.assertEqual(res["ground_truth"], "deck.pdf")


    def test_text_insets_and_the_pdfs_words(self):
        res, els = self.run_import(self.src, "Insets")
        box = next(e for e in els if e["type"] == "text" and "Bibliography" in (e.get("content") or ""))
        # PowerPoint writes 0.1" in from the sides, 0.05" down from the top (144 px an inch here)
        self.assertEqual((round(box["x"]), round(box["y"]), round(box["width"])), (158, 583, 835))
        self.assertNotIn("ink", box)  # no PDF: nothing to fit to

    def test_the_decks_pdf_gives_each_text_its_place_and_colour(self):
        try:
            import pymupdf as fz
        except ImportError:
            self.skipTest("PyMuPDF not installed")
        doc = fz.open()
        p = doc.new_page(width=960, height=540)
        p.insert_text((72, 300), "Bibliography [4] costs 5$ small print", fontsize=14, color=(1, 0, 0))
        doc.save(os.path.join(self.tmp, "src", "deck.pdf"))
        res, els = self.run_import(self.src, "Inked")
        box = next(e for e in els if e["type"] == "text" and "Bibliography" in (e.get("content") or ""))
        x0, y0, x1, y1 = box["ink"]  # where the PDF has its words, in slide pixels (twice the PDF's points)
        self.assertAlmostEqual(x0, 144, delta=2)
        self.assertTrue(560 < y0 < 600 < y1 < 615, box["ink"])
        self.assertEqual(box["fontColor"], "#ff0000")  # all its words red there
        self.assertEqual(res["project"]["groundTruth"]["inked"], 1)


class ReferencesTest(unittest.TestCase):
    r"""References written as text become \cite and BibTeX entries (backend/importers/references.py)."""

    def talk(self):
        return {"slides": [
            {"elements": [{"type": "text", "content": "Some properties $[$Gruhlke, Robert, Anthony Nouy, and Philipp Trunschke. 2024$]$."},
                          {"type": "text", "content": "From flows to momentum [Polyak, B.T. 1964] (Smith et al., 2020). WCCM (Munich, 2026)."}]},
            {"elements": [{"type": "columns", "columns": [
                {"content": "(2024) R. Gruhlke, A. Nouy, P. Trunschke.\n\n(2023) Müller J., Zeinhofer M."}]},
                {"type": "text", "content": "📗 &#91;1998&#93; Amari, Shun-ichi. “Natural Gradient Works Efficiently in Learning.” (1998). https://doi.org/10.1162/089976698300017746"}]}]}

    def test_inline_references_cite_and_lists_give_entries(self):
        from backend.importers.references import cite_references
        r = self.talk()
        got = cite_references(r)
        self.assertEqual((got["entries"], got["cites"], r["citestyle"]), (5, 3, "authoryear"))
        a, b = (e["content"] for e in r["slides"][0]["elements"])
        self.assertEqual(a, "Some properties \\cite{gruhlke2024}.")
        self.assertEqual(b, "From flows to momentum \\cite{polyak1964} \\cite{smith2020}. WCCM (Munich, 2026).")  # a place is not a reference
        self.assertIn("(2024) R. Gruhlke", r["slides"][1]["elements"][0]["columns"][0]["content"])  # a list stays as written
        bib = r["bib"]
        self.assertIn("@misc{gruhlke2024,\n  author = {Gruhlke, Robert and Nouy, Anthony and Trunschke, Philipp}", bib)  # one entry, both forms
        self.assertIn("author = {Müller, J and Zeinhofer, M}", bib)
        self.assertIn("title = {Natural Gradient Works Efficiently in Learning}", bib)
        self.assertIn("url = {https://doi.org/10.1162/089976698300017746}", bib)
        self.assertEqual(bib.count("@misc{gruhlke2024"), 1)

    def test_two_works_of_one_year_and_odd_text(self):
        """(Smith 2020a) and (Smith 2020b) are two works; text that looks almost like a reference is read quickly."""
        import time
        from backend.importers.references import cite_references
        r = {"slides": [{"elements": [{"type": "text", "content": "First (Smith 2020a), then (Smith 2020b), again (Smith 2020a)."},
                                      {"type": "text", "content": "(Aa" + " .a" * 40 + " x"}]},
                        {"elements": [{"type": "text", "content": "[2020a] Smith, John. “Waves in rods.”\n\n[2020b] Smith, John. “Heat in plates.”"}]}]}
        t = time.time()
        got = cite_references(r)
        self.assertLess(time.time() - t, 2)
        self.assertEqual(got["entries"], 2)
        self.assertEqual(r["slides"][0]["elements"][0]["content"], "First \\cite{smith2020a}, then \\cite{smith2020b}, again \\cite{smith2020a}.")

    def test_crossref_completes_only_the_same_work(self):
        from backend.importers.references import cite_references
        answers = {"items": [
            {"issued": {"date-parts": [[1998]]}, "author": [{"family": "Amari", "given": "Shun-ichi"}], "title": ["Natural Gradient Works Efficiently in Learning"],
             "container-title": ["Neural Computation"], "volume": "10", "issue": "2", "page": "251-276", "DOI": "10.1162/089976698300017746", "type": "journal-article"}]}
        asked = []

        def fetch(url):
            asked.append(url)
            return {"message": answers if "Amari" in url else {"items": [
                {"issued": {"date-parts": [[1999]]}, "author": [{"family": "Other"}], "title": ["Something else"]}]}}
        r = self.talk()
        got = cite_references(r, lookup=True, fetch=fetch)
        self.assertEqual(got["completed"], 1)
        self.assertEqual(len(asked), 5)
        self.assertIn("@article{amari1998,", r["bib"])
        self.assertIn("journal = {Neural Computation}", r["bib"])
        self.assertIn("pages = {251--276}", r["bib"])
        self.assertIn("@misc{polyak1964,", r["bib"])  # Crossref's answer was another work: left as found

    def test_an_existing_key_is_not_taken(self):
        from backend.importers.references import cite_references
        r = {"bib": "@book{amari1998,\n  title = {Mine}\n}\n", "slides": [{"elements": [{"type": "text", "content": "[Amari, Shun-ichi. 1998]"}]}]}
        cite_references(r)
        self.assertEqual(r["slides"][0]["elements"][0]["content"], "\\cite{amari1998a}")
        self.assertTrue(r["bib"].startswith("@book{amari1998,"))

class TalkFontsTest(TempDirTest):
    """The fonts an imported talk uses: copied into fonts/ when installed with an open licence, named when missing."""

    def test_fonts_used_copied_or_named(self):
        from backend.importers import _talk_fonts, fonts_used
        result = {"slides": [{"elements": [
            {"type": "text", "fontFamily": "Nowhere Sans", "content": 'a .style fontFamily:"Inter" {b}'},
            {"type": "text", "fontFamily": "Installed Open", "content": "words"},
            {"type": "text", "fontFamily": "sans-serif", "content": "generic"}]}]}
        self.assertEqual(fonts_used(result), ["Nowhere Sans", "Installed Open", "Inter"])
        reg = os.path.join(self.tmp, "Open-Regular.ttf")
        bold = os.path.join(self.tmp, "Open-Bold.ttf")
        for f in (reg, bold):
            open(f, "wb").write(b"font")
        folder = os.path.join(self.tmp, "Talk")
        os.makedirs(folder)
        cands = lambda fam: [("Regular", reg), ("Bold", bold)] if fam == "Installed Open" else []
        with mock.patch("backend.fonts._system_font_candidates", side_effect=cands), \
             mock.patch("backend.fonts.font_license", return_value={"open": True}):
            _talk_fonts(result, folder)
        self.assertEqual(result["fonts"], {"copied": ["Installed Open"], "missing": ["Nowhere Sans"]})  # Inter is built in
        self.assertEqual(sorted(os.listdir(os.path.join(folder, "fonts"))), ["Open-Bold.ttf", "Open-Regular.ttf"])
        self.assertIn("Font not on this computer: Nowhere Sans", result["warnings"][0])

class EquationsTest(TempDirTest):
    """Pictures of equations read back to LaTeX (backend/importers/equations.py), with a stand-in
    for the model (the real one is an optional 220 MB download), and choosing its wheels."""

    def deck(self, pictures):
        from PIL import ImageDraw
        from pptx import Presentation
        from pptx.util import Inches
        prs = Presentation()
        prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)
        s = prs.slides.add_slide(prs.slide_layouts[6])
        for i, (kind, size) in enumerate(pictures):
            if kind == "formula":  # dark thin strokes on white: looks like an equation
                im = Image.new("RGB", size, "white")
                d = ImageDraw.Draw(im)
                d.text((10, size[1] // 3), "a + b = c", fill="black")
                d.line((10, size[1] - 10, size[0] - 10, size[1] - 10), fill="black", width=2)
            else:  # a photo: many colours
                import random
                random.seed(1)
                im = Image.new("RGB", size)
                im.putdata([(random.randrange(256), random.randrange(256), random.randrange(256)) for _ in range(size[0] * size[1])])
            buf = io.BytesIO()
            im.save(buf, format="PNG")
            buf.seek(0)
            s.shapes.add_picture(buf, Inches(1 + 4 * i), Inches(1), Inches(3), Inches(3 * size[1] / size[0]))
        path = os.path.join(self.tmp, "eq.pptx")
        prs.save(path)
        return path

    class Reader:
        def __init__(self, answers):
            self.answers, self.seen = list(answers), 0

        def read(self, img):
            self.seen += 1
            return self.answers.pop(0)

    def run_import(self, path, reader):
        from backend.importers import import_talk
        with mock.patch("backend.importers.extras.load_equation_reader", return_value=reader):
            res = import_talk(path, self.tmp, f"Eq{len(os.listdir(self.tmp))}", {"equations": True})
        self.assertTrue(res["success"], res)
        return res["project"]["slides"][0]["elements"]

    def test_a_sure_reading_replaces_the_picture(self):
        reader = self.Reader([("a+b=c", -0.01)])
        els = self.run_import(self.deck([("formula", (300, 80)), ("photo", (120, 120))]), reader)
        self.assertEqual(reader.seen, 1)  # the photo is not tried
        text = next(e for e in els if e["type"] == "text")
        self.assertEqual((text["content"], text["name"], text["textAlign"]), ("$\\displaystyle a+b=c$", "Recognised equation", "center"))
        self.assertEqual(sum(e["type"] == "figure" for e in els), 1)  # the photo stays

    def placed_deck(self, pictures):
        """A deck with pictures where given: [(PIL image, (left, top, width) in inches)]."""
        from pptx import Presentation
        from pptx.util import Inches
        prs = Presentation()
        prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)
        s = prs.slides.add_slide(prs.slide_layouts[6])
        for im, (left, top, width) in pictures:
            buf = io.BytesIO()
            im.save(buf, format="PNG")
            buf.seek(0)
            s.shapes.add_picture(buf, Inches(left), Inches(top), Inches(width), Inches(width * im.height / im.width))
        path = os.path.join(self.tmp, f"placed{len(os.listdir(self.tmp))}.pptx")
        prs.save(path)
        return path

    def formula(self, words, size=(300, 80)):
        from PIL import ImageDraw
        im = Image.new("RGB", size, "white")
        d = ImageDraw.Draw(im)
        d.text((10, size[1] // 3), words, fill="black")
        d.line((10, size[1] - 20, 140, size[1] - 20), fill="black", width=2)  # enough ink to look like one
        return im

    def test_pieces_read_as_one_and_a_repeated_picture_once(self):
        left, right, same = self.formula("a + b"), self.formula("= c"), self.formula("x = y")
        reader = self.Reader([("a+b=c", -0.01), ("x=y", -0.01)])
        els = self.run_import(self.placed_deck([(left, (1, 1, 3)), (right, (3.8, 1, 3)),  # one equation in two overlapping pieces
                                                (same, (1, 4, 3)), (same, (6, 4, 3))]), reader)
        self.assertEqual(reader.seen, 2)  # the pieces together, then the repeated picture once
        texts = [e for e in els if e["type"] == "text"]
        self.assertEqual(sorted(t["content"] for t in texts), ["$\\displaystyle a+b=c$", "$\\displaystyle x=y$", "$\\displaystyle x=y$"])
        self.assertFalse([e for e in els if e["type"] == "figure"])
        both = next(t for t in texts if "a+b" in t["content"])
        self.assertEqual((both["x"], both["width"]), (144, round(5.8 * 144)))  # the two pieces' box
        x0, y0, x1, y1 = both["ink"]  # where its ink is, for the editor to size and place it
        self.assertTrue(both["inkScale"] and 144 < x0 < x1 < 144 + 5.8 * 144 and 144 < y0 < y1 < 144 + 0.8 * 144, both["ink"])

    def test_a_plot_is_not_read(self):
        from PIL import ImageDraw
        from backend.importers.equations import has_axes
        plot = Image.new("RGB", (300, 200), "white")
        d = ImageDraw.Draw(plot)
        d.line((20, 10, 20, 180), fill="black", width=2)    # y axis
        d.line((20, 180, 290, 180), fill="black", width=2)  # x axis
        d.line([(25, 170), (80, 90), (150, 60), (280, 20)], fill="blue", width=2)
        self.assertTrue(has_axes(plot))
        self.assertFalse(has_axes(self.formula("a + b = c")))
        reader = self.Reader([])
        els = self.run_import(self.placed_deck([(plot, (1, 1, 4))]), reader)
        self.assertEqual((reader.seen, [e["type"] for e in els]), (0, ["figure"]))

    def test_unsure_readings_and_single_symbols_keep_the_picture(self):
        for answer in (("a+b=c", -0.2), ("\\mathcal{N}", -0.001)):
            els = self.run_import(self.deck([("formula", (300, 80))]), self.Reader([answer]))
            self.assertEqual([e["type"] for e in els], ["figure"])

    def test_without_the_component_it_asks_for_it(self):
        from backend.importers import import_talk
        with mock.patch("backend.importers.extras.load_equation_reader", return_value=None):
            res = import_talk(self.deck([("formula", (300, 80))]), self.tmp, "Ask", {"equations": True})
        self.assertEqual(res.get("needs_extra"), "equations")

    def test_one_picture_on_request(self):
        """Right-click "Convert to LaTeX": used even when unsure (flagged), in the figure's place."""
        from backend.importers.equations import read_figure
        os.makedirs(os.path.join(self.tmp, "figures"))
        Image.new("RGB", (300, 80), "white").save(os.path.join(self.tmp, "figures", "eq.png"))
        el = {"type": "figure", "id": 9, "x": 10, "y": 20, "width": 600, "height": 160, "filePath": "figures/eq.png", "step": 2}
        res = read_figure(self.tmp, el, self.Reader([("x^2", -0.3)]))
        self.assertTrue(res["success"], res)
        self.assertTrue(res["unsure"])
        t = res["element"]
        self.assertEqual((t["type"], t["content"], t["id"], t["x"], t["step"]), ("text", "$\\displaystyle x^2$", 9, 10, 2))
        self.assertFalse(read_figure(self.tmp, dict(el, filePath="figures/plot.pdf"), self.Reader([]))["success"])
        self.assertFalse(read_figure(self.tmp, el, self.Reader([("", float("-inf"))]))["success"])
        from backend.api import Api
        sandbox.allow_folder(self.tmp)  # the project opened
        with mock.patch("backend.importers.extras.equation_reader", return_value=None):
            self.assertEqual(Api().read_equation(self.tmp, el).get("needs_extra"), "equations")

    def test_the_wheel_for_this_system(self):
        from backend.importers.extras import wheel_fits
        name = "onnxruntime-1.32.0-cp312-cp312-manylinux_2_28_x86_64.whl"
        self.assertTrue(wheel_fits(name, ("linux", "x86_64"), "cp312"))
        self.assertFalse(wheel_fits(name, ("linux", "x86_64"), "cp313"))
        self.assertFalse(wheel_fits(name, ("linux", "aarch64"), "cp312"))
        self.assertFalse(wheel_fits("onnxruntime-1.32.0-cp314-cp314t-manylinux_2_28_x86_64.whl", ("linux", "x86_64"), "cp314"))
        self.assertTrue(wheel_fits("numpy-2.5.5-cp313-cp313-macosx_14_0_arm64.whl", ("darwin", "arm64"), "cp313"))
        self.assertTrue(wheel_fits("onnxruntime-1.32.0-cp313-cp313-win_amd64.whl", ("win32", "amd64"), "cp313"))


class PdfMathFontTest(unittest.TestCase):
    """A line set in a math font is an equation (a picture of its region): Keynote's and MathType's STIX fonts too."""

    def test_math_fonts(self):
        from backend.importers.pdf import MATH_FONT
        for font in ("CMMI10", "STIXGeneral-Italic", "STIXGeneral-Regular", "STIXSizeOneSym-Regular", "STIXVariants-Regular",
                     "STIXIntegralsUpD-Regular", "STIXTwoMath-Regular", "CambriaMath"):
            self.assertTrue(MATH_FONT.search(font), font)
        for font in ("AvenirNext-Regular", "ArialMT", "Helvetica-Bold", "TimesNewRomanPSMT"):
            self.assertFalse(MATH_FONT.search(font), font)


class PdfImportTest(TempDirTest):
    """PDF -> slides (backend/importers/pdf.py), on a PDF built by tests/backend/pdf_fixture.py."""

    def setUp(self):
        super().setUp()
        try:
            import pymupdf  # noqa: F401
        except ImportError:
            self.skipTest("PyMuPDF not installed (uv sync --extra pdf)")
        import sys as _sys
        _sys.path.insert(0, str(REPO / "tests" / "backend"))
        import pdf_fixture
        from backend.importers import import_talk
        self.import_talk = import_talk
        self.src = pdf_fixture.build(os.path.join(self.tmp, "deck.pdf"))

    def run_import(self, mode="editable", name="Deck"):
        res = self.import_talk(self.src, self.tmp, name, {"pdfMode": mode})
        self.assertTrue(res["success"], res)
        return res["project"]

    def test_editable_text_shapes_pictures(self):
        p = self.run_import()
        self.assertEqual((p["width"], p["height"], p["title"], p["author"]), (1920, 1080, "PDF Deck", "Ana"))
        first = p["slides"][0]
        texts = {e["content"]: e for e in first["elements"] if e["type"] == "text"}
        self.assertIn("**Results**", texts)
        self.assertIn("Plain text and *italic*", texts)  # two runs on one baseline: one line
        self.assertEqual(texts["Red words"]["fontColor"], "#ff0000")
        self.assertEqual(texts["**Results**"]["fontSize"], 64)  # 24 pt on a 720 pt page -> 1920 px
        shapes = [(e["kind"], e["bg"]) for e in first["elements"] if e["type"] == "shape"]
        self.assertIn(("rect", "#33994d"), shapes)
        self.assertIn(("ellipse", "#ffcc00"), shapes)
        line = next(e for e in first["elements"] if e["type"] == "path")
        self.assertEqual(line["stroke"], "#333333")

    def test_math_and_dense_drawings_become_pictures(self):
        p = self.run_import()
        figs = [e["filePath"] for e in p["slides"][0]["elements"] if e["type"] == "figure"]
        self.assertTrue(any("pdf-math-" in f for f in figs))      # the Symbol-font line
        self.assertTrue(any("pdf-drawing-" in f for f in figs))   # the 80-segment "plot"
        self.assertTrue(any("pdf-image-" in f for f in figs))     # the embedded picture
        for f in figs:
            self.assertTrue(os.path.isfile(os.path.join(self.tmp, "Deck", f)))
        self.assertFalse(any("abc" in e.get("content", "") for e in p["slides"][0]["elements"]))
        self.assertTrue(any("Equations are pictures" in w for w in p["warnings"]))

    def test_repeated_content_goes_to_a_master_with_page_numbers(self):
        p = self.run_import()
        master = p["masters"][0]["elements"]
        self.assertIn(("shape", "#cc0000"), [(e["type"], e.get("bg")) for e in master])  # the logo
        self.assertIn("\\slidenumber / \\totalslides", [e.get("content") for e in master])
        self.assertFalse(any(e.get("bg") == "#cc0000" for s in p["slides"] for e in s["elements"]))

    def test_overlay_pages_merge_into_steps(self):
        p = self.run_import()
        self.assertEqual([s["title"] for s in p["slides"]], ["Results", "Steps"])  # 3 pages, 2 slides
        steps = {e["content"]: e.get("step", 1) for e in p["slides"][1]["elements"] if e["type"] == "text"}
        self.assertEqual((steps["First point"], steps["Second point"]), (1, 2))

    def test_content_that_disappears_between_overlay_pages(self):
        import pymupdf as fz
        doc = fz.open()
        for opt in ("Option A", "Option B", "Option C"):  # one frame: three overlay pages
            p = doc.new_page(width=720, height=405)
            p.insert_text((40, 50), "Swapping", fontsize=24, fontname="hebo")
            p.insert_text((40, 110), "A line that stays on every page", fontsize=14)
            p.insert_text((40, 160), opt, fontsize=14)
        for title in ("Other slide", "Third slide", "Fourth slide", "Fifth slide", "Last slide"):  # (the frame isn't "most pages": no master)
            p = doc.new_page(width=720, height=405)
            p.insert_text((40, 50), title, fontsize=24, fontname="hebo")
            p.insert_text((40, 110), f"Something else on {title}", fontsize=14)
        src = os.path.join(self.tmp, "swap.pdf")
        doc.save(src)
        res = self.import_talk(src, self.tmp, "Swap", {"pdfMode": "editable"})
        self.assertTrue(res["success"], res)
        slide = res["project"]["slides"][0]
        spans = {e["content"]: (e.get("step", 1), e.get("until")) for e in slide["elements"] if e["type"] == "text"}
        self.assertEqual([spans.get(f"Option {c}") for c in "ABC"], [(1, 1), (2, 2), (3, None)], (spans, [s["title"] for s in res["project"]["slides"]]))
        self.assertEqual(spans["A line that stays on every page"], (1, None))

    def test_picture_with_editable_text(self):
        p = self.run_import("overlay")
        first = p["slides"][0]["elements"]
        self.assertEqual((first[0]["type"], first[0].get("locked"), first[0]["width"]), ("figure", "yes", 1920))
        self.assertIn("Red words", [e.get("content") for e in first])

    def test_pages_as_pictures(self):
        p = self.run_import("images")
        self.assertEqual([s["title"] for s in p["slides"]], ["Results", "Steps", "Steps"])
        self.assertTrue(all(len(s["elements"]) == 1 and s["elements"][0]["type"] == "figure" for s in p["slides"]))


GT_TEX = r"""\documentclass{beamer}
\begin{document}
\begin{frame}{Hello world}
Alpha beta gamma delta.
\end{frame}
\begin{frame}{Second frame}
\begin{itemize}
\item Epsilon zeta
\pause
\item Theta iota
\end{itemize}
\end{frame}
\end{document}
"""


def build_compiled_pdf(path, unrelated=False):
    """What pdflatex would give for GT_TEX (16:9, frame page labels 1, 2, 2), drawn by PyMuPDF."""
    import pymupdf as fz
    doc = fz.open()
    W, H = 453.5, 255.1
    p = doc.new_page(width=W, height=H)
    p.insert_text((180, 22), "Other things" if unrelated else "Hello world", fontsize=14)
    p.insert_text((40, 120), "Nothing alike here" if unrelated else "Alpha beta gamma delta.", fontsize=10)
    for items in (["Epsilon zeta"], ["Epsilon zeta", "Theta iota"]):
        p = doc.new_page(width=W, height=H)
        p.insert_text((170, 22), "Second frame", fontsize=14)
        for k, item in enumerate(items):
            p.insert_text((50, 100 + 30 * k), item, fontsize=10)
    doc.set_page_labels([{"startpage": 0, "prefix": "", "style": "D", "firstpagenum": 1},
                         {"startpage": 1, "prefix": "", "style": "D", "firstpagenum": 2},
                         {"startpage": 2, "prefix": "", "style": "D", "firstpagenum": 2}])
    doc.save(path)
    return path


class KeynoteWithPptxTest(KeynoteWriter, TempDirTest):
    """A Keynote talk given with its PowerPoint export (backend/importers/combine.py): the .key
    is the main source, the .pptx fills what it lacks (objects, equations kept as pictures)."""

    def make_pptx(self, path, slides=1):
        from lxml import etree
        from pptx import Presentation
        from pptx.util import Emu
        prs = Presentation()
        prs.slide_width, prs.slide_height = Emu(12192000), Emu(6858000)  # 16:9: 1920 x 1080 px
        px = lambda v: Emu(round(v * 12192000 / 1920))  # noqa: E731
        for n in range(slides):
            slide = prs.slides.add_slide(prs.slide_layouts[6])
            slide.shapes.add_textbox(px(100), px(200), px(900), px(80)).text_frame.text = "Loss is now"
            # the Keynote's picture at 1000, 300 is an equation here (Office math)
            eq = slide.shapes.add_textbox(px(1000), px(300), px(400), px(300))
            M, A = OmmlTest.MNS, OmmlTest.ANS
            eq.text_frame.paragraphs[0]._p.append(etree.fromstring(
                f'<a14:m xmlns:a14="http://schemas.microsoft.com/office/drawing/2010/main" xmlns:m="{M}" xmlns:a="{A}">'
                f'<m:oMathPara><m:oMath><m:f><m:num><m:r><m:t>a</m:t></m:r></m:num><m:den><m:r><m:t>b</m:t></m:r></m:den></m:f>'
                '</m:oMath></m:oMathPara></a14:m>'))
            # a table the Keynote import left out
            table = slide.shapes.add_table(2, 2, px(100), px(880), px(600), px(150)).table
            table.cell(0, 0).text = "Mesh"
            table.cell(1, 0).text = "Error"
            # words the Keynote has elsewhere: not added twice
            slide.shapes.add_textbox(px(1200), px(800), px(500), px(80)).text_frame.text = "Faster results"
        prs.save(path)

    def test_the_pptx_fills_the_keynotes_gaps(self):
        from backend.importers import import_talk, resolve_sources
        key, pptx = os.path.join(self.tmp, "talk.key"), os.path.join(self.tmp, "talk.pptx")
        self.make_key(key)
        self.make_pptx(pptx)
        found = resolve_sources([pptx, key])
        self.assertEqual((found["path"], found["ext"], found["companion"]), (key, ".key", pptx))
        res = import_talk([pptx, key], self.tmp, "Both", {})
        self.assertTrue(res["success"], res)
        els = res["project"]["slides"][0]["elements"]
        texts = [e["content"] for e in els if e["type"] == "text"]
        # the picture became the equation, at its place; the table added; nothing twice
        self.assertFalse(any(e["type"] == "figure" for e in els))
        eq = next(e for e in els if e["type"] == "text" and "\\frac{a}{b}" in e["content"])
        self.assertEqual((eq["x"], eq["y"]), (1000, 300))
        self.assertEqual(sum(e["type"] == "table" for e in els), 1)
        self.assertEqual(sum("Loss is" in t for t in texts), 1)
        self.assertFalse(any(t.strip() == "Faster results" for t in texts))
        self.assertIn("2 objects taken from talk.pptx", " ".join(res["project"]["warnings"]))

    def test_another_talk_only_the_keynote(self):
        from backend.importers import import_talk
        key, pptx = os.path.join(self.tmp, "talk.key"), os.path.join(self.tmp, "other.pptx")
        self.make_key(key)
        self.make_pptx(pptx, slides=3)
        res = import_talk([key, pptx], self.tmp, "Key only", {})
        self.assertTrue(res["success"], res)
        els = res["project"]["slides"][0]["elements"]
        self.assertTrue(any(e["type"] == "figure" for e in els))
        self.assertFalse(any(e["type"] == "table" for e in els))
        self.assertIn("other.pptx was not used", " ".join(res["project"]["warnings"]))


class QuarkdownImportTest(TempDirTest):
    """Quarkdown .qd (backend/importers/quarkdown.py): functions, page breaks, math, boxes, columns."""

    def write(self, rel, text):
        p = os.path.join(self.tmp, "talk", rel)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "w" if isinstance(text, str) else "wb") as f:
            f.write(text)
        return p

    def deck(self):
        self.write("figures/plot.png", png_bytes(size=(40, 20)))
        self.write("intro.qd", "# Included\n\nFrom another file.\n")
        return self.write("main.qd", """.docname {Waves}
.doctype {slides}
.docauthors
  - Ana
  - Bo
.theme {darko} layout:{minimal}
.var {speed} {c = 3}

.function {question}
    content:
    .box {Question} type:{note}
        .content

.center
    .text {Waves} size:{huge} weight:{bold}
    .br
    .text {A talk} size:{larger}

.tableofcontents

.pagebreak
# Equations

The speed is .speed and $ \\omega = c k $ inline.

$ u_{tt} = c^2 u_{xx} $

$$$
\\nabla^2 u = 0
$$$

.question
    What is $ k $?

# Columns

.row
    !(50%)[A plot](figures/plot.png)

    .column
        | a | b |
        | --- | --- |
        | 1 | 2 |

.fragment
    Shown later.

.speakernote
    Say it slowly.

<<<

## Not a new slide by itself

Words.

.include {intro.qd}

.mystery {x}
    Kept words.

.pagemargin {bottomright}
    .currentpage / .totalpages
""")

    def test_a_deck(self):
        from backend.importers import import_talk, resolve_sources
        main = self.deck()
        self.assertEqual(resolve_sources(main)["ext"], ".qd")
        self.assertEqual(resolve_sources([os.path.join(self.tmp, "talk")])["path"], main)  # a folder: main.qd
        res = import_talk(main, self.tmp, "Waves", {})
        self.assertTrue(res["success"], res)
        p = res["project"]
        self.assertEqual((p["title"], p["author"], p["width"], p["height"]), ("Waves", "Ana, Bo", 1920, 1400))
        titles = [s["title"] for s in p["slides"]]
        self.assertEqual(titles, ["Slide 1", "Equations", "Columns", "Not a new slide by itself", "Included"])
        texts = lambda n: [e["content"] for e in p["slides"][n]["elements"] if e["type"] == "text"]  # noqa: E731
        # the title slide: centred lines, each in its size; the table of contents lists the slides after it
        first = p["slides"][0]["elements"]
        self.assertEqual([(e["content"], e["textAlign"]) for e in first[:2]], [("**Waves**", "center"), ("A talk", "center")])
        self.assertGreater(first[0]["fontSize"], first[1]["fontSize"])
        self.assertIn("- Equations\n- Columns", texts(0)[2])
        # math: inline, a lone line displayed, $$$ displayed; a variable replaced; a function's box
        eq = texts(1)
        self.assertIn("The speed is c = 3 and $\\omega = c k$ inline.", eq[1])
        self.assertIn("$$\nu_{tt} = c^2 u_{xx}\n$$", eq[1])
        self.assertIn("$$\n\\nabla^2 u = 0\n$$", eq[1])
        box = next(e for e in p["slides"][1]["elements"] if "**Question**" in e.get("content", ""))
        self.assertEqual((box["bg"], box["borderCol"]), ("#eef4ff", "#3b82f6"))
        self.assertIn("What is $k$?", box["content"])
        # a row: the picture beside the table; a fragment a step; notes
        cols = p["slides"][2]["elements"]
        fig = next(e for e in cols if e["type"] == "figure")
        table = next(e for e in cols if e["type"] == "table")
        self.assertLess(fig["x"] + fig["width"], table["x"] + 1)
        self.assertEqual(table["rows"], [["a", "b"], ["1", "2"]])
        self.assertEqual(next(e for e in cols if "Shown later" in e.get("content", "")).get("step"), 2)
        self.assertEqual(p["slides"][2]["notes"], "Say it slowly.")
        self.assertTrue(os.path.exists(os.path.join(res["folder"], "figures", "plot.png")))
        # an unknown function keeps its words; the page numbers in a master
        self.assertIn("Kept words.", " ".join(texts(4) + texts(3)))
        self.assertEqual(p["masters"][0]["elements"][0]["content"], "\\slidenumber / \\totalslides")
        self.assertEqual(p["masters"][0]["elements"][0]["textAlign"], "right")
        warnings = " ".join(p["warnings"])
        self.assertIn(".mystery", warnings)
        self.assertIn("darko", warnings)

    def test_what_could_go_wrong(self):
        """A function calling itself (once, not forever), a .text line inside a paragraph, two .text side by side,
        a zipped folder holding the talk."""
        import time
        from backend.importers import import_talk, resolve_sources
        main = self.write("main.qd", """.function {a}
    x:
    .a .a .a .a .a .a .a .x

.function {b}
    .b
    .b
    .b
    .b

# One

.a {hi}

.b

The value is
.text {big} size:{huge}
and more.

.text {Big} size:{large} and .text {small} size:{small}
""")
        t = time.time()
        res = import_talk(main, self.tmp, "Loop", {})
        self.assertLess(time.time() - t, 5)
        self.assertTrue(res["success"], res)
        p = res["project"]
        self.assertTrue(any("calls itself" in w for w in p["warnings"]), p["warnings"])
        contents = [e["content"] for e in p["slides"][0]["elements"] if e["type"] == "text"]
        para = next(c for c in contents if "The value is" in c)
        self.assertIn("and more.", para)  # one paragraph, the size on its words
        self.assertIn("big", para)
        two = next(e for e in p["slides"][0]["elements"] if "Big" in e.get("content", ""))
        self.assertIn(".style fontSize:150% {Big} and .style fontSize:75% {small}", two["content"])  # each its own size
        # a zip of a folder: the talk one level down
        z = os.path.join(self.tmp, "zipped.zip")
        with zipfile.ZipFile(z, "w") as zf:
            zf.writestr("talk-main/main.qd", "# Hello\n\nWords.\n")
            zf.writestr("talk-main/quarkdown-output/x.qd", "# Not this\n")
        res = import_talk(z, self.tmp, "Zipped", {})
        self.assertTrue(res["success"], res)
        self.assertEqual(res["project"]["slides"][0]["title"], "Hello")



class ImportExamplesTest(TempDirTest):
    """The example talks of the import dialog (examples/imports): each there, and each imports."""

    def test_each_example_imports(self):
        from backend.importers import _is_example, extras, import_examples, import_talk
        got = import_examples()
        self.assertFalse(_is_example(os.path.join(self.tmp, "talk.tex")))
        self.assertEqual([x["id"] for x in got], ["beamer", "slidev", "quarkdown", "pptx", "key", "key-pptx-pdf", "pdf"])
        for x in got:
            if x["id"] == "pdf" and extras.load_pymupdf() is None:
                continue
            with self.subTest(x["id"]):
                res = import_talk(x["paths"] if len(x["paths"]) > 1 else x["paths"][0], self.tmp, x["name"], {})
                self.assertTrue(res["success"], res)
                self.assertEqual(len(res["project"]["slides"]), 3)
                self.assertTrue(all(_is_example(p) for p in x["paths"]))  # (figures copied, not linked to the app's)
                if x["id"] == "key-pptx-pdf":
                    els = res["project"]["slides"][2]["elements"]
                    self.assertTrue(any(e["type"] == "table" for e in els))
                    self.assertTrue(any("\\propto" in (e.get("content") or "") for e in els))
                    self.assertEqual(sum(e["type"] == "figure" for e in els), 1)  # the plot; the equation's picture gone


class ImportFormatsTest(unittest.TestCase):
    """The formats in one table each side (backend/importers/formats.py, ui/importFormats.js): the same ones."""

    def test_the_page_and_the_backend_agree(self):
        from backend.importers import formats
        js = (REPO / "ui" / "importFormats.js").read_text(encoding="utf-8")
        page = re.findall(r"\{ id: '(\w+)', label: '([^']+)', ext: '(\w+)'", js)
        self.assertEqual([(i, label, "." + e) for i, label, e in page if i != "zip"],
                         [(f.id, f.label, f.ext) for f in formats.FORMATS])
        self.assertEqual(sorted("." + e for _i, _l, e in page), sorted(formats.SUPPORTED))
        self.assertEqual(formats.file_filter()[0], "Talks (*.tex;*.md;*.qd;*.pptx;*.key;*.pdf;*.zip)")


class ImportSourcesTest(TempDirTest):
    """Several files, folders, a zip: which file is the talk (backend/importers/__init__.py)."""

    def setUp(self):
        super().setUp()
        from backend.importers import resolve_sources
        self.resolve = resolve_sources

    def test_a_failed_import_leaves_no_folder(self):
        """Nothing imported (no slides, a converter error, a zip without a talk): the name stays free."""
        from backend.importers import import_talk
        empty = os.path.join(self.tmp, "empty.qd")
        Path(empty).write_text("")
        out = os.path.join(self.tmp, "out")
        os.makedirs(out)
        res = import_talk(empty, out, "Nothing", {})
        self.assertFalse(res["success"])
        z = os.path.join(self.tmp, "junk.zip")
        with zipfile.ZipFile(z, "w") as zf:
            zf.writestr("readme.txt", "no talk")
        self.assertFalse(import_talk(z, out, "Junk", {})["success"])
        with mock.patch("backend.importers.quarkdown.import_quarkdown", side_effect=RuntimeError("boom")):
            Path(empty).write_text("# A\n\nB\n")
            res = import_talk(empty, out, "Broken", {})
        self.assertIn("boom", res["error"])
        self.assertEqual(os.listdir(out), [])

    def test_a_relative_path(self):
        Path(self.tmp, "talk.qd").write_text("# A\n")
        cwd = os.getcwd()
        os.chdir(self.tmp)
        try:
            self.assertEqual(self.resolve("talk.qd")["path"], os.path.abspath("talk.qd"))  # (it failed listing "")
        finally:
            os.chdir(cwd)

    def write(self, rel, text="x"):
        p = os.path.join(self.tmp, rel)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "w") as f:
            f.write(text)
        return p

    def test_split_tex_files_find_the_main_one(self):
        part = self.write("talk/sections/intro.tex", "\\begin{frame}{Intro}\\end{frame}")
        main = self.write("talk/main.tex", GT_TEX.replace("\\begin{document}", "\\begin{document}\\input{sections/intro}"))
        self.assertEqual(self.resolve([part, main])["path"], main)
        self.assertEqual(self.resolve([os.path.join(self.tmp, "talk")])["path"], main)  # a folder

    def test_only_parts_says_what_is_missing(self):
        part = self.write("talk/sections/intro.tex", "\\begin{frame}{Intro}\\end{frame}")
        self.assertIn("main one", self.resolve([part])["error"] if "error" in self.resolve([part]) else self.resolve([part, part])["error"])

    def test_slidev_entry_among_md_files(self):
        page = self.write("deck/pages/extra.md", "# More")
        entry = self.write("deck/slides.md", "---\ntheme: default\n---\n# Hi")
        self.assertEqual(self.resolve([page, entry])["path"], entry)

    def test_compiled_pdf_candidates(self):
        main = self.write("talk/talk.tex", GT_TEX)
        self.write("talk/figures/plot.pdf")   # a figure: never the talk
        other = self.write("talk/handout.pdf")
        same = self.write("talk/talk.pdf")
        got = self.resolve(main)
        self.assertEqual(got["pdfs"], [same, other])  # the one named like the .tex first
        self.assertEqual(self.resolve([main, other])["pdfs"][0], other)  # given along: before the rest


class GroundTruthTest(TempDirTest):
    """A compiled PDF given with the source corrects the layout (backend/importers/groundtruth.py)."""

    def setUp(self):
        super().setUp()
        try:
            import pymupdf  # noqa: F401
        except ImportError:
            self.skipTest("PyMuPDF not installed (uv sync --extra pdf)")
        from backend.importers import import_talk
        self.import_talk = import_talk
        os.makedirs(os.path.join(self.tmp, "src"))
        self.tex = os.path.join(self.tmp, "src", "talk.tex")
        with open(self.tex, "w") as f:
            f.write(GT_TEX)

    def run_import(self, source, name, **opts):
        res = self.import_talk(source, self.tmp, name, opts)
        self.assertTrue(res["success"], res)
        return res

    def text(self, project, slide, words):
        return next(e for e in project["slides"][slide]["elements"] if e["type"] == "text" and words in e["content"])

    def test_without_a_pdf_nothing_changes(self):
        res = self.run_import(self.tex, "Plain")
        self.assertEqual(res["ground_truth"], "")
        self.assertNotIn("groundTruth", res["project"])

    def test_the_pdf_places_text_and_fixes_the_aspect_ratio(self):
        plain = self.run_import(self.tex, "Plain")["project"]
        pdf = build_compiled_pdf(os.path.join(self.tmp, "src", "talk.pdf"))
        res = self.run_import([self.tex, pdf], "Checked")
        p = res["project"]
        self.assertEqual(res["ground_truth"], "talk.pdf")
        self.assertEqual(p["groundTruth"]["slides"], 2)
        self.assertEqual((p["width"], p["height"]), (1280, 720))  # the PDF is 16:9, not Beamer's default 4:3
        k = p["width"] / 453.5
        alpha = self.text(p, 0, "Alpha")
        self.assertLess(abs(alpha["y"] - (120 - 9) * k), 30, alpha)  # where the PDF has it
        self.assertLess(abs(alpha["x"] - 40 * k), 15, alpha)
        self.assertNotEqual(self.text(plain, 0, "Alpha")["y"], alpha["y"])
        items = self.text(p, 1, "Theta")
        self.assertLess(abs(items["y"] - (100 - 9) * k), 30, items)
        # it reaches the second item: only on the frame's last overlay page
        self.assertGreater(items["y"] + items["height"], 130 * k, items)
        self.assertEqual(alpha["content"], self.text(plain, 0, "Alpha")["content"])  # content untouched

    def test_a_pdf_next_to_the_tex_is_used(self):
        build_compiled_pdf(os.path.join(self.tmp, "src", "talk.pdf"))
        self.assertEqual(self.run_import(self.tex, "Next")["ground_truth"], "talk.pdf")
        self.assertEqual(self.run_import(self.tex, "Off", usePdf=False)["ground_truth"], "")

    def test_a_pdf_of_another_talk_is_ignored(self):
        plain = self.run_import(self.tex, "Plain")["project"]
        pdf = build_compiled_pdf(os.path.join(self.tmp, "other.pdf"), unrelated=True)
        res = self.run_import([self.tex, pdf], "Other")
        self.assertEqual(res["ground_truth"], "")
        self.assertEqual(self.text(res["project"], 0, "Alpha")["y"], self.text(plain, 0, "Alpha")["y"])

    def test_content_that_disappears_is_placed_from_its_own_page(self):
        import pymupdf as fz
        tex = os.path.join(self.tmp, "src", "swap.tex")
        with open(tex, "w") as f:
            f.write(r"""\documentclass{beamer}
\begin{document}
\begin{frame}{Swapping frame}
\only<1>{Earlier version of this sentence.}
\only<2>{Later wording replaces the sentence.}
\end{frame}
\end{document}
""")
        doc = fz.open()
        for y, text in ((80, "Earlier version of this sentence."), (190, "Later wording replaces the sentence.")):
            p = doc.new_page(width=453.5, height=255.1)  # two overlay pages of one frame (labels 1, 1)
            p.insert_text((160, 22), "Swapping frame", fontsize=14)
            p.insert_text((40, y), text, fontsize=10)
        doc.set_page_labels([{"startpage": 0, "prefix": "", "style": "D", "firstpagenum": 1},
                             {"startpage": 1, "prefix": "", "style": "D", "firstpagenum": 1}])
        pdf = os.path.join(self.tmp, "src", "swap.pdf")
        doc.save(pdf)
        p = self.run_import([tex, pdf], "Swap")["project"]
        k = p["width"] / 453.5
        early, late = self.text(p, 0, "Earlier"), self.text(p, 0, "Later")
        self.assertEqual((early.get("until"), late.get("step")), (1, 2))
        self.assertLess(abs(early["y"] - (80 - 9) * k), 30, early)   # from page 1, where it is
        self.assertLess(abs(late["y"] - (190 - 9) * k), 30, late)    # from page 2

    MISSING_TEX = r"""\documentclass{beamer}
\begin{document}
\begin{frame}{Results here}
Convergence of the method shown below.

\includegraphics[width=0.5\linewidth]{figures/lost_plot}
\end{frame}
\begin{frame}{Drawn plot}
A plot drawn in the PDF itself.

\includegraphics[width=0.5\linewidth]{figures/lost_vector.pdf}
\end{frame}
\end{document}
"""

    def missing_figure_talk(self):
        import pymupdf as fz
        from PIL import Image as PILImage
        tex = os.path.join(self.tmp, "src", "lost.tex")
        with open(tex, "w") as f:
            f.write(self.MISSING_TEX)
        png = os.path.join(self.tmp, "picture.png")
        PILImage.new("RGB", (300, 200), "green").save(png)
        doc = fz.open()
        p = doc.new_page(width=453.5, height=255.1)
        p.insert_text((160, 22), "Results here", fontsize=14)
        p.insert_text((40, 70), "Convergence of the method shown below.", fontsize=10)
        p.insert_image(fz.Rect(150, 100, 300, 200), filename=png)
        p = doc.new_page(width=453.5, height=255.1)
        p.insert_text((160, 22), "Drawn plot", fontsize=14)
        p.insert_text((40, 70), "A plot drawn in the PDF itself.", fontsize=10)
        for i in range(80):  # a vector plot: many small segments
            p.draw_line(fz.Point(120 + i * 2.5, 200), fz.Point(121 + i * 2.5, 200 - (i % 9) * 10), color=(0, 0, 1), width=0.5)
        doc.set_page_labels([{"startpage": 0, "prefix": "", "style": "D", "firstpagenum": 1}])
        pdf = os.path.join(self.tmp, "src", "lost.pdf")
        doc.save(pdf)
        return tex, pdf

    def test_figures_missing_from_the_source_are_taken_from_the_pdf(self):
        tex, pdf = self.missing_figure_talk()
        res = self.run_import([tex, pdf], "Lost")
        p, folder = res["project"], res["folder"]
        figs = [e for s in p["slides"] for e in s["elements"] if e["type"] == "figure"]
        self.assertEqual([f["filePath"] for f in figs], ["figures/lost_plot.png", "figures/lost_vector.png"])
        for f in figs:
            self.assertTrue(os.path.isfile(os.path.join(folder, f["filePath"])), f)
            self.assertNotIn("missing", f)
        k = p["width"] / 453.5
        self.assertLess(abs(figs[0]["x"] - 150 * k), 10, figs[0])  # where the PDF shows it
        self.assertLess(abs(figs[0]["width"] - 150 * k), 10, figs[0])
        self.assertEqual(p["groundTruth"]["recovered"], 2)
        self.assertFalse([w for w in p["warnings"] if "not found" in w.lower()], p["warnings"])
        self.assertTrue(any("taken from lost.pdf" in w for w in p["warnings"]), p["warnings"])

    def test_without_a_pdf_a_missing_figure_stays_a_placeholder(self):
        tex, _ = self.missing_figure_talk()
        p = self.run_import(tex, "NoPdf", usePdf=False)["project"]
        fig = next(e for e in p["slides"][0]["elements"] if e["type"] == "figure")
        self.assertEqual(fig["filePath"], "figures/lost_plot.png")
        self.assertTrue(any("Figure not found" in w for w in p["warnings"]))

    def test_in_a_zip(self):
        import zipfile
        pdf = build_compiled_pdf(os.path.join(self.tmp, "talk.pdf"))
        z = os.path.join(self.tmp, "talk.zip")
        with zipfile.ZipFile(z, "w") as zf:
            zf.write(self.tex, "talk.tex")
            zf.write(pdf, "talk.pdf")
        self.assertEqual(self.run_import(z, "Zipped")["ground_truth"], "talk.pdf")


class SlidevImageRowTest(TempDirTest):
    """A row of images in an absolute box (<div class="absolute ..."><div class="grid grid-cols-3"><img width=300>...)."""

    MD = """---
theme: default
---
# Toy example

Nonlinear manifold of functions.

<div class="absolute left-10px bottom-7px">
<div class="grid grid-cols-3">
<img src="./figures/a.png" width="300">
<img src="./figures/b.png" width="300">
<img src="./figures/c.png" width="300">
</div>
</div>
"""

    def setUp(self):
        super().setUp()
        from backend.importers import import_talk
        self.import_talk = import_talk
        self.src = os.path.join(self.tmp, "talk")
        os.makedirs(os.path.join(self.src, "figures"))
        for n in "abc":
            Image.new("RGB", (400, 300), "blue").save(os.path.join(self.src, "figures", f"{n}.png"))
        with open(os.path.join(self.src, "slides.md"), "w") as f:
            f.write(self.MD)

    def row(self, res):
        self.assertTrue(res["success"], res)
        return next(e for e in res["project"]["slides"][0]["elements"] if e["type"] == "columns")

    def test_missing_images_of_the_row_come_from_the_compiled_pdf(self):
        import pymupdf as fz
        for n in "abc":
            os.rename(os.path.join(self.src, "figures", f"{n}.png"), os.path.join(self.tmp, f"{n}.png"))
        doc = fz.open()
        p = doc.new_page(width=980, height=551)
        p.insert_text((60, 60), "Toy example", fontsize=30)
        p.insert_text((60, 110), "Nonlinear manifold of functions.", fontsize=18)
        for i, n in enumerate("abc"):
            p.insert_image(fz.Rect(140 + i * 240, 300, 360 + i * 240, 465), filename=os.path.join(self.tmp, f"{n}.png"))
        doc.save(os.path.join(self.src, "slides-export.pdf"))
        res = self.import_talk(self.src, self.tmp, "Recovered", {})
        row = self.row(res)
        for n in "abc":
            self.assertTrue(os.path.isfile(os.path.join(res["folder"], "figures", f"{n}.png")), n)
        self.assertLess(abs(row["x"] - 140 * 1920 / 980), 40, row)

    def test_the_row_is_as_wide_as_its_images(self):
        row = self.row(self.import_talk(self.src, self.tmp, "Plain", {}))
        k = 1920 / 980
        self.assertGreater(row["width"], 900 * k * 0.95)  # 3 x 300 px (+ gaps), not the 360 px of a text box
        self.assertTrue(all("![" in c["content"] for c in row["columns"]))
        self.assertGreater(row["height"], 0.7 * row["width"] / 3 * 0.75)  # the images' own height
        self.assertLessEqual(row["y"] + row["height"], 1080)  # anchored at the bottom

    def test_the_compiled_pdf_places_the_row(self):
        try:
            import pymupdf as fz
        except ImportError:
            self.skipTest("PyMuPDF not installed")
        doc = fz.open()
        p = doc.new_page(width=980, height=551)
        p.insert_text((60, 60), "Toy example", fontsize=30)
        p.insert_text((60, 110), "Nonlinear manifold of functions.", fontsize=18)
        png = os.path.join(self.src, "figures", "a.png")
        for i in range(3):  # centred, larger than converted
            p.insert_image(fz.Rect(140 + i * 240, 300, 360 + i * 240, 465), filename=png)
        pdf = os.path.join(self.src, "slides-export.pdf")
        doc.save(pdf)
        row = self.row(self.import_talk(self.src, self.tmp, "Checked", {}))
        k = 1920 / 980
        self.assertLess(abs(row["x"] - 140 * k), 40, row)
        self.assertLess(abs(row["y"] - 300 * k), 40, row)
        self.assertLess(abs(row["width"] - 700 * k), 60, row)


class SlidevSwitchTest(TempDirTest):
    """Content shown at some steps only: v-switch, v-click-hide, v-click="[a, b]" (until:M)."""

    MD = """---
theme: default
---
# Switching

<v-switch>
<template #1>First option</template>
<template #2>Second option</template>
<template #3>Third option</template>
</v-switch>

<div v-click-hide>Gone at the next click</div>

<div v-click="[1, 3]">From click one to three</div>

<div v-click="[5, 6]">Range one replaced</div>

<div v-click="[6, 7]">Range two replacing</div>
"""

    def setUp(self):
        super().setUp()
        from backend.importers import import_talk
        src = os.path.join(self.tmp, "talk")
        os.makedirs(src)
        with open(os.path.join(src, "slides.md"), "w") as f:
            f.write(self.MD)
        res = import_talk(src, self.tmp, "Switch", {})
        self.assertTrue(res["success"], res)
        self.els = {e["content"]: e for e in res["project"]["slides"][0]["elements"] if e["type"] == "text"}

    def span(self, words):
        e = next(v for k, v in self.els.items() if words in k)
        return e.get("step", 1), e.get("until")

    def test_switch_options_replace_each_other_in_one_place(self):
        self.assertEqual([self.span(w) for w in ("First", "Second", "Third")], [(2, 2), (3, 3), (4, None)])
        ys = {next(v for k, v in self.els.items() if w in k)["y"] for w in ("First", "Second", "Third")}
        self.assertEqual(len(ys), 1)  # the same place, not one under the other

    def test_ranges_that_follow_each_other_share_a_place(self):
        one = next(v for k, v in self.els.items() if "Range one" in k)
        two = next(v for k, v in self.els.items() if "Range two" in k)
        self.assertEqual((one.get("step"), one.get("until"), two.get("step"), two.get("until")), (6, 6, 7, 7))
        self.assertEqual(one["y"], two["y"])

    def test_v_motion_moves_content_where_slidev_shows_it(self):
        from backend.importers import import_talk
        src = os.path.join(self.tmp, "motion")
        os.makedirs(src)
        with open(os.path.join(src, "slides.md"), "w") as f:
            f.write("""---
theme: default
---
# Moving

<div v-click="[1, 2]">
<div v-motion :initial="{ y: 0, x: 0 }">

First block of text
</div>
</div>

<div v-click="[2, 3]">
<div v-motion :initial="{ y: -40, x: 10 }">

Second block of text
</div>
</div>
""")
        res = import_talk(src, self.tmp, "Motion", {})
        els = {e["content"]: e for e in res["project"]["slides"][0]["elements"] if e["type"] == "text"}
        first, second = els["First block of text"], els["Second block of text"]
        k = 1920 / 980
        # ranges moved into place one over the other: the first one's place (offsets
        # tuned to Slidev's rendered heights can't be reproduced), its own x offset kept
        self.assertEqual(second["y"], first["y"], (first, second))
        self.assertLess(abs(second["x"] - (first["x"] + 10 * k)), 2)
        self.assertEqual((first.get("until"), second.get("step"), second.get("until")), (2, 3, 3))

    def test_hide_and_ranges(self):
        self.assertEqual(self.span("Gone"), (1, 4))       # shown, gone at the click after the switch
        self.assertEqual(self.span("From click"), (2, 3))  # [1, 3]: clicks 1 and 2


class ExtrasTest(TempDirTest):
    """The PDF component download (backend/importers/extras.py), with a fake download."""

    def test_certificate_errors_retry_with_the_systems_certificates(self):
        import ssl
        import urllib.error
        from backend import net
        calls = []

        def fake(req, timeout, context=None):
            calls.append(context)
            if len(calls) == 1:
                raise urllib.error.URLError(ssl.SSLCertVerificationError("unable to get local issuer certificate"))
            return "response"

        with mock.patch.object(net, "ssl_contexts", return_value=[None, "system"]), \
                mock.patch("urllib.request.urlopen", fake):
            self.assertEqual(net.open_url("https://example.org", 5), "response")
        self.assertEqual(calls, [None, "system"])

        def offline(req, timeout, context=None):
            calls.append(context)
            raise urllib.error.URLError(OSError("Network is unreachable"))

        calls.clear()
        with mock.patch.object(net, "ssl_contexts", return_value=[None, "system"]), \
                mock.patch("urllib.request.urlopen", offline):
            with self.assertRaises(urllib.error.URLError):
                net.open_url("https://example.org", 5)
        self.assertEqual(calls, [None])  # not a certificate problem: no retries

    def test_a_wrong_file_is_refused(self):
        from backend.importers import extras
        with mock.patch.dict(os.environ, {"GLUONSLIDES_DATA_DIR": self.tmp}), \
                mock.patch.object(extras, "_system", return_value=("linux", "x86_64")):
            res = extras.install("pymupdf", fetch=lambda url: b"not the wheel")
        self.assertFalse(res["success"])
        self.assertIn("not the expected file", res["error"])
        self.assertFalse(os.path.exists(os.path.join(self.tmp, "extras", f"pymupdf-{extras.PYMUPDF_VERSION}")))

    def test_each_system_has_its_wheel(self):
        from backend.importers import extras
        for system in (("linux", "x86_64"), ("darwin", "arm64"), ("darwin", "x86_64"), ("win32", "amd64")):
            url, sha = extras.PYMUPDF_WHEELS[system]
            self.assertIn(extras.PYMUPDF_VERSION, url)
            self.assertRegex(sha, r"^[0-9a-f]{64}$")
        with mock.patch.object(extras, "_system", return_value=("plan9", "mips")):
            self.assertFalse(extras.install("pymupdf", fetch=lambda u: b"")["success"])
        self.assertFalse(extras.install("other")["success"])

    def test_pinned_wheels_match_the_lock_file(self):
        from backend.importers import extras
        lock = (REPO / "uv.lock").read_text()
        for url, sha in extras.PYMUPDF_WHEELS.values():
            self.assertIn(f'{{ url = "{url}", hash = "sha256:{sha}"', lock)


class TranslatorTest(TempDirTest):
    """Offline translation (backend/translator.py): the models' route, the download
    (a fake PyPI, index and model, the packages faked too), translating, the API."""

    FAKE_CT2 = (
        "class _R:\n"
        "    def __init__(self, h): self.hypotheses = [h]\n"
        "class Translator:\n"
        "    def __init__(self, path, **kw): self.path = path\n"
        "    def translate_batch(self, batch, **kw):\n"
        "        return [_R(['\u2581[' + self.path.replace('\\\\', '/').split('/')[-2] + ']'] + t) for t in batch]\n"
    )
    FAKE_SPM = (
        "class SentencePieceProcessor:\n"
        "    def __init__(self, model_file): pass\n"
        "    def encode(self, s, out_type=str): return ['\u2581' + w for w in s.split()]\n"
    )

    def setUp(self):
        super().setUp()
        from backend import translator
        self.t = translator
        translator._index = None
        translator._loaded.clear()
        self.env = mock.patch.dict(os.environ, {"GLUONSLIDES_DATA_DIR": self.tmp})
        self.env.start()
        self.saved_path = list(sys.path)

    def tearDown(self):
        self.env.stop()
        sys.path[:] = self.saved_path
        for name in ("ctranslate2", "sentencepiece"):
            sys.modules.pop(name, None)
        self.t._index = None
        self.t._loaded.clear()
        super().tearDown()

    def zip_of(self, files):
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as zf:
            for name, text in files.items():
                zf.writestr(name, text)
        return buf.getvalue()

    def fake_web(self, pairs, bad_model=False):
        """fetch(url) answering the index, PyPI and the models; the URLs asked."""
        import hashlib
        import json
        py = f"cp{sys.version_info[0]}{sys.version_info[1]}"
        wheels = {"ctranslate2": self.zip_of({"ctranslate2/__init__.py": self.FAKE_CT2}),
                  "sentencepiece": self.zip_of({"sentencepiece/__init__.py": self.FAKE_SPM})}
        index = [{"from_code": a, "to_code": b, "links": [f"https://models.example/{a}_{b}.argosmodel"]} for a, b in pairs]
        asked = []

        def fetch(url):
            asked.append(url)
            if url == self.t.INDEX_URL:
                return json.dumps(index).encode()
            for name, data in wheels.items():
                if url.startswith(f"https://pypi.org/pypi/{name}/"):
                    return json.dumps({"urls": [{"filename": f"{name}-1-{py}-{py}-manylinux_2_28_x86_64.whl",
                                                 "url": f"https://files.example/{name}.whl",
                                                 "digests": {"sha256": hashlib.sha256(data).hexdigest()}}]}).encode()
                if url == f"https://files.example/{name}.whl":
                    return data
            if url.startswith("https://models.example/"):
                code = url.rsplit("/", 1)[1].split(".")[0]
                if bad_model:
                    return self.zip_of({f"translate-{code}/README.md": "no model"})
                return self.zip_of({f"translate-{code}/model/model.bin": "x", f"translate-{code}/sentencepiece.model": "x",
                                    f"translate-{code}/stanza/en/tokenize/ewt.pt": "x"})
            raise OSError(f"unexpected {url}")
        return fetch, asked

    def test_sentences(self):
        self.assertEqual(self.t.sentences("The model converges. Then {0} drops! Really? e.g. this. 3 runs."),
                         ["The model converges.", "Then {0} drops!", "Really? e.g. this.", "3 runs."])
        self.assertEqual(self.t.sentences("  "), [])
        self.assertEqual(self.t.sentences("See Fig. 3 for details. Then e.g. This one."),
                         ["See Fig. 3 for details.", "Then e.g. This one."])  # not after an abbreviation
        self.assertEqual(self.t._decode(["\u2581caf", "<0xC3>", "<0xA9>", "\u2581ok", "<unk>"]), "café ok")
        self.assertEqual(self.t._joiner("ja"), "")

    def test_route_direct_through_english_or_none(self):
        fetch, _ = self.fake_web([("en", "fr"), ("fr", "en"), ("en", "es")])
        self.assertEqual(self.t.route("en", "fr", fetch), [("en", "fr")])
        self.assertEqual(self.t.route("fr", "es", fetch), [("fr", "en"), ("en", "es")])
        self.assertEqual(self.t.route("en-GB", "fr-CA", fetch), [("en", "fr")])  # a region: its language
        self.assertIsNone(self.t.route("es", "fr", fetch))
        self.assertEqual(self.t.route("fr", "fr", fetch), [])

    def test_install_then_translate(self):
        fetch, asked = self.fake_web([("fr", "en"), ("en", "es")])
        with mock.patch("backend.importers.extras._system", return_value=("linux", "x86_64")):
            need = self.t.missing("fr", "es", fetch)
            self.assertTrue(need["packages"])
            self.assertEqual(need["models"], [("fr", "en"), ("en", "es")])
            self.assertIn("through English", self.t.message("fr", "es", need))
            self.assertEqual(self.t.install("fr", "es", fetch), {"success": True})
        self.assertEqual(self.t.missing("fr", "es", fetch)["models"], [])
        models = os.path.join(self.tmp, "extras", "translate", "models")
        self.assertTrue(os.path.isfile(os.path.join(models, "fr_en", "model", "model.bin")))
        self.assertFalse(os.path.exists(os.path.join(models, "fr_en", "stanza")))  # not used: not kept
        # through English: both models in turn, each sentence on its own (the second step's
        # "[fr_en] Bien" doesn't start like a sentence: one sentence there)
        self.assertEqual(self.t.translate("fr", "es", ["Le modèle converge. Bien {0}.", ""]),
                         ["[en_es] [fr_en] Le modèle converge. [fr_en] Bien {0}.", ""])

    def test_a_file_that_is_not_a_model_is_refused(self):
        fetch, _ = self.fake_web([("en", "fr")], bad_model=True)
        with mock.patch("backend.importers.extras._system", return_value=("linux", "x86_64")):
            res = self.t.install("en", "fr", fetch)
        self.assertFalse(res["success"])
        self.assertIn("not a translation model", res["error"])
        self.assertFalse(os.path.exists(os.path.join(self.tmp, "extras", "translate", "models", "en_fr")))

    def test_api_asks_for_the_download_first(self):
        from backend.api import Api
        fetch, _ = self.fake_web([("en", "fr")])
        self.t.index(fetch)  # the index kept, as after a first look
        with mock.patch.object(self.t, "_load_packages", return_value=None):
            res = Api().translate_texts("en", "fr", ["Hello"])
        self.assertFalse(res["success"])
        self.assertEqual(res["needs_extra"], "translate:en:fr")
        self.assertIn("en→fr", res["extra_message"])
        res = Api().translate_texts("en", "tlh", ["Hello"])
        self.assertFalse(res["success"])
        self.assertIn("no offline model", res["error"])


class VariablesTest(TempDirTest):
    """Variable files (backend/variables.py): JSON and CSV, linked into data/ and followed."""

    def write(self, name, text):
        path = os.path.join(self.tmp, name)
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
        return path

    def test_json_nested_and_types(self):
        from backend.variables import read_vars_file
        p = self.write("s.json", '{"err": 0.0123, "n": 12, "name": "NGD", "fit": {"a": 2.5, "b": [1, 2]}, "ok": true, "2nd": 3}')
        res = read_vars_file(self.tmp, p)
        self.assertTrue(res["success"], res)
        self.assertEqual(res["values"], {"err": 0.0123, "n": 12, "name": "NGD", "fit.a": 2.5, "ok": 1, "_2nd": 3})

    def test_csv_pairs_header_and_last_row(self):
        from backend.variables import read_vars_file
        pairs = self.write("p.csv", "name,value\nalpha,0.05\nmethod,Adam\n")
        self.assertEqual(read_vars_file(self.tmp, pairs)["values"], {"alpha": 0.05, "method": "Adam"})
        log = self.write("log.csv", "step;loss;acc\n1;0.9;0.5\n2;0.4;0.81\n")
        self.assertEqual(read_vars_file(self.tmp, log)["values"], {"step": 2, "loss": 0.4, "acc": 0.81})

    def test_bad_files_say_why(self):
        from backend.variables import read_vars_file
        self.assertFalse(read_vars_file(self.tmp, self.write("bad.json", "[1, 2]"))["success"])
        self.assertFalse(read_vars_file(self.tmp, self.write("x.xlsx", ""))["success"])
        self.assertFalse(read_vars_file(self.tmp, "missing.json")["success"])

    def test_link_and_follow_the_original(self):
        from backend.variables import link_vars_file, refresh_vars
        project = os.path.join(self.tmp, "proj")
        os.makedirs(project)
        src = sandbox.picked([self.write("summary.json", '{"err": 1}')])[0]
        res = link_vars_file(project, src)
        self.assertTrue(res["success"], res)
        self.assertEqual((res["relative_path"], res["values"]), ("data/summary.json", {"err": 1}))
        item = {"src": res["relative_path"], "original": src, "mtime": res["mtime"]}
        self.assertEqual(refresh_vars(project, [item])["updated"], [])  # nothing changed
        self.write("summary.json", '{"err": 0.5, "n": 3}')
        os.utime(src, (time.time() + 5, time.time() + 5))
        up = refresh_vars(project, [item])["updated"]
        self.assertEqual(up[0]["values"], {"err": 0.5, "n": 3})


class PlotDataTest(TempDirTest):
    """CSV files for plots (backend/tables.py read_plot_data / link / refresh)."""

    def write(self, name, text):
        path = os.path.join(self.tmp, name)
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
        return path

    def test_header_only_when_the_first_row_is_names(self):
        from backend.tables import read_plot_data
        res = read_plot_data(self.tmp, self.write("run.csv", "step;loss\n1;0.9\n2;0.4\n"))
        self.assertEqual((res["header"], res["rows"]), (["step", "loss"], [["1", "0.9"], ["2", "0.4"]]))
        bars = read_plot_data(self.tmp, self.write("bars.csv", "Adam,3\nSGD,5\n"))
        js = read_plot_data(self.tmp, self.write("results.json", '{"adam": {"acc": 0.91}, "sgd": {"acc": 0.85}}'))
        self.assertTrue(js["success"])
        self.assertEqual(list(js["json"].keys()), ["adam", "sgd"])
        self.assertFalse(read_plot_data(self.tmp, self.write("bad.json", "{oops"))["success"])
        self.assertEqual((bars["header"], len(bars["rows"])), (None, 2))  # "Adam,3" is data

    def test_big_files_are_thinned_keeping_the_last_row(self):
        from backend import tables
        lines = "x,y\n" + "".join(f"{i},{i * i}\n" for i in range(50000))
        res = tables.read_plot_data(self.tmp, self.write("big.csv", lines))
        self.assertEqual((res["total"], len(res["rows"])), (50000, tables.MAX_PLOT_ROWS))
        self.assertEqual(res["rows"][-1], ["49999", str(49999 * 49999)])

    def test_link_and_follow(self):
        from backend.tables import link_plot_data, refresh_plot_data
        project = os.path.join(self.tmp, "proj")
        os.makedirs(project)
        src = sandbox.picked([self.write("run.csv", "step,loss\n1,0.9\n")])[0]
        res = link_plot_data(project, src)
        self.assertEqual((res["relative_path"], res["rows"]), ("data/run.csv", [["1", "0.9"]]))
        item = {"src": res["relative_path"], "original": src, "mtime": res["mtime"]}
        self.assertEqual(refresh_plot_data(project, [item])["updated"], [])
        self.write("run.csv", "step,loss\n1,0.9\n2,0.5\n")
        os.utime(src, (time.time() + 5, time.time() + 5))
        self.assertEqual(refresh_plot_data(project, [item])["updated"][0]["rows"], [["1", "0.9"], ["2", "0.5"]])
        self.assertFalse(refresh_plot_data(project, [{"src": "data/none.csv", "mtime": 0}])["updated"][0]["success"])
        # linked again: the same copy, not data/run_1.csv
        self.assertEqual(link_plot_data(project, src)["relative_path"], res["relative_path"])


class TablesTest(TempDirTest):
    """CSV files for tables (backend/tables.py)."""

    def test_delimiters_and_quoting(self):
        rows = lambda text: tables.parse_csv(text)[0]
        self.assertEqual(rows("a,b\n1,2\n"), [["a", "b"], ["1", "2"]])
        self.assertEqual(rows("a;b\n1;2"), [["a", "b"], ["1", "2"]])
        self.assertEqual(rows("a\tb\n1\t2"), [["a", "b"], ["1", "2"]])
        self.assertEqual(rows('"x, y",z\n1,2'), [["x, y", "z"], ["1", "2"]])
        self.assertEqual(rows("a,b,c\n1\n"), [["a", "b", "c"], ["1", "", ""]])  # padded

    def test_a_big_file_gives_its_first_rows(self):
        big = os.path.join(self.tmp, "big.csv")
        Path(big).write_text("step,loss,grad,time\n" + "".join(f"{i},{i * 0.5},{i},{i}\n" for i in range(50000)))
        res = tables.read_table_file(self.tmp, big, 20)
        self.assertTrue(res["success"], res)
        self.assertEqual((len(res["rows"]), res["total"], res["rows"][0][0]), (20, 50001, "step"))
        self.assertFalse(tables.read_table_file(self.tmp, big)["success"])  # all of it: too large for a slide
        project = os.path.join(self.tmp, "talk")
        os.makedirs(project)
        linked = tables.link_table_file(project, sandbox.picked([big])[0], 20)
        self.assertEqual((len(linked["rows"]), linked["total"]), (20, 50001))
        up = tables.refresh_tables(project, [{"src": linked["relative_path"], "original": big, "mtime": 0, "rows": 5}])["updated"]
        self.assertEqual(len(up[0]["rows"]), 5)

    def test_link_copies_into_data_and_refresh_follows_the_original(self):
        project = os.path.join(self.tmp, "talk")
        os.makedirs(project)
        original = os.path.join(self.tmp, "results.csv")
        Path(original).write_text("m,e\nNGD,0.1\n")
        res = tables.link_table_file(project, sandbox.picked([original])[0])
        self.assertTrue(res["success"], res)
        self.assertEqual((res["relative_path"], res["rows"][1]), ("data/results.csv", ["NGD", "0.1"]))
        item = {"src": res["relative_path"], "original": original, "mtime": res["mtime"]}
        self.assertEqual(tables.refresh_tables(project, [item])["updated"], [])  # nothing changed
        Path(original).write_text("m,e\nNGD,0.05\nNHB,0.01\n")
        os.utime(original, (os.path.getmtime(original) + 5,) * 2)
        up = tables.refresh_tables(project, [item])["updated"]
        self.assertEqual(up[0]["rows"][2], ["NHB", "0.01"])
        self.assertIn("NHB", Path(project, "data", "results.csv").read_text())

    def test_errors(self):
        self.assertFalse(tables.read_table_file(self.tmp, "missing.csv")["success"])
        self.assertFalse(tables.link_table_file("", "x.csv")["success"])


SLIDEV_FIXTURE = REPO / "tests" / "backend" / "fixtures" / "slidev"


SLIDEV_PDF_MD = r"""---
theme: seriph
---

# Highlights

Some words to find here.

$${1|all}
\begin{aligned}
a &= b \\
&= c
\end{aligned}
$$

<span v-mark.circle.orange="2">marked words</span>

<PoweredBySlidev />
"""


class SlidevWithPdfTest(TempDirTest):
    """Slidev's own ways shown as the PDF shows them (slidev.py, groundtruth.py): rows of an
    equation highlighted click by click, v-marks drawn on their words, the theme's font,
    weight and dimmed paragraph read from the PDF; Slidev's badge left out."""

    def setUp(self):
        super().setUp()
        from backend.importers import import_talk
        self.import_talk = import_talk
        os.makedirs(os.path.join(self.tmp, "src"))
        self.md = os.path.join(self.tmp, "src", "slides.md")
        with open(self.md, "w") as f:
            f.write(SLIDEV_PDF_MD)

    def pdf(self):
        try:
            import pymupdf as fz
        except ImportError:
            self.skipTest("PyMuPDF not installed")
        doc = fz.open()
        page = doc.new_page(width=960, height=540)
        page.insert_text((56, 70), "Highlights", fontsize=30, fontname="tiro", color=(0x5d / 255, 0x83 / 255, 0x92 / 255))
        page.insert_text((56, 110), "Some words to find here.", fontsize=16, fontname="tiro", fill_opacity=0.5)
        page.insert_text((56, 300), "marked words", fontsize=16, fontname="tiro")
        path = os.path.join(self.tmp, "src", "slides-export.pdf")
        doc.save(path)
        return path

    def test_highlighted_rows_one_state_a_click(self):
        res = self.import_talk(self.md, self.tmp, "Rows", {})
        self.assertTrue(res["success"], res)
        els = res["project"]["slides"][0]["elements"]
        eqs = [e for e in els if e["type"] == "text" and "aligned" in e["content"]]
        self.assertEqual(len(eqs), 2)
        first, second = eqs
        self.assertIn(r"&\htmlStyle{opacity:0.3}{{}= c", first["content"])  # row 2 faint at first
        self.assertEqual((first.get("step"), first.get("until")), (None, 1))
        self.assertNotIn("htmlStyle", second["content"])  # then all of it
        self.assertEqual(second.get("step"), 2)
        self.assertEqual((first["x"], first["y"]), (second["x"], second["y"]))
        warnings = " ".join(res["project"].get("warnings", []))
        self.assertNotIn("PoweredBySlidev", warnings)
        self.assertIn("1 v-mark (circles, boxes, underlines drawn on words) not drawn", warnings)  # no PDF

    def test_the_pdf_draws_marks_and_gives_the_themes_look(self):
        res = self.import_talk([self.md, self.pdf()], self.tmp, "Marked", {})
        self.assertTrue(res["success"], res)
        p = res["project"]
        self.assertEqual(p["groundTruth"]["marks"], 1)
        els = p["slides"][0]["elements"]
        mark = next(e for e in els if e.get("name") == "Mark (circle)")
        self.assertEqual((mark["type"], mark["kind"], mark["borderCol"], mark["step"]), ("shape", "ellipse", "orange", 3))
        self.assertTrue(80 < mark["x"] < 112 and 540 < mark["y"] + mark["height"] / 2 < 600, mark)  # round the words, at twice the PDF's points
        title = next(e for e in els if e["type"] == "text" and "Highlights" in e["content"])
        self.assertEqual(title["content"], "Highlights")  # regular there: not bold
        self.assertEqual((title["fontFamily"], title["fontColor"]), ("Times", "#5d8392"))
        para = next(e for e in els if e["type"] == "text" and "Some words" in e["content"])
        self.assertAlmostEqual(para["opacity"], 0.5, delta=0.06)  # dimmed there
        self.assertNotIn("v-mark", " ".join(p.get("warnings", [])))

    def test_font_names_and_equation_places(self):
        from backend.importers.groundtruth import _clusters, font_family, mark_math
        self.assertEqual([font_family(n) for n in ("ABCDEF+PTSerif-Bold", "TimesNewRomanPS-BoldMT", "CMR10", "KaTeX_Main-Regular", "NotoColorEmoji")],
                         ["PT Serif", "Times New Roman", "Computer Modern", None, None])
        # a fraction's lines make one equation; one further down another
        eqs = _clusters([[100, 100, 300, 120], [120, 124, 280, 140], [100, 400, 300, 430]])
        self.assertEqual(eqs, [[100, 100, 300, 140], [100, 400, 300, 430]])

        class P:
            math = eqs
        a = {"type": "text", "x": 80, "y": 90, "width": 400, "height": 60, "content": "$$x = 1$$"}
        a2 = dict(a, content="$$x = 2$$", step=1)  # the same place: another state of it
        b = {"type": "text", "x": 80, "y": 380, "width": 400, "height": 60, "content": "$$y$$"}
        later = {"type": "text", "x": 80, "y": 380, "width": 400, "height": 60, "content": "$$z$$", "step": 3}
        self.assertEqual(mark_math([a, a2, b, later], P(), 1080), 3)
        self.assertEqual((a["ink"], a2["ink"], b["ink"]), ([100, 100, 300, 140], [100, 100, 300, 140], [100, 400, 300, 430]))
        self.assertNotIn("ink", later)  # not on the page: shown at a later click

class SlidevImportTest(TempDirTest):
    """Slidev -> slides (backend/importers/slidev.py), on a small deck using each feature."""

    def setUp(self):
        super().setUp()
        from backend.importers import import_talk
        self.import_talk = import_talk
        res = import_talk(str(SLIDEV_FIXTURE / "slides.md"), self.tmp, "Slidev Talk")
        self.assertTrue(res["success"], res)
        self.p = res["project"]
        self.s = {s["title"]: s for s in self.p["slides"]}

    def els(self, title, kind=None):
        return [e for e in self.s[title]["elements"] if kind is None or e["type"] == kind]

    def test_slides_includes_hidden_and_separators(self):
        self.assertEqual([s["title"] for s in self.p["slides"]], ["A Slidev Talk", "Results", "Clicks in a grid", "Two columns"])
        self.assertEqual((self.p["title"], self.p["author"], self.p["width"], self.p["height"]), ("A Slidev Talk", "Ana", 1920, 1080))

    def test_katex_macros(self):
        self.assertIn("\\newcommand{\\R}{\\mathbb{R}}", self.p["macros"])
        self.assertIn("\\newcommand{\\pair}[2]{\\langle #1, #2 \\rangle}", self.p["macros"])

    def test_cover_background_title_and_notes(self):
        bg = self.els("A Slidev Talk", "figure")[0]
        self.assertEqual((bg["filePath"], bg["width"], bg.get("locked")), ("figures/bg.png", 1920, "yes"))
        texts = [e["content"] for e in self.els("A Slidev Talk", "text")]
        self.assertIn("**A Slidev Talk**", texts)
        self.assertTrue(all(e["textAlign"] == "center" for e in self.els("A Slidev Talk", "text")))  # class: text-center
        self.assertEqual(self.s["A Slidev Talk"]["notes"], "Welcome everyone.")
        self.assertEqual(self.s["Results"]["notes"], "Say the results slowly.")

    def test_html_headings_become_markdown(self):
        from backend.importers.slidev import clean_md, only_headings
        md = clean_md('<h3 style="text-align: center">Gradient descent</h3>\n\n$$x = y$$\n'
                      '<h3 style="color: white; text-align: center"> <span style="color: black">Ghost</span></h3>')
        self.assertEqual(md, '### Gradient descent\n\n$$x = y$$\n\n### \\textcolor{white}{\\textcolor{black}{Ghost}}')
        self.assertTrue(only_headings(md))  # titles over equations: a centred box
        self.assertFalse(only_headings("### Title\n\nA paragraph."))

    def test_text_mdc_grid_table(self):
        texts = [e["content"] for e in self.els("Results", "text")]
        self.assertIn('Text with $x \\in \\R$ and \\textcolor{white}{a ghost}.', texts)
        cols = self.els("Results", "columns")[0]
        self.assertEqual([c["content"] for c in cols["columns"]], ["Left column", "Right column"])
        table = self.els("Results", "table")[0]
        self.assertEqual(table["rows"], [["Method", "Error"], ["NGD", "0.1"]])
        two = self.els("Two columns", "columns")[0]
        self.assertEqual([c["content"] for c in two["columns"]], ["Left side", "Right side"])  # layout: two-cols

    def test_clicks_become_steps(self):
        steps = {e.get("content", e["type"]): e.get("step", 1) for e in self.els("Results")}
        self.assertEqual(steps["$$\\pair{u}{v}$$"], 2)
        self.assertEqual((steps["- first"], steps["- second"]), (3, 4))  # <v-clicks>: one per item
        self.assertEqual((steps["figure"], steps["path"]), (1, 1))       # no click: from the start
        grid = {e["content"]: e for e in self.els("Clicks in a grid", "text")}
        self.assertEqual((grid["A"].get("step", 1), grid["B later"]["step"]), (1, 2))
        self.assertGreater(grid["B later"]["x"], grid["A"]["x"])  # its own column

    def test_absolute_boxes_and_arrows_are_placed_exactly(self):
        fig = self.els("Results", "figure")[0]
        k = 1920 / 980
        self.assertAlmostEqual(fig["x"], 325 * k, delta=1)
        self.assertAlmostEqual(fig["y"] + fig["height"], 1080 - 20 * k, delta=2)  # bottom-20px
        self.assertAlmostEqual(fig["width"], 200 * k, delta=1)
        arrow = self.els("Results", "path")[0]
        self.assertEqual((arrow["stroke"], arrow.get("end")), ("#ff0000", "arrow"))
        self.assertAlmostEqual(arrow["x"], 100 * k, delta=1)

    def test_from_a_zip(self):
        import zipfile
        z = os.path.join(self.tmp, "deck.zip")
        with zipfile.ZipFile(z, "w") as zf:
            for f in SLIDEV_FIXTURE.rglob("*"):
                if f.is_file():
                    zf.write(f, Path("deck") / f.relative_to(SLIDEV_FIXTURE))
        res = self.import_talk(z, self.tmp, "From Zip")
        self.assertTrue(res["success"], res)
        self.assertEqual(len(res["project"]["slides"]), 4)


class PackagingTest(unittest.TestCase):
    """What the installable app relies on (packaging/)."""

    def test_version_matches_pyproject(self):
        import re
        from backend import __version__
        declared = re.search(r'^version = "([^"]+)"', (REPO / "pyproject.toml").read_text(), re.M).group(1)
        self.assertEqual(__version__, declared)

    def test_self_check_passes_from_source(self):
        if not (REPO / "libs" / "katex.min.js").is_file():
            self.skipTest("libraries not downloaded yet (start the app once)")
        res = subprocess.run([sys.executable, str(REPO / "app.py"), "--self-check"], capture_output=True, text=True, cwd=REPO, timeout=60)
        self.assertEqual(res.returncode, 0, res.stdout + res.stderr)
        self.assertIn("OK", res.stdout)

    def test_github_workflows_are_valid(self):
        """A workflow GitHub can't read fails silently (a red run with no steps)."""
        import yaml
        for path in sorted((REPO / ".github" / "workflows").glob("*.yml")):
            with self.subTest(path.name):
                wf = yaml.safe_load(path.read_text(encoding="utf-8"))
                self.assertIn("jobs", wf)
                self.assertTrue("on" in wf or True in wf)  # YAML 1.1 reads `on:` as True
                for job in wf["jobs"].values():
                    for step in job.get("steps", []):
                        self.assertTrue("uses" in step or "run" in step, step)

    def test_excluded_packages_dont_clash_with_setuptools(self):
        """PyInstaller maps distutils and setuptools' bundled packages (wheel,
        packaging, jaraco...) onto setuptools' copies; excluding one of those
        names fails the build where setuptools is pulled in (Windows)."""
        try:
            import setuptools
        except ImportError:
            self.skipTest("setuptools not installed")
        vendor = Path(setuptools.__file__).parent / "_vendor"
        vendored = {p.name.split("-")[0].split(".")[0] for p in vendor.iterdir()} if vendor.is_dir() else set()
        spec = (REPO / "packaging" / "gluonslides.spec").read_text()
        block = spec[spec.index("UNUSED = ["):spec.index("]", spec.index("UNUSED = ["))]
        excluded = set(re.findall(r'"([A-Za-z_][\w.]*)"', block))
        clashes = excluded & (vendored | {"setuptools", "distutils", "_distutils_hack"})
        self.assertFalse(clashes, f"excluded but needed by PyInstaller's setuptools support: {clashes}")

    def test_appimage_adds_itself_to_the_applications_menu(self):
        import app
        with tempfile.TemporaryDirectory() as tmp:
            env = {"APPIMAGE": "/home/me/Apps/GluonSlides.AppImage", "XDG_DATA_HOME": tmp}
            with mock.patch.dict(os.environ, env), mock.patch.object(app.sys, "platform", "linux"):
                app.add_to_applications_menu()
                entry = Path(tmp) / "applications" / "gluonslides.desktop"
                self.assertIn('Exec="/home/me/Apps/GluonSlides.AppImage" %f', entry.read_text())
                self.assertIn("MimeType=application/x-gluonslides;", entry.read_text())
                mime = (Path(tmp) / "mime" / "packages" / "gluonslides.xml").read_text()
                self.assertIn('<glob pattern="*.gl"/>', mime)
                os.environ["APPIMAGE"] = "/home/me/Moved/GluonSlides.AppImage"  # the file was moved
                app.add_to_applications_menu()
                self.assertIn("/Moved/", entry.read_text())
        with tempfile.TemporaryDirectory() as tmp:  # not an AppImage: nothing written
            with mock.patch.dict(os.environ, {"XDG_DATA_HOME": tmp}, clear=False):
                os.environ.pop("APPIMAGE", None)
                app.add_to_applications_menu()
                self.assertFalse((Path(tmp) / "applications").exists())

    def test_a_gl_file_on_the_command_line_is_opened(self):
        import app
        with tempfile.TemporaryDirectory() as tmp:
            project = Path(tmp) / "My talk.gl"
            project.write_text(".project {T}\n")
            other = Path(tmp) / "notes.txt"
            other.write_text("x")
            self.assertEqual(app.startup_file(["GluonSlides", str(project)]), str(project))
            self.assertEqual(app.startup_file(["GluonSlides", "-psn_0_123", str(project)]), str(project))
            self.assertIsNone(app.startup_file(["GluonSlides", str(other)]))
            self.assertIsNone(app.startup_file(["GluonSlides", str(Path(tmp) / "missing.gl")]))
            self.assertIsNone(app.startup_file(["GluonSlides"]))
        from backend.api import Api
        api = Api()
        api._startup_file = "/p/t.gl"
        self.assertEqual(api.get_startup_file(), {"success": True, "path": "/p/t.gl"})
        self.assertEqual(api.get_startup_file(), {"success": True, "path": None})  # only once

    def test_bundle_lists_every_folder_the_page_loads(self):
        spec = (REPO / "packaging" / "gluonslides.spec").read_text()
        for folder in ("core", "code-editor", "editor", "editor-core", "elements", "export", "ui", "present", "libs"):
            self.assertIn(f'"{folder}"', spec)
        # Every local file the pages load (the app; the build's compile.html) is inside a bundled folder or listed.
        for page in ("index.html", "compile.html"):
            self.assertIn(f'"{page}"', spec)
            html = (REPO / page).read_text()
            for ref in re.findall(r'(?:src|href)="(?!https?:|#|data:)([^"]+)"', html):
                top = ref.split("/")[0]
                self.assertTrue(f'"{top}"' in spec, f"{page}: {ref} is not bundled")


if __name__ == "__main__":
    unittest.main()
