# Teknik Direktör: game design (v0.1 plan)

This design comes from research into EA Sports FC 27's Manager Career, three years of player complaints about FC career modes, and the wider management genre: FM24/26/27, Hattrick, Top Eleven, New Star Manager, Soccer Manager, We Are Football. Sources are in `docs/research/`.

The game is ORIGINAL. We borrow the genre's mechanics, never another game's names, branded features, menus, art or data.

## 1. Vision
> The career-mode feeling of taking a club from nowhere to glory, with a believable world and a simulation that explains itself. One save runs for 30+ seasons, on PC and phone, fully offline.

## 2. Pillars, each fixing a researched pain point
1. **A story that lasts.**
   - No season cap.
   - A coherent fictional world with memory: club histories, records, a hall of fame, retired stars returning as coaches.
   - Saves are versioned and auto-migrated.
   - FC fails here: a 15-season cap, saves broken by bugs, regens that swing from overpowered to weak.
2. **A simulation you can trust.**
   - Results are calibrated to real football statistics.
   - Simulated (quick) and watched matches use the same statistics.
   - Every match has a "Why?" panel: zone control, chance quality, key matchups, fatigue, and luck (goals vs xG).
   - FC fails here: absurd simulated scorelines, AI line-ups that bench stars, and results that feel scripted.
3. **Fair systems you can tune.**
   - Every pressure system can be tuned or switched off mid-save, with reasons shown: morale, transfer requests, injuries, energy, board patience, AI market activity, events.
   - FC fails here: transfer requests from happy starters (EA had to disable them), and settings locked at career start.
4. **A world that behaves.**
   - AI clubs have budgets, positional needs and a philosophy.
   - Bids are sensible, AI squads don't churn every window, AI sales follow their value, and counter-offers come with a reason.
   - FC fails here: €2M bids for 20-goal strikers, and AI squads rebuilt every window.
5. **Respect for the player's time.**
   - "Continue" stops only when you need to act.
   - A typical matchweek takes about 10 minutes.
   - Tables are instant and filterable.
   - No timers, energy drinks or microtransactions.
   - FC and FM26 fail here: clunky, laggy menus.

## 3. Core loop
**Matchweek** (target 10 min; the PC view has more detail):
1. Inbox digest: only actionable items are expanded.
2. Pre-match: lineup, fitness and three facts about the opponent.
3. Up to 3 decisions: transfer reply, player talk, training focus.
4. Match:
   - The player chooses Key moments, Full, or Result only.
   - During the match: 2D view plus commentary, speed controls (×1/×2/×4/instant), pause to make subs or change tactics, and optional decision prompts ("they switched to a back three: respond?").
5. Post-match: stats, ratings, the "Why?" panel, a short storyline headline.
6. Continue.

**Season:** pre-season → summer window → league + cup + continental → winter window → run-in → awards → board review → rollover (ageing, retirements, regens, youth intake, contracts) → next season.

**Career:**
- Reputation grows with results and style.
- Job offers come from bigger clubs, and you can get sacked with stated reasons.
- Long-term goals: trophies, records and wonderkids developed.

## 4. Systems: MVP v0.1 (must) / v0.2+ (later)

### World (fictional)
- **Must:**
  - 1 fully detailed nation with 2 divisions (18–20 clubs each) and a domestic cup.
  - 4–5 more nations with one division each.
  - ~3,000–3,500 players.
  - Names come from fictional syllable/name pools in several language styles (Turkish-, English-, Spanish-, Portuguese-, German-, French-like).
  - Clubs: city + suffix name patterns, colours, procedural badges (shape + pattern + original symbol), stadium, reputation and finances by tier.
  - Squad templates guarantee position depth (≥2 GK, ≥4 CB...).
- **Later:** continental cup, more nations, an in-game editor (names, colours, badges), shareable world packs as JSON, and "create your club".

