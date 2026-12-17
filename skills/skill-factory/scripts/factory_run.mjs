#!/usr/bin/env node
// skill-factory's run engine (ADR 0005). Commands: init, advance, approve, reject, resume, status.
// Deterministic stages run here through the same library functions the specialists' scripts use; agent stages
// (author, generate) and approval stages stop and report what is needed. The execution level is enforced by
// the stage list: a level 1 or 2 run has no approval or generation stages, and approve is refused there.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs, runCli } from "./lib/findings.mjs";
import { SKILL_ROOT, validateAgainst } from "./lib/skill.mjs";
import { analyzeProject } from "./lib/analyzer.mjs";
import { resolveRoot } from "./lib/safe-fs.mjs";
import { buildInventory, projectSkillRoots } from "./lib/inventory.mjs";
import { computeCoverage } from "./lib/coverage.mjs";
import { loadRejected, projectKeyFor, recommend, recordRejection } from "./lib/recommend.mjs";
import { planRecommendations } from "./lib/requirements.mjs";
import { runSuite } from "./lib/evaluation.mjs";
import { createStubAdapter } from "./lib/adapters/stub.mjs";
import { createClaudeCodeAdapter } from "./lib/adapters/claude-code-cli.mjs";
import { validateSkill } from "./validate_skill.mjs";
import { packageSkill } from "./package_skill.mjs";
import {
  AGENT_STAGES, APPROVAL_STAGES, EXIT, audit, currentStage, isInsideDir, loadState, newRunId, nextApprovalId, nowIso,
  outputsFor, rejectedListPath, relTo, runPaths, saveState, sha256, sha256File, stage, stagesFor,
} from "./factory_state.mjs";

const FACTORY_SKILLS = dirname(SKILL_ROOT);
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
const writeJson = (p, doc) => {
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, `${JSON.stringify(doc, null, 2)}\n`);
};
async function writeValidated(p, schema, doc) {
  const errors = await validateAgainst(schema, doc);
  if (errors.length) throw Object.assign(new Error(`${basename(p)} does not match ${schema}: ${errors.slice(0, 5).map((e) => `${e.path} ${e.message}`).join("; ")}`), { code: "invalid-output" });
  writeJson(p, doc);
}

// ---- init ------------------------------------------------------------------------------------------------------

export async function init({ mode, level, target, request, output = "generated", repoRoot = process.cwd(), runId, adapter = "claude-code-cli", allowAgentExecution = false, skillRoots = [], now = new Date() }) {
  if (!["analyze", "create"].includes(mode)) return { code: EXIT.usage, message: "--mode must be analyze or create" };
  const root = resolve(repoRoot);
  const outputDir = resolve(root, output);
  if (!isInsideDir(root, outputDir)) return { code: EXIT.boundary, message: `the output directory ${outputDir} must be inside the repository root ${root}, where skill-creator may write` };
  if (!["claude-code-cli", "stub", "none"].includes(adapter)) return { code: EXIT.usage, message: "--adapter must be claude-code-cli, stub or none" };
  let lvl = null;
  let targetInfo;
  if (mode === "analyze") {
    lvl = Number(level);
    if (![1, 2, 3].includes(lvl)) return { code: EXIT.usage, message: "--level must be 1 (analyze only), 2 (analyze and propose) or 3 (analyze and create)" };
    if (!target) return { code: EXIT.usage, message: "--target is required in analyze mode" };
    const targetRoot = resolveRoot(target);
    if (isInsideDir(targetRoot, outputDir)) return { code: EXIT.conflict, message: `refusing to write inside the analyzed project: ${outputDir} is inside ${targetRoot}` };
    targetInfo = { name: basename(targetRoot), path: targetRoot, projectKey: projectKeyFor({ target: { name: basename(targetRoot), path: targetRoot } }) };
  } else if (!request || request.trim().length < 5) return { code: EXIT.usage, message: "--request is required in create mode" };
  const id = runId || newRunId(mode, now);
  const runDir = join(outputDir, ".factory", "runs", id);
  if (existsSync(runDir)) return { code: EXIT.conflict, message: `run ${id} already exists at ${runDir}` };
  mkdirSync(runDir, { recursive: true });
  const state = {
    schemaVersion: "1.0",
    kind: "factory-run",
    runId: id,
    mode,
    level: lvl,
    status: "in-progress",
    createdAt: nowIso(now),
    updatedAt: nowIso(now),
    repoRoot: root,
    outputDir,
    ...(mode === "analyze" ? { target: targetInfo } : { request: request.trim() }),
    adapter,
    executionAuthorized: Boolean(allowAgentExecution),
    stages: stagesFor(mode, lvl).map((name) => ({ name, status: "pending" })),
    approvals: [],
    skills: [],
    errors: [],
  };
  if (skillRoots.length) writeJson(join(runDir, "skill-roots.json"), { roots: skillRoots.map((r) => resolve(r)) });
  await saveState(runDir, state, now);
  audit(runDir, { action: "init", mode, level: lvl, target: targetInfo?.path, adapter, executionAuthorized: Boolean(allowAgentExecution) }, now);
  return { code: EXIT.ok, runDir, state, message: `created ${mode === "analyze" ? `level ${lvl} analysis` : "skill creation"} run ${id} at ${runDir}` };
}

