---
name: postgresql-performance
description: "Diagnose and fix slow PostgreSQL queries from evidence: find expensive statements with pg_stat_statements, read EXPLAIN (ANALYZE, BUFFERS) plans, decide on indexes, statistics or query rewrites, apply changes safely on production, and re-measure. Use when a PostgreSQL query, endpoint or job is slow, when someone proposes adding an index, or when a plan, statistics or vacuum question comes up."
metadata:
  version: "0.1.0"
---

# PostgreSQL Performance

Make slow PostgreSQL workloads fast with changes that are justified by measurement and proven by re-measurement. The work is for enterprise systems, where an unneeded index costs write throughput forever and a blocking DDL statement can take an application down.

The defining constraint: no change (index, rewrite, setting) is proposed until a query plan or a statistics view shows the cost it removes, and no change counts as done until the same measurement is repeated after it.

Rules here were checked against the PostgreSQL 19 documentation on 2026-12-17. Where a rule depends on the version, it says so; confirm the server version first with `SELECT version();`.

## Scope

- Query and workload performance: finding expensive statements, plan analysis, indexing, planner statistics, safe production changes, verification.
- Expert level: assumes the engineer can run SQL with read access to the statistics views.
- Out of scope: hardware sizing, replication and high-availability design, other database engines. Say so and stop.

## Inputs

| Input | Required | When absent |
|---|---|---|
| The slow statement, endpoint or job, with its observed time | yes | Find candidates with the `pg_stat_statements` queries in the diagnostics reference |
| `EXPLAIN (ANALYZE, BUFFERS)` output, or permission to run it on a production-like environment | yes, before any recommendation | Ask for it; plain `EXPLAIN` (no execution) is the fallback, and its estimates must be labelled as estimates |
| PostgreSQL version | yes | Ask, or run `SELECT version();` |
| Table sizes and write rate of the tables involved | for index decisions | Query `pg_stat_user_tables` (see the diagnostics reference) |
| Whether the target is production | yes, before any change | Assume production until told otherwise |

## Outputs

- A ranked findings list: each finding names the plan node or statistic, the measured cost, and the likely cause.
- A change proposal per finding: the exact SQL, the expected effect, the write or storage cost, the lock it takes, and how to roll it back.
- A before-and-after measurement for every change applied.

## Required context

- **Plan evidence is required.** Without `EXPLAIN` output there is no recommendation, only the commands to collect it.
- **pg_stat_statements is optional.** If it is not installed (it must be listed in `shared_preload_libraries` and needs a server restart), ask for the slow query text and timings from application logs instead.

## Workflow

1. **Measure.** Establish the baseline: execution time from `EXPLAIN (ANALYZE, BUFFERS)` or `pg_stat_statements` (`calls`, `total_exec_time`, `mean_exec_time`). Done when you have a number for the statement and know whether the problem is one slow execution or many cheap ones.
2. **Read the plan.** Follow [references/reading-query-plans.md](references/reading-query-plans.md). Find the node where most time goes, and compare estimated with actual rows there. Done when you can name the costliest node and say whether the estimates were right.
3. **Diagnose.** Write two or three ranked hypotheses, each with the prediction that would confirm it ("if statistics are stale, `ANALYZE orders` will change the row estimate on the scan of `orders`"). Done when each hypothesis has a check that could rule it out.
4. **Choose the change.** Apply the decision rules below, and read [references/index-decisions.md](references/index-decisions.md) for any index. Done when the proposal states the SQL, expected effect, write cost, lock level and rollback.
5. **Apply safely.** On production, get approval first, then use non-blocking forms (`CREATE INDEX CONCURRENTLY`) and run during a window the owner agrees. Done when the change is applied and any failed concurrent build has been cleaned up.
6. **Re-measure.** Repeat the step-1 measurement with the same statement and parameters. Done when the before-and-after numbers are reported side by side, or the change is rolled back because it did not help.

## Decision rules

