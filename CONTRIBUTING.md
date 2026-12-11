# Contributing

- One feature or fix per pull request. Branch names: `feat/…`, `fix/…`, `chore/…`, `docs/…`.
- PR titles follow conventional commits (`feat(engine): …`). PRs are squash-merged once CI is green.
- Run before pushing: `pnpm lint && pnpm typecheck && pnpm build && pnpm test`.
- Changes to the published `effect-scan` package need a changeset: `pnpm changeset`.
- New detection rules need a page in `apps/playground` and a test proving the rule fires there and stays silent on `Clean`.
