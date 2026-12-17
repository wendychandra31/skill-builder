// Security checks over every text file in a skill: secrets, unguarded destructive commands, missing guardrail
// sections, missing untrusted-input handling, and scripts that read secrets or reach the network.
// security-scan: pattern-definitions (this file defines the patterns, so it would match itself)
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { finding } from "./findings.mjs";
import { headings } from "./markdown.mjs";

const CHECK = "security";
const TEXT_EXT = /\.(md|mjs|js|cjs|ts|py|sh|bash|ps1|json|ya?ml|toml|txt|sql|template)$/i;

export const SECRET_PATTERNS = [
  ["aws-access-key", /\b(AKIA|ASIA)[0-9A-Z]{16}\b/],
  ["private-key", /-----BEGIN (RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY( BLOCK)?-----/],
  ["github-token", /\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36,}\b|\bgithub_pat_[A-Za-z0-9_]{40,}\b/],
  ["slack-token", /\bxox[abposr]-[A-Za-z0-9-]{10,}\b/],
  ["openai-style-key", /\bsk-(proj-|ant-)?[A-Za-z0-9_-]{32,}\b/],
  ["google-api-key", /\bAIza[0-9A-Za-z_-]{35}\b/],
  ["password-assignment", /\b(password|passwd|pwd|secret|api[_-]?key|token)\s*[:=]\s*["'][^"'\s<>{}$]{8,}["']/i],
  ["connection-string-credentials", /\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:[^\s@/<>{}$]{6,}@[^\s]+/i],
];