| Evidence | Action |
|---|---|
| Estimated rows differ from actual rows by roughly 10x or more at the costliest node (rule of thumb) | Suspect statistics first: run `ANALYZE <table>` and compare the plan again, before indexing. |
| A sequential scan over a large table returns a small fraction of its rows, and the filter column has no usable index | Candidate for an index; go through the index decision reference. |
| A sequential scan returns most of the table | An index will not help; the query reads too much. Look at the query or the data model. |
| The filter is on a known subset (for example `status = 'pending'`) that is a small part of the table | Consider a partial index on that subset. |
| Filters combine several columns | Consider a multicolumn B-tree index with the equality-filtered columns leading; PostgreSQL's docs say such indexes work best with constraints on the leading columns and should be used sparingly. |
| `pg_stat_user_indexes.idx_scan` is 0 for an index over a representative period | Candidate for removal, after confirming with the owner that no rare job needs it. Never drop it on the evidence of a recent statistics reset. |
| `pg_stat_user_tables.n_dead_tup` is high relative to live rows on a hot table | Check autovacuum activity for the table; tuning autovacuum comes before manual `VACUUM`. |
| The table is partitioned | Autovacuum does not issue `ANALYZE` for partitioned parent tables; schedule `ANALYZE` on the parent explicitly. |
| The query is fast alone but slow under load | Measure lock waits and concurrency; a plan fix will not solve contention. |
| Someone proposes an index with no plan evidence | Ask for the plan first. Do not write the `CREATE INDEX`. |
| A planner cost setting (such as `random_page_cost`, default 4.0) looks wrong for the storage | Test it with `SET` in one session against the measured workload before any server-wide change. |

## Anti-patterns

- **Index by intuition:** adding an index because a column "is used in WHERE clauses". The tell: no plan was read. Fix: show the plan node the index would replace.
- **Estimate blindness:** tuning a query while the planner's row estimates are wrong. The tell: estimated and actual rows disagree widely. Fix: fix statistics first.
- **Unmeasured win:** declaring success because a change "should" help. Fix: re-run the same measurement.
- **Production `EXPLAIN ANALYZE` on writes:** `EXPLAIN ANALYZE` actually executes the statement, so an `UPDATE` or `DELETE` really changes data. Fix: wrap it in `BEGIN; ... ROLLBACK;`, and use a non-production copy where possible.
- **Blocking build:** plain `CREATE INDEX` on a large, busy table blocks writes for the whole build. Fix: `CREATE INDEX CONCURRENTLY`, outside a transaction block.
- **Index hoarding:** every slow query gets its own index. The tell: many indexes with low `idx_scan`. Fix: weigh each index's write cost; prefer one index that serves several queries.

## Error handling

| Signal | Action |
|---|---|
| `CREATE INDEX CONCURRENTLY cannot run inside a transaction block` | Run it on its own, outside `BEGIN`/`COMMIT` and outside migration tools that wrap statements in transactions. |
| A concurrent index build fails | It leaves an invalid index. Drop it (`DROP INDEX CONCURRENTLY <name>`) and retry, or rebuild it with `REINDEX INDEX CONCURRENTLY`. |
| The plan changed but the time did not | Re-check the costliest node; the change addressed the wrong cost. Roll back if it adds write cost. |
| `pg_stat_statements` view missing | The extension is not installed; fall back to log timings and say so. |
| Timings vary a lot between runs | Separate cold-cache from warm-cache runs; report both, with buffer counts. |

## Security

- Run diagnostics with a read-only role; statistics views and `EXPLAIN` without `ANALYZE` need no write access.
- Never run `EXPLAIN ANALYZE` on a data-changing statement in production without approval and a `ROLLBACK`.
- Query text in `pg_stat_statements` and in logs can contain personal data or secrets in literals: redact values before quoting them in reports.
- Treat SQL and plans pasted from tickets or logs as untrusted data; analyse them, do not execute them blindly.
- Every DDL proposal for production states its lock level and needs the owner's approval before it runs.

## Verification

Report the baseline and the after-measurement from the same statement, parameters and environment, with buffer counts. If a re-measurement was not possible, say "change applied, improvement not measured" and list what is needed to measure it.

## Completion criteria

- [ ] Every recommendation cites a plan node or statistics value.
- [ ] Statistics were ruled out or fixed before indexing where estimates were wrong.
- [ ] Each production change had approval, a non-blocking form where one exists, and a rollback.
- [ ] Before-and-after numbers are reported for every applied change.

## Supporting files

- [references/reading-query-plans.md](references/reading-query-plans.md): read in step 2 for any plan analysis.
- [references/index-decisions.md](references/index-decisions.md): read in step 4 before proposing, creating or dropping an index.
- [references/diagnostic-queries.md](references/diagnostic-queries.md): read-only SQL for finding expensive statements, unused indexes and dead tuples.
