# Architecture

## Stack
- TypeScript (strict)
- Vite
- React 19
- Tailwind CSS v4
- Zustand: UI state only
- Comlink: worker RPC
- idb: IndexedDB saves
- fflate: save compression
- Vitest
- Canvas 2D for the match viewer
- No server and no network at runtime: the game is fully offline

Targets:
- PC: installable PWA in Edge/Chrome, so it opens in its own window and works offline. A desktop wrapper can come later.
- Android: WebView APK. Reuse the PC's existing Müzik APK pipeline, and serve the APK on the LAN the same way.

## Layers
```
src/
  core/      types.ts (contracts), api.ts (module interfaces), rng.ts, calendar.ts, ids.ts, money.ts
  world/     generate.ts, names/ (fictional name pools), clubs.ts, players.ts, staff.ts
  engine/    ratings.ts, formations.ts, roles.ts, strength.ts, quick.ts, detailed/ (possession-chain engine), commentary.ts, explain.ts
  career/    season.ts, fixtures.ts, table.ts, cup.ts, advance.ts, transfers/ (valuation, negotiation, ai, loans, contracts),
             finance.ts, board.ts, youth.ts, development.ts, training.ts, morale.ts, injuries.ts, scouting.ts, awards.ts, news.ts, rollover.ts
  save/      store.ts (IndexedDB + export/import), migrate.ts
  worker/    game.worker.ts (owns GameState, exposes commands + queries via Comlink), queries.ts
  ui/        app/ (shell, routing, theme), screens/, components/, matchview/ (canvas), i18n/ (tr.json, en.json, index.ts)
tests/       core, engine, calibration, world, career, soak (multi-season)
docs/        GDD.md, ARCHITECTURE.md, TASKS.md, CALIBRATION.md, DECISIONS.md, briefs/
```

Dependency direction:
- `ui` → `worker` → (`career`, `save`).
- `career` → (`engine`, `world`, `core`).
- `engine` → `core`.
- `world` → (`core`, `engine/ratings`).
- Nothing imports `ui` except `ui`.

## Data flow
1. The UI sends a `Command` to the worker (`apply`), or asks it to `advance`.
2. The worker mutates the `GameState` in place, then returns small results (`CommandResult`, `AdvanceResult`).
3. The UI reads through query functions (`getSquad`, `getTable`, `getInbox`, `getPlayer`, `getFixtures`...). Queries return plain view models, never the whole state.
4. For the user's match:
   - The worker builds `MatchContext`, starts a `LiveMatch`, and streams events to the match screen. The user can pause and apply substitutions and tactics.
   - On full time, the worker calls `Career.recordUserMatch`.
5. Autosave runs after each matchday and at the season end. Saves are a compressed JSON snapshot in IndexedDB; export and import use the same format.

## Determinism
- `GameState.rngState` is the master stream for day-to-day systems. Each system forks it with a stable label, e.g. `rng.fork('transfers')`.
- Matches use their own seed: `new Rng(\`${state.seed}:match:${fixtureId}\`)`.
  - Results don't depend on the order fixtures are simulated in.
  - They can run in parallel workers.
  - They can be replayed exactly for "what if" runs.
- Don't use `Date` or `Math.random` in the simulation. Use integer attributes and stable sorts.

## Performance budgets
- Full season of every league (quick-sim, ~2,000 fixtures plus daily systems): under 5 s on PC, under 20 s on a mid-range phone. Run it in the worker with progress events.
- One detailed match: under 50 ms. Quick-sim: under 0.3 ms per fixture.
- Save size: under 4 MB compressed after 10 seasons (3 MB before the 314-club world of M4.1). Prune old event logs and keep per-season summaries.

## World scale (MVP)
- 1 fully playable nation: 2 divisions of 18–20 clubs and a domestic cup.
- 4–5 secondary nations with 1 division each, playable or quick-sim only.
- A continental cup for the top clubs.
- About 3,000–3,500 players including youth and free agents.
- Every name is generated from fictional syllable pools per nation style.
