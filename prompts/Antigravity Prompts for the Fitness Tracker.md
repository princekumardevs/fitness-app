# Google Antigravity: Prompts to Build the Fitness Tracker

Use these with the PRD saved as `docs/PRD.md` in your repo. Work one milestone at a time and review each plan before approving.

## Before you start

1. Create an empty project folder, run `git init`, add the PRD as `docs/PRD.md`, and make a first commit. Commit before every agent run so you always have an undo path.
2. Open the folder in Antigravity. You can also run `antigravity .` from the folder in a terminal.
3. For the first sessions, use the agent-assisted setup so you stay in the loop. Keep the terminal policy on Auto or Off until you trust it, and review the plan the agent proposes before approving it.
4. Give the agent one milestone per task. Do not mix unrelated features in one prompt.
5. Antigravity is in public preview, so menu names may change. Check labels in the app.

## Prompt 0: master prompt (paste this first)

```
You are building a personal fitness tracker web app for a single user. Read docs/PRD.md fully before doing anything. It is the source of truth for scope, stack, data model, business rules and milestones.

Working rules:
- Work on ONE milestone at a time. Start with M0 only. After finishing, stop and wait for me to say "next".
- For each milestone, first produce an implementation plan and wait for my approval before writing code.
- Use test-driven development. For all logic in packages/shared (progression, weekly volume, weight average and rate, date helpers), write failing tests first, then implement.
- Use exactly the stack in the PRD: React + Vite + TypeScript PWA, Node + Express + TypeScript, MongoDB Atlas via Mongoose, Vitest, Supertest, Playwright. Do not add other major dependencies without asking.
- Use Conventional Commits with small commits, one branch per milestone. Never commit secrets. Provide .env.example.
- Mobile-first, dark mode by default, large tap targets, one-hand use.
- At the end of each milestone: run lint, typecheck and all tests and show me the output; summarize what changed; list anything you were unsure about; and tell me how to run and manually verify it.
- If the PRD is ambiguous, or you need to deviate from it, ask me first.

Start now with Milestone M0 (scaffold). Produce the plan first.
```

## Prompt M0: scaffold

```
Milestone M0 from docs/PRD.md. Create the npm-workspaces monorepo: apps/web (React + Vite + TypeScript + Tailwind, PWA-ready), apps/api (Express + TypeScript), packages/shared (pure TypeScript). Add ESLint, Prettier, Husky with commitlint (Conventional Commits), and Vitest in every package. Add a GET /api/v1/health endpoint with a Supertest test, a hello page in the web app, a root README with run instructions, and .env.example. Done when: npm run dev starts both apps, and npm test, npm run lint and npm run typecheck all pass.
```

## Prompt M1: data and plan

```
Milestone M1 from docs/PRD.md. Implement the Mongoose models in section 7. Write an idempotent seed script that loads the exercises and the D1-D7 plan from section 5 exactly. Add GET /api/v1/plan and PUT /api/v1/plan/:key, and single-user passcode login that sets an httpOnly JWT cookie, with rate limiting and zod validation. Tests first using mongodb-memory-server. Done when: seeding twice creates no duplicates, auth-protected routes reject unauthenticated calls, and all tests pass.
```

## Prompt M2: session logging

```
Milestone M2 from docs/PRD.md. Build the Today screen (maps Monday-Saturday to D1-D6, Sunday to rest, with a manual override) and the session logger. Each exercise card shows last session's sets, set rows with a load stepper (plus and minus 2.5), a reps number pad and RIR chips 0, 1, 2, 3+, and a rest timer that starts after each set. Implement the sessions and sets endpoints with tests. Done when: I can start D1, log sets for every exercise, finish the session, and see it in history. Add one Playwright test for this flow.
```

## Prompt M3: daily log and weight

```
Milestone M3 from docs/PRD.md. In packages/shared, write tests first, then implement: movingAverage7 (needs at least 4 entries in the window) and weeklyRate (average minus the average from 7 days earlier), plus the gaining-fast and stalled flags from section 6. Build the daily log form (weight, steps, sleep, calories, protein), PUT /daily/:date, GET /daily, GET /insights/weight, and a chart showing daily points, the 7-day average line, and the weekly rate. Done when: the tests cover missing days, a single entry, and a window with fewer than 4 entries.
```

## Prompt M4: offline PWA

```
Milestone M4 from docs/PRD.md. Make the app installable and offline-first. Add a service worker for the app shell, a Dexie queue for all writes with clientId, an idempotent POST /sync endpoint, and last-write-wins by updatedAt. Show a small sync status indicator. Done when: a Playwright test logs a full session with the network off, goes online, and the data appears on the server exactly once.
```

## Prompt M5: progression engine

```
Milestone M5 from docs/PRD.md. In packages/shared, write a suggestNext(history, planItem) function that follows the double progression rules in section 6, including the 15 kg dumbbell cap, the 2.5 kg increments, the 5.6 kg pair, and bodyweight exercises. It returns a suggested load, target reps and a reason string. Write a table of test cases first covering: all sets at top of range, one set short, RIR above 2, the 15 kg cap, bodyweight, and no history. Then show the suggestion and reason on each exercise card. Done when: all cases pass.
```

## Prompt M6 and M7: volume, charts, PRs, deload

```
Milestones M6 and M7 from docs/PRD.md, one at a time with a plan for each. M6: a shared weeklyVolume function (hard sets per primary muscle, Monday-Sunday, warm-ups and RIR above 2 excluded) with tests first, an insights endpoint, and a screen with bars against editable target bands. M7: charts for weighted pull-up, incline press and split squat, PR detection (best reps at each load), and the deload suggestion rule from section 6, each with tests first.
```

## Prompt M8: Gemini quick log

```
Milestone M8 from docs/PRD.md. Add POST /api/v1/log/parse. The server calls the Gemini API (key in GEMINI_API_KEY, never exposed to the client) with a prompt that returns strict JSON: exercise slug, load, reps, RIR for each set. Validate with zod, map to known exercises, and show the parsed sets for confirmation before saving. Never send photos. Tests must mock the Gemini call and cover bad JSON, an unknown exercise and an empty input. Done when: typing 'incline 15kg 15, 14, 12 RIR 1' produces three confirmed sets.
```

## Prompt M9: extras

```
Milestone M9 from docs/PRD.md. Add the muscle-up skill tracker (chest-to-bar reps, dips, false grip hang seconds, phase), measurements, progress photos stored locally or in object storage (never sent to Gemini), and full JSON and CSV export. Plan first, then build one feature at a time with tests.
```

## If the agent goes wrong

- Reject the plan and tell it exactly what to change. Do not approve a plan you do not understand.
- If it starts adding features outside the milestone, reply: "Stop. Only milestone X from docs/PRD.md. Revert anything else."
- If a test fails and the agent edits the test to pass, tell it to fix the code, not the test.
- Commit after every milestone so you can roll back.
