"""References written as text in an imported talk turned into citations.

PowerPoint, Keynote, Slidev and PDF talks write their references by hand:
inline, "[Gruhlke, Robert, Anthony Nouy, and Philipp Trunschke. 2024]" or
"(Amari 1998)", and as a list on a slide, "[2025] Nouy, Anthony, and
Bertrand Michel. “Title.” (2024)" or "(1998) S. Amari.". Here:

  - each reference found becomes a BibTeX entry (bibliography.bib), keyed
    by its first author's surname and its year (gruhlke2024); a list's
    entry gives its title and link, and the inline ones of the same
    author and year share it;
  - inline references become \\cite{key}, and the talk is set to author-year
    citations, so the slide still reads "(Gruhlke et al., 2024)";
  - a list stays as written (its look is the author's), its entries in the .bib;
  - with `lookup` (the import dialog's tick), each entry is completed from
    Crossref (journal, volume, pages, DOI) when its answer clearly is the
    same work: same year, same first author. Nothing about the user is sent.

Beamer talks are not touched: they cite with \\cite already.
"""

import json
import re
import unicodedata
import urllib.parse
import urllib.request

YEAR = r"(?:19|20)\d\d[a-z]?"
# [Gruhlke, Robert, Anthony Nouy, and Philipp Trunschke. 2024], $[$…$]$, (Amari 1998), (Smith et al., 2020)
INLINE = re.compile(
    r"(?:\$\[\$|\[|\()\s*"
    r"(?P<who>[A-ZÀ-Þ][\w'’\-À-ÿ]+(?:[\s,.]+(?:and\s+|&\s*|et\s+al\.?\s*)?[A-ZÀ-Þa-z][\w'’\-À-ÿ]*){0,14}?)"
    r"[\s,.]+(?P<year>" + YEAR + r")\s*(?:\$\]\$|\]|\))")
# a list line: [2025] Nouy, Anthony, … “Title.” (2024). / (1998) S. Amari. / 📗 &#91;2023&#93; Cohen, …
LISTED = re.compile(
    r"^(?P<lead>[^\w\[(&]*)(?:\[|\(|&#91;)(?P<year>" + YEAR + r")(?:\]|\)|&#93;)\s*(?P<rest>.+)$", re.M)
TITLE = re.compile(r"[“\"](?P<title>[^”\"]{6,300}?)[.,]?[”\"]")
LINK = re.compile(r"https?://[^\s)\]}>\"]+")
def _letters(n):
    """1 -> a, 26 -> z, 27 -> aa: a key's letter after the year."""
    out = ""
    while n:
        n, r = divmod(n - 1, 26)
        out = chr(97 + r) + out
    return out


NOT_NAMES = {"Fig", "Figure", "Table", "Section", "Eq", "Slide", "See", "Page", "Chapter"}


def _plain(text):
    """ASCII lower-case letters only: the key's part from a name."""
    t = unicodedata.normalize("NFKD", text)
    return re.sub(r"[^a-z]", "", t.encode("ascii", "ignore").decode().lower())


def _initials(t):
    """'N.', 'B.T', 'C', 'J.-P.': initials rather than a name."""
    return bool(re.fullmatch(r"(?:[A-ZÀ-Þ]\.?[\s\-]*)+", t.strip()))


def split_authors(who):
    """'Gruhlke, Robert, Anthony Nouy, and Philipp Trunschke' / 'R. Gruhlke, A. Nouy, P. Trunschke' /
    'Schwencke N., Furtlehner C.' / 'Martens, James' / 'Amari' -> [(surname, given)], first author first."""
    who = re.sub(r"\bet\s+al\.?", "", who).strip(" .,;")
    pieces = [p.strip(" .") if not _initials(p) else p.strip()
              for part in re.split(r",?\s+and\s+|\s*&\s*|\s*;\s*", who) for p in part.split(",") if p.strip(" .")]
    out, i = [], 0
    while i < len(pieces):
        p = pieces[i]
        words = p.split()
        nxt = pieces[i + 1] if i + 1 < len(pieces) else None
        if len(words) == 1 and nxt is not None and (_initials(nxt) or len(nxt.split()) == 1):
            out.append((p, nxt))  # Surname, Given
            i += 2
            continue
        if len(words) >= 2 and _initials(" ".join(words[1:])) and not _initials(words[0]):
            out.append((words[0], " ".join(words[1:])))  # Schwencke N.
        elif len(words) >= 2:
            out.append((words[-1], " ".join(words[:-1])))  # Anthony Nouy, R. Gruhlke
        else:
            out.append((p, ""))
        i += 1
    return [(sn.strip(" ."), g.strip()) for sn, g in out if sn.strip(" .")]


