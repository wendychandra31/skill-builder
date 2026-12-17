import { test } from "node:test";
import assert from "node:assert/strict";
import { parseYaml, splitFrontmatter } from "../../skills/skill-creator/scripts/lib/yaml-lite.mjs";

test("parses scalars, quoted strings, booleans and nested maps", () => {
  const doc = parseYaml('name: my-skill\ndescription: "Has: a colon"\nflag: true\nmetadata:\n  version: "1.0.0"\n  owner: team-a');
  assert.deepEqual(doc, { name: "my-skill", description: "Has: a colon", flag: true, metadata: { version: "1.0.0", owner: "team-a" } });
});

test("parses sequences of scalars and of maps", () => {
  const doc = parseYaml("tools:\n  - a\n  - b\ndeps:\n  - name: x\n    kind: optional\n  - name: y\n    kind: required");
  assert.deepEqual(doc, { tools: ["a", "b"], deps: [{ name: "x", kind: "optional" }, { name: "y", kind: "required" }] });
});

test("parses folded and literal block scalars", () => {
  assert.equal(parseYaml("d: >\n  one\n  two\n").d, "one two");
  assert.equal(parseYaml("d: |\n  one\n  two\n").d, "one\ntwo");
});

test("strips comments outside quotes", () => {
  assert.deepEqual(parseYaml('a: b # note\nc: "d # kept"'), { a: "b", c: "d # kept" });
});

test("rejects an unquoted value containing ': '", () => {
  assert.throws(() => parseYaml("description: Diagnose queries: plans and indexes"), /quote it/);
});

test("rejects duplicate keys, tabs, anchors and multiple documents", () => {
  assert.throws(() => parseYaml("a: 1\na: 2"), /duplicate key/);
  assert.throws(() => parseYaml("a:\n\tb: 1"), /tab/);
  assert.throws(() => parseYaml("a: &x 1"), /anchors/);
  assert.throws(() => parseYaml("a: 1\n---\nb: 2"), /multiple documents/);
});

test("splitFrontmatter requires --- on line 1", () => {
  assert.equal(splitFrontmatter("\n---\nname: x\n---\n").found, false);
  const s = splitFrontmatter("---\nname: x\n---\n# Body\n");
  assert.equal(s.found, true);
  assert.equal(s.yaml, "name: x");
  assert.equal(s.bodyStartLine, 4);
  assert.equal(splitFrontmatter("---\nname: x\n").unterminated, true);
});
