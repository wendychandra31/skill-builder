import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, join, relative, resolve, sep, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseYaml, splitFrontmatter, YamlError } from "./yaml-lite.mjs";

// The skill (or shared/) folder this synced copy lives in: <root>/scripts/lib/skill.mjs.
export const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const SCHEMA_DIR = join(SKILL_ROOT, "schemas");
export const IGNORED_FILES = new Set([".DS_Store", "Thumbs.db", "desktop.ini"]);
export const IGNORED_DIRS = new Set([".git", "node_modules", "__pycache__"]);

export function toPosix(p) {
  return p.split(sep).join("/");
}

export function listFiles(dir) {
  const out = [];
  const walk = (d) => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) walk(join(d, entry.name));
      } else if (!IGNORED_FILES.has(entry.name)) {
        out.push(toPosix(relative(dir, join(d, entry.name))));
      }
    }
  };
  walk(dir);
  return out.sort();
}

export function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

export function loadSchema(name) {
  return readJson(join(SCHEMA_DIR, name));
}

let registryCache;
export function schemaRegistry() {
  if (!registryCache) {
    registryCache = {};
    for (const f of readdirSync(SCHEMA_DIR)) if (f.endsWith(".schema.json")) registryCache[f] = readJson(join(SCHEMA_DIR, f));
  }
  return registryCache;
}

// Validates a value against one of the bundled schemas; returns [{path, message}].
export async function validateAgainst(schemaName, value) {
  const { validate } = await import("./json-schema.mjs");
  const registry = schemaRegistry();
  const schema = registry[schemaName];
  if (!schema) throw new Error(`unknown schema ${schemaName}`);
  return validate(schema, value, schema, "$", registry);
}

// Loads everything the checks need about one skill directory. Parse problems are recorded, not thrown.
export function loadSkill(dirArg) {
  const dir = resolve(dirArg);
  const skill = { dir, dirName: basename(dir), problems: [], files: [], frontmatter: null, body: "", bodyStartLine: 1 };
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    skill.problems.push({ code: "skill-dir-missing", message: `not a directory: ${dir}` });
    return skill;
  }
  skill.files = listFiles(dir);
  const skillMdPath = join(dir, "SKILL.md");
  skill.skillMdPath = skillMdPath;
  if (!existsSync(skillMdPath)) {
    skill.problems.push({ code: "skill-md-missing", message: "SKILL.md not found (the filename is case-sensitive)" });
  } else {
    skill.skillMdSource = readFileSync(skillMdPath, "utf8");
    const split = splitFrontmatter(skill.skillMdSource);
    skill.body = split.body;
    skill.bodyStartLine = split.bodyStartLine;
    if (!split.found) {
      skill.problems.push({
        code: "frontmatter-missing",
        message: split.unterminated ? "frontmatter opened on line 1 but never closed with ---" : "SKILL.md must start with a --- frontmatter block on line 1",
      });
    } else {
      try {
        const fm = parseYaml(split.yaml);
        if (fm === null || typeof fm !== "object" || Array.isArray(fm)) throw new YamlError("frontmatter must be a mapping");
        skill.frontmatter = fm;
      } catch (err) {
        skill.problems.push({ code: "frontmatter-unparseable", message: err.message, line: err.line ? err.line + 1 : undefined });
      }
    }
  }
  const manifestPath = join(dir, "skill-manifest.json");
  if (existsSync(manifestPath)) {
    try {
      skill.manifest = readJson(manifestPath);
    } catch (err) {
      skill.problems.push({ code: "manifest-unparseable", message: `skill-manifest.json: ${err.message}` });
    }
  }
  const openaiPath = join(dir, "agents", "openai.yaml");
  if (existsSync(openaiPath)) {
    try {
      skill.openai = parseYaml(readFileSync(openaiPath, "utf8"));
    } catch (err) {
      skill.problems.push({ code: "openai-yaml-unparseable", message: `agents/openai.yaml: ${err.message}` });
    }
  }
  return skill;
}

export function readSkillText(skill, relPath) {
  return readFileSync(join(skill.dir, relPath), "utf8");
}

export function markdownFiles(skill) {
  return skill.files.filter((f) => f.endsWith(".md") || f.endsWith(".md.template"));
}

// Finds skill directories (folders holding SKILL.md) under the given roots, up to a fixed depth.
export function findSkillDirs(roots, maxDepth = 4) {
  const found = [];
  const seen = new Set();
  const walk = (d, depth) => {
    if (depth > maxDepth || !existsSync(d)) return;
    let entries;
    try {
      entries = readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    if (entries.some((e) => e.isFile() && e.name === "SKILL.md")) {
      const real = resolve(d);
      if (!seen.has(real)) {
        seen.add(real);
        found.push(real);
      }
      return;
    }
    for (const e of entries) if (e.isDirectory() && !IGNORED_DIRS.has(e.name) && !e.name.startsWith(".audit")) walk(join(d, e.name), depth + 1);
  };
  for (const root of roots) walk(resolve(root), 0);
  return found;
}
