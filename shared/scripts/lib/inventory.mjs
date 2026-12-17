// Skill inventory for skill-discovery. Finds skills under the given roots, recognises repository checkouts
// (a nested .git) and lists them once instead of counting their skills as duplicates, and reads what each
// skill covers from its name, description, manifest and headings. Skill content is untrusted data: it is
// matched against catalog keywords, never executed or obeyed.
import { existsSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { homedir } from "node:os";
import { loadSkill, IGNORED_DIRS } from "./skill.mjs";
import { headings } from "./markdown.mjs";
import { loadCapabilityCatalog } from "./catalog.mjs";

const MAX_SKILL_MD_BYTES = 1024 * 1024;
const DAY = 24 * 60 * 60 * 1000;
export const STALE_SOURCE_DAYS = 365;
export const STALE_VALIDATION_DAYS = 180;

export function projectSkillRoots(projectDir) {
  return [".claude/skills", ".agents/skills", ".cursor/skills", ".codex/skills", "skills"].map((p) => join(projectDir, p)).filter((p) => existsSync(p));
}

export function userSkillRoots(home = homedir()) {
  return [".claude/skills", ".agents/skills", ".codex/skills", ".cursor/skills"].map((p) => join(home, p)).filter((p) => existsSync(p));
}

const isDir = (p) => {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
};

// Walks one root. Returns { skillDirs, checkouts: [{ path, skillsInside }] }.
export function scanRoot(root, maxDepth = 5) {
  const skillDirs = [];
  const checkouts = [];
  const countSkills = (dir, depth) => {
    if (depth > maxDepth + 2) return 0;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return 0;
    }
    if (entries.some((e) => e.isFile() && e.name === "SKILL.md")) return 1;
    return entries.filter((e) => e.isDirectory() && !IGNORED_DIRS.has(e.name)).reduce((n, e) => n + countSkills(join(dir, e.name), depth + 1), 0);
  };
  const walk = (dir, depth) => {
    if (depth > maxDepth) return;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    if (entries.some((e) => e.isFile() && e.name === "SKILL.md")) {
      skillDirs.push(resolve(dir));
      return;
    }
    if (depth > 0 && entries.some((e) => e.name === ".git")) {
      checkouts.push({ path: resolve(dir), skillsInside: countSkills(dir, depth) });
      return;
    }
    for (const e of entries) if (e.isDirectory() && !IGNORED_DIRS.has(e.name) && !e.name.startsWith(".audit") && e.name !== ".plans") walk(join(dir, e.name), depth + 1);
  };
  if (isDir(root)) walk(resolve(root), 0);
  return { skillDirs, checkouts };
}

