#!/usr/bin/env node
// Lets the agent add its own reasoning to an architecture report without blurring facts and inferences:
// it can add an inference (source "agent") whose basis is existing finding ids, or an unknown. It cannot add
// a fact. The report is validated against its schema before it is rewritten.
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { parseArgs, runCli, asList } from "./lib/findings.mjs";
import { validateAgainst } from "./lib/skill.mjs";

export async function annotate({ architecturePath, profilePath, inference, basis = [], confidence = "low", unknown, reason }) {
  const architecture = JSON.parse(readFileSync(architecturePath, "utf8"));
  const profile = JSON.parse(readFileSync(profilePath, "utf8"));
  if (Boolean(inference) === Boolean(unknown)) return { code: 2, message: "give exactly one of --inference or --unknown" };
  if (inference) {
    const ids = new Set(profile.findings.map((f) => f.id));
    const missing = basis.filter((id) => !ids.has(id));
    if (!basis.length) return { code: 1, message: "an inference needs --basis with at least one finding id from the profile" };
    if (missing.length) return { code: 1, message: `unknown finding id(s): ${missing.join(", ")}` };
    if (!["high", "medium", "low"].includes(confidence)) return { code: 2, message: "--confidence must be high, medium or low" };
    architecture.inferences.push({ statement: inference, basis, confidence, source: "agent" });
  } else {
    if (!reason) return { code: 2, message: "--unknown needs --reason" };
    architecture.unknowns.push({ topic: unknown, reason });
  }
  const errors = await validateAgainst("architecture-report.schema.json", architecture);
  if (errors.length) return { code: 1, message: `the annotated report would be invalid: ${errors.map((e) => `${e.path} ${e.message}`).join("; ")}` };
  writeFileSync(architecturePath, `${JSON.stringify(architecture, null, 2)}\n`);
  return { code: 0, message: inference ? "added an agent inference" : "added an unknown" };
}

const USAGE = 'usage: node annotate_architecture.mjs --architecture <file> --profile <file> (--inference "text" --basis F-0001,F-0002 [--confidence low|medium|high] | --unknown "topic" --reason "text")';

async function main(argv) {
  const args = parseArgs(argv, { options: ["architecture", "profile", "inference", "basis", "confidence", "unknown", "reason"] });
  if (!args.architecture || !args.profile) throw new Error("--architecture and --profile are required");
  const r = await annotate({ architecturePath: args.architecture, profilePath: args.profile, inference: args.inference, basis: asList(args.basis), confidence: args.confidence, unknown: args.unknown, reason: args.reason });
  console.log(r.message);
  return r.code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) runCli(main, USAGE);
