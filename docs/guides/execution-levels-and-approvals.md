# Execution levels and approvals

## The three levels (Mode B)

| Level | Name | Stages | Writes |
|---|---|---|---|
| 1 | Analyze only | analyze, inventory, coverage, recommend, report | reports in the run directory |
| 2 | Analyze and propose | level 1, plus propose | also requirement records and **unapproved** plans |
| 3 | Analyze and create | level 2, plus approve-ecosystem, approve-plans, generate, validate, evaluate, package | also skills in `<output>/skills/`, after approval |

The level is fixed when the run starts. A level 1 or 2 run has no approval or generation stage, and `approve` is refused there (exit 4). Even if someone ran skill-creator's scaffold script on a level 2 plan, it would refuse, because the plan is unapproved.

## Approval workflow (level 3 and Mode A)

1. **Ecosystem (level 3 only).** After the recommendations, the run waits:

   ```bash
   node $F approve --run <run-dir> --ecosystem --by "Alex Kim"
   ```

   This approves the recommended set as a direction. It approves no individual plan.
2. **Plans.** Each proposed skill needs a decision:

   ```bash
   node $F approve --run <run-dir> --skill fastapi-api-engineering --by "Alex Kim"
   node $F approve --run <run-dir> --all-plans --by "Alex Kim"        # an explicit batch approval
   node $F reject  --run <run-dir> --recommendation R-01 --by "Alex Kim" --reason "Infrastructure belongs to another team"
   ```

   An approval writes `approval` into the plan (`approvedBy`, `approvedAt`, and a note with the run and approval id) and records an `AP-` id in the state.
3. **Generation.** skill-creator scaffolds with `--plans <run-dir>/plans`. Unapproved and rejected plans are refused one by one; approved ones proceed.
4. **Traceability.** Every generated skill has:
   - the originating recommendation (`generation.recommendationRef` in its manifest);
   - its requirement record (`requirementRef`) and approved plan (`planRef`);
   - the approval id (in `state.json`);
   - an audit line with the plan's sha256 (skill-creator's generation log);
   - a validation report.

## Rules

| Situation | Result |
|---|---|
| Approving a plan before the ecosystem decision | refused (exit 4) |
| An approval without `--by` | refused (exit 2) |
| Rejecting one recommendation | only that skill is rejected; the others continue |
| A rejected recommendation in a later run of the same project | not proposed again; listed under "previously rejected" |
| Approving an orchestrator that requires a rejected skill | refused, with the reason |
| Rejecting a skill that is already generated | refused. Hand it to skill-maintenance instead; the factory never deletes a skill |
| Rejecting the whole ecosystem | all proposed skills are rejected, and the run finishes with a report |

Rejected recommendations are stored per project in `<output>/.factory/projects/<project-key>/rejected.json`. To undo a rejection, remove the entry from that file.

## Resuming

```bash
node $F status --run <run-dir>
node $F resume --run <run-dir>
```

`resume` checks the sha256 of every recorded output. A missing or changed file resets its stage and every later one, and a failed stage is retried on the next `advance`.
