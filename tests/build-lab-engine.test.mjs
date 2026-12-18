import test from "node:test";
import assert from "node:assert/strict";
import {
  createEmptyBuild,normalizeBuild,getCurrentCatalog,getCatalogCounts,addJoker,
  removeJoker,setJokerEdition,moveJoker,addConsumable,addDeckTarget,
  getBuildSummary,getScoringReadiness,searchCatalog
} from "../build-lab-engine.mjs";
const sample=[
 {id:"j1",type:"Joker",rarity:"Common",name:"Smiley Face",description:"Gives Mult",status:"active"},
 {id:"j2",type:"Joker",rarity:"Rare",name:"Hat Trick",description:"Pair and three of a kind",status:"active"},
 {id:"j-old",type:"Joker",rarity:"Common",name:"Old Joker",description:"Removed",status:"retired"},
 {id:"p1",type:"Prop",name:"Heart Conversion",description:"Converts cards",status:"active"},
 {id:"g1",type:"Ghost",name:"Red Brand",description:"Adds a seal",status:"active"}
];
test("catalog excludes retired cards and counts active entries",()=>{
 assert.equal(getCurrentCatalog(sample).length,4);
 assert.deepEqual(getCatalogCounts(sample),{Joker:2,Prop:1,Ghost:1,Common:1,Uncommon:0,Rare:1,Legendary:0});
});
test("adds Jokers to a slot and supports explicit replacement",()=>{
 let b=createEmptyBuild();b=addJoker(b,sample[0]);b=addJoker(b,sample[1]);
 assert.deepEqual(b.slots.slice(0,2).map(x=>x.cardId),["j1","j2"]);
 b=addJoker(b,sample[1],0);assert.equal(b.slots[0].cardId,"j2");
});
test("rejects retired and non-Joker cards in Joker slots",()=>{
 assert.throws(()=>addJoker(createEmptyBuild(),sample[2]),/current Joker/);
 assert.throws(()=>addJoker(createEmptyBuild(),sample[3]),/current Joker/);
});
test("moves Joker entries without losing edition metadata",()=>{
 let b=addJoker(createEmptyBuild(),sample[0]);b=setJokerEdition(b,0,"Polychrome");b=addJoker(b,sample[1]);b=moveJoker(b,0,1);
 assert.equal(b.slots[1].cardId,"j1");assert.equal(b.slots[1].edition,"Polychrome");
});
test("removes Joker from selected slot",()=>{
 let b=addJoker(createEmptyBuild(),sample[0]);b=removeJoker(b,0);assert.equal(b.slots[0],null);
});
test("adds Prop and Ghost plans and rejects duplicate consumables",()=>{
 let b=createEmptyBuild();b=addConsumable(b,sample[3]);assert.equal(b.plannedConsumables[0].type,"Prop");
 assert.throws(()=>addConsumable(b,sample[3]),/already in the plan/);b=addConsumable(b,sample[4]);assert.equal(b.plannedConsumables.length,2);
});
test("tracks rank, suit, enhancement, and seal targets",()=>{
 const b=addDeckTarget(createEmptyBuild(),{rank:"K",suit:"Spades",enhancement:"Steel",seal:"Red"});
 assert.deepEqual(b.deckTargets[0],{rank:"K",suit:"Spades",enhancement:"Steel",seal:"Red"});
});
test("summary counts builds and scoring remains unavailable without structured rules",()=>{
 let b=createEmptyBuild();b=addJoker(b,sample[0]);b=addJoker(b,sample[1]);
 const s=getBuildSummary(b,sample);assert.equal(s.slotsUsed,2);assert.equal(s.byRarity.Common,1);assert.equal(s.byRarity.Rare,1);
 const readiness=getScoringReadiness(b,sample);assert.equal(readiness.score,null);assert.equal(readiness.exact,false);assert.equal(readiness.status,"not-simulated");
});
test("search checks card names and effect text",()=>{
 assert.equal(searchCatalog(sample,{query:"three of a kind"}).length,1);
 assert.equal(searchCatalog(sample,{type:"Ghost"}).length,1);
});
test("normalizer clamps slot, target, name, and deck values",()=>{
 const b=normalizeBuild({name:"   ",baseSlots:90,slots:[],deckRemaining:999});
 assert.equal(b.name,"Untitled Build");assert.equal(b.baseSlots,12);assert.equal(b.deckRemaining,208);
});
