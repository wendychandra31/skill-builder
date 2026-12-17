#!/usr/bin/env node
// Records that the user rejected a recommended skill for a project, so discovery does not propose it again.
// The list only grows; to undo a rejection, remove the entry from the file by hand.
import { pathToFileURL } from "node:url";
import { parseArgs, runCli } from "./lib/findings.mjs";
import { recordRejection } from "./lib/recommend.mjs";

const USAGE = 'usage: node reject_recommendation.mjs --rejected <rejected.json> --name <skill-name> --by <who> --reason "<why>" [--recommendation R-01]';

async function main(argv) {
  const args = parseArgs(argv, { options: ["rejected", "name", "by", "reason", "recommendation"] });
  for (const k of ["rejected", "name", "by", "reason"]) if (!args[k]) throw new Error(`--${k} is required`);
  const list = recordRejection(args.rejected, { name: args.name, ...(args.recommendation ? { recommendationId: args.recommendation } : {}), reason: args.reason, by: args.by, at: new Date().toISOString().replace(/\.\d{3}Z$/, "Z") });
  console.log(`recorded; ${list.length} rejected recommendation(s) for this project`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) runCli(main, USAGE);
