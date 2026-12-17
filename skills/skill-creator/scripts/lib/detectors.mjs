// Detector catalog loading and package-manifest parsing for project-analyzer. Everything here is pure text
// processing: manifests are parsed, never executed, and no package manager is called.
import { basename, join } from "node:path";
import { readJson, SCHEMA_DIR } from "./skill.mjs";
import { loadCapabilityCatalog } from "./catalog.mjs";

const KINDS = new Set(["language-runtime", "framework", "library", "database", "cache", "message-broker", "infrastructure", "container", "orchestration", "ci-cd", "test-framework", "build-tool", "cloud", "ai", "auth", "payments", "quality-tool", "api-spec"]);
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function compileDetector(d, capabilityIds, source) {
  const where = `${source}: detector ${d.id ?? "(no id)"}`;
  if (!ID.test(d.id || "")) throw new Error(`${where}: id must be kebab-case`);
  if (typeof d.name !== "string" || !d.name) throw new Error(`${where}: name is required`);
  if (!KINDS.has(d.kind)) throw new Error(`${where}: unknown kind ${d.kind}`);
  if (!Array.isArray(d.capabilities)) throw new Error(`${where}: capabilities must be an array`);
  for (const c of d.capabilities) if (!capabilityIds.has(c)) throw new Error(`${where}: unknown capability ${c}`);
  const compile = (pattern, flags = "") => {
    try {
      return new RegExp(pattern, flags);
    } catch (err) {
      throw new Error(`${where}: invalid pattern ${pattern}: ${err.message}`);
    }
  };
  return {
    ...d,
    importRes: (d.imports || []).map((i) => ({ ext: new Set(i.ext), re: compile(i.pattern, `m${i.flags || ""}`) })),
    fileRes: (d.files || []).map((f) => ({ path: compile(f.path), content: f.content ? compile(f.content, "m") : null })),
    declaredMatchers: (d.declared || []).map((decl) => ({ ecosystem: decl.ecosystem, names: decl.names.map((n) => n.toLowerCase()) })),
  };
}

export function loadDetectorCatalog(extraPaths = []) {
  const base = readJson(join(SCHEMA_DIR, "detector-catalog.json"));
  const capabilityIds = new Set(loadCapabilityCatalog().byId.keys());
  const detectors = base.detectors.map((d) => compileDetector(d, capabilityIds, "detector-catalog.json"));
  const ids = new Set(detectors.map((d) => d.id));
  for (const p of extraPaths) {
    const extra = readJson(p);
    if (!Array.isArray(extra.detectors)) throw new Error(`${p}: expected { "detectors": [...] }`);
    for (const d of extra.detectors) {
      const c = compileDetector(d, capabilityIds, basename(p));
      if (ids.has(c.id)) throw new Error(`${basename(p)}: detector id ${c.id} already exists`);
      ids.add(c.id);
      detectors.push(c);
    }
  }
  return {
    version: base.version,
    languages: base.languages,
    knownText: new Set(base.knownTextExtensions),
    binary: new Set(base.binaryExtensions),
    detectors,
  };
}

// Does a declared dependency name match one of a detector's names ("prefix*" globs allowed)?
function nameMatches(pattern, name) {
  return pattern.endsWith("*") ? name.startsWith(pattern.slice(0, -1)) : name === pattern;
}

export function declaredMatch(detector, ecosystem, name) {
  const lower = name.toLowerCase();
  const short = lower.includes(":") ? lower.split(":").pop() : lower;
  return detector.declaredMatchers.some((m) => m.ecosystem === ecosystem && m.names.some((p) => nameMatches(p, lower) || nameMatches(p, short)));
}

// ---- Manifest parsing ------------------------------------------------------------------------------------------

export const MANIFEST_NAMES = new Map([
  ["package.json", "npm"],
  ["pom.xml", "maven"],
  ["build.gradle", "maven"],
  ["build.gradle.kts", "maven"],
  ["requirements.txt", "pypi"],
  ["requirements-dev.txt", "pypi"],
  ["pyproject.toml", "pypi"],
  ["Pipfile", "pypi"],
  ["go.mod", "go"],
  ["Cargo.toml", "cargo"],
  ["composer.json", "composer"],
  ["Gemfile", "rubygems"],
]);

export function manifestEcosystem(rel) {
  const name = basename(rel);
  if (MANIFEST_NAMES.has(name)) return MANIFEST_NAMES.get(name);
  if (name.endsWith(".csproj")) return "nuget";
  return null;
}

function lineOf(text, index) {
  return text.slice(0, Math.max(0, index)).split("\n").length;
}

function findLine(text, needle) {
  const i = text.indexOf(needle);
  return i < 0 ? undefined : lineOf(text, i);
}

// Splits TOML text into [table] sections ("" for keys before the first header).
function tomlTables(text) {
  const out = [];
  let table = "";
  let start = 0;
  for (const m of text.matchAll(/^\[([^\]\n]+)\]\s*$/gm)) {
    out.push({ table, body: text.slice(start, m.index) });
    table = m[1].trim();
    start = m.index + m[0].length;
  }
  out.push({ table, body: text.slice(start) });
  return out;
}