### Players
- **Attributes (1–99):** 29 outfield attributes under six headline scores (pace, shooting, passing, ball skills, defending, physical); goalkeepers have their own six. Plus weaker foot and skill on the ball (1–5 stars).
- **Special abilities:** ten, with our own names (`engine/abilities.ts`). They follow from the attributes and mostly shift who scores, assists or is booked, not how strong the team is.
- **Overall per position:** each position is a weighted mix of attributes (`engine/ratings.ts`).
- **Effective rating on match day:** the overall adjusted by form, morale, fitness and sharpness. A small bar shows each factor.
- **Potential:** hidden.
  - The number never leaves the worker. The player sees a staff report: current level and likely ceiling in stars relative to the own squad, with a confidence and a few words.
  - Young players, other clubs' players and weak staff mean a wider range; scouting will narrow it (M2.3).
  - It is a ceiling, not a promise: an ordinary career reaches about 88 % of it. Minutes, professionalism, ambition and morale decide.
- **Development curve per player:** early, normal or late bloomer, and early or late decline. This sets the ages for growth spurts, peak and decline.
- **Growth drivers, visible on the player page:**
  - age
  - potential gap
  - minutes played (league level matters)
  - training focus
  - professionalism
  - morale
  - a little noise

  Loans count: minutes played on loan develop the player.

### Squad and morale
- **Squad roles:** star, important, rotation, backup, prospect. Each sets an expected share of minutes, measured over a rolling window, not one match.
- **Morale reasons are always listed**, e.g. "−8 playing time below role (3 of last 10)", "+5 won the derby", "−4 contract expires soon".
- **Transfer requests:**
  - Triggered only by sustained, listed causes.
  - They have a setting: off / rare / realistic.
  - Never from a happy, regular starter.
- **Talks and promises:** praise, criticise, promise playing time, discuss contract or future. A promise has a deadline and a visible status.
- **Fitness and injuries:**
  - Energy drops in matches and recovers daily (recovery speed is a setting).
  - Sharpness comes from minutes played.
  - Injury rate and duration are calibrated (see CALIBRATION.md); the frequency is a setting.

### Tactics
- **Formations:** 12 (see `FormationId`).
- **Team sliders (1–5):** mentality, pressing, tempo, width, directness, defensive line.
- **Roles per slot:** a small set with clear effects, e.g. ball-playing CB, full-back vs wing-back, holding vs box-to-box midfielder, playmaker, inside forward vs winger, target vs advanced forward.
- **Counters exist and are shown.** Example: a high line against a fast striker is risky, and the tactics screen warns about it.
- **Set-piece takers and captain.**
- **Auto-pick** on its own, or as a suggestion with reasons.
- **Tactic share codes** (base64 JSON).
- **Later:** separate in-possession and out-of-possession shapes.

### Match engine
- **Detailed engine for the user's matches:**
  - Possession chains through pitch zones: build-up → progression → chance.
  - Midfield control sets how many possessions each side gets.
  - Attacks on the left, centre or right meet the defence in that zone.
  - Each shot gets an xG from its type, zone and pressure.
  - Also simulated: fouls, cards, penalties, corners, free kicks, offsides, injuries, fatigue, and AI substitutions and tactical changes.
- **Quick-sim for every other fixture:** a strength-based Poisson model (Dixon-Coles style) with the same targets.
- **Explanation items** for the "Why?" panel.
- **Player ratings 1–10 and a man of the match.**
- **Deterministic per fixture seed**, which allows "what if" replays later: rerun from minute N, 100 times, with one change, and show how the win probability moves.

### Season and competitions
- **League:** round-robin fixtures (weekends, plus midweek rounds), tiebreakers, promotion and relegation.
- **Domestic cup:** knockout, with extra time and penalties.
- **Season rollover:**
  - ageing, retirements and regens
  - regens are random, not clones of retired players
  - their distribution is validated over 30 simulated seasons
- **Awards:** top scorer, player of the season, young player, team of the season.
- **Later:** a continental cup with a group stage, national teams, a youth tournament.

### Transfers and contracts
- **Windows:** summer (1 Jul–31 Aug) and winter (1–31 Jan). The deadline day gets an hourly digest.
- **Flow:**
  1. Scout/shortlist.
  2. Offer: fee, instalments (1–4), sell-on % (v0.2).
  3. The club replies: accept, counter or reject, **always with a reason**.
  4. Contract talk: wage, years, squad role, signing bonus, release clause.
  5. The player decides, based on interest factors.
