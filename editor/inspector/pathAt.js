// ============================================================
// editor/inspector/pathAt.js — The file path written at a place of a .gl
// line, for the source view's right-click menu (Open file, Open
// containing folder): a parameter's value (filePath:figures/a.png,
// originalPath:"/home/me/my plot.png"), a braced name (data:{data/run.csv},
// .import {macros.gl}). No page, no project: tests/unit can run it.
// ============================================================

const STOP = /[\s{}"'(),;<>]/;
const EXTENSION = /\.[A-Za-z0-9]{1,6}$/;

/** The path at character `ch` of `line`, or null when what is there is not one (a word, a URL, a number). */
export function pathAt(line, ch) {
    const text = String(line || '');
    let word;
    const before = (text.slice(0, ch).match(/"/g) || []).length;
    if (before % 2 === 1) {
        // inside quotes: all of the quoted text (a path may hold spaces)
        const a = text.lastIndexOf('"', ch - 1) + 1;
        const b = text.indexOf('"', ch);
        word = text.slice(a, b < 0 ? text.length : b);
    } else {
        let a = ch;
        let b = ch;
        while (a > 0 && !STOP.test(text[a - 1])) a--;
        while (b < text.length && !STOP.test(text[b])) b++;
        word = text.slice(a, b);
        // key:value: the value (but not a drive, C:/)
        const kv = !/^[A-Za-z]:[\\/]/.test(word) && word.match(/^[A-Za-z][\w-]*:(.*)$/);
        if (kv) word = kv[1];
    }
    word = word.trim();
    if (!word || /^[a-z][a-z0-9+.-]*:\/\//i.test(word) || /^(?:mailto|tel):/i.test(word)) return null;
    if (/^\.[A-Za-z]/.test(word)) return null; // a directive (.slide, .element.figure), not ./ or ../
    if (!EXTENSION.test(word)) return null; // a file has an extension (figures/plot.png, macros.gl)
    if (!/[\\/]/.test(word) && !/^[\w.-]+$/.test(word)) return null;
    if (/^[\d.]+$/.test(word)) return null; // a number (0.5)
    return word;
}

/** Whether `path` is inside the project folder as written: relative, never going up (no "..", no "/", "~", "C:"). */
export function insideProject(path) {
    const p = String(path || '').replace(/\\/g, '/');
    return !/^(?:\/|~|[A-Za-z]:)/.test(p) && !p.split('/').includes('..');
}
