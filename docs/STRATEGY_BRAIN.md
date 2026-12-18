# JokerMTT Strategy Brain v0.1

## Purpose

Strategy Brain searches for a stronger Joker lineup for one exact entered hand. It reads the saved Build Laboratory build and the most recent hand scenario sent from Scoring Simulator. It does not change the live run or automatically purchase, sell, move, discard, or consume anything.

## Search pipeline

1. **Load scenario.** Uses the played cards, held cards, hand level, run counters, Joker state overrides, and other values entered in Scoring Simulator.
2. **Check baseline.** If the hand itself cannot be scored from verified rules, the search stops and directs the user back to resolve the scoring blockers.
3. **Rank single-Joker contributions.** Each supported active Joker is tested individually against the entered hand.
4. **Build a candidate shortlist.** Keeps up to 43 candidates, including the current saved Jokers and key synergy enablers such as Pareidolia, Sock and Buskin, Four Fingers, Smeared Joker, Baseball Card, Refrigerator, and Edition Joker. Remaining candidates are selected by their single-Joker score contribution.
5. **Enumerate combinations.** Evaluates Joker compositions up to the selected budget (10,000 to 1,000,000). With 43 candidates and five slots, there are 962,598 unique compositions.
6. **Refine Joker order.** For the leading compositions, tests every permutation when the lineup has up to five slots. For six to eight slots, compares canonical and reverse orders to avoid factorial search cost on mobile.
7. **Report results.** Shows final score, Chips, Mult, hand type, Joker order, scoring trace, current-build comparison where available, and the candidate cards skipped by the shortlist.

## Important interpretation

This is a local, deterministic combination search using the scoring engine. It is not a language model that remembers or imagines every theoretical path. It only ranks lineups that it can calculate from the entered hand and the scoring rules currently implemented.

The current search:
- Optimizes one entered hand, not an entire multi-round run.
- Uses at most 43 supported Jokers in its candidate pool.
- Does not include duplicate copies of the same Joker in one candidate composition.
- Keeps existing editions for Jokers already in the saved build; newly selected Jokers default to Base edition. New edition assignment is not yet exhaustively optimized.
- Does not search Prop/Ghost/Astrology usage, pack odds, shop offers, future draws, future hands, or ante survival.
- Excludes unsupported and state-only Jokers from scoring candidates and reports them.
- Reports supported Jokers that were not selected into the candidate shortlist.
- Requires accurate run counters. A dynamic Joker state that is missing or stale can make a calculated score wrong even when its base rule is supported.

A search that evaluates every composition in its shortlist is exhaustive for those compositions only. It is not exhaustive across all active Jokers, all editions, all duplicate configurations, or all possible multi-round decisions.

## Results and saving

The **Apply to Build Lab** action writes the chosen lineup into local browser storage only after the user presses the button. It preserves hand focus, deck notes, deck targets, and planned consumables. The separate tournament run state is not changed.

## Run limits

The search executes in a module Web Worker so the page remains responsive. It yields between batches and supports a Stop action. One million evaluations can still be computationally heavy on a phone; start with 10,000 or 100,000 and increase the budget only when needed.

## Validation

Run all three suites with Node.js 20 or later:

\`\`\`sh
node --test tests/build-lab-engine.test.mjs tests/scoring-engine.test.mjs tests/strategy-brain.test.mjs
\`\`\`

GitHub Actions checks syntax for the build editor, scoring simulator, scoring engine, Strategy Brain, and its worker, then runs all three test suites.
