// Run state for skill-factory (ADR 0005): stage lists per mode and level, schema-validated state files,
// sha256 tracking of stage outputs, approval ids and the run audit log. Only factory_run.mjs writes state.
import { appendFileSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { join, relative, resolve, sep } from "node:path";
import { validateAgainst } from "./lib/skill.mjs";

export const EXIT = { ok: 0, failed: 1, usage: 2, conflict: 3, notPermitted: 4, boundary: 5 };

const STAGE_LISTS = {
  "analyze:1": ["analyze", "inventory", "coverage", "recommend", "report"],
  "analyze:2": ["analyze", "inventory", "coverage", "recommend", "propose", "report"],
  "analyze:3": ["analyze", "inventory", "coverage", "recommend", "propose", "approve-ecosystem", "approve-plans", "generate", "validate", "evaluate", "package", "report"],
  "create:null": ["author", "approve-plans", "generate", "validate", "evaluate", "package", "report"],
};
export const AGENT_STAGES = new Set(["author", "generate"]);
export const APPROVAL_STAGES = new Set(["approve-ecosystem", "approve-plans"]);

export function stagesFor(mode, level) {
  const list = STAGE_LISTS[`${mode}:${level}`];
  if (!list) throw new Error(`no stage list for mode ${mode} level ${level}`);
  return list;
}

export const nowIso = (d = new Date()) => d.toISOString().replace(/\.\d{3}Z$/, "Z");
export const sha256 = (data) => createHash("sha256").update(data).digest("hex");
export const sha256File = (path) => sha256(readFileSync(path));
export const posix = (p) => p.split(sep).join("/");
export const relTo = (base, p) => posix(relative(base, p)) || ".";

export function newRunId(mode, now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "").replace("T", "-");
  return `${stamp}-${mode}-${randomBytes(2).toString("hex")}`;
}

export function runPaths(runDir) {
  return {
    state: join(runDir, "state.json"),
    audit: join(runDir, "audit.jsonl"),
    profile: join(runDir, "project-profile.json"),
    architecture: join(runDir, "architecture.json"),
    inventory: join(runDir, "inventory.json"),
    coverage: join(runDir, "coverage.json"),
    recommendations: join(runDir, "recommendations.json"),
    requirements: join(runDir, "requirements"),
    plans: join(runDir, "plans"),
    validation: join(runDir, "validation"),
    evaluation: join(runDir, "evaluation"),
    packages: join(runDir, "packages"),
    reports: join(runDir, "reports"),
  };
}

export function rejectedListPath(outputDir, projectKey) {
  return join(outputDir, ".factory", "projects", projectKey, "rejected.json");
}

export function loadState(runDir) {
  const p = runPaths(runDir).state;
  if (!existsSync(p)) throw new Error(`no factory run at ${runDir} (state.json not found)`);
  return JSON.parse(readFileSync(p, "utf8"));
}

// Validates before writing and replaces the file atomically, so a crash never leaves half a state file.
export async function saveState(runDir, state, now = new Date()) {
  state.updatedAt = nowIso(now);
  const errors = await validateAgainst("factory-run.schema.json", state);
  if (errors.length) throw new Error(`refusing to save an invalid run state: ${errors.map((e) => `${e.path} ${e.message}`).join("; ")}`);
  const p = runPaths(runDir).state;
  writeFileSync(`${p}.tmp`, `${JSON.stringify(state, null, 2)}\n`);
  renameSync(`${p}.tmp`, p);
}

export function audit(runDir, entry, now = new Date()) {
  appendFileSync(runPaths(runDir).audit, `${JSON.stringify({ timestamp: now.toISOString(), ...entry })}\n`);
}

export function nextApprovalId(state) {
  return `AP-${String(state.approvals.length + 1).padStart(3, "0")}`;
}

export function stage(state, name) {
  return state.stages.find((s) => s.name === name);
}

export function currentStage(state) {
  return state.stages.find((s) => s.status !== "done" && s.status !== "skipped") || null;
}

// Records stage outputs (paths relative to the run directory) with their sha256.
export function outputsFor(runDir, files) {
  return files.filter((f) => existsSync(f)).map((f) => ({ path: relTo(runDir, f), sha256: sha256File(f) }));
}

export function isInsideDir(parent, child) {
  const rel = relative(resolve(parent), resolve(child));
  return rel === "" || (!rel.startsWith("..") && !/^[A-Za-z]:/.test(rel) && !rel.startsWith(sep));
}
