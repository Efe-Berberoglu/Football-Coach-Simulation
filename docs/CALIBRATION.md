# Calibration targets

Both engines are tested against these numbers. The order is fixed:
1. Calibrate the detailed engine against real football.
2. Fit and calibrate quick-sim against the detailed engine.

Values are recent averages for top European leagues. The main nation's top division should land mid-range. Lower divisions can be slightly lower scoring and less even.

| Metric (per match unless noted) | Target | Tolerance (≥20k sims) |
| --- | --- | --- |
| Goals | 2.75 | ±0.10 (allowed band 2.5–3.1 per league; leagues may differ) |
| Home win / draw / away win | 45 / 26 / 29 % | ±2.5 pp each |
| 0-0 share | 6–8 % | within band |
| 1-1 share | 11–13 % | within band |
| 1-0 + 0-1 share | 15–18 % | within band |
| Goal timing by 15-min block | 13.7 / 15.1 / 16.2 / 17.7 / 17.2 / 20.2 % | ±2 pp each; ≥55 % after half-time |
| Shots per team | 12.5 (team-season range 8–17) | ±1.0 |
| Shots on target per team | 4.3 | ±0.4 |
| Goals / shots | ≈11 % | ±1.5 pp |
| Non-penalty xG per shot | 0.10–0.11 | within band |
| Penalties | 0.25–0.30 | within band; penalty xG 0.78 |
| Yellow cards (both teams) | 4.0–4.8 | within band |
| Red cards (both teams) | 0.10–0.20 | within band |
| Corners (both teams) | 10 | ±1.0; ~3.4 % of corners end in a goal |
| Set-piece share of goals (excl. pens) | ≈20 % | ±5 pp |
| Possession, single match | mostly 35–65 %, rare up to 25–75 % | output only, never a lever |
| Substitutions per team | ≈4 (max 5, three windows plus half-time) | ±0.5 |
| Injuries per team per match | ≈0.45 (about 2 per player-season) | ±0.1. Most < 2 weeks; ACL 6–9 months (rare) |
| Upsets: strong (xG 2.2) vs weak (0.8) | strong loses ≈11 %, draws ≈20 % | ±3 pp |
| League table, top tier | champion ≈84–95 pts, bottom ≈20–30 pts (38 games) | across 200 seasons |

## Effect-size caps (anti-exploit)
| Effect | Cap |
| --- | --- |
| Total tactical swing vs a sensible default | about ±10–15 % of xG. Squad quality must dominate results. Flag any tactic that beats the default by > 0.10 points per game. |
| Form | ±2–3 % on effective ability |
| Morale | ±3–5 %. No snowballing. |
| Fatigue (strongest factor) | about −15 % on physical attributes at 60 % energy. Late-game drop: substitutes give a real boost. |
| Match sharpness | −5 to −10 % for 1–3 matches after more than 3 weeks out |
| Home advantage | ≈ +0.25 goals of expectation. Neutral venue: none. |
| Fixture congestion | raises injury risk only; it does not lower performance |

## Quick-sim vs detailed engine (CI gates)
Simulate the same 20k fixture contexts with both engines. They must agree on:
| Gate | Agreement |
| --- | --- |
| Mean goals | ±0.03 |
| Home/draw/away rates | ±1.5 pp |
| Score grid up to 5-5 | KL divergence < 0.01 |
| Points per game per team (same squads) | ±0.05 |

Method for quick-sim: Dixon-Coles style.
- `log λ_home = base + home + att_home − def_away`; the away goal rate mirrors it, without the home term.
- Add a low-score correction ρ, fitted per league from detailed-engine samples.
- Box scores come from multinomial allocation using the same per-player shot, xG and card shares the detailed engine uses.

## Player development targets (30-season soak)
- Average overall of the top division is stable within ±2 across seasons.
- Peak ages:
  - forwards ≈25–27
  - midfielders 25–28
  - defenders ≈27–29
  - goalkeepers and centre-backs ≈29–31
- After 30, physical attributes fall 2–5 % a year, pace first; mental attributes rise until ≈32.
- Potential uncertainty: SD ≈8–10 points at 16, shrinking to ≈2 by 23. The median player reaches 85–90 % of potential (measured: 88 % ordinary, 100 % ideal, 75 % careless and unused; `tests/career/career.test.ts`).
- Regens per nation per year: enough to keep squad counts and the age pyramid steady. Distribution checked each season.
- Transfer fees and wages inflate < 3 % per season. Squads hold 23–28 players with an average age of 26–27.

## Economy targets
- Wages are 55–65 % of revenue on average; 70 % is a hard cap enforced by the board.
- Value = base(ability, position, league tier) × age × potential × contract × reputation.
  - Age factor peaks at 22–26 and drops steeply after 29.
  - Contract factor: 1.0 with ≥3 years left, 0.75 with 2, 0.45 with 1, 0 at expiry (free).
- A new signing earns ≤1.3–1.5× the club's current top wage, unless the club flags it as a marquee signing.

## Determinism
- Each match seed comes from the world seed and the fixture: `new Rng(\`${state.seed}:match:${fixtureId}\`)`. Results then don't depend on simulation order, and replays and "what if" runs are exact.
- Never use `Date` or `Math.random` in simulation code.
- Use integer attributes and stable sorts.
