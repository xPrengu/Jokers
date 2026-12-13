const STORAGE_KEY = 'jokermtt-builder-run-v1';
const EDITIONS = ['Base', 'Foil', 'Holographic', 'Polychrome', 'Negative'];
const PACK_TYPES = ['Joker', 'Prop', 'Ghost'];

let library = [];
let state = null;
let pickerContext = null;
let activePackIndex = 0;
let toastTimer = 0;

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const esc = (value = '') => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const byId = new Map();

function blankPack(type = 'Prop', price = 4) {
  return { type, price, offerCount: 3, chooseCount: 1, options: [null, null, null], selected: [], status: 'sealed' };
}

function freshState(runNumber = 1) {
  return {
    version: 1,
    runNumber,
    round: 1,
    money: 9,
    goal: 'E+ damage',
    ownedLayout: 'row',
    baseSlots: 5,
    owned: Array.from({length: 5}, () => null),
    shop: {
      jokers: [{cardId: null, price: 6, purchased: false}, {cardId: null, price: 5, purchased: false}],
      packs: [blankPack('Joker'), blankPack('Prop')]
    },
    inventory: [],
    customCards: [],
    scoreCalc: {chips: 0, mult: 1}
  };
}

function normalizeState(value) {
  const fallback = freshState(Number(value?.runNumber) || 1);
  if (!value || typeof value !== 'object') return fallback;
  const result = {...fallback, ...value};
  result.runNumber = Math.max(1, Number(result.runNumber) || 1);
  result.round = Math.max(1, Number(result.round) || 1);
  result.money = Math.max(0, Number(result.money) || 0);
  result.baseSlots = clamp(result.baseSlots, 1, 12, 5);
  delete result.blind;
  if (result.goal === 'Survive next blind') result.goal = 'Survive next round';
  result.goal = ['E+ damage','Survive next round','Build economy','Scale long term'].includes(result.goal) ? result.goal : 'E+ damage';
  result.ownedLayout = ['row','grid','scroll'].includes(result.ownedLayout) ? result.ownedLayout : 'row';
  result.owned = Array.isArray(result.owned) ? result.owned.slice(0, 24) : fallback.owned;
  while (result.owned.length < result.baseSlots) result.owned.push(null);
  result.shop = {...fallback.shop, ...(result.shop || {})};
  result.shop.jokers = Array.isArray(result.shop.jokers) ? result.shop.jokers.slice(0, 8) : fallback.shop.jokers;
  while (result.shop.jokers.length < 2) result.shop.jokers.push({cardId:null,price:6,purchased:false});
  delete result.shop.voucher;
  result.shop.packs = Array.isArray(result.shop.packs) ? result.shop.packs.slice(0, 8) : fallback.shop.packs;
  while (result.shop.packs.length < 2) result.shop.packs.push(blankPack(result.shop.packs.length === 0 ? 'Joker' : 'Prop'));
  result.shop.packs = result.shop.packs.map(pack => {
    const offerCount = clamp(pack.offerCount, 1, 8, 3);
    const options = Array.isArray(pack.options) ? pack.options.slice(0, offerCount) : [];
    while (options.length < offerCount) options.push(null);
    const migratedType = PACK_TYPES.includes(pack.type) ? pack.type : /ghost/i.test(pack.name || '') ? 'Ghost' : /joker/i.test(pack.name || '') ? 'Joker' : 'Prop';
    return {...blankPack(migratedType), type:migratedType, price:Math.max(0,Number(pack.price)||0), offerCount, chooseCount: clamp(pack.chooseCount, 1, offerCount, 1), options, selected: Array.isArray(pack.selected) ? pack.selected.filter(n => Number.isInteger(n) && n >= 0 && n < offerCount) : [], status: ['sealed','open','done'].includes(pack.status) ? pack.status : 'sealed'};
  });
  result.inventory = Array.isArray(result.inventory) ? result.inventory : [];
  result.customCards = Array.isArray(result.customCards) ? result.customCards : [];
  result.scoreCalc = {chips:Math.max(0,Number(value.scoreCalc?.chips)||0),mult:Math.max(0,Number(value.scoreCalc?.mult??1)||0)};
  return result;
}

function clamp(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(number)));
}

function persist() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
  catch { showToast('Could not save in this browser. Export the run to keep a copy.'); }
}

function cardById(id) { return byId.get(id) || state?.customCards.find(card => card.id === id) || null; }
function ownedCards() {
  return state.owned.map(slot => {
    const card = slot && cardById(slot.cardId);
    return card ? {...card, edition:slot.edition || 'Base'} : null;
  }).filter(Boolean);
}
function allCards() { return [...library, ...state.customCards]; }
function syncOwnedCapacity() {
  const occupied = state.owned.filter(Boolean);
  const negativeSlots = occupied.filter(slot => slot.edition === 'Negative').length;
  const target = state.baseSlots + negativeSlots;
  if (occupied.length > target || state.owned.slice(target).some(Boolean)) return false;
  state.owned = state.owned.slice(0, target);
  while (state.owned.length < target) state.owned.push(null);
  return true;
}

function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2400);
}

function render() {
  renderRun();
  renderScoreCalc();
  renderOwned();
  renderOffers();
  renderPacks();
  renderInventory();
  renderAdvisor();
}

