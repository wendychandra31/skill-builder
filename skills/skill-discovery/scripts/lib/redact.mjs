// Removes secret-like values from text before it is stored in a report, log or evaluation result.
// Pattern-based: it reuses the skill secret patterns and adds key=value assignments whose key names a secret.
import { SECRET_PATTERNS } from "./security.mjs";

export const REDACTED = "<REDACTED>";
const GLOBAL_PATTERNS = SECRET_PATTERNS.map(([kind, re]) => [kind, new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`)]);
// KEY=value, KEY: value, "key": "value" where KEY names a secret. ${VAR} and <PLACEHOLDER> values are left alone.
const SECRET_KEY = String.raw`[A-Za-z0-9_.-]*(?:secret|token|passw(?:or)?d|pwd|api[_-]?key|private[_-]?key|access[_-]?key|client[_-]?secret|credential)[A-Za-z0-9_.-]*`;
const ASSIGNMENT = new RegExp(String.raw`(["']?${SECRET_KEY}["']?\s*[:=]\s*)(["']?)(?!\$\{|<|\{\{)([^\s"'#,;]{4,})\2`, "gi");

// Returns { text, count } where count is the number of values replaced.
export function redact(text) {
  let count = 0;
  // Assignments first, so the key stays readable ("token: <REDACTED>"); then bare credential shapes.
  let out = String(text).replace(ASSIGNMENT, (match, prefix, quote) => {
    count++;
    return `${prefix}${quote}${REDACTED}${quote}`;
  });
  for (const [, re] of GLOBAL_PATTERNS) {
    out = out.replace(re, (match) => {
      if (match.includes(REDACTED)) return match;
      count++;
      return REDACTED;
    });
  }
  return { text: out, count };
}

// Line numbers (1-based) of lines that hold a secret-like value, without returning the values.
export function secretLines(text) {
  const lines = [];
  String(text).split(/\r?\n/).forEach((line, i) => {
    if (redact(line).count > 0) lines.push(i + 1);
  });
  return lines;
}
