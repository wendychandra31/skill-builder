import { test } from "node:test";
import assert from "node:assert/strict";
import { checkDependencies, loadCatalog, skillCalls } from "../../skills/skill-creator/scripts/check_skill_dependencies.mjs";
import { addSkill, tempDir, codes } from "../helpers.mjs";

const optional = (name) => ({ name, kind: "optional", reason: "adds detail", fallback: "do it by hand" });
const required = (name) => ({ name, kind: "required", reason: "core step" });

test("detects a direct and an indirect cycle", () => {
  const root = tempDir();
  addSkill(root, "alpha", { dependencies: [required("beta")], calls: ["beta"] });
  addSkill(root, "beta", { dependencies: [required("gamma")], calls: ["gamma"] });
  addSkill(root, "gamma", { dependencies: [required("alpha")], calls: ["alpha"] });
  const f = checkDependencies(loadCatalog([root]));
  const cycles = f.filter((x) => x.code === "dependency-cycle");
  assert.equal(cycles.length, 1);
  assert.match(cycles[0].message, /alpha -> beta -> gamma -> alpha|beta -> gamma -> alpha -> beta|gamma -> alpha -> beta -> gamma/);
});

test("a self-dependency is a cycle", () => {
  const root = tempDir();
  addSkill(root, "loop", { dependencies: [required("loop")], calls: ["loop"] });
  assert.ok(codes(checkDependencies(loadCatalog([root]))).includes("dependency-cycle"));
});

test("depending on a user-invoked skill is an error", () => {
  const root = tempDir();
  addSkill(root, "deploy-flow", { invocation: "user-invoked" });
  addSkill(root, "caller", { dependencies: [required("deploy-flow")], calls: ["deploy-flow"] });
  const f = checkDependencies(loadCatalog([root]), { focus: ["caller"] });
  assert.ok(codes(f).includes("dependency-on-user-invoked-skill"));
});

test("a missing required dependency is an error; a missing optional one is info", () => {
  const root = tempDir();
  addSkill(root, "needs", { dependencies: [required("ghost"), optional("phantom")], calls: ["ghost", "phantom"] });
  const f = checkDependencies(loadCatalog([root]));
  assert.ok(f.some((x) => x.code === "missing-required-dependency" && x.severity === "error"));
  assert.ok(f.some((x) => x.code === "optional-dependency-absent" && x.severity === "info"));
});

test("the same name in two locations is a duplicate", () => {
  const a = tempDir();
  const b = tempDir();
  addSkill(a, "same-name");
  addSkill(b, "same-name");
  assert.ok(codes(checkDependencies(loadCatalog([a, b]))).includes("duplicate-skill-name"));
});

test("Skill-tool calls must match declared dependencies", () => {
  const root = tempDir();
  addSkill(root, "helper");
  addSkill(root, "undeclared", { calls: ["helper"] });
  addSkill(root, "unused", { dependencies: [required("helper")] });
  const f = checkDependencies(loadCatalog([root]));
  assert.ok(f.some((x) => x.code === "undeclared-skill-call" && x.file.includes("undeclared")));
  assert.ok(f.some((x) => x.code === "declared-dependency-unused" && x.file.includes("unused")));
});

test("skillCalls reads one or two quoted names per instruction and ignores code", () => {
  const body = 'Call the Skill tool twice, for "grilling" and "domain-modeling".\n```\ncall the Skill tool with "ignored"\n```\nIf installed, call the Skill tool with "tdd".';
  assert.deepEqual([...skillCalls(body)].sort(), ["domain-modeling", "grilling", "tdd"]);
});

test("a clean graph has no errors", () => {
  const root = tempDir();
  addSkill(root, "leaf");
  addSkill(root, "trunk", { dependencies: [required("leaf")], calls: ["leaf"] });
  assert.deepEqual(checkDependencies(loadCatalog([root])).filter((x) => x.severity === "error"), []);
});
