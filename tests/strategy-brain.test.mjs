import test from "node:test";
import assert from "node:assert/strict";
import {
  countCombinations,canonicalOrder,permutations,buildCandidatePool,searchBuilds
} from "../strategy-brain.mjs";

const catalog=[
 {id:"joker-jolly-joker",name:"Jolly Joker",type:"Joker",rarity:"Common",description:"+8 Mult if played hand contains a Pair.",status:"active"},
 {id:"joker-cavendish",name:"Cavendish",type:"Joker",rarity:"Common",description:"X3 Mult.",status:"active"},
 {id:"joker-sock-and-buskin",name:"Sock and Buskin",type:"Joker",rarity:"Uncommon",description:"Retrigger all face cards.",status:"active"},
 {id:"joker-pareidolia",name:"Pareidolia",type:"Joker",rarity:"Uncommon",description:"All cards are considered face cards.",status:"active"},
 {id:"joker-four-fingers",name:"Four Fingers",type:"Joker",rarity:"Uncommon",description:"All Flushes and Straights can be made with 4 cards.",status:"active"},
 {id:"joker-blueprint",name:"Blueprint",type:"Joker",rarity:"Legendary",description:"Copies the ability of Joker to the right. Incompatible.",status:"active"},
 {id:"joker-removed",name:"Removed Joker",type:"Joker",rarity:"Rare",description:"Retired",status:"retired"},
 {id:"prop-one",name:"Prop One",type:"Prop",description:"Does not belong in Joker candidates.",status:"active"}
];
const card=(rank,suit="Hearts")=>({rank,suit,enhancement:"Base",edition:"Base",seal:"None"});
const scenario={playedCards:[card("K"),card("K","Spades")],heldCards:[],context:{}};

test("combination counts are exact and bounded",()=>{
 assert.equal(countCombinations(5,2),10);
 assert.equal(countCombinations(43,5),962598);
 assert.equal(countCombinations(4,5),0);
});
test("permutations produce every order once",()=>{
 const rows=permutations(["a","b","c"]);
 assert.equal(rows.length,6);
 assert.equal(new Set(rows.map(row=>row.join(""))).size,6);
});
test("canonical order places additive Pair Mult before X Mult",()=>{
 const lineup=[
  {cardId:"joker-cavendish",card:catalog[1]},
  {cardId:"joker-jolly-joker",card:catalog[0]}
 ];
 assert.deepEqual(canonicalOrder(lineup).map(x=>x.cardId),["joker-jolly-joker","joker-cavendish"]);
});
test("candidate pool includes synergy enablers and excludes incompatible effects",()=>{
 const pool=buildCandidatePool({catalog,build:{slots:[]},scenario});
 const ids=new Set(pool.candidates.map(row=>row.card.id));
 assert.ok(ids.has("joker-pareidolia"));
 assert.ok(ids.has("joker-sock-and-buskin"));
 assert.ok(!ids.has("joker-blueprint"));
 assert.ok(pool.excluded.some(row=>row.id==="joker-blueprint"));
 assert.equal(pool.activeCount,6);
 assert.equal(pool.supportedCount,5);
});
test("search evaluates combinations, refines order, and returns a real score",async()=>{
 const result=await searchBuilds({
  catalog,build:{baseSlots:2,slots:[]},scenario,
  slots:2,maxEvaluations:100,topCount:3,refineCount:3,chunkSize:2
 });
 assert.equal(result.status,"completed");
 assert.equal(result.totalCombinations,countCombinations(result.pool.testedJokers,2));
 assert.equal(result.evaluated,result.totalCombinations);
 assert.ok(result.best.length>0);
 assert.ok(result.best[0].score>0);
 assert.equal(result.best[0].lineup.length,2);
 assert.equal(result.best[0].jokerOrder.length,2);
});
test("search budget caps combination evaluation",async()=>{
 const result=await searchBuilds({
  catalog,build:{slots:[]},scenario,slots:2,maxEvaluations:2,
  topCount:2,refineCount:1,chunkSize:1
 });
 assert.equal(result.evaluated,2);
 assert.equal(result.exhaustive,false);
});
