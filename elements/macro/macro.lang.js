// ============================================================
// elements/macro/macro.lang.js — A component placed (a macro instance)
// in the language: the component's name as the directive, its arguments
// among the settings, then in its body the words of its first parameter
// not given, overrides and extra elements. No state, no DOM
// (core/macros.js finds the definitions).
//
//   .card id:20 x:100 y:100 width:900 height:600 color:#fee2e2
//   	This year's results     words: the first parameter not given
//   	::title                 overrides, one per element,
//   		Results             addressed by the element's name
//   	::frame bg:#fee2e2
//   	.text x:10 ...  then extra elements (this instance only)
//
// .macro.card … is the same (written so when card is a word of the format).
// ============================================================

import { registerElementLang, BOX } from '../../core/gl/elements.js';
import {
    formatGlParams, parseGlParams, indentGlBody, unindentGlBodyLine,
    serializeGlElements, parseGlElements, indentGlBlock, isDirectiveWord,
} from '../../core/gl/glformat.js';

const OVERRIDE_RE = /^::([A-Za-z][\w-]*)\s*(.*)$/;

export const MacroLang = registerElementLang({
    type: 'macro',
    params: {
        ...BOX,
        // its pictures drawn in two versions (fileDark): auto, the background behind it decides (core/backdrop.js)
        tone: { kind: 'choice', label: 'Background', values: ['auto', 'light', 'dark'], labels: ['Automatic', 'Light', 'Dark'], default: 'auto' },
    },
    body: 'overrides',
    // .card …; .macro.card … when card is a word of the format (.text, .slide…)
    directive: (el) => (isDirectiveWord(el.ref) ? `macro.${el.ref}` : el.ref),
    // its arguments (title:Results): the settings that aren't the box's
    args: 'args',

    serializeBody(el) {
        const lines = [];
        // the words of its first parameter not given on the line: a line that would read as an element
        // or an override escaped (\.…, \::…), then indented as a body (which escapes \. once more)
        const words = el.text !== undefined && el.text !== ''
            ? indentGlBody(String(el.text).split('\n').map(l => (/^\\*(\.|::)/.test(l) ? `\\${l}` : l)).join('\n')) : '';
        for (const o of el.overrides || []) {
            let params = formatGlParams(o.props || {});
            // a text emptied in this instance: body:"" (no body lines would mean "not overridden")
            if (o.body === '') params = `${params ? params + ' ' : ''}body:""`;
            lines.push(`::${o.target}${params ? ' ' + params : ''}`);
            if (o.body !== undefined && o.body !== '') lines.push(indentGlBody(o.body));
        }
        lines.push(...serializeGlElements(el.extras || []));
        const rest = lines.length ? indentGlBlock(lines) : '';
        return [words, rest].filter(Boolean).join('\n') || null;
    },

    parseBody(text, el, { lineOffset = 0 } = {}) {
        const lines = String(text).split('\n');
        const overrides = [];
        let current = null;
        let i = 0;
        // first, words (not ::, not an element): the first parameter not given on the line
        const words = [];
        for (; i < lines.length; i++) {
            const line = lines[i];
            if (OVERRIDE_RE.test(line) || line.startsWith('.')) break;
            words.push(line.replace(/^\\(?=\\*(\.|::))/, ''));
        }
        while (words.length && !words[words.length - 1].trim()) words.pop();
        if (words.length) el.text = words.join('\n');
        for (; i < lines.length; i++) {
            const line = lines[i];
            const m = line.match(OVERRIDE_RE);
            if (m) {
                current = { target: m[1], props: parseGlParams(m[2]), bodyLines: [] };
                overrides.push(current);
                continue;
            }
            if (line.startsWith('.')) break; // extra elements follow
            if (line.trim() === '') {
                if (current) current.bodyLines.push('');
                continue;
            }
            if (/^[ \t]/.test(line)) {
                if (!current) throw new Error(`Line ${lineOffset + i + 1}: indented text before any ::override`);
                current.bodyLines.push(unindentGlBodyLine(line));
                continue;
            }
            throw new Error(`Line ${lineOffset + i + 1}: expected ::name or an element inside .${el.ref}`);
        }
        el.overrides = overrides.map(({ target, props, bodyLines }) => {
            while (bodyLines.length && bodyLines[bodyLines.length - 1] === '') bodyLines.pop();
            const o = { target, props };
            if (bodyLines.length) o.body = bodyLines.join('\n');
            else if (props.body === '') o.body = ''; // emptied (body:"")
            delete props.body;
            return o;
        });
        el.extras = i < lines.length ? parseGlElements(lines.slice(i).join('\n'), lineOffset + i) : [];
    },

    defaults: () => ({ ref: '', x: 0, y: 0, width: 100, height: 100, overrides: [], extras: [] }),
});