- **Player interest factors, shown as a meter:** club reputation vs his, league level, promised role, wage vs current, continental football, career stage.
- **Valuation model:** ability, potential, age, contract length, position, league, form. Smoothed, with no daily spikes.
- **AI clubs:**
  - Need-based shopping lists by position and age.
  - They respect budgets and wage caps, and have a philosophy (youth / balanced / win-now).
  - Churn is limited to about 2–4 in and 2–4 out per window per club on average.
  - Their market activity is a setting.
- **Free agents** any time; **pre-contracts** in a player's last 6 months; **loans** (wage share %, option to buy).
- **Later:** swaps, buy-back / first-refusal clauses, rival clubs hijacking deals.

### Finances and board
- **Income:** gate (capacity × attendance% × ticket price), TV by division and position, prize money, sponsor, merch by reputation.
- **Expenses:** player wages, staff wages, bonuses, facilities.
- **Budgets:** a transfer budget and a weekly wage budget, rebalanced with a slider. A 3-season forecast chart.
- **Board:**
  - Each club has an identity: selling club, academy club, ambitious, stable, fallen giant.
  - The identity sets 2–4 weighted objectives each season.
  - Confidence is 0–100 with listed reasons.
  - Below 20 for long enough, or when objectives fail clearly, you get a warning and then the sack.
  - Board patience is a setting.
- **Job market:** AI managers are sacked and hired, which changes opponents' tactics. You get job offers based on reputation.

### Youth and scouting
- **Youth intake (MVP):** a yearly event per nation. Staff preview the class beforehand. Quality depends on nation youth rating × club youth facility × youth coach. You can promote or release players.
- **Scouts (v0.2):**
  - Ability 1–20 and known nations.
  - Assignments: a player, a nation or a competition.
  - Reports narrow the attribute and potential ranges over time.
  - Assessments: tactical fit, future, cost, willingness.

### Inbox, news and stories
- **Inbox:**
  - Categories with an actionable-first order.
  - Duplicate items are merged.
  - A daily cap; routine news folds into the digest.
- **Smart stops:** the player chooses what stops "Continue": bids received, injuries, contract expiries, scout reports, board messages.
- **Storylines:** generated from the simulation, e.g. streaks, derbies, records, a breakout youngster, a contract saga, revenge against an old club.
- **History:** club records, a season archive and a hall of fame.

### Settings: all can be changed mid-save
- Difficulty presets: Relaxed, Standard, Realistic, Brutal.
- Separate sliders: match difficulty, AI transfer skill, board patience, injury frequency, energy recovery, transfer requests, AI market activity, event frequency.
- Language (TR/EN), pace (how often "Continue" stops), match view default, theme, text size, autosave.

## 5. UX principles
- **One component system, two densities:**
  - PC: dense tables, multi-panel screens, keyboard shortcuts (Space = continue), bookmarks.
  - Phone: cards, bottom sheets, thumb-reach buttons.
- **Speed:** every list is sortable and filterable (position, age, overall, potential range, value, wage, contract, nationality), and screens open instantly.
- **Accessibility:** colour is never the only signal; text sizes 100/115/130%; dark and light themes.
- **Clarity:** numbers come with context, e.g. "Wage 45k/w (2nd highest in squad)", and every system's effect has a tooltip explaining it.
- **Saves:** the app is safe to kill at any time, so Android can close it. The game autosaves after every matchday and on window close.

## 6. Non-goals for v0.1
- Not in v0.1:
  - no 3D, no online play, no accounts
  - no ads, no microtransactions, no timers
  - no real leagues or clubs, and no other real-world data
  - no women's football yet; the design keeps it possible later
- Press conferences are left out until they can be varied and skippable.

## 7. Quality bars (release blockers)
- Calibration targets met by both engines (CALIBRATION.md).
- 30-season soak test:
  - no crash and no invalid state
  - top-division average overall stays within ±2
  - the age pyramid stays stable
  - transfer fee and wage inflation stay below 3%/season
  - every club keeps legal squad depth
- Save migration test, previous schema → current.
- Performance budgets (ARCHITECTURE.md) on PC and the Android emulator.
- Full TR/EN coverage (a test fails on missing keys).