def bib_author(authors):
    return " and ".join(f"{s}, {g}" if g else s for s, g in authors)


class Library:
    """The entries found, by key."""

    def __init__(self, existing_bib=""):
        self.entries = {}
        self.taken = set(re.findall(r"@\w+\s*\{\s*([^,\s]+)", existing_bib or ""))

    def key_for(self, authors, year, title=""):
        """The work's key: the one it has already (same first author and year, the year's letter and the
        title not saying otherwise: 2020a and 2020b are two works), else a new one."""
        suffix = year[4:]
        base = (_plain(authors[0][0]) or "ref") + year[:4]
        for k, e in self.entries.items():
            if (_plain(e["authors"][0][0]) == _plain(authors[0][0]) and e["year"] == year[:4]
                    and (not suffix or not e["suffix"] or suffix == e["suffix"])
                    and (not title or not e["title"] or _plain(title) == _plain(e["title"]))):
                return k  # the same work again
        key, n = base + suffix, 0
        while key in self.entries or key in self.taken:
            n += 1
            key = base + (_letters(n) if not suffix else suffix + str(n + 1))
        return key

    def add(self, authors, year, title="", url=""):
        key = self.key_for(authors, year, title)
        e = self.entries.setdefault(key, {"authors": authors, "year": year[:4], "suffix": year[4:], "title": "", "url": ""})
        e["suffix"] = e["suffix"] or year[4:]
        fuller = lambda a: (len(a), sum(len(g.replace(".", "")) for _s, g in a))  # more authors, then given names not initials
        if fuller(authors) > fuller(e["authors"]):
            e["authors"] = authors  # the fuller list (the slide's list, not "et al."; Robert, not R.)
        e["title"] = e["title"] or title
        e["url"] = e["url"] or url
        return key

    def bibtex(self):
        out = []
        for key, e in self.entries.items():
            kind = e.get("type") or ("article" if e.get("journal") else "misc")
            fields = [("author", bib_author(e["authors"])), ("title", e.get("title")), ("journal", e.get("journal")),
                      ("volume", e.get("volume")), ("number", e.get("issue")), ("pages", e.get("pages")),
                      ("year", e["year"]), ("doi", e.get("doi")), ("url", e.get("url"))]
            body = ",\n".join(f"  {k} = {{{v}}}" for k, v in fields if v)
            out.append(f"@{kind}{{{key},\n{body}\n}}")
        return "\n\n".join(out)


def _looks_like_people(authors):
    return bool(authors) and all(re.match(r"[A-ZÀ-Þ]", s) and s not in NOT_NAMES and len(s) > 1 for s, _ in authors)


def _texts(result):
    """(holder, key) of every text the talk has: boxes, columns, table cells stay as they are."""
    for s in (result.get("slides") or []) + (result.get("masters") or []):
        stack = list(s.get("elements") or [])
        while stack:
            el = stack.pop()
            stack.extend(el.get("children") or [])
            if el.get("type") == "text" and el.get("content"):
                yield el, "content"
            for col in el.get("columns") or []:
                if col.get("content"):
                    yield col, "content"


