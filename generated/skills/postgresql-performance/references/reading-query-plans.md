# Reading query plans

Use in workflow step 2. Source: PostgreSQL 19 documentation, "Using EXPLAIN" (accessed 2026-12-17).

## Collect the plan

- `EXPLAIN (ANALYZE, BUFFERS) <query>;` runs the query and reports actual times, row counts and buffer use. In the PostgreSQL 19 docs, `ANALYZE` already enables `BUFFERS`; writing `BUFFERS` explicitly is harmless and also covers older versions.
- `EXPLAIN ANALYZE` executes the statement, so side effects happen. For `INSERT`, `UPDATE` or `DELETE`, wrap it: `BEGIN; EXPLAIN (ANALYZE, BUFFERS) UPDATE ...; ROLLBACK;`.
- Plain `EXPLAIN` (without `ANALYZE`) shows estimates only. Label any conclusion drawn from it as based on estimates.
- Use the real parameter values from the slow case; a plan for different values can be a different plan.

## Read it

1. Plans are trees; the most indented nodes run first and feed their parents.
2. For each node compare `rows=` in the estimate with `actual rows=`. Multiply actual rows and time by `loops` to get the node's total.
3. Find the node with the largest share of total time. That is where a change can help; time elsewhere cannot be saved.
4. Check `Buffers: shared hit` (from memory) against `read` (from disk or the OS cache). A cold-cache run with many reads can look slow for reasons a plan change will not fix.

## Signal to cause

| Signal at the costliest node | Likely cause | Next check |
|---|---|---|
| Estimated and actual rows far apart | Stale or insufficient statistics, or correlated columns | `ANALYZE` the table, compare the estimate again |
| `Seq Scan` with `Rows Removed by Filter` large compared with rows returned | Missing or unusable index for the filter | Index decision reference |
| `Seq Scan` returning most rows | The query genuinely reads most of the table | Rewrite the query or reconsider the data model |
| `Nested Loop` with a large `loops` count on the inner side | Row estimate for the outer side too low | Fix estimates first; then consider an index on the inner join key |
| `Sort` or `Hash` reporting disk use | Work memory too small for this operation | Measure with a session-level `SET work_mem` before any global change |
| Index scan, yet still slow, with many heap fetches | Index not selective enough, or poor physical correlation | Compare with a sequential scan cost; consider a more selective or partial index |

## Report it

For each finding quote the node line, the estimated and actual rows, and its share of total time. Do not paste the whole plan into a report unless asked.