// ---- stage executors -------------------------------------------------------------------------------------------

const plansFor = (state, runDir) => state.skills.filter((s) => s.plan).map((s) => ({ skill: s, path: resolve(state.repoRoot, s.plan) })).filter((x) => existsSync(x.path));

const EXECUTORS = {
  async analyze(state, runDir, { now }) {
    const p = runPaths(runDir);
    const { profile, architecture } = analyzeProject(state.target.path, { now });
    await writeValidated(p.profile, "project-profile.schema.json", profile);
    await writeValidated(p.architecture, "architecture-report.schema.json", architecture);
    audit(runDir, { action: "analyze", target: state.target.path, filesSeen: profile.stats.filesSeen, filesRead: profile.stats.filesRead, findings: profile.findings.length, warnings: profile.warnings.length, redactions: profile.stats.redactions }, now);
    return { outputs: [p.profile, p.architecture], executedBy: "project-analyzer library (analyzer.mjs)", message: `${profile.findings.length} findings, ${profile.technologies.length} technologies, ${architecture.unknowns.length} unknowns` };
  },
  async inventory(state, runDir, { now }) {
    const p = runPaths(runDir);
    const extra = existsSync(join(runDir, "skill-roots.json")) ? readJson(join(runDir, "skill-roots.json")).roots : [];
    const inv = buildInventory([...projectSkillRoots(state.target.path), ...extra, FACTORY_SKILLS], { factoryRoots: [FACTORY_SKILLS], projectDir: state.target.path, now });
    await writeValidated(p.inventory, "skill-inventory.schema.json", inv);
    return { outputs: [p.inventory], executedBy: "skill-discovery library (inventory.mjs)", message: `${inv.skills.length} skills, ${inv.checkouts.length} checkouts` };
  },
  async coverage(state, runDir) {
    const p = runPaths(runDir);
    const cov = computeCoverage(readJson(p.profile), readJson(p.inventory));
    await writeValidated(p.coverage, "coverage-report.schema.json", cov);
    return { outputs: [p.coverage], executedBy: "skill-discovery library (coverage.mjs)", message: Object.entries(cov.summary).map(([k, v]) => `${v} ${k}`).join(", ") };
  },
  async recommend(state, runDir) {
    const p = runPaths(runDir);
    const rejected = loadRejected(rejectedListPath(state.outputDir, state.target.projectKey));
    const set = recommend({ profile: readJson(p.profile), architecture: readJson(p.architecture), coverage: readJson(p.coverage), inventory: readJson(p.inventory), rejected });
    await writeValidated(p.recommendations, "recommendation-set.schema.json", set);
    if (!set.dependencyGraph.valid) throw Object.assign(new Error(`the recommended dependency graph is invalid: ${set.dependencyGraph.problems.join("; ")}`), { code: "invalid-dependency-graph" });
    state.skills = set.recommendations.filter((r) => r.action === "create").map((r) => ({ name: r.name, recommendation: r.id, status: "proposed" }));
    return { outputs: [p.recommendations], executedBy: "skill-discovery library (recommend.mjs)", message: `${set.recommendations.length} recommendation(s), ${set.previouslyRejected.length} previously rejected` };
  },
  async propose(state, runDir) {
    const p = runPaths(runDir);
    const set = readJson(p.recommendations);
    const ids = state.skills.filter((s) => s.status !== "rejected").map((s) => s.recommendation);
    const results = await planRecommendations(set, ids, {
      runId: state.runId,
      recommendationsRef: relTo(state.repoRoot, p.recommendations),
      requirementsDir: relTo(state.repoRoot, p.requirements),
      outputDir: relTo(state.repoRoot, join(state.outputDir, "skills")),
    });
    const outputs = [];
    for (const r of results.filter((x) => x.plan)) {
      const req = join(p.requirements, `${r.name}.requirement.json`);
      const plan = join(p.plans, `${r.name}.plan.json`);
      for (const f of [req, plan]) if (existsSync(f)) throw Object.assign(new Error(`${f} already exists; plans are never overwritten`), { code: "conflict" });
      writeJson(req, r.requirement);
      writeJson(plan, r.plan);
      outputs.push(req, plan);
      Object.assign(state.skills.find((s) => s.name === r.name), { requirement: relTo(state.repoRoot, req), plan: relTo(state.repoRoot, plan) });
    }
    return { outputs, executedBy: "skill-creator library (requirements.mjs)", message: `${results.filter((x) => x.plan).length} requirement record(s) and unapproved plan(s)` };
  },
  async validate(state, runDir) {
    const p = runPaths(runDir);
    const outputs = [];
    const failing = [];
    for (const s of state.skills.filter((x) => ["generated", "validated", "validation-failed"].includes(x.status))) {
      const dir = resolve(state.repoRoot, s.path);
      const r = await validateSkill(dir);
      const report = join(p.validation, `${s.name}.json`);
      writeJson(report, { skill: s.name, path: s.path, passed: r.passed, verdict: r.verdict, score: r.score, automatedScore: r.automatedScore, critical: r.critical, summary: r.summary, findings: r.findings.filter((f) => f.severity !== "info") });
      outputs.push(report);
      s.validation = { passed: r.passed, verdict: r.verdict, errors: r.summary.errors, warnings: r.summary.warnings, report: relTo(state.repoRoot, report) };
      s.status = r.passed ? "validated" : "validation-failed";
      if (!r.passed) failing.push(`${s.name} (${r.summary.errors} error(s)${r.critical.length ? `, critical: ${r.critical.join(", ")}` : ""})`);
    }
    if (failing.length) return { outputs, awaiting: "awaiting-agent", message: `validation failed for ${failing.join("; ")}. Fix the content with skill-creator (phase 8), then run advance again.` };
    return { outputs, executedBy: "skill-validator library (validate_skill.mjs)", message: `${outputs.length} skill(s) validated` };
  },
  async evaluate(state, runDir, { stubResponses }) {
    const p = runPaths(runDir);
    if (state.adapter === "none") {
      for (const s of state.skills.filter((x) => x.status === "validated")) s.evaluation = { status: "not_run", realAgent: false, report: "" };
      return { outputs: [], executedBy: "none", message: "evaluation adapter none: scenarios not run" };
    }
    const adapter = state.adapter === "stub" ? createStubAdapter(stubResponses ? readJson(stubResponses) : {}) : createClaudeCodeAdapter();
    const outputs = [];
    for (const s of state.skills.filter((x) => x.status === "validated")) {
      const dir = resolve(state.repoRoot, s.path);
      const suitePath = join(dir, "tests", "evaluations.json");
      const report = join(p.evaluation, `${s.name}.json`);
      let result;
      if (existsSync(suitePath)) {
        result = await runSuite({ skillDir: dir, suite: readJson(suitePath), adapter, allowExecution: state.executionAuthorized });
      } else {
        const probe = await adapter.probe();
        result = { schemaVersion: "1.0", kind: "evaluation-result", skill: s.name, suiteRef: "tests/evaluations.json (missing)", adapter: { name: adapter.name, realAgent: adapter.realAgent, available: probe.available, ...(probe.reason ? { reason: probe.reason } : {}) }, executionAuthorized: state.executionAuthorized, startedAt: nowIso(), finishedAt: nowIso(), results: [], summary: { passed: 0, failed: 0, blocked: 0, not_run: 0 } };
      }
      await writeValidated(report, "evaluation-result.schema.json", result);
      outputs.push(report);
      const { passed, failed, blocked, not_run: notRun } = result.summary;
      const total = passed + failed + blocked + notRun;
      const status = !total ? "not_run" : failed ? "failed" : passed === total ? "passed" : blocked === total ? "blocked" : notRun === total ? "not_run" : "partial";
      s.evaluation = { status, realAgent: result.adapter.realAgent, report: relTo(state.repoRoot, report) };
    }
    return { outputs, executedBy: `evaluation runner (${adapter.name})`, message: `${outputs.length} evaluation report(s)` };
  },
  async package(state, runDir) {
    const p = runPaths(runDir);
    const outputs = [];
    for (const s of state.skills.filter((x) => x.status === "validated")) {
      const r = await packageSkill(resolve(state.repoRoot, s.path), { outDir: p.packages });
      if (!r.ok) throw Object.assign(new Error(`packaging ${s.name} failed: ${r.message}`), { code: "package-failed" });
      s.package = { zip: relTo(state.repoRoot, r.zipPath), sha256: r.audit.archive.sha256 };
      s.status = "packaged";
      outputs.push(r.zipPath);
    }
    return { outputs, executedBy: "package_skill.mjs", message: `${outputs.length} package(s)` };
  },
  async report(state, runDir) {
    const p = runPaths(runDir);
    const file = join(p.reports, "summary.md");
    mkdirSync(p.reports, { recursive: true });
    writeFileSync(file, summaryMarkdown(state, runDir));
    return { outputs: [file], executedBy: "factory_run.mjs", message: `report written to ${file}` };
  },
};

