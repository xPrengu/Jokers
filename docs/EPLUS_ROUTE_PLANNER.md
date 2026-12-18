# E+ Route Planner v0.1

## Purpose

The E+ Route Planner is the run-level decision layer for JokerMTT Strategy Lab. It reads the existing tournament tracker, the current scoring scenario, active card catalog, shop offers, pack entries, acquired Jokers, editions, sell values, consumable inventory, milestone drafts and user-entered run counters.

The planner only generates recommendations. It does not buy or sell Jokers, reroll, open packs, consume cards, advance a stage, or change the tournament run. A selected route can be saved separately or exported as JSON.

## Data sources

- Active run state: \`jokermtt-builder-run-v1\` (the existing run tracker).
- Current hand scenario: \`jokermtt-strategy-scenario-v1\` (sent from Scoring Simulator).
- Route settings and event assumptions: \`jokermtt-eplus-route-settings-v1\`.
- Saved route-plan snapshot: \`jokermtt-eplus-route-plan-v1\`.
- Current JokerMTT card data: \`data/cards.json\`.

The run tracker labels its \`deckSize\` field as cards remaining, not necessarily full-deck size. Erosion and Driver's License depend on full-deck counts, so the Route Planner provides separate full-deck size, Stone Card count and enhanced-card count inputs.

## Current route search

The current search enumerates every subset of the recorded, visible Joker offers and the current milestone draft (when all three free choices are entered). It considers:
- Keep the current build and save money.
- Buy one or more visible Jokers when sufficient slots are open.
- Sell one non-Negative Joker and buy a visible upgrade when slots are full.
- Combine a free milestone Joker with a visible shop purchase when the slot/cash constraints allow it.

It ranks routes using the entered next-blind score requirement first, the entered E+ benchmark second, then projected score, current score, build fit, cash reserve and remaining cash. It uses the existing score engine; if an active Joker or card effect is unsupported, the final damage number is withheld rather than guessed.

Top routes are refined for Joker trigger order. For lineups with up to five Jokers, every left-to-right permutation is tested. For larger lineups, the planner compares the canonical, current and reverse orders rather than calculating all factorial permutations. New candidate Jokers use Base edition in this version; existing editions are preserved.

## Scaling projections

The planner can project the following source-backed values using event counts entered by the player:
- Precision Bet: triangular Mult growth from future single-hand round clears.
- Magic Mask: +4 Mult per discard during its remaining active window; it is removed from the projected lineup if its entered counter exceeds +60.
- Spare Trousers: +2 Mult per future Two Pair hand.
- Trapeze Artist: X0.5 Mult per future Straight hand.
- Ride the Bus: X1 Mult per future Joker purchase and -X1 Mult per future Joker sale.
- Fortune Teller: X0.1 Mult per future Prop used.
- Constellation: X0.1 Mult per future Astrology card used.
- Hologram: X0.25 Mult per future playing card added to the deck.
- Rare Killer: X0.25 Mult per future card destroyed.
- Diamond Joker: X0.5 Mult per future Stone Card in the full deck.
- Popcorn: +5 Mult each remaining round; it is removed from the projected lineup if it is expected to exceed +40 unless Refrigerator is owned.

These are scenario projections, not probabilities. The planner does not invent how many future discards, cards added, cards destroyed, Props, Astrology cards, or particular hands will occur. Set each forecast to zero unless you have a reason to test a non-zero scenario.

Big Eater eating Gros Michel is disclosed as a future state change to update after it occurs; the route planner does not advance that event automatically.

## Prop, Ghost and pack information

- Opened Prop and Ghost packs can rank the cards actually entered into the pack.
- Sealed packs are shown as unknown; pack content odds and expected damage are not invented.
- Unused Prop and Ghost cards in inventory are listed with a heuristic fit score, a target reminder and an explicit risk label.
- Targetable consumables refer to the tracked rank/suit cards in the run tracker. If none are tracked, the planner asks you to record the key cards before relying on target advice.
- Astrology card names/effects are not selectable because a verified Astrology catalog is not present in the current project data. Astrology use can still be forecast for Constellation.

## Deck Evolution model

The Route Planner includes a separate Deck Evolution snapshot stored under `jokermtt-deck-evolution-v1`. It is not the tournament run record and simulating an effect does not mark the live inventory item as consumed or change live money.

A standard 52-card snapshot can be initialized explicitly. Non-standard or already-evolved decks should be corrected in the card editor or imported as JSON. A partial card list is labelled partial and does not override full-deck counters. To use it for full-deck effects, the player must explicitly confirm that every playing card is represented. That confirmation sets the current deck as the baseline. The player can enter the historical number of playing cards added and destroyed earlier in the run, so Hologram and Rare Killer retain their existing progress.

For complete snapshots, the Route Planner:
- Derives full deck size, Stone Card count, enhanced-card count, playing cards added and destroyed from the modeled deck.
- Reconciles cards in the saved scoring hand against their original rank/suit identity, then uses the modeled current rank, suit, enhancement, edition and seal.
- Blocks exact hand scoring if a card in the saved hand is missing from a complete deck snapshot.
- Uses modeled poker hand levels, including upgrades from Awakening Codex.

Deterministic modeled effects:
- Prop enhancements: Amplification Blessing, Double Blessing, Golden Deity, Iron Husk, Luck Talisman, Phantom Crown, Prophet's Eye, Sacred Codex, Shattered Mirror, Stone Seal and Zebra.
- Prop deck mutation: suit conversions, Death Festival destruction, Sprout Mark rank-up, and Metamorphosis.
- Ghost deck mutation: Blue, Black, Gold, Purple and Red seal application, Mirror duplication, and Awakening Codex hand-level upgrades.
- Cash-only previews: Greedy Tentacles and Harvest Bell. These display a calculated payout but never change the saved run's money.

Random or incompletely described results are not applied: examples include random Joker creation, random Astrology/Prop creation, random card destruction/addition, Star Wheel editions, Spectrum Brand editions, Moon Phase transformations, and random suit/rank transformations. They remain in the actual inventory list but are labelled unsupported in the Deck Evolution simulator.

Deck card corrections do not change in-game added/destroyed counters. Applying Death Festival or Mirror does update the modeled destruction/addition counter. Removing a card manually asks whether it was actually destroyed. Blue and Purple seal triggers are recorded, but the current scoring engine does not simulate their Astrology/Prop creation, so the route planner warns when those seals exist.

The Deck Evolution snapshot can be exported/imported as JSON. The live run tracker remains unchanged; manually update the actual run after the corresponding game action occurs.

## Blind Survival & Multi-hand Decision Planner

The Route Planner includes a Monte Carlo Blind Survival planner. Select the exact current hand (1–12 cards) from the complete Deck Evolution snapshot, enter the visible next-Blind score target, hands remaining, discards remaining and trial count. You can also mark a manual first-hand discard to compare your choice with the adaptive plan.

The planner compares three policies:
- **No-discard baseline:** never spends a discard, but still evaluates the scoring play and cards to preserve.
- **Adaptive multi-hand plan:** makes discard decisions throughout the remaining hands and chooses plays with a bounded next-hand lookahead.
- **Manual first discard:** applies the exact cards you selected on the first hand, then uses adaptive decisions with the remaining discard budget.

Each simulated trial:
- Samples a shuffled draw pile from the full modeled deck.
- Assumes every modeled card outside the selected current hand starts in the draw pile. The current in-game split between draw pile and pre-existing discard pile is not captured, so a simulation started mid-Blind may differ from the live deck order.
- Moves played and discarded cards into a discard pile and reshuffles that pile when the draw pile is exhausted.
- Evaluates playing subsets from one card up to five cards (or three with Hat Trick), rather than forcing every play to use the maximum number of cards.
- Allows up to two discard actions per hand, subject to the total discard allowance you entered.
- Ranks discard candidates by how often each card appears in the strongest current-hand combinations. It tests a bounded set of candidate discard sizes using sampled replacement draws, and spends a discard only when the estimated score improvement clears a resource-scarcity threshold.
- Uses a one-hand lookahead on a limited set of candidate plays. It samples the next hand after each candidate play, estimates its best full-size play, and gives some value to cards left in hand.
- Reports estimated Blind-clear probability, score distribution, average score by hand, discard usage, discard actions, hands played and average number of cards played per hand.
- Uses seeded random generators so the same inputs and trial count produce repeatable estimates.

The model is a bounded heuristic, not an exhaustive game-tree solver. It does not search every possible discard subset or every future play sequence. Discard candidate evaluation uses a small number of sampled replacement hands; the play lookahead evaluates only a shortlist of current plays and one subsequent hand. It may not match an optimal human decision in every game state.

Other boundaries:
- The adaptive plan can use up to two discard actions per hand, but cannot exceed the total remaining discards entered.
- Dynamic Joker growth is held at the entered/current value during the simulation.
- Discard-triggered Joker effects, random consumable outcomes and shop actions are not simulated.
- Boss Blind handling remains manual. Update known card debuffs/face-down states in the deck snapshot; special hand-type restrictions and custom Boss effects are not applied.
- Unsupported scoring effects block the estimate rather than being assigned guessed values.
- The result is a Monte Carlo estimate, not a guarantee or a substitute for checking the actual in-game state.

The work budget automatically reduces the effective trial count for larger hands and longer simulations. The UI reports the actual number of trials used.
## Survival, E+ and economy inputs

The player enters:
- The current blind's visible required score.
- The target score to use as the player's E+ benchmark.
- Full-deck size and full-deck counts used by stateful Jokers.
- Current Joker state overrides.
- Future-event counts for scaling Jokers.

The route compares the current entered hand against the next-blind requirement and each candidate build against the E+ benchmark. These checks only apply to the entered hand. They do not calculate a probability of surviving the next blind or of reaching E+.

The cash reserve follows the current run advisor: $8 when the goal is Build economy, otherwise $5 through stage 3-3 and $3 after stage 3-3. This reserve is a planning heuristic, not a hard game rule.

## Explicit limitations

This is the first run-aware route-planning phase, not an exhaustive 36-stage game-tree search:
- It only searches current visible Joker offers and a complete current milestone draft. Future shops and reroll outcomes are unknown.
- It does not model shop probabilities, blind score growth, cash income, interest, or future pack odds.
- It does not simulate the sequence of future hands, draws, discards, deck order, boss modifiers, or all effects across 36 stages.
- It projects the same entered hand at future Joker states. It is not a forecast of the exact future peak hand.
- It considers at most one sell-to-buy replacement in a route.
- It does not exhaustively optimize editions for newly acquired Jokers.
- It supports only the deterministic Prop/Ghost mutations listed above. Random outcomes and Astrology generation are not simulated.
- Astrology cards are not in the selectable catalog.
- Unsupported Joker scoring effects continue to block exact score output.

Use the planner to compare the options you can actually see, keep a realistic reserve, and identify scaling risks. Use the live game state for blind requirements and current counters; update the run tracker after every purchase, sale, pack pick, consumable use, or round transition.

## Tests

Run all tests with Node.js 20 or later:

\`\`\`sh
node --test tests/build-lab-engine.test.mjs tests/scoring-engine.test.mjs tests/strategy-brain.test.mjs tests/eplus-route-engine.test.mjs tests/deck-evolution.test.mjs tests/blind-survival.test.mjs
\`\`\`

GitHub Actions checks the module syntax and runs the Build Laboratory, scoring, Strategy Brain, route-planner, Deck Evolution and Blind Survival test suites.
