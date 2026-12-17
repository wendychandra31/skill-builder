#!/usr/bin/env node
// Scores a skill against the configurable rubric in schemas/quality-rubric.json.
// Automated checks are deterministic signals, not proof of quality. Technical correctness can only come from a
// review file; without one the verdict is "needs-review", never "ready".
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { finding, printFindings, parseArgs, runCli, asList } from "./lib/findings.mjs";
import { SCHEMA_DIR, readJson } from "./lib/skill.mjs";
import { headings, maskCode, parseScenarios, SCENARIO_FIELDS, stripInlineCode } from "./lib/markdown.mjs";
import { SKILL_MD_MAX_LINES, BODY_TOKEN_BUDGET, CODEX_DESCRIPTION_MAX } from "./lib/platforms.mjs";
import { collectFindings } from "./lib/pipeline.mjs";

const CHECK = "quality";

const CRITICAL_BY_CODE = {
  "required-field-missing": "frontmatter-invalid",
  "unknown-field": "frontmatter-invalid",
  "name-invalid": "frontmatter-invalid",
  "name-too-long": "frontmatter-invalid",
  "name-not-string": "frontmatter-invalid",
  "name-directory-mismatch": "frontmatter-invalid",
  "description-too-long": "frontmatter-invalid",
  "description-not-string": "frontmatter-invalid",
  "frontmatter-missing": "frontmatter-invalid",
  "frontmatter-unparseable": "frontmatter-invalid",
  "skill-md-missing": "frontmatter-invalid",
  "skill-dir-missing": "frontmatter-invalid",
  "compatibility-invalid": "frontmatter-invalid",
  "metadata-not-map": "frontmatter-invalid",
  "metadata-value-not-string": "frontmatter-invalid",
  "activation-condition-missing": "frontmatter-invalid",
  "manifest-invalid": "manifest-invalid",
  "broken-reference": "broken-reference",
  "link-escapes-skill": "broken-reference",
  "absolute-path-link": "broken-reference",
  "unresolved-placeholder": "unresolved-placeholder",
  "empty-file": "unresolved-placeholder",
  "unsafe-execution-instruction": "unsafe-execution-instruction",
  "secret-detected": "secret-detected",
  "script-reads-secrets": "secret-detected",
  "missing-security-guardrails": "missing-security-guardrails",
  "unsupported-platform-claim": "unsupported-platform-claim",
  "unsupported-evaluation-claim": "unsupported-evaluation-claim",
  "dependency-cycle": "dependency-cycle",
  "dependency-on-user-invoked-skill": "dependency-on-user-invoked-skill",
  "missing-required-dependency": "missing-required-dependency",
  "invocation-metadata-inconsistent": "invocation-metadata-inconsistent",
  "missing-research-sources": "missing-research-sources",
  "duplicate-skill-name": "manifest-invalid",
};

export function loadRubric(path = join(SCHEMA_DIR, "quality-rubric.json")) {
  const rubric = readJson(path);
  const total = rubric.dimensions.reduce((s, d) => s + d.weight, 0);
  if (total !== 100) throw new Error(`rubric weights sum to ${total}, expected 100`);
  for (const d of rubric.dimensions) if (!["automated", "review"].includes(d.mode)) throw new Error(`dimension ${d.id}: mode must be automated or review`);
  return rubric;
}

function read(skill, rel) {
  const p = join(skill.dir, rel);
  return existsSync(p) ? readFileSync(p, "utf8") : "";
}

function contentFiles(skill) {
  return skill.files.filter((f) => f.endsWith(".md") && !f.startsWith("tests/") && !f.endsWith(".template"));
}