// Agent and approval stages: return { done } or { awaiting, message }.
const GATES = {
  async author(state, runDir) {
    const p = runPaths(runDir);
    const plans = existsSync(p.plans) ? readdirSync(p.plans).filter((f) => f.endsWith(".plan.json")) : [];
    if (!plans.length) {
      return { awaiting: "awaiting-agent", message: `call the Skill tool with "skill-creator" for this request, and have it write the requirement record to ${p.requirements} and the generation plan to ${p.plans} (its phases 1 to 6, stopping before approval). Then run advance again.` };
    }
    for (const f of plans) {
      const plan = readJson(join(p.plans, f));
      const errors = await validateAgainst("generation-plan.schema.json", plan);
      if (errors.length) return { awaiting: "awaiting-agent", message: `${f} is not a valid plan: ${errors.slice(0, 3).map((e) => `${e.path} ${e.message}`).join("; ")}` };
      if (plan.approval.approved) return { awaiting: "awaiting-agent", message: `${f} is already marked approved; approval is recorded only by factory_run.mjs approve. Set approval.approved to false.` };
      if (!state.skills.some((s) => s.name === plan.skillName)) {
        const req = plan.requirementRef && existsSync(resolve(state.repoRoot, plan.requirementRef)) ? plan.requirementRef : undefined;
        state.skills.push({ name: plan.skillName, status: "proposed", plan: relTo(state.repoRoot, join(p.plans, f)), ...(req ? { requirement: req } : {}) });
      }
    }
    return { done: true, outputs: plans.map((f) => join(p.plans, f)), message: `${plans.length} plan(s) ready for approval` };
  },
  async "approve-ecosystem"(state) {
    const decision = state.approvals.find((a) => a.scope === "ecosystem");
    if (!decision) return { awaiting: "awaiting-approval", message: `present recommendations.json to the user, then record the decision with approve --ecosystem --by <name> (or reject individual recommendations first with reject --recommendation <R-id>).` };
    return { done: true, message: `ecosystem ${decision.decision} by ${decision.by}` };
  },
  async "approve-plans"(state) {
    const open = state.skills.filter((s) => s.status === "proposed");
    if (open.length) return { awaiting: "awaiting-approval", message: `waiting for a decision on ${open.map((s) => s.name).join(", ")}: approve --skill <name> (or --all-plans) --by <name>, or reject --skill <name> --reason <text> --by <name>.` };
    return { done: true, message: `${state.skills.filter((s) => s.status === "approved").length} approved, ${state.skills.filter((s) => s.status === "rejected").length} rejected` };
  },
  async generate(state, runDir) {
    const missing = [];
    for (const s of state.skills.filter((x) => x.status === "approved")) {
      const planPath = resolve(state.repoRoot, s.plan);
      const plan = readJson(planPath);
      const outDir = resolve(state.repoRoot, plan.outputDir);
      const target = join(outDir, plan.skillName);
      const log = join(outDir, ".audit", "generation-log.jsonl");
      const hash = sha256(JSON.stringify(plan));
      const record = existsSync(log) && readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)).find((r) => r.skill === plan.skillName && r.planSha256 === hash);
      if (existsSync(target) && record) {
        s.status = "generated";
        s.path = relTo(state.repoRoot, target);
      } else missing.push(plan.skillName);
    }
    if (missing.length) {
      return { awaiting: "awaiting-agent", message: `call the Skill tool with "skill-creator" to generate ${missing.join(", ")}: node <skill-creator>/scripts/scaffold_skill.mjs --plans ${relTo(state.repoRoot, runPaths(runDir).plans)}, then write the content (its phases 7 to 9). A skill counts as generated only when skill-creator's audit log holds the exact approved plan hash. Then run advance again.` };
    }
    return { done: true, message: `${state.skills.filter((x) => x.status === "generated").length} skill(s) generated through skill-creator` };
  },
};