function renderRun() {
  $('#runBadge').textContent = `RUN ${String(state.runNumber).padStart(2, '0')}`;
  $('#roundInput').value = state.round;
  $('#moneyInput').value = state.money;
  $('#goalInput').value = state.goal;
  $('#shopRound').textContent = state.round;
  $('#goalSummary').textContent = state.goal;
}

function formatScore(value) {
  if (!Number.isFinite(value)) return 'Beyond number range';
  if (value !== 0 && Math.abs(value) >= 1e9) return value.toExponential(3).replace('e+', 'e');
  return new Intl.NumberFormat('en', {maximumFractionDigits: 2}).format(value);
}

function renderScoreCalc(updateInputs = true) {
  if (updateInputs) {
    $('#scoreChipsInput').value = state.scoreCalc.chips;
    $('#scoreMultInput').value = state.scoreCalc.mult;
  }
  const total = state.scoreCalc.chips * state.scoreCalc.mult;
  $('#scoreTotal').textContent = formatScore(total);
  $('#scoreTargetStatus').textContent = 'Chips × Mult · manual estimate';
}

function renderOwned() {
  $('#ownedSlots').dataset.layout = state.ownedLayout;
  $('#ownedLayoutInput').value = state.ownedLayout;
  $('#baseSlotsInput').value = state.baseSlots;
  const negativeSlots = state.owned.filter(slot => slot?.edition === 'Negative').length;
  $('#slotNote').textContent = `${state.baseSlots} base + ${negativeSlots} Negative bonus${negativeSlots === 1 ? '' : 'es'} · ${state.owned.length} total`;
  $('#ownedSlots').innerHTML = state.owned.map((slot, index) => {
    const card = slot && cardById(slot.cardId);
    if (!card) return `<article class="owned-slot empty"><div class="slot-topline"><span>JOKER SLOT ${index + 1}</span><span>EMPTY</span></div><button class="empty-slot-button" type="button" data-open-owned="${index}"><span class="plus-mark">+</span><strong>Add a Joker</strong><small>Search the card library</small></button></article>`;
    return `<article class="owned-slot"><div class="slot-topline"><span>JOKER SLOT ${index + 1}</span><button class="icon-button" type="button" data-remove-owned="${index}" aria-label="Remove ${esc(card.name)}" style="width:25px;height:25px;font-size:16px">×</button></div><button class="joker-face" type="button" data-open-owned="${index}"><span class="joker-glyph">${esc(card.name.slice(0,1))}</span><strong>${esc(card.name)}</strong><span class="rarity">${esc(card.rarity || 'Joker')} · ${esc(slot.edition || 'Base')}</span><p>${esc(card.description)}</p></button><div class="slot-actions"><button class="move-button" type="button" data-move-owned="${index}" data-move-delta="-1" aria-label="Move ${esc(card.name)} left" ${index === 0 ? 'disabled' : ''}>←</button><select data-owned-edition="${index}" aria-label="${esc(card.name)} edition">${EDITIONS.map(edition => `<option ${edition === (slot.edition || 'Base') ? 'selected' : ''}>${edition}</option>`).join('')}</select><button class="move-button" type="button" data-move-owned="${index}" data-move-delta="1" aria-label="Move ${esc(card.name)} right" ${index === state.owned.length - 1 ? 'disabled' : ''}>→</button><input class="sell-value" data-sell-value="${index}" type="number" min="0" step="1" value="${Math.max(0, Number(slot.sellValue ?? 1))}" aria-label="Sell value"><button class="tiny-button" type="button" data-sell-owned="${index}">Sell</button></div></article>`;
  }).join('');
}

function renderOffers() {
  $('#jokerOffers').innerHTML = state.shop.jokers.map((offer, index) => {
    const card = offer.cardId && cardById(offer.cardId);
    const disabled = offer.purchased;
    const remove = state.shop.jokers.length > 2 ? `<button class="icon-button remove-offer" type="button" data-remove-offer="${index}" aria-label="Remove Joker offer ${index + 1}">×</button>` : '';
    if (!card) return `<article class="offer-card"><button class="placeholder-card" type="button" data-open-offer="${index}"><span class="plus-mark">+</span><strong>Joker offer ${index + 1}</strong><small>Click to search 131 Jokers</small></button><div class="offer-details"><div class="offer-title"><span>Empty shop slot</span>${remove}</div><p>Select the Joker currently shown in the game.</p><div class="offer-actions"><label class="field"><span>Cost</span><span class="money-input"><b>$</b><input data-offer-price="${index}" type="number" min="0" step="1" value="${Math.max(0, Number(offer.price) || 0)}"></span></label><button class="button button-quiet" data-open-offer="${index}" type="button">Choose</button></div></div></article>`;
    return `<article class="offer-card"><div class="offer-art"><span>${esc(card.name.slice(0,1))}</span></div><div class="offer-details"><div class="offer-title"><strong>${esc(card.name)}</strong><span class="rarity-pill">${esc(card.rarity || 'Joker')}</span>${remove}</div><p>${esc(card.description)}</p><small class="offer-source">${esc(card.source || '')}</small><div class="offer-actions"><label class="field"><span>Cost</span><span class="money-input"><b>$</b><input data-offer-price="${index}" type="number" min="0" step="1" value="${Math.max(0, Number(offer.price) || 0)}"></span></label><button class="button ${disabled ? 'button-quiet' : 'button-buy'}" data-buy-joker="${index}" type="button" ${disabled ? 'disabled' : ''}>${disabled ? 'Bought' : 'Buy'}</button><button class="button button-quiet" data-open-offer="${index}" type="button" aria-label="Replace ${esc(card.name)}">Edit</button></div></div></article>`;
  }).join('');
}

