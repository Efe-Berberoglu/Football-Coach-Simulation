# Football Coach Simulation

An original, fully offline football coach simulation for PC (as an installable web app) and Android (as a WebView APK). Inside the game it is called **Teknik Direktör**, Turkish for "head coach".

The world uses 11 real countries, but every club, league, cup, town, player and staff member in it is procedurally generated and fictional. There is no server, no runtime network access, no account system and no microtransactions; careers run locally across multiple seasons in English and Turkish.

![Career overview](screenshots/overview.png)

## Features

### Match engines
- **Detailed possession-chain engine (`src/engine/detailed.ts`):** Simulates zone-by-zone progression (left, centre, right across pitch thirds), midfield control, expected-goals (xG) shots, fouls, cards, penalties, corners, free kicks, offsides, fatigue, injuries, AI substitutions, 1–10 player ratings, and post-match "Why?" explanations.
- **Calibrated quick-sim (`src/engine/quick.ts`):** Dixon-Coles-style model for non-user fixtures and result-only play, refitted against the detailed engine (including bench depth).
- **Live 2D match viewer (`src/ui/screens/Live.tsx`, `src/ui/components/PitchCanvas.tsx`):** Animated 2D canvas pitch with ball and player dots, 200 TR/EN commentary templates across event types, ×1/×2/×4/instant speeds, key-moments or full playback, pause for substitutions and in-match tactical tweaks, plus post-match stats and the "Why?" panel.

### Career
- **Procedural world in real countries:** 11 countries (Türkiye, England, Spain, Italy, Germany, France, Portugal, Belgium, Greece, Saudi Arabia and the USA) with 16 leagues and 314 clubs. League sizes and promotion links follow each country's real structure; five countries have a second division and a domestic cup. Club, league and town names are generated from 11 country-specific name styles, with procedural crests, kit colours and player portraits. Any club in any league can be chosen at the start.
- **Difficulty:** Easy, Medium or Hard, chosen at the start. It changes asking prices and wages, how far below their level star players will join, how sensibly AI clubs buy, and how many offers you can make before talks end.
- **Competitions and rollover:** Double round-robin league schedules, tiebreakers, promotion/relegation, seeded domestic knockout cups with extra time and penalties, season awards, and annual rollover (ageing, development, retirements, regens, and contract expiries).
- **Player model:** 1–99 attributes grouped into six headline categories, weaker foot, skill stars, and computed special abilities, paired with hidden potential revealed through staff star-range reports.
- **Day-to-day flow and UI:** Answer-first inbox, configurable smart stops (`off` / `important` / `all`), mid-save tunable difficulty and pressure-system settings, dark/light themes, TR/EN localisation, responsive layout (360 px mobile to desktop), and `Space` to continue on PC.

### Transfers
- **Negotiations and contracts:** Market valuation and asking-price model, immediate club responses (accept, counter, or reject with stated reasons), fee instalments (up to four annual payments), sell-on shares, player interest meter, and multi-round contract talks (wage, years, squad role, goal bonus, and release clause).
- **Market and scouting:** Free agents, pre-contracts, incoming bids for your players, AI summer and winter transfer rounds respecting club budgets and needs, deadline-day digest, and single-player scouting reports.

### Finances and board
- **Club economy:** Weekly and monthly cashflow (player and staff wages, running costs, sponsorship, merchandise, monthly TV instalments, gate receipts, and league prize money), a transfer/wage budget rebalance slider with an enforced 70 % wage-to-revenue cap, and a 3-season financial forecast.
- **Board and jobs:** Club identities (selling, academy, ambitious, stable, fallen giant) setting weighted objectives, board confidence with per-reason totals, warning-before-sack rules, tunable board patience, and job offers to the user.

### Morale and youth
- **Morale and promises:** Reason-tracked morale (rolling playing time versus squad role, results, contract expiry, wage fairness, form, talks, and promises), player talks, playing-time promises with deadlines, and configurable transfer requests (`off` / `rare` / `realistic`).
- **Youth and fitness:** Yearly nation youth intakes with a 30-day staff preview, youth promotion/release screen, individual development curves, and tunable injury frequency and energy recovery settings.

### Tactics
- **Line-up and instructions:** 12 formations, tap-to-swap lineup editor with auto-pick, six 1–5 team sliders (mentality, pressing, tempo, width, directness, defensive line), tactical risk warnings, captain selection, and set-piece takers.

