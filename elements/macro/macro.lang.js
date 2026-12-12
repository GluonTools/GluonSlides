// ============================================================
// elements/macro/macro.lang.js — A macro instance in the language: the
// macro's name in the directive, overrides then extra elements in its
// body. No state, no DOM (core/macros.js finds the definitions).
//
//   .macro.card id:20 x:100 y:100 width:900 height:600
//   	::title                 overrides come first, one per element,
//   		Results             addressed by the element's name
//   	::frame bg:#fee2e2
//   	.text x:10 ...  then extra elements (this instance only)
// ============================================================

import { registerElementLang, BOX } from '../../core/gl/elements.js';
import {
    formatGlParams, parseGlParams, indentGlBody, unindentGlBodyLine,
    serializeGlElements, parseGlElements, indentGlBlock,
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
    directive: (el) => `macro.${el.ref}`,

    serializeBody(el) {
        const lines = [];
        for (const o of el.overrides || []) {
            let params = formatGlParams(o.props || {});
            // a text emptied in this instance: body:"" (no body lines would mean "not overridden")
            if (o.body === '') params = `${params ? params + ' ' : ''}body:""`;
            lines.push(`::${o.target}${params ? ' ' + params : ''}`);
            if (o.body !== undefined && o.body !== '') lines.push(indentGlBody(o.body));
        }
        lines.push(...serializeGlElements(el.extras || []));
        return lines.length ? indentGlBlock(lines) : null;
    },

    parseBody(text, el, { lineOffset = 0 } = {}) {
        const lines = String(text).split('\n');
        const overrides = [];
        let current = null;
        let i = 0;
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
            throw new Error(`Line ${lineOffset + i + 1}: expected ::name or an element inside .macro.${el.ref}`);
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
