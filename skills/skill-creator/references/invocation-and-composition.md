# Invocation and composition

How to classify a generated skill and wire it to other skills. The rules follow Agent Skills Factory's analysis of the public mattpocock/skills repository (commit `0cf239c`), adapted to the factory's two classification dimensions.

## Two dimensions

| | Specialist (one focused task) | Orchestrator (coordinates other skills) |
|---|---|---|
| **User-invoked** (only the user can start it) | Rare. For a task the agent should never start on its own, such as a release cut | The usual home for workflows: plan, implement, review, triage |
| **Model-invoked** (the agent selects it when the task fits) | The usual home for expertise: TDD, query tuning, threat modeling | Allowed only with a written justification in the manifest |

## Choosing invocation

Ask: *could the agent usefully reach for this on its own, or must another skill call it?*

- Yes to either: **model-invoked**. Pay the cost: its description is loaded in every session, so it must earn its place with precise triggers.
- No, and it starts work the user should own (multi-step workflows, anything that publishes, deploys or opens tickets): **user-invoked**.
- Being reused by several skills is a reason to extract a skill, not a reason by itself to make it model-invoked. It must be model-invoked only if a skill has to *call* it.

## Choosing responsibility

- **Specialist** when the skill holds one body of expertise and its steps all serve one output.
- **Orchestrator** when its value is the order in which other skills run, and the gates between them. A good orchestrator is short: it names the skills, the order, and the hand-offs, and does not repeat their instructions.
- A request that mixes both usually splits: a user-invoked orchestrator for the workflow and model-invoked specialists for the expertise.

## The composition rule

A skill can call only model-invoked skills. Platforms that support user-only invocation hide user-invoked skills from the agent, so no skill can reach them. Consequences:

- An orchestrator's dependencies must all be model-invoked.
- When a step needs a user-invoked skill, the orchestrator tells the user to run it ("run `/setup-project-context` first"). It does not list it as a dependency.
- `check_skill_dependencies.mjs` reports any dependency on a user-invoked skill as a critical failure.

## Declaring and calling dependencies

1. Declare every skill the body calls in `skill-manifest.json` under `dependencies`, as `required` (the skill cannot work without it) or `optional` (it has a fallback, recorded in `fallback`).
2. In the body, phrase each call as an explicit instruction naming one skill: `call the Skill tool with "query-plan-analysis"`. One skill per call; a step that needs two skills says "call the Skill tool twice, for "a" and "b"".
3. For optional dependencies, write the condition and the fallback together: "If the `x` skill is installed, call the Skill tool with "x". Otherwise ...".
4. Never link into another skill's folder (`../other-skill/file.md`). Shared material lives in the skill that owns it and is reached by calling that skill.
5. Keep the graph acyclic. A cycle (A calls B, B calls A, directly or through others) is a critical failure.

The validator compares the calls it finds in SKILL.md with the declared dependencies and warns about either side missing.

## Invocation control per platform

Platforms differ; record per-platform behaviour instead of assuming one model:

| Platform | User-only control | Notes |
|---|---|---|
| Claude Code | `disable-model-invocation: true` in frontmatter | `user-invocable: false` does the opposite: hides the skill from the `/` menu while the agent can still load it |
| Codex | `policy.allow_implicit_invocation: false` in `agents/openai.yaml` | Explicit `$skill-name` mentions still work |
| Cursor | Not confirmed | Treat every skill as possibly model-invoked; a user-invoked skill must stay safe if the agent loads it unasked |
| Other agents | Unknown until tested | Same assumption as Cursor |

Because a user-invoked skill can be loaded automatically on a platform without the control, give every user-invoked skill an approval gate before any action with side effects.

## Justifying a model-invoked orchestrator

Write the justification in `classification.justification` (at least one full sentence). Acceptable reasons:

- A user-invoked orchestrator must call it, so it has to be model-invoked.
- The agent must be able to start the coordinated sequence on its own, and every step it coordinates is read-only or gated by approval.

"It is convenient" is not a justification.
