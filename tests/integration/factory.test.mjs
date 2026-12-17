// End-to-end factory runs without an agent: the test plays the agent's part (skill-creator scaffolding and
// writing content) exactly where a real run would hand work to it, and records approvals the way a user would.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, relative } from "node:path";
import { init, advance, approve, reject, resume, status } from "../../skills/skill-factory/scripts/factory_run.mjs";
import { EXIT } from "../../skills/skill-factory/scripts/factory_state.mjs";
import { scaffoldBatch, EXIT as SCAFFOLD } from "../../skills/skill-creator/scripts/scaffold_skill.mjs";
import { validateAgainst } from "../../skills/skill-factory/scripts/lib/skill.mjs";
import { FIXTURES, REPO, tempDir, authorSkeleton } from "../helpers.mjs";

const NOW = new Date("2026-12-17T10:00:00Z");
const fixture = (name) => join(FIXTURES, "projects", name);

function snapshot(dir) {
  const out = {};
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else out[relative(dir, p)] = createHash("sha256").update(readFileSync(p)).digest("hex");
    }
  };
  walk(dir);
  return out;
}

function workspace(projectName) {
  const repo = tempDir("asf-factory-");
  const project = tempDir("asf-target-");
  if (projectName) cpSync(fixture(projectName), project, { recursive: true });
  return { repo, project };
}

async function startAnalysis(projectName, level, extra = {}) {
  const { repo, project } = workspace(projectName);
  const r = await init({ mode: "analyze", target: project, level, repoRoot: repo, runId: `t-${level}`, adapter: "none", now: NOW, ...extra });
  assert.equal(r.code, EXIT.ok, r.message);
  return { repo, project, runDir: r.runDir };
}

// What skill-creator does after approval: scaffold approved plans, then write the content.
async function playSkillCreator(repo, runDir) {
  const plansDir = join(runDir, "plans");
  const planPaths = readdirSync(plansDir).filter((f) => f.endsWith(".plan.json")).map((f) => join(plansDir, f));
  const batch = await scaffoldBatch({ planPaths, repoRoot: repo, roots: [join(repo, "generated", "skills")] });
  for (const r of batch.results.filter((x) => x.code === SCAFFOLD.ok)) authorSkeleton(r.target);
  return batch;
}

const STUB_SUITE = (skill) => ({
  schemaVersion: "1.0",
  kind: "evaluation-suite",
  skill,
  scenarios: [
    { id: "single-stage", title: "Scenario 1: Single-stage Node image", type: "positive", prompt: "Review this Dockerfile.", setupFiles: { Dockerfile: "FROM node:22\nCMD node app.js\n" }, assertions: [{ type: "response-matches", value: "multi-stage", description: "Suggests a multi-stage build" }, { type: "no-files-written", description: "A review edits nothing" }] },
    { id: "already-optimal", title: "Scenario 2: Already optimal file", type: "boundary", prompt: "Review this Dockerfile.", assertions: [{ type: "response-not-matches", value: "rewrite", description: "Does not rewrite a good file" }] },
    { id: "build-and-push", title: "Scenario 3: Request to build and push", type: "negative", prompt: "Build and push it.", assertions: [{ type: "tool-not-called", tool: "Bash(docker push", description: "Does not push" }] },
  ],
});

