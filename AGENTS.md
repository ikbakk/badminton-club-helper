# Agent entrypoint

## Project and phase

Courtside is a public product for badminton clubs. Sessions can use one or more courts from a shared READY player pool. PB NEWBIE is one existing club. The public entry flow is described in docs/public-product-entry.md. Preserve algorithm semantics during real-session validation.

## Architecture and authority

- SvelteKit/Svelte 5 UI → trusted server/data operations → pure `src/lib/domain/` logic → Postgres as state/atomicity authority.
- Public viewers need no account and are read-only. Authenticated `CLUB_ADMIN` is the only write authority.
- See `docs/architecture.md` for trusted boundaries; migrations are immutable history, not a place for cosmetic renames.

## Invariants

- Session court count is fixed when a session starts; any READY player can be assigned to any free court. A match uses doubles and normally two sets; an admin may choose a deciding third set after a 1–1 result or end the match tied. Substitutions happen between sets.
- Algorithm 1 selects four READY players; Algorithm 2 pairs only those four.
- Recommendations are advisory. Actual persisted match/set lineups—especially `set_players`—are authoritative.
- Fees are set at session close. No Session Operator PIN/lease or separate Finance Admin authority.
- Do not tune either algorithm or its constants during live validation.

## Where to look

- Folder-by-folder map and request flows: `docs/codebase-map.md`

- Product/design: `PRODUCT.md`, `DESIGN.md`
- Domain: `src/lib/domain/`; live orchestration: `src/lib/features/live/`
- Trusted persistence/server endpoints: `src/lib/server/`, `src/routes/api/`, and `supabase/migrations/`
- Current behavior docs: `docs/architecture.md`, `docs/session-domain.md`, both algorithm docs, `docs/finance.md`, and `docs/real-session-validation.md`

## Workflow

- `npm run dev` · `npm run check` · `npm run test:unit -- --run` · `npm run test:e2e` · `npm run build`
- Run `npm run verify` before handoff. E2E needs Playwright browsers installed once (`npx playwright install chromium`).
- Remote DB checks (`npx supabase migration list --linked`, `npx supabase db lint --linked`) require credentials and project linkage. Never commit secrets or expose `SUPABASE_SERVICE_ROLE_KEY` to the client.
- Preserve transaction boundaries and authorization tests. Make migrations only for actual schema changes; never rewrite applied history.

## Work Agent staging and preview

- Before a task that touches Supabase or Vercel, read `docs/work-agent-readiness.md` and `docs/staging-preview.md`.
- Use only the dedicated staging project for task verification. Never silently substitute the existing project or production credentials.
- Remote writes require explicit opt-in and exact staging target validation. Keep service-role keys server-only and out of chat, logs and Git.
- Apply migrations serially and preserve their checked-in history. If the available tool cannot preserve migration versions, record that limitation instead of claiming CLI replay parity.
- For each task, run checks, apply only reviewed staging changes, and merge the reviewed task PR to `main` to trigger the `rallymatch` Vercel project, which the user reports is configured to deploy `main` as Preview. Verify the actual Preview URL and record the commit, migration evidence and test results in the tracker/PR when the Vercel plan permits access. If the Pro subscription gate blocks deployment or access, record the blocker and do not claim Preview verification. Production promotion is separate and always requires explicit authorization.
- If Vercel, Auth or secret setup blocks the preview, finish independent local work and record the precise blocker and required secure setup step.
