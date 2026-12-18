import test from "node:test";
import assert from "node:assert/strict";
import {
 createEmptyDeckState,createStandardDeckState,normalizeDeckState,getDeckMetrics,
 addDeckCard,updateDeckCard,markDeckSnapshotComplete,removeDeckCard,previewConsumable,
 importDeckSnapshot,exportDeckSnapshot,getDeterministicConsumableRule,reconcileScenarioWithDeck
} from "../deck-evolution.mjs";

const base=(overrides={})=>({
 ...createEmptyDeckState(),
 ...overrides
});
const stateWithCards=(cards,extra={})=>normalizeDeckState({
 ...createEmptyDeckState(),initialized:true,baselineCount:cards.length,cards,...extra
});
const card=(instanceId,rank,suit,extra={})=>({
 instanceId,rank,suit,enhancement:"Base",edition:"Base",seal:"None",level:1,...extra
});

test("standard deck initialization creates 52 unique rank-suit cards",()=>{
 const deck=createStandardDeckState();
 assert.equal(deck.initialized,true);
 assert.equal(deck.cards.length,52);
 assert.equal(new Set(deck.cards.map(row=>row.instanceId)).size,52);
 assert.equal(getDeckMetrics(deck).stoneCardsInDeck,0);
});
test("deck metrics count enhanced and Stone cards separately",()=>{
 const deck=stateWithCards([
  card("a","A","Spades"),
  card("b","K","Hearts",{enhancement:"Score"}),
  card("c",null,null,{enhancement:"Stone"})
 ]);
 const metrics=getDeckMetrics(deck);
 assert.equal(metrics.fullDeckSize,3);
 assert.equal(metrics.enhancedCardsInDeck,2);
 assert.equal(metrics.stoneCardsInDeck,1);
});
test("manual add and remove update modeled deck counters",()=>{
 let deck=createEmptyDeckState();
 deck=addDeckCard(deck,{rank:"Q",suit:"Spades",enhancement:"Base"});
 assert.equal(deck.cards.length,1);
 assert.equal(deck.stats.cardsAddedTotal,1);
 deck=removeDeckCard(deck,deck.cards[0].instanceId);
 assert.equal(deck.cards.length,0);
 assert.equal(deck.stats.cardsDestroyedTotal,0);
});
test("Double Blessing, Amplification Blessing and Beast Tamer apply exact enhancements",()=>{
 let deck=stateWithCards([
  card("a","A","Hearts"),card("b","K","Clubs"),card("c","Q","Spades")
 ]);
 deck=previewConsumable("prop-double-blessing",["a","b"],deck).deckState;
 assert.equal(deck.cards[0].enhancement,"Score");
 assert.equal(deck.cards[1].enhancement,"Score");
 deck=previewConsumable("prop-amplification-blessing",["c"],deck).deckState;
 assert.equal(deck.cards[2].enhancement,"Mult");
 deck=previewConsumable("prop-zebra",["a","b"],deck).deckState;
 assert.equal(deck.cards[0].enhancement,"Beast Tamer");
 assert.equal(deck.cards[0].level,1);
});
test("Stone Seal removes rank and suit and is counted for full-deck Jokers",()=>{
 const deck=previewConsumable(
  "prop-stone-seal",["a"],
  stateWithCards([card("a","9","Diamonds")])
 ).deckState;
 assert.equal(deck.cards[0].rank,null);
 assert.equal(deck.cards[0].suit,null);
 assert.equal(getDeckMetrics(deck).stoneCardsInDeck,1);
});
test("suit conversion changes only selected cards",()=>{
 const deck=previewConsumable(
  "prop-heart-conversion",["a","b"],
  stateWithCards([card("a","A","Clubs"),card("b","Q","Spades"),card("c","K","Diamonds")])
 ).deckState;
 assert.deepEqual(deck.cards.map(row=>row.suit),["Hearts","Hearts","Diamonds"]);
});
test("Death Festival removes targets and increments destruction count",()=>{
 const deck=previewConsumable(
  "prop-death-festival",["b","c"],
  stateWithCards([card("a","A","Spades"),card("b","K","Hearts"),card("c","Q","Clubs")])
 ).deckState;
 assert.deepEqual(deck.cards.map(row=>row.instanceId),["a"]);
 assert.equal(deck.stats.cardsDestroyedTotal,2);
});
test("Sprout Mark raises ranks and refuses Ace rather than guessing wraparound",()=>{
 const initial=stateWithCards([card("a","Q","Spades"),card("b","A","Hearts")]);
 const upgraded=previewConsumable("prop-sprout-mark",["a"],initial).deckState;
 assert.equal(upgraded.cards[0].rank,"K");
 assert.throws(()=>previewConsumable("prop-sprout-mark",["b"],initial),/cannot increase an Ace further/);
});
test("Metamorphosis copies donor card identity attributes into source without consuming donor",()=>{
 const initial=stateWithCards([
  card("source","2","Spades",{enhancement:"Base"}),
  card("donor","Q","Hearts",{enhancement:"Glass",edition:"Foil",seal:"Red",level:1})
 ]);
 const result=previewConsumable("prop-metamorphosis",["source","donor"],initial);
 assert.equal(result.deckState.cards.length,2);
 assert.deepEqual(
  (({rank,suit,enhancement,edition,seal})=>({rank,suit,enhancement,edition,seal}))(result.deckState.cards[0]),
  {rank:"Q",suit:"Hearts",enhancement:"Glass",edition:"Foil",seal:"Red"}
 );
 assert.equal(result.deckState.cards[1].instanceId,"donor");
});
test("Red, Gold, Black, Blue and Purple brands set their matching seals",()=>{
 for(const [id,seal] of [
  ["ghost-red-brand","Red"],["ghost-gold-brand","Gold"],["ghost-dark-brand","Black"],
  ["ghost-blue-brand","Blue"],["ghost-purple-brand","Purple"]
 ]){
  const deck=previewConsumable(id,["a"],stateWithCards([card("a","J","Clubs")])).deckState;
  assert.equal(deck.cards[0].seal,seal);
 }
});
test("Mirror adds two exact copies with unique identities",()=>{
 const result=previewConsumable(
  "ghost-mirror",["a"],
  stateWithCards([card("a","K","Diamonds",{enhancement:"Score",seal:"Gold"})])
 );
 assert.equal(result.deckState.cards.length,3);
 assert.equal(result.deckState.stats.cardsAddedTotal,2);
 assert.equal(new Set(result.deckState.cards.map(row=>row.instanceId)).size,3);
 assert.ok(result.deckState.cards.slice(1).every(row=>row.rank==="K"&&row.enhancement==="Score"&&row.seal==="Gold"));
});
test("Awakening Codex upgrades every modeled poker hand level by one",()=>{
 const result=previewConsumable("ghost-awakening-codex",[],createEmptyDeckState());
 assert.equal(result.deckState.handLevels["High Card"],2);
 assert.equal(result.deckState.handLevels["Flush Five"],2);
});
test("money consumables create a preview but do not edit the tournament run",()=>{
 const greedy=previewConsumable("prop-greedy-tentacles",[],createEmptyDeckState(),{money:13});
 assert.equal(greedy.moneyAfter,20);
 const harvest=previewConsumable("prop-harvest-bell",[],createEmptyDeckState(),{
  owned:[{sellValue:8},{sellValue:50}]
 });
 assert.equal(harvest.moneyAfter,50);
});
test("random and unmodeled consumables are not guessed or marked used",()=>{
 const initial=stateWithCards([card("a","A","Spades")]);
 const result=previewConsumable("ghost-spectrum-brand",["a"],initial);
 assert.equal(result.supported,false);
 assert.equal(result.deckState,undefined);
 assert.equal(getDeterministicConsumableRule("ghost-spectrum-brand"),null);
 assert.equal(previewConsumable("ghost-flame-altar",[],initial).supported,false);
});
test("target validation prevents unsupported or ambiguous target counts",()=>{
 const initial=stateWithCards([card("a","A","Spades")]);
 assert.throws(()=>previewConsumable("prop-quantum-twins",["a"],initial),/Select exactly 2 target cards/);
 assert.throws(()=>previewConsumable("prop-death-festival",["missing"],initial),/no longer in the modeled deck/);
});
test("duplicate or blank instance IDs are rejected on import",()=>{
 assert.throws(()=>normalizeDeckState({
  initialized:true,cards:[card("dup","A","Spades"),card("dup","K","Hearts")]
 }),/unique/);
});

