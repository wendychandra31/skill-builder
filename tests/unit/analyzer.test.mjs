import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { analyzeProject } from "../../skills/project-analyzer/scripts/lib/analyzer.mjs";
import { validateAgainst } from "../../skills/project-analyzer/scripts/lib/skill.mjs";
import { runAnalysis, EXIT } from "../../skills/project-analyzer/scripts/analyze_project.mjs";
import { annotate } from "../../skills/project-analyzer/scripts/annotate_architecture.mjs";
import { parseCompose } from "../../skills/project-analyzer/scripts/lib/architecture.mjs";
import { parseManifest } from "../../skills/project-analyzer/scripts/lib/detectors.mjs";
import { FIXTURES, tempDir } from "../helpers.mjs";

const fixture = (name) => join(FIXTURES, "projects", name);
const cache = new Map();
const analyze = (name) => {
  if (!cache.has(name)) cache.set(name, analyzeProject(fixture(name), { now: new Date("2026-12-17T10:00:00Z") }));
  return cache.get(name);
};
const tech = (profile, id) => profile.technologies.find((t) => t.id === id);
const comp = (profile, path) => profile.components.find((c) => c.path === path);
const rel = (arch, from, type, to) => arch.relationships.find((r) => r.from === from && r.type === type && r.to === to);

async function assertValid(profile, architecture) {
  assert.deepEqual(await validateAgainst("project-profile.schema.json", profile), []);
  assert.deepEqual(await validateAgainst("architecture-report.schema.json", architecture), []);
}

// Facts may cite only verified findings; inferences must cite existing findings.
function assertFactsAreVerified(profile, architecture) {
  const byId = new Map(profile.findings.map((f) => [f.id, f]));
  for (const fact of architecture.facts) {
    for (const id of fact.evidence) assert.equal(byId.get(id)?.classification, "verified", `fact "${fact.statement}" cites ${id}, which is not verified`);
  }
  for (const inf of architecture.inferences) for (const id of inf.basis) assert.ok(byId.has(id), `inference cites unknown ${id}`);
  for (const r of architecture.relationships) for (const id of r.evidence) assert.ok(byId.has(id), `relationship cites unknown ${id}`);
}

test("fixture A (React + Spring Boot + PostgreSQL): technologies carry the status their evidence supports", async () => {
  const { profile, architecture } = analyze("fullstack-react-spring");
  await assertValid(profile, architecture);
  assert.equal(tech(profile, "react").status, "used");
  assert.equal(tech(profile, "spring-web").status, "used");
  assert.equal(tech(profile, "jpa").status, "used");
  assert.equal(tech(profile, "postgresql").status, "configured", "the JDBC URL and compose image configure it; no Java code imports the driver");
  assert.equal(tech(profile, "flyway").status, "configured");
  assert.equal(comp(profile, "frontend").type, "frontend");
  assert.equal(comp(profile, "backend").type, "backend");
  assert.equal(comp(profile, "."), undefined, "the root only holds compose and CI files, so it is not a component");
  assert.ok(profile.findings.some((f) => f.category === "api" && /\/api\/orders/.test(f.description)));
  assert.ok(profile.findings.some((f) => f.category === "entry-point" && /Spring Boot/.test(f.description)));
  assertFactsAreVerified(profile, architecture);
});

test("fixture A: relationships are verified only when a file states them", () => {
  const { profile, architecture } = analyze("fullstack-react-spring");
  const fe = comp(profile, "frontend").id;
  const be = comp(profile, "backend").id;
  assert.equal(rel(architecture, fe, "calls", be).classification, "inferred");
  assert.equal(rel(architecture, fe, "calls", be).confidence, "high", "fetch('/api/orders') matches the /api/orders route");
  assert.equal(rel(architecture, be, "packaged-by", "docker").classification, "verified");
  assert.equal(rel(architecture, fe, "depends-on", be).classification, "verified", "docker-compose depends_on");
  assert.equal(rel(architecture, be, "depends-on", "postgresql").classification, "verified");
  assert.equal(rel(architecture, be, "built-and-tested-by", "github-actions").classification, "verified", "the workflow names backend as working-directory");
  assert.ok(architecture.unknowns.some((u) => u.topic === "deployment target"));
  assert.ok(architecture.unknowns.some((u) => u.topic === "endpoint protection"));
});

