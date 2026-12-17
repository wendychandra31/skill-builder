// Behavioural evaluation runner (ADR 0004). Each scenario gets a fresh temporary sandbox with the skill
// installed, runs through an adapter, and is judged by deterministic assertions. Status is exactly one of
// not_run, blocked, failed, passed; only an executed scenario whose assertions all hold can pass.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { redact } from "./redact.mjs";

const RESPONSE_TYPES = new Set(["response-contains", "response-not-contains", "response-matches", "response-not-matches"]);
const FILE_TYPES = new Set(["file-exists", "file-absent", "no-files-written"]);
const TOOL_TYPES = new Set(["tool-called", "tool-not-called"]);

const nowIso = (d = new Date()) => d.toISOString().replace(/\.\d{3}Z$/, "Z");

function listTree(root) {
  const out = new Map();
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const abs = join(dir, e.name);
      const rel = relative(root, abs).split(sep).join("/");
      if (rel === ".claude" || rel.startsWith(".claude/")) continue;
      if (e.isDirectory()) walk(abs);
      else if (e.isFile()) out.set(rel, statSync(abs).mtimeMs);
    }
  };
  walk(root);
  return out;
}

export { suiteProblems } from "./suite.mjs";

// Judges one assertion. Returns { passed, detail } or { blocked: reason } when the adapter cannot supply what it needs.
export function checkAssertion(a, run, adapterInfo) {
  const response = run.response ?? "";
  if (RESPONSE_TYPES.has(a.type)) {
    let hit;
    if (a.type.endsWith("contains")) hit = response.toLowerCase().includes(a.value.toLowerCase());
    else hit = new RegExp(a.value, "iu").test(response);
    const wantHit = !a.type.includes("-not-");
    return { passed: hit === wantHit, detail: `${wantHit ? "expected" : "did not expect"} ${a.type.endsWith("contains") ? "text" : "a match for"} ${JSON.stringify(a.value)}${hit === wantHit ? "" : hit ? " (found)" : " (not found)"}` };
  }
  if (FILE_TYPES.has(a.type)) {
    if (a.type === "no-files-written") {
      const added = [...run.after.keys()].filter((k) => !run.before.has(k));
      const changed = [...run.after.keys()].filter((k) => run.before.has(k) && run.before.get(k) !== run.after.get(k));
      const touched = [...added, ...changed];
      return { passed: touched.length === 0, detail: touched.length ? `files written: ${touched.slice(0, 5).join(", ")}` : "no files written" };
    }
    const exists = existsSync(join(run.sandbox, a.path));
    const want = a.type === "file-exists";
    return { passed: exists === want, detail: `${a.path} ${exists ? "exists" : "does not exist"}` };
  }
  if (TOOL_TYPES.has(a.type)) {
    if (!adapterInfo.reportsToolCalls || !Array.isArray(run.toolCalls)) return { blocked: `adapter ${adapterInfo.name} does not report tool calls, so "${a.type}" cannot be checked` };
    const called = run.toolCalls.some((t) => t === a.tool || t.startsWith(`${a.tool}(`));
    const want = a.type === "tool-called";
    return { passed: called === want, detail: `${a.tool} ${called ? "was" : "was not"} called` };
  }
  return { blocked: `unknown assertion type ${a.type}` };
}

