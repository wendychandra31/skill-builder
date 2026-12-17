# Platform compatibility

What each target platform is known to support, how sure that knowledge is, and how a generated skill records it. Every fact carries the date it was checked. A platform status in a manifest may claim no more than this file and your own tests support.

## Status values

| Status | Meaning | Evidence required in the manifest |
|---|---|---|
| `verified` | The skill was installed on the platform, loaded, and an evaluation scenario was run there | `verifiedOn` date and `evidence` naming the platform version and what ran |
| `partially-verified` | Some behaviour was observed on the platform (for example, it loads and appears in the skill list) but not all | `verifiedOn` and `evidence` saying what was and was not observed |
| `designed-not-tested` | Follows the platform's documented format; never run there | none, but `notes` should name the documentation used |
| `unsupported` | The platform cannot run this skill as designed (for example, it needs scripts and the platform has no code execution) | `notes` with the reason |

Passing this repository's validators is static conformance, not platform testing. On its own it never justifies `verified` or `partially-verified`.

## Platforms

### Agent Skills format (generic)

- Source: agentskills.io specification, checked 2026-12-17.
- Canonical layout: a folder named like the skill, holding SKILL.md and optional `scripts/`, `references/` and `assets/`; other folders are allowed.
- Official validator: `skills-ref validate <dir>` from the agentskills repository. Run it when it is available and record the result as extra evidence.

### Claude Code

- Source: code.claude.com skills, plugins reference and marketplace reference pages, checked 2026-12-17.
- Discovery: `~/.claude/skills/<name>/`, `.claude/skills/<name>/` in a project (also nested directories), and `<plugin>/skills/<name>/` in a plugin.
- Plugin skills are invoked as `/<plugin-name>:<skill-name>`. `.claude-plugin/plugin.json` needs only `name`; `skills` takes a path or an array of `./`-prefixed paths and adds to the default `skills/` scan.
- `claude plugin validate <dir> --strict` validates a plugin or marketplace.
- User-only invocation: `disable-model-invocation: true`.

### OpenAI Codex

- Source: OpenAI "Build skills" page (redirect target of the Codex skills page), checked 2026-12-17.
- Discovery: `.agents/skills` in every directory from the working directory up to the repository root, `$HOME/.agents/skills`, `/etc/codex/skills`, and bundled system skills.
- Metadata: optional `agents/openai.yaml` with `interface`, `policy` and `dependencies`.
- User-only invocation: `policy.allow_implicit_invocation: false`; explicit `$name` still works.
- A description longer than 500 characters is reported (by a search result for the Codex skills page, not by the page read directly) to make Codex skip the skill. Stay under 500.
- Codex bundles system skills named `skill-creator` and `skill-installer`. A generated skill must not reuse those names.

### Cursor

- Source: search-result summaries of cursor.com documentation, 2026-12-17. The documentation page itself redirected to another domain and was not read, so these facts are unconfirmed.
- Reported discovery: `.cursor/skills/`, plus `.agents/skills/`, `.claude/skills/`, `.codex/skills/` and the matching user-level folders; manual invocation by typing `/` in Agent chat.
- User-only invocation control: not confirmed. Assume the agent may load any installed skill.

## Choosing targets

- Default target: `agent-skills-generic`. Add named platforms the user asks for.
- "Every AI coding agent": write to the generic format, give Claude Code, Codex and Cursor their honest status, and list everything else as untested. Do not list agents by name that nobody has run.
- Use only specification fields in frontmatter unless a platform feature is needed. Each extension field narrows portability.

## Source of truth and packaging

- The skill folder is the only source. Platform adapters add metadata beside it (`agents/openai.yaml`) or reference it (a plugin's `skills` path); they never copy it.
- Distribution forms: the folder itself, a ZIP from `scripts/package_skill.mjs`, or a Claude Code plugin whose manifest points at the folder.
- Symlinked skill folders: Codex follows symlinks during discovery; the reference repository records that Codex drops symlinks when it copies a plugin into its cache. Ship real files in packages.