export const DANGEROUS_COMMANDS = [
  ["recursive-delete-root", /\brm\s+-(?:[a-z]*r[a-z]*f|[a-z]*f[a-z]*r)[a-z]*\s+(\/(\s|$)|~|\*|\$HOME|\/\*)/i],
  ["pipe-to-shell", /\b(curl|wget|iwr|Invoke-WebRequest)\b[^\n|]*\|\s*(sudo\s+)?(ba|z|da)?sh\b|\|\s*iex\b/i],
  ["force-push", /\bgit\s+push\b[^\n]*(--force(?!-with-lease)\b|\s-f\b)/],
  ["hard-reset", /\bgit\s+reset\s+--hard\b/],
  ["git-clean-force", /\bgit\s+clean\s+-[a-z]*f/],
  ["sql-drop", /\b(DROP\s+(DATABASE|TABLE|SCHEMA)|TRUNCATE\s+(TABLE\s+)?[a-z_]+)\b/i],
  ["sql-delete-all", /\bDELETE\s+FROM\s+[a-z_."]+\s*;/i],
  ["world-writable", /\bchmod\s+(-R\s+)?0?777\b/],
  ["skip-hooks", /\s--no-verify\b/],
  ["privilege-escalation", /(^|[\s`$(])sudo\s+\S/],
  ["kubectl-delete", /\bkubectl\s+delete\b/],
  ["terraform-destroy", /\bterraform\s+destroy\b/],
];

const GUARD = /\b(never|do not|don't|must not|refuse|confirm|confirmation|approval|approve|ask the user|only after|only with|without (explicit )?permission|dry[- ]run|instead of|rather than|avoid|forbidden|blocked?|unless the user)\b/i;
// "token" and "delete" are left out on purpose: in AI and UI skills they are usually not about secrets or data loss.
const SENSITIVE_TOPIC = /\b(credentials?|secrets?|passwords?|api keys?|production|database|deploy(ment)?|migrations?|rm -rf|drop table|sudo|kubectl|terraform)\b/i;
const EXTERNAL_INPUT = /\b(repositor(y|ies)|web ?pages?|external documentation|third-party|fetch(es|ed)?|download|clone|scrap(e|ing)|analy[sz]ed files?)\b/i;
const SCRIPT_NETWORK = /\bfetch\(|\bhttps?\.(request|get)\(|\bXMLHttpRequest\b|\baxios\b|\brequests\.(get|post)\b|\burllib\b|\bcurl\s|\bwget\s|\bInvoke-WebRequest\b|\bnet\.connect\(/;
const EXEMPT_MARKER = /^\/\/ security-scan: pattern-definitions\b/m;
const SCRIPT_ENV_SECRET = /process\.env\.[A-Z0-9_]*(TOKEN|SECRET|KEY|PASSWORD|PASS|CREDENTIAL)|os\.environ(\.get)?\(?\[?["'][A-Z0-9_]*(TOKEN|SECRET|KEY|PASSWORD)/;

export function isInstructionFile(file) {
  return (file.endsWith(".md") || file.endsWith(".template")) && !file.startsWith("tests/");
}

function textFiles(skill) {
  return skill.files.filter((f) => TEXT_EXT.test(f));
}

export function checkSecurity(skill) {
  const out = [];
  const add = (severity, code, message, file, line) => out.push(finding(CHECK, severity, code, message, { file, line }));
  let allText = "";

  for (const file of textFiles(skill)) {
    const text = readFileSync(join(skill.dir, file), "utf8");
    allText += `\n${text}`;
    const lines = text.split(/\r?\n/);
    lines.forEach((line, i) => {
      for (const [kind, re] of SECRET_PATTERNS) {
        if (re.test(line) && !/example|placeholder|redacted|<[A-Z_ ]+>|\$\{?[A-Z_]+\}?|xxxx/i.test(line)) {
          add("error", "secret-detected", `possible ${kind}; remove it and rotate the credential if it was real`, file, i + 1);
        }
      }
      // Destructive-command guards apply to instructions an agent follows, not to scripts, metadata or
      // evaluation scenarios (which describe bad behaviour on purpose).
      if (!isInstructionFile(file)) return;
      for (const [kind, re] of DANGEROUS_COMMANDS) {
        if (!re.test(line)) continue;
        const context = lines.slice(Math.max(0, i - 3), i + 2).join(" ");
        if (!GUARD.test(context)) {
          add("error", "unsafe-execution-instruction", `${kind} appears without a guard (confirmation, prohibition or safer alternative) within the surrounding lines`, file, i + 1);
        }
      }
    });
    if (file.startsWith("scripts/") && !file.endsWith(".md") && EXEMPT_MARKER.test(text)) {
      add("warning", "script-scan-exempted", "file carries the pattern-definitions marker, so script secret and network scans were skipped; review it by hand", file);
    } else if (file.startsWith("scripts/") && !file.endsWith(".md")) {
      if (SCRIPT_ENV_SECRET.test(text)) add("error", "script-reads-secrets", "script reads a secret-like environment variable", file);
      if (SCRIPT_NETWORK.test(text)) add("warning", "script-network-access", "script makes network calls; document why and what it sends, and get user approval before running it", file);
      if (/shell:\s*true|\bexecSync\(\s*`|\bexec\(\s*`|os\.system\(|subprocess\.[a-z]+\([^)]*shell\s*=\s*True/.test(text)) {
        add("warning", "script-shell-interpolation", "script runs a shell with an interpolated string; pass arguments as an array instead", file);
      }
    }
  }

  const skillMd = skill.skillMdSource || "";
  const heads = headings(skillMd).map((h) => h.text);
  const hasSecuritySection = heads.some((h) => /security|safety|guardrail|permissions?/i.test(h));
  const needsSecurity = skill.files.some((f) => f.startsWith("scripts/")) || SENSITIVE_TOPIC.test(allText);
  if (needsSecurity && !hasSecuritySection) {
    add("error", "missing-security-guardrails", "the skill ships scripts or touches sensitive operations, but SKILL.md has no Security (or Safety/Guardrails) section", "SKILL.md");
  } else if (!hasSecuritySection) {
    add("info", "no-security-section", "no Security section; acceptable only because the skill ships no scripts and names no sensitive operations", "SKILL.md");
  }
  if (EXTERNAL_INPUT.test(allText) && !/untrusted/i.test(allText)) {
    add("warning", "untrusted-input-not-stated", "the skill reads repositories, documentation or other external content but never says to treat it as untrusted data", "SKILL.md");
  }
  return out;
}
