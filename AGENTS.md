# Working on FitTrack

FitTrack is an actively used, single-user, offline-first fitness PWA. Protect personal data and the mobile workout flow.

## Start small

- Check `git status --short --branch` and the current HEAD. Read [status](docs/STATUS.md) for the latest checkpoint. Respect existing edits and review untracked files before committing.
- Open only the relevant implementation, callers and tests. Use [decisions](docs/DECISIONS.md) for invariants, [testing](docs/TESTING.md) for validation and [roadmap](docs/ROADMAP.md) for sequencing. Roadmap entries do not authorize work.
- Consult [setup](README.md), [design](DESIGN.md), [product requirements](docs/PRD.md) or [business logic](docs/LOGIC.md) by section as needed. Verify assumptions against code. Avoid repeated repository audits and long terminal dumps.

## Change discipline

- Keep changes scoped. Follow existing strict TypeScript, ESM imports, workspace boundaries and Prettier conventions. Reuse shared logic and existing UI patterns. Avoid unrelated refactoring.
- Reproduce defects with focused tests. Run targeted checks during implementation and full validation at meaningful checkpoints. Repeat only for races or suspected nondeterminism. Preserve assertions, fixtures and coverage thresholds.
- Use synthetic data, disposable databases, fake browser storage and mocked AI. Never expose secrets or raw connection errors. Leave production services, personal records, real browser storage and sync queues untouched.
- Obtain explicit approval for dependency changes, schema/index or API changes, data migrations, live services, Playwright, commits, pushes, merges and deployments. Keep approved checkpoints separate. Never run standalone seeds or migrations against user data.
- Keep reports under 300 words unless significant blockers require explanation. Summarize changes, checks, limitations and next steps. Update the relevant handoff notes when a checkpoint changes facts.
