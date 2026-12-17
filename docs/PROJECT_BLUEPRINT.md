# JokerMTT Strategy Lab — Project Blueprint

## Product identity

JokerMTT Strategy Lab is an advanced tournament strategy companion for the browser game JokerMTT (jokermtt.cc). It is not a Balatro application. Do not import Balatro card data, rules, scoring assumptions, or terminology unless the JokerMTT game itself explicitly uses them.

## Primary objective

Help the player maximize their highest single-hand damage across five tournament attempts within a 90-minute tournament window.

The application must optimize for the tournament objective, not merely long-run survival or generic build strength.

## Existing foundation

The current repository is a static HTML/CSS/JavaScript application with a JSON catalog.

Existing functionality documented in the current README:
- Track stage (ante-round) and money.
- Record goal, hand/deck focus, deck size, notes, and up to 20 key rank/suit targets.
- Track acquired Jokers and their order.
- Track Joker offers and typed Joker/Prop/Ghost booster packs.
- Rank shop decisions including buy, sell-to-upgrade, open pack, reroll, and save.
- Track Prop/Ghost inventory and pack picks.
- Compare special Rare–Legendary Joker choices at stages 3-3, 8-3, and 12-3.
- Save runs in browser storage and export/import JSON.
- Maintain a strategy log and explain recommendations.

Current catalog reported by README: 131 Jokers, 28 Prop cards, and 19 Ghost cards. Astrology cards are not yet cataloged as selectable cards. Existing card descriptions include source PDF/page references.

## Product principles

1. **Game-specific correctness:** all rules and effects must be verified against JokerMTT references or observed game behavior.
2. **Tournament-aware optimization:** account for five attempts, the 90-minute limit, and the value of the best single-hand damage result.
3. **Explainable recommendations:** show why an action is recommended, what assumptions it depends on, and what alternatives were considered.
4. **Deterministic core:** known mechanics and scoring calculations belong in tested code, not in an LLM's unverified memory.
5. **Uncertainty is explicit:** unknown shop contents, random outcomes, and unverified mechanics must be labeled as estimates.
6. **Offline-first and zero recurring cost:** the app must remain useful without a paid API, hosted database, or AI subscription.
7. **Responsive by design:** desktop and mobile are both supported from the start.
8. **Preserve working behavior:** improve the existing application incrementally; do not replace working features without regression tests.

## Main product areas

### 1. Run and tournament control
- Tournament timer and remaining-time tracking.
- Five-attempt ledger.
- Best-hand damage record for each attempt.
- Current run state, stage, money, Joker lineup, deck composition, inventory, and shop.
- Export/import and local persistence.

### 2. Complete game knowledge
- Jokers and their rarity/effects.
- Prop cards.
- Ghost cards.
- Astrology cards.
- Enhancements, editions, seals, ranks, suits, poker-hand effects, and relevant modifiers.
- Shop, pack, boss/blind, stage, and tournament rules.
- Source references, verification status, and game-version metadata for every entry.

### 3. Build laboratory
- Editable Joker lineup and ordering.
- Joker slot and edition tracking.
- Synergy and anti-synergy detection.
- Role coverage and build identity.
- Potential replacement analysis.
- Deck and target-card planning.

### 4. Scoring and damage engine
- Exact scoring pipeline based on JokerMTT rules.
- Trigger order and retriggers.
- Additive and multiplicative effects.
- Hand and card modifiers.
- Conditional, probabilistic, and stateful effects.
- Detailed scoring trace for every simulated hand.
- Confidence/verification labels where rules remain uncertain.

### 5. Shop and pack decision engine
- Compare buying, selling, rerolling, saving, and opening packs.
- Rank multiple choices when a pack allows multiple picks.
- Evaluate Prop, Ghost, Astrology, and Joker options.
- Include money, opportunity cost, remaining stages, build fit, and tournament time.

### 6. Tournament strategy optimizer
- Optimize the best single-hand damage, not only average score.
- Adapt to the five-attempt constraint and 90-minute clock.
- Compare conservative, high-variance, and high-ceiling decisions.
- Provide attempt-level strategy and time allocation.
- Avoid claiming a guaranteed result when outcomes depend on random events.

### 7. Learning and analytics
- Explain recommendations in plain language.
- Record decisions and observed outcomes.
- Compare predicted versus actual damage.
- Use recorded results to identify inaccurate assumptions and improve strategy weights without silently changing verified game rules.

## Visual direction

Hybrid design:
- Premium dark strategy dashboard for navigation, metrics, tables, and analysis.
- Game-inspired colorful card presentation for Joker, Prop, Ghost, and Astrology cards.
- High-contrast, readable typography.
- Responsive desktop and mobile layouts.
- Figma is the design source of truth; Canva is for supporting visual assets, not application logic.

## Zero-cost technology direction

- Frontend: semantic HTML, CSS, and modular JavaScript initially; migrate to a framework only when a measured need justifies it.
- Data: version-controlled JSON files in the repository.
- Persistence: browser localStorage/IndexedDB with JSON export/import.
- Tests: free local test tooling and browser automation where available.
- Version control: existing GitHub repository.
- Hosting: existing free static hosting option such as GitHub Pages or Cloudflare Pages.
- No paid AI API, database subscription, or paid hosting requirement.

## Delivery approach

Develop in small, verifiable batches. Each batch must:
1. State the scope and files affected.
2. Preserve existing behavior.
3. Include tests or a manual verification plan.
4. Be checked on desktop and mobile.
5. Be committed with a clear message.
6. Update this documentation when architecture or rules change.

## Explicit non-goals

- Do not build a Balatro clone or Balatro deck builder.
- Do not assume Balatro scoring, Joker behavior, or card pools apply.
- Do not require paid services for core functionality.
- Do not claim that an estimated strategy guarantees E+ damage.
