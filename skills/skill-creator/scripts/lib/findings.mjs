// A finding is one observation from a check. Severity "error" fails the check; "warning" is reported but passes.

export function finding(check, severity, code, message, extra = {}) {
  return { check, severity, code, message, ...extra };
}

export function summarize(findings) {
  const count = (s) => findings.filter((f) => f.severity === s).length;
  return { errors: count("error"), warnings: count("warning"), info: count("info") };
}

export function formatFinding(f) {
  const where = f.file ? ` ${f.file}${f.line ? `:${f.line}` : ""}` : "";
  return `  ${f.severity.toUpperCase().padEnd(7)} [${f.code}]${where} ${f.message}`;
}

export function printFindings(title, findings, { json = false } = {}) {
  if (json) {
    process.stdout.write(`${JSON.stringify({ title, summary: summarize(findings), findings }, null, 2)}\n`);
    return;
  }
  const s = summarize(findings);
  console.log(`${title}: ${s.errors} error(s), ${s.warnings} warning(s), ${s.info} info`);
  for (const f of findings) console.log(formatFinding(f));
}

export function parseArgs(argv, { flags = [], options = [] } = {}) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const [k, inline] = a.slice(2).split("=", 2);
      if (flags.includes(k)) out[k] = true;
      else if (options.includes(k)) {
        const v = inline ?? argv[++i];
        if (v === undefined) throw new Error(`--${k} needs a value`);
        out[k] = out[k] === undefined ? v : [].concat(out[k], v);
      } else throw new Error(`unknown option --${k}`);
    } else out._.push(a);
  }
  return out;
}

export function asList(v) {
  if (v === undefined) return [];
  return [].concat(v).flatMap((x) => String(x).split(",")).map((x) => x.trim()).filter(Boolean);
}

// Runs a CLI body and maps outcomes to exit codes: 0 ok, 1 check failed, 2 usage or internal error.
export async function runCli(main, usage) {
  try {
    const code = await main(process.argv.slice(2));
    process.exitCode = code ?? 0;
  } catch (err) {
    console.error(`error: ${err.message}`);
    if (usage) console.error(usage);
    process.exitCode = 2;
  }
}
