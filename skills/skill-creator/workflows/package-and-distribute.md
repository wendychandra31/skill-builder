# Package and distribute

## Build the package

```bash
node <skill-dir>/scripts/package_skill.mjs <new-skill-dir> --out dist
```

The script:

1. Runs the full validation and refuses to package on any error or critical failure.
2. Builds `dist/<name>-<version>.zip` containing a single `<name>/` folder. Timestamps are fixed, so the same files always give the same archive.
3. Reads the archive back and compares every entry's name, bytes and CRC with the source files.
4. Writes `dist/<name>-<version>.audit.json` (sha256 and size of every file, the archive hash, the validation verdict) and `dist/<name>-<version>.INSTALL.md` (install locations per platform, each with its status).

Done when the script prints "verified by reading the archive back" and both side files exist.

## Versioning

Bump `version` in the manifest and `metadata.version` in SKILL.md together, using semantic versioning: patch for wording fixes, minor for new rules or files, major when the skill's behaviour or interface changes incompatibly. Then re-validate and re-package.

## Install locations

The install guide lists these per platform, each with its status from the manifest:

| Platform | Location |
|---|---|
| Claude Code | `.claude/skills/<name>/` (project), `~/.claude/skills/<name>/` (personal), or a plugin's `skills/` folder |
| Codex | `.agents/skills/<name>/` (repository), `~/.agents/skills/<name>/` (user) |
| Cursor | `.cursor/skills/<name>/` (reported; unconfirmed) |
| Other agents | The agent's documented skills folder |

## Claude Code plugin

To ship skills as a Claude Code plugin, point `.claude-plugin/plugin.json` at the skill folders instead of copying them:

```json
{
  "name": "my-skills",
  "version": "1.0.0",
  "description": "IT skills generated with skill-creator",
  "skills": ["./generated/skills/git-workflow"]
}
```

Validate it with `claude plugin validate . --strict` where the `claude` CLI is available, and record the result as platform evidence. Users then reach each skill through the plugin namespace.

## Codex

Codex reads the skill folder directly; `agents/openai.yaml` supplies its display name and invocation policy. Install by copying or linking the folder into `.agents/skills/`. Do not reuse the names of Codex's bundled system skills (`skill-creator`, `skill-installer`).

## Before publishing

- The package came from a validation run with no critical failures.
- Platform statuses in the install guide claim no more than the evidence shows.
- The repository or package states a license. Without one, others may not legally reuse the skill.
