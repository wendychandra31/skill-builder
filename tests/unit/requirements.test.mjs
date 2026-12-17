import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { recommendationToPlan, recommendationToRequirement, planRecommendations, describeRecommendation } from "../../skills/skill-creator/scripts/lib/requirements.mjs";
import { validateAgainst } from "../../skills/skill-creator/scripts/lib/skill.mjs";
import { writePlans, EXIT as PLAN_EXIT } from "../../skills/skill-creator/scripts/plan_from_recommendations.mjs";
import { scaffoldBatch, EXIT } from "../../skills/skill-creator/scripts/scaffold_skill.mjs";
import { validateSkill } from "../../skills/skill-creator/scripts/validate_skill.mjs";
import { tempDir, authorSkeleton } from "../helpers.mjs";

export function sampleSet() {
  const rec = (id, name, extra = {}) => ({
    id,
    action: "create",
    name,
    purpose: "Schema design, migrations and query work for the project's PostgreSQL database.",
    responsibility: "specialist",
    invocation: "model-invoked",
    taxonomy: "database-and-data-engineering",
    discipline: "Database Engineering",
    technologies: ["postgresql", "flyway"],
    capabilities: ["relational-database", "database-migrations"],
    evidence: ["F-0004", "F-0007"],
    gap: "No installed skill covers relational database work or migrations.",
    existingSkillsEvaluated: [],
    compositionAlternatives: [],
    dependencies: [],
    priority: "medium",
    confidence: "high",
    expectedBenefit: "Reversible migrations and measured query changes grounded in the project's schema.",
    complexity: "medium",
    status: "proposed",
    ...extra,
  });
  return {
    schemaVersion: "1.0",
    kind: "recommendation-set",
    project: { name: "shop", key: "shop-abc123" },
    coverageRef: "coverage.json",
    recommendations: [
      rec("R-01", "postgresql-database-engineering"),
      rec("R-02", "react-frontend-engineering", { action: "extend-existing", target: "frontend-engineering", capabilities: ["frontend-ui"], taxonomy: "software-development", discipline: "Frontend Engineering", technologies: ["react"], purpose: "Extend the existing frontend skill with the project's React conventions." }),
      rec("R-03", "spring-boot-api-engineering", { status: "rejected", capabilities: ["rest-api"], taxonomy: "software-development", discipline: "Backend Engineering", technologies: ["spring-boot"], purpose: "Endpoints, validation and error handling in the project's Spring Boot backend." }),
    ],
    considered: [],
    previouslyRejected: [],
    dependencyGraph: { nodes: [], edges: [], valid: true, problems: [] },
  };
}

const sha256 = (s) => createHash("sha256").update(s).digest("hex");

test("a create recommendation becomes a valid requirement and an unapproved plan", async () => {
  const set = sampleSet();
  const rec = set.recommendations[0];
  const opts = { project: "shop", runId: "run-1", recommendationsRef: "runs/run-1/recommendations.json", requirementRef: "runs/run-1/requirements/x.requirement.json", outputDir: "generated/skills" };
  const requirement = recommendationToRequirement(rec, opts);
  const plan = recommendationToPlan(rec, opts);
  assert.deepEqual(await validateAgainst("skill-requirement.schema.json", requirement), []);
  assert.deepEqual(await validateAgainst("generation-plan.schema.json", plan), []);
  assert.equal(plan.approval.approved, false, "a derived plan is never pre-approved");
  assert.deepEqual(plan.origin, { recommendationsRef: "runs/run-1/recommendations.json", recommendationId: "R-01", runId: "run-1", project: "shop", evidence: ["F-0004", "F-0007"] });
  assert.ok(requirement.workflows.some((w) => /migration/.test(w)), "workflows come from the capability catalog");
  assert.match(plan.description, /Use when /);
  assert.ok([...plan.description].length <= 500, "fits the Codex description limit");
  assert.ok(plan.files.some((f) => f.path === "references/project-context.md"));
});

test("a user-invoked orchestrator recommendation gets a summary description and orchestrate-existing shape", () => {
  const rec = { ...sampleSet().recommendations[0], name: "shop-engineering-workflow", responsibility: "orchestrator", invocation: "user-invoked", dependencies: [{ name: "postgresql-database-engineering", kind: "required", reason: "database changes" }] };
  const plan = recommendationToPlan(rec, { project: "shop", recommendationsRef: "r.json", requirementRef: "q.json", outputDir: "generated/skills" });
  assert.equal(plan.architecture.shape, "orchestrate-existing");
  assert.doesNotMatch(describeRecommendation(rec, "shop"), /^Use when/);
  assert.equal(plan.research.required, false);
});

test("extend-existing and rejected recommendations are not planned for generation", async () => {
  const results = await planRecommendations(sampleSet(), ["R-01", "R-02", "R-03"], { recommendationsRef: "r.json", requirementsDir: "req", outputDir: "generated/skills" });
  assert.equal(results.find((r) => r.id === "R-01").plan.skillName, "postgresql-database-engineering");
  assert.match(results.find((r) => r.id === "R-02").skipped, /skill-maintenance/);
  assert.equal(results.find((r) => r.id === "R-03").skipped, "rejected");
  await assert.rejects(planRecommendations(sampleSet(), ["R-99"], { recommendationsRef: "r", requirementsDir: "q", outputDir: "o" }), /unknown recommendation id/);
});