// ---- advance / resume / status ---------------------------------------------------------------------------------

export async function advance({ runDir, step = false, stubResponses, now = new Date() }) {
  const state = loadState(runDir);
  if (state.status === "completed") return { code: EXIT.ok, state, message: "run already completed" };
  if (state.status === "failed") return { code: EXIT.failed, state, message: "the run has a failed stage; run resume first" };
  let progressed = 0;
  for (;;) {
    const current = currentStage(state);
    if (!current) {
      state.status = "completed";
      await saveState(runDir, state, now);
      audit(runDir, { action: "complete" }, now);
      return { code: EXIT.ok, state, message: "run completed" };
    }
    const nothingToDo = ["generate", "validate", "evaluate", "package"].includes(current.name) && !state.skills.some((s) => ["approved", "generated", "validated", "validation-failed", "packaged"].includes(s.status));
    if (nothingToDo) {
      Object.assign(current, { status: "skipped", message: "no approved skills" });
      continue;
    }
    current.startedAt ||= nowIso(now);
    try {
      if (AGENT_STAGES.has(current.name) || APPROVAL_STAGES.has(current.name)) {
        const r = await GATES[current.name](state, runDir);
        if (r.awaiting) {
          Object.assign(current, { status: r.awaiting, message: r.message });
          state.status = r.awaiting;
          await saveState(runDir, state, now);
          return { code: EXIT.ok, state, message: r.message };
        }
        Object.assign(current, { status: "done", finishedAt: nowIso(now), message: r.message, ...(r.outputs ? { outputs: outputsFor(runDir, r.outputs) } : {}) });
      } else {
        const r = await EXECUTORS[current.name](state, runDir, { now, stubResponses });
        if (r.awaiting) {
          Object.assign(current, { status: r.awaiting, message: r.message, outputs: outputsFor(runDir, r.outputs || []) });
          state.status = r.awaiting;
          await saveState(runDir, state, now);
          return { code: EXIT.ok, state, message: r.message };
        }
        Object.assign(current, { status: "done", finishedAt: nowIso(now), executedBy: r.executedBy, message: r.message, outputs: outputsFor(runDir, r.outputs) });
      }
      state.status = "in-progress";
      audit(runDir, { action: "stage", stage: current.name, message: current.message }, now);
      await saveState(runDir, state, now);
      progressed++;
      if (step) return { code: EXIT.ok, state, message: `${current.name}: ${current.message}` };
    } catch (err) {
      Object.assign(current, { status: "failed", message: err.message });
      state.status = "failed";
      state.errors.push({ stage: current.name, code: err.code || "stage-error", message: err.message, at: nowIso(now) });
      await saveState(runDir, state, now);
      audit(runDir, { action: "stage-failed", stage: current.name, error: err.message }, now);
      return { code: EXIT.failed, state, message: `${current.name} failed: ${err.message}` };
    }
    if (progressed > 50) throw new Error("advance made no progress");
  }
}

