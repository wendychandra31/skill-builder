# Diagnostic queries

Read-only SQL for workflow steps 1 and 4. Run with a role that can read the statistics views; none of these change data. Column names are as documented for PostgreSQL 19 (accessed 2026-12-17); on older servers, check the view's columns with `\d <view>` before relying on a name.

## Most expensive statements (needs pg_stat_statements)

`pg_stat_statements` must be listed in `shared_preload_libraries` in `postgresql.conf`, which needs a server restart, and the extension created in the database. Ask before proposing that change on production.

```sql
SELECT queryid,
       calls,
       round(total_exec_time::numeric, 1) AS total_ms,
       round(mean_exec_time::numeric, 2)  AS mean_ms,
       rows,
       left(query, 120)                   AS query_start
FROM pg_stat_statements
ORDER BY total_exec_time DESC
LIMIT 20;
```

Sort by `total_exec_time` to find what costs the most overall, and by `mean_exec_time` to find what is slow per call. Query text can contain literal values: redact before sharing.

## Tables read by sequential scans

```sql
SELECT relname, seq_scan, idx_scan, n_live_tup, n_dead_tup,
       last_autovacuum, last_autoanalyze
FROM pg_stat_user_tables
ORDER BY seq_scan DESC
LIMIT 20;
```

A large table with a high `seq_scan` count is a candidate for plan analysis, not automatically for an index.

## Indexes that are never used

```sql
SELECT s.relname AS table_name, s.indexrelname AS index_name, s.idx_scan,
       pg_size_pretty(pg_relation_size(s.indexrelid)) AS index_size
FROM pg_stat_user_indexes s
ORDER BY s.idx_scan ASC, pg_relation_size(s.indexrelid) DESC
LIMIT 20;
```

Treat a zero as evidence only if the statistics have been collecting over a period that covers all regular jobs.

## Write rate of a table

```sql
SELECT relname, n_tup_ins, n_tup_upd, n_tup_del, n_tup_hot_upd
FROM pg_stat_user_tables
WHERE relname = '<table>';
```

Use it to weigh the maintenance cost of a proposed index.

## Server version

```sql
SELECT version();
```
