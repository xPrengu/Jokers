import test from "node:test";
import assert from "node:assert/strict";
import { evaluateHand, BASE_HANDS } from "../scoring-engine.mjs";

const catalog = [
  ["joker-killer","Killer","Common"],["joker-big-eater","Big Eater","Common"],
  ["joker-smiley-face","Smiley Face","Common"],["joker-bull","Bull","Common"],
  ["joker-cavendish","Cavendish","Common"],["joker-ice-cream","Ice Cream","Common"],
  ["joker-gros-michel","Gros Michel","Common"],["joker-scary-face","Scary Face","Common"],
  ["joker-droll-joker","Droll Joker","Common"],["joker-crazy-joker","Crazy Joker","Common"],
  ["joker-mad-joker","Mad Joker","Common"],["joker-zany-joker","Zany Joker","Common"],
  ["joker-jolly-joker","Jolly Joker","Common"],["joker-gluttonous-joker","Gluttonous Joker","Common"],
  ["joker-lusty-joker","Lusty Joker","Common"],["joker-geometric-amplification","Geometric Amplification","Uncommon"],
  ["joker-clay-miner","Clay Miner","Uncommon"],["joker-bootstraps","Bootstraps","Uncommon"],
  ["joker-sock-and-buskin","Sock and Buskin","Uncommon"],["joker-acrobat","Acrobat","Uncommon"],
  ["joker-spare-trousers","Spare Trousers","Uncommon"],["joker-popcorn","Popcorn","Uncommon"],
  ["joker-baseball-card","Baseball Card","Uncommon"],["joker-stone-joker","Stone Joker","Uncommon"],
  ["joker-fortune-teller","Fortune Teller","Uncommon"],["joker-erosion","Erosion","Uncommon"],
  ["joker-card-sharp","Card Sharp","Uncommon"],["joker-constellation","Constellation","Uncommon"],
  ["joker-pareidolia","Pareidolia","Uncommon"],["joker-fibonacci","Fibonacci","Uncommon"],
  ["joker-smeared-joker","Smeared Joker","Uncommon"],["joker-ceremonial-dagger","Ceremonial Dagger","Uncommon"],
  ["joker-four-fingers","Four Fingers","Uncommon"],["joker-trapeze-artist","Trapeze Artist","Rare"],
  ["joker-ride-the-bus","Ride the Bus","Rare"],["joker-pi","Pi","Rare"],
  ["joker-hat-trick","Hat Trick","Rare"],["joker-refrigerator","Refrigerator","Rare"],
  ["joker-driver-s-license","Driver’s License","Rare"],["joker-stuntman","Stuntman","Rare"],
  ["joker-the-tribe","The Tribe","Rare"],["joker-the-order","The Order","Rare"],
  ["joker-the-family","The Family","Rare"],["joker-the-trio","The Trio","Rare"],
  ["joker-the-duo","The Duo","Rare"],["joker-hologram","Hologram","Rare"],
  ["joker-diamond-joker","Diamond Joker","Rare"],["joker-killer-rare","Killer","Rare"],
  ["joker-rainbow-island","Rainbow Island","Rare"],["joker-four-stroke-engine","Four-Stroke Engine","Uncommon"],
  ["joker-edition-joker","Edition Joker","Legendary"],["joker-two-pair","Two Pair","Uncommon"],
  ["joker-sailor-moon","Sailor Moon","Uncommon"],["joker-magic-mask","Magic Mask","Uncommon"],
  ["joker-precision-bet","Precision Bet","Uncommon"],["joker-showhand","Showhand","Uncommon"],
  ["joker-three-sword-style","Three-Sword Style","Uncommon"],["joker-transform","Transform!","Uncommon"],
  ["joker-ouroboros","Ouroboros","Rare"],["joker-continuous-strike","Continuous Strike","Rare"],
  ["joker-yorick","Yorick","Legendary"],["joker-blueprint","Blueprint","Legendary"],
  ["joker-brainstorm","Brainstorm","Legendary"],["joker-magician","Magician","Uncommon"],
  ["joker-star-wish","Star Wish","Uncommon"],["joker-astronomer","Astronomer","Uncommon"],
  ["joker-cartomancer","Cartomancer","Uncommon"],["joker-merry-andy","Merry Andy","Uncommon"],
  ["joker-certificate","Certificate","Uncommon"],["joker-trading-card","Trading Card","Uncommon"],
  ["joker-luchador","Luchador","Uncommon"],["joker-marble-joker","Marble Joker","Uncommon"],
  ["joker-invisible-joker","Invisible Joker","Rare"],["joker-chicot","Chicot","Legendary"],
  ["joker-perkeo","Perkeo","Legendary"]
].map(([id,name,rarity])=>({id,name,rarity,type:"Joker",description:"test",status:"active"}));

