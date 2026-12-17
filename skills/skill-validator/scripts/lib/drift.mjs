// Description drift: a skill's description promises things its body no longer does. The check takes the
// significant words of the description and looks for them in SKILL.md and its supporting markdown. A low share
// of found words, or named technologies missing from the content, is reported as a warning for a reviewer.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { finding } from "./findings.mjs";

const STOP = new Set(("use when user asks this that with from into their your about also each only skill skills agent agents such have " +
  "will they them then than were what which while would could should other more most must make makes made like just over under after before " +
  "being does doing done every given gives into keep kept many much need needs none same some still take takes uses using want wants work " +
  "works without within across along being both either neither nothing where whether there these those through during").split(" "));
export const DRIFT_THRESHOLD = 0.6;

function terms(text) {
  return [...new Set((String(text).toLowerCase().match(/[a-z][a-z0-9+#.-]*[a-z0-9+#]/g) || []).filter((t) => t.length >= 4 && !STOP.has(t)))];
}

// Light stemming so "validates" matches "validation" and "analyzing" matches "analyze".
const stem = (t) => t.replace(/(ations?|ings?|ers?|ed|es|s)$/, "").slice(0, 7);

export function descriptionCoverage(skill) {
  const description = typeof skill.frontmatter?.description === "string" ? skill.frontmatter.description : "";
  const wanted = terms(description);
  const docs = skill.files.filter((f) => f.endsWith(".md") && f !== "SKILL.md" && !f.startsWith("tests/"));
  const content = [skill.body || "", ...docs.map((f) => readFileSync(join(skill.dir, f), "utf8"))].join("\n").toLowerCase();
  const contentStems = new Set(terms(content).map(stem));
  const missing = wanted.filter((t) => !content.includes(t) && !contentStems.has(stem(t)));
  return { wanted, missing, ratio: wanted.length ? (wanted.length - missing.length) / wanted.length : 1 };
}

export function checkDescriptionDrift(skill) {
  if (!skill.frontmatter || !skill.body) return [];
  const { wanted, missing, ratio } = descriptionCoverage(skill);
  if (wanted.length < 5 || ratio >= DRIFT_THRESHOLD) return [];
  return [finding("drift", "warning", "description-body-drift", `only ${Math.round(ratio * 100)}% of the description's key terms appear in SKILL.md or its references (missing: ${missing.slice(0, 8).join(", ")}); the description may promise behaviour the body no longer has`, { file: "SKILL.md" })];
}
