# JokerMTT Scoring Engine v0.1

## Scope

The simulator calculates one entered hand using the saved Build Laboratory Joker lineup, exact entered playing cards, held cards, and live run context. It is deliberately separate from the run tracker: a simulation does not advance a round, spend money, use a consumable, or mutate the saved build.

## Calculation model

The engine applies the standard Balatro-compatible level-one poker hand baselines and hand-level increments, then evaluates card scoring effects and Joker effects. It records a left-to-right Joker trace. JokerMTT's custom card descriptions remain authoritative wherever they differ from standard rules.

The engine includes hand detection through Straight Flush plus the documented secret hands Five of a Kind, Flush House, and Flush Five. It supports four-card Straight/Flush rules where Four Fingers is present, suit grouping from Smeared Joker, face-card treatment from Pareidolia, face-down Ace handling from Sailor Moon, and the Two Pair-to-Four-of-a-Kind rule from Two Pair.

## Joker rules included in this first pass

The rule adapters include the catalog-described scoring effects for:
- Common direct-scoring and hand-condition cards: Killer, Big Eater, Smiley Face, Bull, Cavendish, Ice Cream, Gros Michel, Scary Face, Droll Joker, Crazy Joker, Mad Joker, Zany Joker, Jolly Joker, Gluttonous Joker, Lusty Joker.
- Uncommon / stateful cards: Precision Bet, Showhand, Geometric Amplification, Clay Miner, Magic Mask, Sailor Moon, Two Pair, Three-Sword Style, Bootstraps, Sock and Buskin, Acrobat, Spare Trousers, Popcorn, Baseball Card, Stone Joker, Fortune Teller, Erosion, Card Sharp, Constellation, Pareidolia, Fibonacci, Smeared Joker, Ceremonial Dagger, Four Fingers, and Four-Stroke Engine.
- Rare cards: Trapeze Artist, Ride the Bus, Pi, Hat Trick, Refrigerator, Driver's License, Stuntman, The Tribe, The Order, The Family, The Trio, The Duo, Hologram, Diamond Joker, Rare Killer, Ouroboros, and Rainbow Island.
- Edition Joker: per-Joker edition multipliers from the JokerMTT catalog.

Some supported Jokers depend on current run counters (for example Magic Mask, Popcorn, Ice Cream, Hologram, Constellation, or Driver's License). Enter their actual live counter in the Joker State JSON instead of relying on the starting-value default. Joker state overrides can also be carried inside a saved slot's \`state\` object.

## Card effects included

- Tump Card: when all played and held cards are Base or Tump enhancements, each scoring Tump Card trigger gives +50 Chips, +20 Mult, and X2 Mult.
- Score Card: +30 Chips.
- Mult Card: +4 Mult.
- Lucky Card: 1/5 chance +20 Mult and 1/10 chance +$10 per scoring trigger.
- Glass Card: X2 Mult and 1/4 chance to self-destruct after scoring.
- Steel Card: X1.5 Mult while held in hand.
- Gold Card: +$3 when held at the end of the round.
- Stone Card: +50 Chips and no rank/suit.
- Wild Card: may match any suit for Flush detection and suit-based effects.
- Shadow Card: 1/2 chance to add two extra scoring triggers.
- Quantum Card: 1/5 chance to add one extra scoring trigger.
- Beast Tamer level 1: X1.5 Mult when scored or held; level 2 is blocked pending its exact source effect.
- Red Seal: one additional trigger.
- Gold Seal: +$3 on its first scoring trigger, then +$1 for each repeated trigger.
- Black Seal: each successful trigger has a 1/4 chance to create another trigger, chained up to three extra triggers per card.

Chance outcomes are sampled using the injected random function and written into the result. A warning states when the score includes sampled random results. This is one possible roll, not a probability-weighted expected value.

## Explicitly blocked or limited

The final score is withheld (\`score: null\`) when the selected lineup or entered cards require a rule that is not yet reliable enough:
- Continuous Strike when a Four of a Kind is played during the first round: the screenshot confirms it gains X1 Mult, but does not establish whether the increase applies to the same hand or the next hand. Yorick's threshold display reads `20[0]` and `100[0]`, which is not safe to normalize to a numeric threshold; Blueprint / Brainstorm ability copying is marked Incompatible.
- Beast Tamer level 2.
- Any unrecognized Joker, playing-card rank, suit, edition, seal, or generic \`Other\` enhancement.
- A face-down, unenhanced card that Transform! may randomly edition on the first hand of the round, until its actual edition is entered.

Three-Sword Style is implemented as a Three of a Kind hand label with +3 hand levels. The source does not specify how the scoring-card subset is reselected, so the engine preserves the original hand's detected scoring-card subset and discloses that assumption. Ouroboros is implemented by moving the fifth played card to the front of the scoring-trigger order when exactly five cards are played; its screenshot says the final card is treated as the first card.

Magician, Star Wish, Astronomer, Cartomancer, Merry Andy, Certificate, Trading Card, Luchador, Marble Joker, Invisible Joker, Chicot, and Perkeo are state/deal/shop/economy effects. They do not directly change this entered hand's scoring calculation. The simulator discloses this rather than trying to recreate dealing, shop, or blind-selection events.

Boss Blind modifiers are not comprehensively simulated. Enter card debuff states as they are actually resolved, and do not treat this simulator as a replacement for live Boss Blind inspection.

## Input requirements

- Enter the cards actually played, with rank, suit, enhancement, edition, seal, face-down state, and debuffed state.
- Enter held cards separately; this is required for Steel and other held-card effects.
- Provide the exact hand level and run counters.
- For dynamic Jokers, use a JSON object keyed by exact Joker ID, e.g.:

\`\`\`json
{
  "joker-popcorn": {"currentMult": 25},
  "joker-ice-cream": {"currentChips": 80},
  "joker-trapeze-artist": {"currentXMult": 2.5},
  "joker-hologram": {"currentXMult": 3.25}
}
\`\`\`

Only enter a value that matches the current game state. Incorrect or stale counters make the result incorrect even when the underlying rule adapter is supported.

## Tests

Run all three suites with Node.js 20 or later:

\`\`\`sh
node --test tests/build-lab-engine.test.mjs tests/scoring-engine.test.mjs tests/strategy-brain.test.mjs
\`\`\`

GitHub Actions checks module syntax and runs these tests on Build Laboratory, scoring-engine, and Strategy Brain changes.
