#!/usr/bin/env node
// Creates the skeleton of a new skill from an approved generation plan. It never overwrites: an existing target
// directory, or a skill with the same name in any scanned location, stops it. Every run appends an audit record.
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs, runCli, asList } from "./lib/findings.mjs";
import { findSkillDirs, loadSkill, readJson, SKILL_ROOT, toPosix, validateAgainst } from "./lib/skill.mjs";
import { defaultRoots } from "./find_existing_skills.mjs";

export const EXIT = { ok: 0, invalid: 1, usage: 2, conflict: 3, unapproved: 4, boundary: 5 };
const FORBIDDEN_SEGMENTS = new Set([".git", "node_modules"]);
const sha256 = (data) => createHash("sha256").update(data).digest("hex");

function fill(template, values) {
  return template.replace(/\{\{\s*([A-Z][A-Z0-9_]*)\s*\}\}/g, (match, key) => (key in values ? values[key] : match));
}

// First clause of the description, cut at a word boundary, for the Codex skill picker.
export function shortDescription(description, max = 64) {
  let s = description.split(/(?<=\.)\s/)[0].split(/[:;(]/)[0].replace(/\.$/, "").trim();
  if (s.length > max) {
    s = s.slice(0, max + 1).replace(/\s+\S*$/, "");
    s = s.replace(/\s+(and|or|with|for|the|a|an|to|of|in|on)$/i, "");
  }
  return s.replace(/"/g, "'");
}

function titleCase(name) {
  return name.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
}

export function renderSkeleton(plan, { now = new Date(), planRef } = {}) {
  const generatorVersion = readJson(join(SKILL_ROOT, "skill-manifest.json")).version;
  const userInvoked = plan.classification.invocation === "user-invoked";
  const tpl = (f) => readFileSync(join(SKILL_ROOT, "templates", f), "utf8");
  const values = {
    SKILL_NAME: plan.skillName,
    DESCRIPTION_YAML: JSON.stringify(plan.description),
    VERSION: "0.1.0",
    TITLE: titleCase(plan.skillName),
    DISPLAY_NAME: titleCase(plan.skillName),
    SHORT_DESCRIPTION: shortDescription(plan.description),
  };
  let skillMd = fill(tpl("SKILL.md.template"), values);
  skillMd = skillMd.replace(/^\{\{INVOCATION_LINE\}\}\n/m, userInvoked ? "disable-model-invocation: true\n" : "");
  let openai = fill(tpl("openai.yaml.template"), values);
  openai = openai.replace(/^\{\{POLICY_BLOCK\}\}\n?/m, userInvoked ? "policy:\n  allow_implicit_invocation: false\n" : "");

  const manifest = JSON.parse(tpl("skill-manifest.json.template"));
  manifest.name = plan.skillName;
  manifest.description = plan.description;
  manifest.category = { taxonomy: plan.category.taxonomy, discipline: plan.category.discipline, technologies: plan.category.technologies || [] };
  manifest.classification = { invocation: plan.classification.invocation, responsibility: plan.classification.responsibility };
  if (plan.classification.justification) manifest.classification.justification = plan.classification.justification;
  manifest.expertise.level = plan.expertiseLevel;
  manifest.dependencies = (plan.architecture.dependencies || []).map((d) => ({ name: d.name, kind: d.kind, reason: d.reason, ...(d.fallback ? { fallback: d.fallback } : {}) }));
  manifest.platforms = plan.platforms.map((platform) => ({ platform, status: "designed-not-tested" }));
  manifest.research.required = plan.research.required;
  manifest.generation = {
    generator: "skill-creator",
    generatorVersion,
    createdAt: now.toISOString().replace(/\.\d{3}Z$/, "Z"),
    ...(plan.requirementRef ? { requirementRef: plan.requirementRef } : {}),
    ...(planRef ? { planRef } : {}),
    ...(plan.origin ? { recommendationRef: `${plan.origin.recommendationsRef}#${plan.origin.recommendationId}` } : {}),
    ...(plan.approval.approvedBy ? { approvedBy: plan.approval.approvedBy } : {}),
  };
  const evaluation = fill(tpl("evaluation-scenarios.md.template"), values);
  return {
    "SKILL.md": skillMd,
    "skill-manifest.json": `${JSON.stringify(manifest, null, 2)}\n`,
    "agents/openai.yaml": openai,
    "tests/evaluation-scenarios.md": evaluation,
  };
}

// Returns { code, message, target?, written? }. Pure apart from the writes it reports.
export async function scaffold({ plan, planRef, repoRoot, roots, dryRun = false, now = new Date() }) {
  const errors = await validateAgainst("generation-plan.schema.json", plan);
  if (errors.length) return { code: EXIT.invalid, message: `plan does not match generation-plan.schema.json:\n${errors.map((e) => `  ${e.path} ${e.message}`).join("\n")}` };
  if (!plan.approval.approved) {
    return { code: EXIT.unapproved, message: "plan is not approved: present it to the user and record approval.approved, approvedBy and approvedAt before scaffolding" };
  }
  if (!plan.files.some((f) => f.path === "SKILL.md")) return { code: EXIT.invalid, message: "plan.files must include SKILL.md" };

  const root = resolve(repoRoot);
  const outputDir = isAbsolute(plan.outputDir) ? resolve(plan.outputDir) : resolve(root, plan.outputDir);
  const relOut = relative(root, outputDir);
  if (relOut.startsWith("..") || isAbsolute(relOut)) {
    return { code: EXIT.boundary, message: `outputDir ${plan.outputDir} is outside the repository root ${root}; choose a directory inside it` };
  }
  if (relOut.split(sep).some((seg) => FORBIDDEN_SEGMENTS.has(seg))) {
    return { code: EXIT.boundary, message: `outputDir ${plan.outputDir} is inside a protected directory (.git or node_modules)` };
  }

  const target = join(outputDir, plan.skillName);
  if (existsSync(target)) {
    return {
      code: EXIT.conflict,
      target,
      message: `${toPosix(relative(root, target))} already exists. Nothing was written. Options: (1) improve the existing skill through skill-maintenance or a side-by-side proposal in a new directory, (2) choose a different name, (3) choose a different outputDir. Overwriting is never automatic.`,
    };
  }
  const sameName = findSkillDirs(roots).filter((d) => {
    const s = loadSkill(d);
    return (s.manifest?.name || s.frontmatter?.name || s.dirName) === plan.skillName;
  });
  if (sameName.length) {
    return {
      code: EXIT.conflict,
      message: `a skill named "${plan.skillName}" already exists at ${sameName.join(", ")}. Two skills with one name make agents resolve unpredictably. Nothing was written; choose a different name or improve the existing skill.`,
    };
  }

  const files = renderSkeleton(plan, { now, planRef });
  if (dryRun) return { code: EXIT.ok, target, message: `dry run: would create ${Object.keys(files).length} files in ${target}`, written: [] };

  const written = [];
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(target, rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content, { flag: "wx" });
    written.push({ path: rel, sha256: sha256(content) });
  }
  const auditDir = join(outputDir, ".audit");
  mkdirSync(auditDir, { recursive: true });
  const record = {
    timestamp: now.toISOString(),
    action: "scaffold",
    skill: plan.skillName,
    target: toPosix(relative(root, target)),
    planSha256: sha256(JSON.stringify(plan)),
    approvedBy: plan.approval.approvedBy,
    ...(planRef ? { plan: planRef } : {}),
    ...(plan.origin ? { recommendation: `${plan.origin.recommendationsRef}#${plan.origin.recommendationId}` } : {}),
    files: written,
  };
  appendFileSync(join(auditDir, "generation-log.jsonl"), `${JSON.stringify(record)}\n`);
  return { code: EXIT.ok, target, written, message: `created ${written.length} skeleton files in ${toPosix(relative(root, target))}` };
}

// Scaffolds several plans, each judged on its own: an unapproved or conflicting plan is refused without
// stopping the approved ones. The returned code is the most severe individual code.
export async function scaffoldBatch({ planPaths, repoRoot, roots, dryRun = false, now = new Date() }) {
  const results = [];
  for (const planPath of planPaths) {
    let plan;
    try {
      plan = readJson(planPath);
    } catch (err) {
      results.push({ planPath, code: EXIT.invalid, message: `${planPath}: not valid JSON: ${err.message}` });
      continue;
    }
    const planRef = toPosix(relative(resolve(repoRoot), resolve(planPath)));
    results.push({ planPath, ...(await scaffold({ plan, planRef, repoRoot, roots, dryRun, now })) });
  }
  return { code: Math.max(EXIT.ok, ...results.map((r) => r.code)), results };
}

export function planFilesIn(dir) {
  return readdirSync(dir).filter((f) => f.endsWith(".plan.json")).sort().map((f) => join(dir, f));
}

const USAGE = "usage: node scaffold_skill.mjs (--plan <generation-plan.json> [--plan ...] | --plans <dir>) [--repo-root dir] [--roots dirs] [--dry-run]";

async function main(argv) {
  const args = parseArgs(argv, { flags: ["dry-run"], options: ["plan", "plans", "repo-root", "roots"] });
  const planPaths = [...asList(args.plan), ...(args.plans ? planFilesIn(args.plans) : [])];
  if (!planPaths.length) throw new Error("--plan or --plans is required");
  const repoRoot = args["repo-root"] || process.cwd();
  const roots = args.roots ? asList(args.roots).map((r) => resolve(r)) : defaultRoots(resolve(repoRoot));
  const { code, results } = await scaffoldBatch({ planPaths, repoRoot, roots, dryRun: args["dry-run"] });
  for (const result of results) {
    console.log(planPaths.length > 1 ? `${result.planPath}: ${result.message}` : result.message);
    if (result.code === EXIT.ok && result.written?.length) for (const f of result.written) console.log(`  + ${f.path}`);
  }
  if (results.some((r) => r.code === EXIT.ok && r.written?.length)) {
    console.log("Next: replace every {{...}} placeholder with real content, add the planned supporting files, then run validate_skill.mjs.");
  }
  return code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) runCli(main, USAGE);
