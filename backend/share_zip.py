"""A project shared as a .zip. export/share.js plans it: the texts to write (the
.gl files and libraries, paths rewritten) and the files to copy from where they
are. A file that is not there is left out and reported."""

import os
import zipfile


def _zip_name(name):
    """A path inside the zip: relative, with /, no .. part (nothing written outside the folder it unzips to)."""
    name = str(name or "").replace("\\", "/")
    parts = name.split("/")
    if not name or name.startswith("/") or ":" in parts[0] or any(p in ("", ".", "..") for p in parts):
        raise ValueError(f"{name}: not a path inside the zip")
    return name


def write_share_zip(path, files, texts, folders=None):
    """Writes the zip at `path`: texts {zip path: text}, files [{"zip", "from"}],
    folders [{"zip", "from"}] (every file in it, as fonts/; not there: nothing).
    Returns {"success", "path", "written", "missing": [zip paths]}."""
    try:
        names = [(_zip_name(n), t) for n, t in (texts or {}).items()]
        copies = [(_zip_name(f.get("zip")), os.path.expanduser(f.get("from") or "")) for f in files or []]
        for d in folders or []:
            zip_dir, src_dir = _zip_name(d.get("zip")), os.path.expanduser(d.get("from") or "")
            if os.path.isdir(src_dir):
                copies += [(f"{zip_dir}/{n}", os.path.join(src_dir, n)) for n in sorted(os.listdir(src_dir))
                           if not n.startswith(".") and os.path.isfile(os.path.join(src_dir, n))]
        missing, written, seen = [], 0, set()
        part = path + ".part"
        with zipfile.ZipFile(part, "w", zipfile.ZIP_DEFLATED) as z:
            for name, text in names:
                z.writestr(name, str(text).encode("utf-8"))
                seen.add(name)
                written += 1
            for name, src in copies:
                if name in seen:
                    continue
                if not os.path.isfile(src):
                    missing.append(name)
                    continue
                z.write(src, name)
                seen.add(name)
                written += 1
        os.replace(part, path)
        return {"success": True, "path": path, "written": written, "missing": missing}
    except Exception as e:
        try:
            os.remove(path + ".part")
        except OSError:
            pass
        return {"success": False, "error": str(e)}