// Re-checks recorded outputs; a changed or missing output resets its stage and every later one.
export async function resume({ runDir, now = new Date() }) {
  const state = loadState(runDir);
  const changes = [];
  let resetFrom = -1;
  state.stages.forEach((s, i) => {
    if (s.status === "failed") {
      changes.push(`${s.name} failed earlier; it will be retried`);
      if (resetFrom < 0) resetFrom = i;
    }
    for (const o of s.status === "done" ? s.outputs || [] : []) {
      const p = join(runDir, o.path);
      if (!existsSync(p) || sha256File(p) !== o.sha256) {
        changes.push(`${o.path} ${existsSync(p) ? "changed" : "is missing"} since ${s.name} recorded it`);
        if (resetFrom < 0 || i < resetFrom) resetFrom = i;
      }
    }
  });
  if (resetFrom >= 0) {
    for (const s of state.stages.slice(resetFrom)) if (!APPROVAL_STAGES.has(s.name) || s.status === "failed") Object.assign(s, { status: "pending", message: "reset by resume" });
  }
  if (state.status !== "completed" || resetFrom >= 0) state.status = "in-progress";
  await saveState(runDir, state, now);
  audit(runDir, { action: "resume", changes }, now);
  const next = currentStage(state);
  return { code: EXIT.ok, state, changes, message: changes.length ? `resume: ${changes.join("; ")}. Next stage: ${next?.name ?? "none"}` : `nothing changed; next stage: ${next?.name ?? "none (completed)"}` };
}

export function status({ runDir }) {
  const state = loadState(runDir);
  const next = currentStage(state);
  return { code: EXIT.ok, state, message: `${state.runId}: ${state.status}${next ? `; next stage ${next.name}${next.message ? `: ${next.message}` : ""}` : ""}` };
}

// ---- approve / reject ------------------------------------------------------------------------------------------

