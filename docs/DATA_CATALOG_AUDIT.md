# JokerMTT Strategy Lab — Data Catalog Audit

## Current documented catalog

The repository README reports:
- 131 Joker cards
- 28 Prop cards
- 19 Ghost cards
- Astrology cards are not currently cataloged as selectable cards

The current card data file is `data/cards.json`. Existing entries include a stable ID, type, rarity, name, description, related text, and source PDF/page reference.

## Required catalog categories

| Category | Current status | Required work |
|---|---|---|
| Jokers | 131 documented | Audit completeness, structured effects, interactions |
| Prop cards | 28 documented | Audit completeness and structured actions |
| Ghost cards | 19 documented | Audit completeness and structured actions |
| Astrology cards | Not selectable in current catalog | Collect source evidence and add verified entries |
| Game modifiers | Partial/unclear | Document relevant editions, seals, hand/deck effects |
| Boss/blind rules | Needs audit | Record each modifier and its strategic impact |
| Tournament rules | Partial | Verify five attempts, 90-minute limit, and result calculation |

## Data quality requirements

Every card entry should eventually have:
- stable unique ID
- canonical category
- canonical display name
- exact source effect wording
- normalized structured effect (only when understood)
- trigger timing
- target scope
- additive/multiplicative behavior
- stacking/duplication behavior
- random chance, if explicitly known
- restrictions and exclusions
- source document and page/screenshot reference
- verification status: unverified, transcribed, tested, verified
- game version or capture date

## Important distinction

The current descriptions are useful transcriptions for run planning. They are not automatically executable rules. A description must be reviewed and translated into a structured effect only when its trigger, timing, target, and stacking behavior are clear.

## Initial audit tasks

1. Parse and count all records in `data/cards.json`.
2. Check duplicate IDs and duplicate names.
3. Check category and rarity values.
4. Check that every record has a source reference.
5. Identify missing Astrology entries.
6. Identify descriptions that mention another card or effect.
7. Create a review queue for ambiguous or stateful effects.
8. Preserve original wording when adding normalized rules.
