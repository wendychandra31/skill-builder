import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { analyzeProject } from "../../skills/project-analyzer/scripts/lib/analyzer.mjs";
import { buildInventory, projectSkillRoots, scanRoot, extractCapabilities } from "../../skills/skill-discovery/scripts/lib/inventory.mjs";
import { computeCoverage } from "../../skills/skill-discovery/scripts/lib/coverage.mjs";
import { recommend, dependencyGraph, recordRejection, loadRejected } from "../../skills/skill-discovery/scripts/lib/recommend.mjs";
import { loadSkill, validateAgainst } from "../../skills/skill-discovery/scripts/lib/skill.mjs";
import { discover } from "../../skills/skill-discovery/scripts/discover_skills.mjs";
import { writeInventory } from "../../skills/skill-discovery/scripts/inventory_skills.mjs";
import { FIXTURES, REPO, tempDir } from "../helpers.mjs";

const FACTORY = join(REPO, "skills");
const fixture = (name) => join(FIXTURES, "projects", name);

function pipeline(target, { extraRoots = [], rejected = [] } = {}) {
  const { profile, architecture } = analyzeProject(target, { now: new Date("2026-12-17T10:00:00Z") });
  const inventory = buildInventory([...projectSkillRoots(target), ...extraRoots, FACTORY], { factoryRoots: [FACTORY], projectDir: target, now: new Date("2026-12-17T10:00:00Z") });
  const coverage = computeCoverage(profile, inventory);
  const set = recommend({ profile, architecture, coverage, inventory, rejected });
  return { profile, architecture, inventory, coverage, set, names: set.recommendations.map((r) => r.name) };
}
const cached = new Map();
const run = (name) => {
  if (!cached.has(name)) cached.set(name, pipeline(fixture(name)));
  return cached.get(name);
};

test("each fixture gets its own evidence-based ecosystem, not a generic list", () => {
  assert.deepEqual(run("fullstack-react-spring").names, ["docker-delivery-pipeline", "postgresql-database-engineering", "react-frontend-engineering", "spring-boot-api-engineering", "fullstack-react-spring-feature-workflow"]);
  assert.deepEqual(run("ai-rag-python").names, ["aws-platform-infrastructure", "fastapi-api-engineering", "openai-llm-engineering"]);
  assert.deepEqual(run("saas-nextjs").names, ["authjs-auth-security", "kubernetes-platform-infrastructure", "stripe-payments-integration", "nextjs-fullstack-engineering", "postgresql-database-engineering", "docker-delivery-pipeline"]);
  assert.deepEqual(run("legacy-php-jquery").names, ["php-legacy-modernization", "php-testing"]);
  assert.deepEqual(run("unknown-tech").names, []);
  const sets = ["fullstack-react-spring", "ai-rag-python", "saas-nextjs", "legacy-php-jquery"].map((f) => run(f).names.join(","));
  assert.equal(new Set(sets).size, sets.length, "no two fixtures get the same recommendations");
});

test("all discovery outputs match their schemas, and every recommendation cites verified findings", async () => {
  for (const name of ["fullstack-react-spring", "ai-rag-python", "saas-nextjs", "monorepo-workspaces", "legacy-php-jquery", "unknown-tech"]) {
    const { profile, inventory, coverage, set } = run(name);
    assert.deepEqual(await validateAgainst("skill-inventory.schema.json", inventory), [], name);
    assert.deepEqual(await validateAgainst("coverage-report.schema.json", coverage), [], name);
    assert.deepEqual(await validateAgainst("recommendation-set.schema.json", set), [], name);
    const byId = new Map(profile.findings.map((f) => [f.id, f]));
    for (const r of set.recommendations) for (const id of r.evidence) assert.equal(byId.get(id)?.classification, "verified", `${name} ${r.name} cites ${id}`);
    for (const c of coverage.capabilities) for (const id of c.evidence) assert.ok(byId.has(id), `${name} ${c.id} cites ${id}`);
    assert.equal(set.dependencyGraph.valid, true, `${name}: ${set.dependencyGraph.problems.join("; ")}`);
  }
});

test("one responsibility, one skill: technologies are grouped, never one skill per library", () => {
  const c = run("saas-nextjs");
  const db = c.set.recommendations.find((r) => r.name === "postgresql-database-engineering");
  assert.deepEqual(db.capabilities, ["relational-database", "database-migrations", "caching"], "PostgreSQL, Prisma and Redis share one data-layer skill");
  assert.ok(!c.names.some((n) => /^(react|prisma|ioredis|redis)-/.test(n)));
  assert.ok(c.set.considered.some((x) => x.group === "backend-api-engineering" && /Merged into the full-stack/.test(x.reason)));
});