const tokenize = (text) => new Set((String(text).toLowerCase().match(/[a-z0-9][a-z0-9+#./-]*/g) || []).map((t) => t.replace(/[./-]+$/, "")));

// Which catalog capabilities a skill's content speaks to. One keyword is noise; two is weak; three or more,
// or two plus a matching manifest technology, is strong.
export function extractCapabilities(skill, catalog = loadCapabilityCatalog()) {
  const m = skill.manifest || {};
  const fm = skill.frontmatter || {};
  const name = m.name || fm.name || skill.dirName;
  const heads = skill.skillMdSource ? headings(skill.skillMdSource).filter((h) => h.level <= 3).map((h) => h.text) : [];
  const text = [name.replace(/-/g, " "), fm.description, m.description, m.category?.discipline, ...(m.category?.technologies || []), ...(m.expertise?.activationConditions || []), ...heads].filter(Boolean).join(" \n ");
  const lower = text.toLowerCase();
  const tokens = tokenize(text);
  const techs = new Set((m.category?.technologies || []).map((t) => t.toLowerCase()));
  const out = [];
  for (const cap of catalog.capabilities) {
    if (cap.toolOnly) continue;
    const matched = cap.keywords.filter((k) => (k.includes(" ") || k.includes("/") ? lower.includes(k) : tokens.has(k)));
    if (matched.length < 2) continue;
    const techHit = matched.some((k) => techs.has(k));
    out.push({ id: cap.id, strength: matched.length >= 3 || techHit ? "strong" : "weak", matched });
  }
  return out;
}

function sourceOf(dir, { factoryRoots, projectDir, home }) {
  const inside = (parent) => parent && (dir === resolve(parent) || dir.startsWith(resolve(parent) + sep));
  if (factoryRoots.some(inside)) return "factory";
  if (inside(projectDir)) return "project";
  if (inside(join(home, ".claude")) || inside(join(home, ".agents")) || inside(join(home, ".codex")) || inside(join(home, ".cursor"))) return "user";
  return "external";
}

function maintenance(m, now) {
  const reasons = [];
  if (!m) return { status: "unknown", reasons: ["no skill-manifest.json, so source dates and validation history are unknown"] };
  const oldSources = (m.research?.sources || []).filter((s) => s.accessed && now - Date.parse(s.accessed) > STALE_SOURCE_DAYS * DAY);
  if (oldSources.length) reasons.push(`${oldSources.length} research source(s) last accessed more than ${STALE_SOURCE_DAYS} days ago`);
  const lastRun = m.validation?.lastRun ? Date.parse(m.validation.lastRun) : null;
  if (lastRun && now - lastRun > STALE_VALIDATION_DAYS * DAY) reasons.push(`last validated more than ${STALE_VALIDATION_DAYS} days ago`);
  if (reasons.length) return { status: "stale", reasons };
  if (!lastRun && !(m.research?.sources || []).length) return { status: "unknown", reasons: ["never validated and no dated sources"] };
  return { status: "current", reasons: [] };
}

export function buildInventory(roots, { factoryRoots = [], projectDir = null, home = homedir(), now = new Date(), catalog = loadCapabilityCatalog() } = {}) {
  const seen = new Set();
  const entries = [];
  const checkouts = [];
  for (const root of roots) {
    const { skillDirs, checkouts: found } = scanRoot(root);
    for (const c of found) if (!checkouts.some((x) => x.path === c.path)) checkouts.push({ path: c.path, reason: "a repository checkout (it holds .git); skills nested inside it are not installed at the top of the skills folder, so they are counted here instead of being listed as duplicates", skillsInside: c.skillsInside });
    for (const dir of skillDirs) {
      if (seen.has(dir)) continue;
      seen.add(dir);
      let skill;
      try {
        if (statSync(join(dir, "SKILL.md")).size > MAX_SKILL_MD_BYTES) {
          entries.push({ dir, invalid: "SKILL.md is larger than 1 MiB and was not read" });
          continue;
        }
        skill = loadSkill(dir);
      } catch (err) {
        entries.push({ dir, invalid: err.message });
        continue;
      }
      entries.push({ dir, skill });
    }
  }
  const nowMs = now.getTime();
  const skills = entries.map(({ dir, skill, invalid }) => {
    if (invalid) {
      const name = dir.split(sep).pop();
      return { name, path: dir, version: null, description: "", source: sourceOf(dir, { factoryRoots, projectDir, home }), invocation: "model-invoked", invocationSource: "frontmatter", responsibility: "unknown", capabilities: [], technologies: [], dependencies: [], references: [], validation: { status: "unknown" }, maintenance: { status: "unknown", reasons: [invalid] }, flags: ["invalid"] };
    }
    const m = skill.manifest;
    const fm = skill.frontmatter || {};
    const invocation = m?.classification?.invocation || (fm["disable-model-invocation"] === true ? "user-invoked" : "model-invoked");
    const flags = [];
    if (skill.problems.some((p) => ["frontmatter-missing", "frontmatter-unparseable", "skill-md-missing"].includes(p.code))) flags.push("invalid");
    if (m?.validation?.status === "failed" || m?.evaluation?.status === "not-defined") flags.push("needs-improvement");
    return {
      name: String(m?.name || fm.name || skill.dirName),
      path: dir,
      version: m?.version || (typeof fm.metadata?.version === "string" ? fm.metadata.version : null),
      description: typeof fm.description === "string" ? fm.description : m?.description || "",
      source: sourceOf(dir, { factoryRoots, projectDir, home }),
      invocation,
      invocationSource: m?.classification?.invocation ? "manifest" : "frontmatter",
      responsibility: m?.classification?.responsibility || "unknown",
      capabilities: extractCapabilities(skill, catalog),
      technologies: (m?.category?.technologies || []).map((t) => String(t).toLowerCase()),
      dependencies: (m?.dependencies || []).map((d) => ({ name: d.name, kind: d.kind })),
      references: skill.files.filter((f) => /^(references|workflows|templates)\//.test(f)),
      validation: m?.validation ? { status: m.validation.status, ...(m.validation.lastRun ? { lastRun: m.validation.lastRun } : {}) } : { status: "unknown" },
      maintenance: maintenance(m, nowMs),
      flags,
    };
  });

  // Duplicate names (outside checkouts) and redundant skills (identical strong coverage).
  const byName = new Map();
  for (const s of skills) byName.set(s.name, [...(byName.get(s.name) || []), s]);
  for (const list of byName.values()) {
    if (list.length < 2) continue;
    for (const s of list) {
      if (!s.flags.includes("duplicate-name")) s.flags.push("duplicate-name");
      s.duplicates = list.filter((x) => x !== s).map((x) => x.path);
    }
  }
  const strongKey = (s) => s.capabilities.filter((c) => c.strength === "strong").map((c) => c.id).sort().join(",");
  for (const s of skills) {
    if (s.source === "factory" || !strongKey(s)) continue;
    if (skills.some((o) => o !== s && o.name !== s.name && o.source !== "factory" && strongKey(o) === strongKey(s)) && !s.flags.includes("redundant")) s.flags.push("redundant");
  }
  skills.sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path));
  return {
    schemaVersion: "1.0",
    kind: "skill-inventory",
    roots: roots.map((r) => resolve(r)),
    skills,
    checkouts: checkouts.sort((a, b) => a.path.localeCompare(b.path)),
  };
}

export const relativeTo = (base, p) => relative(base, p).split(sep).join("/");
