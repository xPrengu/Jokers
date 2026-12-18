# JokerMTT Strategy Lab

A zero-cost, static JokerMTT strategy companion. It includes the existing tournament run tracker, a responsive Build Laboratory, a source-backed single-hand Scoring Simulator, and a local Strategy Brain search worker, using HTML, CSS, JavaScript, and a version-controlled JSON card catalog.

## Features

- Record a run's ante-round stage and coins in the always-visible controls; keep the goal, hand/deck plan, deck size, notes, and up to 20 key rank/suit targets in the expandable strategy details.
- Keep acquired Jokers through every round until they are sold or a new run starts. Choose a row, grid, or scrollable row layout, and move Jokers left or right to set their order.
- Track as many as eight Joker offers and eight booster offers. Booster types are fixed to Joker, Prop, or Ghost; names cannot be entered. Each type only accepts matching catalog cards.
- Get a ranked next-move recommendation that compares buying, selling to buy an upgrade, opening a typed pack, rerolling, or saving for the next stage.
- Search card names and effect text across the current JokerMTT roster: 75 active Jokers (15 Common, 35 Uncommon, 19 Rare, 6 Legendary), 28 Prop cards, and 19 Ghost cards. Archived Joker records remain available for older saved run references but are excluded from new card pickers.
- Configure each typed booster pack from 1 to 8 choices and select any number up to the configured pick count, including cases such as 5 choose 2. Skip an opened pack without recording picks if needed.
- Keep the run in browser storage, or export/import it as JSON. **New run** clears the active run in that browser.
- Advance stages while preserving the acquired build, inventory, and decision history; refresh shop offers for the new stage.
- At stages 3-3, 8-3, and 12-3, enter three free Rare–Legendary Joker choices, compare them, and take one before advancing.
- Rank entered Prop/Ghost/Joker pack choices for the configured pick count, including multi-pick packs. For targeted Prop cards, show suggested exact rank/suit targets from tracked key cards, Joker synergies, hand focus, and deck notes.
- Show role coverage, long-term scaling value, costs, selling alternatives, and the effect text behind each recommendation.
- Keep the full build notes in a slide-out side panel that can be opened or dismissed without taking space from the shop; the compact next-move recommendation stays visible while you work.
- Open **Build Laboratory** from the main navigation to assemble a separate Joker lineup, edit editions and order, search the active Joker/Prop/Ghost catalog, configure hand focus and deck targets, plan consumables, and save/import/export build drafts locally.
- Open **Scoring Simulator** to calculate a single entered hand using the Build Laboratory Joker order, card enhancements/editions/seals, held cards, hand level, and run counters. The result includes a left-to-right trace, sampled chance outcomes, warnings, and explicit blockers.
- Send a reference hand to **Strategy Brain** to search supported Joker compositions against sampled card configurations from a confirmed Deck Evolution snapshot. It optimizes finalist Joker editions and left-to-right order, reports the highest-scoring played-card configuration, compares the saved build, and lets you apply the Joker lineup to Build Laboratory or the card hand to Scoring Simulator. The deck-hand search is sampled and bounded, not exhaustive over every possible deck combination.
- Use **E+ Route Planner** to read the live run tracker, compare feasible combinations of visible Joker offers and milestone choices, account for sell-to-buy decisions and cash reserve, project supported Joker scaling, and rank current routes against a player-entered blind target and E+ benchmark. Its separate **Deck Evolution** model can track a complete playing-card snapshot, simulate deterministic Prop/Ghost mutations, synchronize evolved cards with the saved scoring hand, and feed verified full-deck counts/hand levels into route scoring. The **Blind Survival & Multi-hand Decision Planner** estimates the chance of clearing the next Blind while making discard and play decisions across the remaining hands. It compares a no-discard baseline, an adaptive plan that can discard on later hands, and an optional manual first discard followed by adaptive decisions. It recycles the discard pile when the draw pile is exhausted, evaluates plays of different sizes, and uses a bounded one-hand lookahead to value cards preserved for later. It remains a heuristic rather than a complete game-tree solver; Boss Blind handling stays manual.
- The scoring engine is a first verified subset, not full game emulation. Unsupported custom effects or unclear card/seal rules withhold the final score instead of substituting a guessed Balatro effect.