def find_references(result, lib):
    """Fills `lib` from the talk's lists, then turns inline references into \\cite; returns how many cites."""
    texts = list(_texts(result))
    for holder, k in texts:  # the lists first: they give titles and full author lists
        for m in LISTED.finditer(holder[k]):
            rest = m.group("rest")
            title = TITLE.search(rest)
            who = rest[:title.start()] if title else re.split(r"(?<![A-Z])\.\s|\s[—–-]\s", rest)[0]
            who = re.sub(r"\$[^$]*\$|\.style [^{]*\{|[{}*_]|\\textcolor\{[^}]*\}", "", who)
            authors = split_authors(who)
            if not _looks_like_people(authors):
                continue
            link = LINK.search(rest)
            lib.add(authors, m.group("year"), title.group("title").strip() if title else "", link.group(0) if link else "")
    cites = 0
    for holder, k in texts:
        def to_cite(m):
            nonlocal cites
            authors = split_authors(m.group("who"))
            if not _looks_like_people(authors):
                return m.group(0)
            # one bare name, "(Munich, 2026)": only a reference when the talk's list has it
            if len(authors) == 1 and not authors[0][1] and "et al" not in m.group("who") \
                    and not any(_plain(e["authors"][0][0]) == _plain(authors[0][0]) and e["year"] == m.group("year")[:4]
                                for e in lib.entries.values()):
                return m.group(0)
            cites += 1
            return "\\cite{" + lib.add(authors, m.group("year")) + "}"
        lines = holder[k].split("\n")
        # a list's own lines keep their text
        holder[k] = "\n".join(line if LISTED.match(line) else INLINE.sub(to_cite, line) for line in lines)
    return cites


# ---------- Crossref ----------

CROSSREF = "https://api.crossref.org/works"
AGENT = "GluonSlides-import (presentation editor; reference lookup)"


def _fetch(url, timeout=8):
    req = urllib.request.Request(url, headers={"User-Agent": AGENT, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:  # noqa: S310 (a fixed https address)
        return json.loads(r.read().decode("utf-8"))


def complete(entry, fetch=_fetch):
    """Fills `entry` from Crossref when its best answer is the same work (same year,
    same first author's surname); returns whether it did."""
    first = entry["authors"][0][0]
    query = " ".join(filter(None, [bib_author(entry["authors"]).replace(" and ", " "), entry.get("title"), entry["year"]]))
    try:
        data = fetch(f"{CROSSREF}?rows=3&query.bibliographic={urllib.parse.quote(query)}")
    except Exception:
        return False
    for item in (data.get("message") or {}).get("items") or []:
        year = str(((item.get("issued") or {}).get("date-parts") or [[None]])[0][0] or "")
        surnames = [_plain(a.get("family") or "") for a in item.get("author") or []]
        if year != entry["year"] or not surnames or surnames[0] != _plain(first):
            continue
        if entry.get("title") and _plain(entry["title"])[:30] not in _plain(" ".join(item.get("title") or []))[:200]:
            continue
        entry["authors"] = [(a.get("family", ""), a.get("given", "")) for a in item.get("author") or []] or entry["authors"]
        entry["title"] = (item.get("title") or [entry.get("title")])[0]
        entry["journal"] = (item.get("container-title") or [""])[0]
        entry["volume"] = item.get("volume") or ""
        entry["issue"] = item.get("issue") or ""
        entry["pages"] = (item.get("page") or "").replace("-", "--")
        entry["doi"] = item.get("DOI") or ""
        entry["type"] = {"journal-article": "article", "proceedings-article": "inproceedings",
                         "book": "book", "book-chapter": "incollection", "posted-content": "misc"}.get(item.get("type"), "misc")
        return True
    return False


def cite_references(result, lookup=False, fetch=_fetch, report=None):
    """The whole pass on an import result: entries into result["bib"], inline references
    into \\cite, author-year citations. Returns {"entries", "cites", "completed"}."""
    lib = Library(result.get("bib") or "")
    cites = find_references(result, lib)
    completed = 0
    if lookup:
        for n, entry in enumerate(lib.entries.values()):
            if report:
                report(n, len(lib.entries))
            completed += complete(entry, fetch)
    if lib.entries:
        result["bib"] = ((result.get("bib") or "").rstrip() + "\n\n" + lib.bibtex()).strip() + "\n"
    if cites:
        result["citestyle"] = "authoryear"
    return {"entries": len(lib.entries), "cites": cites, "completed": completed}
