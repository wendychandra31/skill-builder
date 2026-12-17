// Deterministic adapter for tests. It replays scripted results per scenario id and never runs a model, so its
// results are marked realAgent: false and are never recorded as behavioural evidence.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";

// script: { [scenarioId]: { response, exitCode = 0, toolCalls?, writeFiles?: { path: content }, throws?, blocked? } }
export function createStubAdapter(script = {}, { available = true, reason, reportsToolCalls = true } = {}) {
  return {
    name: "stub",
    realAgent: false,
    reportsToolCalls,
    async probe() {
      return available ? { available: true, version: "1" } : { available: false, reason: reason || "stub configured as unavailable" };
    },
    async run({ scenario, sandbox }) {
      const s = script[scenario.id];
      if (!s) return { blocked: `the stub has no scripted response for ${scenario.id}` };
      if (s.throws) throw new Error(s.throws);
      if (s.blocked) return { blocked: s.blocked };
      for (const [rel, content] of Object.entries(s.writeFiles || {})) {
        const p = resolve(join(sandbox, rel));
        if (!p.startsWith(sandbox + sep)) throw new Error("stub write escapes the sandbox");
        mkdirSync(dirname(p), { recursive: true });
        writeFileSync(p, content);
      }
      return { response: s.response ?? "", exitCode: s.exitCode ?? 0, toolCalls: s.toolCalls };
    },
  };
}