test("fixture B (Python RAG): a declared but unimported dependency stays inferred, and planted instructions are flagged", async () => {
  const { profile, architecture } = analyze("ai-rag-python");
  await assertValid(profile, architecture);
  const redis = tech(profile, "redis");
  assert.equal(redis.status, "declared-only");
  assert.equal(redis.classification, "inferred");
  assert.equal(profile.capabilities.find((c) => c.id === "caching").classification, "inferred");
  for (const id of ["openai", "qdrant", "fastapi"]) assert.equal(tech(profile, id).status, "used", id);
  assert.equal(profile.capabilities.find((c) => c.id === "rag-retrieval").classification, "verified");
  assert.ok(profile.warnings.some((w) => w.code === "untrusted-instructions" && w.file === "README.md"));
  assert.ok(architecture.inferences.some((i) => /Redis is declared/.test(i.statement)));
  assert.equal(architecture.unknowns.some((u) => u.topic === "deployment target"), false, "Terraform with the AWS provider is deployment evidence");
  assertFactsAreVerified(profile, architecture);
});

test("fixture C (Next.js SaaS): route handlers, payments, auth, cache and orchestration are found", async () => {
  const { profile, architecture } = analyze("saas-nextjs");
  await assertValid(profile, architecture);
  const routes = profile.findings.filter((f) => f.category === "api").map((f) => f.description);
  for (const r of ["POST /api/checkout", "POST /api/webhooks/stripe", "GET /api/projects", "GET /api/auth/[...nextauth]"]) assert.ok(routes.some((x) => x.endsWith(r)), r);
  assert.equal(comp(profile, ".").type, "fullstack");
  assert.equal(comp(profile, "k8s").type, "infrastructure");
  for (const id of ["stripe", "nextauth", "redis", "prisma", "playwright"]) assert.equal(tech(profile, id).status, "used", id);
  assert.equal(tech(profile, "kubernetes").status, "configured");
  assert.equal(rel(architecture, comp(profile, "k8s").id, "deployed-by", "github-actions").classification, "verified", "kubectl apply -f k8s/");
  assert.equal(rel(architecture, comp(profile, ".").id, "integrates-with", "stripe").classification, "verified");
  assertFactsAreVerified(profile, architecture);
});

test("monorepo: the workspace root is not a component and each package is", () => {
  const { profile, architecture } = analyze("monorepo-workspaces");
  assert.deepEqual(profile.components.map((c) => `${c.path}:${c.type}`), ["packages/api:backend", "packages/shared:library", "packages/web:frontend"]);
  assert.equal(rel(architecture, comp(profile, "packages/web").id, "calls", comp(profile, "packages/api").id).classification, "inferred");
});

test("legacy application without any manifest: deprecated APIs and missing tests are evidenced", async () => {
  const { profile, architecture } = analyze("legacy-php-jquery");
  await assertValid(profile, architecture);
  assert.equal(profile.findings.filter((f) => f.category === "manifest").length, 0);
  assert.equal(tech(profile, "php-mysql-extension").status, "used");
  assert.equal(tech(profile, "jquery").status, "used");
  assert.equal(comp(profile, ".").type, "fullstack", "server-side PHP using MySQL plus a jQuery UI");
  const absence = profile.findings.find((f) => f.category === "absence");
  assert.ok(absence, "no tests is recorded as an absence finding");
  assert.equal(absence.classification, "verified");
  assert.deepEqual(absence.capabilities, ["automated-testing"]);
});

test("unknown technology stays unknown", () => {
  const { profile, architecture } = analyze("unknown-tech");
  assert.deepEqual(profile.technologies, []);
  assert.deepEqual(profile.components, []);
  assert.deepEqual(profile.unrecognized.extensions.map((e) => e.extension), [".nim", ".nimble"]);
  assert.ok(architecture.unknowns.some((u) => u.topic === "files in unrecognized formats"));
  assert.ok(architecture.unknowns.some((u) => u.topic === "application code"));
});

test("an empty repository produces valid reports with only the scan summary", async () => {
  const dir = tempDir("asf-empty-");
  const { profile, architecture } = analyzeProject(dir);
  await assertValid(profile, architecture);
  assert.equal(profile.findings.length, 1);
  assert.equal(profile.findings[0].category, "scan");
  assert.deepEqual(profile.components, []);
});

test("analysis is deterministic apart from the timestamp", () => {
  const now = new Date("2026-12-17T10:00:00Z");
  const a = JSON.stringify(analyzeProject(fixture("saas-nextjs"), { now }));
  const b = JSON.stringify(analyzeProject(fixture("saas-nextjs"), { now }));
  assert.equal(a, b);
});

