# Codebase map

Read this before exploring. It names where each concern lives so you can open files directly instead of searching. For rules and invariants, read [AGENTS.md](../AGENTS.md) first.

## Request flows

- **Live action (check-in, start match, substitution):** `routes/clubs/[clubId]/live/+page.svelte` → `features/live/live-controller.svelte.ts` → `data/live/*` → Supabase RPC (`supabase/migrations/`).
- **Set completion (Algorithm 2 rating):** `data/live/ratings.ts` → `routes/api/live/complete-set/+server.ts` → `server/algorithm2-rating.ts` → `domain/rating/` → RPC `commit_algorithm_2_completed_set`.
- **Public read views:** `routes/clubs/[clubId]/+layout.server.ts` → `server/public-data.ts`.
- **Demo club:** `features/demo/` (browser storage stands in for Supabase; club id `demo`).

## Folders

| Path                             | What it holds                                                                                                                                                                                                        |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/domain/`                | Pure logic, no I/O. `rotation/` = Algorithm 1, `rating/` = Algorithm 2, `finance/`, `session-evaluation.ts`, `types.ts`.                                                                                             |
| `src/lib/data/`                  | Browser data access. `live/` split by concern (see below); `dashboard.ts` club/roster/history/fund reads; `club-settings.ts`; `navigation-queries.ts`; `query-client.ts`.                                            |
| `src/lib/data/live/`             | `types` shapes and query key, `read` snapshot loading, `attendance` check-in/status, `matches` match lifecycle, `session` close/reopen, `ratings` rating commits, `finance` kok and fees, `realtime`/`rpc` plumbing. |
| `src/lib/features/live/`         | `LiveController`: client orchestration, pending state, recommendations.                                                                                                                                              |
| `src/lib/features/demo/`         | Local demo state and command emulation.                                                                                                                                                                              |
| `src/lib/server/`                | Trusted server code: admin checks, rating commits, evaluation, public read models.                                                                                                                                   |
| `src/lib/components/`            | `live/` match and court UI, `ui/` shell and shared controls, `landing/` marketing preview.                                                                                                                           |
| `src/lib/test-fixtures/`         | Shared fixtures for unit and e2e tests.                                                                                                                                                                              |
| `src/routes/api/`                | Trusted POST endpoints for rating commits and evaluation.                                                                                                                                                            |
| `src/routes/clubs/[clubId]/`     | Real pages: live, players, history, fund, settings, session-close.                                                                                                                                                   |
| `src/routes/*` (other top-level) | Mostly redirects to `/start`, plus `/demo`.                                                                                                                                                                          |
| `supabase/migrations/`           | Immutable schema history. Never edit applied migrations.                                                                                                                                                             |
| `supabase/tests/`                | SQL checks run by CI with `psql`.                                                                                                                                                                                    |
| `scripts/`                       | Offline and staging session simulation.                                                                                                                                                                              |
| `tests/`                         | Playwright e2e specs (`*.e2e.ts`). Unit tests are `*.spec.ts` next to their code.                                                                                                                                    |
| `docs/`                          | Behavior docs. Start with `architecture.md`, `session-domain.md`, then the algorithm docs. `superpowers/` holds historical plans and specs.                                                                          |

## Conventions

- Pure logic goes in `domain/`. Anything that calls Supabase or `fetch` does not.
- Import the live data layer from `$lib/data/live`; the folder's `index.ts` re-exports it.
- Demo branches check the id prefix or club id; keep demo and real paths behaviorally aligned.
- Algorithm constants are frozen during live validation. See the algorithm docs before touching them.