test("Stone cards can be added manually without a rank or suit",()=>{
 const deck=addDeckCard(createEmptyDeckState(),{enhancement:"Stone"});
 assert.equal(deck.cards[0].rank,null);
 assert.equal(deck.cards[0].suit,null);
 assert.equal(getDeckMetrics(deck).trackedStoneCards,1);
 assert.equal(getDeckMetrics(deck).complete,false);
});
test("confirming a complete manually built deck starts current event counters at zero",()=>{
 let deck=createEmptyDeckState();
 deck=addDeckCard(deck,{rank:"A",suit:"Spades"});
 deck=addDeckCard(deck,{rank:"K",suit:"Hearts"});
 deck=markDeckSnapshotComplete(deck,{cardsAddedTotal:7,cardsDestroyedTotal:3});
 assert.equal(getDeckMetrics(deck).complete,true);
 assert.equal(getDeckMetrics(deck).fullDeckSize,2);
 assert.equal(getDeckMetrics(deck).cardsAddedCurrent,7);
 assert.equal(getDeckMetrics(deck).cardsDestroyedCurrent,3);
});
test("historical counters must be whole numbers and nonnegative",()=>{
 const partial=createStandardDeckState();
 assert.throws(()=>markDeckSnapshotComplete(partial,{cardsAddedTotal:-1,cardsDestroyedTotal:0}),/whole number/);
 assert.throws(()=>markDeckSnapshotComplete(partial,{cardsAddedTotal:1.5,cardsDestroyedTotal:0}),/whole number/);
});
test("card corrections do not count as added or destroyed in-game events",()=>{
 let deck=createStandardDeckState();
 const id=deck.cards[0].instanceId;
 deck=updateDeckCard(deck,id,{enhancement:"Glass",edition:"Foil",seal:"Red"});
 assert.equal(deck.cards[0].enhancement,"Glass");
 assert.equal(deck.cards[0].edition,"Foil");
 deck=updateDeckCard(deck,id,{faceDown:true,debuffed:true});
 assert.equal(deck.cards[0].faceDown,true);
 assert.equal(deck.cards[0].debuffed,true);
 assert.equal(deck.stats.cardsAddedTotal,0);
 assert.equal(deck.stats.cardsDestroyedTotal,0);
});
test("deck snapshot reconciliation updates a saved hand to evolved rank, suit and enhancement",()=>{
 let deck=createStandardDeckState();
 deck=previewConsumable("prop-double-blessing",["base-hearts-K"],deck).deckState;
 const scenario={
  playedCards:[{instanceId:"hand-kh",rank:"K",suit:"Hearts",enhancement:"Base",edition:"Base",seal:"None"}],
  heldCards:[],context:{handLevel:1}
 };
 const synced=reconcileScenarioWithDeck(scenario,deck);
 assert.equal(synced.complete,true);
 assert.equal(synced.matched,1);
 assert.equal(synced.missing.length,0);
 assert.equal(synced.scenario.playedCards[0].enhancement,"Score");
});
test("complete deck reconciliation identifies a hand card that was destroyed",()=>{
 let deck=createStandardDeckState();
 deck=previewConsumable("prop-death-festival",["base-hearts-K"],deck).deckState;
 const scenario={
  playedCards:[{instanceId:"hand-kh",rank:"K",suit:"Hearts",enhancement:"Base"}],
  heldCards:[],context:{}
 };
 const synced=reconcileScenarioWithDeck(scenario,deck);
 assert.equal(synced.complete,true);
 assert.equal(synced.missing.length,1);
});
test("Awakening Codex increments from existing hand levels instead of resetting them",()=>{
 const result=previewConsumable("ghost-awakening-codex",[],createEmptyDeckState(),{
  handLevels:{"Pair":4,"Flush":7}
 });
 assert.equal(result.deckState.handLevels.Pair,5);
 assert.equal(result.deckState.handLevels.Flush,8);
 assert.equal(result.deckState.handLevels["High Card"],2);
 assert.equal(result.deckState.initialized,false);
});
test("Blue and Purple seals are counted as unmodeled downstream triggers",()=>{
 let deck=createStandardDeckState();
 deck=previewConsumable("ghost-blue-brand",["base-spades-A"],deck).deckState;
 deck=previewConsumable("ghost-purple-brand",["base-hearts-A"],deck).deckState;
 assert.equal(getDeckMetrics(deck).unmodeledSeals,2);
});

