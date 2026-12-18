const STORAGE_KEY = 'jokermtt-builder-run-v1';
const EDITIONS = ['Base', 'Foil', 'Holographic', 'Polychrome', 'Negative'];
const PACK_TYPES = ['Joker', 'Prop', 'Ghost'];
const HAND_FOCI = ['Balanced','High Card','Pair','Two Pair','Three of a Kind','Straight','Flush','Full House','Four of a Kind','Straight Flush','Face Cards','Hearts','Diamonds','Clubs','Spades'];
const TARGET_RANKS = ['A','K','Q','J','10','9','8','7','6','5','4','3','2'];
const TARGET_SUITS = ['Spades','Hearts','Clubs','Diamonds'];
const TARGET_ENHANCEMENTS = ['Base','Score','Mult','Lucky','Glass','Steel','Gold','Stone','Wild','Shadow','Quantum','Tump','Beast Tamer','Other'];
const SUIT_SYMBOLS = {Spades:'♠',Hearts:'♥',Clubs:'♣',Diamonds:'♦'};
const SPECIAL_STAGES = new Set(['3-3','8-3','12-3']);

let library = [];
let state = null;
let pickerContext = null;
let activePackIndex = 0;
let toastTimer = 0;
let latestRecommendation = null;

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
    stage: '1-1',
    money: 9,
    goal: 'E+ damage',
    handFocus: 'Balanced',
    deckSize: 52,
    deckNotes: '',
    deckTargets: [],
    rerollCost: 5,
    ownedLayout: 'row',
    baseSlots: 5,
    owned: Array.from({length: 5}, () => null),
    shop: {
      jokers: [{cardId: null, price: 6, purchased: false}, {cardId: null, price: 5, purchased: false}],
      packs: [blankPack('Joker'), blankPack('Prop')]
    },
    inventory: [],
    customCards: [],
    milestones: {},
    strategyLog: []
  };
}

function normalizeState(value) {
  const fallback = freshState(Number(value?.runNumber) || 1);
  if (!value || typeof value !== 'object') return fallback;
  const result = {...fallback, ...value};
  result.runNumber = Math.max(1, Number(result.runNumber) || 1);
  result.round = Math.max(1, Number(result.round) || 1);
  result.stage = parseStage(value.stage) || stageFromOrdinal(result.round);
  result.round = stageOrdinal(result.stage);
  result.money = Math.max(0, Number(result.money) || 0);
  result.handFocus = HAND_FOCI.includes(result.handFocus) ? result.handFocus : 'Balanced';
  result.deckSize = clamp(result.deckSize, 1, 208, 52);
  result.deckNotes = String(result.deckNotes || '').slice(0, 180);
  result.deckTargets = Array.isArray(result.deckTargets) ? result.deckTargets.slice(0,20).filter(target => target && TARGET_RANKS.includes(target.rank) && TARGET_SUITS.includes(target.suit)).map(target => ({rank:target.rank,suit:target.suit,enhancement:TARGET_ENHANCEMENTS.includes(target.enhancement)?target.enhancement:'Base'})) : [];
  result.rerollCost = clamp(result.rerollCost, 0, 999, 5);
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
  result.milestones = value.milestones && typeof value.milestones === 'object' ? value.milestones : {};
  result.strategyLog = Array.isArray(value.strategyLog) ? value.strategyLog.slice(-30) : [];
  return result;
}

function parseStage(value) {
  const match = String(value || '').trim().match(/^(\d{1,2})[-–](\d)$/);
  if (!match) return null;
  const ante = Number(match[1]); const step = Number(match[2]);
  return ante >= 1 && ante <= 12 && step >= 1 && step <= 3 ? `${ante}-${step}` : null;
}

function stageOrdinal(stage) {
  const [ante, step] = (parseStage(stage) || '1-1').split('-').map(Number);
  return (ante - 1) * 3 + step;
}

function stageFromOrdinal(ordinal) {
  const n = Math.max(1, Number(ordinal) || 1);
  return `${Math.floor((n - 1) / 3) + 1}-${((n - 1) % 3) + 1}`;
}

function nextStage(stage) {
  const [ante, step] = (parseStage(stage) || '1-1').split('-').map(Number);
  return step < 3 ? `${ante}-${step + 1}` : ante < 12 ? `${ante + 1}-1` : '12-3';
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
  renderOwned();
  renderOffers();
  renderPacks();
  renderInventory();
  renderMilestone();
  renderAdvisor();
}

function renderRun() {
  $('#runBadge').textContent = `RUN ${String(state.runNumber).padStart(2, '0')}`;
  $('#stageInput').value = state.stage;
  $('#moneyInput').value = state.money;
  $('#goalInput').value = state.goal;
  $('#rerollCost').value = state.rerollCost;
  $('#handFocusInput').innerHTML = HAND_FOCI.map(focus => `<option ${focus === state.handFocus ? 'selected' : ''}>${esc(focus)}</option>`).join('');
  $('#deckSizeInput').value = state.deckSize;
  $('#deckNotesInput').value = state.deckNotes;
  $('#shopRound').textContent = state.stage;
  $('#goalSummary').textContent = state.goal;
  renderTargetTracker();
  const milestonePending = currentMilestone() && !milestoneOffers().resolved;
  $('#nextRound').disabled = milestonePending;
  $('#nextRound').title = milestonePending ? 'Enter all three Rare–Legendary choices and take one before advancing.' : '';
}

function targetCardName(target) { return `${target.rank}${SUIT_SYMBOLS[target.suit] || ''}`; }

function renderTargetTracker() {
  const list = $('#targetCardList');
  if (!list) return;
  $('#targetCardCount').textContent = `${state.deckTargets.length} / 20`;
  list.innerHTML = state.deckTargets.length ? state.deckTargets.map((target,index) => `<span class="target-chip"><strong>${esc(targetCardName(target))}</strong> · ${esc(target.enhancement)}<button type="button" data-remove-target="${index}" aria-label="Remove ${esc(targetCardName(target))} from tracked cards">×</button></span>`).join('') : '<span class="target-empty">No key cards tracked. Add your important ranks and suits to get exact target names.</span>';
}

