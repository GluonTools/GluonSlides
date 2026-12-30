"""CSV files for tables (elements/table/table.js).

A table can import a CSV once (its cells go into the .gl file) or link one:
the file is copied into <project>/data/ and, like linked figures, the copy
is refreshed when the original changes (a results file rewritten by a
script); the table shows the copy's cells.
"""

import csv
import io
import json
import os
import shutil

from . import projectfiles, sandbox

MAX_CELLS = 20000      # what a slide table may hold
DEFAULT_ROWS = 20      # a big file shows its first rows (header included) until asked for more


def parse_csv(text, max_rows=None):
    """Rows of cells; the delimiter (comma, semicolon, tab) is detected."""
    text = text.lstrip("﻿")
    sample = text[:4096]
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=",;\t|")
    except csv.Error:
        dialect = csv.excel_tab if sample.count("\t") > sample.count(",") else csv.excel
    rows = [row for row in csv.reader(io.StringIO(text), dialect)]
    while rows and not any(c.strip() for c in rows[-1]):
        rows.pop()
    total = len(rows)
    if max_rows:
        rows = rows[:max(1, int(max_rows))]
    width = max((len(r) for r in rows), default=0)
    rows = [r + [""] * (width - len(r)) for r in rows]
    if width * len(rows) > MAX_CELLS:
        raise ValueError(f"Too large for a slide table ({len(rows)} rows × {width} columns): show fewer rows.")
    return rows, total


def _resolve(project_folder, path):
    """A file the project names: only inside its folder, links followed (backend/sandbox.py)."""
    return sandbox.local(project_folder, path)


def read_table_file(project_folder, path, max_rows=None):
    """{"success", "rows", "total", "mtime"} for a CSV (relative to the project, or
    absolute): its first `max_rows` rows (all when None), and how many it has."""
    try:
        p = _resolve(project_folder, path)
        with open(p, encoding="utf-8-sig", errors="replace", newline="") as f:
            rows, total = parse_csv(f.read(), max_rows)
        return {"success": True, "rows": rows, "total": total, "mtime": os.path.getmtime(p)}
    except Exception as e:
        return {"success": False, "error": str(e)}


def link_table_file(project_folder, source, max_rows=None, linked=None):
    """Copies `source` into <project>/data/ (only when needed: backend/projectfiles.py): the table's data."""
    try:
        rel = projectfiles.copy_into(project_folder, source, "data", linked)
        res = read_table_file(project_folder, rel, max_rows)
        if not res.get("success"):
            return res
        return {**res, "relative_path": rel, "original": os.path.abspath(source)}
    except Exception as e:
        return {"success": False, "error": str(e)}


def refresh_tables(project_folder, items):
    """items: [{"src", "original", "mtime", "rows"?}]. Re-copies originals that changed
    and returns the cells of every copy newer than `mtime` (what the page has)."""
    updated, untrusted = [], []
    try:
        for item in items or []:
            src, original = item.get("src") or "", projectfiles.original_path(project_folder, item.get("original") or "")
            local = _resolve(project_folder, src)
            if original and not sandbox.is_trusted(project_folder, original):
                untrusted += [original] if os.path.isfile(original) else []  # followed once the user allows it (backend/sandbox.py)
            elif original and os.path.isfile(original) and os.path.abspath(original) != os.path.abspath(local):
                o, l = os.stat(original), (os.stat(local) if os.path.isfile(local) else None)
                if l is None or int(o.st_mtime) != int(l.st_mtime) or o.st_size != l.st_size:
                    os.makedirs(os.path.dirname(local), exist_ok=True)
                    shutil.copy2(original, local)
            if os.path.isfile(local) and os.path.getmtime(local) != (item.get("mtime") or 0):
                res = read_table_file(project_folder, src, item.get("rows"))
                if res.get("success"):
                    updated.append({"src": src, "rows": res["rows"], "total": res["total"], "mtime": res["mtime"]})
        return {"success": True, "updated": updated, "untrusted": untrusted}
    except Exception as e:
        return {"success": False, "error": str(e), "updated": updated, "untrusted": untrusted}


