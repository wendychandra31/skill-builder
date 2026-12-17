# Skill design principles

The quality engine for every skill this factory generates. Apply each principle while writing, then check the finished skill against the self-review at the end.

## Contents

- [The test every line must pass](#the-test-every-line-must-pass)
- [Principles](#principles)
- [Turning advice into operations](#turning-advice-into-operations)
- [Writing each SKILL.md section](#writing-each-skillmd-section)
- [Progressive disclosure](#progressive-disclosure)
- [Self-review before validation](#self-review-before-validation)

## The test every line must pass

Ask of each sentence: *would an agent behave differently without it?* If the answer is no, the sentence is filler and goes. Agents already know general engineering advice; a skill earns its context cost only with knowledge, rules and procedures the agent would not apply by default.

## Principles

| Principle | What it means in the file | Example |
|---|---|---|
| Defining constraint first | The opening paragraph states the one rule that separates this skill from default behaviour | "No index is recommended until a query plan shows the scan it would remove." |
| Operational instructions | Imperatives with an object and a condition, not attitudes | "Run `EXPLAIN (ANALYZE, BUFFERS)` inside a transaction you roll back" instead of "analyze queries carefully" |
| Decision rules | Condition, threshold or evidence, then action; tables when there are three or more | "Estimated rows off by more than 10x from actual rows: refresh statistics before tuning" |
| Explicit completion criteria | Each step ends with "Done when ..." naming an observable state | "Done when the plan for the slow query no longer shows a sequential scan on `orders`" |
| Gated workflows | A later phase does not begin until the earlier criterion holds | Diagnosis before fix, plan approval before writing files |
| Named anti-patterns | A short name, the tell that reveals it, the fix | **Index by intuition**: index added without plan evidence |
| Positive instructions | Say what to do; keep prohibitions for real guardrails and pair them with the alternative | "Use `--force-with-lease`" beside "never use plain `--force` on a shared branch" |
| Graceful degradation | State what the skill does when optional context is missing | "If `pg_stat_statements` is not installed, ask for the slow query text and timing instead" |
| Context efficiency | SKILL.md holds steps and rules every run needs; branch-specific detail moves to references | A 150-line SKILL.md with three reference files beats a 600-line SKILL.md |
| No filler | No motivational text, no restated documentation, no generic quality adjectives | Delete "write clean, maintainable code" |

## Turning advice into operations

Draft content usually arrives as advice. Convert it before it reaches the file:

| Draft advice | Operational form |
|---|---|
| "Consider performance." | "If the endpoint's p95 latency budget is unknown, ask for it before proposing caching." |
| "Follow security best practices." | "Validate every request field against an allow-list schema at the API boundary; reject unknown fields with 400." |
| "Write good commit messages." | "Subject line in the imperative, at most 72 characters; body explains why, not what." |
| "Be careful with migrations." | "A migration that drops or rewrites a column ships in two releases: expand first, contract after every reader has moved." |

If a point cannot be converted, it is probably general knowledge: cut it.

## Writing each SKILL.md section

- **Purpose:** two to four sentences. The job, the user, and the defining constraint. No history, no marketing.
- **Scope:** what is covered, at which expertise level, what is handed off and to whom, what is refused.
- **Inputs / Outputs:** concrete and typed. An output named "a report" needs its sections listed or a template linked.
- **Required context:** each item with its fallback. Missing required context means ask or stop; missing optional context means degrade and say so.
- **Workflow:** numbered phases, each with a "Done when". Long phases move to `workflows/` with a one-line pointer.
- **Decision rules:** the core of a specialist skill. Prefer measurable conditions (counts, ratios, versions, exit codes) over adjectives.
- **Anti-patterns:** three to seven, each a failure you would expect from a capable agent without the skill.
- **Error handling:** what each failure signal means and the next action, including when to stop and ask.
- **Security:** only the guardrails this skill needs; link the shared guidelines for the rest.
- **Verification:** the commands or evidence that prove the output, and the wording to use when proof is not possible.
- **Completion criteria:** a checklist a reviewer can tick from the trace.

## Progressive disclosure

Agents load the name and description of every installed skill, the SKILL.md body when the skill activates, and other files only when told to. Use that:

- Inline what every run needs. Move what only some runs need behind a pointer that names the condition: "Read `references/locking.md` when the change touches a table over 10 million rows."
- Keep references one level deep from SKILL.md and focused on one topic each.
- Give a reference over 100 lines a contents list.
- Put deterministic, repeatable work in `scripts/` rather than prose instructions, and say exactly how to run each script and what its exit codes mean.

## Self-review before validation

- [ ] The defining constraint is in the first paragraph.
- [ ] Every workflow phase ends with a checkable "Done when".
- [ ] Decision rules have conditions an agent can evaluate from evidence.
- [ ] Each anti-pattern has a name, a tell and a fix.
- [ ] No sentence survives the "would behaviour change without it?" test by accident.
- [ ] Every supporting file is linked from the step that needs it, and none is empty.
- [ ] Version-specific facts carry their version and a source from this session.
