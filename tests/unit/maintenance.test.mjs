import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { bumpVersion, compareEvaluations, compareValidation, proposeVersion, maintenanceReport } from "../../skills/skill-maintenance/scripts/maintenance.mjs";
import { writeMaintenanceReport } from "../../skills/skill-maintenance/scripts/maintenance_report.mjs";
import { packageSkill } from "../../skills/skill-creator/scripts/package_skill.mjs";
import { analyzeProject } from "../../skills/project-analyzer/scripts/lib/analyzer.mjs";
import { validateAgainst } from "../../skills/skill-maintenance/scripts/lib/skill.mjs";
import { FIXTURES, REPO, edit, editJson, freshSkill, tempDir } from "../helpers.mjs";

const NOW = new Date("2026-12-17T10:00:00Z");
const hashTree = (dir) => createHash("sha256").update(JSON.stringify(readFileSync(join(dir, "SKILL.md"), "utf8")) + readFileSync(join(dir, "skill-manifest.json"), "utf8")).digest("hex");

test("version proposals follow what changed since the packaged release", () => {
  const base = { compared: true, baselineVersion: "1.2.0", added: [], changed: [], removed: [] };
  assert.equal(proposeVersion("1.2.0", base).bump, "none");
  assert.deepEqual(proposeVersion("1.2.0", { ...base, changed: ["references/x.md"] }), { bump: "patch", from: "1.2.0", to: "1.2.1", reason: "Proposed patch: only supporting files changed." });
  assert.equal(proposeVersion("1.2.0", { ...base, changed: ["SKILL.md"] }).to, "1.3.0");
  assert.equal(proposeVersion("1.2.0", { ...base, added: ["references/new.md"] }).bump, "minor");
  assert.equal(proposeVersion("1.2.0", { ...base, removed: ["workflows/old.md"] }).to, "2.0.0");
  assert.equal(proposeVersion("1.3.0", { ...base, changed: ["SKILL.md"] }).bump, "already-bumped");
  assert.equal(proposeVersion("1.2.0", { compared: false }).bump, "unknown");
  assert.equal(bumpVersion("0.1.9", "patch"), "0.1.10");
});

test("validation and evaluation regressions are detected, and stub comparisons are flagged", () => {
  const prev = { status: "passed", verdict: "needs-review", errors: 0, warnings: 1, automatedScore: 100 };
  assert.deepEqual(compareValidation(prev, { ...prev }).regressions, []);
  const worse = compareValidation(prev, { status: "failed", verdict: "rejected", errors: 2, warnings: 3, automatedScore: 80 });
  assert.equal(worse.regressions.length, 5);
  assert.equal(compareValidation(null, prev).compared, false);
  const evalOf = (realAgent, statuses) => ({ adapter: { realAgent }, results: Object.entries(statuses).map(([scenario, status]) => ({ scenario, status })) });
  const e = compareEvaluations(evalOf(true, { a: "passed", b: "failed" }), evalOf(true, { a: "blocked", b: "passed" }));
  assert.deepEqual(e.regressions, ["a: passed before, blocked now"]);
  assert.deepEqual(e.improvements, ["b: failed before, passed now"]);
  assert.match(compareEvaluations(evalOf(false, { a: "passed" }), evalOf(true, { a: "passed" })).note, /different kinds of adapter/);
});

test("a full report: stale sources, changes since the package, regression from history, and technology alignment", async () => {
  const root = tempDir("asf-maint-");
  const dir = join(root, "postgresql-performance");
  cpSync(join(REPO, "generated", "skills", "postgresql-performance"), dir, { recursive: true });
  const dist = tempDir("asf-dist-");
  const pkg = await packageSkill(dir, { outDir: dist });
  assert.equal(pkg.ok, true, pkg.message);
  const audit = pkg.zipPath.replace(/\.zip$/, ".audit.json");

  // Changes after the release, and a history entry that was better than today.
  edit(dir, "SKILL.md", (s) => `${s}\n`);
  rmSync(join(dir, "references", "diagnostic-queries.md"));
  edit(dir, "SKILL.md", (s) => s.replace(/\[([^\]]+)\]\(references\/diagnostic-queries\.md[^)]*\)/g, "$1"));
  const history = join(root, "history.jsonl");
  writeFileSync(history, `${JSON.stringify({ skill: "postgresql-performance", date: "2026-12-01T00:00:00Z", status: "passed", verdict: "needs-review", errors: 0, warnings: 0, automatedScore: 100 })}\n`);
  const { profile } = analyzeProject(join(FIXTURES, "projects", "saas-nextjs"));
  const profilePath = join(root, "profile.json");
  writeFileSync(profilePath, JSON.stringify(profile));
  const before = hashTree(dir);

  const report = await maintenanceReport({ skillDir: dir, auditPath: audit, historyPath: history, profilePath, maxSourceAgeDays: 365, now: new Date("2028-06-01T00:00:00Z") });
  assert.deepEqual(await validateAgainst("maintenance-report.schema.json", report), []);
  assert.ok(report.sources.length > 0 && report.sources.every((s) => s.status === "stale"), "sources accessed in 2026 are stale by mid-2028");
  assert.deepEqual(report.changes.removed, ["references/diagnostic-queries.md"]);
  assert.equal(report.versionProposal.bump, "major");
  assert.equal(report.versionProposal.to, "1.0.0");
  assert.ok(report.technology.checked);
  assert.ok(report.technology.skillTechnologies.includes("postgresql"));
  assert.ok(report.technology.missingFromSkill.includes("prisma"), "the project reaches PostgreSQL through Prisma, which the skill never mentions");
  assert.ok(report.proposals.every((p) => p.status === "proposed"));
  assert.ok(report.proposals.some((p) => p.kind === "bump-version"));
  assert.ok(report.proposals.some((p) => p.kind === "refresh-source"));
  assert.equal(hashTree(dir), before, "the skill was not modified");
});

test("a clean skill with no baselines is reported honestly", async () => {
  const { dir } = freshSkill();
  writeFileSync(join(dir, "tests", "evaluations.json"), JSON.stringify({ schemaVersion: "1.0", kind: "evaluation-suite", skill: "dockerfile-review", scenarios: [{ id: "s1", title: "Scenario 1: Single-stage Node image", type: "positive", prompt: "Review it.", assertions: [{ type: "response-contains", value: "x", description: "dddd1" }] }] }));
  const r = await maintenanceReport({ skillDir: dir, now: NOW });
  assert.equal(r.changes.compared, false);
  assert.equal(r.versionProposal.bump, "unknown");
  assert.equal(r.regression.validation.compared, false);
  assert.equal(r.technology.checked, false);
});

test("the report is written outside the skill, never inside it, and never replaced silently", async () => {
  const { dir } = freshSkill();
  assert.equal((await writeMaintenanceReport({ skillDir: dir, outDir: join(dir, "reports") })).code, 3);
  const out = tempDir();
  const first = await writeMaintenanceReport({ skillDir: dir, outDir: out });
  assert.equal(first.code, 0, first.message);
  assert.match(readFileSync(join(out, "maintenance-report.md"), "utf8"), /Nothing in the skill was changed/);
  assert.equal((await writeMaintenanceReport({ skillDir: dir, outDir: out })).code, 3);
  assert.equal((await writeMaintenanceReport({ skillDir: dir, outDir: out, replace: true })).code, 0);
});
