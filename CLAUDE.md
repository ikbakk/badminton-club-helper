# CLAUDE.md

## Working rules

- Search for existing code before writing new code, and reuse it.
- Keep changes small. Do not touch unrelated code.
- No new dependency and no large refactor without owner approval.
- Before finishing, run the project's lint, type check, tests and build that exist (see `AGENTS.md` for the `npm run` commands, including `npm run verify`). Report any failures with their output.
- Open a pull request. Never merge or deploy.
