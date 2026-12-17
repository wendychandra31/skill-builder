// Checks a skill's machine-checkable evaluation suite (tests/evaluations.json) against its schema, its skill
// name and the scenario headings in tests/evaluation-scenarios.md.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { finding } from "./findings.mjs";
import { parseScenarios } from "./markdown.mjs";
import { validateAgainst } from "./skill.mjs";

// Problems that make a suite unusable, as strings.
export function suiteProblems(suite, markdown) {
  const problems = [];
  const titles = new Set(parseScenarios(markdown).map((s) => s.title));
  const ids = new Set();
  for (const s of suite.scenarios || []) {
    if (ids.has(s.id)) problems.push(`duplicate scenario id ${s.id}`);
    ids.add(s.id);
    if (!titles.has(s.title)) problems.push(`"${s.title}" has no matching heading in tests/evaluation-scenarios.md`);
    for (const a of s.assertions || []) {
      if (a.type?.endsWith("matches")) {
        try {
          new RegExp(a.value, "iu");
        } catch (err) {
          problems.push(`${s.id}: invalid pattern ${a.value}: ${err.message}`);
        }
      }
    }
  }
  return problems;
}

export async function checkEvaluationSuite(skill) {
  const file = "tests/evaluations.json";
  const path = join(skill.dir, file);
  if (!existsSync(path)) return [];
  const add = (severity, code, message) => finding("evaluation", severity, code, message, { file });
  let suite;
  try {
    suite = JSON.parse(readFileSync(path, "utf8"));
  } catch (err) {
    return [add("error", "evaluation-suite-invalid", `not valid JSON: ${err.message}`)];
  }
  const out = (await validateAgainst("evaluation-suite.schema.json", suite)).map((e) => add("error", "evaluation-suite-invalid", `${e.path} ${e.message}`));
  if (out.length) return out;
  const name = skill.manifest?.name || skill.frontmatter?.name || skill.dirName;
  if (suite.skill !== name) out.push(add("error", "evaluation-suite-invalid", `suite is for "${suite.skill}" but the skill is "${name}"`));
  const mdPath = join(skill.dir, "tests", "evaluation-scenarios.md");
  const markdown = existsSync(mdPath) ? readFileSync(mdPath, "utf8") : "";
  for (const p of suiteProblems(suite, markdown)) out.push(add("error", "evaluation-suite-invalid", p));
  return out;
}