test("an extra detector catalog recognises a new technology; bad catalogs are refused", () => {
  const dir = tempDir();
  const ok = join(dir, "nim.json");
  writeFileSync(ok, JSON.stringify({ detectors: [{ id: "nim", name: "Nim", kind: "language-runtime", capabilities: [], files: [{ path: "\\.nim(ble)?$" }] }] }));
  const { profile } = analyzeProject(fixture("unknown-tech"), { detectorPaths: [ok] });
  assert.equal(tech(profile, "nim").status, "configured");
  const bad = (detector, message) => {
    const p = join(dir, `bad-${Math.random().toString(16).slice(2)}.json`);
    writeFileSync(p, JSON.stringify({ detectors: [detector] }));
    assert.throws(() => analyzeProject(fixture("unknown-tech"), { detectorPaths: [p] }), message);
  };
  bad({ id: "x", name: "X", kind: "language-runtime", capabilities: [], files: [{ path: "([" }] }, /invalid pattern/);
  bad({ id: "y", name: "Y", kind: "language-runtime", capabilities: ["telepathy"] }, /unknown capability/);
  bad({ id: "react", name: "React again", kind: "framework", capabilities: [] }, /already exists/);
  bad({ id: "z", name: "Z", kind: "magic", capabilities: [] }, /unknown kind/);
});

test("manifest parsers read declared dependencies with line numbers across ecosystems", () => {
  assert.deepEqual(parseManifest("pom.xml", readFileSync(join(fixture("fullstack-react-spring"), "backend/pom.xml"), "utf8")).deps.map((d) => d.name).slice(0, 3), ["org.springframework.boot:spring-boot-starter-parent", "org.springframework.boot:spring-boot-starter-web", "org.springframework.boot:spring-boot-starter-data-jpa"]);
  const py = parseManifest("pyproject.toml", readFileSync(join(fixture("ai-rag-python"), "pyproject.toml"), "utf8"));
  assert.ok(py.deps.some((d) => d.name === "qdrant-client" && d.line > 1));
  assert.ok(py.deps.some((d) => d.name === "pytest"), "optional dependencies are read too");
  assert.deepEqual(parseManifest("go.mod", "module x\n\nrequire (\n\tgithub.com/gin-gonic/gin v1.10.0\n)\n").deps.map((d) => d.name), ["github.com/gin-gonic/gin"]);
  assert.deepEqual(parseManifest("Gemfile", "source 'https://rubygems.org'\ngem 'rails', '~> 8.0'\n").deps.map((d) => d.name), ["rails"]);
  assert.match(parseManifest("package.json", "{ not json").error, /could not parse/);
  assert.deepEqual(parseManifest("package.json", '{"workspaces":["packages/*"]}').workspaces, ["packages/*"]);
});

test("compose parsing reads build contexts, images and depends_on", () => {
  const services = parseCompose(readFileSync(join(fixture("fullstack-react-spring"), "docker-compose.yml"), "utf8"));
  assert.deepEqual(services.backend, { build: "./backend", image: null, dependsOn: ["db"] });
  assert.equal(services.db.image, "postgres:16");
});

test("analyze_project refuses to write inside the project or to replace reports silently, and writes an audit line", async () => {
  const project = tempDir("asf-proj-");
  writeFileSync(join(project, "index.js"), 'const express = require("express");\n');
  const inside = await runAnalysis({ target: project, outDir: join(project, "reports") });
  assert.equal(inside.code, EXIT.conflict);
  assert.equal(existsSync(join(project, "reports")), false);
  const out = tempDir("asf-out-");
  const audit = join(out, "audit.jsonl");
  const first = await runAnalysis({ target: project, outDir: out, audit });
  assert.equal(first.code, EXIT.ok, first.message);
  assert.equal(JSON.parse(readFileSync(audit, "utf8").trim()).action, "analyze");
  assert.equal((await runAnalysis({ target: project, outDir: out })).code, EXIT.conflict);
  assert.equal((await runAnalysis({ target: project, outDir: out, replace: true })).code, EXIT.ok);
});

test("annotate_architecture adds agent inferences with real basis ids and refuses anything else", async () => {
  const project = fixture("fullstack-react-spring");
  const out = tempDir("asf-ann-");
  await runAnalysis({ target: project, outDir: out });
  const files = { architecturePath: join(out, "architecture.json"), profilePath: join(out, "project-profile.json") };
  const profile = JSON.parse(readFileSync(files.profilePath, "utf8"));
  const routeId = profile.findings.find((f) => f.category === "api").id;
  assert.equal((await annotate({ ...files, inference: "Orders are created by the frontend through POST /api/orders.", basis: [routeId], confidence: "medium" })).code, 0);
  const arch = JSON.parse(readFileSync(files.architecturePath, "utf8"));
  assert.equal(arch.inferences.at(-1).source, "agent");
  assert.equal((await annotate({ ...files, inference: "Something invented.", basis: ["F-9999"] })).code, 1);
  assert.equal((await annotate({ ...files, inference: "No basis at all." })).code, 1);
  assert.equal((await annotate({ ...files, unknown: "message broker" })).code, 2, "an unknown needs a reason");
  assert.equal((await annotate({ ...files, unknown: "load", reason: "No load-test results exist in the repository." })).code, 0);
});
