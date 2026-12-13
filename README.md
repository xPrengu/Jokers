# JokerMTT Builder

A static run tracker and shop planner for JokerMTT. It is designed for GitHub Pages and uses only HTML, CSS, JavaScript, and a JSON card catalog.

## Features

- Record a run's round, coins, goal, configurable base Joker slots (Negative editions add slots), current Joker offers, and typed booster offers.
- Keep acquired Jokers through every round until they are sold or a new run starts. Choose a row, grid, or scrollable row layout, and move Jokers left or right to set their order.
- Track as many as eight Joker offers and eight booster offers. Booster types are fixed to Joker, Prop, or Ghost; names cannot be entered. Each type only accepts matching catalog cards.
- Estimate a hand score from manually entered Chips × final Mult. This calculator does not simulate each Joker's trigger logic.
- Search card names and effect text across 131 Jokers, 28 Prop cards, and 19 Ghost cards.
- Configure each typed booster pack from 1 to 8 choices and select any number up to the configured pick count, including cases such as 5 choose 2. Skip an opened pack without recording picks if needed.
- Keep the run in browser storage, or export/import it as JSON. **New run** clears the active run in that browser.
- Advance rounds while preserving the acquired build and inventory; refresh the shop offers for the new round.
- Show transparent role coverage and heuristic offer fit based on recorded effect text, build themes, and affordability.

The catalog includes source PDF/page references for visual confirmation. Astrology cards are not cataloged as selectable cards; Prop/Ghost effect descriptions may mention creating one.

## Publish with GitHub Pages

1. Open this repository's **Settings → Pages**.
2. Under **Build and deployment**, select **Deploy from a branch**.
3. Select the `main` branch and `/ (root)` folder, then save.
4. After GitHub Pages finishes its first deployment, open the URL shown on that settings page.

The site requests `data/cards.json`, so view it through GitHub Pages or a local web server rather than opening `index.html` directly as a `file://` URL.

## Strategy notes

The current advisor is an explainable heuristic, not an exact scoring simulator. It identifies broad scoring roles (Scores/chips, Mult, X Mult, economy, scaling, and triggers), matches text themes, and considers affordability. It does not calculate a guaranteed E+ result or apply pack effects to the deck. Exact optimization needs the game's scoring order, hand and deck state, card trigger timing, and effect-specific reset rules represented as structured data.

## Card catalog sources

- `Common (1).pdf`, `Umcommon (1).pdf`, `Rare (1).pdf`, and `Legendary (1).pdf` supplied by the user.
- `JokerMTT_Ghost_and_Prop_Card_Catalog.pdf` created from the supplied Prop/Ghost screenshots.

Descriptions are transcriptions for run planning; check the referenced source page when exact wording matters.

