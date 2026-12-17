// Maintenance analysis for an existing skill. Everything here reads; nothing writes to the skill. The result is a
// report of findings and proposals for the skill's owner (maintenance-report.schema.json).
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { listFiles, loadSkill } from "./lib/skill.mjs";
import { descriptionCoverage, DRIFT_THRESHOLD } from "./lib/drift.mjs";
import { extractCapabilities } from "./lib/inventory.mjs";
import { loadDetectorCatalog } from "./lib/detectors.mjs";
import { validateSkill } from "./validate_skill.mjs";

const DAY = 24 * 60 * 60 * 1000;
const VERDICT_RANK = { ready: 0, acceptable: 1, "needs-review": 2, "needs-improvement": 3, rejected: 4 };
const STATUS_RANK = { passed: 0, "passed-with-warnings": 1, failed: 2 };
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
const sha256 = (b) => createHash("sha256").update(b).digest("hex");

export function bumpVersion(version, bump) {
  const m = String(version).match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!m) return null;
  const [maj, min, pat] = m.slice(1).map(Number);
  if (bump === "major") return `${maj + 1}.0.0`;
  if (bump === "minor") return `${maj}.${min + 1}.0`;
  if (bump === "patch") return `${maj}.${min}.${pat + 1}`;
  return version;
}

const cmpVersion = (a, b) => {
  const pa = String(a).split(".").map(Number);
  const pb = String(b).split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
};

export function compareToPackage(skill, auditPath) {
  if (!auditPath || !existsSync(auditPath)) return { compared: false };
  const audit = readJson(auditPath);
  const before = new Map((audit.files || []).map((f) => [f.path, f.sha256]));
  const now = new Map(listFiles(skill.dir).map((rel) => [rel, sha256(readFileSync(join(skill.dir, rel)))]));
  return {
    compared: true,
    baselineVersion: audit.version,
    added: [...now.keys()].filter((k) => !before.has(k)).sort(),
    changed: [...now.keys()].filter((k) => before.has(k) && before.get(k) !== now.get(k)).sort(),
    removed: [...before.keys()].filter((k) => !now.has(k)).sort(),
  };
}

export function proposeVersion(currentVersion, changes) {
  if (!changes.compared) return { bump: "unknown", reason: "No previous package audit was given, so changes since the last release cannot be measured." };
  const touched = changes.added.length + changes.changed.length + changes.removed.length;
  if (cmpVersion(currentVersion, changes.baselineVersion) > 0) return { bump: "already-bumped", from: changes.baselineVersion, to: currentVersion, reason: `The manifest already moved from ${changes.baselineVersion} to ${currentVersion} since the packaged release.` };
  if (!touched) return { bump: "none", from: currentVersion, reason: "No file differs from the packaged release." };
  const bump = changes.removed.length ? "major" : changes.added.length || changes.changed.includes("SKILL.md") ? "minor" : "patch";
  const why = bump === "major" ? `files were removed (${changes.removed.join(", ")}), which can break agents or links that relied on them` : bump === "minor" ? "SKILL.md changed or files were added, which changes behaviour" : "only supporting files changed";
  return { bump, from: currentVersion, to: bumpVersion(currentVersion, bump), reason: `Proposed ${bump}: ${why}.` };
}

function lastHistory(historyPath, name) {
  if (!historyPath || !existsSync(historyPath)) return null;
  const entries = readFileSync(historyPath, "utf8").split(/\r?\n/).filter(Boolean).map((l) => {
    try {
      return JSON.parse(l);
    } catch {
      return null;
    }
  }).filter((e) => e && e.skill === name);
  return entries.sort((a, b) => a.date.localeCompare(b.date)).at(-1) || null;
}

export function compareValidation(previous, current) {
  if (!previous) return { compared: false, regressions: [] };
  const regressions = [];
  if ((STATUS_RANK[current.status] ?? 9) > (STATUS_RANK[previous.status] ?? 9)) regressions.push(`validation status went from ${previous.status} to ${current.status}`);
  if (current.errors > (previous.errors ?? 0)) regressions.push(`errors rose from ${previous.errors ?? 0} to ${current.errors}`);
  if (current.warnings > (previous.warnings ?? 0)) regressions.push(`warnings rose from ${previous.warnings ?? 0} to ${current.warnings}`);
  if ((VERDICT_RANK[current.verdict] ?? 9) > (VERDICT_RANK[previous.verdict] ?? 9)) regressions.push(`verdict went from ${previous.verdict} to ${current.verdict}`);
  if (typeof previous.automatedScore === "number" && current.automatedScore < previous.automatedScore) regressions.push(`automated score fell from ${previous.automatedScore} to ${current.automatedScore}`);
  return { compared: true, previous, current, regressions };
}

