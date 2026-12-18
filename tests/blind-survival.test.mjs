import test from "node:test";
import assert from "node:assert/strict";
import {createStandardDeckState,normalizeDeckState} from "../deck-evolution.mjs";
import {simulateBlindSurvival} from "../blind-survival.mjs";

const deck=createStandardDeckState();
const firstEight=deck.cards.slice(0,8).map(card=>card.instanceId);
const input=(overrides={})=>({
 deckState:deck,currentHandIds:firstEight,discardIds:[],
 jokers:[],catalog:[],context:{roundNumber:1,handNumberInRound:1,handLevels:{}},
 blindTarget:1,handsRemaining:2,discardsRemaining:3,trials:40,seed:12345,
 ...overrides
});

test("blind survival requires a complete deck snapshot and a valid current hand",()=>{
 const partial=normalizeDeckState({initialized:false,cards:deck.cards.slice(0,12)});
 const result=simulateBlindSurvival(input({deckState:partial}));
 assert.equal(result.complete,false);
 assert.ok(result.blockers.some(message=>message.includes("complete Deck Evolution snapshot")));
});
test("blind survival estimates a valid score distribution over multiple hands",()=>{
 const result=simulateBlindSurvival(input());
 assert.equal(result.complete,true);
 assert.equal(result.trials,40);
 assert.equal(result.keep.complete,true);
 assert.equal(result.keep.clearProbability,1);
 assert.equal(result.keep.clearedTrials,40);
 assert.equal(result.keep.averageScorePerHand.length,2);
 assert.ok(result.keep.averageTotalScore>0);
});
test("selected discards are compared against keeping the current hand",()=>{
 const result=simulateBlindSurvival(input({
  discardIds:[firstEight[0],firstEight[1]],discardsRemaining:2
 }));
 assert.equal(result.complete,true);
 assert.equal(result.selected.complete,true);
 assert.equal(result.selectedDiscardCount,2);
 assert.ok(["keep","selected-discard","suggested-discard"].includes(result.recommendation));\n assert.ok(result.suggested);\n assert.ok(result.suggested.complete);
});
test("discard advisor produces a bounded first-hand suggestion from scoring combinations",()=>{
 const result=simulateBlindSurvival(input());
 assert.equal(result.complete,true);
 assert.ok(result.suggestedDiscardIds.length<=3);
 assert.ok(result.suggestedDiscardIds.every(id=>firstEight.includes(id)));
 assert.ok(result.suggested);
 assert.equal(result.suggested.complete,true);
 assert.equal(result.suggestedDiscardRanks.length,8);
});
test("discard advisor suggestions are repeatable with the same seed",()=>{
 const first=simulateBlindSurvival(input({trials:25}));
 const second=simulateBlindSurvival(input({trials:25}));
 assert.deepEqual(first.suggestedDiscardIds,second.suggestedDiscardIds);
 assert.equal(first.suggested?.averageTotalScore,second.suggested?.averageTotalScore);
});
test("entered hand size must match the selected cards",()=>{
 const result=simulateBlindSurvival(input({handSize:7}));
 assert.equal(result.complete,false);
 assert.ok(result.blockers.some(message=>message.includes("must match the entered hand size")));
});
test("discard count cannot exceed the remaining discard allowance",()=>{
 const result=simulateBlindSurvival(input({
  discardIds:[firstEight[0]],discardsRemaining:0
 }));
 assert.equal(result.complete,false);
 assert.ok(result.blockers.some(message=>message.includes("exceed the remaining discard count")));
});
test("discard targets must belong to the selected current hand",()=>{
 const result=simulateBlindSurvival(input({discardIds:["not-in-hand"]}));
 assert.equal(result.complete,false);
 assert.ok(result.blockers.some(message=>message.includes("must also be selected")));
});
test("unsupported Joker scoring rules block the simulation instead of inventing damage",()=>{
 const result=simulateBlindSurvival(input({
  jokers:[{cardId:"joker-unknown-test",edition:"Base"}],
  catalog:[{id:"joker-unknown-test",name:"Unknown Test Joker",type:"Joker",rarity:"Common",description:"An unimplemented effect."}]
 }));
 assert.equal(result.complete,false);
 assert.ok(result.blockers.some(message=>message.includes("Scoring rule not implemented")));
});
test("seeded simulations are repeatable",()=>{
 const first=simulateBlindSurvival(input({trials:25}));
 const second=simulateBlindSurvival(input({trials:25}));
 assert.equal(first.keep.averageTotalScore,second.keep.averageTotalScore);
 assert.equal(first.keep.clearProbability,second.keep.clearProbability);
});
test("invalid blind targets are rejected",()=>{
 const result=simulateBlindSurvival(input({blindTarget:0}));
 assert.equal(result.complete,false);
 assert.ok(result.blockers.some(message=>message.includes("score requirement")));
});
