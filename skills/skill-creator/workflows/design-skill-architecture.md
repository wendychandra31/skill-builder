# Design the skill architecture

Answer these seven questions in order, before writing any file. Each answer goes into the generation plan.

## 1. Is one skill enough?

One skill is enough when every workflow shares one trigger, one user and one output type. Split when any of these holds:

- Two parts would be triggered by different requests ("tune this query" and "design this schema").
- One part is a workflow the user should start, and another is expertise the agent should apply on its own.
- The SKILL.md would need more than about 300 lines of steps and rules even after moving detail to references.

## 2. If split, along which line?

Split by responsibility, never by technology. "React and TypeScript frontend" is one responsibility; "frontend architecture" and "frontend test strategy" may be two. Record each planned skill with its invocation, responsibility and purpose in `architecture.plannedSkills`. Create the first one in this run; plan the others as follow-up runs, each with its own approval.

## 3. Can existing skills already provide part of it?

Use the discovery results. Reuse beats extension, and extension beats a new skill. A new skill must name the gap no existing skill covers.

## 4. Should the new skill orchestrate existing specialists?

Only when the value is the order and the gates between existing skills. The orchestrator then holds the sequence and the hand-off records, and calls each specialist by name. If it would mostly restate the specialists' instructions, it is not an orchestrator: drop it, or fold it into one specialist.

## 5. Which supporting files are justified?

| File type | Create it when |
|---|---|
| `references/<topic>.md` | Some runs need detail that other runs do not (a branch), or the detail is longer than about 40 lines |
| `workflows/<name>.md` | A phase has more than about eight steps, or two alternative procedures |
| `templates/<name>` | The skill produces a document or file whose shape must be consistent |
| `scripts/<name>` | A step is deterministic and error-prone by hand (parsing, validation, generation); the script needs only the standard library or documented dependencies |
| `tests/evaluation-scenarios.md` | Always |
| `agents/openai.yaml` | Always: Codex display metadata, and the invocation policy for user-invoked skills |
| `skill-manifest.json` | Always |

Every file in the plan needs a purpose that its absence would leave unmet. No empty folders, no stubs.

## 6. Would scripts or templates materially improve execution?

Write a script only when it removes a class of mistakes an agent makes by hand, and only if you can run it in this session to prove it works. Otherwise give exact manual commands in the workflow.

## 7. Is platform-specific metadata needed?

- User-invoked: `disable-model-invocation: true` in SKILL.md and `policy.allow_implicit_invocation: false` in `agents/openai.yaml`.
- Takes an argument on Claude Code: consider `argument-hint`.
- Anything else platform-specific needs a reason in the plan, because it narrows portability.

## Done when

- `architecture.shape` is one of `single-skill`, `split`, `orchestrate-existing`, with a rationale of at least one sentence.
- Every dependency is declared as required or optional, with a fallback for optional ones, and none points at a user-invoked skill.
- `files` lists every file with its purpose, and each purpose survives question 5.
