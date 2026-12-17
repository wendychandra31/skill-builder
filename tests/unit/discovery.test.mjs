import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { assessOverlap } from "../../skills/skill-creator/scripts/find_existing_skills.mjs";
import { findSkillDirs, loadSkill } from "../../skills/skill-creator/scripts/lib/skill.mjs";
import { FIXTURES, REPO } from "../helpers.mjs";

const catalog = (...roots) => findSkillDirs(roots).map((d) => loadSkill(d));
const existing = catalog(join(FIXTURES, "existing-skills"));

test("acceptance 3: a React frontend request finds the equivalent skill", () => {
  const [top] = assessOverlap({ name: "react-frontend-engineering", keywords: ["react", "frontend", "engineering"], description: "" }, existing);
  assert.equal(top.name, "frontend-engineering");
  assert.equal(top.overlap, "equivalent");
});

test("acceptance 4: a TypeScript request finds partial overlap with technology evidence", () => {
  const [top] = assessOverlap({ name: "typescript", keywords: ["typescript"], description: "" }, existing);
  assert.equal(top.name, "frontend-engineering");
  assert.equal(top.overlap, "partial");
  assert.ok(top.evidence.some((e) => /lists typescript as covered technologies/.test(e)));
});

test("acceptance 6: an existing name is a name conflict", () => {
  const skills = catalog(join(REPO, "generated", "skills"));
  const [top] = assessOverlap({ name: "git-workflow", keywords: ["monorepo", "branching"], description: "" }, skills);
  assert.equal(top.name, "git-workflow");
  assert.equal(top.overlap, "name-conflict");
});

test("an unrelated request finds no overlap", () => {
  const results = assessOverlap({ name: "terraform-modules", keywords: ["terraform", "modules", "iac"], description: "" }, existing);
  assert.ok(results.every((r) => r.overlap === "none"));
});

test("one shared generic word among several terms is not overlap", () => {
  const results = assessOverlap({ name: "cache-tuning", keywords: ["latency", "caching", "testing"], description: "" }, existing);
  assert.ok(results.every((r) => r.overlap === "none"), JSON.stringify(results.map((r) => [r.name, r.overlap])));
});

test("hyphenated keywords are split into words", () => {
  const [top] = assessOverlap({ name: "x", keywords: ["frontend-engineering", "react"], description: "" }, existing);
  assert.equal(top.overlap, "equivalent");
});