export async function approve({ runDir, ecosystem = false, skill, allPlans = false, by, note, now = new Date() }) {
  const state = loadState(runDir);
  if (!by) return { code: EXIT.usage, message: "--by <name of the person approving> is required" };
  const hasPlanGate = Boolean(stage(state, "approve-plans"));
  if (!hasPlanGate) return { code: EXIT.notPermitted, message: `a level ${state.level} run cannot approve generation; only level 3 analysis or a create run can` };
  if (ecosystem) {
    if (!stage(state, "approve-ecosystem")) return { code: EXIT.notPermitted, message: "this run has no ecosystem approval step" };
    if (stage(state, "recommend")?.status !== "done") return { code: EXIT.notPermitted, message: "nothing to approve yet: recommendations have not been produced" };
    if (state.approvals.some((a) => a.scope === "ecosystem")) return { code: EXIT.conflict, message: "the ecosystem decision is already recorded" };
    const id = nextApprovalId(state);
    state.approvals.push({ id, scope: "ecosystem", subject: "recommendations.json", decision: "approved", by, at: nowIso(now), ...(note ? { note } : {}) });
    await saveState(runDir, state, now);
    audit(runDir, { action: "approve", scope: "ecosystem", id, by }, now);
    return { code: EXIT.ok, state, message: `ecosystem approved (${id}); each plan still needs its own approval` };
  }
  if (stage(state, "approve-ecosystem") && !state.approvals.some((a) => a.scope === "ecosystem" && a.decision === "approved")) return { code: EXIT.notPermitted, message: "approve the ecosystem first (approve --ecosystem)" };
  const targets = allPlans ? state.skills.filter((s) => s.status === "proposed") : state.skills.filter((s) => s.name === skill);
  if (!targets.length) return { code: EXIT.usage, message: allPlans ? "no proposed plans to approve" : `no skill named ${skill} in this run` };
  const refused = [];
  for (const s of targets) {
    if (s.status !== "proposed") {
      refused.push(`${s.name} is ${s.status}`);
      continue;
    }
    if (!s.plan || !existsSync(resolve(state.repoRoot, s.plan))) {
      refused.push(`${s.name} has no plan yet`);
      continue;
    }
    const planPath = resolve(state.repoRoot, s.plan);
    const plan = readJson(planPath);
    const rejectedDeps = (plan.architecture.dependencies || []).filter((d) => d.kind === "required" && state.skills.some((x) => x.name === d.name && x.status === "rejected"));
    if (rejectedDeps.length) {
      refused.push(`${s.name} requires ${rejectedDeps.map((d) => d.name).join(", ")}, which was rejected; approve that skill or reject this one`);
      continue;
    }
    const id = nextApprovalId(state);
    plan.approval = { approved: true, approvedBy: by, approvedAt: nowIso(now), notes: `factory run ${state.runId}, approval ${id}${note ? `: ${note}` : ""}` };
    const errors = await validateAgainst("generation-plan.schema.json", plan);
    if (errors.length) {
      refused.push(`${s.name}: plan invalid (${errors[0].path} ${errors[0].message})`);
      continue;
    }
    writeJson(planPath, plan);
    state.approvals.push({ id, scope: "plan", subject: s.name, decision: "approved", by, at: nowIso(now), ...(note ? { note } : {}) });
    Object.assign(s, { status: "approved", approval: id });
    audit(runDir, { action: "approve", scope: "plan", skill: s.name, id, by, planSha256: sha256(JSON.stringify(plan)) }, now);
  }
  await saveState(runDir, state, now);
  const approved = targets.filter((s) => s.status === "approved").map((s) => s.name);
  return { code: refused.length && !approved.length ? EXIT.notPermitted : EXIT.ok, state, message: `${approved.length ? `approved: ${approved.join(", ")}` : "nothing approved"}${refused.length ? `; refused: ${refused.join("; ")}` : ""}` };
}

