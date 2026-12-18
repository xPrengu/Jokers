# JokerMTT Strategy Lab — Design System v0.1

## Product direction
A premium, dark, data-dense strategy command center for JokerMTT. The interface must feel like a tactical card-game laboratory rather than a generic admin dashboard.

## Design principles
1. Information hierarchy first: the next useful decision must be immediately visible.
2. Evidence over decoration: estimated, verified, and unknown information must be visually distinct.
3. Responsive by default: desktop uses persistent navigation and multi-column analysis; mobile uses compact cards and bottom navigation.
4. Reusable components: repeated patterns must be represented by design tokens and Figma components.
5. Accessible contrast and legible small-screen typography.

## Visual language
- Background: deep graphite / near-black.
- Surfaces: layered blue-gray graphite panels.
- Primary accent: restrained mint green for active, positive, and ready states.
- Secondary accent: warm gold for targets and high-priority values.
- Information accent: cool blue.
- Legendary / special accent: violet.
- Rarity colors remain semantically distinct and must not be used as generic decoration.

## Figma file
[JokerMTT Strategy Lab — Product Design System](https://www.figma.com/design/woIxcpEPEpeiZATgqFf2zV)

Pages:
- 00 — Foundations
- 01 — Desktop Dashboard
- 02 — Mobile Dashboard
- 03 — Components

Initial Figma assets:
- Foundations board and color/spacing variable collections.
- Desktop dashboard frame (1440 × 1000).
- Mobile dashboard frame (390 × 844).
- Five reusable component primitives: primary button, tournament metric, empty Joker slot, ranked recommendation, compact Joker card.

## Token direction
Colors:
- bg/canvas: #090C10
- bg/sidebar: #101720
- surface/primary: #131B25
- surface/raised: #192431
- border/default: #2B3948
- text/primary: #F0F3F5
- text/secondary: #9EABB8
- accent/green: #63DE94
- accent/gold: #F0C76E
- accent/blue: #61B8E8
- accent/violet: #C571D1

Spacing scale (px): 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96.

## Dashboard structure
Desktop:
- Sidebar navigation: Overview, Build Laboratory, E+ Explorer, Scoring Simulator, Card Library, Tournament.
- Tournament KPIs: attempt, time remaining, best hand, target.
- Active Joker lineup and ordering.
- Strategy Brain recommendation panel.
- Build-family discovery panel.
- Five-attempt tournament tracker.

Mobile:
- Compact brand/status header.
- Time and best-hand KPIs.
- Joker lineup card.
- Strategy recommendation card.
- Build-family summary.
- Bottom navigation.

## Component requirements
- Buttons: primary, secondary, quiet, destructive, disabled, loading.
- Joker card: rarity, image/artwork, name, effect, active/retired state.
- Joker slot: empty, occupied, selected, draggable, locked.
- Recommendation: rank, build title, rationale, estimated score, confidence, cost, tradeoff.
- Metric tile: label, value, state, optional trend.
- Consumable tile: token category, effect, target, availability.
- Tournament attempt tile: unused, active, completed, failed, best.
- Evidence label: verified, estimated, unknown, simulated.

## Design-to-code contract
- CSS custom properties mirror Figma variable names.
- Component names in code should correspond to Figma component names.
- No score or recommendation should be rendered as factual unless the scoring engine has produced it.
- Placeholder card art and example build names must be clearly marked as illustrative until bound to real data.

## Next design tasks
1. Review visual composition and text sizes in Figma.
2. Add occupied Joker card variants and rarity variants.
3. Add Build Laboratory, E+ Explorer, Scoring Simulator, Card Library, and Tournament screens.
4. Add interaction states and mobile navigation details.
5. Implement the approved design in the existing web app.
