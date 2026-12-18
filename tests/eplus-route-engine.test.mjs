import test from "node:test";
import assert from "node:assert/strict";
import {
  stageOrdinal,stageFromOrdinal,getPlanningReserve,parseOptionalScore,
  forecastJokerStates,projectScaling,buildEPlusRoutePlan,createRouteSettings
} from "../eplus-route-engine.mjs";
import { createStandardDeckState,previewConsumable } from "../deck-evolution.mjs";

const catalog=[
 {id:"joker-jolly-joker",name:"Jolly Joker",type:"Joker",rarity:"Common",description:"+8 Mult if played hand contains a Pair.",status:"active"},
 {id:"joker-clay-miner",name:"Clay Miner",type:"Joker",rarity:"Uncommon",description:"+4 Mult for each Stone Card in your full deck.",status:"active"},
 {id:"joker-cavendish",name:"Cavendish",type:"Joker",rarity:"Common",description:"X3 Mult.",status:"active"},
 {id:"joker-bull",name:"Bull",type:"Joker",rarity:"Common",description:"+2 Scores for each $1 you have.",status:"active"},
 {id:"joker-popcorn",name:"Popcorn",type:"Joker",rarity:"Uncommon",description:"+15 Mult. At the end of each round, gain +5 Mult. Self-destructs when Mult exceeds +40.",status:"active"},
 {id:"joker-refrigerator",name:"Refrigerator",type:"Joker",rarity:"Rare",description:"Popcorn will not be reduced or self-destruct.",status:"active"},
 {id:"joker-precision-bet",name:"Precision Bet",type:"Joker",rarity:"Uncommon",description:"After clearing a round with a single hand, current Mult increases by 1 and the increment increases by +1.",status:"active"},
 {id:"joker-fortune-teller",name:"Fortune Teller",type:"Joker",rarity:"Uncommon",description:"Gains X0.1 Mult for each Prop Card used this run.",status:"active"},
 {id:"joker-constellation",name:"Constellation",type:"Joker",rarity:"Uncommon",description:"Gains X0.1 Mult every time an Astrology Card is used.",status:"active"},
 {id:"joker-hologram",name:"Hologram",type:"Joker",rarity:"Rare",description:"Gains X0.25 Mult every time a playing card is added to your deck.",status:"active"},
 {id:"joker-killer-rare",name:"Killer",type:"Joker",rarity:"Rare",description:"For each card destroyed, gain X0.25 Mult.",status:"active"},
 {id:"joker-diamond-joker",name:"Diamond Joker",type:"Joker",rarity:"Rare",description:"For each Stone Card in your full deck, gain X0.5 Mult.",status:"active"},
 {id:"prop-one",name:"Lucky Talisman",type:"Prop",description:"Enhances a card to a Lucky Card.",status:"active"},
 {id:"ghost-burning-embers",name:"Burning Embers",type:"Ghost",description:"Adds Polychrome to a random Joker and destroys all other Jokers.",status:"active"},
 {id:"ghost-ultimate-descent",name:"Ultimate Descent",type:"Ghost",description:"Creates a random Rare Joker and sets money to $0.",status:"active"}
];
const hand={
 playedCards:[
  {instanceId:"k1",rank:"K",suit:"Hearts",enhancement:"Base",edition:"Base",seal:"None"},
  {instanceId:"k2",rank:"K",suit:"Spades",enhancement:"Base",edition:"Base",seal:"None"}
 ],
 heldCards:[],context:{handLevel:1,roundNumber:1,handNumberInRound:1}
};
const makeRun=(patch={})=>({
 runNumber:1,stage:"1-1",round:1,money:12,goal:"E+ damage",handFocus:"Pair",deckSize:52,
 baseSlots:2,owned:[{cardId:"joker-jolly-joker",edition:"Base",sellValue:2},null],
 shop:{jokers:[
  {cardId:"joker-cavendish",price:6,purchased:false},
  {cardId:"joker-bull",price:5,purchased:false}
 ],packs:[{type:"Prop",price:4,status:"sealed",offerCount:3,chooseCount:1,options:[null,null,null]}]},
 inventory:[],milestones:{},...patch
});