const card=(rank,suit="Hearts",extras={})=>({instanceId:extras.instanceId||rank+"-"+suit+"-"+Math.random(),rank,suit,enhancement:"Base",edition:"Base",seal:"None",...extras});
const joker=(cardId,edition="Base",state={})=>({cardId,edition,state});
const simulate=(playedCards,jokers=[],context={},heldCards=[])=>evaluateHand({
  playedCards,heldCards,jokers,catalog,context,rng:()=>0.99
});

test("level-one poker hand reference values are present",()=>{
 assert.deepEqual(BASE_HANDS.Pair,{chips:10,mult:2,chipStep:15,multStep:1});
 assert.deepEqual(BASE_HANDS.Flush,{chips:35,mult:4,chipStep:15,multStep:2});
 assert.deepEqual(BASE_HANDS["Straight Flush"],{chips:100,mult:8,chipStep:40,multStep:4});
});

test("plain pair scores only the pair's rank cards",()=>{
 const result=simulate([card("K"),card("K","Spades"),card("3"),card("4"),card("7")]);
 assert.equal(result.complete,true);
 assert.equal(result.hand.type,"Pair");
 assert.equal(result.chips,30);
 assert.equal(result.mult,2);
 assert.equal(result.score,60);
 assert.equal(result.hand.scoringCardCount,2);
});

test("plain five-card Flush uses only its flush cards",()=>{
 const result=simulate([card("K"),card("9"),card("7"),card("5"),card("2")]);
 assert.equal(result.hand.type,"Flush");
 assert.equal(result.chips,68);
 assert.equal(result.mult,4);
 assert.equal(result.score,272);
});

test("Pair Joker bonuses and left-to-right Joker order change Mult as expected",()=>{
 const hand=[card("K"),card("K","Spades"),card("3"),card("4"),card("7")];
 const addThenX=simulate(hand,[joker("joker-jolly-joker"),joker("joker-cavendish")]);
 const xThenAdd=simulate(hand,[joker("joker-cavendish"),joker("joker-jolly-joker")]);
 assert.equal(addThenX.mult,30);
 assert.equal(addThenX.score,900);
 assert.equal(xThenAdd.mult,14);
 assert.equal(xThenAdd.score,420);
});

test("Scary Face and Smiley Face apply per scoring face-card trigger",()=>{
 const hand=[card("K"),card("K","Spades"),card("3"),card("4"),card("7")];
 const result=simulate(hand,[joker("joker-scary-face"),joker("joker-smiley-face")]);
 assert.equal(result.chips,90);
 assert.equal(result.mult,12);
 assert.equal(result.score,1080);
});

test("Red Seal, Sock and Buskin, and Four-Stroke retriggers stack",()=>{
 const hand=[card("A","Hearts",{seal:"Red",instanceId:"ace"}),card("A","Spades",{instanceId:"ace-two"})];
 const result=simulate(hand,[joker("joker-pareidolia"),joker("joker-sock-and-buskin"),joker("joker-four-stroke-engine")]);
 assert.equal(result.hand.type,"Pair");
 const aceTriggers=result.trace.filter(item=>item.event.startsWith("A of Hearts trigger"));
 assert.equal(aceTriggers.length,4);
 const secondAceTriggers=result.trace.filter(item=>item.event.startsWith("A of Spades trigger"));
 assert.equal(secondAceTriggers.length,3);
});

test("Four Fingers enables a four-card Straight and Flush",()=>{
 const straight=simulate([card("5"),card("6","Spades"),card("7","Clubs"),card("8","Diamonds")],[joker("joker-four-fingers")]);
 assert.equal(straight.hand.type,"Straight");
 const flush=simulate([card("A"),card("K"),card("9"),card("4")],[joker("joker-four-fingers")]);
 assert.equal(flush.hand.type,"Flush");
});

test("Smeared Joker treats Hearts and Diamonds as one suit family",()=>{
 const result=simulate([card("A","Hearts"),card("K","Diamonds"),card("9","Hearts"),card("5","Diamonds"),card("2","Hearts")],[joker("joker-smeared-joker")]);
 assert.equal(result.hand.type,"Flush");
});