export function compareEvaluations(previous, current) {
  if (!previous || !current) return { compared: false, regressions: [], improvements: [] };
  const prev = new Map(previous.results.map((r) => [r.scenario, r.status]));
  const regressions = [];
  const improvements = [];
  for (const r of current.results) {
    const before = prev.get(r.scenario);
    if (!before) continue;
    if (before === "passed" && r.status !== "passed") regressions.push(`${r.scenario}: passed before, ${r.status} now`);
    if (before !== "passed" && r.status === "passed") improvements.push(`${r.scenario}: ${before} before, passed now`);
  }
  const note = previous.adapter.realAgent !== current.adapter.realAgent ? "The two runs used different kinds of adapter (real agent versus stub); compare like with like." : !current.adapter.realAgent ? "Both runs used a stub adapter; this compares the suite, not agent behaviour." : undefined;
  return { compared: true, regressions, improvements, ...(note ? { note } : {}) };
}

export function technologyAlignment(skill, profilePath) {
  if (!profilePath || !existsSync(profilePath)) return { checked: false };
  const profile = readJson(profilePath);
  const detectors = loadDetectorCatalog().detectors;
  const text = [skill.frontmatter?.description, skill.manifest?.description, ...(skill.manifest?.category?.technologies || [])].join(" ").toLowerCase();
  const mentioned = detectors.filter((d) => new RegExp(`\\b${d.id.replace(/-/g, "[- ]?")}\\b|\\b${d.name.toLowerCase().replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}\\b`).test(text));
  const projectUses = new Map(profile.technologies.filter((t) => t.status !== "declared-only").map((t) => [t.id, t]));
  const skillCaps = new Set(extractCapabilities(skill).map((c) => c.id));
  const missing = profile.technologies.filter((t) => t.status !== "declared-only" && !mentioned.some((d) => d.id === t.id) && detectors.find((d) => d.id === t.id)?.capabilities.some((c) => skillCaps.has(c)) && !detectors.find((d) => d.id === t.id)?.externalTool);
  return {
    checked: true,
    profile: profilePath,
    skillTechnologies: mentioned.map((d) => d.id),
    notUsedByProject: mentioned.filter((d) => !projectUses.has(d.id)).map((d) => d.id),
    missingFromSkill: missing.map((t) => t.id),
  };
}

