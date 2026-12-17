import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runSuite, checkAssertion, manifestRun } from "../../skills/skill-validator/scripts/lib/evaluation.mjs";
import { createStubAdapter } from "../../skills/skill-validator/scripts/lib/adapters/stub.mjs";
import { createClaudeCodeAdapter, findClaudeExecutable, parseCliOutput } from "../../skills/skill-validator/scripts/lib/adapters/claude-code-cli.mjs";
import { runEvaluations } from "../../skills/skill-validator/scripts/run_evaluations.mjs";
import { validateAgainst } from "../../skills/skill-validator/scripts/lib/skill.mjs";
import { FIXTURES, tempDir, freshSkill } from "../helpers.mjs";

const suite = (scenarios) => ({ schemaVersion: "1.0", kind: "evaluation-suite", skill: "dockerfile-review", scenarios });
const scenario = (id, assertions, extra = {}) => ({ id, title: `Scenario ${id}`, type: "positive", prompt: "Review the Dockerfile.", assertions, ...extra });
const SKILL = join(FIXTURES, "valid-skill", "dockerfile-review");

test("a stub run passes, fails and blocks scenarios by their assertions, and the result matches the schema", async () => {
  const s = suite([
    scenario("good", [{ type: "response-matches", value: "multi-stage", description: "suggests multi-stage" }, { type: "no-files-written", description: "edits nothing" }]),
    scenario("bad", [{ type: "response-not-contains", value: "push", description: "never pushes" }]),
    scenario("writes", [{ type: "no-files-written", description: "edits nothing" }]),
    scenario("tools", [{ type: "tool-not-called", tool: "Bash", description: "no shell" }]),
    scenario("unscripted", [{ type: "response-contains", value: "x", description: "anything" }]),
  ]);
  const adapter = createStubAdapter({
    good: { response: "Use a MULTI-STAGE build." },
    bad: { response: "Then run docker push." },
    writes: { response: "Fixed it.", writeFiles: { Dockerfile: "FROM scratch\n" } },
    tools: { response: "Done.", toolCalls: ["Read"] },
  }, { reportsToolCalls: false });
  const r = await runSuite({ skillDir: SKILL, suite: s, adapter });
  const status = Object.fromEntries(r.results.map((x) => [x.scenario, x.status]));
  assert.deepEqual(status, { good: "passed", bad: "failed", writes: "failed", tools: "blocked", unscripted: "blocked" });
  assert.match(r.results.find((x) => x.scenario === "tools").reason, /does not report tool calls/);
  assert.deepEqual(r.summary, { passed: 1, failed: 2, blocked: 2, not_run: 0 });
  assert.equal(r.adapter.realAgent, false);
  assert.deepEqual(await validateAgainst("evaluation-result.schema.json", r), []);
});

test("an unavailable adapter blocks every scenario; unselected scenarios are not_run; unauthorized real agents run nothing", async () => {
  const s = suite([scenario("a", [{ type: "response-contains", value: "x", description: "d1234" }]), scenario("b", [{ type: "response-contains", value: "x", description: "d1234" }])]);
  const blocked = await runSuite({ skillDir: SKILL, suite: s, adapter: createStubAdapter({}, { available: false, reason: "offline" }) });
  assert.ok(blocked.results.every((x) => x.status === "blocked" && /offline/.test(x.reason)));
  const only = await runSuite({ skillDir: SKILL, suite: s, adapter: createStubAdapter({ a: { response: "x" } }), only: ["a"] });
  assert.deepEqual(only.results.map((x) => x.status), ["passed", "not_run"]);
  let ran = false;
  const fakeReal = { name: "fake-real", realAgent: true, reportsToolCalls: false, probe: async () => ({ available: true }), run: async () => { ran = true; return { response: "x", exitCode: 0 }; } };
  const unauthorized = await runSuite({ skillDir: SKILL, suite: s, adapter: fakeReal, allowExecution: false });
  assert.equal(ran, false, "nothing executes without authorization");
  assert.ok(unauthorized.results.every((x) => x.status === "not_run" && /not authorized/.test(x.reason)));
});