test("plan_from_recommendations writes records once and refuses to overwrite them", async () => {
  const repo = tempDir();
  const recPath = join(repo, "recommendations.json");
  writeFileSync(recPath, JSON.stringify(sampleSet()));
  const first = await writePlans({ recommendationsPath: recPath, ids: ["R-01"], outDir: join(repo, "run"), repoRoot: repo });
  assert.equal(first.code, PLAN_EXIT.ok, first.message);
  assert.deepEqual(first.written, ["run/requirements/postgresql-database-engineering.requirement.json", "run/plans/postgresql-database-engineering.plan.json"]);
  const plan = JSON.parse(readFileSync(join(repo, "run/plans/postgresql-database-engineering.plan.json"), "utf8"));
  assert.equal(plan.requirementRef, "run/requirements/postgresql-database-engineering.requirement.json");
  const before = readFileSync(join(repo, "run/plans/postgresql-database-engineering.plan.json"));
  const second = await writePlans({ recommendationsPath: recPath, ids: ["R-01"], outDir: join(repo, "run"), repoRoot: repo });
  assert.equal(second.code, PLAN_EXIT.conflict);
  assert.ok(before.equals(readFileSync(join(repo, "run/plans/postgresql-database-engineering.plan.json"))), "existing plan untouched");
});

test("an invalid recommendation set is refused", async () => {
  const repo = tempDir();
  const recPath = join(repo, "bad.json");
  const set = sampleSet();
  set.recommendations[0].evidence = [];
  writeFileSync(recPath, JSON.stringify(set));
  const r = await writePlans({ recommendationsPath: recPath, ids: ["R-01"], outDir: join(repo, "run"), repoRoot: repo });
  assert.equal(r.code, PLAN_EXIT.invalid);
  assert.equal(existsSync(join(repo, "run")), false);
});

test("traceability: recommendation -> requirement -> approved plan -> scaffold audit -> manifest -> validation", async () => {
  const repo = tempDir();
  const recPath = join(repo, "run/recommendations.json");
  mkdirSync(join(repo, "run"), { recursive: true });
  writeFileSync(recPath, JSON.stringify(sampleSet()));
  await writePlans({ recommendationsPath: recPath, ids: ["R-01"], outDir: join(repo, "run"), repoRoot: repo, outputDir: "out/skills" });
  const planPath = join(repo, "run/plans/postgresql-database-engineering.plan.json");

  // Unapproved: refused, nothing written.
  let batch = await scaffoldBatch({ planPaths: [planPath], repoRoot: repo, roots: [] });
  assert.equal(batch.code, EXIT.unapproved);
  assert.equal(existsSync(join(repo, "out/skills/postgresql-database-engineering")), false);

  // The user approves (factory_run.mjs approve does this in a real run).
  const plan = JSON.parse(readFileSync(planPath, "utf8"));
  plan.approval = { approved: true, approvedBy: "Test Owner", approvedAt: "2026-12-17T10:00:00Z" };
  writeFileSync(planPath, JSON.stringify(plan, null, 2));
  batch = await scaffoldBatch({ planPaths: [planPath], repoRoot: repo, roots: [] });
  assert.equal(batch.code, EXIT.ok, batch.results[0].message);

  const skillDir = join(repo, "out/skills/postgresql-database-engineering");
  const skeleton = JSON.parse(readFileSync(join(skillDir, "skill-manifest.json"), "utf8"));
  assert.equal(skeleton.generation.planRef, "run/plans/postgresql-database-engineering.plan.json");
  assert.equal(skeleton.generation.recommendationRef, "run/recommendations.json#R-01");
  assert.equal(skeleton.generation.requirementRef, "run/requirements/postgresql-database-engineering.requirement.json");
  assert.equal(skeleton.generation.approvedBy, "Test Owner");

  const audit = readFileSync(join(repo, "out/skills/.audit/generation-log.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(audit.length, 1);
  assert.equal(audit[0].recommendation, "run/recommendations.json#R-01");
  assert.equal(audit[0].planSha256, sha256(JSON.stringify(JSON.parse(readFileSync(planPath, "utf8")))), "the audit hash identifies the exact approved plan");

  // A skeleton does not pass until an author writes real content.
  assert.equal((await validateSkill(skillDir)).passed, false);
  authorSkeleton(skillDir);
  const result = await validateSkill(skillDir);
  assert.deepEqual(result.findings.filter((f) => f.severity === "error").map((f) => f.code), []);
  assert.equal(result.passed, true);
});

test("batch scaffolding generates approved plans and refuses the rest individually", async () => {
  const repo = tempDir();
  const set = sampleSet();
  set.recommendations[2].status = "proposed";
  const recPath = join(repo, "recommendations.json");
  writeFileSync(recPath, JSON.stringify(set));
  await writePlans({ recommendationsPath: recPath, ids: ["R-01", "R-03"], outDir: join(repo, "run"), repoRoot: repo, outputDir: "out/skills" });
  const approvedPath = join(repo, "run/plans/postgresql-database-engineering.plan.json");
  const pendingPath = join(repo, "run/plans/spring-boot-api-engineering.plan.json");
  const plan = JSON.parse(readFileSync(approvedPath, "utf8"));
  plan.approval = { approved: true, approvedBy: "Test Owner", approvedAt: "2026-12-17T10:00:00Z" };
  writeFileSync(approvedPath, JSON.stringify(plan));
  const batch = await scaffoldBatch({ planPaths: [approvedPath, pendingPath], repoRoot: repo, roots: [] });
  assert.equal(batch.code, EXIT.unapproved, "the summary code reports the refusal");
  assert.equal(batch.results[0].code, EXIT.ok);
  assert.equal(batch.results[1].code, EXIT.unapproved);
  assert.ok(existsSync(join(repo, "out/skills/postgresql-database-engineering/SKILL.md")));
  assert.equal(existsSync(join(repo, "out/skills/spring-boot-api-engineering")), false);
});
