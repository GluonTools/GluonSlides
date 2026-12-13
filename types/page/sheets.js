// ============================================================
// types/page/sheets.js — A page printed on A4 sheets without cutting its
// objects: where each sheet starts (a height between objects, as low as
// the sheet allows) and how far each object moves down to begin its
// sheet with it. An object taller than a sheet is cut: nothing else can
// hold it. Pure: types/page/export.js turns it into the print CSS.
// ============================================================

/** A4's height for a sheet `width` wide (portrait, 210 × 297 mm). */
export const a4Height = (width) => Math.round(width * 297 / 210);

/**
 * Where the sheets start, in the page's heights: [0, b1, b2…], for
 * objects `boxes` ({ top, bottom }) on a page `pageHeight` tall printed on
 * sheets `sheetHeight` tall. Each break is the lowest height within the
 * sheet that no object straddles (above an object, or under one); none:
 * the sheet's full height.
 */
export function sheetStarts(boxes, sheetHeight, pageHeight) {
    const S = sheetHeight;
    const starts = [0];
    if (!(S > 0)) return starts;
    const edges = [...new Set(boxes.flatMap(b => [b.top, b.bottom]))].sort((a, b) => b - a);
    const straddled = (y) => boxes.some(b => b.top < y && y < b.bottom);
    let start = 0;
    while (start + S < pageHeight) {
        const limit = start + S;
        const cut = [limit, ...edges.filter(y => y > start && y < limit)].find(y => !straddled(y)) ?? limit;
        starts.push(cut);
        start = cut;
    }
    return starts;
}

/** How far down an object starting at `top` goes: its sheet's start brought to the sheet's top. */
export function sheetShift(top, starts, sheetHeight) {
    let k = 0;
    while (k + 1 < starts.length && starts[k + 1] <= top) k++;
    return k * sheetHeight - starts[k];
}
