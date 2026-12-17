#!/usr/bin/env node
// Validates skill-manifest.json against schemas/skill-manifest.schema.json and cross-checks it with SKILL.md
// and tests/evaluation-scenarios.md. Claims the schema rejects (unverified platforms, evaluations that never ran,
// missing research sources) get their own finding codes so the quality gate can treat them as critical.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { finding, printFindings, parseArgs, runCli } from "./lib/findings.mjs";
import { loadSkill, validateAgainst } from "./lib/skill.mjs";
import { parseScenarios } from "./lib/markdown.mjs";

const CHECK = "manifest";
const FILE = "skill-manifest.json";

function codeFor(error) {
  if (error.path.startsWith("$.platforms") && /verifiedOn|evidence/.test(error.message)) return "unsupported-platform-claim";
  if (error.path.startsWith("$.evaluation") && /runs/.test(error.message + error.path)) return "unsupported-evaluation-claim";
  if (error.path.startsWith("$.research.sources") && /at least 1/.test(error.message)) return "missing-research-sources";
  return "manifest-invalid";
}

export async function checkManifest(skill, { requireManifest = true } = {}) {
  const out = [];
  const add = (severity, code, message) => out.push(finding(CHECK, severity, code, message, { file: FILE }));
  const parseProblem = skill.problems.find((p) => p.code === "manifest-unparseable");
  if (parseProblem) {
    add("error", "manifest-invalid", parseProblem.message);
    return out;
  }
  if (!skill.manifest) {
    if (requireManifest) add("error", "manifest-invalid", "skill-manifest.json is missing; every factory skill needs one (use templates/skill-manifest.json.template)");
    else add("warning", "manifest-missing", "no skill-manifest.json (external skill); classification and dependencies are inferred");
    return out;
  }
  const m = skill.manifest;
  for (const e of await validateAgainst("skill-manifest.schema.json", m)) add("error", codeFor(e), `${e.path} ${e.message}`);

  const fm = skill.frontmatter || {};
  if (m.name && fm.name && m.name !== fm.name) add("error", "manifest-invalid", `manifest name "${m.name}" differs from SKILL.md name "${fm.name}"`);
  if (m.name && m.name !== skill.dirName) add("error", "manifest-invalid", `manifest name "${m.name}" differs from directory "${skill.dirName}"`);
  if (m.description && typeof fm.description === "string" && m.description.trim() !== fm.description.trim()) {
    add("warning", "description-drift", "manifest description differs from SKILL.md description; SKILL.md is what agents see, so keep them identical");
  }
  if (m.version && fm.metadata?.version && fm.metadata.version !== m.version) {
    add("warning", "version-drift", `SKILL.md metadata.version "${fm.metadata.version}" differs from manifest version "${m.version}"`);
  }

  const evalPath = join(skill.dir, "tests", "evaluation-scenarios.md");
  const count = existsSync(evalPath) ? parseScenarios(readFileSync(evalPath, "utf8")).length : 0;
  if (m.evaluation && typeof m.evaluation.scenarios === "number" && m.evaluation.scenarios !== count) {
    add("warning", "scenario-count-drift", `manifest says ${m.evaluation.scenarios} evaluation scenario(s); tests/evaluation-scenarios.md has ${count}`);
  }
  if (m.evaluation?.status === "defined" && count === 0) {
    add("error", "unsupported-evaluation-claim", 'evaluation.status is "defined" but no scenarios exist');
  }
  return out;
}

const USAGE = "usage: node validate_manifest.mjs <skill-dir> [--json]";

async function main(argv) {
  const args = parseArgs(argv, { flags: ["json"] });
  if (args._.length !== 1) throw new Error("expected one skill directory");
  const findings = await checkManifest(loadSkill(args._[0]));
  printFindings(`Manifest check for ${args._[0]}`, findings, { json: args.json });
  return findings.some((f) => f.severity === "error") ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) runCli(main, USAGE);