// Returns the text of the TOML array whose "[" is at index open, honouring nested brackets and quoted strings.
function tomlArray(text, open) {
  let depth = 0;
  let quote = null;
  for (let i = open; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === "\\") i++;
      else if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "[") depth++;
    else if (ch === "]" && --depth === 0) return text.slice(open + 1, i);
  }
  return text.slice(open + 1);
}

// Returns { ecosystem, deps: [{ name, line }], workspaces: [], error? }.
export function parseManifest(rel, text) {
  const ecosystem = manifestEcosystem(rel);
  const name = basename(rel);
  const deps = [];
  const add = (dep, needle = dep) => {
    if (dep && !deps.some((d) => d.name === dep)) deps.push({ name: dep, line: findLine(text, needle) });
  };
  let workspaces = [];
  try {
    if (ecosystem === "npm" || ecosystem === "composer") {
      const json = JSON.parse(text);
      const sections = ecosystem === "npm" ? ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"] : ["require", "require-dev"];
      for (const s of sections) for (const dep of Object.keys(json[s] || {})) add(dep, `"${dep}"`);
      if (ecosystem === "npm") {
        const ws = Array.isArray(json.workspaces) ? json.workspaces : json.workspaces?.packages;
        if (Array.isArray(ws)) workspaces = ws.filter((w) => typeof w === "string");
      }
    } else if (name === "pom.xml") {
      for (const m of text.matchAll(/<(dependency|parent|plugin)>([\s\S]*?)<\/\1>/g)) {
        const group = m[2].match(/<groupId>\s*([^<\s]+)\s*<\/groupId>/)?.[1];
        const artifact = m[2].match(/<artifactId>\s*([^<\s]+)\s*<\/artifactId>/)?.[1];
        if (artifact) add(group ? `${group}:${artifact}` : artifact, `<artifactId>${artifact}</artifactId>`);
      }
    } else if (name.startsWith("build.gradle")) {
      const re = /\b(?:implementation|api|compileOnly|runtimeOnly|testImplementation|testRuntimeOnly|annotationProcessor|developmentOnly|kapt)\s*\(?\s*["']([\w.-]+):([\w.-]+)(?::[^"']*)?["']/g;
      for (const m of text.matchAll(re)) add(`${m[1]}:${m[2]}`, m[0]);
      if (/id\s*\(?\s*["']org\.springframework\.boot["']/.test(text)) add("org.springframework.boot:spring-boot-starter", "org.springframework.boot");
    } else if (name.startsWith("requirements")) {
      for (const line of text.split(/\r?\n/)) {
        const m = line.match(/^\s*([A-Za-z0-9][A-Za-z0-9._-]*)/);
        if (m && !line.trim().startsWith("-")) add(m[1].toLowerCase(), m[1]);
      }
    } else if (name === "pyproject.toml" || name === "Pipfile") {
      for (const { table, body } of tomlTables(text)) {
        const arrayKeys = table === "project" ? ["dependencies"] : ["project.optional-dependencies", "dependency-groups"].includes(table) ? null : [];
        if (arrayKeys === null || arrayKeys.length) {
          for (const m of body.matchAll(/^\s*([A-Za-z0-9_.-]+)\s*=\s*\[/gm)) {
            if (arrayKeys && !arrayKeys.includes(m[1])) continue;
            for (const q of tomlArray(body, m.index + m[0].length - 1).matchAll(/["']([A-Za-z0-9][A-Za-z0-9._-]*)/g)) add(q[1].toLowerCase(), q[1]);
          }
        }
        if (/^tool\.poetry(\.group\.[\w-]+)?\.(dev-)?dependencies$|^(dev-)?packages$/.test(table)) {
          for (const k of body.matchAll(/^\s*([A-Za-z0-9][A-Za-z0-9._-]*)\s*=/gm)) if (k[1].toLowerCase() !== "python") add(k[1].toLowerCase(), k[1]);
        }
      }
    } else if (name === "go.mod") {
      for (const block of text.matchAll(/^require\s*\(([\s\S]*?)\)/gm)) for (const l of block[1].matchAll(/^\s*([^\s/]+\/[^\s]+)\s+v/gm)) add(l[1]);
      for (const l of text.matchAll(/^require\s+([^\s(]+)\s+v/gm)) add(l[1]);
    } else if (name === "Cargo.toml") {
      for (const table of text.matchAll(/^\[(?:dev-|build-)?dependencies\]([\s\S]*?)(?=^\[|(?![\s\S]))/gm)) {
        for (const k of table[1].matchAll(/^\s*([A-Za-z0-9_-]+)\s*=/gm)) add(k[1]);
      }
    } else if (name === "Gemfile") {
      for (const m of text.matchAll(/^\s*gem\s+['"]([^'"]+)['"]/gm)) add(m[1]);
    } else if (ecosystem === "nuget") {
      for (const m of text.matchAll(/<PackageReference\s+Include="([^"]+)"/g)) add(m[1]);
    }
  } catch (err) {
    return { ecosystem, deps, workspaces, error: `could not parse ${rel}: ${err.message}` };
  }
  return { ecosystem, deps, workspaces };
}
