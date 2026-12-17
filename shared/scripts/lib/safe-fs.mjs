// Read-only, bounded access to an untrusted project tree. It never follows symlinks, never leaves the root,
// never reads past the size limit, and treats binary and unsupported files as skipped. It never writes.
import { closeSync, openSync, readdirSync, readSync, realpathSync, statSync } from "node:fs";
import { extname, join, relative, resolve, sep } from "node:path";

export const DEFAULT_LIMITS = Object.freeze({ maxFileBytes: 1024 * 1024, maxDepth: 12, maxFiles: 20000 });
export const EXCLUDED_DIRS = new Set([
  ".git", ".hg", ".svn", "node_modules", "bower_components", "vendor", "dist", "build", "out", "target", ".next", ".nuxt",
  ".svelte-kit", "coverage", ".gradle", ".idea", ".vscode", ".terraform", ".venv", "venv", "env", "__pycache__", ".tox",
  ".mypy_cache", ".pytest_cache", ".ruff_cache", ".factory", ".cache", "tmp", ".turbo",
]);

const posix = (p) => p.split(sep).join("/");

function emptySkips() {
  return { excluded: 0, symlink: 0, oversized: 0, binary: 0, unsupported: 0, depth: 0, unreadable: 0 };
}

export function resolveRoot(target) {
  const abs = resolve(target);
  let st;
  try {
    st = statSync(abs);
  } catch {
    throw new Error(`target does not exist: ${target}`);
  }
  if (!st.isDirectory()) throw new Error(`target is not a directory: ${target}`);
  return realpathSync(abs);
}

// True when `child` is `parent` or inside it (after resolving both).
export function isInside(parent, child) {
  const rel = relative(resolve(parent), resolve(child));
  return rel === "" || (!rel.startsWith("..") && !rel.startsWith(sep) && !/^[A-Za-z]:/.test(rel));
}

// Walks the tree in sorted order. Returns { files: [{ rel, size }], stats, symlinks: [rel] }.
export function walkProject(root, limits = DEFAULT_LIMITS, { binaryExtensions = new Set() } = {}) {
  const skipped = emptySkips();
  const files = [];
  const symlinks = [];
  let truncated = false;
  let seen = 0;
  const visit = (dir, depth) => {
    if (truncated) return;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      skipped.unreadable++;
      return;
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const e of entries) {
      if (truncated) return;
      const abs = join(dir, e.name);
      const rel = posix(relative(root, abs));
      if (e.isSymbolicLink()) {
        skipped.symlink++;
        symlinks.push(rel);
        continue;
      }
      if (e.isDirectory()) {
        if (EXCLUDED_DIRS.has(e.name)) {
          skipped.excluded++;
          continue;
        }
        if (depth + 1 > limits.maxDepth) {
          skipped.depth++;
          continue;
        }
        visit(abs, depth + 1);
        continue;
      }
      if (!e.isFile()) continue;
      seen++;
      if (files.length >= limits.maxFiles) {
        truncated = true;
        return;
      }
      let size = 0;
      try {
        size = statSync(abs).size;
      } catch {
        skipped.unreadable++;
        continue;
      }
      const ext = extname(e.name).toLowerCase();
      files.push({ rel, size, ext, skip: binaryExtensions.has(ext) ? "unsupported" : size > limits.maxFileBytes ? "oversized" : null });
    }
  };
  visit(root, 0);
  for (const f of files) if (f.skip) skipped[f.skip]++;
  return { files, symlinks, stats: { filesSeen: seen, skipped, truncated } };
}

// Reads a file found by walkProject as UTF-8 text. Returns { text } or { skip: reason }.
export function readProjectText(root, rel, limits = DEFAULT_LIMITS) {
  if (rel.includes("\0") || rel.split("/").includes("..")) return { skip: "unreadable" };
  const abs = resolve(root, rel);
  let real;
  try {
    real = realpathSync(abs);
  } catch {
    return { skip: "unreadable" };
  }
  if (!isInside(root, real)) return { skip: "symlink" };
  let fd;
  try {
    const st = statSync(real);
    if (!st.isFile()) return { skip: "unreadable" };
    if (st.size > limits.maxFileBytes) return { skip: "oversized" };
    fd = openSync(real, "r");
    const buf = Buffer.alloc(st.size);
    let read = 0;
    while (read < st.size) {
      const n = readSync(fd, buf, read, st.size - read, read);
      if (n === 0) break;
      read += n;
    }
    const probe = buf.subarray(0, Math.min(read, 8000));
    if (probe.includes(0)) return { skip: "binary" };
    return { text: buf.subarray(0, read).toString("utf8") };
  } catch {
    return { skip: "unreadable" };
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}