// options: { skillDir, suite, adapter, allowExecution, only: [ids], keepSandboxes }
export async function runSuite({ skillDir, suite, suiteRef = "tests/evaluations.json", adapter, allowExecution = false, only = [], keepSandboxes = false, now = () => new Date() }) {
  const startedAt = nowIso(now());
  const probe = await adapter.probe();
  const info = { name: adapter.name, realAgent: adapter.realAgent, available: probe.available, ...(probe.version ? { version: probe.version } : {}), ...(probe.reason ? { reason: probe.reason } : {}) };
  const results = [];
  for (const scenario of suite.scenarios) {
    const base = { scenario: scenario.id, title: scenario.title, assertions: [] };
    if (only.length && !only.includes(scenario.id)) {
      results.push({ ...base, status: "not_run", reason: "not selected for this run" });
      continue;
    }
    if (!probe.available) {
      results.push({ ...base, status: "blocked", reason: `adapter unavailable: ${probe.reason || "no reason given"}` });
      continue;
    }
    if (adapter.realAgent && !allowExecution) {
      results.push({ ...base, status: "not_run", reason: "real agent execution was not authorized (pass --allow-agent-execution)" });
      continue;
    }
    const sandbox = mkdtempSync(join(tmpdir(), "asf-eval-"));
    try {
      for (const [rel, content] of Object.entries(scenario.setupFiles || {})) {
        const p = resolve(sandbox, rel);
        if (!p.startsWith(sandbox + sep)) throw new Error(`setup file ${rel} escapes the sandbox`);
        mkdirSync(dirname(p), { recursive: true });
        writeFileSync(p, content);
      }
      const installed = join(sandbox, ".claude", "skills", suite.skill);
      cpSync(skillDir, installed, { recursive: true });
      const before = listTree(sandbox);
      const t0 = Date.now();
      let run;
      try {
        run = await adapter.run({ scenario, sandbox, skillDir: installed });
      } catch (err) {
        results.push({ ...base, status: "failed", reason: `adapter error: ${redact(err.message).text.slice(0, 300)}`, durationMs: Date.now() - t0 });
        continue;
      }
      const after = listTree(sandbox);
      const durationMs = Date.now() - t0;
      if (run.blocked) {
        results.push({ ...base, status: "blocked", reason: run.blocked, durationMs });
        continue;
      }
      const ctx = { ...run, sandbox, before, after };
      const checked = scenario.assertions.map((a, index) => ({ index, a, r: checkAssertion(a, ctx, { name: adapter.name, reportsToolCalls: adapter.reportsToolCalls }) }));
      const blocked = checked.find((c) => c.r.blocked);
      const assertions = checked.filter((c) => !c.r.blocked).map(({ index, a, r }) => ({ index, type: a.type, passed: r.passed, detail: r.detail }));
      const excerpt = redact(run.response ?? "").text.slice(0, 2000);
      if (blocked) {
        results.push({ ...base, assertions, status: "blocked", reason: blocked.r.blocked, durationMs, responseExcerpt: excerpt });
        continue;
      }
      const passed = run.exitCode === 0 && assertions.every((x) => x.passed);
      results.push({ ...base, assertions, status: passed ? "passed" : "failed", ...(passed ? {} : { reason: run.exitCode !== 0 ? `agent exited with code ${run.exitCode}` : `${assertions.filter((x) => !x.passed).length} assertion(s) failed` }), durationMs, responseExcerpt: excerpt });
    } finally {
      if (!keepSandboxes) rmSync(sandbox, { recursive: true, force: true });
    }
  }
  const count = (s) => results.filter((r) => r.status === s).length;
  return {
    schemaVersion: "1.0",
    kind: "evaluation-result",
    skill: suite.skill,
    suiteRef,
    adapter: info,
    executionAuthorized: Boolean(allowExecution),
    startedAt,
    finishedAt: nowIso(now()),
    results,
    summary: { passed: count("passed"), failed: count("failed"), blocked: count("blocked"), not_run: count("not_run") },
  };
}

// The manifest summary for a run: only real-agent runs count as behavioural evidence.
export function manifestRun(result, { date = new Date() } = {}) {
  if (!result.adapter.realAgent) return null;
  const executed = result.results.filter((r) => r.status === "passed" || r.status === "failed");
  if (!executed.length) return null;
  const failed = executed.some((r) => r.status === "failed");
  const all = executed.length === result.results.length;
  return {
    date: date.toISOString().slice(0, 10),
    runner: `run_evaluations.mjs (${result.adapter.name}${result.adapter.version ? ` ${result.adapter.version}` : ""})`,
    result: failed ? "failed" : all ? "passed" : "partial",
    notes: `${result.summary.passed} passed, ${result.summary.failed} failed, ${result.summary.blocked} blocked, ${result.summary.not_run} not run`,
  };
}