function renderPacks() {
  $('#packOffers').innerHTML = state.shop.packs.map((pack, index) => {
    const action = pack.status === 'done' ? 'Opened' : pack.status === 'open' ? 'Continue choices' : 'Open pack';
    const disabled = pack.status === 'done';
    const remove = state.shop.packs.length > 1 ? `<button class="icon-button remove-pack" type="button" data-remove-pack="${index}" aria-label="Remove ${pack.type} pack offer ${index + 1}" ${pack.status === 'open' ? 'disabled' : ''}>×</button>` : '';
    return `<article class="pack-tile" data-pack-type="${pack.type.toLowerCase()}"><div class="pack-head"><div class="pack-art" aria-hidden="true">${pack.type === 'Joker' ? '♟' : pack.type === 'Prop' ? '✧' : '☠'}</div><div class="pack-title-fields"><label class="field"><span>Pack type</span><select data-pack-field="type" data-pack-index="${index}" ${pack.status !== 'sealed' ? 'disabled' : ''}>${PACK_TYPES.map(type => `<option ${type === pack.type ? 'selected' : ''}>${type}</option>`).join('')}</select></label><label class="field"><span>Cost</span><span class="money-input"><b>$</b><input data-pack-field="price" data-pack-index="${index}" type="number" min="0" step="1" value="${Math.max(0, Number(pack.price) || 0)}"></span></label></div>${remove}</div><div class="pack-controls"><label class="field"><span>Choices shown</span><input data-pack-field="offerCount" data-pack-index="${index}" type="number" min="1" max="8" step="1" value="${pack.offerCount}"></label><label class="field"><span>Choose</span><input data-pack-field="chooseCount" data-pack-index="${index}" type="number" min="1" max="${pack.offerCount}" step="1" value="${pack.chooseCount}"></label></div><button class="button ${disabled ? 'button-quiet' : 'button-primary'} pack-action" data-open-pack="${index}" type="button" ${disabled ? 'disabled' : ''}>${action}</button><div class="pack-status">${pack.status === 'done' ? 'Choices recorded for this run.' : pack.status === 'open' ? 'Pack is open; continue without paying again.' : `${pack.offerCount} choices · select ${pack.chooseCount}`}</div></article>`;
  }).join('');
}

function renderInventory() {
  const items = state.inventory;
  $('#inventoryList').innerHTML = items.length ? items.map((item, index) => `<article class="inventory-card ${item.spent ? 'spent' : ''}"><strong>${esc(item.name)}</strong><small>${esc(item.type)}${item.spent ? ' · used' : ''}</small><p>${esc(item.description || '')}</p><button class="button button-quiet" type="button" data-toggle-inventory="${index}">${item.spent ? 'Mark available' : 'Mark used'}</button></article>`).join('') : '<div class="inventory-empty">Pack selections will appear here. Prop and Ghost effects are recorded; this tracker does not apply their in-game changes yet.</div>';
}

function extractRoles(card) {
  const text = `${card.name} ${card.description} ${card.related || ''}`.toLowerCase();
  const roles = new Set();
  if (/\b(scores?|chips?)\b/.test(text)) roles.add('Chips');
  if (/\bmult\b/.test(text)) {
    if (/\bx\s*(?:\d|\.\d)|\bmult\s*x\s*\d|multipl(?:y|ied|ies)/.test(text)) roles.add('X Mult');
    else roles.add('Mult');
  }
  if (card.edition === 'Foil') roles.add('Chips');
  if (card.edition === 'Holographic') roles.add('Mult');
  if (card.edition === 'Polychrome') roles.add('X Mult');
  if (card.edition === 'Negative') roles.add('Joker slot');
  if (/\$\s*\d|money|sell value|interest|earn\s*\$|debt|gold card/.test(text)) roles.add('Economy');
  if (/gain|gains|increase|increases|every|each|per |currently|at the end|after .*round|when .*played/.test(text)) roles.add('Scaling');
  if (/retrigger|trigger|chance|activation|additional time/.test(text)) roles.add('Triggers');
  if (/deck|hand|discard|draw|rank|suit|played cards|poker hand/.test(text)) roles.add('Hand / deck');
  return roles;
}

function extractThemes(card) {
  const text = `${card.name} ${card.description} ${card.related || ''}`.toLowerCase();
  const themes = new Set();
  const patterns = {
    Flush: /flush|suit/, Straight: /straight|rank/, Pair: /\bpair\b/, 'Face cards': /face card|\bjqk\b|queen|king|jack/,
    Hearts: /hearts?/, Diamonds: /diamonds?/, Clubs: /clubs?/, Spades: /spades?/, Lucky: /lucky/, Glass: /glass/,
    Stone: /stone/, Steel: /steel/, Gold: /gold/, Seals: /seal/, Discards: /discard/, Retriggers: /retrigger/,
    Consumables: /prop card|ghost card|astrology card|consumable/, Economy: /money|sell|\$\s*\d|interest/,
    Edition: /foil|holographic|polychrome|negative/
  };
  for (const [theme, regex] of Object.entries(patterns)) if (regex.test(text)) themes.add(theme);
  return themes;
}

