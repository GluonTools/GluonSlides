// A page printed on A4 sheets without cutting its objects (types/page/sheets.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
const { a4Height, sheetStarts, sheetShift } = await import('../../types/page/sheets.js');

test('A4 as wide as the page', () => {
    assert.equal(a4Height(1200), 1697);
});

test('a sheet ends between objects: the one it would cut starts the next sheet, moved to its top', () => {
    const boxes = [{ top: 100, bottom: 900 }, { top: 1000, bottom: 1500 }, { top: 1600, bottom: 2000 }, { top: 2100, bottom: 2300 }];
    const starts = sheetStarts(boxes, 1697, 2400);
    assert.deepEqual(starts, [0, 1600]);
    assert.deepEqual(boxes.map(b => sheetShift(b.top, starts, 1697)), [0, 0, 97, 97]);
});

test('as low as the sheet allows; objects overlapping across the sheet\'s end, or taller than a sheet: cut there', () => {
    assert.deepEqual(sheetStarts([{ top: 0, bottom: 1650 }, { top: 1660, bottom: 1900 }], 1697, 2000), [0, 1660]);
    assert.deepEqual(sheetStarts([{ top: 0, bottom: 1650 }, { top: 1600, bottom: 1800 }], 1697, 1900), [0, 1697]);
    assert.deepEqual(sheetStarts([{ top: 0, bottom: 4000 }], 1697, 4000), [0, 1697, 3394]);
});

test('a page shorter than a sheet: one sheet', () => {
    assert.deepEqual(sheetStarts([{ top: 0, bottom: 500 }], 1697, 800), [0]);
});
