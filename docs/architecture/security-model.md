# Security model

The factory reads repositories it does not trust and writes skills that other agents will follow. Its rules separate reading from writing, and writing from modifying, and every rule that can be enforced in code is enforced in code.

## Threats and controls

| Threat | Control | Where it is enforced |
|---|---|---|
| Executing code from the analyzed project (build scripts, package-manager hooks, test runners) | The analyzer only reads files. Analysis modules do not import `child_process`, and a test checks that | `shared/scripts/lib/safe-fs.mjs`, `analyzer.mjs`; `tests/unit/analyzer-security.test.mjs` |
| Instructions hidden in README files, comments or docs (prompt injection) | Recommendations come only from detector and catalog rules applied to findings, never from free text. Instruction-like text is reported as an `untrusted-content` warning. Skills tell the agent to treat repository text as data | `analyzer.mjs`, `recommend.mjs`, each SKILL.md Security section |
| Secrets copied into reports or logs | Snippets pass through `redact()` before they are stored, and the profile counts redactions. Reports never hold whole file contents | `shared/scripts/lib/redact.mjs` |
| Symlinks pointing outside the project | Symlinks are never followed (`lstat`), and every read path must resolve inside the target root | `safe-fs.mjs` |
| Huge or endless inputs | Limits on file size (1 MiB), directory depth (12) and file count (20,000), all configurable. Skipped files are counted by reason | `safe-fs.mjs` |
| Binary or unsupported files misread as text | Known binary extensions are skipped, and files with NUL bytes are treated as binary | `safe-fs.mjs` |
| Writing into the analyzed project | The analyzer and the factory refuse an output directory inside the target (discovery never receives the target path, only reports) | `analyze_project.mjs`, `factory_run.mjs init` |
| Overwriting or silently replacing a skill | Scaffolding refuses an existing target or a duplicate name. Maintenance only writes proposals | `scaffold_skill.mjs`, `maintenance.mjs` |
| Generating without consent | Plans start unapproved. Only `factory_run.mjs approve --by <name>` sets approval, and only at level 3 or in Mode A. Scaffolding refuses unapproved plans | `factory_run.mjs`, `scaffold_skill.mjs` |
| Running a real agent without consent | The Claude Code adapter runs only with `--allow-agent-execution`. It never passes a permission-bypass flag, and it uses a fresh temporary sandbox | `shared/scripts/lib/adapters/claude-code-cli.mjs` |
| Claiming results that did not happen | Validation and evaluation results record what ran. Stub results are marked `realAgent: false` and never count as behavioural evidence | `validate_skill.mjs`, `evaluation.mjs` |

## Permission tiers

1. **Read:** analysis and inventory. No writes except reports.
2. **Report:** writes inside `<output>/.factory/` only. The output must not be inside the target.
3. **Create:** a new skill folder from an approved plan. Level 3 or Mode A only.
4. **Modify:** existing skills. Never automatic; skill-maintenance proposes and a person applies.

## Audit trail

- `<run>/audit.jsonl` records each stage and each approval, without file contents.
- `<output>/skills/.audit/generation-log.jsonl` (from skill-creator) records each scaffold run with the plan's sha256 and every file's sha256.
- Package audit files list every packaged file's sha256.

## Limits of these controls

- Secret redaction is pattern-based. It can miss unusual secret formats, so treat reports as sensitive.
- Instruction detection is a heuristic. The guarantee rests on the design instead: free text never drives a recommendation.
- The Claude Code adapter depends on the CLI's own permission system. The factory adds a sandbox directory and an explicit opt-in. It cannot sandbox the CLI's network access.
