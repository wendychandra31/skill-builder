const test = require("node:test");
const assert = require("node:assert");

test("items route module loads", () => {
  assert.ok(require("../src/server.js") !== undefined);
});
