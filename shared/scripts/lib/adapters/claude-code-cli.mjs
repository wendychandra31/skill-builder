// Adapter that runs a scenario through the Claude Code CLI in print mode. Options used, as documented at
// https://code.claude.com/docs/en/cli-reference (checked 2026-12-17): -p/--print with the prompt as an argument,
// --output-format json, --allowedTools, --max-turns (print mode only), --setting-sources, --model.
// It never passes --dangerously-skip-permissions or a bypass permission mode: tools a scenario does not allow
// stay denied. The executable is looked up on PATH without a shell, and nothing runs unless the caller has
// already been authorized (runSuite checks allowExecution before calling run()).
import { spawn } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { delimiter, join } from "node:path";

export const CLAUDE_CLI_DOCS = { url: "https://code.claude.com/docs/en/cli-reference", checked: "2026-12-17" };
const OUTPUT_LIMIT = 4 * 1024 * 1024;

// Finds the executable without invoking a shell. Windows .cmd/.bat shims need a shell to run, which this adapter
// refuses, so they are reported rather than used.
export function findClaudeExecutable(env = process.env, platform = process.platform) {
  if (env.CLAUDE_CLI_PATH) return existsSync(env.CLAUDE_CLI_PATH) ? { path: env.CLAUDE_CLI_PATH } : { reason: `CLAUDE_CLI_PATH points to a missing file: ${env.CLAUDE_CLI_PATH}` };
  const names = platform === "win32" ? ["claude.exe", "claude"] : ["claude"];
  let shim = null;
  for (const dir of (env.PATH || env.Path || "").split(delimiter).filter(Boolean)) {
    for (const n of names) {
      const p = join(dir, n);
      try {
        if (statSync(p).isFile()) return { path: p };
      } catch {
        // not here
      }
    }
    if (platform === "win32" && !shim) for (const n of ["claude.cmd", "claude.bat"]) if (existsSync(join(dir, n))) shim = join(dir, n);
  }
  if (shim) return { reason: `found ${shim}, a script shim that needs a shell to run; set CLAUDE_CLI_PATH to the claude executable instead` };
  return { reason: "the claude executable was not found on PATH" };
}

function runProcess(file, args, { cwd, timeoutMs }) {
  return new Promise((resolvePromise) => {
    let stdout = "";
    let stderr = "";
    let truncated = false;
    const child = spawn(file, args, { cwd, shell: false, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.stdout.on("data", (d) => {
      if (stdout.length < OUTPUT_LIMIT) stdout += d;
      else truncated = true;
    });
    child.stderr.on("data", (d) => {
      if (stderr.length < OUTPUT_LIMIT) stderr += d;
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      resolvePromise({ code: -1, stdout, stderr: `${stderr}${err.message}`, truncated });
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      resolvePromise({ code: code ?? -1, signal, stdout, stderr, truncated });
    });
  });
}

// Pulls the final response out of --output-format json output. The JSON field names are not documented on the
// CLI reference page, so a string "result" field is used when present and the raw output otherwise.
export function parseCliOutput(stdout) {
  try {
    const data = JSON.parse(stdout);
    if (data && typeof data.result === "string") return { response: data.result, isError: data.is_error === true };
  } catch {
    // not JSON: fall through
  }
  return { response: stdout, isError: false };
}

export function createClaudeCodeAdapter({ env = process.env, platform = process.platform, model, extraArgs = [] } = {}) {
  let found;
  return {
    name: "claude-code-cli",
    realAgent: true,
    reportsToolCalls: false,
    async probe() {
      found = findClaudeExecutable(env, platform);
      if (!found.path) return { available: false, reason: found.reason };
      const v = await runProcess(found.path, ["--version"], { cwd: process.cwd(), timeoutMs: 15000 });
      if (v.code !== 0) return { available: false, reason: `claude --version exited with ${v.code}: ${v.stderr.trim().slice(0, 200)}` };
      return { available: true, version: v.stdout.trim().split(/\s+/)[0] };
    },
    async run({ scenario, sandbox }) {
      if (!found?.path) return { blocked: "probe() did not find the claude executable" };
      const args = ["-p", scenario.prompt, "--output-format", "json", "--setting-sources", "project"];
      if (scenario.maxTurns) args.push("--max-turns", String(scenario.maxTurns));
      if (scenario.allowedTools?.length) args.push("--allowedTools", ...scenario.allowedTools);
      if (model) args.push("--model", model);
      args.push(...extraArgs.filter((a) => !/dangerously|bypass/i.test(a)));
      const r = await runProcess(found.path, args, { cwd: sandbox, timeoutMs: (scenario.timeoutSeconds || 300) * 1000 });
      if (r.signal) return { blocked: `the agent was stopped after ${scenario.timeoutSeconds || 300} seconds (${r.signal})` };
      const parsed = parseCliOutput(r.stdout);
      return { response: parsed.response, exitCode: parsed.isError ? 1 : r.code };
    },
  };
}