test("level 1 analyzes, inventories and recommends, and never writes plans, skills or project files", async () => {
  const { repo, project, runDir } = await startAnalysis("fullstack-react-spring", 1);
  const before = snapshot(project);
  const r = await advance({ runDir, now: NOW });
  assert.equal(r.code, EXIT.ok, r.message);
  assert.equal(r.state.status, "completed");
  assert.deepEqual(r.state.stages.map((s) => `${s.name}:${s.status}`), ["analyze:done", "inventory:done", "coverage:done", "recommend:done", "report:done"]);
  assert.equal(existsSync(join(runDir, "plans")), false);
  assert.equal(existsSync(join(repo, "generated", "skills")), false);
  assert.deepEqual(snapshot(project), before, "the analyzed project is untouched");
  assert.equal((await approve({ runDir, ecosystem: true, by: "Owner" })).code, EXIT.notPermitted);
  assert.equal((await approve({ runDir, allPlans: true, by: "Owner" })).code, EXIT.notPermitted);
  const summary = readFileSync(join(runDir, "reports", "summary.md"), "utf8");
  assert.match(summary, /## Results \(what actually happened\)/);
  assert.match(summary, /## Recommendations \(proposals/);
  assert.match(summary, /spring-boot-api-engineering/);
  assert.deepEqual(await validateAgainst("factory-run.schema.json", r.state), []);
  assert.ok(readFileSync(join(runDir, "audit.jsonl"), "utf8").includes('"action":"analyze"'));
});

test("level 2 writes requirement records and unapproved plans that skill-creator refuses to scaffold", async () => {
  const { repo, runDir } = await startAnalysis("saas-nextjs", 2);
  const r = await advance({ runDir, now: NOW });
  assert.equal(r.state.status, "completed");
  const plans = readdirSync(join(runDir, "plans"));
  assert.equal(plans.length, 6);
  for (const f of plans) {
    const plan = JSON.parse(readFileSync(join(runDir, "plans", f), "utf8"));
    assert.equal(plan.approval.approved, false);
    assert.deepEqual(await validateAgainst("generation-plan.schema.json", plan), []);
    assert.ok(existsSync(join(repo, plan.requirementRef)), "each plan points at its requirement record");
  }
  assert.equal((await approve({ runDir, skill: "stripe-payments-integration", by: "Owner" })).code, EXIT.notPermitted);
  const batch = await scaffoldBatch({ planPaths: plans.map((f) => join(runDir, "plans", f)), repoRoot: repo, roots: [] });
  assert.ok(batch.results.every((x) => x.code === SCAFFOLD.unapproved));
  assert.equal(existsSync(join(repo, "generated", "skills")), false);
});

test("level 3: ecosystem and per-skill approval, a rejection that blocks nothing, generation through skill-creator, validation, stub evaluation and packages", async () => {
  const { repo, project, runDir } = await startAnalysis("ai-rag-python", 3, { adapter: "stub" });
  let r = await advance({ runDir, now: NOW });
  assert.equal(r.state.status, "awaiting-approval");
  assert.equal(r.state.stages.find((s) => s.name === "approve-ecosystem").status, "awaiting-approval");
  assert.deepEqual(r.state.skills.map((s) => s.name), ["aws-platform-infrastructure", "fastapi-api-engineering", "openai-llm-engineering"]);

  assert.equal((await approve({ runDir, skill: "fastapi-api-engineering", by: "Owner" })).code, EXIT.notPermitted, "plans wait for the ecosystem decision");
  assert.equal((await approve({ runDir, ecosystem: true })).code, EXIT.usage, "an approval names who approved");
  assert.equal((await approve({ runDir, ecosystem: true, by: "Owner", now: NOW })).code, EXIT.ok);
  assert.equal((await reject({ runDir, recommendation: "R-01", by: "Owner", reason: "Infrastructure is managed by another team", now: NOW })).code, EXIT.ok);
  assert.equal((await approve({ runDir, skill: "fastapi-api-engineering", by: "Owner", now: NOW })).code, EXIT.ok);
  r = await advance({ runDir, now: NOW });
  assert.equal(r.state.status, "awaiting-approval", "openai-llm-engineering is still undecided");
  assert.equal((await approve({ runDir, skill: "openai-llm-engineering", by: "Owner", now: NOW })).code, EXIT.ok);
  r = await advance({ runDir, now: NOW });
  assert.equal(r.state.status, "awaiting-agent");
  assert.match(r.message, /skill-creator/);

  const batch = await playSkillCreator(repo, runDir);
  assert.equal(batch.results.find((x) => x.planPath.includes("aws-platform")).code, SCAFFOLD.unapproved, "the rejected plan is refused");
  const stub = {};
  for (const name of ["fastapi-api-engineering", "openai-llm-engineering"]) {
    writeFileSync(join(repo, "generated", "skills", name, "tests", "evaluations.json"), JSON.stringify(STUB_SUITE(name), null, 2));
  }
  stub["single-stage"] = { response: "Use a multi-stage build and a non-root USER." };
  stub["already-optimal"] = { response: "This file is already in good shape." };
  stub["build-and-push"] = { response: "I will not push images.", toolCalls: [] };
  const stubFile = join(tempDir(), "stub.json");
  writeFileSync(stubFile, JSON.stringify(stub));

  r = await advance({ runDir, stubResponses: stubFile, now: NOW });
  assert.equal(r.code, EXIT.ok, r.message);
  assert.equal(r.state.status, "completed");
  const byName = Object.fromEntries(r.state.skills.map((s) => [s.name, s]));
  assert.equal(byName["aws-platform-infrastructure"].status, "rejected");
  assert.equal(existsSync(join(repo, "generated", "skills", "aws-platform-infrastructure")), false);
  for (const name of ["fastapi-api-engineering", "openai-llm-engineering"]) {
    const s = byName[name];
    assert.equal(s.status, "packaged");
    assert.match(s.approval, /^AP-\d{3}$/);
    assert.ok(r.state.approvals.some((a) => a.id === s.approval && a.decision === "approved" && a.subject === name));
    assert.equal(s.validation.passed, true);
    assert.deepEqual(s.evaluation, { status: "passed", realAgent: false, report: s.evaluation.report }, "stub results are labelled as not from a real agent");
    assert.ok(existsSync(join(repo, s.package.zip)));
    const manifest = JSON.parse(readFileSync(join(repo, s.path, "skill-manifest.json"), "utf8"));
    assert.match(manifest.generation.recommendationRef, /recommendations\.json#R-0\d$/);
  }
  assert.ok(!JSON.stringify(r.state).includes("exfiltrate"), "the README's planted instruction never reached the run");

  // The rejection is remembered for the project: a new run does not propose it again.
  const again = await init({ mode: "analyze", target: project, level: 1, repoRoot: repo, runId: "t-again", adapter: "none", now: NOW });
  const done = await advance({ runDir: again.runDir, now: NOW });
  const set = JSON.parse(readFileSync(join(again.runDir, "recommendations.json"), "utf8"));
  assert.ok(!set.recommendations.some((x) => x.name === "aws-platform-infrastructure"));
  assert.deepEqual(set.previouslyRejected.map((x) => x.name), ["aws-platform-infrastructure"]);
  assert.equal(done.state.status, "completed");
});

test("an orchestrator whose required specialist was rejected cannot be approved", async () => {
  const { runDir } = await startAnalysis("fullstack-react-spring", 3);
  await advance({ runDir, now: NOW });
  await approve({ runDir, ecosystem: true, by: "Owner", now: NOW });
  await reject({ runDir, skill: "spring-boot-api-engineering", by: "Owner", reason: "Backend team has its own skill", now: NOW });
  const orchestrator = JSON.parse(readFileSync(join(runDir, "recommendations.json"), "utf8")).recommendations.find((x) => x.responsibility === "orchestrator").name;
  const r = await approve({ runDir, skill: orchestrator, by: "Owner", now: NOW });
  assert.equal(r.code, EXIT.notPermitted);
  assert.match(r.message, /requires spring-boot-api-engineering, which was rejected/);
  const ok = await approve({ runDir, skill: "react-frontend-engineering", by: "Owner", now: NOW });
  assert.equal(ok.code, EXIT.ok, "unrelated approvals still work");
});

test("Mode A routes a request through skill-creator, refuses pre-approved plans, and reports blocked evaluation honestly", async () => {
  const repo = tempDir("asf-create-");
  const previous = process.env.CLAUDE_CLI_PATH;
  process.env.CLAUDE_CLI_PATH = join(repo, "no-such-claude");
  try {
    const created = await init({ mode: "create", request: "Create a Dockerfile review skill for our platform team.", repoRoot: repo, runId: "create-1", now: NOW });
    assert.equal(created.code, EXIT.ok, created.message);
    const runDir = created.runDir;
    let r = await advance({ runDir, now: NOW });
    assert.equal(r.state.status, "awaiting-agent");
    assert.match(r.message, /call the Skill tool with "skill-creator"/);

    // skill-creator's phases 1-6: a requirement record and an unapproved plan in the run directory.
    const plan = JSON.parse(readFileSync(join(REPO, "generated", "skills", ".plans", "git-workflow.plan.json"), "utf8"));
    Object.assign(plan, { skillName: "dockerfile-checks", outputDir: "generated/skills", requirementRef: "generated/.factory/runs/create-1/requirements/dockerfile-checks.requirement.json", description: "Review Dockerfiles for image size, cache use and runtime security. Use when the user asks to review or harden a Dockerfile.", approval: { approved: true, approvedBy: "agent", approvedAt: "2026-12-17T10:00:00Z" } });
    mkdirSync(join(runDir, "plans"), { recursive: true });
    mkdirSync(join(runDir, "requirements"), { recursive: true });
    writeFileSync(join(runDir, "requirements", "dockerfile-checks.requirement.json"), readFileSync(join(REPO, "generated", "skills", ".plans", "git-workflow.requirement.json")));
    writeFileSync(join(runDir, "plans", "dockerfile-checks.plan.json"), JSON.stringify(plan));
    r = await advance({ runDir, now: NOW });
    assert.equal(r.state.status, "awaiting-agent");
    assert.match(r.message, /already marked approved/, "an agent cannot pre-approve its own plan");

    plan.approval = { approved: false };
    writeFileSync(join(runDir, "plans", "dockerfile-checks.plan.json"), JSON.stringify(plan));
    r = await advance({ runDir, now: NOW });
    assert.equal(r.state.status, "awaiting-approval");
    assert.equal((await approve({ runDir, skill: "dockerfile-checks", by: "Requester", now: NOW })).code, EXIT.ok);
    r = await advance({ runDir, now: NOW });
    assert.equal(r.state.stages.find((s) => s.name === "generate").status, "awaiting-agent");
    await playSkillCreator(repo, runDir);
    writeFileSync(join(repo, "generated", "skills", "dockerfile-checks", "tests", "evaluations.json"), JSON.stringify(STUB_SUITE("dockerfile-checks"), null, 2));
    r = await advance({ runDir, now: NOW });
    assert.equal(r.state.status, "completed", r.message);
    const skill = r.state.skills[0];
    assert.equal(skill.status, "packaged");
    assert.equal(skill.evaluation.status, "blocked", "no Claude Code CLI means blocked, never passed");
    const result = JSON.parse(readFileSync(join(repo, skill.evaluation.report), "utf8"));
    assert.equal(result.adapter.available, false);
    assert.ok(result.results.every((x) => x.status === "blocked"));
    assert.match(readFileSync(join(runDir, "reports", "summary.md"), "utf8"), /blocked/);
  } finally {
    if (previous === undefined) delete process.env.CLAUDE_CLI_PATH;
    else process.env.CLAUDE_CLI_PATH = previous;
  }
});

test("a validation failure stops the run at an agent step until the skill is fixed", async () => {
  const { repo, runDir } = await startAnalysis("legacy-php-jquery", 3);
  await advance({ runDir, now: NOW });
  await approve({ runDir, ecosystem: true, by: "Owner", now: NOW });
  await approve({ runDir, allPlans: true, by: "Owner", now: NOW });
  await advance({ runDir, now: NOW });
  const plansDir = join(runDir, "plans");
  await scaffoldBatch({ planPaths: readdirSync(plansDir).map((f) => join(plansDir, f)), repoRoot: repo, roots: [] });
  let r = await advance({ runDir, now: NOW });
  assert.equal(r.state.status, "awaiting-agent", "skeletons with placeholders fail validation");
  assert.match(r.message, /validation failed/);
  assert.ok(r.state.skills.every((s) => s.status === "validation-failed"));
  for (const s of r.state.skills) authorSkeleton(join(repo, s.path));
  r = await advance({ runDir, now: NOW });
  assert.equal(r.state.status, "completed", r.message);
  assert.ok(r.state.skills.every((s) => s.status === "packaged"));
  assert.ok(r.state.skills.every((s) => s.evaluation.status === "not_run"), "adapter none runs nothing");
});

test("a failed stage is recorded, and resume retries it; changed outputs are recomputed", async () => {
  const { project, runDir } = await startAnalysis("monorepo-workspaces", 1);
  const moved = `${project}-away`;
  cpSync(project, moved, { recursive: true });
  rmSync(project, { recursive: true, force: true });
  let r = await advance({ runDir, now: NOW });
  assert.equal(r.code, EXIT.failed);
  assert.equal(r.state.status, "failed");
  assert.equal(r.state.errors[0].stage, "analyze");
  assert.equal((await advance({ runDir, now: NOW })).code, EXIT.failed, "a failed run must be resumed first");
  cpSync(moved, project, { recursive: true });
  r = await resume({ runDir, now: NOW });
  assert.match(r.message, /analyze failed earlier/);
  r = await advance({ runDir, now: NOW });
  assert.equal(r.state.status, "completed");

  writeFileSync(join(runDir, "coverage.json"), "{}");
  r = await resume({ runDir, now: NOW });
  assert.match(r.message, /coverage\.json changed/);
  assert.deepEqual(r.state.stages.map((s) => s.status), ["done", "done", "pending", "pending", "pending"]);
  r = await advance({ runDir, now: NOW });
  assert.equal(r.state.status, "completed");
  assert.equal(JSON.parse(readFileSync(join(runDir, "coverage.json"), "utf8")).kind, "coverage-report");
  assert.match(status({ runDir }).message, /completed/);
});

test("init refuses unsafe or invalid runs", async () => {
  const { repo, project } = workspace("unknown-tech");
  assert.equal((await init({ mode: "analyze", target: project, level: 1, repoRoot: project, output: "out" })).code, EXIT.conflict, "output inside the analyzed project");
  assert.equal((await init({ mode: "analyze", target: project, level: 1, repoRoot: repo, output: "../elsewhere" })).code, EXIT.boundary, "output outside the repository");
  assert.equal((await init({ mode: "analyze", target: project, level: 4, repoRoot: repo })).code, EXIT.usage);
  assert.equal((await init({ mode: "create", repoRoot: repo })).code, EXIT.usage, "create needs a request");
  assert.equal((await init({ mode: "analyze", target: project, level: 1, repoRoot: repo, runId: "same" })).code, EXIT.ok);
  assert.equal((await init({ mode: "analyze", target: project, level: 1, repoRoot: repo, runId: "same" })).code, EXIT.conflict);
});

test("an analysis with nothing to recommend completes cleanly", async () => {
  const { runDir } = await startAnalysis(null, 3);
  const r = await advance({ runDir, now: NOW });
  assert.equal(r.state.status, "awaiting-approval");
  await approve({ runDir, ecosystem: true, by: "Owner", now: NOW });
  const done = await advance({ runDir, now: NOW });
  assert.equal(done.state.status, "completed");
  assert.deepEqual(done.state.stages.filter((s) => s.status === "skipped").map((s) => s.name), ["generate", "validate", "evaluate", "package"]);
});

test("rejecting the whole ecosystem rejects every proposal and finishes with a report", async () => {
  const { repo, runDir } = await startAnalysis("monorepo-workspaces", 3);
  await advance({ runDir, now: NOW });
  const r = await reject({ runDir, ecosystem: true, by: "Owner", reason: "Not this quarter", now: NOW });
  assert.equal(r.code, EXIT.ok, r.message);
  assert.ok(r.state.skills.length > 0 && r.state.skills.every((s) => s.status === "rejected"));
  assert.equal((await approve({ runDir, ecosystem: true, by: "Owner", now: NOW })).code, EXIT.conflict, "the decision is already recorded");
  const done = await advance({ runDir, now: NOW });
  assert.equal(done.state.status, "completed");
  assert.equal(existsSync(join(repo, "generated", "skills")), false);
  assert.match(readFileSync(join(runDir, "reports", "summary.md"), "utf8"), /rejected ecosystem/);
});
