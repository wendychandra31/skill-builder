import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { validateSkill, historyEntry, appendHistory } from "../../skills/skill-validator/scripts/validate_skill.mjs";
import { descriptionCoverage } from "../../skills/skill-validator/scripts/lib/drift.mjs";
import { loadSkill } from "../../skills/skill-validator/scripts/lib/skill.mjs";
import { REPO, edit, freshSkill, tempDir, codes } from "../helpers.mjs";

const SUITE = (skill, title = "Scenario 1: Single-stage Node image") => ({ schemaVersion: "1.0", kind: "evaluation-suite", skill, scenarios: [{ id: "s1", title, type: "positive", prompt: "Review it.", assertions: [{ type: "response-contains", value: "x", description: "dddd1" }] }] });

test("a description that promises what the body does not cover is reported as drift", async () => {
  const { dir } = freshSkill();
  edit(dir, "SKILL.md", (s) => s.replace(/^description: .*$/m, 'description: "Plan Kubernetes rollouts, tune Helm charts, audit Terraform state and rotate Vault secrets. Use when deploying clusters."'));
  edit(dir, "skill-manifest.json", (s) => s.replace(/"description": "[^"]*"/, '"description": "Plan Kubernetes rollouts, tune Helm charts, audit Terraform state and rotate Vault secrets. Use when deploying clusters."'));
  const r = await validateSkill(dir);
  assert.ok(codes(r.findings).includes("description-body-drift"));
  assert.ok(descriptionCoverage(loadSkill(dir)).missing.includes("kubernetes"));
});

test("no skill in the repository shows description drift", async () => {
  for (const rel of ["skills/skill-factory", "skills/project-analyzer", "skills/skill-discovery", "skills/skill-creator", "skills/skill-validator", "skills/skill-maintenance", "generated/skills/git-workflow", "generated/skills/postgresql-performance"]) {
    const r = await validateSkill(join(REPO, rel));
    assert.ok(!codes(r.findings).includes("description-body-drift"), rel);
  }
});

test("an evaluation suite must match its schema, its skill and its markdown scenarios", async () => {
  const { dir } = freshSkill();
  const suitePath = join(dir, "tests", "evaluations.json");
  writeFileSync(suitePath, JSON.stringify(SUITE("dockerfile-review")));
  assert.ok(!codes((await validateSkill(dir)).findings).includes("evaluation-suite-invalid"));
  writeFileSync(suitePath, JSON.stringify(SUITE("someone-else")));
  let r = await validateSkill(dir);
  assert.ok(r.findings.some((f) => f.code === "evaluation-suite-invalid" && /someone-else/.test(f.message)));
  assert.equal(r.passed, false);
  writeFileSync(suitePath, JSON.stringify(SUITE("dockerfile-review", "Scenario 9: Not in the markdown")));
  r = await validateSkill(dir);
  assert.ok(r.findings.some((f) => /no matching heading/.test(f.message)));
  const bad = SUITE("dockerfile-review");
  bad.scenarios[0].assertions = [{ type: "response-matches", value: "([", description: "broken regex" }];
  writeFileSync(suitePath, JSON.stringify(bad));
  assert.ok((await validateSkill(dir)).findings.some((f) => /invalid pattern/.test(f.message)));
  writeFileSync(suitePath, "{ not json");
  assert.ok((await validateSkill(dir)).findings.some((f) => /not valid JSON/.test(f.message)));
});

test("history entries record what the run found, with the shared library version", async () => {
  const { dir } = freshSkill();
  const r = await validateSkill(dir);
  const entry = historyEntry(r.skill, r, new Date("2026-12-17T10:00:00Z"));
  assert.equal(entry.skill, "dockerfile-review");
  assert.equal(entry.date, "2026-12-17T10:00:00Z");
  assert.equal(entry.verdict, "needs-review");
  assert.match(entry.validatorVersion, /^.+ \/ shared-lib \d+\.\d+\.\d+$/);
  const file = join(tempDir(), "h", "history.jsonl");
  appendHistory(file, entry);
  appendHistory(file, entry);
  assert.equal(readFileSync(file, "utf8").trim().split("\n").length, 2);
});