### Saves
- **Local persistence and portability:** IndexedDB save slots with automatic saving, gzip-compressed JSON export/import (`fflate`), and versioned save schema migration (currently schema v2).

### PWA and APK
- **Installable PWA:** Build-time service worker (`dist/sw.js` via `tools/pwa.ts`) with content-hashed cache-first precaching, verified offline in the browser.
- **Android APK:** Gradle-free WebView APK build (`tools/apk.ps1`) serving bundled assets locally with external network access blocked (builds and verifies a signed APK, tested on an Android 15 emulator).

## Architecture

Built with strict TypeScript, Vite, React 19, Tailwind CSS v4, Zustand (UI state only), Comlink, `idb`, `fflate`, Canvas 2D, and Vitest.

### Layers
- **`src/core/`** — Shared pure-data contracts (`types.ts`), module interfaces (`api.ts`), calendar math, and the deterministic PRNG (`rng.ts`).
- **`src/world/`** — Fictional name pools (`names.ts`), player/attribute generation (`players.ts`, `attributes.ts`), and procedural world setup (`generate.ts`).
- **`src/engine/`** — Position ratings, formations, roles, special abilities, team strength, line-up selection, quick-sim (`quick.ts`), and the detailed possession-chain engine (`detailed.ts`).
- **`src/career/`** — Daily advance loop, user commands, fixtures, tables, cups, rollover, transfers, valuation, finances, board, morale, development, youth, and inbox.
- **`src/save/`** — Gzip-compressed `GameState` serialisation, schema migration, and IndexedDB slot storage (`store.ts`).
- **`src/worker/`** — Web Worker entry (`game.worker.ts`), game controller (`game.ts`), live match session (`live.ts`), and view-model query modules.
- **`src/ui/`** — React shell, hash router, screens, reusable components, 2D pitch canvas, and `tr`/`en` i18n dictionaries.

Dependency direction flows inward: `ui` -> `worker` -> (`career`, `save`); `career` -> (`engine`, `world`, `core`); `engine` -> `core`; `world` -> (`core`, `engine/ratings`), with `world/generate.ts` reusing `career/season.ts`, `career/valuation.ts`, and `career/cup.ts` so season 1 and later seasons share one path. Nothing outside `ui` imports `ui`.

### Web Worker + Comlink split
`GameState` lives exclusively inside the Web Worker (`src/worker/game.worker.ts`), exposed to the UI through Comlink. The UI dispatches `Command` objects (`apply`), advances time (`advance`), or drives a live match (`openLive` / `stepLive`), and reads plain view models returned by worker queries. Full state—including hidden potential and personality—never crosses to the main thread.

### Deterministic seeded RNG
Simulation code never calls `Math.random()` or `Date`. It uses a serializable `sfc32` PRNG seeded via `cyrb128` (`src/core/rng.ts`):
- `GameState.rngState` is the master stream; each daily subsystem forks its own labelled child stream (`rng.fork('transfers')`, etc.) so changes in one system do not shift others.
- Every fixture is seeded independently from the world seed and fixture ID (`new Rng(\`${state.seed}:match:${fixtureId}\`)`), making results order-independent and live matches reproducible on reload.

```text
+-----------------------------------+
|  UI (React 19, Zustand, Canvas)   |
|  screens / components / i18n      |
+-----------------+-----------------+
                  | Comlink RPC (commands & view models)
                  v
+-----------------------------------+
|  Web Worker (src/worker/)         |
|  owns GameState, LiveMatch, views |
+--------+-----------------+--------+
         |                 |
         v                 v
+-----------------+  +--------------+
| Career (career) |  | Save (save)  |
| day loop, rules |  | idb + fflate |
+---+---------+---+  +--------------+
    |         |
    v         v
+--------+ +--------+
| Engine | | World  |
| detail | | names  |
| quick  | | gen    |
+----+---+ +---+----+
     |         |
     v         v
+-----------------------------------+
| Core (types, api, calendar, rng)  |
+-----------------------------------+
```

## Calibration

Match calibration runs in two fixed stages defined in `docs/CALIBRATION.md`:
1. The **detailed engine** is calibrated against recent top European league averages (scoring, result distribution, timing, shots, xG, cards, set pieces, injuries, upsets, league table spread, and anti-exploit tactical caps).
2. The **quick-sim engine** (Dixon-Coles style) is fitted and verified against the detailed engine so simulated and watched matches produce matching distributions.

