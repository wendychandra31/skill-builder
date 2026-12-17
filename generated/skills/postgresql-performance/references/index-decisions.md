# Index decisions

Use in workflow step 4, before proposing, creating or dropping an index. Sources: PostgreSQL 19 documentation pages "CREATE INDEX", "Multicolumn Indexes", "Partial Indexes" and "The Cumulative Statistics System" (accessed 2026-12-17).

## Gate: evidence first

Write an index proposal only when all three hold:

1. A plan shows the node the index would replace (usually a sequential scan with a large `Rows Removed by Filter`, or a sort the index could provide).
2. The filter is selective: the query returns a small part of the table.
3. The write cost is acceptable: every insert, and every update of an indexed column, maintains the index. Check the table's write rate with `n_tup_ins`, `n_tup_upd` and `n_tup_del` in `pg_stat_user_tables`.

If any of these fails, the answer is "no index yet" plus what evidence is missing.

## Shape of the index

- **Single column B-tree:** equality and range filters, and `ORDER BY` on that column.
- **Multicolumn B-tree:** most efficient when the query constrains the leading (leftmost) columns. Put equality-filtered columns first, the range or sort column last. The docs advise using multicolumn indexes sparingly.
- **Partial index:** built over a subset defined by a conditional expression, for example `WHERE status = 'pending'`. Smaller and cheaper to maintain when queries always target that subset; the query's `WHERE` must imply the index predicate.
- **Expression index:** when the query filters on an expression such as `lower(email)`; the query must use the same expression.

## Creating it on production

1. Get the owner's approval and agree a time window.
2. Use `CREATE INDEX CONCURRENTLY <name> ON <table> (...)`. It builds without taking locks that block inserts, updates or deletes, but takes longer and cannot run inside a transaction block, so run it outside migration-tool transactions.
3. If the build fails, it leaves an invalid index behind. Remove it with `DROP INDEX CONCURRENTLY <name>` and retry, or rebuild it with `REINDEX INDEX CONCURRENTLY <name>`.
4. Re-run the measurement from workflow step 1.

Plain `CREATE INDEX` blocks writes to the table during the build; use it only on tables where that block is acceptable, and only after confirmation.

## Removing an index

- Evidence: `idx_scan = 0` in `pg_stat_user_indexes` over a period that covers every regular job (month-end, batch runs). Check when statistics were last reset before trusting a zero.
- Confirm that the index does not enforce a constraint (primary key, unique) before considering removal.
- Get the owner's approval, then use `DROP INDEX CONCURRENTLY <name>` to avoid blocking queries. Keep the `CREATE INDEX` statement in the change record so the drop can be reversed.
