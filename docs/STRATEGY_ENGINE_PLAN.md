# JokerMTT Strategy Engine — Technical Plan v0.1

## Goal
Find high-value, feasible routes to E+ single-hand damage while respecting JokerMTT-specific mechanics, available resources, tournament time, and five-attempt constraints.

## Non-goals
- Do not pretend to enumerate every possible game state.
- Do not use an LLM as the numerical scoring authority.
- Do not silently substitute standard Balatro effects for custom JokerMTT effects.
- Do not present unverified interactions as confirmed.

## Core architecture
1. Catalog layer: versioned cards, consumables, enhancements, editions, rules, and source evidence.
2. State layer: deck composition, Joker lineup and order, editions, consumables, money, stage, shop, blind rules, attempts, time.
3. Rules layer: typed effect definitions and trigger conditions.
4. Scoring layer: deterministic hand evaluation and ordered Joker trigger execution.
5. Search layer: candidate generation, legal-action expansion, pruning, caching, and ranking.
6. Uncertainty layer: probability models for random packs, shop availability, and stochastic effects.
7. Explanation layer: trace each score and recommendation to the rule/effect that caused it.

## Scoring requirements
- Exact JokerMTT hand scoring order.
- Chips and Mult calculation.
- Joker ordering and retrigger sequencing.
- Card enhancements, editions, seals, and other modifiers where verified.
- Conditional effects and hand/deck restrictions.
- Destruction, creation, copying, and scaling effects.
- Big-number handling without numeric overflow.
- Traceable per-trigger score breakdown.

## Search methods
- Exhaustive enumeration for bounded small spaces.
- Beam search for broad multi-step route discovery.
- Branch-and-bound where valid upper bounds exist.
- Dynamic programming and memoization for repeated states.
- Monte Carlo for uncertain outcomes and random events.
- Heuristics only for ordering/prioritization, never as a replacement for exact scoring.

## Candidate evaluation
Each candidate should expose:
- Simulated damage and scoring trace.
- Feasibility from current state.
- Required Jokers, consumables, deck changes, and editions.
- Estimated steps and money required.
- Survival risk and time cost.
- Confidence / uncertainty labels.
- Alternatives and why they rank lower.

## Ranking objectives
- Maximum damage ceiling.
- Fastest route to E+.
- Highest probability of reaching E+.
- Lowest setup cost.
- Best expected tournament result across five attempts and 90 minutes.

The objective is multi-criteria. A configurable tournament score should balance damage ceiling, reachability, consistency, cost, time, and survival rather than optimizing damage alone.

## Validation gates
- Unit test each effect independently.
- Test interactions and trigger ordering.
- Golden tests against known game screenshots / hand outcomes.
- Property tests for invariants and no illegal state transitions.
- Regression tests for every fixed mismatch.
- Record predicted versus observed results from user-reported runs.

## Delivery stages
A. Define versioned typed effect schema.
B. Build exact scoring evaluator for verified core rules.
C. Add JokerMTT effect handlers incrementally.
D. Build state transition and legal action model.
E. Add candidate search and pruning.
F. Add stochastic outcome simulation.
G. Add tournament-aware ranking and explanations.
