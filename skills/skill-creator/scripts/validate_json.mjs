#!/usr/bin/env node
// Validates a requirement record, generation plan or manifest file against a bundled schema.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { parseArgs, runCli } from "./lib/findings.mjs";
import { validateAgainst } from "./lib/skill.mjs";

const SCHEMAS = {
  requirement: "skill-requirement.schema.json",
  plan: "generation-plan.schema.json",
  manifest: "skill-manifest.schema.json",
};
const USAGE = "usage: node validate_json.mjs <requirement|plan|manifest> <file.json> [--json]";

async function main(argv) {
  const args = parseArgs(argv, { flags: ["json"] });
  const [kind, file] = args._;
  if (!SCHEMAS[kind] || !file) throw new Error("expected a schema kind and a file");
  let data;
  try {
    data = JSON.parse(readFileSync(file, "utf8"));
  } catch (err) {
    console.error(`${file}: not valid JSON: ${err.message}`);
    return 1;
  }
  const errors = await validateAgainst(SCHEMAS[kind], data);
  if (args.json) console.log(JSON.stringify({ file, schema: SCHEMAS[kind], valid: errors.length === 0, errors }, null, 2));
  else if (errors.length === 0) console.log(`${file}: valid ${kind} (${SCHEMAS[kind]})`);
  else {
    console.log(`${file}: ${errors.length} error(s) against ${SCHEMAS[kind]}`);
    for (const e of errors) console.log(`  ${e.path} ${e.message}`);
  }
  return errors.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) runCli(main, USAGE);
