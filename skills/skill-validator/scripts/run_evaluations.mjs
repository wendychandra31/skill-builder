#!/usr/bin/env node
// Runs a skill's machine-checkable evaluation suite (tests/evaluations.json) through an adapter and writes an
// evaluation-result document. The Claude Code adapter runs only with --allow-agent-execution. --record writes a
// run into the manifest only for real-agent results that executed at least one scenario.
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs, runCli, asList } from "./lib/findings.mjs";
import { loadSkill, validateAgainst } from "./lib/skill.mjs";
import { checkEvaluationSuite } from "./lib/suite.mjs";
import { manifestRun, runSuite } from "./lib/evaluation.mjs";
import { createStubAdapter } from "./lib/adapters/stub.mjs";
import { createClaudeCodeAdapter } from "./lib/adapters/claude-code-cli.mjs";

export async function runEvaluations({ skillDir, adapterName = "claude-code-cli", stubResponses, allowExecution = false, only = [], out, history, record = false, model, now = () => new Date() }) {
  const dir = resolve(skillDir);
  const skill = loadSkill(dir);
  const suitePath = join(dir, "tests", "evaluations.json");
  if (!existsSync(suitePath)) return { code: 1, message: `${dir} has no tests/evaluations.json; write machine-checkable scenarios first (see schemas/evaluation-suite.schema.json)` };
  const problems = await checkEvaluationSuite(skill);
  if (problems.length) return { code: 1, message: `the suite is invalid:\n  ${problems.map((p) => p.message).join("\n  ")}` };
  let adapter;
  if (adapterName === "stub") adapter = createStubAdapter(stubResponses ? JSON.parse(readFileSync(stubResponses, "utf8")) : {});
  else if (adapterName === "claude-code-cli") adapter = createClaudeCodeAdapter({ model });
  else return { code: 2, message: "--adapter must be claude-code-cli or stub" };
  const result = await runSuite({ skillDir: dir, suite: JSON.parse(readFileSync(suitePath, "utf8")), adapter, allowExecution, only, now });
  const errors = await validateAgainst("evaluation-result.schema.json", result);
  if (errors.length) return { code: 1, message: `the runner produced an invalid result (a bug): ${errors.map((e) => `${e.path} ${e.message}`).join("; ")}` };
  if (out) {
    mkdirSync(dirname(resolve(out)), { recursive: true });
    writeFileSync(out, `${JSON.stringify(result, null, 2)}\n`);
  }
  if (history) {
    mkdirSync(dirname(resolve(history)), { recursive: true });
    appendFileSync(history, `${JSON.stringify({ skill: result.skill, date: result.finishedAt, adapter: result.adapter.name, realAgent: result.adapter.realAgent, summary: result.summary, results: result.results.map(({ scenario, status }) => ({ scenario, status })) })}\n`);
  }
  let recorded = null;
  if (record) {
    const run = manifestRun(result, { date: now() });
    if (run && skill.manifest) {
      const m = skill.manifest;
      m.evaluation.runs = [...(m.evaluation.runs || []), run];
      m.evaluation.status = run.result;
      writeFileSync(join(dir, "skill-manifest.json"), `${JSON.stringify(m, null, 2)}\n`);
      recorded = run;
    }
  }
  return { code: result.summary.failed ? 1 : 0, result, recorded, message: summaryLine(result, record, recorded) };
}

function summaryLine(result, record, recorded) {
  const s = result.summary;
  const parts = [`${result.skill}: ${s.passed} passed, ${s.failed} failed, ${s.blocked} blocked, ${s.not_run} not run (adapter ${result.adapter.name}${result.adapter.available ? "" : `, unavailable: ${result.adapter.reason}`})`];
  if (!result.adapter.realAgent) parts.push("these are stub results, not evidence of real agent behaviour");
  if (record) parts.push(recorded ? `recorded in the manifest as ${recorded.result}` : "nothing recorded in the manifest: only executed real-agent results are recorded");
  return parts.join("; ");
}

const USAGE = "usage: node run_evaluations.mjs <skill-dir> [--adapter claude-code-cli|stub] [--stub-responses file] [--allow-agent-execution] [--only id,id] [--model name] [--out file] [--history file] [--record] [--json]";

async function main(argv) {
  const args = parseArgs(argv, { flags: ["allow-agent-execution", "record", "json"], options: ["adapter", "stub-responses", "only", "model", "out", "history"] });
  if (args._.length !== 1) throw new Error("expected one skill directory");
  const r = await runEvaluations({ skillDir: args._[0], adapterName: args.adapter, stubResponses: args["stub-responses"], allowExecution: args["allow-agent-execution"], only: asList(args.only), model: args.model, out: args.out, history: args.history, record: args.record });
  if (args.json) console.log(JSON.stringify(r.result ?? { message: r.message }, null, 2));
  else {
    console.log(r.message);
    for (const x of r.result?.results || []) console.log(`  ${x.status.padEnd(8)} ${x.scenario}${x.reason ? `: ${x.reason}` : ""}`);
  }
  return r.code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) runCli(main, USAGE);
