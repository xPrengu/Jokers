# JokerMTT Strategy Lab — Initial Repository Audit

Audit date: 2026-12-17

## Repository inspected

- Repository: `xPrengu/Jokers`
- Default branch: `main`
- Existing application: static HTML, CSS, and JavaScript
- Main files inspected: `README.md`, `index.html`, `app.js`, `styles.css`, and `data/cards.json`

The existing project is the correct foundation. This work extends `xPrengu/Jokers`; it does not create a Balatro project or replace the existing application.

## Catalog validation

A machine-readable audit of `data/cards.json` found:

| Category | Records |
|---|---:|
| Joker | 131 |
| Prop | 28 |
| Ghost | 19 |
| **Total** | **178** |

Validation results:
- Duplicate IDs: 0
- Duplicate names within the same category: 0
- Records missing a source reference: 0
- Current catalog fields: `id`, `type`, `rarity`, `name`, `description`, `related`, `source`

Astrology does not currently exist as its own selectable category. Five existing records mention Astrology in their description or related text: Astronomer, Constellation, Celestial Gravity, Echo Blessing, and Blue Brand. These references are not a complete Astrology catalog.

## Existing application baseline

The current app already contains a meaningful run tracker and shop planner. It supports stage/money entry, Joker lineup management, shop offers, typed booster packs, inventory, milestone choices, recommendations, local persistence, and JSON export/import.

The current README describes the advisor as an explainable estimate rather than a guarantee. It also states that pack contents and reroll odds remain uncertain until visible options are entered.

## Known foundation gaps

1. Tournament-level state is not yet documented in the current UI baseline: five-attempt ledger, 90-minute clock, and best single-hand damage aggregation need explicit implementation/audit.
2. Astrology requires a sourced catalog and verification.
3. The current catalog is primarily descriptive text. It needs structured effect definitions before it can power an exact simulator.
4. Boss/blind adaptation and full deck-thinning decisions need a verified rules model.
5. Recommendations need a measurable confidence/uncertainty model and predicted-versus-actual outcome tracking.
6. Current UI and logic are concentrated in a small number of files; modularization should be incremental and protected by regression tests.

## Next engineering sequence

1. Add tournament state and attempt history without breaking existing run persistence.
2. Add data validation tooling for the card catalog.
3. Expand sourced Astrology and game-rule references.
4. Define a typed effect schema and migrate only verified effects.
5. Build scoring trace tests before extending strategy search.
6. Improve the design system and responsive UI after the core data contracts are stable.
