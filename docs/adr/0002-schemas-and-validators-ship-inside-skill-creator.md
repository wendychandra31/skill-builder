# Schemas and validators ship inside skill-creator

The planned repository layout had top-level `schemas/` and `scripts/` folders. But skill-creator has to validate generated skills wherever it is installed: in `~/.claude/skills`, in `.agents/skills`, or from a ZIP. A skill can only rely on files inside its own folder.

Decision: the JSON schemas (`skill-manifest`, `skill-requirement`, `generation-plan`), the quality rubric and every validation, discovery, scaffolding and packaging script live in `skills/skill-creator/`. The repository's `package.json` scripts and CI call them there. There is no second copy at the top level.

The manifest schema is meant to be factory-wide. While skill-creator is the only factory skill, it owns the schema. When `skill-validator` exists, ownership moves to it, and skill-creator calls that skill (with the bundled scripts as its fallback).

Considered: top-level `schemas/` copied into packages at build time. Rejected, because a standalone install from the source folder (the most common route) would ship without them.

Status update (2026-12-17): the location rule above is superseded by [ADR 0006](0006-canonical-shared-library-synced-into-skills.md). The canonical files now live in `shared/` and are synced into each skill, including skill-creator, so standalone installs keep working.