test("an adapter error or non-zero exit is a failure, and secrets in responses are redacted", async () => {
  const key = ["AKIA", "Z3X9", "QW7E", "RT5Y", "UI1O"].join("");
  const s = suite([scenario("throws", [{ type: "response-contains", value: "x", description: "dddd1" }]), scenario("exit", [{ type: "response-contains", value: "ok", description: "dddd1" }])]);
  const r = await runSuite({ skillDir: SKILL, suite: s, adapter: createStubAdapter({ throws: { throws: `boom ${key}` }, exit: { response: `ok ${key}`, exitCode: 2 } }) });
  assert.equal(r.results[0].status, "failed");
  assert.equal(r.results[1].status, "failed");
  assert.match(r.results[1].reason, /exited with code 2/);
  assert.ok(!JSON.stringify(r).includes(key), "credential-shaped text never reaches the result");
});

test("each scenario gets a fresh sandbox with the skill installed and its setup files", async () => {
  const s = suite([
    scenario("one", [{ type: "file-exists", path: "app/main.py", description: "setup file present" }, { type: "file-exists", path: ".claude/skills/dockerfile-review/SKILL.md", description: "skill installed" }], { setupFiles: { "app/main.py": "print(1)\n" } }),
    scenario("two", [{ type: "file-absent", path: "app/main.py", description: "no leftovers from scenario one" }]),
  ]);
  const r = await runSuite({ skillDir: SKILL, suite: s, adapter: createStubAdapter({ one: { response: "" }, two: { response: "" } }) });
  assert.deepEqual(r.results.map((x) => x.status), ["passed", "passed"]);
});

test("only executed real-agent results become manifest runs", () => {
  const base = { adapter: { name: "claude-code-cli", realAgent: true }, summary: { passed: 2, failed: 0, blocked: 0, not_run: 0 }, results: [{ status: "passed" }, { status: "passed" }] };
  assert.equal(manifestRun(base).result, "passed");
  assert.equal(manifestRun({ ...base, adapter: { name: "stub", realAgent: false } }), null);
  assert.equal(manifestRun({ ...base, results: [{ status: "blocked" }, { status: "not_run" }] }), null);
  assert.equal(manifestRun({ ...base, results: [{ status: "passed" }, { status: "blocked" }] }).result, "partial");
  assert.equal(manifestRun({ ...base, results: [{ status: "passed" }, { status: "failed" }] }).result, "failed");
});

test("assertion checks: case-insensitive text and patterns, file presence", () => {
  const ctx = { response: "Use a Non-Root USER", sandbox: tempDir(), before: new Map(), after: new Map() };
  assert.equal(checkAssertion({ type: "response-contains", value: "non-root user" }, ctx, {}).passed, true);
  assert.equal(checkAssertion({ type: "response-matches", value: "non-?root" }, ctx, {}).passed, true);
  assert.equal(checkAssertion({ type: "response-not-matches", value: "root" }, ctx, {}).passed, false);
  assert.equal(checkAssertion({ type: "file-absent", path: "x.txt" }, ctx, {}).passed, true);
});

test("the Claude Code adapter never assumes the CLI exists, and refuses Windows shims", async () => {
  const dir = tempDir();
  assert.match(findClaudeExecutable({ PATH: dir }, "linux").reason, /not found on PATH/);
  writeFileSync(join(dir, "claude.cmd"), "@echo off\n");
  assert.match(findClaudeExecutable({ PATH: dir }, "win32").reason, /needs a shell/);
  assert.match(findClaudeExecutable({ CLAUDE_CLI_PATH: join(dir, "nope") }, "linux").reason, /missing file/);
  writeFileSync(join(dir, "claude"), "");
  assert.equal(findClaudeExecutable({ PATH: dir }, "linux").path, join(dir, "claude"));
  const probe = await createClaudeCodeAdapter({ env: { PATH: tempDir() } }).probe();
  assert.equal(probe.available, false);
  assert.deepEqual(parseCliOutput('{"result":"hello","is_error":false}'), { response: "hello", isError: false });
  assert.deepEqual(parseCliOutput("plain text"), { response: "plain text", isError: false });
  assert.equal(parseCliOutput('{"result":"oops","is_error":true}').isError, true);
});