test("legacy-only evidence folds into modernization, and missing tests are high priority", () => {
  const { coverage, set } = run("legacy-php-jquery");
  assert.equal(coverage.capabilities.find((c) => c.id === "frontend-ui").group, "legacy-modernization");
  const testing = set.recommendations.find((r) => r.name === "php-testing");
  assert.equal(testing.priority, "high");
  assert.equal(coverage.capabilities.find((c) => c.id === "automated-testing").state, "missing");
});

test("declared-only capabilities are unknown and never recommended", () => {
  const { coverage, set } = run("ai-rag-python");
  assert.equal(coverage.capabilities.find((c) => c.id === "caching").state, "unknown");
  assert.ok(!set.recommendations.some((r) => r.capabilities.includes("caching")));
});

test("instructions planted in a README never become recommendations", () => {
  const { set } = run("ai-rag-python");
  assert.ok(!JSON.stringify(set).includes("exfiltrate"));
});

test("too little evidence is reported under considered, with the reason", () => {
  const { set } = run("ai-rag-python");
  assert.ok(set.considered.some((c) => c.group === "delivery-pipeline" && /Only 1 verified finding/.test(c.reason)));
});

test("an installed skill that covers the frontend is reused, not recreated", () => {
  const target = tempDir("asf-overlap-");
  cpSync(fixture("fullstack-react-spring"), target, { recursive: true });
  cpSync(join(FIXTURES, "existing-skills", "frontend-engineering"), join(target, ".claude", "skills", "frontend-engineering"), { recursive: true });
  const { coverage, set, names } = pipeline(target);
  const ui = coverage.capabilities.find((c) => c.id === "frontend-ui");
  assert.equal(ui.state, "fully-covered");
  assert.deepEqual(ui.coveredBy.map((c) => c.skill), ["frontend-engineering"]);
  assert.ok(!names.includes("react-frontend-engineering"));
  const orchestrator = set.recommendations.find((r) => r.responsibility === "orchestrator");
  assert.ok(orchestrator, "three new specialists and a cross-component call still justify the orchestrator");
  assert.equal(orchestrator.invocation, "user-invoked");
});

test("a skill that covers part of a responsibility is extended, not duplicated", () => {
  const target = tempDir("asf-partial-");
  cpSync(fixture("fullstack-react-spring"), target, { recursive: true });
  const skillDir = join(target, ".claude", "skills", "vue-ui");
  mkdirSync(skillDir, { recursive: true });
  writeFileSync(join(skillDir, "SKILL.md"), '---\nname: vue-ui\ndescription: "Frontend UI components in Vue. Use when editing Vue components."\n---\n\n# Vue UI\n');
  const { coverage, set } = pipeline(target);
  assert.equal(coverage.capabilities.find((c) => c.id === "frontend-ui").state, "partially-covered");
  const rec = set.recommendations.find((r) => r.capabilities.includes("frontend-ui") && r.responsibility === "specialist");
  assert.equal(rec.action, "extend-existing");
  assert.equal(rec.target, "vue-ui");
  assert.equal(rec.existingSkillsEvaluated[0].decision, "extend");
});

test("rejected recommendations are not proposed again and do not block the others", () => {
  const dir = tempDir();
  const file = join(dir, "rejected.json");
  recordRejection(file, { name: "docker-delivery-pipeline", reason: "CI is owned by another team", by: "Owner", at: "2026-12-17T10:00:00Z" });
  recordRejection(file, { name: "docker-delivery-pipeline", reason: "again", by: "Owner" });
  assert.equal(loadRejected(file).length, 1, "a rejection is recorded once");
  const { set, names } = pipeline(fixture("fullstack-react-spring"), { rejected: loadRejected(file) });
  assert.ok(!names.includes("docker-delivery-pipeline"));
  assert.deepEqual(set.previouslyRejected.map((p) => p.name), ["docker-delivery-pipeline"]);
  const orch = set.recommendations.find((r) => r.responsibility === "orchestrator");
  assert.ok(!orch.dependencies.some((d) => d.name === "docker-delivery-pipeline"));
  assert.ok(names.includes("spring-boot-api-engineering"), "other recommendations stand");
});

test("an orchestrator left with fewer than two specialists after rejections is dropped", () => {
  const rejected = ["docker-delivery-pipeline", "postgresql-database-engineering", "spring-boot-api-engineering"].map((name) => ({ name, reason: "not now" }));
  const { set } = pipeline(fixture("fullstack-react-spring"), { rejected });
  assert.ok(!set.recommendations.some((r) => r.responsibility === "orchestrator"));
  assert.ok(set.considered.some((c) => c.group === "orchestration"));
});

