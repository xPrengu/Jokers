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

## Blind Survival & Draw Simulation

The Route Planner includes a Monte Carlo Blind Survival simulator and first-hand Discard Advisor. Select the exact current hand (1–12 cards) from the complete Deck Evolution snapshot, set the current hand size, optionally mark your own discard choice, enter the visible next-Blind score target, hands remaining, discards remaining and trial count.

The simulator and advisor:
- Samples draws without replacement from the remaining modeled deck.
- Ranks current-hand cards by their participation in the top 10% of scoring combinations and proposes up to the remaining discard allowance from the least-used cards.
- Tests that model-guided suggestion against keeping the current hand, and also tests your manually selected discard when provided.
- Greedily chooses the highest-scoring supported play (up to five cards, or three with Hat Trick).
- Keeps unplayed cards in hand and refills from the remaining deck between hands.
- Reports estimated Blind-clear probability, average/median total score, 10th/90th percentile, average score per hand and best-hand frequency for each tested option.
- Uses a seeded random generator so the same inputs and trial count produce repeatable estimates.

The discard suggestion is a bounded heuristic, not a proven optimal policy: it looks at the current hand's strongest combinations, then evaluates its shortlist through sampled draws. The model does not search every possible discard subset or future play sequence.

The model is intentionally bounded:
- Only the first-hand discard decision is compared. Later discard decisions are not optimized.
- It uses a greedy highest-score play policy, not a full decision-tree search over all future hands.
- Dynamic Joker growth is held at the entered/current value during the simulation.
- Boss Blind handling remains manual. Update known card debuffs/face-down states in the deck snapshot; special hand-type restrictions and custom Boss effects are not applied.
- Draw order is sampled from the current complete deck snapshot. Any missing, stale or incorrectly edited deck card changes the estimated probabilities.
- Unsupported scoring effects block the estimate rather than being assigned guessed values.
- The result is a Monte Carlo estimate, not a guarantee or a substitute for checking the actual in-game state.

Use 100 trials for quick checks, 250 for a balanced estimate, or 500 for a more stable estimate on mobile/desktop. A work budget automatically reduces the effective trial count for unusually large hand sizes or many remaining hands, and the UI reports the actual count used.

Consumable fit scores are ranking hints, not simulated damage. Random card creation, random destruction, and high-risk Ghost effects require the player to inspect the exact card and in-game target.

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

GitHub Actions checks the module syntax and runs all four test suites.