test("Two Pair Joker can classify two different pairs as Four of a Kind",()=>{
 const result=simulate([card("K"),card("K","Spades"),card("9"),card("9","Clubs")],[joker("joker-two-pair")]);
 assert.equal(result.hand.type,"Four of a Kind");
 assert.equal(result.chips,98);
 assert.equal(result.mult,7);
});

test("Two Pair conditions do not misclassify a Full House",()=>{
 const result=simulate([card("K"),card("K","Spades"),card("K","Clubs"),card("9"),card("9","Diamonds")],[joker("joker-mad-joker")]);
 assert.equal(result.hand.type,"Full House");
 assert.equal(result.mult,4);
});
test("Hat Trick blocks an impossible hand with more than three cards",()=>{
 const result=simulate([card("K"),card("K","Spades"),card("K","Clubs"),card("9"),card("9","Diamonds")],[joker("joker-hat-trick")]);
 assert.equal(result.score,null);
 assert.ok(result.blockers.some(message=>message.includes("hand size to 3")));
});
test("Three-Sword Style overrides the hand type and adds three hand levels",()=>{
 const result=simulate([card("K"),card("K","Spades")],[joker("joker-three-sword-style")]);
 assert.equal(result.complete,true);
 assert.equal(result.hand.nativeType,"Pair");
 assert.equal(result.hand.type,"Three of a Kind");
 assert.equal(result.hand.level,4);
 assert.equal(result.chips,110);
 assert.equal(result.mult,9);
 assert.ok(result.warnings.some(message=>message.includes("Three-Sword Style")));
});

test("Ouroboros treats the final played card as first in the scoring order",()=>{
 const hand=[
   card("A","Hearts",{instanceId:"a"}),card("K","Hearts",{instanceId:"k"}),
   card("9","Hearts",{instanceId:"9"}),card("5","Hearts",{instanceId:"5"}),
   card("2","Hearts",{instanceId:"2"})
 ];
 const result=simulate(hand,[joker("joker-ouroboros")]);
 assert.equal(result.hand.type,"Flush");
 assert.equal(result.hand.scoringCardIds[0],"2");
 assert.ok(result.warnings.some(message=>message.includes("Ouroboros")));
});

test("Tump Card grants its bonuses when no other enhanced type is present",()=>{
 const result=simulate([
   card("K","Hearts",{enhancement:"Tump",instanceId:"tump"}),
   card("K","Spades",{instanceId:"base"})
 ]);
 assert.equal(result.complete,true);
 assert.equal(result.chips,80);
 assert.equal(result.mult,44);
 assert.equal(result.score,3520);
});

test("Tump Card bonus is disabled by another enhanced card type",()=>{
 const result=simulate([
   card("K","Hearts",{enhancement:"Tump",instanceId:"tump"}),
   card("K","Spades",{enhancement:"Mult",instanceId:"mult"})
 ]);
 assert.equal(result.complete,true);
 assert.equal(result.chips,30);
 assert.equal(result.mult,6);
 assert.ok(result.trace.some(item=>item.detail.includes("Tump bonus inactive")));
});

test("Gold Seal pays three gold on its first scoring trigger and one on retriggers",()=>{
 const result=simulate([
   card("K","Hearts",{seal:"Gold",instanceId:"gold"}),
   card("K","Spades",{instanceId:"king"})
 ],[joker("joker-pareidolia"),joker("joker-sock-and-buskin")]);
 assert.equal(result.complete,true);
 assert.equal(result.moneyEarned,4);
});

test("Black Seal can add up to three chained retriggers",()=>{
 const result=evaluateHand({
   playedCards:[card("K","Hearts",{seal:"Black",instanceId:"black"}),card("K","Spades",{instanceId:"king"})],
   heldCards:[],jokers:[],catalog,context:{},rng:()=>0
 });
 const blackTriggers=result.trace.filter(item=>item.event.startsWith("K of Hearts trigger"));
 assert.equal(result.complete,true);
 assert.equal(blackTriggers.length,4);
 assert.equal(result.randomOutcomes.length,3);
 assert.ok(result.randomOutcomes.every(item=>item.success));
});
test("card enhancements and editions are applied in scoring order",()=>{
 const hand=[card("K","Hearts",{enhancement:"Score",edition:"Foil"}),card("K","Spades",{enhancement:"Mult",edition:"Holographic"})];
 const result=simulate(hand,[]);
 assert.equal(result.hand.type,"Pair");
 assert.equal(result.chips,10+10+10+30+50);
 assert.equal(result.mult,2+4+10);
 assert.equal(result.score,110*16);
});

