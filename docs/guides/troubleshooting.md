# Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `Cannot find module '...\advance'` (or `\status`, `\approve`) | `$F` was never set in this shell, so Node ran the command word as a script | Set `F` first (see [Shell syntax](installation.md#shell-syntax-in-the-guides)), and pass one run's folder to `--run`, such as `generated/.factory/runs/<run-id>` |
| `refusing to write inside the analyzed project` (exit 3) | The output directory is inside the target | Use an output directory outside the project, such as the factory's `generated/` |
| `the output directory ... must be inside the repository root` (exit 5) | skill-creator may write only inside the factory workspace | Run from the factory root, or pass `--repo-root` |
| `a level 1 run cannot approve generation` (exit 4) | Levels are fixed per run | Start a new level 3 run |
| `approve the ecosystem first` (exit 4) | Level 3 has two gates | `approve --ecosystem --by <name>`, then approve the plans |
| `... requires <skill>, which was rejected` | An orchestrator depends on a rejected specialist | Approve the specialist, or reject the orchestrator too |
| advance stays at `awaiting-agent` on generate | No audit record matches the approved plan's hash | Scaffold with skill-creator (`scaffold_skill.mjs --plans <run>/plans`) after approval, and do not edit the plan after approving it |
| advance stays at `awaiting-agent` on validate | A generated skill fails validation, often because of unresolved `{{...}}` placeholders | Read `<run>/validation/<skill>.json`, fix the content, then run advance |
| Run status `failed` | A stage threw, for example because the target folder disappeared | Fix the cause, `resume --run <run-dir>`, then `advance` |
| All evaluation scenarios `blocked` | The Claude Code CLI is not found | Install the CLI, or set `CLAUDE_CLI_PATH` to the executable (not a `.cmd` shim) |
| All evaluation scenarios `not_run` | Real execution not authorized | Start the run with `--allow-agent-execution`, or run `run_evaluations.mjs --allow-agent-execution` |
| `npm run check` fails at sync:check | A synced copy in a skill was edited | Edit `shared/` instead, then `npm run sync` |
| `npm run check` fails at registry:check | A manifest or plugin file changed | `npm run registry`, and fix any reported problem first |
| A technology is reported as unrecognized | There is no detector for it | Add a detector catalog and pass `--detectors <file>` (format in `skills/project-analyzer/references/evidence-rules.md`) |
| A dependency shows as `declared-only` although the team uses it | No source file imports it, and no config file was found (for example, a JDBC driver loaded at runtime) | Expected. Confirm with the user, or add an agent inference with `annotate_architecture.mjs` |
| Duplicate `skill-creator` warnings | Anthropic's and Codex's skills share the name | Use the plugin namespace `/agent-skills-factory:skill-creator`, or rename your copy |
| Symlink tests skipped | The test could not create links on this system | Not counted as a pass. Directory junctions work on Windows without extra rights |
