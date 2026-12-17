// Loads the capability catalog (responsibility groups and capabilities) shipped in schemas/.
import { join } from "node:path";
import { readJson, SCHEMA_DIR } from "./skill.mjs";

let cache;
export function loadCapabilityCatalog(path = join(SCHEMA_DIR, "capability-catalog.json")) {
  if (path === join(SCHEMA_DIR, "capability-catalog.json") && cache) return cache;
  const catalog = readJson(path);
  const byId = new Map();
  for (const c of catalog.capabilities) {
    if (!catalog.groups[c.group]) throw new Error(`capability ${c.id} names unknown group ${c.group}`);
    if (byId.has(c.id)) throw new Error(`capability ${c.id} is defined twice`);
    const g = catalog.groups[c.group];
    byId.set(c.id, { ...c, taxonomy: g.taxonomy, discipline: g.discipline });
  }
  const result = { ...catalog, byId };
  if (path === join(SCHEMA_DIR, "capability-catalog.json")) cache = result;
  return result;
}