test("imported custom effects remain visible and are flagged instead of becoming Base",()=>{
 const deck=normalizeDeckState({
  initialized:true,baselineCount:1,
  cards:[card("a","A","Spades",{enhancement:"Crystal",edition:"Prismatic",seal:"Cosmic"})]
 });
 const metrics=getDeckMetrics(deck);
 assert.equal(deck.cards[0].enhancement,"Crystal");
 assert.equal(deck.cards[0].edition,"Prismatic");
 assert.equal(deck.cards[0].seal,"Cosmic");
 assert.equal(metrics.unmodeledEnhancements,1);
 assert.equal(metrics.unmodeledEditions,1);
 assert.equal(metrics.unmodeledSeals,1);
});
test("reconciler identifies a hand card with unsupported imported effects",()=>{
 const deck=normalizeDeckState({
  initialized:true,baselineCount:1,
  cards:[card("a","A","Spades",{enhancement:"Crystal"})]
 });
 const synced=reconcileScenarioWithDeck({
  playedCards:[{instanceId:"hand-a",rank:"A",suit:"Spades",enhancement:"Base"}],
  heldCards:[],context:{}
 },deck);
 assert.equal(synced.unsupportedCards.length,1);
 assert.ok(synced.unsupportedCards[0].properties.includes("enhancement Crystal"));
});
test("deck snapshot export and import preserve card state and history",()=>{
 const initial=previewConsumable(
  "prop-golden-deity",["a"],stateWithCards([card("a","A","Spades")])
 ).deckState;
 const imported=importDeckSnapshot(exportDeckSnapshot(initial));
 assert.equal(imported.cards[0].enhancement,"Gold");
 assert.equal(imported.history.length,1);
});
test("applied inventory occurrence is recorded separately from actual game inventory",()=>{
 const initial=stateWithCards([card("a","A","Spades")]);
 const result=previewConsumable("prop-shattered-mirror",["a"],initial,{inventoryIndex:3});
 assert.deepEqual(result.deckState.usedInventoryKeys,["prop-shattered-mirror::3"]);
 assert.equal(initial.cards[0].enhancement,"Base");
});
