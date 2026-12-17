# JokerMTT Strategy Lab — Engine Architecture

## Architecture rule

The engine must model JokerMTT as it is actually implemented. Balatro-like terms in the current UI or card descriptions are not sufficient evidence that the underlying rules are identical.

## Core modules

### Game data registry
Loads validated catalog records from version-controlled JSON. Each record should include:
- stable ID
- category and subtype
- display name
- exact effect text
- structured effect definition when known
- rarity/cost/eligibility fields when known
- source reference
- verification status
- applicable game version
- notes and known interactions

### Run state
Represents the current observed game state:
- stage and round
- money and reroll cost
- tournament attempt number
- tournament time remaining
- owned Joker lineup and order
- Joker slots and editions
- deck size and tracked cards
- hand focus
- Prop/Ghost/Astrology inventory
- visible shop and pack offers
- boss/blind or stage modifiers when applicable
- decision and outcome history

Do not infer hidden state when it has not been entered or observed.

### Scoring engine
A deterministic evaluator that accepts a run snapshot and a proposed hand/build, then returns:
- total damage/score
- component breakdown
- ordered trigger log
- effects activated and skipped
- retrigger count
- random branches or probability ranges
- assumptions and unresolved rules

The scoring sequence must be established from JokerMTT evidence and tests. Do not hard-code a Balatro sequence by analogy.

### Synergy evaluator
Represent known relationships as structured rules:
- positive synergy
- conditional synergy
- conflict or anti-synergy
- duplication/copy interaction
- trigger/retrigger interaction
- resource/economy interaction
- deck-thinning or target-card interaction

A synergy rule must cite its source or test case and state its conditions.

### Decision evaluator
Generate legal candidate actions from the visible state:
- buy an offer
- sell an owned Joker
- replace a Joker
- reorder lineup
- choose one or more pack cards
- reroll
- save money
- use an inventory card
- advance stage

Score each candidate against the selected objective and report the assumptions. The evaluator must distinguish exact consequences from estimated future value.

### Tournament optimizer
Optimize for the tournament's actual objective:
- best single-hand damage across five attempts
- 90-minute total time budget
- attempt-specific setup and reset costs
- risk and variance
- opportunity cost of time spent comparing or entering data

Provide a ranked recommendation and at least one viable alternative when useful.

## Search and optimization approach

Start with bounded candidate generation and transparent heuristics. Add deeper search only after the deterministic evaluator is correct.

Recommended progression:
1. Rule-based scoring of known cards and effects.
2. Candidate lineup enumeration within current slot limits.
3. Shop action comparison.
4. Limited lookahead across the next stage or shop.
5. Monte Carlo evaluation for verified random mechanics.
6. Tournament-level allocation across five attempts.

Every search result should expose:
- objective optimized
- state snapshot used
- candidate actions considered
- constraints
- expected value or score range
- confidence level
- reason for ranking

## Randomness and uncertainty

Never convert an unknown random mechanic into a made-up probability. Store probability only when supported by a source or observed sample. Use expected value and range when possible; label empirical estimates separately from known game rules.

## AI boundary

An AI assistant may:
- explain structured engine output
- summarize strategy trade-offs
- help classify newly documented effects for human review
- propose candidate synergies for testing

An AI assistant must not:
- invent card effects
- override deterministic scoring
- silently edit verified rules
- describe estimated outcomes as guaranteed
- make paid API access mandatory

## Performance

The core scoring evaluator should be local and fast. Cache immutable card definitions and avoid network requests during scoring. Long-running search should support limits and progress indicators so mobile devices remain responsive.