test("Steel held cards multiply the final running Mult",()=>{
 const result=simulate([card("K"),card("K","Spades")],[],{},[card("4","Clubs",{enhancement:"Steel"})]);
 assert.equal(result.mult,3);
 assert.equal(result.score,90);
});

test("Stone cards score outside the selected poker-hand subset",()=>{
 const result=simulate([card("K"),card("K","Spades"),card(null,null,{enhancement:"Stone",instanceId:"stone"})]);
 assert.equal(result.hand.type,"Pair");
 assert.equal(result.chips,10+10+10+50);
 assert.equal(result.score,160);
});

test("suit-based Jokers, Fibonacci, and Pi trigger for scoring cards",()=>{
 const result=simulate([card("K","Spades"),card("8","Clubs"),card("3","Spades"),card("6","Clubs"),card("4","Spades")],[
   joker("joker-smeared-joker"),joker("joker-gluttonous-joker"),joker("joker-fibonacci"),joker("joker-pi")
 ]);
 assert.ok(result.mult>4);
});

test("Bull, Bootstraps, Clay Miner, and Stone Joker use supplied run context",()=>{
 const result=simulate([card("K"),card("K","Spades")],[
   joker("joker-bull"),joker("joker-bootstraps"),joker("joker-clay-miner"),joker("joker-stone-joker")
 ],{money:10,stoneCardsInDeck:2});
 assert.equal(result.chips,100);
 assert.equal(result.mult,14);
});

test("Driver's License and Edition Joker use custom JokerMTT multipliers",()=>{
 const result=simulate([card("K"),card("K","Spades")],[
   joker("joker-driver-s-license"),joker("joker-edition-joker")
 ],{enhancedCardsInDeck:9});
 // Driver's License is X3; each edited Joker adds no factor here because both are Base.
 assert.equal(result.mult,6);
 assert.equal(result.score,30*6);
 const edited=simulate([card("K"),card("K","Spades")],[
   joker("joker-cavendish","Foil"),joker("joker-edition-joker")
 ]);
 assert.equal(edited.mult,9);
 assert.equal(edited.chips,30+50);
});

test("Refrigerator adds the source-listed bonuses to food Jokers",()=>{
 const result=simulate([card("K"),card("K","Spades")],[joker("joker-gros-michel"),joker("joker-refrigerator")]);
 assert.equal(result.chips,30+50);
 assert.equal(result.mult,(2+15+20)*2);
});

test("Three-Sword Style overrides the hand type and adds three hand levels",()=>{
 const result=simulate([card("K"),card("K","Spades")],[joker("joker-three-sword-style")]);
 assert.equal(result.complete,true);
 assert.equal(result.hand.nativeType,"Pair");
 assert.equal(result.hand.type,"Three of a Kind");
 assert.equal(result.hand.level,4);
 assert.equal(result.chips,110);
 assert.equal(result.mult,9);
 assert.ok(result.warnings.some(message=>message.includes("Three-Sword Style")));
});

test("Ouroboros treats the final played card as first in the scoring order",()=>{
 const hand=[
   card("A","Hearts",{instanceId:"a"}),card("K","Hearts",{instanceId:"k"}),
   card("9","Hearts",{instanceId:"9"}),card("5","Hearts",{instanceId:"5"}),
   card("2","Hearts",{instanceId:"2"})
 ];
 const result=simulate(hand,[joker("joker-ouroboros")]);
 assert.equal(result.hand.type,"Flush");
 assert.equal(result.hand.scoringCardIds[0],"2");
 assert.ok(result.warnings.some(message=>message.includes("Ouroboros")));
});

test("Tump Card grants its bonuses when no other enhanced type is present",()=>{
 const result=simulate([
   card("K","Hearts",{enhancement:"Tump",instanceId:"tump"}),
   card("K","Spades",{instanceId:"base"})
 ]);
 assert.equal(result.complete,true);
 assert.equal(result.chips,10+10+10+50);
 assert.equal(result.mult,(2+20)*2);
 assert.equal(result.score,80*44);
});

