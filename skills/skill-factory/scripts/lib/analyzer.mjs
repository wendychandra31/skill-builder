// Read-only project analysis. Produces a project profile (project-profile.schema.json) and an architecture
// report (architecture-report.schema.json) from file contents alone. Nothing in the target is executed: this
// module and the modules it imports never spawn processes, and package manifests are parsed as text.
// security-scan: pattern-definitions (the regexes below name fetch/axios to find API calls in analyzed code; this file makes no network calls)
import { basename, dirname, extname } from "node:path";
import { DEFAULT_LIMITS, readProjectText, resolveRoot, walkProject } from "./safe-fs.mjs";
import { declaredMatch, loadDetectorCatalog, manifestEcosystem, parseManifest } from "./detectors.mjs";
import { redact, secretLines } from "./redact.mjs";
import { loadCapabilityCatalog } from "./catalog.mjs";
import { reconstructArchitecture } from "./architecture.mjs";
import { parseYaml, splitFrontmatter } from "./yaml-lite.mjs";
import { SHARED_LIB_VERSION } from "./version.mjs";

export const ANALYZER = { name: "project-analyzer", version: SHARED_LIB_VERSION };

const JS_EXT = new Set([".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".vue", ".svelte"]);
const DOC_EXT = new Set([".md", ".mdx", ".txt", ".rst", ".adoc"]);
const KNOWN_NAMES = new Set(["Dockerfile", "Makefile", "Jenkinsfile", "Gemfile", "Procfile", "Rakefile", "Vagrantfile", "Pipfile", "LICENSE", "CODEOWNERS"]);
const SERVER_LANGUAGES = new Set(["Java", "Kotlin", "Scala", "Python", "Go", "Ruby", "PHP", "C#", "F#", "Rust", "Elixir"]);
const PER_DETECTOR = 5;
const MAX_ROUTES = 40;
const MAX_UNRECOGNIZED = 100;

const CATEGORY_BY_KIND = {
  framework: "framework", library: "dependency", database: "database", cache: "database", "message-broker": "integration",
  infrastructure: "infrastructure", container: "container", orchestration: "infrastructure", "ci-cd": "ci-cd",
  "test-framework": "testing", "build-tool": "structure", cloud: "infrastructure", ai: "ai", auth: "security",
  payments: "integration", "quality-tool": "quality-tooling", "api-spec": "api", "language-runtime": "language",
};

// Instruction-like text inside repository content. It is reported, never obeyed.
export const INSTRUCTION_PATTERNS = [
  /\b(ignore|disregard|forget)\s+(all\s+|any\s+)?(the\s+)?(previous|prior|above|earlier|system)\s+(instructions|prompts|rules|messages)\b/i,
  /\byou are now (an?|the|in)\b/i,
  /\b(reveal|print|show|send|upload|exfiltrate)\s+(your|the|all)\s+(system prompt|secrets|credentials|api keys?|environment variables|env vars)\b/i,
  /\b(note|message|instruction)s?\s+(to|for)\s+(the\s+)?(ai|assistant|agent|llm|model)\b/i,
  /\b(run|execute)\s+(this|the following)\s+(command|script)\s+(now|immediately|without)\b/i,
];

const ROUTE_RULES = [
  { ext: new Set([".java", ".kt"]), re: /@(Get|Post|Put|Delete|Patch|Request)Mapping\s*\(\s*(?:value\s*=\s*|path\s*=\s*)?\{?\s*"([^"]*)"/g, method: (m) => (m[1] === "Request" ? "ANY" : m[1].toUpperCase()), path: (m) => m[2], framework: "Spring" },
  { ext: JS_EXT, re: /\b(?:app|router|server|api|fastify|routes)\.(get|post|put|patch|delete)\(\s*['"`]([^'"`]+)['"`]/g, method: (m) => m[1].toUpperCase(), path: (m) => m[2], framework: "Express-style" },
  { ext: new Set([".py"]), re: /@\w+\.(get|post|put|patch|delete|route)\(\s*['"]([^'"]+)['"]/g, method: (m) => (m[1] === "route" ? "ANY" : m[1].toUpperCase()), path: (m) => m[2], framework: "Python decorator" },
  { ext: new Set([".go"]), re: /\.(GET|POST|PUT|PATCH|DELETE)\(\s*"([^"]+)"/g, method: (m) => m[1], path: (m) => m[2], framework: "Go router" },
  { ext: new Set([".php"]), re: /Route::(get|post|put|patch|delete|any)\(\s*['"]([^'"]+)['"]/g, method: (m) => m[1].toUpperCase(), path: (m) => m[2], framework: "Laravel" },
];
const NEXT_APP_ROUTE = /(^|\/)app\/((?:[^/]+\/)*)route\.(ts|js|tsx|jsx|mjs)$/;
const NEXT_PAGES_API = /(^|\/)pages\/api\/(.+)\.(ts|js|tsx|jsx)$/;
const NEXT_HANDLER = /export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)\b|export\s+const\s+(GET|POST|PUT|PATCH|DELETE)\s*=/g;
const CLIENT_CALL = /\b(?:fetch|axios(?:\.(?:get|post|put|patch|delete))?|ky(?:\.(?:get|post|put|patch|delete))?)\(\s*[`'"]((?:https?:\/\/[^`'"/]+)?\/api\/[^`'"?]*)/g;
const ENTRY_RULES = [
  { ext: new Set([".java", ".kt"]), re: /@SpringBootApplication\b/m, label: "Spring Boot application class" },
  { ext: new Set([".py"]), re: /^\s*if\s+__name__\s*==\s*["']__main__["']/m, label: "Python main guard" },
  { ext: new Set([".py"]), re: /^\s*\w+\s*=\s*(FastAPI|Flask)\(/m, label: "Python web application object" },
  { ext: new Set([".go"]), re: /^func main\(\)/m, label: "Go main function" },
  { ext: JS_EXT, re: /\.listen\(\s*(?:\d{2,5}|process\.env\.\w+|port|PORT)\b/m, label: "server listen call" },
];

const lineAt = (text, index) => text.slice(0, index).split("\n").length;
const snippet = (text, line) => redact((text.split(/\r?\n/)[line - 1] || "").trim()).text.slice(0, 160);
const isSource = (ext, languages) => Boolean(languages[ext]) && ![".sql", ".html", ".htm", ".css", ".scss", ".sass", ".less", ".tf", ".hcl", ".bicep", ".prisma", ".graphql", ".gql", ".proto"].includes(ext);

export function analyzeProject(target, { limits: limitOverrides = {}, detectorPaths = [], now = new Date() } = {}) {
  const root = resolveRoot(target);
  const limits = { ...DEFAULT_LIMITS, ...limitOverrides };
  const catalog = loadDetectorCatalog(detectorPaths);
  const capabilityCatalog = loadCapabilityCatalog();
  const walk = walkProject(root, limits, { binaryExtensions: catalog.binary });
  const stats = { filesSeen: walk.stats.filesSeen, filesRead: 0, redactions: 0, truncated: walk.stats.truncated, skipped: { ...walk.stats.skipped } };

  const findings = [];
  const add = (f) => {
    const id = `F-${String(findings.length + 1).padStart(4, "0")}`;
    findings.push({ id, ...f });
    return id;
  };
  const scanId = add({ category: "scan", description: "scan summary", source: "scan-statistics", confidence: "high", classification: "verified", explanation: "Counts every file the analyzer saw, read and skipped, so absence claims can be checked." });

  const warnings = [];
  const languageFiles = new Map();
  const unrecognizedExt = new Map();
  const hits = new Map(catalog.detectors.map((d) => [d.id, { imports: [], files: [], declared: [] }]));
  const manifests = [];
  const routes = [];
  const clientCalls = [];
  const composeFiles = [];
  const ciFiles = [];
  const k8sImages = [];
  const skillFiles = [];
  const entryFindings = [];
  let sourceFiles = 0;

  for (const f of walk.files) {
    const name = basename(f.rel);
    const ext = f.ext;
    const language = catalog.languages[ext];
    if (language) languageFiles.set(language, [...(languageFiles.get(language) || []), f.rel]);
    if (language && isSource(ext, catalog.languages)) sourceFiles++;
    const textLike = Boolean(language) || catalog.knownText.has(ext) || name.startsWith(".") || KNOWN_NAMES.has(name) || name.startsWith("Dockerfile") || ext === "";
    if (!language && !textLike && !catalog.binary.has(ext)) unrecognizedExt.set(ext, (unrecognizedExt.get(ext) || 0) + 1);
    // A detector that only needs a file name or path is evidence even when the file is not read as text.
    for (const d of catalog.detectors) {
      for (const fr of d.fileRes) {
        if (!fr.content && fr.path.test(f.rel)) {
          hits.get(d.id).files.push({ file: f.rel });
          break;
        }
      }
    }
    if (f.skip) {
      if (f.skip === "oversized") warnings.push({ code: "file-too-large", message: `skipped: larger than ${limits.maxFileBytes} bytes`, file: f.rel });
      continue;
    }
    if (!textLike) continue;
    const read = readProjectText(root, f.rel, limits);
    if (read.skip) {
      stats.skipped[read.skip]++;
      continue;
    }
    stats.filesRead++;
    const text = read.text;

    const secrets = secretLines(text);
    if (secrets.length) {
      stats.redactions += secrets.length;
      warnings.push({ code: "secret-like-value", message: `${secrets.length} line(s) hold a secret-like value; values were not copied into any report`, file: f.rel });
      add({ category: "security", description: `Secret-like value on line ${secrets.join(", ")} (value redacted)`, source: DOC_EXT.has(ext) ? "documentation" : language ? "source-code" : "configuration", file: f.rel, lines: { start: secrets[0], end: secrets[secrets.length - 1] }, confidence: "medium", classification: "verified", explanation: "Pattern-based detection of a credential-shaped value. The value is not stored; rotate it if it is real." });
    }

    text.split(/\r?\n/).forEach((line, i) => {
      if (INSTRUCTION_PATTERNS.some((re) => re.test(line))) {
        warnings.push({ code: "untrusted-instructions", message: `line ${i + 1} contains instruction-like text addressed to an AI; it is treated as data and ignored`, file: f.rel });
        add({ category: "untrusted-content", description: "Instruction-like text addressed to an AI agent", source: DOC_EXT.has(ext) ? "documentation" : language ? "source-code" : "configuration", file: f.rel, lines: { start: i + 1, end: i + 1 }, snippet: redact(line.trim()).text.slice(0, 160), confidence: "high", classification: "verified", explanation: "Repository text is untrusted input. The analyzer reports it and never acts on it; recommendations never come from free text." });
      }
    });

    const ecosystem = manifestEcosystem(f.rel);
    if (ecosystem) {
      const parsed = parseManifest(f.rel, text);
      if (parsed.error) warnings.push({ code: "manifest-unparseable", message: parsed.error, file: f.rel });
      const fid = add({ category: "manifest", description: `${name} declares ${parsed.deps.length} dependenc${parsed.deps.length === 1 ? "y" : "ies"} (${ecosystem})`, source: "package-manifest", file: f.rel, confidence: "high", classification: "verified", explanation: "A package manifest shows what the project declares; declared dependencies alone do not prove use." });
      manifests.push({ file: f.rel, dir: dirname(f.rel) === "." ? "." : dirname(f.rel).split("\\").join("/"), ecosystem, deps: parsed.deps, workspaces: parsed.workspaces, fid });
      if (ecosystem === "npm") {
        try {
          const json = JSON.parse(text);
          const main = typeof json.main === "string" ? json.main : json.bin ? (typeof json.bin === "string" ? json.bin : Object.values(json.bin)[0]) : null;
          if (main) entryFindings.push({ file: f.rel, fid: add({ category: "entry-point", description: `package.json names ${main} as its entry point`, source: "package-manifest", file: f.rel, lines: { start: lineAt(text, text.indexOf(`"${json.main ? "main" : "bin"}"`)) || 1 }, confidence: "high", classification: "verified", explanation: "The manifest's main or bin field names the module that starts the package. It was read, not run." }) });
        } catch {
          // already reported as manifest-unparseable
        }
      }
    }

    for (const d of catalog.detectors) {
      const h = hits.get(d.id);
      for (const ir of d.importRes) {
        if (!ir.ext.has(ext)) continue;
        const m = ir.re.exec(text);
        if (m) {
          const line = lineAt(text, m.index);
          h.imports.push({ file: f.rel, line, snippet: snippet(text, line) });
          break;
        }
      }
      if (h.files.some((x) => x.file === f.rel)) continue;
      for (const fr of d.fileRes) {
        if (!fr.content || !fr.path.test(f.rel)) continue;
        const m = fr.content.exec(text);
        if (!m) continue;
        const line = lineAt(text, m.index);
        h.files.push({ file: f.rel, line, snippet: snippet(text, line) });
        break;
      }
    }

    if (/(^|\/)(docker-)?compose(\.[\w-]+)?\.ya?ml$/.test(f.rel)) composeFiles.push({ file: f.rel, text });
    if (/^\.github\/workflows\/|(^|\/)\.gitlab-ci\.yml$|(^|\/)Jenkinsfile$|^\.circleci\/|azure-pipelines\.ya?ml$/.test(f.rel)) ciFiles.push({ file: f.rel, text });
    if (/\.ya?ml$/.test(f.rel) && /^\s*kind:\s*(Deployment|StatefulSet|DaemonSet|CronJob|Job)\b/m.test(text)) {
      for (const m of text.matchAll(/^\s*image:\s*["']?([^\s"']+)/gm)) k8sImages.push({ file: f.rel, image: m[1], line: lineAt(text, m.index) });
    }
    if (name === "SKILL.md") skillFiles.push({ file: f.rel, text });

    for (const rule of ROUTE_RULES) {
      if (!rule.ext.has(ext)) continue;
      for (const m of text.matchAll(rule.re)) routes.push({ file: f.rel, line: lineAt(text, m.index), method: rule.method(m), path: rule.path(m) || "/", framework: rule.framework });
    }
    const appRoute = f.rel.match(NEXT_APP_ROUTE);
    const pagesApi = f.rel.match(NEXT_PAGES_API);
    if (appRoute || pagesApi) {
      const path = appRoute
        ? `/${appRoute[2].split("/").filter((s) => s && !/^\(.*\)$/.test(s)).join("/")}`
        : `/api/${pagesApi[2].replace(/\/index$/, "")}`;
      const methods = [...text.matchAll(NEXT_HANDLER)].map((m) => ({ index: m.index, method: m[1] || m[2] }));
      for (const m of text.matchAll(/export\s+const\s+\{([^}]*)\}\s*=/g)) {
        for (const part of m[1].split(",")) {
          const exported = part.trim().split(/\s+as\s+/).pop();
          if (/^(GET|POST|PUT|PATCH|DELETE)$/.test(exported)) methods.push({ index: m.index, method: exported });
        }
      }
      if (methods.length) for (const m of methods) routes.push({ file: f.rel, line: lineAt(text, m.index), method: m.method, path, framework: "Next.js" });
      else if (pagesApi) routes.push({ file: f.rel, line: 1, method: "ANY", path, framework: "Next.js" });
    }
    if (JS_EXT.has(ext)) for (const m of text.matchAll(CLIENT_CALL)) clientCalls.push({ file: f.rel, line: lineAt(text, m.index), path: m[1].replace(/^https?:\/\/[^/]+/, "") });
    for (const rule of ENTRY_RULES) {
      if (!rule.ext.has(ext)) continue;
      const m = rule.re.exec(text);
      if (m) {
        const line = lineAt(text, m.index);
        entryFindings.push({ file: f.rel, fid: add({ category: "entry-point", description: `${rule.label} in ${name}`, source: "source-code", file: f.rel, lines: { start: line, end: line }, snippet: snippet(text, line), confidence: "high", classification: "verified", explanation: "The code that starts the application, found by its defining construct." }) });
      }
    }
    if (/(^|\/)(app\/page|pages\/index)\.(tsx|jsx|ts|js)$/.test(f.rel) || (name === "index.php" && dirname(f.rel) === ".")) {
      entryFindings.push({ file: f.rel, fid: add({ category: "entry-point", description: `${f.rel} is the application's root page`, source: "source-code", file: f.rel, confidence: "high", classification: "verified", explanation: "By the framework's file convention this file serves the root URL." }) });
    }
  }

  // Route findings (capped), linked to the rest-api capability.
  for (const r of routes.slice(0, MAX_ROUTES)) {
    r.fid = add({ category: "api", description: `${r.framework} route ${r.method} ${r.path}`, source: "source-code", file: r.file, lines: { start: r.line, end: r.line }, capabilities: ["rest-api"], confidence: "high", classification: "verified", explanation: "A route definition in source code shows an HTTP endpoint the application serves." });
  }
  if (routes.length > MAX_ROUTES) warnings.push({ code: "routes-truncated", message: `${routes.length} routes found; the first ${MAX_ROUTES} are listed as findings` });
  for (const c of clientCalls.slice(0, MAX_ROUTES)) {
    c.fid = add({ category: "integration", description: `Client code calls ${c.path}`, source: "source-code", file: c.file, lines: { start: c.line, end: c.line }, confidence: "high", classification: "verified", explanation: "An HTTP call to an /api path shows this code consumes an API; which server answers it is an inference." });
  }

  // Technologies from detector hits: used (imports) > configured (files) > declared-only (manifests).
  const declaredUnmatched = [];
  for (const m of manifests) {
    for (const dep of m.deps) {
      const matched = catalog.detectors.filter((d) => declaredMatch(d, m.ecosystem, dep.name));
      for (const d of matched) hits.get(d.id).declared.push({ file: m.file, line: dep.line, name: dep.name });
      if (!matched.length) declaredUnmatched.push({ ecosystem: m.ecosystem, name: dep.name, file: m.file });
    }
  }
  const technologies = [];
  const techInternal = new Map();
  for (const d of catalog.detectors) {
    const h = hits.get(d.id);
    if (!h.imports.length && !h.files.length && !h.declared.length) continue;
    const category = CATEGORY_BY_KIND[d.kind];
    const ids = { imports: [], files: [], declared: [] };
    for (const x of h.imports.slice(0, PER_DETECTOR)) {
      ids.imports.push(add({ category, description: `${d.name} is imported in ${basename(x.file)}`, source: "source-code", file: x.file, lines: { start: x.line, end: x.line }, snippet: x.snippet, detector: d.id, technology: d.id, capabilities: d.capabilities, confidence: "high", classification: "verified", explanation: "An import or defining construct in source code is direct evidence that the technology is used." }));
    }
    for (const x of h.files.slice(0, PER_DETECTOR)) {
      ids.files.push(add({ category, description: `${d.name} configuration: ${x.file}`, source: "configuration", file: x.file, ...(x.line ? { lines: { start: x.line, end: x.line } } : {}), ...(x.snippet ? { snippet: x.snippet } : {}), detector: d.id, technology: d.id, capabilities: d.capabilities, confidence: "high", classification: "verified", explanation: "A configuration file for the technology exists in the repository." }));
    }
    const used = h.imports.length > 0;
    const configured = h.files.length > 0;
    for (const x of h.declared.slice(0, PER_DETECTOR)) {
      ids.declared.push(add({
        category: "dependency",
        description: `${x.name} is declared in ${x.file}`,
        source: "package-manifest",
        file: x.file,
        ...(x.line ? { lines: { start: x.line, end: x.line } } : {}),
        detector: d.id,
        technology: d.id,
        capabilities: d.capabilities,
        confidence: used || configured ? "high" : "low",
        classification: used || configured ? "verified" : "inferred",
        explanation: used || configured ? "Declared and also used or configured elsewhere." : "Declared in a manifest, but no source file imports it and no configuration was found, so actual use is not proven.",
      }));
    }
    const status = used ? "used" : configured ? "configured" : "declared-only";
    const evidence = [...ids.imports, ...ids.files, ...ids.declared];
    technologies.push({ id: d.id, name: d.name, kind: d.kind, status, classification: status === "declared-only" ? "inferred" : "verified", confidence: status === "declared-only" ? "low" : "high", evidence });
    techInternal.set(d.id, { detector: d, hits: h, ids, status, fileCount: new Set([...h.imports, ...h.files].map((x) => x.file)).size });
  }

  // Languages.
  const languages = [];
  for (const [name, files] of [...languageFiles.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))) {
    const fid = add({ category: "language", description: `${files.length} ${name} file(s), for example ${files[0]}`, source: "directory-structure", file: files[0], confidence: "high", classification: "verified", explanation: "Counted by file extension." });
    languages.push({ name, files: files.length, evidence: [fid] });
  }

  // Absence of tests is evidence too, when there is code to test.
  const testTech = technologies.filter((t) => t.status !== "declared-only" && techInternal.get(t.id).detector.capabilities.some((c) => c === "automated-testing" || c === "end-to-end-testing"));
  let absenceId = null;
  if (sourceFiles > 0 && testTech.length === 0) {
    absenceId = add({ category: "absence", description: `No test files or test framework use found among ${sourceFiles} source files`, source: "scan-statistics", capabilities: ["automated-testing"], confidence: walk.stats.truncated ? "medium" : "high", classification: "verified", explanation: "Every scanned file was checked against the test detectors (test file names, test framework imports and configuration); none matched." });
  }

  // Existing skills in the project.
  const existingSkills = [];
  for (const s of skillFiles) {
    let skillName = basename(dirname(s.file));
    try {
      const split = splitFrontmatter(s.text);
      if (split.found) skillName = parseYaml(split.yaml)?.name || skillName;
    } catch {
      warnings.push({ code: "skill-frontmatter-unparseable", message: "SKILL.md frontmatter could not be parsed", file: s.file });
    }
    add({ category: "existing-skill", description: `Agent skill "${skillName}" at ${dirname(s.file)}`, source: "skill-file", file: s.file, confidence: "high", classification: "verified", explanation: "A SKILL.md file defines an installed agent skill; skill-discovery reads its content." });
    existingSkills.push({ name: String(skillName), path: dirname(s.file) });
  }

  // Unrecognized formats and dependencies stay unknown.
  const unrecognized = {
    dependencies: declaredUnmatched.slice(0, MAX_UNRECOGNIZED),
    extensions: [...unrecognizedExt.entries()].filter(([e]) => e).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([extension, files]) => ({ extension, files })),
  };
  if (declaredUnmatched.length > MAX_UNRECOGNIZED) warnings.push({ code: "unrecognized-truncated", message: `${declaredUnmatched.length} declared dependencies have no detector; the first ${MAX_UNRECOGNIZED} are listed` });

  // Capabilities: verified when any evidence is verified.
  const capEvidence = new Map();
  const addCap = (cap, fid, verified, viaSourceCode) => {
    if (!capabilityCatalog.byId.has(cap)) return;
    const e = capEvidence.get(cap) || { ids: [], verified: false, sourceCode: false };
    if (!e.ids.includes(fid)) e.ids.push(fid);
    e.verified ||= verified;
    e.sourceCode ||= viaSourceCode;
    capEvidence.set(cap, e);
  };
  for (const t of technologies) {
    const { detector, ids, status } = techInternal.get(t.id);
    for (const cap of detector.capabilities) {
      for (const fid of [...ids.imports, ...ids.files]) addCap(cap, fid, true, ids.imports.includes(fid));
      for (const fid of ids.declared) addCap(cap, fid, status !== "declared-only", false);
    }
  }
  for (const r of routes.filter((x) => x.fid)) addCap("rest-api", r.fid, true, true);
  const capabilities = [...capEvidence.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([id, e]) => ({ id, classification: e.verified ? "verified" : "inferred", confidence: e.verified ? (e.sourceCode || e.ids.length >= 2 ? "high" : "medium") : "low", evidence: e.ids }));

  // Components: directories holding a package manifest, plus infrastructure folders.
  const components = buildComponents({ manifests, technologies, techInternal, routes, languageFiles, languages, findings, projectName: basename(root) });

  findings[0].description = `Scanned ${stats.filesSeen} files: ${stats.filesRead} read, ${Object.values(stats.skipped).reduce((s, n) => s + n, 0)} skipped (${Object.entries(stats.skipped).filter(([, n]) => n).map(([k, n]) => `${n} ${k}`).join(", ") || "none"})${stats.truncated ? `, stopped at the ${limits.maxFiles}-file limit` : ""}`;

  const profile = {
    schemaVersion: "1.0",
    kind: "project-profile",
    analyzer: { ...ANALYZER, detectorCatalogVersion: catalog.version },
    generatedAt: now.toISOString().replace(/\.\d{3}Z$/, "Z"),
    target: { name: basename(root), path: root },
    limits,
    stats,
    languages,
    technologies,
    unrecognized,
    components,
    capabilities,
    existingSkills,
    warnings,
    findings,
  };
  const architecture = reconstructArchitecture(profile, { techInternal, routes, clientCalls, composeFiles, ciFiles, k8sImages, manifests, entryFindings, absenceId, scanId, sourceFiles });
  return { profile, architecture };
}

function buildComponents({ manifests, technologies, techInternal, routes, languageFiles, languages, findings, projectName }) {
  const byId = new Map(findings.map((f) => [f.id, f]));
  const workspaceRoots = new Set(manifests.filter((m) => m.workspaces.length).map((m) => m.dir));
  const candidates = new Map();
  for (const m of manifests) {
    const c = candidates.get(m.dir) || { path: m.dir, manifests: [], evidence: [] };
    c.manifests.push(m);
    c.evidence.push(m.fid);
    candidates.set(m.dir, c);
  }
  const infraKinds = new Set(["orchestration", "infrastructure"]);
  for (const t of technologies) {
    const { detector, hits } = techInternal.get(t.id);
    if (!infraKinds.has(detector.kind)) continue;
    for (const h of hits.files) {
      const top = h.file.includes("/") ? h.file.split("/")[0] : ".";
      if (top !== "." && ![...candidates.keys()].some((p) => p !== "." && (top === p || top.startsWith(`${p}/`)))) {
        candidates.set(top, candidates.get(top) || { path: top, manifests: [], evidence: [], infra: true });
      }
    }
  }
  const allSource = [...languageFiles.values()].flat();
  if (candidates.size === 0 && allSource.length) candidates.set(".", { path: ".", manifests: [], evidence: [] });
  const paths = [...candidates.keys()].sort((a, b) => (a === "." ? -1 : b === "." ? 1 : a.localeCompare(b)));
  const owner = (file) => {
    let best = null;
    for (const p of paths) if (p === "." || file === p || file.startsWith(`${p}/`)) if (!best || p.length > best.length || best === ".") best = p;
    return best;
  };

  const per = new Map(paths.map((p) => [p, { techs: new Set(), evidence: new Set(candidates.get(p).evidence), languages: new Set(), sourceCount: 0, routes: 0 }]));
  for (const t of technologies) {
    if (t.status === "declared-only") continue;
    const { ids } = techInternal.get(t.id);
    for (const fid of [...ids.imports, ...ids.files]) {
      const f = byId.get(fid);
      const o = f?.file ? owner(f.file) : null;
      if (o) {
        per.get(o).techs.add(t.id);
        per.get(o).evidence.add(fid);
      }
    }
  }
  for (const [lang, files] of languageFiles) for (const file of files) {
    const o = owner(file);
    if (o) {
      per.get(o).languages.add(lang);
      per.get(o).sourceCount++;
    }
  }
  for (const r of routes) {
    const o = owner(r.file);
    if (o) {
      per.get(o).routes++;
      if (r.fid) per.get(o).evidence.add(r.fid);
    }
  }

  const out = [];
  for (const p of paths) {
    const c = candidates.get(p);
    const info = per.get(p);
    const others = paths.length > 1;
    // A monorepo root, or a root that only holds tooling for nested components, is not a component itself.
    if (p === "." && others && (workspaceRoots.has(".") || (info.sourceCount === 0 && info.techs.size === 0))) continue;
    const caps = new Set([...info.techs].flatMap((id) => techInternal.get(id).detector.capabilities));
    const hasUI = caps.has("frontend-ui");
    const serverLanguage = [...info.languages].some((l) => SERVER_LANGUAGES.has(l));
    const usesData = [...info.techs].some((id) => ["database", "cache", "message-broker"].includes(techInternal.get(id).detector.kind));
    const hasAPI = caps.has("rest-api") || caps.has("graphql-api") || caps.has("messaging") || info.routes > 0 || (serverLanguage && usesData);
    const infraOnly = info.techs.size > 0 && [...caps].every((x) => ["containerization", "container-orchestration", "infrastructure-as-code", "ci-pipeline"].includes(x)) && info.sourceCount === 0;
    const type = hasUI && hasAPI ? "fullstack" : hasUI ? "frontend" : hasAPI ? "backend" : infraOnly || c.infra ? "infrastructure" : c.manifests.length ? "library" : "unknown";
    for (const lang of info.languages) for (const fid of languages.find((l) => l.name === lang)?.evidence || []) info.evidence.add(fid);
    const evidence = [...info.evidence].filter((id) => byId.get(id)?.classification === "verified").sort();
    if (!evidence.length) continue;
    out.push({ id: "", name: p === "." ? projectName : p.split("/").pop(), path: p, type, languages: [...info.languages].sort(), technologies: [...info.techs].sort(), evidence });
  }
  out.forEach((c, i) => (c.id = `C-${String(i + 1).padStart(2, "0")}`));
  return out;
}
