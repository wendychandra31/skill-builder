# skill-creator fulfils the skill-generator role

The proposed factory architecture named a `skill-generator` core skill. The implementation brief asked for a user-facing `skill-creator` with the same responsibility, and asked to avoid two systems that duplicate each other. No `skill-generator` implementation existed in the repository (checked 2026-12-17: the repository held only the README, the requirements and the reference analysis), so there was nothing to migrate.

Decision: `skill-creator` is the factory's skill-generator. There is no separate `skill-generator` skill, and the architecture documents use `skill-creator` for that role from now on.

It is classified as a **model-invoked specialist**. It must be model-invoked because `skill-factory`, a user-invoked orchestrator, has to call it, and no skill can call a user-invoked skill. It stays a specialist because its single output is a skill package. Its optional dependencies (`skill-discovery`, `skill-validator`, `skill-maintenance`, `project-analyzer`) only replace built-in fallbacks.

Considered: making it a user-invoked orchestrator (a command the user types). Rejected, because skill-factory could then never delegate to it. The approval gate before any write gives the same control without blocking composition.

Known cost: the name collides with Anthropic's `skill-creator` and with Codex's bundled `skill-creator`. The plugin namespace (`/agent-skills-factory:skill-creator`) resolves it on Claude Code; elsewhere users rename their copy.
