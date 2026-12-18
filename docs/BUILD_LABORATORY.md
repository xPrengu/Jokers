# Build Laboratory v0.1

## Scope
A standalone responsive build editor added alongside the existing run tracker. It reads the current card catalog and keeps build drafts locally in the browser. It does not replace the run tracker or claim to simulate damage.

## Implemented features
- Search current active Jokers, Prop cards, and Ghost cards by name, effect, and related text.
- Filter Jokers by rarity.
- Create a five-slot default Joker lineup; add, replace, remove, and reorder cards using buttons or drag-and-drop.
- Change each Joker's edition.
- Track hand focus, remaining deck size, notes, and up to 20 rank/suit/enhancement/seal targets.
- Plan Prop and Ghost consumables separately from owned inventory.
- Show composition counts and card source references.
- Save locally, export JSON, and import JSON.
- Responsive desktop and mobile presentation.

## Explicit limitation
The catalog stores effect descriptions as source-backed text, not structured executable scoring rules. Therefore Build Laboratory intentionally displays no estimated or exact damage. Joker trigger order is a lineup preview only. The scoring engine must not calculate damage until effect timing, trigger semantics, stacking, and interactions are encoded and tested against observed JokerMTT outcomes.

Astrology cards are not yet a selectable catalog category. The UI marks them as pending instead of inventing entries.

## Files
- \`build-lab.html\`
- \`build-lab.css\`
- \`build-lab.js\`
- \`build-lab-engine.mjs\`
- \`tests/build-lab-engine.test.mjs\`

## Local testing
Run pure-logic tests with:
\`\`\`sh
node --test tests/build-lab-engine.test.mjs
\`\`\`

Serve the repository root over HTTP (for example, \`python -m http.server 8000\`) or deploy with GitHub Pages. Do not open the page via \`file://\`, because the page fetches \`data/cards.json\`.
