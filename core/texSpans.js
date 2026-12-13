// ============================================================
// core/texSpans.js — Where the braces and the math of a text are, read the
// one way everywhere (the drawing, the import's factoring, the inline calls,
// the translation, typing in a box).
//   braceEnd(s, i)   index of the } closing the { at s[i] (\{ \} skipped), or -1
//   MATH_RE          $$…$$, \[…\], \(…\), $…$ (on one line, not starting with a space)
//   mathSpans(text)  [[start, end], …] of the math in a text (\$ is a dollar)
// ============================================================

/** The index of the } closing the { at s[i], or -1; escaped braces skipped; looks no further than `limit`. */
export function braceEnd(s, i, limit = s.length) {
    let depth = 0;
    for (let j = i; j < limit; j++) {
        if (s[j] === '\\') { j++; continue; }
        if (s[j] === '{') depth++;
        else if (s[j] === '}' && --depth === 0) return j;
    }
    return -1;
}

export const MATH_RE = /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|(?<![\\$])\$(?![\s$])(?:\\.|[^$\\\n])+?\$/g;

/** The math of a text, as the drawing finds it: [start, end] of each piece. */
export function mathSpans(text) {
    const src = String(text ?? '').replace(/\\\$/g, '\u0000\u0000'); // (a dollar, not math: same length)
    const spans = [];
    const re = new RegExp(MATH_RE.source, 'g');
    for (let m = re.exec(src); m; m = re.exec(src)) spans.push([m.index, m.index + m[0].length]);
    return spans;
}