export async function reject({ runDir, recommendation, skill, ecosystem = false, by, reason, now = new Date() }) {
  const state = loadState(runDir);
  if (!by || !reason) return { code: EXIT.usage, message: "--by and --reason are required" };
  if (stage(state, "recommend")?.status !== "done" && state.mode === "analyze") return { code: EXIT.notPermitted, message: "nothing to reject yet: recommendations have not been produced" };
  let targets;
  if (ecosystem) targets = state.skills.filter((s) => ["proposed", "approved"].includes(s.status));
  else targets = state.skills.filter((s) => (recommendation && s.recommendation === recommendation) || (skill && s.name === skill));
  if (!targets.length && !ecosystem) return { code: EXIT.usage, message: `no skill or recommendation ${recommendation || skill} in this run` };
  const generatedAlready = targets.filter((s) => ["generated", "validated", "validation-failed", "packaged"].includes(s.status));
  if (generatedAlready.length) return { code: EXIT.notPermitted, message: `${generatedAlready.map((s) => s.name).join(", ")} is already generated; rejecting it now would not remove it. Hand the existing skill to skill-maintenance instead.` };
  for (const s of targets) {
    const id = nextApprovalId(state);
    state.approvals.push({ id, scope: ecosystem ? "ecosystem" : s.plan && s.status !== "proposed" ? "plan" : "recommendation", subject: s.name, decision: "rejected", by, at: nowIso(now), note: reason });
    if (s.plan && existsSync(resolve(state.repoRoot, s.plan))) {
      const plan = readJson(resolve(state.repoRoot, s.plan));
      if (plan.approval.approved) {
        plan.approval = { approved: false, notes: `rejected in factory run ${state.runId} (${id}): ${reason}` };
        writeJson(resolve(state.repoRoot, s.plan), plan);
      }
    }
    Object.assign(s, { status: "rejected", approval: id });
    if (state.mode === "analyze") recordRejection(rejectedListPath(state.outputDir, state.target.projectKey), { name: s.name, ...(s.recommendation ? { recommendationId: s.recommendation } : {}), reason, by, at: nowIso(now) });
    audit(runDir, { action: "reject", skill: s.name, id, by, reason }, now);
  }
  if (ecosystem && !state.approvals.some((a) => a.scope === "ecosystem" && a.subject === "recommendations.json")) {
    state.approvals.push({ id: nextApprovalId(state), scope: "ecosystem", subject: "recommendations.json", decision: "rejected", by, at: nowIso(now), note: reason });
  }
  await saveState(runDir, state, now);
  return { code: EXIT.ok, state, message: `rejected: ${targets.map((s) => s.name).join(", ") || "the ecosystem"}. Other skills are unaffected.` };
}

// ---- report ----------------------------------------------------------------------------------------------------

export function summaryMarkdown(state, runDir) {
  const p = runPaths(runDir);
  const lines = [`# Factory run ${state.runId}`, "", `- Mode: ${state.mode === "analyze" ? `analyze, level ${state.level} (${["", "analyze only", "analyze and propose", "analyze and create"][state.level]})` : "create a requested skill"}`];
  if (state.target) lines.push(`- Project: ${state.target.name} (${state.target.path})`);
  if (state.request) lines.push(`- Request: ${state.request}`);
  lines.push(`- Evaluation adapter: ${state.adapter}${state.executionAuthorized ? " (real agent execution authorized)" : " (real agent execution not authorized)"}`, "");
  lines.push("## Results (what actually happened)", "", "| Stage | Status | Detail |", "|---|---|---|");
  for (const s of state.stages) lines.push(`| ${s.name} | ${s.name === "report" ? "done" : s.status} | ${(s.message || "").replace(/\|/g, "/")} |`);
  if (existsSync(p.profile) && existsSync(p.architecture)) {
    const profile = readJson(p.profile);
    const arch = readJson(p.architecture);
    lines.push("", "### Project evidence", "", `- ${profile.findings[0].description}`, `- Technologies: ${profile.technologies.map((t) => `${t.name} (${t.status})`).join(", ") || "none recognized"}`, `- Components: ${profile.components.map((c) => `${c.path} (${c.type})`).join(", ") || "none"}`);
    lines.push(`- Facts: ${arch.facts.length}; inferences: ${arch.inferences.length}; unknowns: ${arch.unknowns.map((u) => u.topic).join(", ") || "none"}`);
    for (const w of profile.warnings.filter((x) => x.code === "untrusted-instructions" || x.code === "secret-like-value")) lines.push(`- Warning (${w.code}): ${w.file || ""} ${w.message}`);
  }
  if (existsSync(p.coverage)) {
    const cov = readJson(p.coverage);
    lines.push("", "### Capability coverage", "", "| Capability | State | Covered by |", "|---|---|---|");
    for (const c of cov.capabilities.filter((x) => x.state !== "not-applicable")) lines.push(`| ${c.name} | ${c.state} | ${c.coveredBy.map((x) => `${x.skill} (${x.strength})`).join(", ") || c.externalTools.map((t) => t.name).join(", ") || "-"} |`);
  }
  if (state.skills.length) {
    lines.push("", "### Skills", "", "| Skill | Status | Approval | Validation | Evaluation | Package |", "|---|---|---|---|---|---|");
    for (const s of state.skills) {
      const ev = s.evaluation ? `${s.evaluation.status}${s.evaluation.realAgent === false ? " (no real agent)" : ""}` : "-";
      lines.push(`| ${s.name} | ${s.status} | ${s.approval || "-"} | ${s.validation ? `${s.validation.passed ? "passed" : "failed"}, ${s.validation.verdict}` : "-"} | ${ev} | ${s.package ? s.package.zip : "-"} |`);
    }
  }
  if (state.approvals.length) {
    lines.push("", "### Approvals", "");
    for (const a of state.approvals) lines.push(`- ${a.id} ${a.decision} ${a.scope} "${a.subject}" by ${a.by} at ${a.at}${a.note ? `: ${a.note}` : ""}`);
  }
  if (existsSync(p.recommendations)) {
    const set = readJson(p.recommendations);
    lines.push("", "## Recommendations (proposals, not yet acted on unless listed above as generated)", "");
    for (const r of set.recommendations) lines.push(`- **${r.id} ${r.name}** (${r.action}${r.target ? ` of ${r.target}` : ""}; ${r.invocation} ${r.responsibility}; priority ${r.priority}, confidence ${r.confidence}). ${r.gap} Evidence: ${r.evidence.slice(0, 6).join(", ")}${r.evidence.length > 6 ? ", ..." : ""}.`);
    for (const c of set.considered) lines.push(`- Not recommended: ${c.group}: ${c.reason}`);
    for (const r of set.previouslyRejected) lines.push(`- Previously rejected: ${r.name}${r.reason ? ` (${r.reason})` : ""}`);
    const extend = set.recommendations.filter((r) => r.action === "extend-existing");
    if (extend.length) lines.push("", `Extensions of existing skills (${extend.map((r) => r.target).join(", ")}) are handed to skill-maintenance as proposals; the factory never edits an existing skill.`);
  }
  if (state.errors.length) {
    lines.push("", "## Errors", "");
    for (const e of state.errors) lines.push(`- ${e.at} ${e.stage}: ${e.code}: ${e.message}`);
  }
  lines.push("", "Evaluation results from the stub adapter, or scenarios that were blocked or not run, are not evidence of real agent behaviour.", "");
  return lines.join("\n");
}