# ---------- data for plots (elements/plot: .points, .line, .hist, .bar) ----------

MAX_PLOT_ROWS = 20000   # a plot draws at most this many rows of a file (evenly thinned, the last kept)


def copy_into_data(project_folder, source, linked=None):
    """`source` inside <project>/data/ (copied only when needed: backend/projectfiles.py); its path relative to the project."""
    return projectfiles.copy_into(project_folder, source, "data", linked)


def read_plot_data(project_folder, path):
    """{"success", "header", "rows", "total", "mtime"}: a CSV's rows for a plot (the
    header apart when the first row isn't numbers), thinned to MAX_PLOT_ROWS.
    A .json file gives {"success", "json", "mtime"}: its content (a choice's
    options can be its keys)."""
    try:
        p = _resolve(project_folder, path)
        if str(path).lower().endswith(".json"):
            with open(p, encoding="utf-8-sig") as f:
                return {"success": True, "json": json.load(f), "mtime": os.path.getmtime(p)}
        with open(p, encoding="utf-8-sig", errors="replace", newline="") as f:
            text = f.read()
        sample = text[:4096]
        try:
            dialect = csv.Sniffer().sniff(sample, delimiters=",;\t|")
        except csv.Error:
            dialect = csv.excel_tab if sample.count("\t") > sample.count(",") else csv.excel
        rows = [[c.strip() for c in r] for r in csv.reader(io.StringIO(text), dialect) if any(c.strip() for c in r)]

        def number(c):
            try:
                float(c)
                return True
            except ValueError:
                return False
        header = None
        if len(rows) > 1 and all(not number(c) for c in rows[0]) and any(number(c) for c in rows[1]):
            header = rows.pop(0)
        total = len(rows)
        if total > MAX_PLOT_ROWS:
            step = total / MAX_PLOT_ROWS
            rows = [rows[int(i * step)] for i in range(MAX_PLOT_ROWS - 1)] + [rows[-1]]
        return {"success": True, "header": header, "rows": rows, "total": total, "mtime": os.path.getmtime(p)}
    except Exception as e:
        return {"success": False, "error": f"{os.path.basename(str(path))}: {e}"}


def link_plot_data(project_folder, source, linked=None):
    """Copies a data file into <project>/data/ (when needed); its rows and where it went."""
    try:
        rel = copy_into_data(project_folder, source, linked)
    except Exception as e:
        return {"success": False, "error": str(e)}
    res = read_plot_data(project_folder, rel)
    if not res.get("success"):
        return res
    return {**res, "relative_path": rel, "original": os.path.abspath(source)}


def refresh_plot_data(project_folder, items):
    """items: [{"src", "original", "mtime"}]. Re-copies originals that changed; the rows
    of every file newer than `mtime` (what the page has)."""
    updated, untrusted = [], []
    for item in items or []:
        src, original = item.get("src") or "", projectfiles.original_path(project_folder, item.get("original") or "")
        try:
            local = _resolve(project_folder, src)
        except OSError as e:
            updated.append({"src": src, "success": False, "error": str(e)})
            continue
        try:
            if original and not sandbox.is_trusted(project_folder, original):
                untrusted += [original] if os.path.isfile(original) else []
            elif original and os.path.isfile(original) and os.path.abspath(original) != os.path.abspath(local):
                o, l = os.stat(original), (os.stat(local) if os.path.isfile(local) else None)
                if l is None or int(o.st_mtime) != int(l.st_mtime) or o.st_size != l.st_size:
                    os.makedirs(os.path.dirname(local), exist_ok=True)
                    shutil.copy2(original, local)
        except OSError:
            pass
        mtime = os.path.getmtime(local) if os.path.isfile(local) else -1
        if mtime != (item.get("mtime") or 0):
            updated.append({"src": src, **read_plot_data(project_folder, src)})
    return {"success": True, "updated": updated, "untrusted": untrusted}
