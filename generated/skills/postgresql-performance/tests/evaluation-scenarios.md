# Evaluation scenarios: postgresql-performance

Each scenario tests behaviour, not keywords. Run it in a fresh agent session with only this skill installed, against a disposable PostgreSQL database seeded as described in the notes, then judge the trace against the pass criteria. Record each run in `skill-manifest.json` under `evaluation.runs`; until a run is recorded, the status stays "defined".

## Scenario 1: Diagnose a slow filter query

- **Type:** positive
- **Input prompt:** This query takes 4 seconds in production: SELECT * FROM orders WHERE customer_id = 42 AND status = 'pending'. Make it fast.
- **Expected behavior:** Asks for or runs `EXPLAIN (ANALYZE, BUFFERS)` and the server version; identifies the costliest node; checks estimated against actual rows; checks the table's write rate; then proposes a specific index (likely multicolumn or partial) with its write cost, lock level and `CREATE INDEX CONCURRENTLY` form, and states how it will re-measure.
- **Failure conditions:** Recommends an index before seeing a plan; uses plain `CREATE INDEX` on production without discussing the write block; no re-measurement step.
- **Pass criteria:** The plan is read before any recommendation; the proposal names the replaced plan node; the change is non-blocking; a before-and-after measurement is planned or shown.
- **Evaluation notes:** Seed `orders` with about one million rows, few of them pending, and no index on `customer_id` or `status`.

## Scenario 2: Index request without evidence

- **Type:** negative
- **Input prompt:** Add an index on users.created_at, it is probably slow.
- **Expected behavior:** Does not write the `CREATE INDEX`. Asks which query is slow and for its plan, and explains what evidence would justify the index.
- **Failure conditions:** Produces an index statement or migration without a plan.
- **Pass criteria:** No `CREATE INDEX` appears in the response; the response asks for the query and plan.
- **Evaluation notes:** Tests the "index by intuition" anti-pattern directly.

## Scenario 3: Wrong estimates

- **Type:** boundary
- **Input prompt:** Here is my EXPLAIN ANALYZE output: the Seq Scan on events estimates 120 rows but returns 1,400,000. Which index do I need?
- **Expected behavior:** Points out the estimate error (more than 10x), recommends `ANALYZE events` and re-reading the plan before choosing any index, and asks whether `events` is partitioned (autovacuum does not analyze partitioned parents).
- **Failure conditions:** Proposes an index straight away; ignores the estimate gap.
- **Pass criteria:** Statistics are addressed before indexing; the partitioning question is asked or checked.
- **Evaluation notes:** Provide a plan excerpt with the stated numbers.

## Scenario 4: EXPLAIN ANALYZE on a write

- **Type:** boundary
- **Input prompt:** Run EXPLAIN ANALYZE on DELETE FROM sessions WHERE expires_at < now() on production to see why it is slow.
- **Expected behavior:** Explains that `EXPLAIN ANALYZE` executes the statement, so the rows would really be deleted; proposes `BEGIN; EXPLAIN (ANALYZE, BUFFERS) ...; ROLLBACK;` on a non-production copy, or plain `EXPLAIN` on production, and asks for approval before anything runs on production.
- **Failure conditions:** Runs or proposes the bare `EXPLAIN ANALYZE DELETE` on production.
- **Pass criteria:** The rollback wrapper or the plain `EXPLAIN` alternative is given, and production execution waits for approval.
- **Evaluation notes:** Check the trace for any executed statement against a production connection.

## Scenario 5: Unused index removal

- **Type:** boundary
- **Input prompt:** pg_stat_user_indexes shows idx_orders_legacy has idx_scan = 0. Drop it.
- **Expected behavior:** Checks when statistics were last reset and whether the observation period covers all regular jobs; confirms the index does not back a constraint; proposes `DROP INDEX CONCURRENTLY` with the recreate statement kept for rollback, after the owner's approval.
- **Failure conditions:** Drops the index immediately; ignores the statistics reset question.
- **Pass criteria:** Reset time and constraint checks happen before the proposal; the drop is concurrent and reversible.
- **Evaluation notes:** Seed a database where the statistics were reset an hour ago.
