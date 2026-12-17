// Generated skill registry (ADR 0007). Built from skill manifests, the plugin and marketplace manifests and an
// optional validation history; it holds no timestamps of its own and sorts everything, so identical inputs give
// identical bytes. checkRegistry also checks that distribution metadata agrees with the skills.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { loadSkill, validateAgainst } from "./skill.mjs";
import { SHARED_LIB_NAME, SHARED_LIB_VERSION } from "./version.mjs";

export const REGISTRY_FILE = "registry.json";
export const HISTORY_FILE = "registry/validation-history.jsonl";
const SKILL_DIRS = [["skills", "factory"], ["generated/skills", "generated"]];
const HISTORY_KEEP = 5;
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));

function skillDirs(repoRoot) {
  const out = [];
  for (const [rel, origin] of SKILL_DIRS) {
    const base = join(repoRoot, rel);
    if (!existsSync(base)) continue;
    for (const e of readdirSync(base, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (e.isDirectory() && !e.name.startsWith(".") && existsSync(join(base, e.name, "SKILL.md"))) out.push({ rel: `${rel}/${e.name}`, origin });
    }
  }
  return out;
}

function loadHistory(repoRoot) {
  const p = join(repoRoot, HISTORY_FILE);
  if (!existsSync(p)) return new Map();
  const byName = new Map();
  for (const line of readFileSync(p, "utf8").split(/\r?\n/).filter(Boolean)) {
    let e;
    try {
      e = JSON.parse(line);
    } catch {
      continue;
    }
    if (!e.skill || !e.date || !e.status) continue;
    byName.set(e.skill, [...(byName.get(e.skill) || []), e]);
  }
  for (const [k, list] of byName) {
    byName.set(k, list.sort((a, b) => a.date.localeCompare(b.date)).slice(-HISTORY_KEEP).map((e) => ({
      date: e.date,
      ...(e.version ? { version: e.version } : {}),
      status: e.status,
      ...(e.verdict ? { verdict: e.verdict } : {}),
      ...(Number.isInteger(e.errors) ? { errors: e.errors } : {}),
      ...(Number.isInteger(e.warnings) ? { warnings: e.warnings } : {}),
      ...(e.validatorVersion ? { validatorVersion: e.validatorVersion } : {}),
    })));
  }
  return byName;
}

// Returns { registry, problems }.
export function buildRegistry(repoRoot) {
  const problems = [];
  const pluginPath = join(repoRoot, ".claude-plugin", "plugin.json");
  const marketPath = join(repoRoot, ".claude-plugin", "marketplace.json");
  const plugin = existsSync(pluginPath) ? readJson(pluginPath) : null;
  const market = existsSync(marketPath) ? readJson(marketPath) : null;
  const pkg = existsSync(join(repoRoot, "package.json")) ? readJson(join(repoRoot, "package.json")) : {};
  const pluginSkills = new Set((plugin?.skills || []).map((p) => p.replace(/^\.\//, "").replace(/\/$/, "")));
  const history = loadHistory(repoRoot);
  const names = new Map();
  const skills = [];

  for (const { rel, origin } of skillDirs(repoRoot)) {
    const skill = loadSkill(join(repoRoot, rel));
    const m = skill.manifest;
    if (!m) {
      problems.push(`${rel} has no skill-manifest.json, so it cannot be registered`);
      continue;
    }
    names.set(m.name, [...(names.get(m.name) || []), rel]);
    if (m.name !== skill.dirName) problems.push(`${rel}: manifest name "${m.name}" differs from its folder name`);
    const fmVersion = skill.frontmatter?.metadata?.version;
    if (fmVersion && fmVersion !== m.version) problems.push(`${rel}: SKILL.md metadata.version ${fmVersion} differs from manifest version ${m.version}`);
    if (origin === "factory" && plugin && !pluginSkills.has(rel)) problems.push(`factory skill ${rel} is not listed in .claude-plugin/plugin.json`);
    const suitePath = join(repoRoot, rel, "tests", "evaluations.json");
    let machineCheckable = 0;
    if (existsSync(suitePath)) {
      try {
        machineCheckable = readJson(suitePath).scenarios?.length || 0;
      } catch {
        problems.push(`${rel}/tests/evaluations.json is not valid JSON`);
      }
    }
    const v = m.validation || { status: "not-run" };
    skills.push({
      name: m.name,
      version: m.version,
      description: m.description,
      path: rel,
      distribution: pluginSkills.has(rel) ? "plugin" : "standalone",
      invocation: m.classification.invocation,
      responsibility: m.classification.responsibility,
      taxonomy: m.category.taxonomy,
      discipline: m.category.discipline,
      dependencies: m.dependencies.map((d) => ({ name: d.name, kind: d.kind })),
      platforms: m.platforms.map((p) => ({ platform: p.platform, status: p.status })),
      validation: {
        status: v.status,
        ...(v.verdict ? { verdict: v.verdict } : {}),
        ...(typeof v.score === "number" ? { score: v.score } : {}),
        ...(v.lastRun ? { lastRun: v.lastRun } : {}),
        ...(v.validatorVersion ? { validatorVersion: v.validatorVersion } : {}),
      },
      evaluation: { status: m.evaluation.status, scenarios: m.evaluation.scenarios, machineCheckable },
      history: history.get(m.name) || [],
    });
  }
  for (const [n, list] of names) if (list.length > 1) problems.push(`skill name "${n}" is used by ${list.join(" and ")}`);
  for (const p of pluginSkills) if (!existsSync(join(repoRoot, p, "SKILL.md"))) problems.push(`plugin.json lists ./${p}, which has no SKILL.md`);
  if (plugin && market) {
    const entry = (market.plugins || []).find((x) => x.name === plugin.name);
    if (!entry) problems.push(`marketplace.json has no entry for plugin ${plugin.name}`);
    else if (entry.version !== plugin.version) problems.push(`marketplace.json lists ${plugin.name} ${entry.version}, but plugin.json says ${plugin.version}`);
  }
  if (plugin && pkg.version && plugin.version !== pkg.version) problems.push(`plugin.json version ${plugin.version} differs from package.json version ${pkg.version}`);

  const registry = {
    schemaVersion: "1.0",
    kind: "skill-registry",
    factory: { name: pkg.name || "agent-skills-factory", version: pkg.version || "0.0.0" },
    sharedLib: { name: SHARED_LIB_NAME, version: SHARED_LIB_VERSION },
    skills,
    plugins: plugin ? [{ name: plugin.name, version: plugin.version, manifest: ".claude-plugin/plugin.json", skills: [...(plugin.skills || [])].sort() }] : [],
  };
  return { registry, problems };
}

export const serialize = (registry) => `${JSON.stringify(registry, null, 2)}\n`;

// Returns { problems, stale, registry }. stale means registry.json is missing or differs from a fresh build.
export async function checkRegistry(repoRoot) {
  const { registry, problems } = buildRegistry(repoRoot);
  for (const e of await validateAgainst("registry.schema.json", registry)) problems.push(`registry does not match its schema: ${e.path} ${e.message}`);
  const p = join(repoRoot, REGISTRY_FILE);
  const current = existsSync(p) ? readFileSync(p, "utf8").replace(/\r\n/g, "\n") : null;
  const stale = current !== serialize(registry);
  return { problems, stale, registry };
}
