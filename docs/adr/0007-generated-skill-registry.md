# The skill registry is a generated file, not a skill

Status: accepted (2026-12-17, owner approval of the Phase 1 proposal).

The factory needs one index of its skills: names, versions, classification, dependencies, platform status and validation history. Plugin metadata must stay consistent with that index. The reference analysis found the opposite failure in practice: hand-maintained READMEs and plugin manifests that drifted apart.

Decision:

- `scripts/build-registry.mjs` generates `registry.json` from the skill manifests in `skills/` and `generated/skills/`, the plugin and marketplace manifests, and `registry/validation-history.jsonl`. The registry is validated against `registry.schema.json`.
- **The registry is deterministic.** It contains no generation timestamp and no machine-specific path, and entries are sorted. The same inputs always produce the same bytes, so it can be committed and checked.
- `--check` writes nothing. It fails when:
  - `registry.json` is stale;
  - a factory skill is missing from `plugin.json`, or a listed plugin path does not exist;
  - the marketplace and plugin versions differ;
  - a manifest version differs from the `SKILL.md` `metadata.version`;
  - two skills share a name.
- Validation history is opt-in: `validate_skill.mjs --history <file>` appends one line per run. The registry keeps the most recent entries per skill.

Alternatives considered:

- **A registry agent skill.** There is no agent behaviour to trigger, so a skill would only add instructions that restate a script.
- **A hand-maintained index.** That is the drift problem itself.

Consequences: a change to a manifest or plugin file must regenerate the registry in the same change, or CI fails.

Migration: add `--history` to `validate_skill.mjs`. Existing behaviour is unchanged.