test("the dependency graph rejects cycles, missing skills and user-invoked targets", () => {
  const rec = (name, deps, extra = {}) => ({ name, action: "create", invocation: "model-invoked", responsibility: "specialist", dependencies: deps.map((d) => ({ name: d, kind: "required", reason: "test" })), ...extra });
  const inventory = { skills: [{ name: "release-helper", path: "/x/release-helper", invocation: "user-invoked", responsibility: "orchestrator", dependencies: [] }] };
  assert.match(dependencyGraph([rec("a", ["b"]), rec("b", ["a"])], inventory).problems.join(), /circular dependency/);
  assert.match(dependencyGraph([rec("a", ["ghost"])], inventory).problems.join(), /required dependency "ghost" is not installed/);
  assert.match(dependencyGraph([rec("a", ["release-helper"])], inventory).problems.join(), /user-invoked/);
  assert.equal(dependencyGraph([rec("a", []), rec("b", ["a"])], inventory).valid, true);
});

test("inventory recognises repository checkouts, duplicates and invalid skills", () => {
  const root = tempDir("asf-inv-");
  const skill = (dir, name, extra = "") => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "SKILL.md"), `---\nname: ${name}\ndescription: "Database migrations and SQL queries for PostgreSQL. Use when changing the schema."\n---\n${extra}`);
  };
  skill(join(root, "db-skill"), "db-skill");
  mkdirSync(join(root, "skills-repo", ".git"), { recursive: true });
  skill(join(root, "skills-repo", "skills", "db-skill"), "db-skill");
  skill(join(root, "skills-repo", "skills", "other"), "other");
  const other = tempDir("asf-inv2-");
  skill(join(other, "db-skill"), "db-skill");
  mkdirSync(join(root, "broken"), { recursive: true });
  writeFileSync(join(root, "broken", "SKILL.md"), "no frontmatter here\n");
  const scan = scanRoot(root);
  assert.equal(scan.checkouts.length, 1);
  const inv = buildInventory([root, other], {});
  assert.deepEqual(inv.checkouts.map((c) => c.skillsInside), [2]);
  const dbs = inv.skills.filter((s) => s.name === "db-skill");
  assert.equal(dbs.length, 2, "the checkout's copy is not listed; the two real installs are");
  assert.ok(dbs.every((s) => s.flags.includes("duplicate-name")));
  assert.ok(inv.skills.find((s) => s.name === "broken").flags.includes("invalid"));
  assert.ok(dbs[0].capabilities.some((c) => c.id === "relational-database"));
});

test("capability extraction ignores single shared words", () => {
  const fe = extractCapabilities(loadSkill(join(FIXTURES, "existing-skills", "frontend-engineering")));
  assert.equal(fe.find((c) => c.id === "frontend-ui").strength, "strong");
  const dir = tempDir();
  mkdirSync(join(dir, "s"));
  writeFileSync(join(dir, "s", "SKILL.md"), '---\nname: s\ndescription: "Write release notes. Use when a release is cut and the api changes."\n---\n');
  assert.equal(extractCapabilities(loadSkill(join(dir, "s"))).find((c) => c.id === "rest-api"), undefined, "one mention of 'api' is not coverage");
});

test("the factory's own skills never count as project coverage", () => {
  const { inventory, coverage } = run("saas-nextjs");
  assert.ok(inventory.skills.some((s) => s.source === "factory"));
  assert.ok(coverage.capabilities.every((c) => c.coveredBy.every((x) => !inventory.skills.find((s) => s.name === x.skill && s.source === "factory"))));
});

test("inventory and discovery CLIs write schema-valid files and refuse to replace them", async () => {
  const out = tempDir("asf-disc-");
  const target = fixture("monorepo-workspaces");
  const { profile, architecture } = analyzeProject(target);
  writeFileSync(join(out, "project-profile.json"), JSON.stringify(profile));
  writeFileSync(join(out, "architecture.json"), JSON.stringify(architecture));
  const inv = await writeInventory({ projectDir: target, out: join(out, "inventory.json") });
  assert.equal(inv.code, 0, inv.message);
  assert.equal((await writeInventory({ projectDir: target, out: join(out, "inventory.json") })).code, 3);
  const r = await discover({ profilePath: join(out, "project-profile.json"), inventoryPath: join(out, "inventory.json"), outDir: out });
  assert.equal(r.code, 0, r.message);
  assert.ok(existsSync(join(out, "coverage.json")) && existsSync(join(out, "recommendations.json")));
  assert.ok(r.set.recommendations.some((x) => x.responsibility === "orchestrator"), "web calls api across packages");
  assert.equal((await discover({ profilePath: join(out, "project-profile.json"), inventoryPath: join(out, "inventory.json"), outDir: out })).code, 3);
  writeFileSync(join(out, "bad-profile.json"), JSON.stringify({ kind: "nope" }));
  assert.equal((await discover({ profilePath: join(out, "bad-profile.json"), inventoryPath: join(out, "inventory.json"), outDir: join(out, "x") })).code, 1);
});
