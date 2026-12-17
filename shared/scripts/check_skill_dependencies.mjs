#!/usr/bin/env node
// Builds the skill dependency graph from skill-manifest.json files and checks composition rules:
// no cycles, no missing required skills, no dependency on a user-invoked skill, no duplicate names,
// and Skill-tool calls in SKILL.md that match the declared dependencies.
import { pathToFileURL } from "node:url";
import { relative } from "node:path";
import { finding, printFindings, parseArgs, runCli, asList } from "./lib/findings.mjs";
import { findSkillDirs, loadSkill, toPosix } from "./lib/skill.mjs";
import { maskCode } from "./lib/markdown.mjs";

const CHECK = "dependencies";
const SKILL_CALL = /call(?:s|ing)? the skill tool(?: (?:once|twice|three times))?,? (?:with|for) ([^.\n]+)/gi;

// Returns the skill names a SKILL.md body tells the agent to call through the Skill tool.
export function skillCalls(body) {
  const names = new Set();
  for (const m of maskCode(body).matchAll(SKILL_CALL)) {
    for (const q of m[1].matchAll(/["“`]([a-z0-9]+(?:-[a-z0-9]+)*)["”`]/g)) names.add(q[1]);
  }
  return names;
}

export function loadCatalog(roots) {
  return findSkillDirs(roots).map((dir) => loadSkill(dir));
}

function nameOf(skill) {
  return skill.manifest?.name || skill.frontmatter?.name || skill.dirName;
}

function invocationOf(skill) {
  if (skill.manifest?.classification?.invocation) return skill.manifest.classification.invocation;
  if (skill.frontmatter) return skill.frontmatter["disable-model-invocation"] === true ? "user-invoked" : "model-invoked";
  return "unknown";
}

// focus: optional list of skill names to report on; the whole catalog is still used for lookups and cycles.
export function checkDependencies(catalog, { focus = [], base = process.cwd() } = {}) {
  const out = [];
  const byName = new Map();
  for (const s of catalog) {
    const n = nameOf(s);
    if (!byName.has(n)) byName.set(n, []);
    byName.get(n).push(s);
  }
  const inFocus = (s) => focus.length === 0 || focus.includes(nameOf(s));
  const where = (s) => toPosix(relative(base, s.dir)) || ".";

  for (const [n, list] of byName) {
    if (list.length > 1 && list.some(inFocus)) {
      out.push(finding(CHECK, "error", "duplicate-skill-name", `skill name "${n}" exists in ${list.length} places: ${list.map(where).join(", ")}; agents resolve the conflict differently`));
    }
  }

  const graph = new Map();
  for (const s of catalog) {
    const n = nameOf(s);
    const deps = Array.isArray(s.manifest?.dependencies) ? s.manifest.dependencies : [];
    graph.set(n, deps.map((d) => d.name));
    if (!inFocus(s)) continue;
    const file = `${where(s)}/skill-manifest.json`;
    const cls = s.manifest?.classification;

    if (!s.manifest) {
      out.push(finding(CHECK, "warning", "manifest-missing", "no skill-manifest.json, so dependencies cannot be checked", { file: `${where(s)}/SKILL.md` }));
    }
    if (cls?.invocation === "model-invoked" && cls?.responsibility === "orchestrator" && !cls.justification) {
      out.push(finding(CHECK, "error", "model-invoked-orchestrator-unjustified", "a model-invoked orchestrator needs classification.justification", { file }));
    }
    for (const d of deps) {
      const targets = byName.get(d.name);
      if (d.name === n) {
        out.push(finding(CHECK, "error", "dependency-cycle", `"${n}" depends on itself`, { file }));
        continue;
      }
      if (!targets) {
        if (d.kind === "required") out.push(finding(CHECK, "error", "missing-required-dependency", `required dependency "${d.name}" is not installed in the scanned locations`, { file }));
        else out.push(finding(CHECK, "info", "optional-dependency-absent", `optional dependency "${d.name}" is not installed; the skill must use its fallback: ${d.fallback || "(no fallback recorded)"}`, { file }));
        continue;
      }
      if (targets.some((t) => invocationOf(t) === "user-invoked")) {
        out.push(finding(CHECK, "error", "dependency-on-user-invoked-skill", `"${d.name}" is user-invoked; no skill can call it, so it cannot be a dependency. Tell the user to run it instead, or make it model-invoked`, { file }));
      }
    }

    if (s.body) {
      const called = skillCalls(s.body);
      const declared = new Set(deps.map((d) => d.name));
      for (const c of called) {
        if (!declared.has(c)) out.push(finding(CHECK, "warning", "undeclared-skill-call", `SKILL.md calls "${c}" through the Skill tool, but the manifest does not declare it`, { file: `${where(s)}/SKILL.md` }));
      }
      for (const d of declared) {
        if (!called.has(d)) out.push(finding(CHECK, "warning", "declared-dependency-unused", `manifest declares "${d}", but SKILL.md never tells the agent to call it`, { file }));
      }
    }
  }

  // Cycle detection over the whole graph (three-colour DFS); each cycle is reported once.
  const state = new Map();
  const reported = new Set();
  const stack = [];
  const visit = (n) => {
    state.set(n, "active");
    stack.push(n);
    for (const d of graph.get(n) || []) {
      if (!graph.has(d) || d === n) continue;
      if (state.get(d) === "active") {
        const cycle = stack.slice(stack.indexOf(d)).concat(d);
        const key = [...cycle].slice(0, -1).sort().join(",");
        if (!reported.has(key) && (focus.length === 0 || cycle.some((c) => focus.includes(c)))) {
          reported.add(key);
          out.push(finding(CHECK, "error", "dependency-cycle", `circular dependency: ${cycle.join(" -> ")}`));
        }
      } else if (!state.has(d)) visit(d);
    }
    stack.pop();
    state.set(n, "done");
  };
  for (const n of graph.keys()) if (!state.has(n)) visit(n);
  return out;
}

const USAGE = "usage: node check_skill_dependencies.mjs --roots <dir>[,<dir>...] [--skill <name>] [--json]";

async function main(argv) {
  const args = parseArgs(argv, { flags: ["json"], options: ["roots", "skill"] });
  const roots = asList(args.roots).concat(args._);
  if (!roots.length) throw new Error("give at least one skills root with --roots");
  const catalog = loadCatalog(roots);
  const findings = checkDependencies(catalog, { focus: asList(args.skill) });
  printFindings(`Dependency check over ${catalog.length} skill(s)`, findings, { json: args.json });
  return findings.some((f) => f.severity === "error") ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) runCli(main, USAGE);
