// The six v1.0 acceptance tests, reduced to what can be checked deterministically. Agent behaviour (asking,
// waiting for approval, judgement) is covered by skills/skill-creator/tests/evaluation-scenarios.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, readFileSync, readdirSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, relative } from "node:path";
import { spawnSync } from "node:child_process";
import { validateSkill } from "../../skills/skill-creator/scripts/validate_skill.mjs";
import { parseScenarios } from "../../skills/skill-creator/scripts/lib/markdown.mjs";
import { REPO, SCRIPTS, tempDir, editJson } from "../helpers.mjs";

const cli = (script, args, cwd = REPO) => spawnSync(process.execPath, [join(SCRIPTS, script), ...args], { cwd, encoding: "utf8" });
const manifest = (rel) => JSON.parse(readFileSync(join(REPO, rel, "skill-manifest.json"), "utf8"));

function hashTree(dir) {
  const h = createHash("sha256");
  const walk = (d) => {
    for (const name of readdirSync(d).sort()) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else h.update(relative(dir, p)).update(readFileSync(p));
    }
  };
  walk(dir);
  return h.digest("hex");
}

test("acceptance 1: the Git workflow skill is valid, classified and has scenarios", async () => {
  const rel = "generated/skills/git-workflow";
  const r = await validateSkill(join(REPO, rel));
  assert.equal(r.passed, true);
  const m = manifest(rel);
  assert.deepEqual(m.classification, { invocation: "model-invoked", responsibility: "specialist" });
  const scenarios = parseScenarios(readFileSync(join(REPO, rel, "tests", "evaluation-scenarios.md"), "utf8"));
  assert.ok(scenarios.length >= 3);
  assert.ok(scenarios.some((s) => s.type === "negative"));
  const audit = readFileSync(join(REPO, "generated", "skills", ".audit", "generation-log.jsonl"), "utf8");
  assert.match(audit, /"skill":"git-workflow"/, "the scaffold step left an audit record");
});

test("acceptance 2: the PostgreSQL skill records research and encodes the diagnostic discipline", async () => {
  const rel = "generated/skills/postgresql-performance";
  assert.equal((await validateSkill(join(REPO, rel))).passed, true);
  const m = manifest(rel);
  assert.equal(m.expertise.level, "expert");
  assert.equal(m.research.required, true);
  assert.ok(m.research.sources.length >= 5);
  for (const s of m.research.sources) {
    assert.match(s.url, /^https:\/\/www\.postgresql\.org\/docs\//);
    assert.equal(s.accessed, "2026-12-17");
  }
  const skill = readFileSync(join(REPO, rel, "SKILL.md"), "utf8");
  for (const marker of ["1. **Measure.**", "2. **Read the plan.**", "6. **Re-measure.**", "## Decision rules", "## Security", "CREATE INDEX CONCURRENTLY"]) {
    assert.ok(skill.includes(marker), marker);
  }
  const rules = readFileSync(join(REPO, rel, "references", "index-decisions.md"), "utf8");
  assert.match(rules, /## Gate: evidence first/);
});

test("acceptance 3: discovery reports the existing React frontend skill as equivalent", () => {
  const res = cli("find_existing_skills.mjs", ["--name", "react-frontend-engineering", "--keywords", "react,frontend,engineering", "--roots", "tests/fixtures/existing-skills", "--json"]);
  assert.equal(res.status, 0, res.stderr);
  const out = JSON.parse(res.stdout);
  assert.equal(out.candidates[0].name, "frontend-engineering");
  assert.equal(out.candidates[0].overlap, "equivalent");
  assert.match(out.candidates[0].nextStep, /Recommend reuse/);
});

test("acceptance 4: a TypeScript request is flagged as overlapping the frontend skill", () => {
  const res = cli("find_existing_skills.mjs", ["--name", "typescript", "--keywords", "typescript", "--roots", "tests/fixtures/existing-skills", "--json"]);
  const out = JSON.parse(res.stdout);
  assert.equal(out.candidates[0].overlap, "partial");
  assert.match(out.candidates[0].nextStep, /create a distinct skill only for a separate responsibility/);
});

test("acceptance 5: platform claims without evidence are rejected; repository skills claim none", async () => {
  for (const rel of ["skills/skill-creator", "generated/skills/git-workflow", "generated/skills/postgresql-performance"]) {
    assert.ok(manifest(rel).platforms.every((p) => p.status === "designed-not-tested"), rel);
  }
  const root = tempDir();
  const copy = join(root, "git-workflow");
  cpSync(join(REPO, "generated", "skills", "git-workflow"), copy, { recursive: true });
  editJson(copy, "skill-manifest.json", (m) => ({ ...m, platforms: m.platforms.map((p) => ({ ...p, status: "verified" })) }));
  const r = await validateSkill(copy);
  assert.equal(r.verdict, "rejected");
  assert.ok(r.critical.includes("unsupported-platform-claim"));
});

test("acceptance 6: scaffolding over an existing skill is refused and leaves it byte-identical", () => {
  const target = join(REPO, "generated", "skills", "git-workflow");
  const before = hashTree(target);
  const res = cli("scaffold_skill.mjs", ["--plan", "generated/skills/.plans/git-workflow.plan.json", "--roots", "generated/skills"]);
  assert.equal(res.status, 3, res.stdout + res.stderr);
  assert.match(res.stdout, /already exists\. Nothing was written/);
  assert.equal(hashTree(target), before);
});
