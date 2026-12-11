# Decisions

| # | Date | Decision | Why |
|---|---|---|---|
| D1 | 2026-12-11 | Effects + network in one package | Shared engine; the effect→request link is the core value |
| D2 | 2026-12-11 | Repo private until launch (Phase 8.5) | Owner choice |
| D3 | 2026-12-11 | Every feature/fix = own PR, squash-merge when CI green | Full record of changes |
| D4 | 2026-12-11 | Build on bippy for React internals | Maintained, MIT, used by react-scan/react-grab |
| D5 | 2026-12-11 | pnpm workspaces, tsdown, Vitest, Playwright, Biome | Small, standard toolchain |
| D6 | 2026-12-11 | TypeScript 6 for tooling, tsdown for builds | TS 7 has no compiler API yet; tsup d.ts build breaks on it |