test("Tump Card bonus is disabled by another enhanced card type",()=>{
 const result=simulate([
   card("K","Hearts",{enhancement:"Tump",instanceId:"tump"}),
   card("K","Spades",{enhancement:"Mult",instanceId:"mult"})
 ]);
 assert.equal(result.complete,true);
 assert.equal(result.chips,30);
 assert.equal(result.mult,6);
 assert.ok(result.trace.some(item=>item.detail.includes("Tump bonus inactive")));
});

test("Gold Seal pays three gold on its first scoring trigger and one on retriggers",()=>{
 const result=simulate([
   card("K","Hearts",{seal:"Gold",instanceId:"gold"}),
   card("K","Spades",{instanceId:"king"})
 ],[joker("joker-pareidolia"),joker("joker-sock-and-buskin")]);
 assert.equal(result.complete,true);
 assert.equal(result.moneyEarned,4);
});

test("Black Seal can add up to three chained retriggers",()=>{
 const result=evaluateHand({
   playedCards:[card("K","Hearts",{seal:"Black",instanceId:"black"}),card("K","Spades",{instanceId:"king"})],
   heldCards:[],jokers:[],catalog,context:{},rng:()=>0
 });
 const blackTriggers=result.trace.filter(item=>item.event.startsWith("K of Hearts trigger"));
 assert.equal(result.complete,true);
 assert.equal(blackTriggers.length,4);
 assert.equal(result.randomOutcomes.length,3);
 assert.ok(result.randomOutcomes.every(item=>item.success));
});

test("state-only Jokers do not block an already-entered hand, but are disclosed",()=>{
 const result=simulate([card("K"),card("K","Spades")],[joker("joker-astronomer")]);
 assert.equal(result.complete,true);
 assert.equal(result.score,60);
 assert.ok(result.warnings.some(message=>message.includes("State-only")));
});

test("Showhand is only accepted for the first hand of a round",()=>{
 const first=simulate([card("K"),card("K","Spades")],[joker("joker-showhand")],{handNumberInRound:1});
 assert.equal(first.mult,10);
 const later=simulate([card("K"),card("K","Spades")],[joker("joker-showhand")],{handNumberInRound:2});
 assert.equal(later.score,null);
});

test("Gold held cards pay only at the end of the round",()=>{
 const early=simulate([card("K"),card("K","Spades")],[],{isFinalHandOfRound:false},[card("4","Clubs",{enhancement:"Gold"})]);
 const final=simulate([card("K"),card("K","Spades")],[],{isFinalHandOfRound:true},[card("4","Clubs",{enhancement:"Gold"})]);
 assert.equal(early.moneyEarned,0);
 assert.equal(final.moneyEarned,3);
});

test("Glass and Lucky random outcomes are exposed and not hidden",()=>{
 const result=evaluateHand({
   playedCards:[card("K","Hearts",{enhancement:"Glass",instanceId:"glass"}),card("K","Spades",{enhancement:"Lucky",instanceId:"lucky"})],
   heldCards:[],jokers:[],catalog,context:{},rng:()=>0
 });
 assert.equal(result.complete,true);
 assert.equal(result.randomOutcomes.length,3);
 assert.equal(result.randomOutcomes.filter(item=>item.success).length,3);
 assert.ok(result.warnings.some(message=>message.includes("sampled outcomes")));
 assert.equal(result.destroyedCards.length,1);
});

test("Pareidolia makes all scoring cards trigger face-card Jokers",()=>{
 const result=simulate([card("2"),card("2","Spades")],[joker("joker-pareidolia"),joker("joker-smiley-face"),joker("joker-scary-face")]);
 assert.equal(result.chips,10+2+2+60);
 assert.equal(result.mult,2+10);
});

test("Sailor Moon treats face-down ranks as Aces",()=>{
 const result=simulate([card("2","Hearts",{faceDown:true}),card("K","Spades")],[joker("joker-sailor-moon")]);
 assert.equal(result.hand.type,"High Card");
 assert.equal(result.chips,5+11);
});

test("Dynamic Joker state overrides catalog starting values",()=>{
 const result=simulate([card("K"),card("K","Spades")],[joker("joker-ice-cream","Base",{currentChips:40}),joker("joker-popcorn","Base",{currentMult:33})]);
 assert.equal(result.chips,30+40);
 assert.equal(result.mult,2+33);
});

test("one unknown card effect blocks exact scoring",()=>{
 const result=simulate([card("K"),card("K","Spades",{seal:"Uncatalogued"})],[]);
 assert.equal(result.complete,false);
 assert.equal(result.score,null);
 assert.ok(result.blockers.some(message=>message.includes("Unrecognized seal")));
});