function scoreOffer(card, price, teamRoles, teamThemes, ownedCount) {
  const roles = extractRoles(card);
  const weights = state.goal === 'Build economy' ? {'Economy':5,'Scaling':1.5,'Chips':1,'Mult':1,'X Mult':1,'Triggers':1} : state.goal === 'Survive next round' ? {'Chips':4,'Mult':4,'X Mult':3,'Economy':1,'Scaling':1,'Triggers':1} : {'Chips':2.5,'Mult':3,'X Mult':4.5,'Economy':1.5,'Scaling':2.5,'Triggers':2.5};
  let score = 2.5;
  const reasons = [];
  for (const role of roles) {
    if (!teamRoles.has(role)) { score += weights[role] || 0; reasons.push(`adds ${role.toLowerCase()} coverage`); }
    else { score += role === 'X Mult' ? .4 : .2; }
  }
  const themes = extractThemes(card);
  const overlaps = [...themes].filter(theme => teamThemes.has(theme));
  if (overlaps.length) { score += Math.min(2, overlaps.length * .7); reasons.push(`matches your ${overlaps.slice(0,2).join(' / ')} effects`); }
  if (!roles.size) reasons.push('effect needs a manual rule tag');
  const reserve = state.goal === 'Build economy' ? 8 : 5;
  if (Number(price) <= Math.max(0, state.money - reserve)) { score += .8; reasons.push('keeps a small cash reserve'); }
  else if (Number(price) > state.money) { score -= 4; reasons.push('currently unaffordable'); }
  else { score -= 1; reasons.push('leaves little cash for later'); }
  if (ownedCount >= state.owned.length) { score -= 2; reasons.push('requires freeing a Joker slot'); }
  return {score: Math.max(0, Math.min(10, score)), reasons: reasons.length ? reasons : ['reinforces an existing scoring role']};
}

function renderAdvisor() {
  const current = ownedCards();
  const roles = new Set(current.flatMap(card => [...extractRoles(card)]));
  const themes = new Set(current.flatMap(card => [...extractThemes(card)]));
  const core = ['Chips','Mult','X Mult'];
  const ownedCount = current.length;
  const freeSlots = state.owned.length - ownedCount;
  const coverage = [...core, 'Economy', 'Scaling', 'Triggers', 'Joker slot'].map(role => `<span class="role-chip ${roles.has(role) ? '' : 'missing'}">${roles.has(role) ? '✓' : '＋'} ${role}</span>`).join('');
  const hints = [];
  if (!roles.has('Chips')) hints.push('Add a direct Scores or chips source to establish the base for your scoring hand.');
  if (!roles.has('Mult')) hints.push('A flat Mult effect can complement a Chips source; inspect the offered effect text for its trigger.');
  if (!roles.has('X Mult')) hints.push('For an E+ goal, look for X Mult effects after you have a reliable base score and Mult source.');
  if (!roles.has('Economy') && state.money < 12) hints.push('Cash is limited and no economy effect is recorded. Keep a reserve for later shops unless this offer closes a scoring gap.');
  if (freeSlots === 0) hints.push(`All ${state.owned.length} Joker slots are filled. Sell one before buying another.`);
  if (roles.has('Joker slot')) hints.push('A Negative edition adds an extra Joker slot; its edition effect is included in role coverage.');
  if (themes.size) hints.push(`The offer sorter gives a small bonus to matching themes: ${[...themes].slice(0,4).join(', ')}.`);
  if (!hints.length) hints.push('Your recorded Jokers cover the basic scoring roles. Compare offer triggers and preserve cash for upgrades that fit your hand or deck.');
  const offers = state.shop.jokers.map((offer, index) => ({offer, index, card: offer.cardId && cardById(offer.cardId)})).filter(row => row.card && !row.offer.purchased).map(row => ({...row, fit: scoreOffer(row.card, Number(row.offer.price)||0, roles, themes, ownedCount)})).sort((a,b) => b.fit.score-a.fit.score);
  const fitRows = offers.length ? offers.map(({offer,index,card,fit}) => `<div class="fit-row"><div class="fit-row-head"><strong>${esc(card.name)} · offer ${index + 1}</strong><span class="fit-score">${fit.score.toFixed(1)} / 10</span></div><p>${esc(fit.reasons.join(' · '))}</p></div>`).join('') : '<div class="fit-row"><p>No Joker offers selected yet. Fill a shop slot to compare its role coverage, text themes, and price.</p></div>';
  $('#advisorContent').innerHTML = `<div class="advisor-block"><h3>Scoring role coverage</h3><div class="role-list">${coverage}</div></div><div class="advisor-block"><h3>Current priorities</h3><ul class="hint-list">${hints.slice(0,4).map(hint => `<li>${esc(hint)}</li>`).join('')}</ul></div><div class="advisor-block"><h3>Offer fit · heuristic only</h3><div class="fit-list">${fitRows}</div></div>`;
}

