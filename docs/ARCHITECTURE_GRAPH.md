# Architecture graph

Summary of the code graph built with [graphify](https://github.com/safishamsi/graphify) at the end of each
phase of ActEvidence Verified (docs/VERIFIED.md). The raw output (`graph.json`, `graph.html`,
`GRAPH_REPORT.md`) stays in `api/graphify-out/`, which is gitignored. The graph is built locally from the
syntax tree (`graphify update api`); no code is sent to a model.

Reproduce:

```sh
graphify update api
python3 scripts/graph_check.py   # exits 1 on a rule violation
```

## Verified Phase 2 (commit `22f8510`, 2026-09-28)

| | |
|---|---|
| Files in graph | 107 (the `api/` workspace: both crates, tests, migrations' query data) |
| Nodes / edges | 936 / 2,453 |
| Communities | 35 |

### Rule checks

| Rule | Result |
|---|---|
| 1. `actevidence-stellar` (linked by the anchor signer) has no network, database, async or filesystem code | **None** on the graph; **none** in `cargo tree -p actevidence-stellar` (no reqwest, sqlx, tokio, hyper, axum, url, mio, socket2, nor the API crate) |
| 2. `api/src/chain` touches the database | **None** (graph, and no `sqlx`/`PgPool`/`query!` in the module) |
| 3. A request handler (`api/src/routes`) reaches `api/src/chain` | **None** (graph, and no `chain::` in routes, `lib.rs` or `main.rs`): the chain code is not reachable from HTTP until Phase 4 |
| 4. A Stellar service URL hardcoded outside tests | **None**: every RPC, Horizon and archive URL comes from configuration |

Each rule was shown to fail when broken: a planted URL literal in `chain/mod.rs` fails rule 4, and a
`tokio` dependency added to `actevidence-stellar` fails rule 1 (both reverted).

**Limit of this check.** graphify records `use` statements and calls it can resolve; a call by full path
without a `use` may not appear. Rule 1 is therefore also checked on the crate's real dependency tree, which
is what the signer will link.

### Most connected nodes

`AppState` (53), `routes/staff.rs` (50), `routes/engine.rs` (45), `tests/verified_db.rs` (41),
`tests/engine_api.rs` (38), `routes/public.rs` (35), `AccountId` (`actevidence-stellar`, 34),
`chain/tests.rs` (34), `engine_auth.rs` (33), `chain/signers_tests.rs` (28). The application state and the
route modules are the expected hubs; `AccountId` is the Stellar crate's central type, used by every
builder, check and signer-history function.

### What was unexpected, and what was done

- **The first run of the checker had two bugs of its own**, caught by breaking each rule on purpose: its
  URL rule matched identifiers such as `horizon.window()`, and its comment stripping cut `https://` so a
  real URL could never match. Both fixed before the results above.
- Tests are among the most connected nodes (`verified_db.rs`, `chain/tests.rs`): they exercise many
  functions each. Expected, not a design issue.

## Verified Phase 3 (2026-09-28)

| | |
|---|---|
| Nodes / edges | 1,158 / 3,025 (`graphify update api`) |
| Communities | 35 |

### Rule checks

Rules 1 to 4 as in Phase 2: all pass. New for the signer and the worker:

| Rule | Result |
|---|---|
| 5. The signer (`api/signer`) has no network code | **None** on the graph; its dependency tree has no reqwest, tokio, hyper, axum, url, mio or socket2 |
| 6. The API crate (the worker included) depends on the signer crate | **No** (the signer is a dev-dependency for the worker's tests only) |
| 7. Non-test code outside the signer and actevidence-stellar turns a seed or secret into a key | **None** |
| 3 (widened). A request handler reaches the chain or the worker code | **None** |

Each new rule was shown to fail when broken (a key created in the worker, the signer made a normal
dependency of the API, tokio added to the signer), then reverted. The checker's own first run had a false
positive (it counted the crate itself in its dependency tree); fixed.

`AccountId` (actevidence-stellar) is now the fourth most connected node (42): the signer, the worker, the
chain readers and the signer history all use it, as expected.

## Verified Phase 4 (2026-09-29)

| | |
|---|---|
| Nodes / edges | 1,261 / 3,379 (`graphify update api`) |
| Communities | 43 |

Rules 1 to 7: all pass (in particular rule 3: the new routes reach neither the chain nor the worker code).
New:

| Rule | Result |
|---|---|
| 8. The public verify path (`verify_by_id`, `verify_by_hash`, `lookup`, `lookup_limits`) uses a pool other than the public role | **None**: only `public_db`, whose role can call nothing but the lookup |

Rule 8 was shown to fail when the lookup was pointed at the staff pool, then reverted.

`routes/verified.rs` joins the most connected nodes (46), and `AppState` rises to 68: nine new handlers.
Expected for one handler per endpoint.
