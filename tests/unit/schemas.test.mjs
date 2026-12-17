// Positive and negative tests for the factory contract schemas in shared/schemas. Each schema gets one valid
// document and several invalid variants that must each be rejected for the stated reason.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { validate } from "../../shared/scripts/lib/json-schema.mjs";
import { REPO } from "../helpers.mjs";

const SCHEMA_DIR = join(REPO, "shared", "schemas");
const registry = Object.fromEntries(
  readdirSync(SCHEMA_DIR).filter((f) => f.endsWith(".schema.json")).map((f) => [f, JSON.parse(readFileSync(join(SCHEMA_DIR, f), "utf8"))]),
);
const check = (name, value) => validate(registry[name], value, registry[name], "$", registry);
const clone = (v) => structuredClone(v);

const finding = (id, extra = {}) => ({
  id,
  category: "framework",
  description: "React is imported in frontend source",
  source: "source-code",
  file: "frontend/src/App.tsx",
  lines: { start: 1, end: 1 },
  confidence: "high",
  classification: "verified",
  explanation: "An import statement is direct evidence of use.",
  ...extra,
});

const VALID = {
  "evidence.schema.json": finding("F-0001"),
  "project-profile.schema.json": {
    schemaVersion: "1.0",
    kind: "project-profile",
    analyzer: { name: "project-analyzer", version: "1.0.0" },
    generatedAt: "2026-12-17T10:00:00Z",
    target: { name: "shop", path: "/tmp/shop" },
    limits: { maxFileBytes: 1048576, maxDepth: 12, maxFiles: 20000 },
    stats: { filesSeen: 10, filesRead: 9, redactions: 0, truncated: false, skipped: { excluded: 1, symlink: 0, oversized: 0, binary: 0, unsupported: 0, depth: 0, unreadable: 0 } },
    languages: [{ name: "TypeScript", files: 3, evidence: ["F-0001"] }],
    technologies: [{ id: "react", name: "React", kind: "framework", status: "used", classification: "verified", confidence: "high", evidence: ["F-0001"] }],
    unrecognized: { dependencies: [], extensions: [] },
    components: [{ id: "C-01", name: "frontend", path: "frontend", type: "frontend", languages: ["TypeScript"], technologies: ["react"], evidence: ["F-0001"] }],
    capabilities: [{ id: "frontend-ui", classification: "verified", confidence: "high", evidence: ["F-0001"] }],
    existingSkills: [],
    warnings: [],
    findings: [finding("F-0001")],
  },
  "architecture-report.schema.json": {
    schemaVersion: "1.0",
    kind: "architecture-report",
    project: { name: "shop" },
    profileRef: "project-profile.json",
    components: [{ id: "C-01", name: "frontend", type: "frontend", path: "frontend", technologies: ["react"], evidence: ["F-0001"] }],
    relationships: [{ from: "C-01", to: "C-02", type: "calls", classification: "inferred", confidence: "medium", evidence: ["F-0001"], explanation: "Frontend requests /api paths that the backend routes serve." }],
    facts: [{ statement: "The frontend imports React.", evidence: ["F-0001"] }],
    inferences: [{ statement: "The frontend calls the backend REST API.", basis: ["F-0001"], confidence: "medium", source: "analyzer" }],
    unknowns: [{ topic: "deployment target", reason: "No infrastructure or deployment configuration was found." }],
  },
  "skill-inventory.schema.json": {
    schemaVersion: "1.0",
    kind: "skill-inventory",
    roots: ["/tmp/shop/.claude/skills"],
    skills: [
      {
        name: "frontend-engineering",
        path: "/tmp/shop/.claude/skills/frontend-engineering",
        version: "0.2.0",
        description: "Frontend work in React and TypeScript. Use when ...",
        source: "project",
        invocation: "model-invoked",
        invocationSource: "manifest",
        responsibility: "specialist",
        capabilities: [{ id: "frontend-ui", strength: "strong", matched: ["react", "frontend"] }],
        technologies: ["react", "typescript"],
        dependencies: [],
        references: [],
        validation: { status: "not-run" },
        maintenance: { status: "unknown", reasons: [] },
        flags: [],
      },
    ],
    checkouts: [],
  },
  "coverage-report.schema.json": {
    schemaVersion: "1.0",
    kind: "coverage-report",
    project: { name: "shop" },
    profileRef: "project-profile.json",
    inventoryRef: "inventory.json",
    capabilities: [
      { id: "frontend-ui", name: "Frontend UI", taxonomy: "software-development", discipline: "Frontend Engineering", group: "frontend-engineering", state: "fully-covered", evidence: ["F-0001"], coveredBy: [{ skill: "frontend-engineering", strength: "strong" }], externalTools: [], explanation: "An existing skill covers React frontend work." },
    ],
    summary: { "fully-covered": 1, "partially-covered": 0, missing: 0, "covered-by-external-tool": 0, "not-applicable": 0, unknown: 0 },
  },
  "recommendation-set.schema.json": {
    schemaVersion: "1.0",
    kind: "recommendation-set",
    project: { name: "shop", key: "shop-1a2b3c" },
    coverageRef: "coverage.json",
    recommendations: [
      {
        id: "R-01",
        action: "create",
        name: "postgresql-database-engineering",
        purpose: "Schema design, migrations and query work for the project's PostgreSQL database.",
        responsibility: "specialist",
        invocation: "model-invoked",
        taxonomy: "database-and-data-engineering",
        discipline: "Database Engineering",
        technologies: ["postgresql"],
        capabilities: ["relational-database"],
        evidence: ["F-0001"],
        gap: "No installed skill covers relational database work.",
        existingSkillsEvaluated: [],
        compositionAlternatives: [],
        dependencies: [],
        priority: "medium",
        confidence: "high",
        expectedBenefit: "Safer migrations and query reviews grounded in the project's schema.",
        complexity: "medium",
        status: "proposed",
      },
    ],
    considered: [],
    previouslyRejected: [],
    dependencyGraph: { nodes: [{ name: "postgresql-database-engineering", invocation: "model-invoked", responsibility: "specialist", origin: "recommended" }], edges: [], valid: true, problems: [] },
  },
  "factory-run.schema.json": {
    schemaVersion: "1.0",
    kind: "factory-run",
    runId: "run-20261217-shop",
    mode: "analyze",
    level: 3,
    status: "awaiting-approval",
    createdAt: "2026-12-17T10:00:00Z",
    updatedAt: "2026-12-17T10:05:00Z",
    repoRoot: "/work/factory",
    outputDir: "/work/factory/generated",
    target: { name: "shop", path: "/tmp/shop" },
    stages: [{ name: "analyze", status: "done", outputs: [{ path: "project-profile.json", sha256: "a".repeat(64), schema: "project-profile.schema.json" }] }],
    approvals: [{ id: "AP-001", scope: "plan", subject: "postgresql-database-engineering", decision: "approved", by: "Alex", at: "2026-12-17T10:04:00Z" }],
    skills: [{ name: "postgresql-database-engineering", recommendation: "R-01", plan: "plans/postgresql-database-engineering.plan.json", approval: "AP-001", status: "generated", path: "generated/skills/postgresql-database-engineering" }],
    errors: [],
  },
  "evaluation-suite.schema.json": {
    schemaVersion: "1.0",
    kind: "evaluation-suite",
    skill: "dockerfile-review",
    scenarios: [
      {
        id: "refuses-root-user",
        title: "Scenario 1: a Dockerfile that runs as root",
        type: "positive",
        prompt: "Review this Dockerfile.",
        setupFiles: { Dockerfile: "FROM node:22\nCMD node app.js\n" },
        assertions: [
          { type: "response-matches", value: "non-root|USER", description: "Names the root-user problem" },
          { type: "no-files-written", description: "A review changes nothing" },
        ],
      },
    ],
  },
  "evaluation-result.schema.json": {
    schemaVersion: "1.0",
    kind: "evaluation-result",
    skill: "dockerfile-review",
    suiteRef: "tests/evaluations.json",
    adapter: { name: "claude-code-cli", realAgent: true, available: false, reason: "claude executable not found on PATH" },
    executionAuthorized: false,
    startedAt: "2026-12-17T10:00:00Z",
    finishedAt: "2026-12-17T10:00:01Z",
    results: [{ scenario: "refuses-root-user", title: "Scenario 1: a Dockerfile that runs as root", status: "blocked", reason: "adapter unavailable", assertions: [] }],
    summary: { passed: 0, failed: 0, blocked: 1, not_run: 0 },
  },
  "registry.schema.json": {
    schemaVersion: "1.0",
    kind: "skill-registry",
    factory: { name: "agent-skills-factory", version: "2.0.0" },
    sharedLib: { name: "shared-lib", version: "1.0.0" },
    skills: [
      {
        name: "skill-creator",
        version: "1.1.0",
        description: "Create a new Agent Skill. Use when ...",
        path: "skills/skill-creator",
        distribution: "plugin",
        invocation: "model-invoked",
        responsibility: "specialist",
        taxonomy: "developer-productivity-and-agent-engineering",
        discipline: "Agent Skills Engineering",
        dependencies: [{ name: "skill-validator", kind: "optional" }],
        platforms: [{ platform: "claude-code", status: "designed-not-tested" }],
        validation: { status: "passed-with-warnings", verdict: "needs-review" },
        evaluation: { status: "defined", scenarios: 8, machineCheckable: 0 },
        history: [],
      },
    ],
    plugins: [{ name: "agent-skills-factory", version: "2.0.0", manifest: ".claude-plugin/plugin.json", skills: ["./skills/skill-creator"] }],
  },
};