function openPicker(context) {
  pickerContext = context;
  const picker = $('#pickerDialog');
  const packType = context.kind === 'pack' ? state.shop.packs[context.packIndex].type : '';
  const title = context.kind === 'owned' ? `Choose Joker for slot ${context.index + 1}` : context.kind === 'offer' ? `Choose shop Joker ${context.index + 1}` : `Choose ${packType} for pack option ${context.optionIndex + 1}`;
  $('#pickerTitle').textContent = title;
  const onlyJokers = context.kind === 'owned' || context.kind === 'offer';
  $('#typeFilter').disabled = onlyJokers;
  $('#typeFilter').value = onlyJokers ? 'Joker' : packType || 'All';
  $('#typeFilter').disabled = onlyJokers || context.kind === 'pack';
  $('#rarityFilter').disabled = false;
  $('#rarityFilter').value = 'All';
  $('#cardSearch').value = '';
  $('#customName').value = '';
  $('#customDescription').value = '';
  $('#customCardForm').hidden = onlyJokers;
  $('#customCardSummary').textContent = `Add an unlisted ${packType || 'Joker'} card`;
  renderCardResults();
  if (!picker.open) picker.showModal();
  requestAnimationFrame(() => $('#cardSearch').focus());
}

function renderCardResults() {
  if (!pickerContext) return;
  const onlyJokers = pickerContext.kind === 'owned' || pickerContext.kind === 'offer';
  const query = $('#cardSearch').value.trim().toLowerCase();
  const type = onlyJokers ? 'Joker' : pickerContext.kind === 'pack' ? state.shop.packs[pickerContext.packIndex].type : $('#typeFilter').value;
  const rarity = $('#rarityFilter').value;
  const cards = allCards().filter(card => {
    if (type !== 'All' && type !== 'Custom' && card.type !== type) return false;
    if (type === 'Custom' && !state.customCards.some(custom => custom.id === card.id)) return false;
    if (onlyJokers && card.type !== 'Joker') return false;
    if (rarity !== 'All' && card.rarity !== rarity) return false;
    const searchable = `${card.name} ${card.description} ${card.related || ''} ${card.type} ${card.rarity || ''}`.toLowerCase();
    return !query || searchable.includes(query);
  });
  $('#cardResults').innerHTML = cards.length ? cards.map(card => `<button class="library-card" type="button" data-card-id="${esc(card.id)}"><span class="library-top"><strong>${esc(card.name)}</strong><span class="type-pill">${esc(card.rarity || card.type)}</span></span><p>${esc(card.description)}</p><small>${esc(card.source || 'Custom item')}</small></button>`).join('') : '<div class="empty-results">No matching cards. Try another name or effect phrase.</div>';
}

function chooseCard(card) {
  if (!pickerContext || !card) return;
  const returnToPack = pickerContext.kind === 'pack';
  const requiredType = pickerContext.kind === 'pack' ? state.shop.packs[pickerContext.packIndex].type : 'Joker';
  if (card.type !== requiredType) return showToast(`This slot only accepts ${requiredType} cards.`);
  if (pickerContext.kind === 'owned') {
    const previous = state.owned[pickerContext.index];
    state.owned[pickerContext.index] = {cardId:card.id, edition:previous?.edition || 'Base', sellValue:previous?.sellValue ?? 1};
  } else if (pickerContext.kind === 'offer') {
    const previous = state.shop.jokers[pickerContext.index];
    state.shop.jokers[pickerContext.index] = {cardId:card.id, price:previous?.price ?? (pickerContext.index === 0 ? 6 : 5), purchased:false};
  } else {
    const pack = state.shop.packs[pickerContext.packIndex];
    pack.options[pickerContext.optionIndex] = card.id;
  }
  if (pickerContext?.kind === 'owned') syncOwnedCapacity();
  $('#pickerDialog').close();
  pickerContext = null;
  persist();
  render();
  if (returnToPack) { renderPackDialog(); $('#packDialog').showModal(); }
  showToast(`${card.name} selected`);
}

function openPack(index) {
  const pack = state.shop.packs[index];
  if (pack.status === 'done') return;
  if (pack.status === 'sealed') {
    const price = Math.max(0, Number(pack.price) || 0);
    if (state.money < price) return showToast('Not enough coins for this pack.');
    state.money -= price;
    pack.status = 'open';
  }
  activePackIndex = index;
  persist();
  render();
  renderPackDialog();
  $('#packDialog').showModal();
}

function renderPackDialog() {
  const pack = state.shop.packs[activePackIndex];
  $('#packDialogTitle').textContent = `${pack.type} Pack`;
  const rows = pack.options.map((id, optionIndex) => {
    const card = id && cardById(id);
    const selected = pack.selected.includes(optionIndex);
    return `<div class="pack-choice-row ${selected ? 'selected' : ''}"><button class="choice-check" type="button" data-toggle-pack-choice="${optionIndex}" aria-label="${selected ? 'Unselect' : 'Select'} option ${optionIndex + 1}">${selected ? '✓' : optionIndex + 1}</button><div class="choice-info"><strong>${card ? esc(card.name) : `Empty choice ${optionIndex + 1}`}</strong><small>${card ? `${esc(card.type)}${card.rarity ? ` · ${esc(card.rarity)}` : ''} · ${esc(card.description)}` : 'Pick a card from the searchable library.'}</small></div><button class="button button-quiet" type="button" data-pick-pack-option="${optionIndex}">${card ? 'Change' : 'Choose card'}</button></div>`;
  }).join('');
  $('#packDialogContent').innerHTML = `<div class="pack-config-row"><label class="field"><span>Choices shown</span><input type="number" min="1" max="8" step="1" data-dialog-pack-field="offerCount" value="${pack.offerCount}"></label><label class="field"><span>Choose</span><input type="number" min="1" max="${pack.offerCount}" step="1" data-dialog-pack-field="chooseCount" value="${pack.chooseCount}"></label></div><p class="pack-instructions">Choose exactly ${pack.chooseCount} of ${pack.offerCount} ${pack.type} cards. This pack accepts ${pack.type} cards only.</p><div class="pack-choice-list">${rows}</div><div class="pack-dialog-footer"><small>${pack.selected.length} / ${pack.chooseCount} selected · pack cost already recorded</small><div class="pack-footer-actions"><button class="button button-quiet" id="skipPack" type="button">Skip picks</button><button class="button button-primary" id="finishPack" type="button">Record selection</button></div></div>`;
}

