// Markdown helpers: links, headings, fenced-code masking, evaluation scenario parsing.

// Replaces fenced code blocks with blank lines so line numbers survive but code is not read as prose or links.
export function maskCode(text) {
  const lines = text.split(/\r?\n/);
  let fence = null;
  return lines
    .map((line) => {
      const m = line.match(/^\s*(```+|~~~+)/);
      if (fence) {
        if (m && m[1][0] === fence[0] && m[1].length >= fence.length) fence = null;
        return "";
      }
      if (m) {
        fence = m[1];
        return "";
      }
      return line;
    })
    .join("\n");
}

export function stripInlineCode(line) {
  return line.replace(/`[^`]*`/g, (m) => " ".repeat(m.length));
}

export function headingSlug(text) {
  return text
    .trim()
    .toLowerCase()
    .replace(/[`*_~]/g, "")
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .replace(/\s/g, "-");
}

export function headings(text) {
  const out = [];
  const counts = new Map();
  maskCode(text)
    .split("\n")
    .forEach((line, i) => {
      const m = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/);
      if (!m) return;
      const base = headingSlug(m[2]);
      const n = counts.get(base) || 0;
      counts.set(base, n + 1);
      out.push({ level: m[1].length, text: m[2], slug: n ? `${base}-${n}` : base, line: i + 1 });
    });
  return out;
}

// Markdown links [text](target) outside code, with line numbers.
export function links(text) {
  const out = [];
  maskCode(text)
    .split("\n")
    .forEach((line, i) => {
      const clean = stripInlineCode(line);
      const re = /!?\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g;
      let m;
      while ((m = re.exec(clean))) out.push({ text: m[1], target: m[2], line: i + 1 });
    });
  return out;
}

export function isExternal(target) {
  return /^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("//");
}

// Parses "## Scenario ..." sections and their "**Field:**" or "Field:" entries.
export const SCENARIO_FIELDS = ["Input prompt", "Expected behavior", "Failure conditions", "Pass criteria", "Evaluation notes"];

export function parseScenarios(text) {
  const masked = text.split(/\r?\n/);
  const scenarios = [];
  let current = null;
  masked.forEach((line, i) => {
    const h = line.match(/^##\s+(Scenario\b.*)$/i);
    if (h) {
      current = { title: h[1].trim(), line: i + 1, fields: {}, type: null };
      scenarios.push(current);
      return;
    }
    if (/^#{1,2}\s/.test(line)) current = null;
    if (!current) return;
    const f = line.match(/^\s*(?:[-*]\s*)?\*{0,2}([A-Za-z ]+?):\*{0,2}\s*(.*)$/);
    if (f) {
      const name = f[1].trim();
      const canonical = SCENARIO_FIELDS.find((s) => s.toLowerCase() === name.toLowerCase());
      if (canonical) current.fields[canonical] = { line: i + 1, value: f[2].trim() };
      else if (name.toLowerCase() === "type") current.type = f[2].trim().toLowerCase();
      current.lastField = canonical || null;
    } else if (current.lastField && line.trim()) {
      current.fields[current.lastField].value += ` ${line.trim()}`;
    }
  });
  return scenarios;
}
