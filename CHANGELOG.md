# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### M0 — Foundation
- Scaffolded the TypeScript, Vite, React 19, Tailwind CSS v4, Vitest, Comlink, `idb`, `fflate`, and Zustand project with strict compiler settings and build/test/soak/calibration scripts.
- Added core domain contracts, module interfaces, calendar utilities, deterministic `sfc32` PRNG (`src/core/`), and core unit tests.
- Built Turkish and English (`tr`/`en`) i18n infrastructure with number, money, and date formatting plus automated missing-key checks.

### M1 — Playable season (vertical slice)
- Implemented position-weighted ratings, 12 formations, tactical roles, six fictional name styles, and the deterministic procedural world generator (nations, divisions, domestic cups, clubs, badges, squads, staff, and free agents).
- Added the Dixon-Coles quick-sim engine, double round-robin fixtures, league tables with tiebreakers, seeded knockout cups, daily advance loop, and multi-season rollover.
- Added the Comlink Web Worker API, gzip-compressed IndexedDB save slots with export/import, and the responsive v1 UI playable through full seasons on desktop (1280 px) and mobile (360 px).

### M2.1 — Detailed match engine
- Built the possession-chain detailed match engine (`src/engine/detailed.ts`) with zone progression, xG shots, set pieces, cards, fatigue, AI substitutions, interactive `LiveMatch` controls, and post-match "Why?" explanations.
- Calibrated the detailed engine against real-football targets and refitted quick-sim (including bench depth) to match it.

### M2.2 — Live 2D match viewer
- Added the interactive 2D canvas match screen (`Live.tsx`, `PitchCanvas.tsx`) with animated pitch action, speed controls (×1/×2/×4/instant), key-moments mode, and pause for substitutions and tactical changes.
- Added 200 TR/EN commentary templates across event types alongside post-match statistics and the "Why?" panel.

### M2.2b — Player model and hidden potential
- Expanded player attributes with six headline categories, weaker foot, skill stars, and computed special abilities.
- Moved player potential behind worker-side staff star-range reports and added save schema v2 migration.

### M2.3 — Transfers (v1)
- Added market valuation, asking prices, fee instalments, immediate club negotiations with stated counter/rejection reasons, player interest meter, and multi-round contract talks.
- Added free agents, pre-contracts, incoming bids for user players, AI summer and winter transfer rounds, and a deadline-day digest.
- Added single-player scouting reports, the Transfers hub, and player transfer panels.

### M2.4 — Finances and board (v1)
- Added weekly/monthly club finances, gate and prize money, a 3-season financial forecast, and a transfer/wage budget rebalance slider enforcing the 70 % wage-to-revenue cap.
- Added club-identity board objectives, reason-tracked confidence, warning-then-sack rules, tunable board patience, user job offers, and the Club screen.

### M2.5 — Youth intake and morale (v1)
- Added yearly nation youth intakes with a 30-day staff preview and academy promotion/release workflow.
- Added reason-tracked player morale, talks, playing-time promises, configurable transfer requests (`off` / `rare` / `realistic`), mood panel, and tunable injury and energy-recovery settings.

### M2.6 — Tactics, inbox and settings (v1)
- Added tactical risk warnings, captain and set-piece taker selection, and the Youth screen.
- Added an answer-first inbox, configurable smart stops for Continue, and mid-save controls for all pressure-system settings.

### M3.1 — Offline PWA and Android APK
- Added a build-time cache-first service worker (`tools/pwa.ts` -> `dist/sw.js`) for offline PC PWA installation, verified offline in the browser.
- Added a Gradle-free signed Android WebView APK pipeline (`tools/apk.ps1`); device/emulator testing remains pending.