function finishPack() {
  const pack = state.shop.packs[activePackIndex];
  if (pack.selected.length !== pack.chooseCount) return showToast(`Select exactly ${pack.chooseCount} card${pack.chooseCount === 1 ? '' : 's'}.`);
  const selectedCards = pack.selected.map(index => pack.options[index] && cardById(pack.options[index])).filter(Boolean);
  if (selectedCards.length !== pack.chooseCount) return showToast('Choose a card for every selected option first.');
  if (selectedCards.some(card => card.type !== pack.type)) return showToast(`This pack only accepts ${pack.type} cards.`);
  const jokers = selectedCards.filter(card => card.type === 'Joker');
  const emptySlots = state.owned.reduce((count, slot) => count + (slot ? 0 : 1), 0);
  if (jokers.length > emptySlots) return showToast('Not enough empty Joker slots for those pack picks. Free a slot, then continue.');
  for (const card of selectedCards) {
    if (card.type === 'Joker') {
      const slotIndex = state.owned.findIndex(slot => !slot);
      state.owned[slotIndex] = {cardId:card.id, edition:'Base', sellValue:1};
    } else {
      state.inventory.push({cardId:card.id,name:card.name,type:card.type,description:card.description,source:card.source,spent:false});
    }
  }
  pack.status = 'done';
  pack.selected = [];
  persist();
  $('#packDialog').close();
  render();
  showToast(`${selectedCards.length} pack choice${selectedCards.length === 1 ? '' : 's'} recorded`);
}

function skipPack() {
  const pack = state.shop.packs[activePackIndex];
  pack.status = 'done';
  pack.selected = [];
  persist();
  $('#packDialog').close();
  render();
  showToast(`${pack.type} pack skipped; its cost stays recorded.`);
}

function buyJoker(index) {
  const offer = state.shop.jokers[index];
  const card = offer.cardId && cardById(offer.cardId);
  if (!card || offer.purchased) return;
  const slotIndex = state.owned.findIndex(slot => !slot);
  if (slotIndex < 0) return showToast('All Joker slots are full. Sell one before buying.');
  const price = Math.max(0, Number(offer.price) || 0);
  if (state.money < price) return showToast('Not enough coins for this Joker.');
  state.money -= price;
  state.owned[slotIndex] = {cardId:card.id,edition:'Base',sellValue:1};
  offer.purchased = true;
  persist();
  render();
  showToast(`${card.name} added to your build`);
}

