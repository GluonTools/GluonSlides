// ============================================================
// core/theme.js — A theme shared by several files: the palette, style
// defaults (.defaults.<type>), named styles (.style.<type>) and functions (.function) that a
// library (.import {theme.gl}) holds. They sit under the project's own:
//
//   theme.gl                       results.gl
//   .palette primary:#0c4a6e        .project {Results} type:page
//   .defaults.text fontFamily:Inter .import {theme.gl}
//   .style.text {title} fontSize:64 .palette accent:#e11d48   (its own: wins)
//
// Each library's theme is kept by file (p._libraryThemes), the later
// import over the earlier; p.theme is them merged. The project file
// writes its own values only (p.palette, p.styles, p.defaults); the
// readers (core/colors.js palette, core/defaults.js) put them on top.
// ============================================================

/** Library `file`'s theme ({ palette, styles, defaults }, or null: none) in project p; p.theme follows. */
export function setLibraryTheme(p, file, theme) {
    const themes = p._libraryThemes || (p._libraryThemes = {});
    if (theme) themes[file] = theme; else delete themes[file];
    p.theme = mergeThemes(Object.values(themes));
}

/** Forgets every library's theme (before the libraries are read again). */
export function clearLibraryThemes(p) {
    p._libraryThemes = {};
    p.theme = null;
}

/** Library `file`'s theme as read (for writing the file again), or null. */
export function libraryTheme(p, file) {
    return (p._libraryThemes || {})[file] || null;
}

/** The library a style comes from when the project doesn't define it (the last one defining it), else null. */
export function styleLibrary(p, type, name) {
    if (p.styles && p.styles[type] && p.styles[type][name]) return null;
    const files = Object.entries(p._libraryThemes || {}).filter(([, t]) => t.styles && t.styles[type] && t.styles[type][name]);
    return files.length ? files[files.length - 1][0] : null;
}

/** The library a function comes from when the project doesn't declare it (the last one declaring it), else null. */
export function functionLibrary(p, name) {
    if (p.functions && p.functions[name]) return null;
    const files = Object.entries(p._libraryThemes || {}).filter(([, t]) => t.functions && t.functions[name]);
    return files.length ? files[files.length - 1][0] : null;
}

/** Palettes merged by colour name: the later's colour wins, new names added at the end. */
export function mergePalettes(under, over) {
    if (!Array.isArray(under)) return Array.isArray(over) ? over : null;
    if (!Array.isArray(over)) return under;
    const out = under.map(c => ({ ...c }));
    over.forEach(c => {
        const i = out.findIndex(o => o.name === c.name);
        if (i >= 0) out[i] = { ...c }; else out.push({ ...c });
    });
    return out;
}

function mergeThemes(themes) {
    if (!themes.length) return null;
    const out = { palette: null, styles: {}, defaults: {}, markdown: null, functions: {} };
    themes.forEach(t => {
        out.palette = mergePalettes(out.palette, t.palette);
        if (t.markdown) out.markdown = { ...(out.markdown || {}), ...t.markdown };
        Object.entries(t.defaults || {}).forEach(([type, v]) => { out.defaults[type] = { ...(out.defaults[type] || {}), ...v }; });
        Object.entries(t.styles || {}).forEach(([type, byName]) => { out.styles[type] = { ...(out.styles[type] || {}), ...byName }; });
        Object.assign(out.functions, t.functions || {});
    });
    return out;
}
