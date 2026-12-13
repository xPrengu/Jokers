# JokerMTT Builder

A static run tracker and shop planner for JokerMTT. It is designed for GitHub Pages and uses only HTML, CSS, JavaScript, and a JSON card catalog.

## Features

- Record a run's ante-round stage, coins, goal, hand/deck plan, deck size and notes, configurable base Joker slots (Negative editions add slots), current Joker offers, and typed booster offers.
- Keep acquired Jokers through every round until they are sold or a new run starts. Choose a row, grid, or scrollable row layout, and move Jokers left or right to set their order.
- Track as many as eight Joker offers and eight booster offers. Booster types are fixed to Joker, Prop, or Ghost; names cannot be entered. Each type only accepts matching catalog cards.
- Get a ranked next-move recommendation that compares buying, selling to buy an upgrade, opening a typed pack, rerolling, or saving for the next stage.
- Search card names and effect text across 131 Jokers, 28 Prop cards, and 19 Ghost cards.
- Configure each typed booster pack from 1 to 8 choices and select any number up to the configured pick count, including cases such as 5 choose 2. Skip an opened pack without recording picks if needed.
- Keep the run in browser storage, or export/import it as JSON. **New run** clears the active run in that browser.
- Advance stages while preserving the acquired build, inventory, and decision history; refresh shop offers for the new stage.
- At stages 3-3, 8-3, and 12-3, enter three free Rare–Legendary Joker choices, compare them, and take one before advancing.
- Rank entered Prop/Ghost/Joker pack choices for the configured pick count, including multi-pick packs. Deck manipulation effects consider deck size and the selected hand/deck plan.
- Show role coverage, long-term scaling value, costs, selling alternatives, and the effect text behind each recommendation.

The catalog includes source PDF/page references for visual confirmation. Astrology cards are not cataloged as selectable cards; Prop/Ghost effect descriptions may mention creating one.

## Publish with GitHub Pages

1. Open this repository's **Settings → Pages**.
2. Under **Build and deployment**, select **Deploy from a branch**.
3. Select the `main` branch and `/ (root)` folder, then save.
4. After GitHub Pages finishes its first deployment, open the URL shown on that settings page.

The site requests `data/cards.json`, so view it through GitHub Pages or a local web server rather than opening `index.html` directly as a `file://` URL.

## Strategy notes

The advisor is an explainable strategy estimate, not a guarantee of E+ damage. It compares the entire currently recorded shop state using the supplied effect catalog, role coverage, hand focus, deck notes and size, stage remaining, prices, reserve, and Joker slot cost. Pack contents and reroll odds stay uncertain until the visible cards are recorded. Individual playing cards and their editions/seals are not represented as a full card-by-card deck, so destructive or conversion effects need the user's deck notes and in-game judgment.

## Card catalog sources

- `Common (1).pdf`, `Umcommon (1).pdf`, `Rare (1).pdf`, and `Legendary (1).pdf` supplied by the user.
- `JokerMTT_Ghost_and_Prop_Card_Catalog.pdf` created from the supplied Prop/Ghost screenshots.

Descriptions are transcriptions for run planning; check the referenced source page when exact wording matters.

