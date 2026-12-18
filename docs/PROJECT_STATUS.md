# JokerMTT Strategy Lab — Project Status

## Current phase
Phase 1 — Visual identity and design system.

## Confirmed foundation
- Existing repository: xPrengu/Jokers.
- Current catalog: 75 active Jokers, with older entries retained as retired history; Prop and Ghost catalogs are already present.
- The current app is a static HTML/CSS/JavaScript application with local persistence.
- New Figma design file created: https://www.figma.com/design/woIxcpEPEpeiZATgqFf2zV
- Canva project folder created: https://www.canva.com/folder/FAHeDkn7V90

## Figma progress
- Foundations board created.
- Desktop dashboard created (1440 × 1000).
- Mobile dashboard created (390 × 844).
- Five reusable component primitives created.
- Color and spacing variable collections created.
- Visual validation screenshot captured for the desktop and mobile dashboards.

## Important implementation note
The existing application currently uses a different green/bronze theme. The new Figma design introduces a graphite/mint/gold system. Do not replace the live app theme until the Figma screens and component states have been reviewed and the design-to-code mapping is ready.

## Next tasks
1. Complete component variants and remaining screen designs.
2. Review Figma edit permissions and confirm the intended editable workspace/seat.
3. Implement the approved visual system in the existing app.
4. Build the verified scoring engine and typed effect schema.
5. Add strategy search and tournament-aware optimization.

## Engineering rules
- Preserve existing working features.
- Do not guess custom JokerMTT card effects.
- Keep all recommendations explainable and label uncertainty.
- Keep numerical scoring deterministic and testable.
- Keep core functionality free of paid APIs.
- Never claim an E+ route is guaranteed unless the game state and all requirements are proven.