export async function maintenanceReport({ skillDir, auditPath, historyPath, profilePath, previousEvaluationPath, currentEvaluationPath, maxSourceAgeDays = 365, now = new Date() }) {
  const skill = loadSkill(skillDir);
  const m = skill.manifest || {};
  const name = m.name || skill.frontmatter?.name || skill.dirName;
  const version = m.version || skill.frontmatter?.metadata?.version || null;

  const sources = (m.research?.sources || []).map((s) => {
    const age = s.accessed ? Math.floor((now - Date.parse(s.accessed)) / DAY) : null;
    return { title: s.title, url: s.url, ...(s.accessed ? { accessed: s.accessed, ageDays: age } : {}), ...(s.version ? { version: s.version } : {}), status: age === null ? "undated" : age > maxSourceAgeDays ? "stale" : "current" };
  });
  const technology = technologyAlignment(skill, profilePath);
  const cov = descriptionCoverage(skill);
  const description = { coverage: Number(cov.ratio.toFixed(2)), missingTerms: cov.missing, drift: cov.wanted.length >= 5 && cov.ratio < DRIFT_THRESHOLD };
  const changes = compareToPackage(skill, auditPath);
  const versionProposal = version ? proposeVersion(version, changes) : { bump: "unknown", reason: "The skill has no version to compare." };

  const result = await validateSkill(skill.dir, { external: !skill.manifest });
  const currentValidation = { status: !result.passed ? "failed" : result.summary.warnings ? "passed-with-warnings" : "passed", verdict: result.verdict, errors: result.summary.errors, warnings: result.summary.warnings, automatedScore: result.automatedScore };
  const validation = compareValidation(lastHistory(historyPath, name), currentValidation);
  const evaluation = compareEvaluations(previousEvaluationPath && existsSync(previousEvaluationPath) ? readJson(previousEvaluationPath) : null, currentEvaluationPath && existsSync(currentEvaluationPath) ? readJson(currentEvaluationPath) : null);

  const proposals = [];
  for (const s of sources.filter((x) => x.status !== "current")) proposals.push({ kind: "refresh-source", summary: s.status === "stale" ? `Re-open "${s.title}" (last accessed ${s.ageDays} days ago) and check every rule that cites it; update the access date and version.` : `"${s.title}" has no access date; open it and record one.`, files: ["skill-manifest.json"], status: "proposed" });
  if (technology.checked && technology.missingFromSkill.length) proposals.push({ kind: "update-technology-guidance", summary: `The project uses ${technology.missingFromSkill.join(", ")} for this skill's responsibility, but the skill never mentions it; add guidance or narrow the description.`, files: ["SKILL.md"], status: "proposed" });
  if (technology.checked && technology.notUsedByProject.length) proposals.push({ kind: "update-technology-guidance", summary: `The skill names ${technology.notUsedByProject.join(", ")}, which the analyzed project does not use; check whether that guidance still applies here.`, files: ["SKILL.md"], status: "proposed" });
  if (description.drift) proposals.push({ kind: "fix-description-drift", summary: `Only ${Math.round(description.coverage * 100)}% of the description's key terms appear in the body (missing: ${description.missingTerms.slice(0, 6).join(", ")}); update the description or restore the behaviour it promises.`, files: ["SKILL.md", "skill-manifest.json"], status: "proposed" });
  if (["patch", "minor", "major"].includes(versionProposal.bump)) proposals.push({ kind: "bump-version", summary: `Bump the version from ${versionProposal.from} to ${versionProposal.to}. ${versionProposal.reason}`, files: ["skill-manifest.json", "SKILL.md"], status: "proposed" });
  for (const r of [...validation.regressions, ...evaluation.regressions]) proposals.push({ kind: "fix-regression", summary: `Regression: ${r}.`, status: "proposed" });
  if (!existsSync(join(skill.dir, "tests", "evaluations.json"))) proposals.push({ kind: "add-evaluations", summary: "Add tests/evaluations.json so behavioural regressions can be detected by run_evaluations.mjs.", files: ["tests/evaluations.json"], status: "proposed" });

  const regressed = validation.regressions.length || evaluation.regressions.length;
  return {
    schemaVersion: "1.0",
    kind: "maintenance-report",
    skill: { name, version, path: skill.dir },
    generatedAt: now.toISOString().replace(/\.\d{3}Z$/, "Z"),
    status: regressed ? "regressed" : proposals.length ? "needs-attention" : "current",
    sources,
    technology,
    description,
    changes,
    versionProposal,
    regression: { validation, evaluation },
    proposals,
  };
}

export function reportMarkdown(r) {
  const lines = [`# Maintenance report: ${r.skill.name} ${r.skill.version ?? ""}`.trim(), "", `Status: **${r.status}** (generated ${r.generatedAt}). Nothing in the skill was changed; every item below is a proposal for its owner.`, ""];
  lines.push("## Sources", "");
  if (!r.sources.length) lines.push("- No research sources recorded.");
  for (const s of r.sources) lines.push(`- ${s.status}: ${s.title}${s.accessed ? ` (accessed ${s.accessed}, ${s.ageDays} days ago)` : ""}`);
  lines.push("", "## Technology alignment", "", r.technology.checked ? `- Skill mentions: ${r.technology.skillTechnologies.join(", ") || "none recognized"}\n- Not used by the project: ${r.technology.notUsedByProject.join(", ") || "none"}\n- Used by the project but missing from the skill: ${r.technology.missingFromSkill.join(", ") || "none"}` : "- Not checked (no project profile given).");
  lines.push("", "## Description", "", `- ${Math.round(r.description.coverage * 100)}% of key terms found in the body${r.description.drift ? " (drift)" : ""}`);
  lines.push("", "## Changes since the last package", "", r.changes.compared ? `- Baseline ${r.changes.baselineVersion}: ${r.changes.added.length} added, ${r.changes.changed.length} changed, ${r.changes.removed.length} removed` : "- Not compared (no package audit given).", `- Version: ${r.versionProposal.bump}. ${r.versionProposal.reason}`);
  lines.push("", "## Regression", "", r.regression.validation.compared ? `- Validation: ${r.regression.validation.regressions.join("; ") || "no regression"}` : "- Validation: no previous result to compare.", r.regression.evaluation.compared ? `- Evaluation: ${r.regression.evaluation.regressions.join("; ") || "no regression"}${r.regression.evaluation.note ? ` (${r.regression.evaluation.note})` : ""}` : "- Evaluation: not compared.");
  lines.push("", "## Proposals", "");
  if (!r.proposals.length) lines.push("- None.");
  for (const p of r.proposals) lines.push(`- [${p.kind}] ${p.summary}`);
  return `${lines.join("\n")}\n`;
}