// ---- CLI -------------------------------------------------------------------------------------------------------

const USAGE = `usage:
  node factory_run.mjs init --mode analyze --target <project> --level <1|2|3> [--output generated] [--repo-root dir] [--run-id id] [--skill-roots dirs] [--adapter claude-code-cli|stub|none] [--allow-agent-execution]
  node factory_run.mjs init --mode create --request "<text>" [--output generated] [--adapter ...] [--allow-agent-execution]
  node factory_run.mjs advance --run <run-dir> [--step] [--stub-responses file]
  node factory_run.mjs approve --run <run-dir> (--ecosystem | --skill <name> | --all-plans) --by <name> [--note text]
  node factory_run.mjs reject --run <run-dir> (--recommendation <R-id> | --skill <name> | --ecosystem) --by <name> --reason <text>
  node factory_run.mjs resume --run <run-dir>
  node factory_run.mjs status --run <run-dir> [--json]`;

async function main(argv) {
  const [command, ...rest] = argv;
  const args = parseArgs(rest, { flags: ["step", "ecosystem", "all-plans", "allow-agent-execution", "json"], options: ["mode", "target", "level", "request", "output", "repo-root", "run-id", "skill-roots", "adapter", "run", "skill", "by", "note", "recommendation", "reason", "stub-responses"] });
  const runDir = args.run ? resolve(args.run) : null;
  const needRun = () => {
    if (!runDir) throw new Error("--run <run-dir> is required");
  };
  let r;
  if (command === "init") {
    r = await init({ mode: args.mode, level: args.level, target: args.target, request: args.request, output: args.output, repoRoot: args["repo-root"], runId: args["run-id"], adapter: args.adapter, allowAgentExecution: args["allow-agent-execution"], skillRoots: args["skill-roots"] ? String(args["skill-roots"]).split(",") : [] });
  } else if (command === "advance") {
    needRun();
    r = await advance({ runDir, step: args.step, stubResponses: args["stub-responses"] });
  } else if (command === "approve") {
    needRun();
    r = await approve({ runDir, ecosystem: args.ecosystem, skill: args.skill, allPlans: args["all-plans"], by: args.by, note: args.note });
  } else if (command === "reject") {
    needRun();
    r = await reject({ runDir, recommendation: args.recommendation, skill: args.skill, ecosystem: args.ecosystem, by: args.by, reason: args.reason });
  } else if (command === "resume") {
    needRun();
    r = await resume({ runDir });
  } else if (command === "status") {
    needRun();
    r = status({ runDir });
  } else throw new Error(`unknown command ${command ?? "(none)"}`);
  if (args.json) console.log(JSON.stringify({ code: r.code, message: r.message, runDir: r.runDir || runDir, status: r.state?.status, stages: r.state?.stages.map((s) => ({ name: s.name, status: s.status })), skills: r.state?.skills }, null, 2));
  else {
    console.log(r.message);
    if (r.runDir) console.log(`  run directory: ${r.runDir}`);
    if (r.state && command !== "init") for (const s of r.state.stages) console.log(`  ${s.status.padEnd(17)} ${s.name}`);
  }
  return r.code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) runCli(main, USAGE);
