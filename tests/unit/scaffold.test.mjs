import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { scaffold, EXIT, shortDescription } from "../../skills/skill-creator/scripts/scaffold_skill.mjs";
import { validateSkill } from "../../skills/skill-creator/scripts/validate_skill.mjs";
import { tempDir, addSkill } from "../helpers.mjs";

function plan(overrides = {}) {
  return {
    schemaVersion: "1.0",
    skillName: "api-input-validation",
    description: "Validate API request input at the boundary with schemas and allow-lists. Use when adding or reviewing an API endpoint that accepts user input.",
    outputDir: "generated/skills",
    classification: { invocation: "model-invoked", responsibility: "specialist" },
    category: { taxonomy: "cybersecurity", discipline: "API security", technologies: ["json schema"] },
    expertiseLevel: "senior",
    existingSkills: [],
    architecture: { shape: "single-skill", rationale: "One trigger, one user, one output type, so one specialist skill is enough." },
    files: [{ path: "SKILL.md", purpose: "Validation workflow and rules" }],
    platforms: ["agent-skills-generic"],
    research: { required: false, rationale: "Test plan without research." },
    approval: { approved: true, approvedBy: "test", approvedAt: "2026-12-17T00:00:00Z" },
    ...overrides,
  };
}

const NOW = new Date("2026-12-17T03:00:00Z");

test("an approved plan creates the skeleton and an audit record", async () => {
  const repo = tempDir();
  const r = await scaffold({ plan: plan(), repoRoot: repo, roots: [], now: NOW });
  assert.equal(r.code, EXIT.ok, r.message);
  const target = join(repo, "generated", "skills", "api-input-validation");
  assert.deepEqual(readdirSync(target).sort(), ["SKILL.md", "agents", "skill-manifest.json", "tests"]);
  const log = readFileSync(join(repo, "generated", "skills", ".audit", "generation-log.jsonl"), "utf8").trim().split("\n");
  assert.equal(log.length, 1);
  const rec = JSON.parse(log[0]);
  assert.equal(rec.skill, "api-input-validation");
  assert.equal(rec.files.length, 4);
  assert.match(rec.files[0].sha256, /^[0-9a-f]{64}$/);
});

test("the skeleton fails validation until its placeholders are replaced", async () => {
  const repo = tempDir();
  await scaffold({ plan: plan(), repoRoot: repo, roots: [], now: NOW });
  const r = await validateSkill(join(repo, "generated", "skills", "api-input-validation"));
  assert.equal(r.passed, false);
  assert.ok(r.critical.includes("unresolved-placeholder"));
  assert.ok(!r.critical.includes("frontmatter-invalid"), "scaffolded frontmatter itself is valid");
});

test("an unapproved plan is refused and nothing is written", async () => {
  const repo = tempDir();
  const r = await scaffold({ plan: plan({ approval: { approved: false } }), repoRoot: repo, roots: [] });
  assert.equal(r.code, EXIT.unapproved);
  assert.equal(existsSync(join(repo, "generated")), false);
});

test("acceptance 6: an existing target is never overwritten", async () => {
  const repo = tempDir();
  const target = join(repo, "generated", "skills", "api-input-validation");
  mkdirSync(target, { recursive: true });
  writeFileSync(join(target, "SKILL.md"), "original\n");
  const r = await scaffold({ plan: plan(), repoRoot: repo, roots: [] });
  assert.equal(r.code, EXIT.conflict);
  assert.match(r.message, /Nothing was written/);
  assert.equal(readFileSync(join(target, "SKILL.md"), "utf8"), "original\n");
});

test("a skill with the same name elsewhere blocks scaffolding", async () => {
  const repo = tempDir();
  const elsewhere = tempDir();
  addSkill(elsewhere, "api-input-validation");
  const r = await scaffold({ plan: plan(), repoRoot: repo, roots: [elsewhere] });
  assert.equal(r.code, EXIT.conflict);
  assert.equal(existsSync(join(repo, "generated")), false);
});

test("output outside the repository or inside .git is refused", async () => {
  const repo = tempDir();
  assert.equal((await scaffold({ plan: plan({ outputDir: "../outside" }), repoRoot: repo, roots: [] })).code, EXIT.boundary);
  assert.equal((await scaffold({ plan: plan({ outputDir: ".git/skills" }), repoRoot: repo, roots: [] })).code, EXIT.boundary);
});

test("an invalid plan is refused with schema errors", async () => {
  const r = await scaffold({ plan: plan({ skillName: "Bad_Name" }), repoRoot: tempDir(), roots: [] });
  assert.equal(r.code, EXIT.invalid);
  assert.match(r.message, /skillName/);
});

test("a user-invoked plan writes both invocation controls", async () => {
  const repo = tempDir();
  await scaffold({ plan: plan({ skillName: "release-cut", classification: { invocation: "user-invoked", responsibility: "orchestrator" } }), repoRoot: repo, roots: [] });
  const dir = join(repo, "generated", "skills", "release-cut");
  assert.match(readFileSync(join(dir, "SKILL.md"), "utf8"), /^disable-model-invocation: true$/m);
  assert.match(readFileSync(join(dir, "agents", "openai.yaml"), "utf8"), /allow_implicit_invocation: false/);
  assert.equal(JSON.parse(readFileSync(join(dir, "skill-manifest.json"), "utf8")).classification.invocation, "user-invoked");
});

test("shortDescription cuts at a clause or word boundary", () => {
  assert.equal(shortDescription("Day-to-day Git workflow for software developers: inspect state. Use when ..."), "Day-to-day Git workflow for software developers");
  const source = "Validate API request input at the boundary with schemas and allow-lists for every endpoint.";
  const long = shortDescription(source);
  assert.ok(long.length <= 64, long);
  assert.ok(source.startsWith(long), long);
  assert.equal(long, "Validate API request input at the boundary with schemas");
});
