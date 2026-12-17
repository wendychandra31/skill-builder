import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadRubric, findPlaceholders } from "../../skills/skill-creator/scripts/check_skill_quality.mjs";
import { validateSkill } from "../../skills/skill-creator/scripts/validate_skill.mjs";
import { loadSkill } from "../../skills/skill-creator/scripts/lib/skill.mjs";
import { freshSkill, edit, editJson, tempDir, SKILL_CREATOR } from "../helpers.mjs";

const review = (score) => ({ "technical-correctness": { score, reviewer: "test", date: "2026-12-17" } });

test("the default rubric loads and its weights sum to 100", () => {
  const r = loadRubric();
  assert.equal(r.dimensions.reduce((s, d) => s + d.weight, 0), 100);
  assert.deepEqual(r.dimensions.map((d) => d.weight), [25, 20, 20, 15, 10, 10]);
});

test("without a review the verdict is needs-review and no final score is given", async () => {
  const { dir } = freshSkill();
  const r = await validateSkill(dir);
  assert.equal(r.passed, true);
  assert.equal(r.verdict, "needs-review");
  assert.equal(r.score, null);
  assert.equal(r.scoredWeight, 75);
});

test("a review completes the score and the thresholds decide the verdict", async () => {
  const { dir } = freshSkill();
  assert.equal((await validateSkill(dir, { review: review(100) })).verdict, "ready");
  const low = await validateSkill(dir, { review: review(0) });
  assert.ok(low.score < 80);
  assert.ok(["needs-improvement", "rejected"].includes(low.verdict));
});

test("a review without reviewer or date does not count", async () => {
  const { dir } = freshSkill();
  const r = await validateSkill(dir, { review: { "technical-correctness": { score: 95 } } });
  assert.equal(r.verdict, "needs-review");
});

test("a critical failure rejects the skill even with a perfect review", async () => {
  const { dir } = freshSkill();
  editJson(dir, "skill-manifest.json", (m) => ({ ...m, platforms: [{ platform: "codex", status: "verified" }] }));
  const r = await validateSkill(dir, { review: review(100) });
  assert.equal(r.verdict, "rejected");
  assert.ok(r.critical.includes("unsupported-platform-claim"));
});

test("unreplaced template placeholders and empty files are critical", async () => {
  const { dir } = freshSkill();
  edit(dir, "SKILL.md", (s) => s.replace("## Verification", "## Verification\n\n{{VERIFICATION: how to prove it}}"));
  writeFileSync(join(dir, "NOTES.md"), "");
  const found = findPlaceholders(loadSkill(dir)).map((f) => f.code).sort();
  assert.deepEqual(found, ["empty-file", "unresolved-placeholder"]);
  assert.ok((await validateSkill(dir)).critical.includes("unresolved-placeholder"));
});

test("inline code and template files may mention placeholders", () => {
  const { dir } = freshSkill();
  edit(dir, "SKILL.md", (s) => `${s}\nReplace every \`{{NAME}}\` token.\n`);
  writeFileSync(join(dir, "example.md.template"), "{{NAME}}\n");
  assert.deepEqual(findPlaceholders(loadSkill(dir)), []);
});

test("code, assets and empty __init__.py files are not placeholder findings", async () => {
  const { mkdirSync } = await import("node:fs");
  const { dir } = freshSkill();
  mkdirSync(join(dir, "scripts", "pkg"), { recursive: true });
  mkdirSync(join(dir, "assets"));
  writeFileSync(join(dir, "scripts", "pkg", "__init__.py"), "");
  writeFileSync(join(dir, "scripts", "fmt.py"), 'tracked = {f"{{{NS}}}ins"}\nSLOT = "{{RESULTS_JSON}}"\n');
  writeFileSync(join(dir, "assets", "page.html"), "<h1>{{TITLE}}</h1>\n");
  assert.deepEqual(findPlaceholders(loadSkill(dir)), []);
});

test("a skill with no decision rules, anti-patterns or scenarios scores lower", async () => {
  const { dir } = freshSkill();
  edit(dir, "SKILL.md", (s) => s.replace(/## Decision rules[\s\S]*?(?=## Anti-patterns)/, "").replace("## Anti-patterns", "## More notes"));
  edit(dir, "tests/evaluation-scenarios.md", () => "# Evaluation scenarios\n\nNone yet.\n");
  editJson(dir, "skill-manifest.json", (m) => ({ ...m, evaluation: { status: "defined", scenarios: 0 } }));
  const weak = await validateSkill(dir);
  const { dir: good } = freshSkill();
  const strong = await validateSkill(good);
  assert.ok(weak.automatedScore < strong.automatedScore, `${weak.automatedScore} < ${strong.automatedScore}`);
  const failed = weak.dimensions.flatMap((d) => d.results).filter((r) => !r.pass).map((r) => r.id);
  for (const id of ["decision-rules-present", "anti-patterns-named", "enough-scenarios", "negative-scenario-present"]) assert.ok(failed.includes(id), id);
});

test("filler phrases above the limit fail the low-filler check", async () => {
  const { dir } = freshSkill();
  edit(dir, "SKILL.md", (s) => `${s}\nBe thorough. Make sure to follow best practices. It is important to be careful. You are an expert.\n`);
  const r = await validateSkill(dir);
  assert.ok(r.dimensions.flatMap((d) => d.results).some((c) => c.id === "low-filler" && !c.pass));
});

test("a custom rubric with bad weights is refused", () => {
  const rubric = JSON.parse(readFileSync(join(SKILL_CREATOR, "schemas", "quality-rubric.json"), "utf8"));
  rubric.dimensions[0].weight = 50;
  const path = join(tempDir(), "rubric.json");
  writeFileSync(path, JSON.stringify(rubric));
  assert.throws(() => loadRubric(path), /sum to 125/);
});

test("--record writes a truthful validation block", async () => {
  const { dir } = freshSkill();
  const { recordResult } = await import("../../skills/skill-creator/scripts/validate_skill.mjs");
  const r = await validateSkill(dir);
  recordResult(r.skill, r);
  const m = JSON.parse(readFileSync(join(dir, "skill-manifest.json"), "utf8"));
  assert.equal(m.validation.status, "passed");
  assert.equal(m.validation.verdict, "needs-review");
  assert.match(m.validation.validatorVersion, /^skill-creator /);
  assert.ok(!("score" in m.validation), "no final score without a review");
});