function bindEvents() {
  $('#newRun').addEventListener('click', () => {
    if (!confirm('Start a new run? This clears the current run from this browser. Export it first if you want to keep a copy.')) return;
    state = freshState(state.runNumber + 1);
    persist(); render(); showToast('New run started');
  });
  $('#roundInput').addEventListener('change', event => { state.round = Math.max(1, Number(event.target.value) || 1); persist(); render(); });
  $('#moneyInput').addEventListener('change', event => { state.money = Math.max(0, Number(event.target.value) || 0); persist(); render(); });
  $('#goalInput').addEventListener('change', event => { state.goal = event.target.value; persist(); render(); });
  $('#ownedLayoutInput').addEventListener('change', event => { state.ownedLayout = event.target.value; persist(); renderOwned(); });
  $('#baseSlotsInput').addEventListener('change', event => {
    const previous = state.baseSlots;
    state.baseSlots = clamp(event.target.value, 1, 12, previous);
    if (!syncOwnedCapacity()) {
      state.baseSlots = previous;
      syncOwnedCapacity();
      renderOwned();
      return showToast('Move or remove the Joker in the extra slot before lowering capacity.');
    }
    persist(); renderOwned(); renderAdvisor();
  });
  for (const input of ['scoreChipsInput','scoreMultInput']) {
    $(`#${input}`).addEventListener('input', event => {
      state.scoreCalc[input === 'scoreChipsInput' ? 'chips' : 'mult'] = Math.max(0, Number(event.target.value)||0);
      persist(); renderScoreCalc(false);
    });
  }
  $('#nextRound').addEventListener('click', () => {
    if (state.shop.packs.some(pack => pack.status === 'open')) return showToast('Finish or skip the open pack before advancing.');
    state.round += 1;
    state.shop.jokers = state.shop.jokers.map(offer => ({cardId:null,price:Math.max(0,Number(offer.price)||0),purchased:false}));
    state.shop.packs = state.shop.packs.map(pack => ({...blankPack(pack.type,pack.price),offerCount:pack.offerCount,chooseCount:pack.chooseCount,options:Array.from({length:pack.offerCount},()=>null)}));
    persist(); render(); showToast(`Round ${state.round} started. Your acquired Jokers stay in this run.`);
  });
  $('#rerollButton').addEventListener('click', () => {
    const price = Math.max(0, Number($('#rerollCost').value) || 0);
    if (state.money < price) return showToast('Not enough coins to reroll.');
    state.money -= price;
    state.shop.jokers = state.shop.jokers.map((offer,index) => ({cardId:null,price:Math.max(0,Number(offer.price)||(index===0?6:5)),purchased:false}));
    persist(); render(); showToast('Joker offers cleared for the reroll');
  });
  $('#ownedSlots').addEventListener('click', event => {
    const open = event.target.closest('[data-open-owned]');
    const remove = event.target.closest('[data-remove-owned]');
    const sell = event.target.closest('[data-sell-owned]');
    const move = event.target.closest('[data-move-owned]');
    if (move) {
      const index = Number(move.dataset.moveOwned); const target = index + Number(move.dataset.moveDelta);
      if (target < 0 || target >= state.owned.length) return;
      [state.owned[index], state.owned[target]] = [state.owned[target], state.owned[index]];
      persist(); render(); return;
    }
    if (open) openPicker({kind:'owned',index:Number(open.dataset.openOwned)});
    if (remove) {
      const index = Number(remove.dataset.removeOwned); const previous = state.owned[index];
      state.owned[index] = null;
      if (!syncOwnedCapacity()) { state.owned[index] = previous; return showToast('Clear the extra Joker slot before removing this Negative Joker.'); }
      persist(); render();
    }
    if (sell) {
      const index = Number(sell.dataset.sellOwned);
      const value = Math.max(0, Number($(`[data-sell-value="${index}"]`).value) || 0);
      const name = cardById(state.owned[index]?.cardId)?.name || 'Joker';
      const previous = state.owned[index]; state.owned[index] = null;
      if (!syncOwnedCapacity()) { state.owned[index] = previous; return showToast('Clear the extra Joker slot before selling this Negative Joker.'); }
      state.money += value; persist(); render(); showToast(`${name} sold for $${value}`);
    }
  });
  $('#ownedSlots').addEventListener('change', event => {
    const edition = event.target.closest('[data-owned-edition]');
    const sellValue = event.target.closest('[data-sell-value]');
    if (edition && state.owned[Number(edition.dataset.ownedEdition)]) {
      const slot = state.owned[Number(edition.dataset.ownedEdition)]; const previous = slot.edition || 'Base'; slot.edition = edition.value;
      if (!syncOwnedCapacity()) { slot.edition = previous; syncOwnedCapacity(); showToast('Clear the extra Joker slot before removing Negative edition.'); }
      persist(); render();
    }
    if (sellValue && state.owned[Number(sellValue.dataset.sellValue)]) { state.owned[Number(sellValue.dataset.sellValue)].sellValue = Math.max(0, Number(sellValue.value)||0); persist(); }
  });
  $('#jokerOffers').addEventListener('click', event => {
    const choose = event.target.closest('[data-open-offer]');
    const buy = event.target.closest('[data-buy-joker]');
    const remove = event.target.closest('[data-remove-offer]');
    if (choose) openPicker({kind:'offer',index:Number(choose.dataset.openOffer)});
    if (buy) buyJoker(Number(buy.dataset.buyJoker));
    if (remove) { state.shop.jokers.splice(Number(remove.dataset.removeOffer),1); persist(); render(); }
  });
  $('#jokerOffers').addEventListener('change', event => {
    const price = event.target.closest('[data-offer-price]');
    if (price) { state.shop.jokers[Number(price.dataset.offerPrice)].price = Math.max(0, Number(price.value)||0); persist(); renderAdvisor(); }
  });
  $('#jokerOffers').addEventListener('input', event => {
    const price = event.target.closest('[data-offer-price]');
    if (price) { state.shop.jokers[Number(price.dataset.offerPrice)].price = Math.max(0, Number(price.value)||0); renderAdvisor(); persist(); }
  });
  $('#addJokerOffer').addEventListener('click', () => {
    if (state.shop.jokers.length >= 8) return showToast('The shop can track up to 8 Joker offers.');
    state.shop.jokers.push({cardId:null,price:5,purchased:false}); persist(); renderOffers();
  });
  $('#addPackOffer').addEventListener('click', () => {
    if (state.shop.packs.length >= 8) return showToast('The shop can track up to 8 booster packs.');
    state.shop.packs.push(blankPack('Prop')); persist(); renderPacks();
  });
  $('#packOffers').addEventListener('input', event => {
    const field = event.target.closest('[data-pack-field]'); if (!field) return;
    const pack = state.shop.packs[Number(field.dataset.packIndex)];
    if (field.dataset.packField === 'price') pack.price = Math.max(0, Number(field.value)||0);
    persist();
  });
  $('#packOffers').addEventListener('change', event => {
    const field = event.target.closest('[data-pack-field]'); if (!field) return;
    const pack = state.shop.packs[Number(field.dataset.packIndex)];
    if (field.dataset.packField === 'offerCount') resizePack(pack, clamp(field.value,1,8,3));
    if (field.dataset.packField === 'chooseCount') pack.chooseCount = clamp(field.value,1,pack.offerCount,1);
    if (field.dataset.packField === 'type' && PACK_TYPES.includes(field.value)) { pack.type = field.value; pack.options = Array.from({length:pack.offerCount},()=>null); pack.selected = []; }
    persist(); renderPacks();
  });
  $('#packOffers').addEventListener('click', event => {
    const open = event.target.closest('[data-open-pack]'); if (open) openPack(Number(open.dataset.openPack));
    const remove = event.target.closest('[data-remove-pack]');
    if (remove) { state.shop.packs.splice(Number(remove.dataset.removePack),1); persist(); renderPacks(); }
  });
  $('#packDialog').addEventListener('click', event => {
    const pick = event.target.closest('[data-pick-pack-option]');
    const toggle = event.target.closest('[data-toggle-pack-choice]');
    if (pick) { const optionIndex = Number(pick.dataset.pickPackOption); $('#packDialog').close(); openPicker({kind:'pack',packIndex:activePackIndex,optionIndex}); }
    if (toggle) {
      const pack = state.shop.packs[activePackIndex]; const index = Number(toggle.dataset.togglePackChoice); const existing = pack.selected.indexOf(index);
      if (existing >= 0) pack.selected.splice(existing,1);
      else if (pack.selected.length < pack.chooseCount) pack.selected.push(index);
      else return showToast(`Choose up to ${pack.chooseCount} items.`);
      persist(); renderPackDialog();
    }
    if (event.target.closest('#finishPack')) finishPack();
    if (event.target.closest('#skipPack')) skipPack();
  });
  $('#packDialog').addEventListener('change', event => {
    const field = event.target.closest('[data-dialog-pack-field]'); if (!field) return;
    const pack = state.shop.packs[activePackIndex];
    if (field.dataset.dialogPackField === 'offerCount') resizePack(pack, clamp(field.value,1,8,3));
    if (field.dataset.dialogPackField === 'chooseCount') { pack.chooseCount = clamp(field.value,1,pack.offerCount,1); pack.selected = pack.selected.slice(0,pack.chooseCount); }
    persist(); renderPackDialog(); renderPacks();
  });
  $('#closePack').addEventListener('click', () => $('#packDialog').close());
  $('#closePicker').addEventListener('click', () => { $('#pickerDialog').close(); pickerContext = null; });
  $('#cardResults').addEventListener('click', event => {
    const button = event.target.closest('[data-card-id]'); if (button) chooseCard(cardById(button.dataset.cardId));
  });
  $('#cardSearch').addEventListener('input', renderCardResults);
  $('#typeFilter').addEventListener('change', renderCardResults);
  $('#rarityFilter').addEventListener('change', renderCardResults);
  $('#addCustomCard').addEventListener('click', () => {
    const name = $('#customName').value.trim();
    if (!name) return showToast('Enter a card name.');
    const type = pickerContext?.kind === 'pack' ? state.shop.packs[pickerContext.packIndex].type : 'Joker';
    const card = {id:`custom-${Date.now()}`,type,rarity:'',name,description:$('#customDescription').value.trim() || 'Custom pack entry; effect not transcribed.',related:'',source:'Added during this run'};
    state.customCards.push(card); persist(); chooseCard(card);
  });
  $('#inventoryList').addEventListener('click', event => {
    const button = event.target.closest('[data-toggle-inventory]'); if (!button) return;
    const item = state.inventory[Number(button.dataset.toggleInventory)]; item.spent = !item.spent; persist(); renderInventory();
  });
  $('#exportRun').addEventListener('click', exportRun);
  $('#importRun').addEventListener('click', () => $('#importFile').click());
  $('#importFile').addEventListener('change', importRun);
}

