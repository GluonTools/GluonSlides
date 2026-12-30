// ============================================================
// elements/figure/figure.lang.js — The figure element (a picture) in
// the language. No state, no DOM.
//
//   .figure x:100 y:100 width:800 height:600 filePath:figures/plot.png originalPath:/home/me/plot.png sync:yes
//
// filePath: the copy in the project's figures/ folder; originalPath: the
// file it came from, followed while sync is yes. fileDark: a version for
// dark backgrounds, shown when tone (auto: the background behind it,
// core/backdrop.js) says dark. gluon:<name>: an image of the app's own
// (core/builtinMacros.js), no file.
// ============================================================

import { registerElementLang, BOX, BOX_STYLE } from '../../core/gl/elements.js';

export const FigureLang = registerElementLang({
    type: 'figure',
    params: {
        ...BOX,
        filePath: { kind: 'file', label: 'File' },
        originalPath: { kind: 'file', label: 'Original file' },
        sync: { kind: 'yesno', label: 'Follow the original file' },
        fileDark: { kind: 'file', label: 'File for dark backgrounds' },
        tone: { kind: 'choice', label: 'Background', values: ['auto', 'light', 'dark'], labels: ['Automatic', 'Light', 'Dark'], default: 'auto' },
        ...BOX_STYLE,
    },
    body: null,
    serializeBody: () => null,
    parseBody: () => {}, // indented lines under a figure are ignored
    files: (el) => [el.filePath, el.fileDark].filter(f => f && !/^gluon:/.test(f)), // gluon:…: the app's own images, no file
    links: (el) => (el.filePath && el.originalPath && el.filePath !== el.originalPath
        ? [{ copy: el.filePath, original: el.originalPath, kind: 'figure', follow: el.sync === 'yes' }] : []),

    defaults: ({ scale, dark }) => ({
        x: 0, y: 0,
        width: Math.round(400 * scale),
        height: Math.round(300 * scale),
        originalPath: '',
        filePath: '',
        bg: dark ? '#1e293b' : '#f1f5f9',
        borderCol: dark ? '#475569' : '#cbd5e1',
        borderWidth: 2,
        borderStyle: 'dashed',
    }),
});