// Placeholder scan: unreplaced template tokens and TODO-style stubs in shipped prose. Templates are exempt.
export function findPlaceholders(skill) {
  const out = [];
  for (const file of skill.files) {
    // Templates and assets hold placeholders by design; an empty __init__.py is normal Python.
    if (file.endsWith(".template") || /^(assets|templates)\//.test(file) || !/\.(md|json|ya?ml|mjs|js|py|sh|sql|txt)$/.test(file)) continue;
    const raw = read(skill, file);
    if (raw.trim() === "" && /(^|\/)__init__\.py$/.test(file)) continue;
    if (raw.trim() === "") {
      out.push(finding(CHECK, "error", "empty-file", "file is empty", { file }));
      continue;
    }
    const isMd = file.endsWith(".md");
    const text = isMd ? maskCode(raw) : raw;
    text.split("\n").forEach((line, i) => {
      const clean = isMd ? stripInlineCode(line) : line;
      // In code, only comments can hold stub text; string and regex literals are the program's own data.
      const stub = isMd
        ? /^\s*(?:[-*]\s*|#+\s*)?(TODO|TBD|FIXME)\b/.test(clean) || /lorem ipsum/i.test(clean)
        : /^\s*(\/\/|#|\*|--)\s*(TODO|TBD|FIXME)\b/.test(clean);
      // Template tokens are checked only in the files skill-creator's templates produce; code uses double braces legitimately.
      const templated = isMd || file === "skill-manifest.json" || file === "agents/openai.yaml";
      if (templated && /\{\{\s*[A-Z][A-Z0-9_]*\s*(:[^}]*)?\}\}/.test(clean)) out.push(finding(CHECK, "error", "unresolved-placeholder", `unreplaced template token: ${clean.trim().slice(0, 80)}`, { file, line: i + 1 }));
      else if (stub) out.push(finding(CHECK, "error", "unresolved-placeholder", `stub text: ${clean.trim().slice(0, 80)}`, { file, line: i + 1 }));
    });
  }
  return out;
}

function sentences(text) {
  return maskCode(text)
    .split(/(?<=[.!?])\s+|\n/)
    .map((s) => s.toLowerCase().replace(/[`*_>#|-]/g, " ").replace(/\s+/g, " ").trim())
    .filter((s) => s.split(" ").length >= 10);
}

export function runChecks(skill, findings, rubric) {
  const has = (code) => findings.some((f) => f.code === code);
  const hasError = (check) => findings.some((f) => f.check === check && f.severity === "error");
  const skillMd = skill.skillMdSource || "";
  const body = skill.body || "";
  const heads = headings(skillMd).map((h) => h.text);
  const allMd = contentFiles(skill).map((f) => read(skill, f)).join("\n");
  const workflowText = [body, ...skill.files.filter((f) => f.startsWith("workflows/")).map((f) => read(skill, f))].join("\n");
  const evalText = read(skill, "tests/evaluation-scenarios.md");
  const scenarios = parseScenarios(evalText);
  const placeholders = findPlaceholders(skill);
  const extra = [...placeholders];

  const fillerHits = [];
  const lower = maskCode(allMd).toLowerCase();
  for (const phrase of rubric.fillerPhrases) {
    const n = lower.split(phrase).length - 1;
    if (n) fillerHits.push(`${phrase} (${n})`);
  }
  const fillerCount = fillerHits.reduce((s, h) => s + Number(h.match(/\((\d+)\)$/)[1]), 0);

  const seen = new Map();
  const dupes = [];
  for (const f of contentFiles(skill)) {
    for (const s of sentences(read(skill, f))) {
      if (seen.has(s) && seen.get(s) !== f) dupes.push({ s, files: [seen.get(s), f] });
      else if (seen.has(s)) dupes.push({ s, files: [f] });
      else seen.set(s, f);
    }
  }
  for (const d of dupes) extra.push(finding(CHECK, "warning", "duplicate-instruction", `same sentence appears more than once (${d.files.join(", ")}): "${d.s.slice(0, 70)}..."`));
  if (fillerCount > rubric.maxFillerOccurrences) extra.push(finding(CHECK, "warning", "filler-phrases", `instructions that rarely change behaviour: ${fillerHits.join(", ")}`));

  const lines = skillMd.split(/\r?\n/).length;
  const tokens = Math.ceil(body.length / 4);
  if (lines > SKILL_MD_MAX_LINES) extra.push(finding(CHECK, "warning", "skill-md-too-long", `SKILL.md has ${lines} lines; keep it under ${SKILL_MD_MAX_LINES} and move detail to references`, { file: "SKILL.md" }));
  if (tokens > BODY_TOKEN_BUDGET) extra.push(finding(CHECK, "warning", "skill-md-over-token-budget", `SKILL.md body is about ${tokens} tokens; the Agent Skills spec recommends under ${BODY_TOKEN_BUDGET}`, { file: "SKILL.md" }));

  const incomplete = scenarios.filter((s) => SCENARIO_FIELDS.some((f) => !s.fields[f] || !s.fields[f].value));
  for (const s of incomplete) {
    const missing = SCENARIO_FIELDS.filter((f) => !s.fields[f] || !s.fields[f].value);
    extra.push(finding(CHECK, "warning", "scenario-incomplete", `"${s.title}" is missing: ${missing.join(", ")}`, { file: "tests/evaluation-scenarios.md", line: s.line }));
  }

  const research = skill.manifest?.research;
  const purposePara = body.split(/\n\s*\n/).slice(0, 6).some((p) => !/^\s*(#|[-*]|\d+\.|\||```|>)/.test(p) && p.replace(/\s+/g, " ").trim().length >= 60);
  const antiPatternHeading = headings(allMd).find((h) => /anti-?patterns?/i.test(h.text));
  const namedAntiPatterns = (allMd.match(/^\s*[-*]\s+\*\*[^*]{3,}\*\*/gm) || []).length + (allMd.match(/^###\s+/gm) || []).length;
  const decisionTable = /\|[^\n]*\b(if|when|condition|situation|signal|evidence)\b[^\n]*\|\s*\n\|\s*-/i.test(allMd);

  const checks = {
    "research-sources-recorded": !research?.required || (research.sources || []).length > 0,
    "purpose-stated": purposePara,
    "inputs-outputs-stated": heads.some((h) => /\binputs?\b/i.test(h)) && heads.some((h) => /\boutputs?\b/i.test(h)),
    "completion-criteria-present": /\bdone when\b/i.test(body) || heads.some((h) => /completion criteria|definition of done/i.test(h)),
    "manifest-valid": !hasError("manifest"),
    "context-declared": Boolean(skill.manifest?.context),
    "no-orphan-files": !has("orphan-file"),
    "no-placeholders": placeholders.length === 0,
    "numbered-workflow": (workflowText.match(/^\s*\d+\.\s+\S/gm) || []).length >= 3,
    "decision-rules-present": headings(allMd).some((h) => /decision rules?|decision table|choosing|when to/i.test(h.text)) || decisionTable,
    "anti-patterns-named": Boolean(antiPatternHeading) && namedAntiPatterns >= 2,
    "gated-steps": (workflowText.match(/\bdone when\b/gi) || []).length >= 2,
    "low-filler": fillerCount <= rubric.maxFillerOccurrences,
    "within-size-budget": lines <= SKILL_MD_MAX_LINES && tokens <= BODY_TOKEN_BUDGET,
    "no-duplicate-instructions": dupes.length === 0,
    "evaluation-file-present": evalText.length > 0,
    "enough-scenarios": scenarios.length >= rubric.minimumScenarios,
    "scenario-fields-complete": scenarios.length > 0 && incomplete.length === 0,
    "negative-scenario-present": scenarios.some((s) => ["negative", "boundary"].includes(s.type)),
    "verification-section-present": heads.some((h) => /verif/i.test(h)),
    "evaluation-claims-supported": !has("unsupported-evaluation-claim") && !has("scenario-count-drift"),
    "no-secrets": !has("secret-detected") && !has("script-reads-secrets"),
    "no-unguarded-dangerous-commands": !has("unsafe-execution-instruction"),
    "security-section-when-needed": !has("missing-security-guardrails"),
    "untrusted-input-stated": !has("untrusted-input-not-stated"),
    "scripts-avoid-secrets-and-network": !has("script-reads-secrets") && !has("script-network-access"),
    "frontmatter-valid": !findings.some((f) => f.check === "frontmatter" && f.severity === "error" && f.code !== "invocation-metadata-inconsistent"),
    "invocation-metadata-consistent": !has("invocation-metadata-inconsistent"),
    "platform-claims-supported": !has("unsupported-platform-claim"),
    "codex-description-length": typeof skill.frontmatter?.description === "string" && [...skill.frontmatter.description].length <= CODEX_DESCRIPTION_MAX,
  };
  return { checks, extra };
}

// review: { "<dimension-id>": { "score": 0-100, "reviewer": "...", "date": "YYYY-MM-DD", "notes": "..." } }
export function scoreSkill(skill, findings, rubric, review = {}) {
  const { checks, extra } = runChecks(skill, findings, rubric);
  const all = [...findings, ...extra];
  const critical = [...new Set(all.filter((f) => f.severity === "error" && CRITICAL_BY_CODE[f.code]).map((f) => CRITICAL_BY_CODE[f.code]))]
    .filter((c) => rubric.criticalFailures.includes(c));

  const dimensions = rubric.dimensions.map((d) => {
    const results = d.checks.map((id) => {
      if (!(id in checks)) throw new Error(`rubric names unknown check "${id}"`);
      return { id, pass: checks[id] };
    });
    if (d.mode === "review") {
      const r = review[d.id];
      const valid = r && typeof r.score === "number" && r.score >= 0 && r.score <= 100 && r.reviewer && r.date;
      return { ...d, results, score: valid ? r.score : null, reviewed: Boolean(valid), review: valid ? r : undefined };
    }
    const passed = results.filter((r) => r.pass).length;
    return { ...d, results, score: Math.round((100 * passed) / results.length) };
  });

  const scored = dimensions.filter((d) => d.score !== null);
  const scoredWeight = scored.reduce((s, d) => s + d.weight, 0);
  const weighted = scored.reduce((s, d) => s + (d.weight * d.score) / 100, 0);
  const complete = scoredWeight === 100;
  const score = complete ? Math.round(weighted) : null;
  const automatedScore = scoredWeight ? Math.round((100 * weighted) / scoredWeight) : 0;

  let verdict;
  const t = rubric.thresholds;
  if (critical.length) verdict = "rejected";
  else if (!complete) verdict = "needs-review";
  else if (score >= t.ready) verdict = "ready";
  else if (score >= t.acceptable) verdict = "acceptable";
  else if (score >= t.needsImprovement) verdict = "needs-improvement";
  else verdict = "rejected";

  return { verdict, score, automatedScore, scoredWeight, critical, dimensions, findings: all };
}

export function formatScore(result) {
  const lines = [];
  lines.push(`Verdict: ${result.verdict.toUpperCase()}`);
  if (result.score !== null) lines.push(`Score: ${result.score}/100`);
  else lines.push(`Score: incomplete. Automated dimensions (${result.scoredWeight}% of weight) score ${result.automatedScore}/100; review-only dimensions are unscored.`);
  if (result.critical.length) lines.push(`Critical failures (block approval regardless of score): ${result.critical.join(", ")}`);
  for (const d of result.dimensions) {
    const s = d.score === null ? "needs review" : `${d.score}/100`;
    lines.push(`  ${d.label.padEnd(28)} weight ${String(d.weight).padStart(2)}%  ${s}`);
    for (const r of d.results) lines.push(`      ${r.pass ? "pass" : "FAIL"}  ${r.id}`);
  }
  return lines.join("\n");
}

const USAGE = "usage: node check_skill_quality.mjs <skill-dir> [--rubric file] [--review file] [--roots dirs] [--external] [--json]";

async function main(argv) {
  const args = parseArgs(argv, { flags: ["json", "external"], options: ["rubric", "review", "roots"] });
  if (args._.length !== 1) throw new Error("expected one skill directory");
  const rubric = loadRubric(args.rubric);
  const review = args.review ? readJson(args.review) : {};
  const { skill, findings } = await collectFindings(args._[0], { roots: asList(args.roots), external: args.external });
  const result = scoreSkill(skill, findings, rubric, review);
  if (args.json) console.log(JSON.stringify(result, null, 2));
  else {
    printFindings(`Quality findings for ${args._[0]}`, result.findings.filter((f) => f.severity !== "info"));
    console.log(formatScore(result));
  }
  return result.critical.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) runCli(main, USAGE);