Run the calibration suite (60 seasons / 22,800 simulated fixtures per engine across generated worlds, plus agreement and anti-exploit checks) with:

```bash
npm run calibrate
```

### Summary of calibration targets (`docs/CALIBRATION.md`)

| Metric (per match unless noted) | Target | Tolerance |
| --- | --- | --- |
| Goals | 2.75 | ±0.10 (2.5–3.1 band across leagues) |
| Home win / draw / away win | 45 / 26 / 29 % | ±2.5 pp each |
| 0-0 / 1-1 / 1-0+0-1 share | 6–8 % / 11–13 % / 15–18 % | within band |
| Goal timing (15-min blocks) | 13.7 / 15.1 / 16.2 / 17.7 / 17.2 / 20.2 % | ±2 pp each; ≥55 % after half-time |
| Shots / on target per team | 12.5 / 4.3 | ±1.0 / ±0.4 |
| Goals per shot / non-penalty xG per shot | ≈11 % / 0.10–0.11 | ±1.5 pp / within band |
| Penalties | 0.25–0.30 (xG 0.78) | within band |
| Yellow / red cards (both teams) | 4.0–4.8 / 0.10–0.20 | within band |
| Corners (both teams) / set-piece goal share | 10 (~3.4 % scored) / ≈20 % (excl. pens) | ±1.0 / ±5 pp |
| Substitutions / injuries per team | ≈4 (max 5) / ≈0.45 | ±0.5 / ±0.1 |
| Upsets (strong xG 2.2 vs weak 0.8) | strong loses ≈11 %, draws ≈20 % | ±3 pp |
| Top-tier league table (38 games) | champion ≈84–95 pts, bottom ≈20–30 pts | across 200 seasons |

**Quick-sim vs detailed engine CI gates:** mean goals within ±0.03, H/D/A within ±1.5 pp, score grid (up to 5-5) KL divergence < 0.01, and per-team points per game within ±0.05.

**Anti-exploit caps:** total tactical swing is bounded around ±10–15 % xG, and any tactic exceeding the default by more than 0.10 points per game fails calibration.

## Running it

### Web / PC

```bash
npm install
npm run dev      # Start local Vite dev server
npm test         # Run unit tests (excludes tests/calibration and tests/soak)
npm run ci       # Run typecheck, unit tests, build, calibration, and 30-season soak
npm run build    # Build production bundle and PWA service worker (dist/sw.js)
```

### Android APK

Building the Android APK requires a local installation of Android SDK build-tools 36, Android platform 36, and JDK 17 under `%USERPROFILE%\AndroidAraclari`:

```powershell
powershell tools/apk.ps1
```

This builds the web bundle, packages it into a signed WebView APK (`android/TeknikDirektor.apk`) without Gradle, and verifies the signature.

## Screenshots

Desktop, current version. All clubs, players and names are generated.

| Choosing a club | Squad |
|---|---|
| <img src="screenshots/choose-club.png" alt="Club selection with difficulty, nation and league filters" width="400"> | <img src="screenshots/squad.png" alt="Squad screen with generated players and portraits" width="400"> |

Android APK on an Android 15 emulator, taken from an earlier build before the real-country world and the new theme were added:

| Home | Live match | Match report | Club |
|---|---|---|---|
| <img src="docs/screenshots/android-home.png" alt="Home screen" width="200"> | <img src="docs/screenshots/android-live-match.png" alt="Live 2D match" width="200"> | <img src="docs/screenshots/android-match-report.png" alt="Match report" width="200"> | <img src="docs/screenshots/android-club.png" alt="Club screen" width="200"> |

## Originality

Teknik Direktör is an original project. Apart from the names of the 11 countries, it uses no real-world clubs, players, coaches, leagues, competitions, data, or any other game's names, branded features, or assets.

## AI assistance

This project was built with AI coding assistants, mainly Claude Code, with Gemini for some research, artwork code and first drafts.

## Licence

All rights reserved. The source is public so it can be read and reviewed, but no licence is granted: you may not use, copy, modify or redistribute it without the author's written permission. GitHub's Terms of Service still allow viewing and forking on GitHub itself.