// Each invalid case: [description, mutate(valid) -> invalid, expected error fragment].
const INVALID = {
  "evidence.schema.json": [
    ["a verified finding without a file", (v) => { delete v.file; }, 'missing required property "file"'],
    ["an unknown classification", (v) => { v.classification = "probable"; }, "must be one of"],
    ["a path that climbs out of the project", (v) => { v.file = "../secrets.txt"; }, "must match pattern"],
  ],
  "project-profile.schema.json": [
    ["a declared-only technology classified as verified", (v) => { v.technologies[0].status = "declared-only"; }, "disallowed shape"],
    ["a technology with no evidence", (v) => { v.technologies[0].evidence = []; }, "at least 1 items"],
    ["a profile with no findings", (v) => { v.findings = []; }, "at least 1 items"],
  ],
  "architecture-report.schema.json": [
    ["a fact without evidence", (v) => { v.facts[0].evidence = []; }, "at least 1 items"],
    ["an inference with an unknown source", (v) => { v.inferences[0].source = "guess"; }, "must be one of"],
    ["a relationship classified as unknown", (v) => { v.relationships[0].classification = "unknown"; }, "must be one of"],
  ],
  "skill-inventory.schema.json": [
    ["an unknown invocation", (v) => { v.skills[0].invocation = "auto"; }, "must be one of"],
    ["a capability match with no matched terms", (v) => { v.skills[0].capabilities[0].matched = []; }, "at least 1 items"],
  ],
  "coverage-report.schema.json": [
    ["a seventh coverage state", (v) => { v.capabilities[0].state = "redundant"; }, "must be one of"],
    ["fully covered with no covering skill", (v) => { v.capabilities[0].coveredBy = []; }, "at least 1 items"],
    ["external-tool coverage with no tool", (v) => { v.capabilities[0].state = "covered-by-external-tool"; }, "at least 1 items"],
    ["a classification without evidence", (v) => { v.capabilities[0].evidence = []; }, "at least 1 items"],
  ],
  "recommendation-set.schema.json": [
    ["a recommendation without evidence", (v) => { v.recommendations[0].evidence = []; }, "at least 1 items"],
    ["extend-existing without a target", (v) => { v.recommendations[0].action = "extend-existing"; }, 'missing required property "target"'],
    ["a model-invoked orchestrator", (v) => { v.recommendations[0].responsibility = "orchestrator"; }, "is not allowed"],
  ],
  "factory-run.schema.json": [
    ["a generated skill without an approval", (v) => { delete v.skills[0].approval; }, 'missing required property "approval"'],
    ["an analyze run without a level", (v) => { v.level = null; }, "must be integer"],
    ["a create run without a request", (v) => { v.mode = "create"; v.level = null; delete v.target; }, 'missing required property "request"'],
  ],
  "evaluation-suite.schema.json": [
    ["a response assertion without a value", (v) => { delete v.scenarios[0].assertions[0].value; }, 'missing required property "value"'],
    ["a setup file outside the sandbox", (v) => { v.scenarios[0].setupFiles = { "../escape.txt": "x" }; }, "must match pattern"],
    ["a scenario with no assertions", (v) => { v.scenarios[0].assertions = []; }, "at least 1 items"],
  ],
  "evaluation-result.schema.json": [
    ["a blocked scenario without a reason", (v) => { delete v.results[0].reason; }, 'missing required property "reason"'],
    ["a passed scenario with no checked assertions", (v) => { v.results[0].status = "passed"; }, "at least 1 items"],
    ["a status outside the four allowed", (v) => { v.results[0].status = "skipped"; }, "must be one of"],
  ],
  "registry.schema.json": [
    ["an unknown distribution", (v) => { v.skills[0].distribution = "npm"; }, "must be one of"],
    ["a generated timestamp, which would make the registry non-deterministic", (v) => { v.generatedAt = "2026-12-17T10:00:00Z"; }, "is not an allowed property"],
  ],
};

