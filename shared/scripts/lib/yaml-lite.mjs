// Strict parser for the YAML subset used by SKILL.md frontmatter and agents/openai.yaml.
// Anything outside the subset is a parse error, never a silent guess.

export class YamlError extends Error {
  constructor(message, line) {
    super(line ? `line ${line}: ${message}` : message);
    this.line = line;
  }
}

const UNSUPPORTED = [
  [/(^\s*-|:)\s+&[A-Za-z0-9_-]+/, "anchors (&) are not supported"],
  [/(^\s*-|:)\s+\*[A-Za-z0-9_-]+\s*$/, "aliases (*) are not supported"],
  [/(^\s*-|:)\s+![A-Za-z!]/, "tags (!) are not supported"],
];

function stripComment(text) {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "'" && !inDouble) inSingle = !inSingle;
    else if (c === '"' && !inSingle && text[i - 1] !== "\\") inDouble = !inDouble;
    else if (c === "#" && !inSingle && !inDouble && (i === 0 || /\s/.test(text[i - 1]))) {
      return text.slice(0, i).trimEnd();
    }
  }
  return text;
}

function parseScalar(raw, line) {
  const v = raw.trim();
  if (v === "" || v === "~" || v === "null") return null;
  if (v.startsWith('"')) {
    if (!v.endsWith('"') || v.length < 2) throw new YamlError("unterminated double-quoted string", line);
    try {
      return JSON.parse(v);
    } catch {
      throw new YamlError("invalid double-quoted string", line);
    }
  }
  if (v.startsWith("'")) {
    if (!v.endsWith("'") || v.length < 2) throw new YamlError("unterminated single-quoted string", line);
    return v.slice(1, -1).replace(/''/g, "'");
  }
  if (v.startsWith("[")) {
    if (!v.endsWith("]")) throw new YamlError("unterminated flow sequence", line);
    const inner = v.slice(1, -1).trim();
    if (inner === "") return [];
    return inner.split(",").map((part) => {
      const p = part.trim();
      if (/[[\]{}]/.test(p)) throw new YamlError("nested flow collections are not supported", line);
      return parseScalar(p, line);
    });
  }
  if (v.startsWith("{")) {
    if (v === "{}") return {};
    throw new YamlError("flow mappings are not supported; use block style", line);
  }
  if (/^(true|false)$/.test(v)) return v === "true";
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  if (/:\s/.test(v) || v.endsWith(":")) {
    throw new YamlError(`plain value contains ": " and is ambiguous; quote it: ${v}`, line);
  }
  if (/^[@`%|>]/.test(v)) throw new YamlError(`plain value starts with a reserved character; quote it: ${v}`, line);
  return v;
}

function tokenize(text) {
  const lines = text.split(/\r?\n/);
  const out = [];
  lines.forEach((rawLine, idx) => {
    const lineNo = idx + 1;
    if (/^\t| \t/.test(rawLine.match(/^\s*/)[0])) throw new YamlError("tab indentation is not allowed", lineNo);
    if (rawLine.trim() === "" || rawLine.trim().startsWith("#")) {
      out.push({ blank: true, raw: rawLine, lineNo });
      return;
    }
    if (rawLine.startsWith("---") || rawLine.startsWith("...")) {
      throw new YamlError("multiple documents are not supported", lineNo);
    }
    for (const [re, msg] of UNSUPPORTED) if (re.test(rawLine)) throw new YamlError(msg, lineNo);
    const indent = rawLine.match(/^ */)[0].length;
    out.push({ indent, text: rawLine.slice(indent), raw: rawLine, lineNo });
  });
  return out;
}

export function parseYaml(text) {
  const tokens = tokenize(text);
  let pos = 0;

  const peek = () => {
    while (pos < tokens.length && tokens[pos].blank) pos++;
    return tokens[pos];
  };

  function blockScalar(style, parentIndent, lineNo) {
    const collected = [];
    let blockIndent = null;
    while (pos < tokens.length) {
      const t = tokens[pos];
      if (t.blank) {
        collected.push("");
        pos++;
        continue;
      }
      if (t.indent <= parentIndent) break;
      if (blockIndent === null) blockIndent = t.indent;
      if (t.indent < blockIndent) throw new YamlError("inconsistent block scalar indentation", t.lineNo);
      collected.push(t.raw.slice(blockIndent));
      pos++;
    }
    while (collected.length && collected[collected.length - 1] === "") collected.pop();
    if (blockIndent === null) throw new YamlError("empty block scalar", lineNo);
    if (style.startsWith("|")) return collected.join("\n");
    return collected
      .join("\n")
      .replace(/([^\n])\n(?=[^\n])/g, "$1 ")
      .replace(/\n\n/g, "\n");
  }

  function parseValueAfterKey(rest, indent, lineNo) {
    const value = stripComment(rest).trim();
    if (value === "|" || value === ">" || value === "|-" || value === ">-") return blockScalar(value, indent, lineNo);
    if (value !== "") return parseScalar(value, lineNo);
    const next = peek();
    if (!next || next.indent <= indent) {
      if (next && next.indent === indent && next.text.startsWith("- ")) return parseSequence(indent);
      return null;
    }
    return next.text.startsWith("- ") || next.text === "-" ? parseSequence(next.indent) : parseMapping(next.indent);
  }

  function parseMapping(indent) {
    const result = {};
    while (true) {
      const t = peek();
      if (!t || t.indent < indent) break;
      if (t.indent > indent) throw new YamlError("unexpected indentation", t.lineNo);
      if (t.text.startsWith("- ")) break;
      const m = t.text.match(/^([A-Za-z0-9_.\-]+|"[^"]+"|'[^']+'):(\s+|$)(.*)$/);
      if (!m) throw new YamlError(`expected "key: value", got: ${t.text}`, t.lineNo);
      const key = m[1].replace(/^["']|["']$/g, "");
      if (Object.prototype.hasOwnProperty.call(result, key)) throw new YamlError(`duplicate key "${key}"`, t.lineNo);
      pos++;
      result[key] = parseValueAfterKey(m[3], indent, t.lineNo);
    }
    return result;
  }

  function parseSequence(indent) {
    const result = [];
    while (true) {
      const t = peek();
      if (!t || t.indent < indent || !(t.text.startsWith("- ") || t.text === "-")) break;
      if (t.indent > indent) throw new YamlError("unexpected indentation in sequence", t.lineNo);
      const rest = t.text === "-" ? "" : t.text.slice(2);
      const mapStart = rest.match(/^([A-Za-z0-9_.\-]+):(\s+|$)(.*)$/);
      if (mapStart) {
        // A sequence item that is a mapping: re-read it as a mapping indented past the dash.
        const itemIndent = indent + 2;
        tokens[pos] = { ...t, indent: itemIndent, text: rest };
        result.push(parseMapping(itemIndent));
      } else {
        pos++;
        if (stripComment(rest).trim() === "") {
          const next = peek();
          result.push(next && next.indent > indent ? parseValueAfterKey("", indent, t.lineNo) : null);
        } else {
          result.push(parseScalar(stripComment(rest), t.lineNo));
        }
      }
    }
    return result;
  }

  const first = peek();
  if (!first) return {};
  if (first.indent !== 0) throw new YamlError("top level must not be indented", first.lineNo);
  const doc = first.text.startsWith("- ") ? parseSequence(0) : parseMapping(0);
  const rest = peek();
  if (rest) throw new YamlError(`could not parse: ${rest.text}`, rest.lineNo);
  return doc;
}

// Splits a markdown file into its frontmatter source and body. Frontmatter must open on line 1.
export function splitFrontmatter(source) {
  const text = source.replace(/^﻿/, "");
  if (!/^---\r?\n/.test(text)) return { found: false, body: text, bodyStartLine: 1 };
  const lines = text.split(/\r?\n/);
  for (let i = 1; i < lines.length; i++) {
    if (lines[i] === "---") {
      return {
        found: true,
        yaml: lines.slice(1, i).join("\n"),
        body: lines.slice(i + 1).join("\n"),
        bodyStartLine: i + 2,
      };
    }
  }
  return { found: false, unterminated: true, body: text, bodyStartLine: 1 };
}