function resizePack(pack, count) {
  pack.offerCount = count;
  pack.options = pack.options.slice(0,count);
  while (pack.options.length < count) pack.options.push(null);
  pack.chooseCount = clamp(pack.chooseCount,1,count,1);
  pack.selected = pack.selected.filter(index => index < count).slice(0,pack.chooseCount);
}

function exportRun() {
  const blob = new Blob([JSON.stringify(state,null,2)],{type:'application/json'});
  const url = URL.createObjectURL(blob); const link = document.createElement('a');
  link.href = url; link.download = `jokermtt-run-${String(state.runNumber).padStart(2,'0')}.json`; link.click(); URL.revokeObjectURL(url);
  showToast('Run exported');
}

function importRun(event) {
  const file = event.target.files?.[0]; if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try { state = normalizeState(JSON.parse(String(reader.result))); persist(); render(); showToast('Run imported'); }
    catch { showToast('That file is not a valid Builder run.'); }
    event.target.value = '';
  };
  reader.readAsText(file);
}

async function start() {
  try {
    const response = await fetch('./data/cards.json');
    if (!response.ok) throw new Error(`Card data request failed: ${response.status}`);
    library = await response.json();
    for (const card of library) byId.set(card.id, card);
    try { state = normalizeState(JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')); }
    catch { state = freshState(); }
    state.shop.packs.forEach(pack => {
      const invalidOptions = [];
      pack.options = pack.options.map((id,index) => {
        const card = id && cardById(id);
        if (id && (!card || card.type !== pack.type)) invalidOptions.push(index);
        return card && card.type === pack.type ? id : null;
      });
      pack.selected = pack.selected.filter(index => !invalidOptions.includes(index));
    });
    if (!syncOwnedCapacity()) showToast('Some imported Joker slots exceed the saved capacity. Increase base slots to restore them.');
    bindEvents(); render();
  } catch (error) {
    document.body.innerHTML = `<main style="max-width:650px;margin:14vh auto;padding:25px;color:#f3f0e6;font:16px system-ui"><h1>JokerMTT Builder could not load its card catalog.</h1><p>Open the site through GitHub Pages or a local web server so it can load <code>data/cards.json</code>.</p><p>${esc(error.message)}</p></main>`;
  }
}

start();