test("stage ordinals map the full 12 by 3 route correctly",()=>{
 assert.equal(stageOrdinal("1-1"),1);
 assert.equal(stageOrdinal("3-3"),9);
 assert.equal(stageOrdinal("8-3"),24);
 assert.equal(stageOrdinal("12-3"),36);
 assert.equal(stageFromOrdinal(24),"8-3");
});
test("planning reserve matches the live run advisor policy",()=>{
 assert.equal(getPlanningReserve(makeRun()),5);
 assert.equal(getPlanningReserve(makeRun({stage:"4-1"})),3);
 assert.equal(getPlanningReserve(makeRun({goal:"Build economy"})),8);
});
test("optional score inputs accept scientific notation without inventing a default",()=>{
 assert.equal(parseOptionalScore("1e300"),1e300);
 assert.equal(parseOptionalScore(""),null);
 assert.equal(parseOptionalScore("-1"),null);
 assert.equal(parseOptionalScore("n/a"),null);
});
test("forecast scaling preserves current counters and adds only entered future events",()=>{
 const states=forecastJokerStates(
  {"joker-fortune-teller":{},"joker-constellation":{}},
  {propUses:3,astrologyUses:2,cardsAdded:4,cardsDestroyed:2,stoneCardsAdded:3},
  "1-1",
  {propsUsed:2,astrologyUses:1,cardsAddedToDeck:4,cardsDestroyedTotal:2,stoneCardsInDeck:1}
 );
 assert.equal(states["joker-fortune-teller"].currentXMult,1.5);
 assert.equal(states["joker-constellation"].currentXMult,1.3);
 assert.equal(states["joker-hologram"].currentXMult,3);
 assert.equal(states["joker-killer-rare"].currentXMult,2);
 assert.equal(states["joker-diamond-joker"].currentXMult,3);
});
test("Precision Bet uses triangular growth and Magic Mask breaks above its limit",()=>{
 const scaling=projectScaling([
  {cardId:"joker-precision-bet"},{cardId:"joker-magic-mask"}
 ],catalog,{jokerStates:{"joker-magic-mask":{currentMult:52}}},
 {singleHandClears:4,discards:3,magicMaskRoundsLeft:6},
 makeRun());
 const bet=scaling.details.find(row=>row.id==="joker-precision-bet");
 const mask=scaling.details.find(row=>row.id==="joker-magic-mask");
 assert.equal(bet.projected,10);
 assert.equal(mask.projected,64);
 assert.equal(mask.broken,true);
 assert.ok(scaling.brokenIds.includes("joker-magic-mask"));
});
test("Popcorn projection respects its expiry and Refrigerator protection",()=>{
 const run=makeRun({stage:"1-1"});
 const alone=projectScaling([{cardId:"joker-popcorn"}],catalog,{}, {},run);
 assert.ok(alone.brokenIds.includes("joker-popcorn"));
 const protectedBuild=projectScaling([{cardId:"joker-popcorn"},{cardId:"joker-refrigerator"}],catalog,{}, {},run);
 assert.ok(!protectedBuild.brokenIds.includes("joker-popcorn"));
});
test("route search compares visible buys and preserves a save option",()=>{
 const result=buildEPlusRoutePlan({
  runState:makeRun(),catalog,scenario:hand,
  settings:createRouteSettings({fullDeckSize:52}),requiredScore:100,ePlusTarget:500
 });
 assert.ok(result.routes.length>1);
 assert.equal(result.currentScore,300);
 assert.ok(result.routes.some(route=>route.actions.some(a=>a.name==="Cavendish")));
 assert.ok(result.routes.some(route=>route.actions.some(a=>a.type==="save")));
 assert.equal(result.routes[0].passesBlind,true);
 assert.ok(result.routes[0].projectedScore>=result.routes[1].projectedScore);
});
test("route optimizer chooses the better Joker trigger order for current and projected score",()=>{
 const run=makeRun({
  owned:[{cardId:"joker-jolly-joker",edition:"Base",sellValue:2},null],
  shop:{jokers:[{cardId:"joker-cavendish",price:6,purchased:false}],packs:[]}
 });
 const result=buildEPlusRoutePlan({runState:run,catalog,scenario:hand,settings:createRouteSettings(),requiredScore:100,ePlusTarget:500});
 const best=result.routes.find(route=>route.actions.some(action=>action.name==="Cavendish"));
 assert.ok(best);
 assert.deepEqual(best.lineup.map(slot=>slot.cardId),["joker-jolly-joker","joker-cavendish"]);
 assert.equal(best.currentScore,900);
 assert.ok(best.orderRefinement.includes("All Joker orders"));
});

