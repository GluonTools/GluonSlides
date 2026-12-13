// core/texSpans.js: braces and math read the one way everywhere.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { braceEnd, mathSpans } from '../../core/texSpans.js';

test('a group ends at its own brace, escaped braces skipped, not past the limit', () => {
    assert.equal(braceEnd('{a{b}\\}c}d', 0), 8);
    assert.equal(braceEnd('{a', 0), -1);
    assert.equal(braceEnd('{abc}', 0, 3), -1);
});

test('math as the drawing finds it: $…$ on one line, $$…$$ across lines, \\$ a dollar', () => {
    const t = 'Costs \\$5 and $x$, $$\na\n$$ but $a\nb$ is not, nor $ x$.';
    assert.deepEqual(mathSpans(t).map(([s, e]) => t.slice(s, e)), ['$x$', '$$\na\n$$']);
});
