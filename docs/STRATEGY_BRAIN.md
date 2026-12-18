# JokerMTT Strategy Brain — Peak Build Optimizer

## Purpose

Strategy Brain searches for a high-damage Joker build and the card configuration that produces its best supported hand. It reads the saved Build Laboratory build, the most recent Scoring Simulator scenario, and—when enabled—a confirmed Deck Evolution snapshot. It does not change the tournament run or automatically buy, sell, reroll, move, discard, or consume anything.

## Search pipeline

1. **Load reference scenario.** Uses the entered played/held cards, hand level, run counters, Joker state overrides and other Scoring Simulator context.
2. **Build card configurations.** When a complete Deck Evolution snapshot is available and full-deck search is enabled, it samples combinations of three, four and five cards from the tracked deck. It preserves each sampled card's current rank, suit, enhancement, edition, seal, face-down and debuffed state. The entered scenario remains in the candidate set.
3. **Keep a diverse hand shortlist.** The engine scores sampled hands without Jokers, retains high-scoring configurations and includes the strongest sample for distinct poker-hand types before filling the remaining scenario slots. The UI allows 8, 12 or 20 candidate card configurations.
4. **Build a Joker shortlist.** It tests current supported active Jokers against the candidate configurations. Up to 43 candidates are retained, including the saved build and synergy enablers such as Pareidolia, Sock and Buskin, Four Fingers, Smeared Joker, Baseball Card, Refrigerator and Edition Joker. Unsupported/state-only Jokers are excluded and reported.
5. **Enumerate Joker compositions.** It evaluates unique Joker compositions up to the selected scoring-evaluation budget (10,000 to 1,000,000). Each composition is evaluated against the candidate card configurations, and the best complete score/configuration is retained.
6. **Optimize Joker editions.** Finalist builds receive up to two coordinate-refinement passes over Base, Foil, Holographic, Polychrome and Negative editions, using only the edition effects currently encoded in the scoring engine.
7. **Refine left-to-right order.** For finalist builds of up to five slots, all permutations are tested while the remaining evaluation budget allows. For six to eight slots, canonical and reverse orders are compared to control factorial growth on mobile.
8. **Report and apply.** Results show peak score, Chips, Mult, hand type, exact played-card configuration, Joker editions/order, scoring trace, and coverage/exclusions. Users can separately apply the Joker lineup to Build Laboratory or send the winning card configuration back to Scoring Simulator.

## Card configuration coverage

- The entered Scoring Simulator hand is always included as a reference candidate, including its held cards.
- Generated full-deck candidates are sampled from the confirmed Deck Evolution snapshot, not manually altered. Generated candidates search three-, four- and five-card played hands, preserve the tracked card attributes, and currently have no additional held cards.
- The default sample process evaluates 2,400 random combinations before selecting the configured number of diverse/high-scoring scenarios. This is a sample, not enumeration of every combination in the deck.
- If no confirmed full deck is available, the search falls back to the exact entered scenario.
- The optimizer does not invent card enhancements, editions, seals, ranks or suits that are not present in the tracked deck.

## Joker build and edition coverage

- The candidate pool contains up to 43 supported active Jokers, plus saved build Jokers and selected synergy enablers.
- Duplicate copies of the same Joker are not included in one candidate composition.
- New candidate Jokers begin at Base edition, then finalist lineups receive bounded edition refinement across Base, Foil, Holographic, Polychrome and Negative.
- Edition refinement is coordinate-based, not a full (5^N) exhaustive edition search. Edition interactions can therefore produce an unvisited combination.
- The current slot count is fixed by the search setting. Negative-edition extra-slot expansion is not separately modeled by this optimizer.
- For up to five Joker slots, each finalist may have every ordering evaluated; for six to eight slots, only canonical and reverse orders are tested.

## Important interpretation and limits

This is a deterministic, bounded search over verified scoring rules—not a guarantee that the global theoretical maximum has been found.

- The full-deck card set is sampled, not exhaustively enumerated. A rare high-damage card combination may be missed by the sample.
- Candidate hands are initially ranked without Jokers; a low standalone-scoring configuration with unusually strong custom-Joker synergy may be absent from the shortlist.
- Generated deck configurations use no held cards. Steel/held-card effects can therefore differ from the entered reference hand.
- It optimizes a peak hand, not a full multi-round tournament policy or survival probability.
- It does not search Prop/Ghost/Astrology usage, pack odds, shop offers, future draws, money paths, ante survival or unknown future run states.
- Unsupported and state-only Jokers are excluded. If a card/effect is not implemented and verified, the engine does not assign it a guessed score.
- Dynamic Joker states and run counters must be accurate. A stale counter can make a supported rule's calculated score wrong.
- Random scoring outcomes use the engine's deterministic seeded sample for comparisons; the optimizer does not analytically enumerate every random outcome.
- Boss Blind handling remains manual. Known card debuffs/face-down states should be entered in Deck Evolution; custom hand restrictions and Boss effects are not inferred.

The reported exhaustive status applies only to Joker compositions in the current shortlisted pool. It does not mean that every possible deck hand, edition assignment, Joker order, duplicate configuration or multi-round decision was searched.

## Results and saving

**Apply Joker build** saves the selected lineup and editions to Build Laboratory local browser storage. It preserves hand focus, deck notes, deck targets and planned consumables. **Use card hand** saves the selected played/held card configuration as the Scoring Simulator scenario and opens that page. Neither action changes the live tournament run.

## Run limits

The search runs in a module Web Worker, yields between batches and supports a Stop action. The selected budget is a total scoring-evaluation budget for composition and finalist refinement; card sampling and the single-Joker shortlist setup are reported separately as setup evaluations. On mobile, begin with 10,000 or 50,000 and increase the budget when needed.

## Validation

Run the repository test suites with Node.js 20 or later:

```sh
node --test tests/build-lab-engine.test.mjs tests/scoring-engine.test.mjs tests/strategy-brain.test.mjs tests/eplus-route-engine.test.mjs tests/deck-evolution.test.mjs tests/blind-survival.test.mjs
```

GitHub Actions checks module syntax and runs all six test suites.
