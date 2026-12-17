import { test } from "node:test";
import assert from "node:assert/strict";
import { validate } from "../../skills/skill-creator/scripts/lib/json-schema.mjs";

const schema = {
  type: "object",
  additionalProperties: false,
  required: ["name", "status"],
  properties: {
    name: { type: "string", pattern: "^[a-z]+$", maxLength: 5 },
    status: { enum: ["verified", "untested"] },
    when: { type: "string", format: "date" },
    tags: { type: "array", items: { type: "string" }, minItems: 1, uniqueItems: true },
    ref: { $ref: "#/$defs/small" },
  },
  $defs: { small: { type: "integer", maximum: 3 } },
  if: { properties: { status: { const: "verified" } } },
  then: { required: ["when"] },
};

test("accepts a valid value", () => {
  assert.deepEqual(validate(schema, { name: "abc", status: "untested", tags: ["x"], ref: 2 }), []);
});

test("reports each kind of violation with a path", () => {
  const errors = validate(schema, { name: "ABCDEFG", status: "maybe", tags: ["x", "x"], ref: 9, extra: 1 });
  const messages = errors.map((e) => `${e.path} ${e.message}`).join("\n");
  assert.match(messages, /\$\.name must match pattern/);
  assert.match(messages, /\$\.name must be at most 5/);
  assert.match(messages, /\$\.status must be one of/);
  assert.match(messages, /\$\.tags items must be unique/);
  assert.match(messages, /\$\.ref must be <= 3/);
  assert.match(messages, /\$\.extra is not an allowed property/);
});

test("applies if/then", () => {
  const errors = validate(schema, { name: "abc", status: "verified" });
  assert.ok(errors.some((e) => /missing required property "when"/.test(e.message)));
  assert.deepEqual(validate(schema, { name: "abc", status: "verified", when: "2026-12-17" }), []);
});

test("checks formats", () => {
  assert.ok(validate(schema, { name: "abc", status: "verified", when: "17/12/2026" }).some((e) => /valid date/.test(e.message)));
});

test("resolves cross-file references through a registry", () => {
  const other = { $defs: { color: { enum: ["red"] } } };
  const s = { $ref: "other.json#/$defs/color" };
  assert.deepEqual(validate(s, "red", s, "$", { "other.json": other }), []);
  assert.equal(validate(s, "blue", s, "$", { "other.json": other }).length, 1);
});

test("refuses unsupported keywords instead of ignoring them", () => {
  assert.throws(() => validate({ type: "string", contentEncoding: "base64" }, "x"), /unsupported schema keyword/);
});