test("route search respects cash and reserve when no score target is entered",()=>{
 const run=makeRun({money:4,shop:{jokers:[{cardId:"joker-cavendish",price:6,purchased:false}],packs:[]}});
 const result=buildEPlusRoutePlan({runState:run,catalog,scenario:hand,settings:createRouteSettings()});
 assert.ok(result.routes.every(route=>route.moneyAfter>=0));
 assert.ok(result.routes.some(route=>route.actions[0].type==="save"));
});
test("full Joker slots produce a sell-and-buy alternative",()=>{
 const run=makeRun({owned:[
  {cardId:"joker-jolly-joker",edition:"Base",sellValue:3},
  {cardId:"joker-bull",edition:"Base",sellValue:2}
 ]});
 const result=buildEPlusRoutePlan({runState:run,catalog,scenario:hand,settings:createRouteSettings()});
 assert.ok(result.routes.some(route=>route.actions.some(a=>a.type==="sell")));
});
test("milestone choices are not selectable until all three offers are entered",()=>{
 const partial=makeRun({stage:"3-3",milestones:{"3-3":{offers:["joker-cavendish",null,null],resolved:false}}});
 const first=buildEPlusRoutePlan({runState:partial,catalog,scenario:hand});
 assert.ok(!first.routes.some(route=>route.actions.some(a=>a.type==="milestone")));
 const complete=makeRun({stage:"3-3",milestones:{"3-3":{offers:["joker-cavendish","joker-bull","joker-jolly-joker"],resolved:false}}});
 const second=buildEPlusRoutePlan({runState:complete,catalog,scenario:hand});
 assert.ok(second.routes.some(route=>route.actions.some(a=>a.type==="milestone")));
});
test("sealed packs are marked unknown while opened packs can rank recorded contents",()=>{
 const run=makeRun({shop:{jokers:[],packs:[
  {type:"Prop",price:4,status:"sealed",offerCount:3,chooseCount:1,options:[null,null,null]},
  {type:"Prop",price:4,status:"open",offerCount:2,chooseCount:1,options:["prop-one",null]}
 ]}});
 const result=buildEPlusRoutePlan({runState:run,catalog,scenario:hand});
 assert.equal(result.unknownPacks.length,1);
 assert.equal(result.packs.length,1);
 assert.equal(result.packs[0].picks[0].name,"Lucky Talisman");
});
test("available Prop and Ghost inventory is ranked with destructive and cash risks",()=>{
 const run=makeRun({inventory:[
  {cardId:"prop-one",name:"Lucky Talisman",type:"Prop",description:"Enhances a card to a Lucky Card.",spent:false},
  {cardId:"ghost-burning-embers",name:"Burning Embers",type:"Ghost",description:"Adds Polychrome to a random Joker and destroys all other Jokers.",spent:false},
  {cardId:"ghost-ultimate-descent",name:"Ultimate Descent",type:"Ghost",description:"Creates a random Rare Joker and sets money to $0.",spent:false},
  {cardId:"prop-one",name:"Lucky Talisman",type:"Prop",description:"Enhances a card to a Lucky Card.",spent:true}
 ]});
 const result=buildEPlusRoutePlan({runState:run,catalog,scenario:hand});
 assert.equal(result.inventoryAdvice.length,3);
 assert.equal(result.inventoryAdvice.find(item=>item.id==="ghost-burning-embers").risk,"Critical: destroys other Jokers");
 assert.equal(result.inventoryAdvice.find(item=>item.id==="ghost-ultimate-descent").risk,"High: empties cash");
});

test("route planning uses evolved card enhancements for the saved hand and verified deck metrics",()=>{
 let deck=createStandardDeckState();
 deck=previewConsumable("prop-double-blessing",["base-hearts-K"],deck).deckState;
 const result=buildEPlusRoutePlan({
  runState:makeRun({owned:[{cardId:"joker-jolly-joker",edition:"Base",sellValue:2},null]}),
  catalog,scenario:hand,settings:createRouteSettings(),deckState:deck
 });
 assert.equal(result.deckModel.complete,true);
 assert.equal(result.deckModel.fullDeckSize,52);
 assert.equal(result.deckModel.enhancedCardsInDeck,1);
 assert.equal(result.deckSync.matched,2);
 assert.equal(result.currentScore,600);
});
test("a complete deck snapshot blocks damage when the saved hand contains a destroyed card",()=>{
 let deck=createStandardDeckState();
 deck=previewConsumable("prop-death-festival",["base-hearts-K"],deck).deckState;
 const result=buildEPlusRoutePlan({
  runState:makeRun(),catalog,scenario:hand,settings:createRouteSettings(),deckState:deck
 });
 assert.equal(result.deckSync.complete,true);
 assert.equal(result.deckSync.missing.length,1);
 assert.equal(result.currentScore,null);
 assert.ok(result.warnings.some(text=>text.includes("cannot be reconciled with the complete deck snapshot")));
});

test("unsupported custom seal on a played deck card blocks an exact score claim",()=>{
 let deck=createStandardDeckState();
 deck.cards.find(card=>card.instanceId==="base-hearts-K").seal="Cosmic";
 const result=buildEPlusRoutePlan({
  runState:makeRun(),catalog,scenario:hand,settings:createRouteSettings(),deckState:deck
 });
 assert.equal(result.deckSync.unsupportedCards.length,1);
 assert.equal(result.currentScore,null);
 assert.ok(result.warnings.some(text=>text.includes("unmodeled enhancement, edition or seal")));
});
test("missing scoring scenario blocks score claims but still creates strategic routes",()=>{
 const result=buildEPlusRoutePlan({runState:makeRun(),catalog,scenario:null});
 assert.equal(result.currentScore,null);
 assert.ok(result.warnings.some(text=>text.includes("No scoring hand")));
 assert.ok(result.routes.length>0);
});
