"""A Keynote talk given with its PowerPoint export: the .key is the main source,
the .pptx fills what it lacks.

    fill_from_pptx(key_result, pptx_result, pptx_folder, folder) -> note

The two are the same talk when their slides, in order, share most of their
words (the shown PowerPoint slides when Keynote skipped some). Then, slide by
slide, each PowerPoint object is matched with the Keynote's by place and words:
  - nothing of the Keynote's there (a chart, table, line… it could not convert):
    the PowerPoint's is added;
  - the Keynote has a picture there and the PowerPoint an equation (Office
    math, read as LaTeX): the equation replaces the picture;
  - the Keynote has the same text with fewer equations: the PowerPoint's words
    are taken, in the Keynote's box (pictures of equations beside them, inside
    the PowerPoint's box, go).
The pictures the taken objects use are copied into the project's figures/.
"""

import os
import re
import shutil

from . import model
from .groundtruth import element_words, slide_words

SAME_TALK = 0.5     # mean share of a slide's words found on its pair
SAME_TEXT = 0.6     # share of a text's words found in the other
SAME_PLACE = 0.5    # share of the smaller box covered by the other: the same object
INSIDE = 0.7        # share of a picture inside a text's box: the text's (its equation drawn)


def _box(e):
    return (e.get("x", 0), e.get("y", 0), e.get("x", 0) + e.get("width", 0), e.get("y", 0) + e.get("height", 0))


def _area(e):
    return max(1, e.get("width", 0)) * max(1, e.get("height", 0))


def _overlap(a, b):
    """The share of the smaller box covered by the other."""
    ax0, ay0, ax1, ay1 = _box(a)
    bx0, by0, bx1, by1 = _box(b)
    w, h = min(ax1, bx1) - max(ax0, bx0), min(ay1, by1) - max(ay0, by0)
    if w <= 0 or h <= 0:
        return 0.0
    small = min(max(1, (ax1 - ax0) * (ay1 - ay0)), max(1, (bx1 - bx0) * (by1 - by0)))
    return w * h / small


def _share(a, b):
    """The share of the words of a found in b (1 when a has none)."""
    return len(a & b) / len(a) if a else 1.0


def _maths(e):
    return len(re.findall(r"\$\$[\s\S]+?\$\$|\$[^$\n]+\$", e.get("content") or "")) if e.get("type") == "text" else 0


def _scaled(e, k):
    if k == 1:
        return e
    e = dict(e)
    for f in ("x", "y", "width", "height"):
        if isinstance(e.get(f), (int, float)):
            e[f] = round(e[f] * k)
    if isinstance(e.get("fontSize"), (int, float)):
        e["fontSize"] = max(6, round(e["fontSize"] * k))
    return e


def pair_slides(key_slides, pptx_slides):
    """The PowerPoint slide of each Keynote slide (same order), or None when they are not the same talk."""
    shown = [s for s in pptx_slides if not s.get("hidden")]
    for cands in (pptx_slides, shown):
        if len(cands) != len(key_slides):
            continue
        same = [_share(slide_words(k), slide_words(p)) for k, p in zip(key_slides, cands) if slide_words(k)]
        if not same or sum(same) / len(same) >= SAME_TALK:
            return cands
    return None


def _copy_figures(e, pptx_folder, folder, copied):
    """The pictures an object from the .pptx uses (a group's too), into the project (named pptx-…)."""
    for child in e.get("children") or []:
        _copy_figures(child, pptx_folder, folder, copied)
    rel = e.get("filePath")
    if e.get("type") != "figure" or not rel:
        return
    if rel not in copied:
        name = "figures/pptx-" + os.path.basename(rel)
        src = os.path.join(pptx_folder, rel)
        if os.path.isfile(src):
            os.makedirs(os.path.join(folder, "figures"), exist_ok=True)
            shutil.copyfile(src, os.path.join(folder, name))
        copied[rel] = name
    e["filePath"] = copied[rel]


def _merge_slide(key_els, pptx_els, k, pptx_folder, folder, copied):
    """Fills one Keynote slide from its PowerPoint pair. Returns how many objects were taken."""
    taken = 0
    added = []
    key_words = [element_words(e) for e in key_els]
    # placeholders of pictures PowerPoint could not draw go with them
    fallbacks = {}
    for e in pptx_els:
        if e.get("_fallback") and e.get("type") != "figure":
            fallbacks.setdefault(e["_fallback"], []).append(e)
    for pe in pptx_els:
        if pe.get("_fallback") and pe.get("type") != "figure":
            continue  # comes with its picture
        pe = _scaled(pe, k)
        pw = element_words(pe)
        here = [(i, ke) for i, ke in enumerate(key_els) if _overlap(pe, ke) >= SAME_PLACE]
        if pe.get("type") == "text":
            same = [(i, ke) for i, ke in here if ke.get("type") == "text" and pw and _share(pw, key_words[i]) >= SAME_TEXT]
            if same:
                i, ke = same[0]
                if _maths(pe) > _maths(ke):  # the Keynote lost equations there: the PowerPoint's words
                    ke["content"] = pe["content"]
                    taken += 1
                    # its equations' pictures beside the words (MathType) go: they are in the words now
                    gone = [j for j, o in enumerate(key_els) if o.get("type") == "figure" and _overlap(o, pe) >= INSIDE
                            and _area(o) < _area(pe)]
                    for j in reversed(gone):
                        del key_els[j]
                        del key_words[j]
                continue
            pic = [(i, ke) for i, ke in here if ke.get("type") == "figure" and _overlap(pe, ke) >= INSIDE]
            if pic and _maths(pe) and not re.sub(r"\$\$[\s\S]+?\$\$|\$[^$\n]+\$", "", pe["content"]).strip():
                i, ke = pic[0]  # an equation the Keynote kept as a picture
                key_els[i] = dict(pe, x=ke["x"], y=ke["y"], width=max(ke["width"], pe["width"]), height=max(ke["height"], pe["height"]))
                taken += 1
                continue
            if pw and any(_share(pw, w) >= SAME_TEXT for w in key_words):
                continue  # the same words elsewhere: moved, not missing
            if here:
                continue
        elif here:
            continue  # the Keynote has something there
        _copy_figures(pe, pptx_folder, folder, copied)
        added.append(pe)
        taken += 1
        for fb in fallbacks.get(pe.get("_fallback"), []) if pe.get("_fallback") else []:
            added.append(_scaled(fb, k))
    key_els.extend(added)
    return taken


def fill_from_pptx(key_result, pptx_result, pptx_folder, folder, pptx_name="the .pptx"):
    """Fills `key_result` in place from `pptx_result` (imported into `pptx_folder`). Returns the note for the import."""
    key_slides = key_result.get("slides") or []
    pairs = pair_slides(key_slides, pptx_result.get("slides") or [])
    if pairs is None:
        return (f"{pptx_name} was not used: its slides are not the Keynote's ({len(pptx_result.get('slides') or [])} "
                f"against {len(key_slides)}, or other words). Export the .pptx from this Keynote document to use both.")
    k = (key_result.get("width") or model.SLIDE_W) / (pptx_result.get("width") or key_result.get("width") or model.SLIDE_W)
    copied = {}
    taken = sum(_merge_slide(ks.setdefault("elements", []), ps.get("elements") or [], k, pptx_folder, folder, copied)
                for ks, ps in zip(key_slides, pairs))
    key_result["fromPptx"] = taken
    return f"{taken} object{'s' if taken != 1 else ''} taken from {pptx_name} (what the Keynote document could not give)."