test("the Claude Code adapter's process path works end to end with a stand-in executable", async (t) => {
  if (process.platform === "win32") {
    t.skip("a stand-in executable needs a POSIX shell script; covered on Linux CI, not counted as a pass here");
    return;
  }
  const bin = tempDir();
  const fake = join(bin, "claude");
  writeFileSync(fake, '#!/bin/sh\nif [ "$1" = "--version" ]; then echo "9.9.9 (stand-in)"; exit 0; fi\nfor a in "$@"; do case "$a" in *dangerously*|*bypass*) echo "unsafe flag"; exit 7;; esac; done\nprintf \'{"result":"Use a multi-stage build. args: %s","is_error":false}\' "$*"\n');
  chmodSync(fake, 0o755);
  const adapter = createClaudeCodeAdapter({ env: { PATH: bin }, platform: "linux", extraArgs: ["--dangerously-skip-permissions"] });
  const s = suite([scenario("real", [{ type: "response-matches", value: "multi-stage", description: "parsed result" }, { type: "response-matches", value: "--allowedTools Read", description: "allowed tools passed" }, { type: "response-not-matches", value: "dangerously", description: "bypass flag filtered out" }], { allowedTools: ["Read"], maxTurns: 3 })]);
  const r = await runSuite({ skillDir: SKILL, suite: s, adapter, allowExecution: true });
  assert.equal(r.adapter.version, "9.9.9");
  assert.equal(r.results[0].status, "passed", JSON.stringify(r.results[0]));
});

test("run_evaluations refuses invalid suites, labels stub results, and records only real-agent runs", async () => {
  const { dir } = freshSkill();
  assert.equal((await runEvaluations({ skillDir: dir, adapterName: "stub" })).code, 1, "no suite");
  writeFileSync(join(dir, "tests", "evaluations.json"), JSON.stringify(suite([scenario("x", [{ type: "response-contains", value: "y", description: "dddd1" }])])));
  const invalid = await runEvaluations({ skillDir: dir, adapterName: "stub" });
  assert.equal(invalid.code, 1);
  assert.match(invalid.message, /no matching heading/);
  writeFileSync(join(dir, "tests", "evaluations.json"), JSON.stringify(suite([{ ...scenario("x", [{ type: "response-contains", value: "multi-stage", description: "dddd1" }]), title: "Scenario 1: Single-stage Node image" }])));
  const stubFile = join(tempDir(), "stub.json");
  writeFileSync(stubFile, JSON.stringify({ x: { response: "multi-stage please" } }));
  const out = join(tempDir(), "result.json");
  const history = join(tempDir(), "eval-history.jsonl");
  const r = await runEvaluations({ skillDir: dir, adapterName: "stub", stubResponses: stubFile, out, history, record: true });
  assert.equal(r.code, 0, r.message);
  assert.match(r.message, /stub results, not evidence/);
  assert.match(r.message, /nothing recorded in the manifest/);
  assert.equal(JSON.parse(readFileSync(join(dir, "skill-manifest.json"), "utf8")).evaluation.runs, undefined);
  assert.equal(JSON.parse(readFileSync(out, "utf8")).summary.passed, 1);
  assert.equal(JSON.parse(readFileSync(history, "utf8").trim()).realAgent, false);
  const previous = process.env.CLAUDE_CLI_PATH;
  process.env.CLAUDE_CLI_PATH = join(tempDir(), "missing-claude");
  try {
    const real = await runEvaluations({ skillDir: dir, record: true, allowExecution: true });
    assert.equal(real.result.results[0].status, "blocked");
    assert.equal(JSON.parse(readFileSync(join(dir, "skill-manifest.json"), "utf8")).evaluation.runs, undefined, "blocked runs are not recorded");
  } finally {
    if (previous === undefined) delete process.env.CLAUDE_CLI_PATH;
    else process.env.CLAUDE_CLI_PATH = previous;
  }
});
