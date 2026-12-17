# JokerMTT Strategy Lab — Quality Gates

No feature is complete merely because its interface renders.

## Data gates
- All card IDs are unique.
- Every card has a valid category and non-empty name.
- Original effect wording is preserved.
- Source references are retained.
- Unverified mechanics are visibly marked.
- Astrology and other missing categories are not represented as complete until sourced.

## Scoring gates
- Each implemented effect has at least one unit test.
- Trigger timing is tested.
- Joker ordering is tested where order matters.
- Copying and retriggering are tested independently and together.
- Additive and multiplicative effects are tested.
- Conditional effects are tested both when true and false.
- Random effects return a supported probability/range or an explicit unknown.
- The scoring trace reconciles with the final result.

## Decision gates
- Only legal actions are recommended.
- Buying, selling, rerolling, opening packs, and saving are compared consistently.
- Multi-pick packs respect their pick limits.
- Recommendations account for current money and slot capacity.
- Estimates are clearly separated from exact known consequences.
- The user can inspect why an action ranked first.

## Tournament gates
- Five attempts can be recorded independently.
- The 90-minute timer and remaining time are visible.
- The best single-hand damage is calculated correctly.
- Attempt history survives refresh and export/import.
- Time-consuming analysis does not block normal run tracking.

## Interface gates
- All controls have working actions.
- No dead buttons or placeholder controls in a release.
- Desktop and mobile layouts are checked.
- Keyboard and touch interactions work.
- Dialogs and side panels remain usable on narrow screens.
- Important state is not lost when changing views.

## Release gates
- Existing features pass regression checks.
- Data loads without console errors.
- A clean browser can start a new run.
- Export/import round-trip preserves state.
- The deployed build is checked on desktop and Android.
- Release notes identify changed behavior and known limitations.