The catalog includes source PDF/page references for visual confirmation. The latest 77-page Joker reference is New.pdf. The 75 current Joker entries are marked active; older entries absent from that reference are retained as retired history and excluded from current pickers. Astrology cards are not cataloged as selectable cards; Prop/Ghost effect descriptions may mention creating one.

## Publish with GitHub Pages

1. Open this repository's **Settings → Pages**.
2. Under **Build and deployment**, select **Deploy from a branch**.
3. Select the `main` branch and `/ (root)` folder, then save.
4. After GitHub Pages finishes its first deployment, open the URL shown on that settings page.

The site requests `data/cards.json`, so view it through GitHub Pages or a local web server rather than opening `index.html` directly as a `file://` URL.

## Build Laboratory tests

Run the pure build-state tests with Node.js 20 or later:

```sh
node --test tests/build-lab-engine.test.mjs
```

GitHub Actions also checks the JavaScript module syntax and runs these tests on changes to the Build Laboratory.

## Strategy Brain

Strategy Brain is a bounded peak-hand optimizer. It keeps up to 43 supported, hand-relevant Jokers (including synergy enablers), searches Joker compositions within a 10,000–1,000,000 scoring-evaluation budget, and scores each candidate against a set of card configurations. When a complete Deck Evolution snapshot is available, it samples three-, four- and five-card hands from the tracked deck and adds the exact Scoring Simulator hand as a reference. Finalist builds receive edition refinement and Joker-order testing. For up to five slots it tests every permutation while budget allows; for six to eight slots it compares canonical and reverse order. The winning result includes the played-card configuration and scoring trace. Unsupported/state-only Jokers remain excluded. The card sample and edition refinement are bounded heuristics, not exhaustive proof of the global maximum. See [docs/STRATEGY_BRAIN.md](docs/STRATEGY_BRAIN.md) for sample selection, scoring budget, edition limits and known exclusions.
## E+ Route Planner

See [docs/EPLUS_ROUTE_PLANNER.md](docs/EPLUS_ROUTE_PLANNER.md) for its live run data sources, visible-shop subset search, cash reserve logic, scaling forecasts, Deck Evolution snapshot, deterministic Prop/Ghost mutations, Monte Carlo Blind Survival simulation and model limitations. This is the first run-aware planning phase, not an exhaustive 36-stage probability or hand-draw simulator. It reads the existing run tracker and never executes game actions.

## Scoring engine

See [docs/SCORING_ENGINE.md](docs/SCORING_ENGINE.md) for implemented JokerMTT rules, required inputs, dynamic counter examples, and effects that currently block exact scoring. Run its tests with:

```sh
node --test tests/build-lab-engine.test.mjs tests/scoring-engine.test.mjs tests/strategy-brain.test.mjs tests/eplus-route-engine.test.mjs tests/deck-evolution.test.mjs tests/blind-survival.test.mjs
```

## Strategy notes

The advisor is an explainable strategy estimate, not a guarantee of E+ damage. It compares the currently recorded shop state using the supplied effect catalog, role coverage, hand focus, tracked target cards, deck notes and size, stage remaining, prices, reserve, and Joker slot cost. Pack contents and reroll odds stay uncertain until the visible cards are recorded. The target tracker is for key cards, not a complete deck ledger; without tracked cards, Prop targets are estimates and should be checked against the current in-game deck.

## Card catalog sources

- `Common (1).pdf`, `Umcommon (1).pdf`, `Rare (1).pdf`, and `Legendary (1).pdf` supplied by the user.
- `JokerMTT_Ghost_and_Prop_Card_Catalog.pdf` created from the supplied Prop/Ghost screenshots.

Descriptions are transcriptions for run planning; check the referenced source page when exact wording matters.