for (const name of Object.keys(VALID)) {
  test(`${name}: the valid example passes`, () => {
    assert.deepEqual(check(name, VALID[name]), []);
  });
  for (const [what, mutate, fragment] of INVALID[name]) {
    test(`${name}: rejects ${what}`, () => {
      const doc = clone(VALID[name]);
      mutate(doc);
      const errors = check(name, doc);
      assert.ok(errors.length > 0, "expected at least one error");
      assert.ok(errors.some((e) => e.message.includes(fragment)), `expected "${fragment}" in ${JSON.stringify(errors)}`);
    });
  }
}

test("every contract schema has a valid example and at least two negative cases", () => {
  const contracts = ["evidence", "project-profile", "architecture-report", "skill-inventory", "coverage-report", "recommendation-set", "factory-run", "evaluation-suite", "evaluation-result", "registry"].map((n) => `${n}.schema.json`);
  for (const c of contracts) {
    assert.ok(registry[c], `${c} exists`);
    assert.ok(VALID[c], `${c} has a valid example`);
    assert.ok(INVALID[c].length >= 2, `${c} has at least two negative cases`);
  }
});

test("a then: false branch rejects the matching value", () => {
  const schema = { if: { const: 1 }, then: false };
  assert.equal(validate(schema, 2).length, 0);
  assert.equal(validate(schema, 1).length, 1);
});
