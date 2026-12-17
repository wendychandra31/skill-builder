// Validator for the JSON Schema (2020-12) keywords the factory's schemas use.
// An unsupported validation keyword throws, so a schema can never be half-checked silently.

const ANNOTATIONS = new Set(["$schema", "$id", "$comment", "title", "description", "default", "examples", "$defs", "deprecated", "readOnly"]);
const SUPPORTED = new Set([
  "type", "enum", "const", "required", "properties", "additionalProperties", "items", "minItems", "maxItems",
  "uniqueItems", "minLength", "maxLength", "pattern", "format", "minimum", "maximum", "$ref", "allOf", "anyOf",
  "oneOf", "not", "if", "then", "else", "propertyNames", "minProperties",
]);

const FORMATS = {
  date: (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)),
  "date-time": (v) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(v) && !Number.isNaN(Date.parse(v)),
  uri: (v) => /^[a-z][a-z0-9+.-]*:\/\/[^\s]+$/i.test(v),
};

function typeOf(v) {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  if (Number.isInteger(v)) return "integer";
  return typeof v;
}

function typeMatches(value, type) {
  const actual = typeOf(value);
  if (type === "number") return actual === "number" || actual === "integer";
  return actual === type;
}

// Resolves "#/..." against the current root, or "file.json#/..." against a schema in the registry.
function resolveRef(root, ref, registry) {
  const [file, pointer = ""] = ref.split("#");
  let base = root;
  if (file) {
    base = registry?.[file];
    if (!base) throw new Error(`$ref to unknown schema file: ${file}`);
  }
  const node = pointer
    .replace(/^\//, "")
    .split("/")
    .filter(Boolean)
    .reduce((n, part) => {
      const key = part.replace(/~1/g, "/").replace(/~0/g, "~");
      if (!n || !(key in n)) throw new Error(`unresolvable $ref: ${ref}`);
      return n[key];
    }, base);
  return { node, root: base };
}

// registry: optional map of schema file name -> schema, for cross-file $ref.
export function validate(schema, value, root = schema, path = "$", registry = undefined) {
  const errors = [];
  if (schema === true) return errors;
  if (schema === false) return [{ path, message: "is not allowed" }];
  const recurse = (sub, v, at, r = root) => validate(sub, v, r, at, registry);

  for (const key of Object.keys(schema)) {
    if (!ANNOTATIONS.has(key) && !SUPPORTED.has(key)) throw new Error(`unsupported schema keyword "${key}" at ${path}`);
  }

  const push = (message, at = path) => errors.push({ path: at, message });

  if (schema.$ref) {
    const target = resolveRef(root, schema.$ref, registry);
    errors.push(...recurse(target.node, value, path, target.root));
  }

  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((t) => typeMatches(value, t))) {
      push(`must be ${types.join(" or ")}, got ${typeOf(value)}`);
      return errors;
    }
  }
  if (schema.enum && !schema.enum.some((e) => JSON.stringify(e) === JSON.stringify(value))) {
    push(`must be one of ${schema.enum.map((e) => JSON.stringify(e)).join(", ")}`);
  }
  if ("const" in schema && JSON.stringify(schema.const) !== JSON.stringify(value)) {
    push(`must equal ${JSON.stringify(schema.const)}`);
  }

  if (typeof value === "string") {
    if (schema.minLength !== undefined && [...value].length < schema.minLength) push(`must be at least ${schema.minLength} characters`);
    if (schema.maxLength !== undefined && [...value].length > schema.maxLength) push(`must be at most ${schema.maxLength} characters`);
    if (schema.pattern && !new RegExp(schema.pattern, "u").test(value)) push(`must match pattern ${schema.pattern}`);
    if (schema.format) {
      const check = FORMATS[schema.format];
      if (!check) throw new Error(`unsupported format "${schema.format}"`);
      if (!check(value)) push(`must be a valid ${schema.format}`);
    }
  }

  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) push(`must be >= ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) push(`must be <= ${schema.maximum}`);
  }

  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) push(`must have at least ${schema.minItems} items`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) push(`must have at most ${schema.maxItems} items`);
    if (schema.uniqueItems) {
      const seen = new Set(value.map((v) => JSON.stringify(v)));
      if (seen.size !== value.length) push("items must be unique");
    }
    if (schema.items) value.forEach((item, i) => errors.push(...recurse(schema.items, item, `${path}[${i}]`)));
  }

  if (typeOf(value) === "object") {
    const keys = Object.keys(value);
    if (schema.minProperties !== undefined && keys.length < schema.minProperties) push(`must have at least ${schema.minProperties} properties`);
    for (const req of schema.required || []) if (!(req in value)) push(`missing required property "${req}"`);
    const props = schema.properties || {};
    for (const key of keys) {
      const at = `${path}.${key}`;
      if (schema.propertyNames) errors.push(...recurse(schema.propertyNames, key, at));
      if (key in props) errors.push(...recurse(props[key], value[key], at));
      else if (schema.additionalProperties === false) push("is not an allowed property", at);
      else if (typeof schema.additionalProperties === "object") errors.push(...recurse(schema.additionalProperties, value[key], at));
    }
  }

  for (const sub of schema.allOf || []) errors.push(...recurse(sub, value, path));
  if (schema.anyOf && !schema.anyOf.some((sub) => recurse(sub, value, path).length === 0)) push("must match at least one allowed shape (anyOf)");
  if (schema.oneOf) {
    const matches = schema.oneOf.filter((sub) => recurse(sub, value, path).length === 0).length;
    if (matches !== 1) push(`must match exactly one allowed shape (oneOf), matched ${matches}`);
  }
  if (schema.not && recurse(schema.not, value, path).length === 0) push("matches a disallowed shape (not)");
  if (schema.if) {
    const branch = recurse(schema.if, value, path).length === 0 ? schema.then : schema.else;
    // A branch may be the boolean schema false ("never valid"), so test for presence, not truthiness.
    if (branch !== undefined) errors.push(...recurse(branch, value, path));
  }
  return errors;
}