function renderOwned() {
  $('#ownedSlots').dataset.layout = state.ownedLayout;
  $('#ownedLayoutInput').value = state.ownedLayout;
  $('#baseSlotsInput').value = state.baseSlots;
  const negativeSlots = state.owned.filter(slot => slot?.edition === 'Negative').length;
  $('#slotNote').textContent = `${state.baseSlots} base + ${negativeSlots} Neg. = ${state.owned.length} slots`;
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
  $('#inventoryList').innerHTML = items.length ? items.map((item, index) => {
    const guide = !item.spent && item.type === 'Prop' ? targetAdvice(cardById(item.cardId) || item) : null;
    return `<article class="inventory-card ${item.spent ? 'spent' : ''}"><strong>${esc(item.name)}</strong><small>${esc(item.type)}${item.spent ? ' · used' : ''}</small><p>${esc(item.description || '')}</p>${guide ? `<p class="inventory-target"><strong>Suggested target:</strong> ${esc(guide.targets)}. ${esc(guide.reason)} <small>${esc(guide.basis)}</small></p>` : ''}<button class="button button-quiet" type="button" data-toggle-inventory="${index}">${item.spent ? 'Mark available' : 'Mark used'}</button></article>`;
  }).join('') : '<div class="inventory-empty">Pack picks will be saved here. Track key ranks and suits above to get exact card targets for Prop recommendations.</div>';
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

function focusThemes(focus = state.handFocus) {
  const map = {Flush:['Flush'],Hearts:['Hearts'],Diamonds:['Diamonds'],Clubs:['Clubs'],Spades:['Spades'],'Face Cards':['Face cards'],Pair:['Pair'],'Two Pair':['Pair'],'Three of a Kind':['Pair'],'Full House':['Pair','Face cards'],'Four of a Kind':['Pair'],'Straight':['Straight'],'Straight Flush':['Straight','Flush'],'High Card':[]};
  return map[focus] || [];
}

function profileFor(cards) {
  return {roles:new Set(cards.flatMap(card => [...extractRoles(card)])),themes:new Set(cards.flatMap(card => [...extractThemes(card)]))};
}

function textFocusMatch(card) {
  const cardThemes = extractThemes(card);
  if (focusThemes().some(theme => cardThemes.has(theme))) return true;
  const focusText = state.handFocus.toLowerCase();
  const noteWords = String(state.deckNotes || '').toLowerCase().split(/[^a-z0-9]+/).filter(word => word.length > 3);
  const effectText = `${card.name} ${card.description} ${card.related || ''}`.toLowerCase();
  return (focusText !== 'balanced' && (effectText.includes(focusText) || (focusText === 'three of a kind' && /three of a kind|three of a kind/.test(effectText)))) || noteWords.some(word => effectText.includes(word));
}

function scoreOffer(card, price, teamRoles, teamThemes, ownedCount, availableMoney = state.money) {
  const text = `${card.name} ${card.description} ${card.related || ''}`.toLowerCase();
  const roles = extractRoles(card);
  const themes = extractThemes(card);
  const stageLeft = Math.max(0, 36 - state.round);
  const reasons = [];
  let score = 3.1;
  const roleWeights = {Chips:.75,Mult:.95,'X Mult':1.25,Economy:.45,Scaling:.65,Triggers:.35,'Hand / deck':.25,'Joker slot':.55};
  for (const role of roles) {
    if (!teamRoles.has(role)) { score += roleWeights[role] || 0; reasons.push(`adds ${role.toLowerCase()} coverage`); }
    else score += role === 'X Mult' ? .25 : .12;
  }
  if (/\+\s*\d+(?:\.\d+)?\s*(?:mult|scores?|chips?)/.test(text) || /x\s*\d+(?:\.\d+)?\s*mult/.test(text)) {
    score += .55;
    reasons.push('has a direct scoring effect');
  }
  if (/currently|each|every|per (?:round|hand|discard|card)|after .*round|increase|increases|upgrade|scal(?:e|es|ing)|gain(?:s)? .* each/.test(text)) {
    const scale = .45 + Math.min(1.05, stageLeft * .035);
    score += scale;
    reasons.push(stageLeft > 18 ? 'scales well over the remaining run' : 'has lasting scaling value');
  }
  if (/retrigger|trigger.*(?:again|additional)|additional time/.test(text)) { score += .35; reasons.push('can multiply other card effects'); }
  const matchingThemes = [...themes].filter(theme => teamThemes.has(theme));
  if (matchingThemes.length) { score += Math.min(1.15, matchingThemes.length * .55); reasons.push(`fits your ${matchingThemes.slice(0,2).join(' / ')} effects`); }
  if (textFocusMatch(card)) { score += 1.05; reasons.push(`supports your ${state.handFocus} plan or deck notes`); }
  if (roles.has('Economy') && (state.goal === 'Build economy' || state.money < 12)) { score += .75; reasons.push('helps protect or grow your cash'); }
  if (card.rarity === 'Rare') score += .2;
  if (card.rarity === 'Legendary') score += .45;
  const reserve = state.goal === 'Build economy' ? 8 : state.round <= 9 ? 5 : 3;
  const hasCost = price !== null && price !== undefined;
  const cost = hasCost ? Math.max(0, Number(price) || 0) : 0;
  if (!hasCost) reasons.push('free milestone choice');
  else if (cost > availableMoney) { score -= 9; reasons.push('unaffordable with current money'); }
  else if (availableMoney - cost < reserve) { score -= Math.min(1.8, (reserve - (availableMoney - cost)) * .3); reasons.push(`leaves less than the $${reserve} planning reserve`); }
  else reasons.push('affordable while keeping a reserve');
  if (ownedCount >= state.owned.length) reasons.push('needs a slot or a sell-to-buy upgrade');
  return {score:Math.max(0,Math.min(10,score)),reasons:reasons.length?reasons:['adds limited value to the current build']};
}

function ownedJokerValue(card, slot, teamProfile) {
  const roles = extractRoles(card); const text = `${card.name} ${card.description} ${card.related || ''}`.toLowerCase();
  let value = 2.5 + (card.rarity === 'Legendary' ? .7 : card.rarity === 'Rare' ? .35 : 0);
  for (const role of roles) value += ({Chips:.7,Mult:.8,'X Mult':1.2,Economy:.45,Scaling:.65,Triggers:.3,'Hand / deck':.15,'Joker slot':.45}[role] || 0);
  for (const role of ['Chips','Mult','X Mult']) if (roles.has(role) && [...teamProfile.roles].includes(role)) {
    const providers = teamProfile.cards.filter(item => extractRoles(item).has(role)).length;
    if (providers === 1) value += .55;
  }
  if (/currently|each|every|per |after .*round|increase|upgrade|scal/.test(text)) value += .45 + Math.min(1, Math.max(0,36-state.round)*.025);
  if (textFocusMatch(card)) value += .7;
  if (slot?.edition === 'Foil') value += .25;
  if (slot?.edition === 'Holographic') value += .35;
  if (slot?.edition === 'Polychrome') value += .6;
  if (slot?.edition === 'Negative') value += .35;
  return value;
}

function rankValue(rank) { return ({A:14,K:13,Q:12,J:11,10:10,9:9,8:8,7:7,6:6,5:5,4:4,3:3,2:2})[rank] || 2; }

function targetSynergy() {
  const ranks = Object.fromEntries(TARGET_RANKS.map(rank => [rank, 0]));
  const suits = Object.fromEntries(TARGET_SUITS.map(suit => [suit, 0]));
  const aliases = [
    ['A',/\baces?\b/],['K',/\bkings?\b/],['Q',/\bqueens?\b/],['J',/\bjacks?\b/],
    ['10',/\b10s?\b|\btens?\b/],['9',/\b9s?\b|\bnines?\b/],['8',/\b8s?\b|\beights?\b/],
    ['7',/\b7s?\b|\bsevens?\b/],['6',/\b6s?\b|\bsixes?\b/],['5',/\b5s?\b|\bfives?\b/],
    ['4',/\b4s?\b|\bfours?\b/],['3',/\b3s?\b|\bthrees?\b/],['2',/\b2s?\b|\btwos?\b/]
  ];
  const numberWords = {'10':/\btens?\b/,'9':/\bnines?\b/,'8':/\beights?\b/,'7':/\bsevens?\b/,'6':/\bsixes?\b/,'5':/\bfives?\b/,'4':/\bfours?\b/,'3':/\bthrees?\b/,'2':/\btwos?\b/};
  const rankMention = (rank,pattern,text) => {
    if (!/\d/.test(rank) || numberWords[rank]?.test(text)) return pattern.test(text);
    return new RegExp(`(?:each|every)\\s+played\\s+[^.!?]{0,18}\\b${rank}\\b|\\bplayed\\s+${rank}\\b|\\brank\\s+(?:of\\s+)?${rank}\\b`).test(text);
  };
  for (const joker of ownedCards()) {
    const text = `${joker.name} ${joker.description} ${joker.related || ''}`.toLowerCase();
    for (const [rank,pattern] of aliases) if (rankMention(rank,pattern,text)) ranks[rank] += 4.2;
    if (/face cards?|\bjqk\b/.test(text)) for (const rank of ['J','Q','K']) ranks[rank] += 2.6;
    if (/odd rank|odd-numbered/.test(text)) for (const rank of ['A','9','7','5','3']) ranks[rank] += 1.5;
    if (/even rank|even-numbered/.test(text)) for (const rank of ['10','8','6','4','2']) ranks[rank] += 1.5;
    if (/fibonacci/.test(text)) for (const rank of ['A','8','5','3','2']) ranks[rank] += 1.6;
    for (const suit of TARGET_SUITS) if (new RegExp(`\\b${suit.toLowerCase()}s?\\b`).test(text)) suits[suit] += 2.3;
    if (/diamonds? or hearts?/.test(text)) { suits.Diamonds += 1.8; suits.Hearts += 1.8; }
    if (/clubs? or spades?/.test(text)) { suits.Clubs += 1.8; suits.Spades += 1.8; }
  }
  const focus = String(state.handFocus || '').toLowerCase();
  if (focus === 'face cards') for (const rank of ['J','Q','K']) ranks[rank] += 1.6;
  if (focus === 'high card') ranks.A += 1.25;
  if (focus === 'straight' || focus === 'straight flush') for (const rank of ['7','8','9','10','J']) ranks[rank] += .65;
  for (const suit of TARGET_SUITS) if (focus === suit.toLowerCase()) suits[suit] += 2.8;
  const notes = String(state.deckNotes || '').toLowerCase();
  for (const [rank,pattern] of aliases) if (rankMention(rank,pattern,notes)) ranks[rank] += 3;
  for (const suit of TARGET_SUITS) if (new RegExp(`\\b${suit.toLowerCase()}s?\\b`).test(notes)) suits[suit] += 2;
  return {ranks,suits};
}

function targetAdvice(card) {
  if (!card || card.type !== 'Prop') return null;
  const text = `${card.name} ${card.description || ''} ${card.related || ''}`.toLowerCase();
  if (!/(selected cards?|select \d+ cards?|card into|cards into|playing card|enhances? up to|rank of up to)/.test(text)) return null;
  const metamorphosis = /metamorphosis/.test(text);
  const destruction = /death festival/.test(text);
  const rankUp = /sprout mark/.test(text);
  const lucky = /luck talisman/.test(text);
  const targetSuit = ({'spades conversion':'Spades','hearts conversion':'Hearts','clubs conversion':'Clubs','diamond conversion':'Diamonds'})[card.name.toLowerCase()];
  const countMatch = text.match(/(?:up to|converts?|turns|selects?)\s+(\d+)\s+(?:selected\s+)?(?:playing\s+)?cards?/);
  const count = metamorphosis ? 2 : Math.min(3,Number(countMatch?.[1]) || 1);
  const synergy = targetSynergy();
  const targetRankCounts = Object.fromEntries(TARGET_RANKS.map(rank=>[rank,state.deckTargets.filter(target=>target.rank===rank).length]));
  const candidates = state.deckTargets.length ? state.deckTargets.map((target,index)=>({...target,index,tracked:true})) : TARGET_RANKS.flatMap(rank=>TARGET_SUITS.map(suit=>({rank,suit,enhancement:'Base',tracked:false})));
  const destinationRank = rank => ({'2':'3','3':'4','4':'5','5':'6','6':'7','7':'8','8':'9','9':'10','10':'J','J':'Q','Q':'K','K':'A','A':'A'})[rank] || rank;
  const score = target => {
    let value = synergy.ranks[target.rank] + synergy.suits[target.suit] + rankValue(target.rank)*.035;
    if (target.enhancement !== 'Base') value -= .8;
    if (lucky && target.enhancement === 'Lucky') value -= 20;
    if (destruction) value = -synergy.ranks[target.rank] - synergy.suits[target.suit] - rankValue(target.rank)*.11 + (target.enhancement === 'Base' ? .25 : 0);
    if (targetSuit) value += target.suit === targetSuit ? -3 : 1.1;
    if (rankUp) value += synergy.ranks[destinationRank(target.rank)] - synergy.ranks[target.rank] + Math.max(0,targetRankCounts[destinationRank(target.rank)]-targetRankCounts[target.rank])*1.25;
    return value;
  };
  const ranked = candidates.map(target=>({...target,score:score(target)})).sort((a,b)=>b.score-a.score || rankValue(b.rank)-rankValue(a.rank) || TARGET_SUITS.indexOf(a.suit)-TARGET_SUITS.indexOf(b.suit));
  let picks;
  if (metamorphosis && ranked.length > 1) {
    const source = [...ranked].sort((a,b)=>a.score-b.score || rankValue(a.rank)-rankValue(b.rank))[0];
    const donor = ranked.find(target=>target.rank!==source.rank || target.suit!==source.suit) || ranked[1];
    picks = [source,donor];
  } else if (rankUp) {
    const useful = ranked.filter(target=>target.rank!=='A' && (synergy.ranks[destinationRank(target.rank)]>synergy.ranks[target.rank] || targetRankCounts[destinationRank(target.rank)]>targetRankCounts[target.rank] || (['Straight','Straight Flush'].includes(state.handFocus) && ['7','8','9','10','J'].includes(destinationRank(target.rank)))));
    picks = (useful.length ? useful : ranked.filter(target=>target.rank!=='A')).slice(0,count);
  } else picks = ranked.filter(target=>!(lucky && target.enhancement==='Lucky')).slice(0,count);
  if (!picks.length) return null;
  const names = picks.map(target=>targetCardName(target));
  const targetText = metamorphosis ? `${names[0]} → ${names[1]} (source → donor)` : names.join(' + ');
  let reason;
  if (lucky) {
    const rankMatch = ownedCards().map(joker=>joker.name).filter((_,index)=>{
      const target = picks[0];
      const txt = `${ownedCards()[index]?.name || ''} ${ownedCards()[index]?.description || ''}`.toLowerCase();
      const aliases = {A:/\baces?\b/,K:/\bkings?\b/,Q:/\bqueens?\b/,J:/\bjacks?\b/};
      return (aliases[target.rank]?.test(txt) || /face cards?|\bjqk\b/.test(txt) && ['J','Q','K'].includes(target.rank));
    });
    const targetRankName = ({A:'Aces',K:'Kings',Q:'Queens',J:'Jacks'})[picks[0].rank] || `${picks[0].rank}s`;
    reason = rankMatch.length ? `Best fit: ${rankMatch.slice(0,2).join(' and ')} reward ${targetRankName}. Lucky pays off when the card scores, so favor the rank your build scores most often.` : `Lucky has no rank requirement. Use it on a card that scores often; rank and suit are ranked from your hand plan and deck notes, with higher ranks used as a tie-break.`;
  } else if (destruction) reason = 'Remove a low-value card outside your main rank and suit plan; the planner avoids cards your Jokers reward.';
  else if (targetSuit) reason = `This converts to ${targetSuit}. The targets avoid that suit where possible and favor ranks your current build rewards.`;
  else if (rankUp) reason = 'The best target is the card whose next rank strengthens your current rank synergies; the planner favors Q → K when Kings are rewarded.';
  else if (metamorphosis) reason = 'Turn the least useful source into the best rank/suit target already supported by your build.';
  else reason = 'These are your strongest candidate scoring cards based on Joker synergies, hand focus, and deck notes.';
  const basis = state.deckTargets.length ? 'Ranked from your tracked deck cards.' : 'Estimate from the current build; confirm the suggested card is still in your deck.';
  return {targets:targetText,reason,basis,tracked:Boolean(state.deckTargets.length),count};
}

function scoreConsumable(card) {
  const text = `${card.name} ${card.description} ${card.related || ''}`.toLowerCase();
  const build = profileFor(ownedCards());
  let score = 4.1; const reasons = [];
  if (/enhanc|seal|edition|convert|rank|suit/.test(text)) { score += .7; reasons.push('can shape or upgrade the playing deck'); }
  if (/score card/.test(text) && !build.roles.has('Chips')) { score += .65; reasons.push('adds a Chips-focused enhancement while that role is missing'); }
  if (/mult card/.test(text) && !build.roles.has('Mult')) { score += .65; reasons.push('adds a Mult-focused enhancement while that role is missing'); }
  const suit=String(state.handFocus).toLowerCase();
  if (/converts?/.test(text) && ['hearts','diamonds','clubs','spades'].some(name=>suit===name&&text.includes(name))) { score += 1.15; reasons.push(`conversion matches the ${state.handFocus} deck plan`); }
  if (/rank/.test(text) && ['pair','two pair','three of a kind','four of a kind','full house'].includes(suit)) { score += .7; reasons.push(`rank changes can support the ${state.handFocus} plan`); }
  if (/destroy|remove|eliminat/.test(text)) {
    const pruneValue = state.deckSize >= 42 ? 1.05 : state.deckSize >= 32 ? .35 : -1.1;
    score += pruneValue; reasons.push(state.deckSize >= 42 ? 'deck thinning may improve consistency' : state.deckSize < 32 ? 'destruction risks thinning an already small deck' : 'deck-thinning value depends on the target card');
    if(/random/.test(text)){score-=1.15;reasons.push('random destruction may remove a card you wanted to keep');}
  }
  if (/create|creates|random .*joker|random .*jokers|legendary/.test(text)) {
    score += state.owned.some(slot => !slot) ? 1.1 : .15;
    reasons.push(state.owned.some(slot => !slot) ? 'can add a Joker while you have room' : 'created Joker likely needs a sell-to-buy decision');
  }
  if (/\$\s*\d|money|earn|sell value/.test(text)) { score += state.goal === 'Build economy' || state.money < 10 ? .8 : .35; reasons.push('supports your cash plan'); }
  if (/x\s*\d+(?:\.\d+)?\s*mult|\+\s*\d+\s*mult|\+\s*\d+\s*scores?/.test(text)) { score += .35; reasons.push('offers a direct scoring improvement'); }
  if (textFocusMatch(card)) { score += .75; reasons.push(`aligns with the ${state.handFocus} plan or deck notes`); }
  const targetPlan = targetAdvice(card);
  if (targetPlan) reasons.push(`target plan: ${targetPlan.targets}`);
  if (/destroy all other joker|destroy all other jokers/.test(text) && ownedCards().length > 0) { score -= Math.min(4, ownedCards().length * 1.15); reasons.push('high risk: it destroys your other Jokers'); }
  if (/random/.test(text) && !/creates? .*joker|legendary/.test(text)) { score -= .15; reasons.push('outcome is partly random'); }
  return {score:Math.max(0,Math.min(10,score)),reasons:reasons.length?reasons:['limited match to the current run plan']};
}

function packEstimate(pack) {
  const base = {Joker:4.55,Prop:4.25,Ghost:4.15}[pack.type] || 4;
  let score = base;
  if (pack.chooseCount > 1) score += .25 * Math.min(3,pack.chooseCount-1);
  const reserve = state.goal === 'Build economy' ? 8 : state.round <= 9 ? 5 : 3;
  if (state.money - Number(pack.price||0) < reserve) score -= 1.9;
  else score += .2;
  if (Number(pack.price||0) > state.money) score = 0;
  if (pack.type === 'Prop' && state.deckSize >= 42) score += .2;
  if (pack.type === 'Ghost' && ownedCards().length > 2) score -= .15;
  return Math.max(0,Math.min(6.2,score));
}

function currentMilestone() { return SPECIAL_STAGES.has(state.stage); }

function milestoneOffers() {
  const record = state.milestones[state.stage] || {offers:[null,null,null],selectedIndex:null,resolved:false};
  if (!Array.isArray(record.offers)) record.offers = [null,null,null];
  while (record.offers.length < 3) record.offers.push(null);
  return record;
}

function renderMilestone() {
  const panel = $('#milestonePanel');
  if (!currentMilestone()) { panel.hidden = true; panel.innerHTML = ''; return; }
  panel.hidden = false;
  const record = milestoneOffers();
  state.milestones[state.stage] = record;
  const complete=record.offers.filter(Boolean).length;
  const current = ownedCards(); const profile = profileFor(current); profile.cards = current;
  const rows = record.offers.slice(0,3).map((id,index) => {
    const card = id && cardById(id);
    const fit = card ? scoreOffer(card,null,profile.roles,profile.themes,current.length) : null;
    const recommended = card && record.offers.filter(Boolean).map(otherId => cardById(otherId)).filter(Boolean).sort((a,b)=>scoreOffer(b,null,profile.roles,profile.themes,current.length).score-scoreOffer(a,null,profile.roles,profile.themes,current.length).score)[0]?.id === card.id;
    return `<article class="milestone-choice ${record.selectedIndex === index ? 'selected' : ''}"><strong>${card ? esc(card.name) : `Rare / Legendary choice ${index+1}`}</strong>${card ? `<span class="rarity-pill">${esc(card.rarity)}</span><p>${esc(card.description)}</p><small>${fit.score.toFixed(1)} strategy fit${recommended ? ' · best current fit' : ''}</small>` : '<p>Enter one of the three Joker offers shown for this stage.</p>'}<div class="milestone-actions"><button class="button button-quiet" type="button" data-milestone-edit="${index}">${card ? 'Change' : 'Enter offer'}</button>${card ? `<button class="button ${recommended ? 'button-primary' : 'button-quiet'}" type="button" data-milestone-take="${index}" ${record.resolved||complete<3 ? 'disabled' : ''}>${record.selectedIndex === index || record.resolved && record.selectedIndex === index ? 'Chosen' : 'Take'}</button>` : ''}</div></article>`;
  }).join('');
  panel.innerHTML = `<div class="milestone-heading"><div><p class="eyebrow">MILESTONE · ${esc(state.stage)}</p><h3>Three Rare–Legendary Jokers</h3><p>Record all three free choices. The advisor will rank them for your build; take one before advancing.</p></div><span class="milestone-count">${complete}/3 entered</span></div><div class="milestone-choices">${rows}</div>`;
}

function buildRecommendation() {
  const current = ownedCards(); const profile = profileFor(current); profile.cards = current;
  const offers = state.shop.jokers.map((offer,index) => ({offer,index,card:offer.cardId && cardById(offer.cardId)})).filter(row=>row.card&&!row.offer.purchased);
  const freeSlot = state.owned.findIndex(slot=>!slot);
  const actions = [];
  const occupied = state.owned.map((slot,index)=>({slot,index,card:slot&&cardById(slot.cardId)})).filter(row=>row.card);
  const weak = occupied.filter(row=>row.slot.edition!=='Negative').map(row=>({...row,value:ownedJokerValue(row.card,row.slot,profile)})).sort((a,b)=>a.value-b.value)[0];
  for (const row of offers) {
    const price = Math.max(0,Number(row.offer.price)||0);
    let fit = scoreOffer(row.card,price,profile.roles,profile.themes,current.length);
    if (freeSlot >= 0) {
      if(price<=state.money)actions.push({kind:'buy',score:fit.score,label:`Buy ${row.card.name}`,detail:`${fit.reasons.slice(0,3).join(' · ')}. ${price ? `Costs $${price}; leaves $${state.money-price}.` : 'Free offer.'}`,index:row.index,target:row.card.name,fit});
    } else if (weak) {
      const reduced = state.owned.filter((_,index)=>index!==weak.index).map(slot=>cardById(slot.cardId)).filter(Boolean);
      const replacementProfile = profileFor(reduced); replacementProfile.cards=reduced;
      const sellValue = Math.max(0,Number(weak.slot.sellValue)||0);
      if(price>state.money+sellValue)continue;
      const replacement = scoreOffer(row.card,price,replacementProfile.roles,replacementProfile.themes,reduced.length,state.money+sellValue);
      const powerGain = replacement.score - weak.value;
      if (powerGain >= .75 && state.money+sellValue>=price) actions.push({kind:'replace',score:Math.min(9.8,replacement.score + Math.min(1,powerGain*.4)),label:`Sell ${weak.card.name} → buy ${row.card.name}`,detail:`${row.card.name} is a ${powerGain.toFixed(1)}-point upgrade over ${weak.card.name} in the current build. Selling returns about $${sellValue}; purchase costs $${price}.`,index:row.index,slotIndex:weak.index,target:row.card.name,fit:replacement});
    }
  }
  const openPacks = state.shop.packs.map((pack,index)=>({pack,index})).filter(({pack})=>pack.status==='open');
  for (const {pack,index} of openPacks) {
    const options = pack.options.map((id,optionIndex)=>({card:id&&cardById(id),optionIndex})).filter(option=>option.card&&option.card.type===pack.type).map(option=>({...option,fit:scoreConsumable(option.card)})).sort((a,b)=>b.fit.score-a.fit.score);
    const picks = options.slice(0,pack.chooseCount);
    if (picks.length === pack.chooseCount) actions.push({kind:'pack-picks',score:Math.min(9.5,4.2+picks.reduce((sum,pick)=>sum+pick.fit.score,0)/picks.length*.58),label:`Choose ${picks.map(p=>p.card.name).join(' + ')} from the ${pack.type} pack`,detail:picks.map(p=>`${p.card.name}: ${p.fit.reasons.slice(0,2).join(', ')}`).join(' · '),index,picks:picks.map(p=>p.optionIndex)});
    else actions.push({kind:'pack-open',score:5.25,label:`Finish the open ${pack.type} pack`,detail:`Enter the ${pack.offerCount} cards shown and the advisor will rank which ${pack.chooseCount} to take.`,index});
  }
  for (const {pack,index} of state.shop.packs.map((pack,index)=>({pack,index})).filter(({pack})=>pack.status==='sealed')) {
    if (pack.price <= state.money) actions.push({kind:'pack',score:packEstimate(pack),label:`Open the ${pack.type} pack`,detail:`Estimated value ${packEstimate(pack).toFixed(1)}/6.2 · contents are unknown until you record them · costs $${pack.price}.`,index});
  }
  const bestJoker = offers.map(row=>scoreOffer(row.card,row.offer.price,profile.roles,profile.themes,current.length).score).sort((a,b)=>b-a)[0] ?? 0;
  const rerollCost = Math.max(0,Number(state.rerollCost)||0);
  if (offers.length && state.money >= rerollCost + (state.goal==='Build economy'?8:state.round<=9?5:3) && bestJoker < 5.45) {
    const catalog = library.filter(card=>card.type==='Joker').map(card=>scoreOffer(card,Math.max(5,rerollCost),profile.roles,profile.themes,current.length).score).sort((a,b)=>b-a);
    const poolSignal = catalog.length ? catalog.slice(0,12).reduce((sum,value)=>sum+value,0)/Math.min(12,catalog.length) : 5;
    const rerollScore = Math.min(6.35,4.6+Math.max(0,poolSignal-bestJoker)*.18-Math.min(1.2,rerollCost/12));
    actions.push({kind:'reroll',score:rerollScore,label:`Reroll Jokers for $${rerollCost}`,detail:`Current best recorded Joker is ${bestJoker.toFixed(1)}/10. The catalog contains stronger possibilities, but the game's offer odds are unknown; keep the reserve in mind.`});
  }
  const reserve = state.goal==='Build economy'?8:state.round<=9?5:3;
  const milestonePending = currentMilestone() && !milestoneOffers().resolved;
  const advanceScore = state.money < reserve ? 5.05 : offers.length ? 3.35 : 4.15;
  if (!milestonePending) actions.push({kind:'advance',score:advanceScore,label:`Save your money and move to ${nextStage(state.stage)}`,detail:offers.length?`The recorded options do not beat saving $${state.money} for future shops.`:state.shop.jokers.some(offer=>offer.cardId)?`No unbought Joker offers remain. Save your money and move on if you have checked the other shop options.`:`No Joker offers are recorded yet. Add the actual shop cards for a grounded comparison, or move on if you have checked and want to skip this shop.`});
  if (currentMilestone()) {
    const record=milestoneOffers();
    const entered=record.offers.map((id,index)=>({card:id&&cardById(id),index})).filter(row=>row.card);
    if (entered.length) {
      const ranked=entered.map(row=>({...row,fit:scoreOffer(row.card,null,profile.roles,profile.themes,current.length)})).sort((a,b)=>b.fit.score-a.fit.score);
      if (entered.length<3) actions.push({kind:'input',score:9,label:'Enter all three milestone choices',detail:`${entered.length} of 3 entered. Record all three Rare–Legendary Jokers before locking in the best pick.`});
      else if (ranked[0] && !record.resolved) actions.push({kind:'milestone',score:10,label:`Take ${ranked[0].card.name}`,detail:`Best of the three free milestone Jokers: ${ranked[0].fit.reasons.slice(0,3).join(' · ')}. This choice does not spend shop money.`,index:ranked[0].index});
    } else actions.push({kind:'input',score:9,label:'Enter the three milestone Jokers',detail:'This is a Rare–Legendary choice stage. Record the three Jokers shown so their build fit can be ranked.'});
  }
  if (milestonePending) {
    const milestoneActions = actions.filter(action=>action.kind==='input'||action.kind==='milestone');
    if (milestoneActions.length) actions.splice(0,actions.length,...milestoneActions);
  }
  actions.sort((a,b)=>b.score-a.score);
  return {best:actions[0],alternatives:actions.slice(1,4),profile,offers,freeSlot,weak};
}

function recommendationButton(action, primary = false) {
  const attrs = action.kind==='buy' ? `data-advisor-buy="${action.index}"` : action.kind==='replace' ? `data-advisor-replace="${action.index}" data-advisor-slot="${action.slotIndex}"` : action.kind==='pack' || action.kind==='pack-open' ? `data-advisor-pack="${action.index}"` : action.kind==='pack-picks' ? `data-advisor-picks="${action.index}"` : action.kind==='reroll' ? 'data-advisor-reroll="true"' : action.kind==='advance' ? 'data-advisor-advance="true"' : action.kind==='milestone' ? `data-advisor-milestone="${action.index}"` : action.kind==='input' ? 'data-advisor-input="true"' : '';
  return attrs ? `<button class="button ${primary?'button-primary':'button-quiet'} advisor-action" ${attrs} type="button">${esc(action.label)}</button>` : '';
}

function activePropCards() {
  const cards = [];
  for (const item of state.inventory.filter(item=>item.type==='Prop'&&!item.spent)) cards.push(cardById(item.cardId) || item);
  for (const pack of state.shop.packs.filter(pack=>pack.type==='Prop'&&pack.status==='open')) {
    for (const id of pack.options) { const card=id&&cardById(id); if(card?.type==='Prop')cards.push(card); }
  }
  return [...new Map(cards.filter(card=>card&&card.type==='Prop').map(card=>[card.id||card.name,card])).values()];
}

function renderRecommendationDock(best) {
  const action = best || {label:'Add the visible shop options',detail:'Record the Jokers and pack prices to compare buying, packs, rerolling, and saving.'};
  const props = activePropCards().map(card=>({card,guide:targetAdvice(card)})).filter(row=>row.guide).slice(0,2);
  const targetNote = props.length ? `<p class="dock-target-note"><strong>Prop target:</strong> ${props.map(({card,guide})=>`${esc(card.name)} → ${esc(guide.targets)}`).join(' · ')}</p>` : '';
  $('#recommendationDock').innerHTML = `<div class="dock-copy"><p class="eyebrow">RECOMMENDED NEXT MOVE · ${esc(state.stage)}</p><strong>${esc(action.label)}</strong><small>${esc(action.detail || '')}</small></div>${best ? recommendationButton(best,true) : '<span class="dock-awaiting">Waiting for shop details</span>'}${targetNote}`;
}

function renderPropTargetSection() {
  const entries = activePropCards().map(card=>({card,guide:targetAdvice(card)})).filter(row=>row.guide).slice(0,4);
  if (!entries.length) return '<section class="advisor-block"><h3>Prop target advice</h3><p class="muted">Record a Prop pack choice or keep an unused Prop card in inventory to get a ranked target. Track key cards in Strategy and deck details for exact picks.</p></section>';
  return `<section class="advisor-block"><h3>Prop target advice</h3>${entries.map(({card,guide})=>`<div class="prop-target-block"><strong>${esc(card.name)} · target ${esc(guide.targets)}</strong><p>${esc(guide.reason)}</p><small>${esc(guide.basis)}</small></div>`).join('')}</section>`;
}

function renderAdvisor() {
  const current = ownedCards(); const profile = profileFor(current);
  const core = ['Chips','Mult','X Mult'];
  const coverage = [...core,'Economy','Scaling','Triggers','Joker slot'].map(role=>`<span class="role-chip ${profile.roles.has(role)?'':'missing'}">${profile.roles.has(role)?'✓':'＋'} ${role}</span>`).join('');
  const decision = buildRecommendation(); latestRecommendation = decision.best;
  const best = decision.best;
  const confidence = best?.kind==='input' ? 'Waiting on the three visible milestone choices.' : best?.kind==='milestone' ? 'Compared the three free milestone choices against your current build.' : best?.kind==='pack'||best?.kind==='pack-open'||best?.kind==='reroll' ? 'Estimate · random contents or offer odds are not known.' : 'Compared against the currently recorded shop options and run state.';
  const alternatives = decision.alternatives.map(action=>`<div class="alternative-row"><div><strong>${esc(action.label)}</strong><small>${esc(action.detail)}</small></div><span>${action.score.toFixed(1)}</span>${recommendationButton(action)}</div>`).join('');
  const memory = state.strategyLog.slice(-3).reverse().map(entry=>`<div class="memory-row"><strong>${esc(entry.stage)}</strong><span>${esc(entry.action)}</span><small>${esc(entry.note || '')}</small></div>`).join('') || '<p class="muted">Shop decisions are saved here as you advance stages.</p>';
  const milestoneHint = state.stage!=='12-3'&&SPECIAL_STAGES.has(nextStage(state.stage)) ? `<p class="milestone-reminder">Next stage ${esc(nextStage(state.stage))} is a 3-Joker Rare–Legendary choice. Plan your open slots and money before advancing.</p>` : '';
  const hasRecordedOffer = state.shop.jokers.some(offer=>Boolean(offer.cardId));
  const noInfo = !hasRecordedOffer && !currentMilestone() ? '<p class="advisor-warning">No Joker offers are recorded. Add the shop Jokers you see to compare Buy, Reroll, Pack, and Save accurately.</p>' : '';
  const emptyAlternatives = currentMilestone() && !milestoneOffers().resolved ? 'Enter all three Rare–Legendary choices, then take one before advancing.' : 'The next stage remains available if you decide to save.';
  $('#advisorContent').innerHTML = `<section class="decision-card"><p class="eyebrow">BEST NEXT MOVE · ${esc(state.stage)}</p><h3>${esc(best?.label || 'Record this shop')}</h3><p>${esc(best?.detail || 'Add the cards and prices shown in the shop to compare your options.')}</p><div class="decision-meta"><span>${confidence}</span><strong>${best ? `${best.score.toFixed(1)} strategic fit` : ''}</strong></div>${recommendationButton(best,true)}${noInfo}${milestoneHint}</section>${renderPropTargetSection()}<section class="advisor-block"><h3>Other options</h3><div class="alternative-list">${alternatives || `<p class="muted">${emptyAlternatives}</p>`}</div></section><section class="advisor-block"><h3>Build coverage</h3><div class="role-list">${coverage}</div><p class="profile-summary">Plan: ${esc(state.handFocus)} · ${state.deckSize} cards${state.deckNotes?` · notes: ${esc(state.deckNotes)}`:''} · ${decision.freeSlot} open Joker slot${decision.freeSlot===1?'':'s'}</p></section><details class="memory-block"><summary>Run memory · ${state.strategyLog.length} saved stage decisions</summary><div class="memory-list">${memory}</div></details>`;
  renderRecommendationDock(best);
}

function openPicker(context) {
  pickerContext = context;
  const picker = $('#pickerDialog');
  const packType = context.kind === 'pack' ? state.shop.packs[context.packIndex].type : '';
  const title = context.kind === 'owned' ? `Choose Joker for slot ${context.index + 1}` : context.kind === 'offer' ? `Choose shop Joker ${context.index + 1}` : context.kind === 'milestone' ? `Rare–Legendary milestone choice ${context.index + 1}` : `Choose ${packType} for pack option ${context.optionIndex + 1}`;
  $('#pickerTitle').textContent = title;
  const onlyJokers = context.kind === 'owned' || context.kind === 'offer' || context.kind === 'milestone';
  $('#typeFilter').disabled = onlyJokers;
  $('#typeFilter').value = onlyJokers ? 'Joker' : packType || 'All';
  $('#typeFilter').disabled = onlyJokers || context.kind === 'pack';
  $('#rarityFilter').disabled = context.kind === 'milestone';
  $('#rarityFilter').value = context.kind === 'milestone' ? 'Rare' : 'All';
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
    if (pickerContext.kind === 'milestone' && !['Rare','Legendary'].includes(card.rarity)) return false;
    if (pickerContext.kind !== 'milestone' && rarity !== 'All' && card.rarity !== rarity) return false;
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
  } else if (pickerContext.kind === 'milestone') {
    const record = milestoneOffers();
    record.offers[pickerContext.index] = card.id;
    record.selectedIndex = null;
    record.resolved = false;
    state.milestones[state.stage] = record;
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
    logStrategy(`Opened ${pack.type} pack`, `Paid $${price}; content value is pending the visible card choices.`);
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
  const ranked = pack.options.map((id,optionIndex)=>({card:id&&cardById(id),optionIndex})).filter(option=>option.card&&option.card.type===pack.type).map(option=>({...option,score:scoreConsumable(option.card).score})).sort((a,b)=>b.score-a.score);
  const recommended = new Set(ranked.slice(0,pack.chooseCount).map(option=>option.optionIndex));
  const rows = pack.options.map((id, optionIndex) => {
    const card = id && cardById(id);
    const selected = pack.selected.includes(optionIndex);
    const guide = card?.type === 'Prop' ? targetAdvice(card) : null;
    return `<div class="pack-choice-row ${selected ? 'selected' : ''} ${recommended.has(optionIndex) ? 'advisor-pick' : ''}"><button class="choice-check" type="button" data-toggle-pack-choice="${optionIndex}" aria-label="${selected ? 'Unselect' : 'Select'} option ${optionIndex + 1}">${selected ? '✓' : optionIndex + 1}</button><div class="choice-info"><strong>${card ? esc(card.name) : `Empty choice ${optionIndex + 1}`}${card&&recommended.has(optionIndex)?' · Advisor pick':''}</strong><small>${card ? `${esc(card.type)}${card.rarity ? ` · ${esc(card.rarity)}` : ''} · ${esc(card.description)}` : 'Pick a card from the searchable library.'}</small>${guide ? `<small class="choice-target">Suggested playing card: ${esc(guide.targets)} · ${esc(guide.reason)} ${esc(guide.basis)}</small>` : ''}</div><button class="button button-quiet" type="button" data-pick-pack-option="${optionIndex}">${card ? 'Change' : 'Choose card'}</button></div>`;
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
  logStrategy(`Selected ${selectedCards.map(card=>card.name).join(', ')}`,selectedCards.map(card=>card.description).join(' · '));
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
  logStrategy(`Skipped ${pack.type} pack`, 'No pack picks were kept.');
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
  logStrategy(`Bought ${card.name}`,`Paid $${price}; ${card.description}`);
  persist();
  render();
  showToast(`${card.name} added to your build`);
}

function logStrategy(action,note='') {
  state.strategyLog.push({stage:state.stage,action,note,money:state.money,owned:ownedCards().map(card=>card.name)});
  state.strategyLog=state.strategyLog.slice(-30);
}

function takeMilestone(index) {
  const record=milestoneOffers(); const cardId=record.offers[index]; const card=cardId&&cardById(cardId);
  if(!card) return showToast('Enter this Rare–Legendary Joker first.');
  if(record.resolved) return showToast('This milestone choice is already recorded.');
  let slotIndex=state.owned.findIndex(slot=>!slot);
  if(slotIndex<0){
    const current=ownedCards(); const profile=profileFor(current); profile.cards=current;
    const weakest=state.owned.map((slot,slotIndex)=>({slot,slotIndex,card:slot&&cardById(slot.cardId)})).filter(row=>row.card&&row.slot.edition!=='Negative').map(row=>({...row,value:ownedJokerValue(row.card,row.slot,profile)})).sort((a,b)=>a.value-b.value)[0];
    if(!weakest) return showToast('No Joker slot is available.');
    const refund=Math.max(0,Number(weakest.slot.sellValue)||0);
    if(!confirm(`Choose ${card.name} and sell ${weakest.card.name} for $${refund} to free a slot?`)) return;
    state.owned[weakest.slotIndex]=null; state.money+=refund; syncOwnedCapacity();
    slotIndex=state.owned.findIndex(slot=>!slot);
  }
  if(slotIndex<0) return showToast('Free a Joker slot before taking this milestone Joker.');
  state.owned[slotIndex]={cardId:card.id,edition:'Base',sellValue:1};
  record.selectedIndex=index; record.resolved=true; state.milestones[state.stage]=record;
  logStrategy(`Milestone: took ${card.name}`,card.description);
  persist();render();showToast(`${card.name} added to the run`);
}

function performReplacement(offerIndex,slotIndex) {
  const offer=state.shop.jokers[offerIndex];const card=offer&&offer.cardId&&cardById(offer.cardId);const slot=state.owned[slotIndex];
  if(!card||!slot) return showToast('That trade is no longer available.');
  const price=Math.max(0,Number(offer.price)||0);const refund=Math.max(0,Number(slot.sellValue)||0);
  if(state.money+refund<price) return showToast('You do not have enough coins after selling that Joker.');
  const oldCard=cardById(slot.cardId);state.money+=refund-price;
  state.owned[slotIndex]={cardId:card.id,edition:'Base',sellValue:1};offer.purchased=true;
  logStrategy(`Sold ${oldCard?.name||'Joker'} for ${card.name}`,`Refund $${refund}; paid $${price}.`);
  persist();render();showToast(`Sold ${oldCard?.name||'Joker'} and bought ${card.name}`);
}

function advanceStage() {
  if(state.shop.packs.some(pack=>pack.status==='open')) return showToast('Finish or skip the open pack before advancing.');
  if(currentMilestone() && !milestoneOffers().resolved) return showToast('Enter all three milestone Jokers, then take one before advancing.');
  if(state.stage==='12-3') return showToast('12-3 is the last tracked stage. Start a new run when you are ready.');
  const decision=latestRecommendation;
  logStrategy('Saved shop / advanced',decision?`Advisor suggested: ${decision.label}.`:'No recommendation was available.');
  state.stage=nextStage(state.stage);state.round=stageOrdinal(state.stage);
  state.shop.jokers=state.shop.jokers.map(offer=>({cardId:null,price:Math.max(0,Number(offer.price)||0),purchased:false}));
  state.shop.packs=state.shop.packs.map(pack=>({...blankPack(pack.type,pack.price),offerCount:pack.offerCount,chooseCount:pack.chooseCount,options:Array.from({length:pack.offerCount},()=>null)}));
  persist();render();showToast(`Stage ${state.stage} started. Your acquired Jokers and run memory stay.`);
}

function handleAdvisorAction(event) {
  const buy=event.target.closest('[data-advisor-buy]');
  const replace=event.target.closest('[data-advisor-replace]');
  const pack=event.target.closest('[data-advisor-pack]');
  const picks=event.target.closest('[data-advisor-picks]');
  const reroll=event.target.closest('[data-advisor-reroll]');
  const advance=event.target.closest('[data-advisor-advance]');
  const milestone=event.target.closest('[data-advisor-milestone]');
  const input=event.target.closest('[data-advisor-input]');
  if(buy)return buyJoker(Number(buy.dataset.advisorBuy));
  if(replace)return performReplacement(Number(replace.dataset.advisorReplace),Number(replace.dataset.advisorSlot));
  if(pack)return openPack(Number(pack.dataset.advisorPack));
  if(picks){
    const index=Number(picks.dataset.advisorPicks);const target=state.shop.packs[index];
    if(!target)return;
    target.selected=target.options.map((id,optionIndex)=>({id,optionIndex})).filter(item=>item.id&&cardById(item.id)?.type===target.type).map(item=>item.optionIndex).slice(0,target.chooseCount);
    persist();activePackIndex=index;renderPackDialog();$('#packDialog').showModal();return;
  }
  if(reroll)return $('#rerollButton').click();
  if(advance)return advanceStage();
  if(milestone)return takeMilestone(Number(milestone.dataset.advisorMilestone));
  if(input){$('#milestonePanel').scrollIntoView({behavior:'smooth',block:'center'});return;}
}

function bindEvents() {
  const advisorPanel = $('#advisorPanel');
  const advisorToggle = $('#advisorToggle');
  const advisorBackdrop = $('#advisorBackdrop');
  const setAdvisorOpen = open => {
    advisorPanel.classList.toggle('is-open', open);
    advisorPanel.setAttribute('aria-hidden', String(!open));
    advisorPanel.setAttribute('aria-modal', String(open));
    advisorPanel.inert = !open;
    advisorToggle.setAttribute('aria-expanded', String(open));
    advisorToggle.setAttribute('aria-label', open ? 'Build notes panel open' : 'Show build notes');
    advisorToggle.title = open ? 'Build notes panel open' : 'Show build notes';
    advisorToggle.inert = open;
    $('.app-shell').inert = open;
    advisorBackdrop.hidden = !open;
    document.body.classList.toggle('advisor-open', open);
    if (open) $('#closeAdvisor').focus();
    else advisorToggle.focus();
  };
  advisorToggle.addEventListener('click', () => setAdvisorOpen(!advisorPanel.classList.contains('is-open')));
  $('#closeAdvisor').addEventListener('click', () => setAdvisorOpen(false));
  advisorBackdrop.addEventListener('click', () => setAdvisorOpen(false));
  document.addEventListener('keydown', event => {
    if (!advisorPanel.classList.contains('is-open')) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      setAdvisorOpen(false);
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = [...advisorPanel.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')]
      .filter(element => !element.inert && element.getClientRects().length);
    if (!focusable.length) { event.preventDefault(); return; }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && (document.activeElement === first || !advisorPanel.contains(document.activeElement))) {
      event.preventDefault(); last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !advisorPanel.contains(document.activeElement))) {
      event.preventDefault(); first.focus();
    }
  });

  $('#newRun').addEventListener('click', () => {
    if (!confirm('Start a new run? This clears the current run from this browser. Export it first if you want to keep a copy.')) return;
    state = freshState(state.runNumber + 1);
    persist(); render(); showToast('New run started');
  });
  $('#stageInput').addEventListener('change', event => {
    const stage=parseStage(event.target.value);
    if(!stage){event.target.value=state.stage;return showToast('Use a stage from 1-1 through 12-3, such as 3-2.');}
    state.stage=stage;state.round=stageOrdinal(stage);persist();render();
  });
  $('#moneyInput').addEventListener('change', event => { state.money = Math.max(0, Number(event.target.value) || 0); persist(); render(); });
  $('#goalInput').addEventListener('change', event => { state.goal = event.target.value; persist(); render(); });
  $('#handFocusInput').addEventListener('change', event => { state.handFocus=HAND_FOCI.includes(event.target.value)?event.target.value:'Balanced';persist();renderAdvisor(); });
  $('#deckSizeInput').addEventListener('change', event => { state.deckSize=clamp(event.target.value,1,208,52);persist();renderRun();renderAdvisor(); });
  $('#deckNotesInput').addEventListener('input', event => { state.deckNotes=String(event.target.value||'').slice(0,180);persist();renderAdvisor(); });
  $('#addTargetCard').addEventListener('click', () => {
    if (state.deckTargets.length >= 20) return showToast('Track up to 20 key playing cards. Remove one first to add another.');
    state.deckTargets.push({rank:$('#targetRankInput').value,suit:$('#targetSuitInput').value,enhancement:$('#targetEnhancementInput').value});
    persist();render();showToast('Card added to the target planner');
  });
  $('#targetCardList').addEventListener('click', event => {
    const remove=event.target.closest('[data-remove-target]');
    if(!remove)return;
    state.deckTargets.splice(Number(remove.dataset.removeTarget),1);persist();render();
  });
  $('#rerollCost').addEventListener('change', event => { state.rerollCost=Math.max(0,Number(event.target.value)||0);persist();renderAdvisor(); });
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
  $('#nextRound').addEventListener('click', advanceStage);
  $('#rerollButton').addEventListener('click', () => {
    const price = Math.max(0, Number(state.rerollCost) || 0);
    if (state.money < price) return showToast('Not enough coins to reroll.');
    state.money -= price;
    logStrategy(`Rerolled Jokers for $${price}`,'The new offers still need to be entered before the next comparison.');
    state.shop.jokers = state.shop.jokers.map((offer,index) => ({cardId:null,price:Math.max(0,Number(offer.price)||(index===0?6:5)),purchased:false}));
    persist(); render(); showToast('Joker offers cleared for the reroll');
  });
  $('#advisorContent').addEventListener('click', handleAdvisorAction);
  $('#recommendationDock').addEventListener('click', handleAdvisorAction);
  $('#milestonePanel').addEventListener('click',event=>{
    const edit=event.target.closest('[data-milestone-edit]');const take=event.target.closest('[data-milestone-take]');
    if(edit)return openPicker({kind:'milestone',index:Number(edit.dataset.milestoneEdit)});
    if(take)return takeMilestone(Number(take.dataset.milestoneTake));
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
    state.shop.jokers.push({cardId:null,price:5,purchased:false}); persist(); renderOffers();renderAdvisor();
  });
  $('#addPackOffer').addEventListener('click', () => {
    if (state.shop.packs.length >= 8) return showToast('The shop can track up to 8 booster packs.');
    state.shop.packs.push(blankPack('Prop')); persist(); renderPacks();renderAdvisor();
  });
  $('#packOffers').addEventListener('input', event => {
    const field = event.target.closest('[data-pack-field]'); if (!field) return;
    const pack = state.shop.packs[Number(field.dataset.packIndex)];
    if (field.dataset.packField === 'price') pack.price = Math.max(0, Number(field.value)||0);
    persist();renderAdvisor();
  });
  $('#packOffers').addEventListener('change', event => {
    const field = event.target.closest('[data-pack-field]'); if (!field) return;
    const pack = state.shop.packs[Number(field.dataset.packIndex)];
    if (field.dataset.packField === 'offerCount') resizePack(pack, clamp(field.value,1,8,3));
    if (field.dataset.packField === 'chooseCount') pack.chooseCount = clamp(field.value,1,pack.offerCount,1);
    if (field.dataset.packField === 'type' && PACK_TYPES.includes(field.value)) { pack.type = field.value; pack.options = Array.from({length:pack.offerCount},()=>null); pack.selected = []; }
    persist(); renderPacks();renderAdvisor();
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
    const item = state.inventory[Number(button.dataset.toggleInventory)]; item.spent = !item.spent; persist(); renderInventory();renderAdvisor();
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
    const catalog = await response.json();
    if (!Array.isArray(catalog)) throw new Error('Card catalog must be a JSON array.');
    for (const card of catalog) byId.set(card.id, card); // Keep archived IDs resolvable for saved run history.
    library = catalog.filter(card => card.status !== 'retired'); // Only current Jokers appear in new pickers and recommendations.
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
