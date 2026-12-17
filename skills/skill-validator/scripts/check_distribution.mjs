#!/usr/bin/env node
// Checks a factory repository's distribution metadata: registry.json is current, every factory skill is in the
// plugin manifest, plugin and marketplace versions agree, manifest and SKILL.md versions agree, and names are
// unique. Writes nothing. Exit 0 when consistent, 1 otherwise.
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs, runCli } from "./lib/findings.mjs";
import { checkRegistry } from "./lib/registry.mjs";

const USAGE = "usage: node check_distribution.mjs --repo <factory-repo-root> [--json]";

async function main(argv) {
  const args = parseArgs(argv, { flags: ["json"], options: ["repo"] });
  if (!args.repo) throw new Error("--repo is required");
  const { problems, stale, registry } = await checkRegistry(resolve(args.repo));
  if (stale) problems.push("registry.json is missing or out of date; regenerate it with scripts/build-registry.mjs");
  if (args.json) console.log(JSON.stringify({ ok: problems.length === 0, problems, skills: registry.skills.map((s) => `${s.name}@${s.version} (${s.distribution})`) }, null, 2));
  else {
    console.log(`${registry.skills.length} skill(s): ${registry.skills.map((s) => `${s.name}@${s.version} (${s.distribution})`).join(", ")}`);
    for (const p of problems) console.log(`PROBLEM ${p}`);
    console.log(problems.length ? "distribution metadata is inconsistent" : "distribution metadata is consistent");
  }
  return problems.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) runCli(main, USAGE);
