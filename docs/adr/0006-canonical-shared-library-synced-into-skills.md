# One canonical shared library, synced into each skill, with drift detection

Status: accepted (2026-12-17, owner approval of the Phase 1 proposal). Supersedes the location rule of [ADR 0002](0002-schemas-and-validators-ship-inside-skill-creator.md).

ADR 0002 put every schema and script inside skill-creator, so that it works wherever it is installed. Four new skills need the same loader, YAML parser, schema validator, checks and schemas. Copying them by hand would let the copies drift, and skill-creator and skill-validator would end up as two inconsistent validators.

Decision:

- The canonical files live in `shared/`, laid out exactly as they appear inside a skill (`scripts/`, `scripts/lib/`, `schemas/`).
- `shared/sync-map.json` names groups of files and the groups each skill receives.
- `scripts/sync-shared.mjs` copies them byte for byte. `--check` writes nothing and exits 1 on any missing or different copy. It runs in `npm run check` and in CI.
- The sync also checks that every cross-file `$ref` in a skill's schemas points at a schema the same skill receives. An installed skill can read only its own files.
- The library has its own version, in `scripts/lib/version.mjs`. Validation results record it as `<host skill> / shared-lib <version>`.
- Template-dependent code stays skill-creator-only: `scaffold_skill.mjs` and `templates/`.

Alternatives considered:

- **An npm workspace package.** Needs an install step, which breaks standalone skill folders.
- **Symlinks.** Unreliable on Windows, and some installers drop them.
- **Adding the files only when building the ZIP.** Rejected in ADR 0002: a skill installed from its source folder would lack them.
- **Relative imports across skills.** Break as soon as one skill is installed alone.

Consequences:

- Each skill is larger, because it carries its own copy of the library.
- An edit made directly to a copy is caught by `--check`, but the next sync would overwrite it. The rule is: edit `shared/`, then run `npm run sync`.

Migration: skill-creator's import paths do not change, because its copies sit where its files always were. The existing tests keep importing from `skills/skill-creator/scripts/`.
