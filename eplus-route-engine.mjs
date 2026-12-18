import { evaluateHand, getSupportedJokerIds } from "./scoring-engine.mjs";
import { getDeckMetrics, reconcileScenarioWithDeck, DECK_STATE_KEY } from "./deck-evolution.mjs";

export const RUN_STORAGE_KEY = "jokermtt-builder-run-v1";
export const SCENARIO_STORAGE_KEY = "jokermtt-strategy-scenario-v1";
export const ROUTE_SETTINGS_KEY = "jokermtt-eplus-route-settings-v1";
export const ROUTE_PLAN_KEY = "jokermtt-eplus-route-plan-v1";
export const MILESTONE_STAGES = ["3-3","8-3","12-3"];

const DEFAULT_FORECAST = {
  singleHandClears:0,discards:0,twoPairHands:0,straightHands:0,
  propUses:0,astrologyUses:0,cardsAdded:0,cardsDestroyed:0,
  stoneCardsAdded:0,enhancedCardsAdded:0,futureJokerBuys:0,
  futureJokerSales:0,magicMaskRoundsLeft:6
};
const n=(value,fallback=0)=>Number.isFinite(Number(value))?Math.max(0,Number(value)):fallback;
const i=(value,fallback=0)=>Math.floor(n(value,fallback));
const clamp=(value,min,max,fallback)=>Math.min(max,Math.max(min,i(value,fallback)));
const round4=value=>Math.round((Number(value)||0)*10000)/10000;
const clone=value=>JSON.parse(JSON.stringify(value));

export function stageOrdinal(stage){
  const match=String(stage||"1-1").match(/^(\d{1,2})-(\d)$/);
  if(!match)return 1;
  return (Math.max(1,Math.min(12,Number(match[1])))-1)*3+Math.max(1,Math.min(3,Number(match[2])));
}
export function stageFromOrdinal(ordinal){
  const value=Math.max(1,Math.min(36,i(ordinal,1)));
  return (Math.floor((value-1)/3)+1)+"-"+(((value-1)%3)+1);
}
export function getPlanningReserve(runState={}){
  if(runState.goal==="Build economy")return 8;
  return stageOrdinal(runState.stage)<=9?5:3;
}
export function parseOptionalScore(value){
  const raw=String(value??"").trim().replace(/,/g,"");
  if(!raw)return null;
  const result=Number(raw);
  return Number.isFinite(result)&&result>=0?result:null;
}

function getInventoryCounts(runState){
  const inventory=Array.isArray(runState.inventory)?runState.inventory:[];
  return {
    propsUsed:inventory.filter(item=>item?.type==="Prop"&&item.spent).length,
    propsAvailable:inventory.filter(item=>item?.type==="Prop"&&!item.spent).length,
    ghostsAvailable:inventory.filter(item=>item?.type==="Ghost"&&!item.spent).length
  };
}
function getCurrentLineup(runState){
  return (Array.isArray(runState.owned)?runState.owned:[])
    .map((slot,slotIndex)=>slot?{cardId:slot.cardId,edition:slot.edition||"Base",sellValue:n(slot.sellValue,1),slotIndex}:null)
    .filter(Boolean);
}
function profile(lineup,catalogById){
  const roles=new Set(),themes=new Set(),cards=[];
  for(const slot of lineup){
    const card=catalogById.get(slot.cardId);
    if(!card)continue;
    cards.push(card);
    const text=(card.name+" "+(card.description||"")+" "+(card.related||"")).toLowerCase();
    if(/\b(scores?|chips?)\b/.test(text))roles.add("Chips");
    if(/\bmult\b/.test(text))roles.add(/x\s*[\d.]+\s*mult|gain\s+x|gains\s+x/i.test(text)?"X Mult":"Mult");
    if(/money|sell value|earn|interest|\$\s*\d/.test(text))roles.add("Economy");
    if(/currently|each|every|per |at the end|after .*round|gains|increase|increases/.test(text))roles.add("Scaling");
    if(/retrigger|trigger.*again|additional time/.test(text))roles.add("Triggers");
    if(/rank|suit|deck|played cards|hand|discard/.test(text))roles.add("Deck");
    if(/flush/.test(text))themes.add("Flush");
    if(/straight/.test(text))themes.add("Straight");
    if(/\bpair\b|three of a kind|four of a kind|full house/.test(text))themes.add("Pairs");
    if(/face card|jqk|jack|queen|king/.test(text))themes.add("Face cards");
    for(const suit of ["Hearts","Diamonds","Clubs","Spades"]){
      if(new RegExp("\\b"+suit.toLowerCase()+"s?\\b").test(text))themes.add(suit);
    }
    if(/lucky/.test(text))themes.add("Lucky");
    if(/glass/.test(text))themes.add("Glass");
    if(/stone/.test(text))themes.add("Stone");
    if(/seal/.test(text))themes.add("Seals");
  }
  return {roles:[...roles],themes:[...themes],cards};
}
function strategicFit(card,lineup,catalogById,runState){
  const current=profile(lineup,catalogById);
  const one=profile([{cardId:card.id}],catalogById);
  const text=(card.name+" "+(card.description||"")+" "+(card.related||"")).toLowerCase();
  let score=3;
  const reasons=[];
  for(const role of one.roles){
    if(!current.roles.includes(role)){
      score+=({Chips:.9,Mult:1,"X Mult":1.4,Economy:.6,Scaling:.85,Triggers:.55,Deck:.35}[role]||0);
      reasons.push("adds "+role+" coverage");
    }else if(role==="X Mult"||role==="Scaling")score+=.25;
  }
  const overlaps=one.themes.filter(theme=>current.themes.includes(theme));
  if(overlaps.length){score+=Math.min(1.2,overlaps.length*.4);reasons.push("synergizes with "+overlaps.slice(0,2).join(" / "));}
  if(/each|every|per |currently|gains|increase|increases|after .*round/.test(text)){
    score+=.3+Math.min(1.2,Math.max(0,36-stageOrdinal(runState.stage))* .035);
    reasons.push("has a future scaling or repeatable effect");
  }
  if(runState.handFocus&&runState.handFocus!=="Balanced"&&text.includes(runState.handFocus.toLowerCase())){
    score+=.7;reasons.push("matches the "+runState.handFocus+" plan");
  }
  if(/negative|adds .*joker slot|joker slot/.test(text))score+=.35;
  if(/destroy|self-destruct|breaks|eats/.test(text)){score-=.35;reasons.push("has a drawback or expiry condition");}
  return {score:Math.max(0,Math.min(10,score)),reasons:reasons.length?reasons:["limited direct fit with the recorded build"]};
}
function knownOptions(runState,catalogById,lineup){
  const shop=(runState.shop?.jokers||[]).map((offer,index)=>{
    const card=offer?.cardId&&catalogById.get(offer.cardId);
    if(!card||offer.purchased||card.type!=="Joker"||card.status==="retired")return null;
    return {card,price:n(offer.price),source:"buy",index,fit:strategicFit(card,lineup,catalogById,runState)};
  }).filter(Boolean);
  const stage=runState.stage||"1-1";
  const milestone=runState.milestones?.[stage];
  const completeMilestone=(milestone?.offers||[]).filter(Boolean).length===3;
  const free=MILESTONE_STAGES.includes(stage)&&milestone&&!milestone.resolved&&completeMilestone
    ?(milestone.offers||[]).map((id,index)=>({card:id&&catalogById.get(id),index})).filter(row=>row.card)
      .map(row=>({card:row.card,price:0,source:"milestone",index:row.index,fit:strategicFit(row.card,lineup,catalogById,runState)}))
    :[];
  return [...shop,...free];
}
function currentContext(runState,scenario,settings,cash){
  const inventory=getInventoryCounts(runState);
  const base=scenario?.context||{};
  return {
    ...base,
    roundNumber:stageOrdinal(runState.stage||"1-1"),
    money:cash,
    deckSize:n(settings.fullDeckSize,52),
    propsUsed:n(settings.propsUsedCurrent,inventory.propsUsed),
    astrologyUses:n(settings.astrologyUsesCurrent,n(base.astrologyUses,0)),
    stoneCardsInDeck:n(settings.stoneCardsInDeck,n(base.stoneCardsInDeck,0)),
    enhancedCardsInDeck:n(settings.enhancedCardsInDeck,n(base.enhancedCardsInDeck,0)),
    cardsAddedToDeck:n(settings.cardsAddedCurrent,n(base.cardsAddedToDeck,0)),
    cardsDestroyedTotal:n(settings.cardsDestroyedCurrent,n(base.cardsDestroyedTotal,0)),
    cardsDiscardedTotal:n(settings.cardsDiscardedCurrent,n(base.cardsDiscardedTotal,0)),
    jokerStates:{...(base.jokerStates||{}),...(settings.jokerStates||{})},
    handLevels:{...(base.handLevels||{}),...(settings.handLevels||{})}
  };
}

export function forecastJokerStates(currentStates={},forecastInput={},stage="1-1",scenarioContext={}){
  const forecast={...DEFAULT_FORECAST,...forecastInput};
  const states=clone(currentStates||{});
  const read=(id,key,fallback)=>n(states[id]?.[key],fallback);
  const write=(id,key,value)=>{states[id]={...(states[id]||{}),[key]:value};};
  const single=i(forecast.singleHandClears);
  if(single>0)write("joker-precision-bet","currentMult",read("joker-precision-bet","currentMult",0)+(single*(single+1))/2);
  const maskDiscards=i(forecast.magicMaskRoundsLeft)>0?i(forecast.discards):0;
  if(maskDiscards>0)write("joker-magic-mask","currentMult",read("joker-magic-mask","currentMult",0)+4*maskDiscards);
  if(i(forecast.twoPairHands)>0)write("joker-spare-trousers","currentMult",read("joker-spare-trousers","currentMult",0)+2*i(forecast.twoPairHands));
  if(i(forecast.straightHands)>0)write("joker-trapeze-artist","currentXMult",read("joker-trapeze-artist","currentXMult",1)+.5*i(forecast.straightHands));
  if(i(forecast.futureJokerBuys)||i(forecast.futureJokerSales)){
    write("joker-ride-the-bus","currentXMult",Math.max(1,read("joker-ride-the-bus","currentXMult",1)+i(forecast.futureJokerBuys)-i(forecast.futureJokerSales)));
  }
  if(i(forecast.propUses)>0)write("joker-fortune-teller","currentXMult",read("joker-fortune-teller","currentXMult",1+n(scenarioContext.propsUsed)*.1)+.1*i(forecast.propUses));
  if(i(forecast.astrologyUses)>0)write("joker-constellation","currentXMult",read("joker-constellation","currentXMult",1+n(scenarioContext.astrologyUses)*.1)+.1*i(forecast.astrologyUses));
  if(i(forecast.cardsAdded)>0)write("joker-hologram","currentXMult",read("joker-hologram","currentXMult",1+n(scenarioContext.cardsAddedToDeck)*.25)+.25*i(forecast.cardsAdded));
  if(i(forecast.cardsDestroyed)>0)write("joker-killer-rare","currentXMult",read("joker-killer-rare","currentXMult",1+n(scenarioContext.cardsDestroyedTotal)*.25)+.25*i(forecast.cardsDestroyed));
  if(i(forecast.stoneCardsAdded)>0)write("joker-diamond-joker","currentXMult",read("joker-diamond-joker","currentXMult",1+n(scenarioContext.stoneCardsInDeck)*.5)+.5*i(forecast.stoneCardsAdded));
  return states;
}
export function projectScaling(lineup,catalog,context,forecastInput={},runState={}){
  const forecast={...DEFAULT_FORECAST,...forecastInput};
  const byId=new Map(catalog.map(card=>[card.id,card]));
  const ids=new Set(lineup.map(slot=>slot.cardId));
  const remainingRounds=Math.max(0,36-stageOrdinal(runState.stage||"1-1"));
  const refrigerator=ids.has("joker-refrigerator");
  const states=context.jokerStates||{};
  const read=(id,key,fallback)=>n(states[id]?.[key],fallback);
  const details=[],warnings=[],brokenIds=[];
  const add=(id,key,current,projected,unit,explanation,broken=false)=>{
    if(!ids.has(id))return;
    details.push({id,name:byId.get(id)?.name||id,key,current,projected:round4(projected),unit,explanation,broken});
    if(broken)brokenIds.push(id);
  };
  const projectedStates=forecastJokerStates(states,forecast,runState.stage||"1-1",context);
  const single=i(forecast.singleHandClears);
  add("joker-precision-bet","currentMult",read("joker-precision-bet","currentMult",0),
    read("joker-precision-bet","currentMult",0)+(single*(single+1))/2,"Mult",
    "Each successful single-hand round clear increases the next Mult increment by one.");
  const maskDiscards=i(forecast.magicMaskRoundsLeft)>0?i(forecast.discards):0;
  const maskCurrent=read("joker-magic-mask","currentMult",0),maskProjected=maskCurrent+4*maskDiscards;
  add("joker-magic-mask","currentMult",maskCurrent,maskProjected,"Mult",
    "Adds +4 Mult per discard during the remaining Magic Mask lifetime.",maskProjected>60);
  const trousersCurrent=read("joker-spare-trousers","currentMult",0);
  add("joker-spare-trousers","currentMult",trousersCurrent,trousersCurrent+2*i(forecast.twoPairHands),"Mult",
    "Adds +2 Mult for each projected Two Pair hand.");
  const xRules=[
    ["joker-trapeze-artist","currentXMult","Each Straight hand adds X0.5 Mult."],
    ["joker-ride-the-bus","currentXMult","Each Joker purchase adds X1 Mult; each sale removes X1 Mult."],
    ["joker-fortune-teller","currentXMult","Each Prop used adds X0.1 Mult."],
    ["joker-constellation","currentXMult","Each Astrology card used adds X0.1 Mult."],
    ["joker-hologram","currentXMult","Each playing card added to the deck adds X0.25 Mult."],
    ["joker-killer-rare","currentXMult","Each card destroyed adds X0.25 Mult."],
    ["joker-diamond-joker","currentXMult","Each Stone card in the full deck adds X0.5 Mult."]
  ];
  for(const [id,key,explanation] of xRules){
    const current=read(id,key,id==="joker-hologram"?1+n(context.cardsAddedToDeck)*.25:id==="joker-fortune-teller"?1+n(context.propsUsed)*.1:id==="joker-constellation"?1+n(context.astrologyUses)*.1:id==="joker-diamond-joker"?1+n(context.stoneCardsInDeck)*.5:id==="joker-killer-rare"?1+n(context.cardsDestroyedTotal)*.25:1);
    const projected=n(projectedStates[id]?.[key],current);
    add(id,key,current,projected,"X Mult",explanation);
  }
  if(ids.has("joker-popcorn")){
    const current=read("joker-popcorn","currentMult",15);
    const projected=current+5*remainingRounds;
    const broken=!refrigerator&&projected>40;
    add("joker-popcorn","currentMult",current,broken?null:projected,"Mult",
      refrigerator?"Refrigerator prevents Popcorn from reducing or self-destructing.":"Gains +5 Mult per remaining round and self-destructs when it exceeds +40.",broken);
  }
  if(brokenIds.includes("joker-magic-mask"))warnings.push("Magic Mask is projected to exceed +60 Mult and break under the entered discard forecast.");
  if(brokenIds.includes("joker-popcorn"))warnings.push("Popcorn is projected to exceed +40 Mult and self-destruct before the run ends unless Refrigerator protects it.");
  if(ids.has("joker-big-eater")&&ids.has("joker-gros-michel"))warnings.push("Big Eater and Gros Michel are both owned. The source says Big Eater eats Gros Michel at round end; update the run after that trigger because this planner does not automatically advance that event.");
  return {
    details,warnings,brokenIds,
    projectedStates,
    projectedLineup:lineup.filter(slot=>!brokenIds.includes(slot.cardId)),
    remainingRounds,refrigerator
  };
}

function inventoryAdvice(runState,catalogById,lineup,deckState=null){
  const targets=Array.isArray(runState.deckTargets)?runState.deckTargets:[];
  const simulatedUsed=new Set(deckState?.usedInventoryKeys||[]);
  const targetNames=targets.map(target=>String(target.rank||"?")+({Spades:"♠",Hearts:"♥",Clubs:"♣",Diamonds:"♦"}[target.suit]||""));
  const cards=(runState.inventory||[]).map((item,index)=>({item,index}))
    .filter(({item,index})=>item&&!item.spent&&!simulatedUsed.has(String(item.cardId)+"::"+index))
    .map(({item,index})=>{
    const card=catalogById.get(item.cardId)||item;
    const fit=consumableFit(card,lineup,runState);
    const text=String(card.description||"").toLowerCase();
    let risk="Normal";
    if(/destroys all other jokers|destroy all other jokers/.test(text))risk="Critical: destroys other Jokers";
    else if(/destroys? .*random cards?|randomly destroys|destroy[s]? 5/.test(text))risk="High: random deck destruction";
    else if(/sets money to.{0,4}0|money to.{0,4}0/.test(text))risk="High: empties cash";
    else if(/randomly|random /.test(text))risk="Random outcome";
    const needsTarget=/select|selected cards?|playing card|enhances? up to|converts? up to|adds .*seal/.test(text);
    const targetAdvice=needsTarget
      ?targets.length?targetNames.slice(0,4).join(", "):"Add key cards to the run tracker before selecting targets."
      :"No precise playing-card target needed.";
    const timing=/at the end of the round|when blind is selected|when round begins|at the end of the shop/.test(text)
      ?"Timing matters; respect the card's stated trigger."
      :"Can be used during the current consumable decision window.";
    return {
      id:card.id||item.cardId,name:card.name||item.name,type:card.type||item.type,
      description:card.description||item.description||"",
      inventoryIndex:index,score:fit.score,reasons:fit.reasons,risk,targetAdvice,timing,
      source:card.source||item.source||""
    };
  }).sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name));
  return cards;
}

function evaluateLineup(lineup,catalog,scenario,context){
  if(!scenario?.playedCards?.length)return {complete:false,score:null,chips:null,mult:null,blockers:["No scoring hand was sent from Scoring Simulator."],warnings:[]};
  return evaluateHand({catalog,playedCards:scenario.playedCards,heldCards:scenario.heldCards||[],jokers:lineup,context});
}
function subsets(items){
  const output=[];
  for(let mask=0;mask<2**items.length;mask++){
    const selected=[];
    for(let index=0;index<items.length;index++)if(mask&(1<<index))selected.push(items[index]);
    output.push(selected);
  }
  return output;
}
function consumableFit(card,lineup,runState){
  const text=(card.name+" "+(card.description||"")+" "+(card.related||"")).toLowerCase();
  let score=4,reasons=[];
  if(/destroy|destroys/.test(text)){score+=n(runState.deckSize,52)>=42?1:-.8;reasons.push("deck thinning depends on actual target quality and deck size");}
  if(/create|creates/.test(text)){score+=lineup.length<n(runState.baseSlots,5)?1:.2;reasons.push("creates a future option, but the card is random");}
  if(/x2 mult|polychrome|negative|seal|enhance|convert/.test(text)){score+=.5;reasons.push("can improve the scoring deck or Joker lineup");}
  if(/money|\$\s*\d/.test(text)){score+=runState.goal==="Build economy"||n(runState.money)<10?1:.35;reasons.push("supports the cash reserve");}
  if(/destroys all other jokers/.test(text)&&lineup.length>1){score-=3;reasons.push("destroys the rest of the Joker lineup");}
  if(/sets money to \$0|money to \$0/.test(text))reasons.push("sets current money to zero");
  if(/random/.test(text))reasons.push("outcome is random; exact damage cannot be predicted");
  return {score:Math.max(0,Math.min(10,score)),reasons:reasons.length?reasons:["limited direct synergy identified"]};
}
function packAdvice(runState,catalogById,lineup){
  const known=[],unknown=[];
  for(const [index,pack] of (runState.shop?.packs||[]).entries()){
    if(pack.status==="sealed"){
      unknown.push({index,type:pack.type,price:n(pack.price),note:"Contents are not entered; pack odds and expected damage are unknown."});
      continue;
    }
    if(pack.status!=="open")continue;
    const rows=(pack.options||[]).map((id,optionIndex)=>({card:id&&catalogById.get(id),optionIndex}))
      .filter(row=>row.card&&row.card.type===pack.type&&row.card.status!=="retired")
      .map(row=>({...row,fit:consumableFit(row.card,lineup,runState)}))
      .sort((a,b)=>b.fit.score-a.fit.score);
    const picks=rows.slice(0,clamp(pack.chooseCount,1,pack.offerCount,1));
    known.push({index,type:pack.type,complete:picks.length===pack.chooseCount,
      picks:picks.map(row=>({id:row.card.id,name:row.card.name,optionIndex:row.optionIndex,fit:row.fit}))});
  }
  return {known,unknown};
}
function applyForecastContext(nowContext,forecastInput,projectedStates){
  const forecast={...DEFAULT_FORECAST,...forecastInput};
  return {
    ...nowContext,
    jokerStates:projectedStates,
    propsUsed:nowContext.propsUsed+i(forecast.propUses),
    astrologyUses:nowContext.astrologyUses+i(forecast.astrologyUses),
    stoneCardsInDeck:nowContext.stoneCardsInDeck+i(forecast.stoneCardsAdded),
    enhancedCardsInDeck:nowContext.enhancedCardsInDeck+i(forecast.enhancedCardsAdded),
    cardsAddedToDeck:nowContext.cardsAddedToDeck+i(forecast.cardsAdded),
    cardsDestroyedTotal:nowContext.cardsDestroyedTotal+i(forecast.cardsDestroyed),
    cardsDiscardedTotal:nowContext.cardsDiscardedTotal+i(forecast.discards),
    deckSize:Math.max(1,nowContext.deckSize+i(forecast.cardsAdded)-i(forecast.cardsDestroyed))
  };
}

const MULTIPLIER_FIRST_IDS=new Set([
  "joker-cavendish","joker-showhand","joker-acrobat","joker-trapeze-artist",
  "joker-ride-the-bus","joker-stuntman","joker-the-tribe","joker-the-order",
  "joker-the-family","joker-the-trio","joker-the-duo","joker-hologram",
  "joker-diamond-joker","joker-killer-rare","joker-rainbow-island",
  "joker-fortune-teller","joker-constellation","joker-driver-s-license"
]);
function orderTier(slot,catalogById){
  if(slot.cardId==="joker-edition-joker")return 9;
  if(MULTIPLIER_FIRST_IDS.has(slot.cardId))return 5;
  const card=catalogById.get(slot.cardId);
  const description=String(card?.description||"");
  if(/X\s*[0-9.]+\s*Mult|X\s*[0-9.]+\s*Scores/i.test(description))return 5;
  if(card?.rarity==="Uncommon")return 2;
  return 1;
}
function canonicalLineupOrder(lineup,catalogById){
  return [...lineup].sort((a,b)=>orderTier(a,catalogById)-orderTier(b,catalogById));
}
function allOrders(lineup,catalogById){
  if(lineup.length>5){
    const candidates=[lineup, [...lineup].reverse(), canonicalLineupOrder(lineup,catalogById)];
    const seen=new Set();
    return candidates.filter(order=>{
      const key=order.map(slot=>slot.cardId+"@"+slot.edition).join("|");
      if(seen.has(key))return false;seen.add(key);return true;
    });
  }
  const results=[];
  const walk=(remaining,chosen)=>{
    if(!remaining.length){results.push(chosen);return;}
    for(let index=0;index<remaining.length;index++){
      walk([...remaining.slice(0,index),...remaining.slice(index+1)],[...chosen,remaining[index]]);
    }
  };
  walk([...lineup],[]);
  return results;
}
function bestScoringOrder(lineup,catalog,scenario,context){
  let best={lineup,result:null};
  const catalogById=new Map(catalog.map(card=>[card.id,card]));
  for(const order of allOrders(lineup,catalogById)){
    const result=evaluateLineup(order,catalog,scenario,context);
    if(result.complete&&(!best.result?.complete||result.score>best.result.score))best={lineup:order,result};
    else if(!best.result)best={lineup:order,result};
  }
  return best;
}

function routeCandidate({selected,replaceSlot,owned,runState,scenario,catalog,settings,forecastInput,requiredScore,ePlusTarget,baseScore}){
  const sellValue=replaceSlot?n(replaceSlot.sellValue):0;
  const price=selected.reduce((sum,item)=>sum+n(item.price),0);
  const moneyAfter=n(runState.money)+sellValue-price;
  if(moneyAfter<0)return null;
  const lineup=canonicalLineupOrder([
    ...owned.filter(slot=>!replaceSlot||slot.slotIndex!==replaceSlot.slotIndex).map(slot=>({cardId:slot.cardId,edition:slot.edition||"Base"})),
    ...selected.map(item=>({cardId:item.card.id,edition:"Base"}))
  ],new Map(catalog.map(card=>[card.id,card])));
  const nowContext=currentContext(runState,scenario,settings,moneyAfter);
  const now=evaluateLineup(lineup,catalog,scenario,nowContext);
  const scaling=projectScaling(lineup,catalog,nowContext,forecastInput,runState);
  const projectedContext=applyForecastContext(nowContext,forecastInput,scaling.projectedStates);
  const future=evaluateLineup(scaling.projectedLineup,catalog,scenario,projectedContext);
  const reserve=getPlanningReserve(runState);
  const actions=[];
  if(replaceSlot)actions.push({type:"sell",name:replaceSlot.card?.name||replaceSlot.cardId,value:sellValue});
  for(const item of selected)actions.push({type:item.source,name:item.card.name,cost:n(item.price),price:n(item.price)});
  if(!actions.length)actions.push({type:"save",name:"Keep the current build and save money",cost:0});
  const profileNow=profile(lineup,new Map(catalog.map(card=>[card.id,card])));
  const strategyScore=selected.reduce((sum,item)=>sum+item.fit.score,0)+profileNow.roles.length*.35+profileNow.themes.length*.18;
  const risk=[];
  if(moneyAfter<reserve)risk.push("Leaves $"+Math.round(moneyAfter)+" below the $"+reserve+" reserve.");
  if(replaceSlot)risk.push("Sells "+(replaceSlot.card?.name||replaceSlot.cardId)+" and loses its future effects.");
  risk.push(...scaling.warnings);
  const passesBlind=requiredScore!==null&&now.complete?now.score>=requiredScore:null;
  const reachesEplus=ePlusTarget!==null&&future.complete?future.score>=ePlusTarget:null;
  return {
    id:actions.map(action=>action.type+":"+action.name).join("|")||"save",
    actions,lineup,projectedLineup:scaling.projectedLineup,
    currentScore:now.complete?now.score:null,
    projectedScore:future.complete?future.score:null,
    chips:now.complete?now.chips:null,mult:now.complete?now.mult:null,
    currentStatus:now.complete?"exact":"blocked",projectedStatus:future.complete?"projected":"blocked",
    currentBlockers:now.blockers||[],projectedBlockers:future.blockers||[],
    currentWarnings:now.warnings||[],projectedWarnings:future.warnings||[],
    scaling:scaling.details,brokenJokers:scaling.brokenIds,
    currentDelta:now.complete&&baseScore!==null?now.score-baseScore:null,
    projectedDelta:future.complete&&baseScore!==null?future.score-baseScore:null,
    passesBlind,reachesEplus,requiredScore,ePlusTarget,baseScore,
    moneyAfter,reserve,reserveMet:moneyAfter>=reserve,
    ownedCount:lineup.length,
    slotCount:n(runState.baseSlots,5)+lineup.filter(slot=>slot.edition==="Negative").length,
    freeSlots:Math.max(0,n(runState.baseSlots,5)+lineup.filter(slot=>slot.edition==="Negative").length-lineup.length),
    risk,strategyScore
  };
}
function refineRouteOrder(route,runState,scenario,catalog,settings,forecastInput){
  const nowContext=currentContext(runState,scenario,settings,route.moneyAfter);
  const currentBest=bestScoringOrder(route.lineup,catalog,scenario,nowContext);
  route.lineup=currentBest.lineup;
  route.currentScore=currentBest.result?.complete?currentBest.result.score:null;
  route.chips=currentBest.result?.complete?currentBest.result.chips:null;
  route.mult=currentBest.result?.complete?currentBest.result.mult:null;
  route.currentStatus=currentBest.result?.complete?"exact":"blocked";
  route.currentBlockers=currentBest.result?.blockers||[];
  route.currentWarnings=currentBest.result?.warnings||[];
  route.currentDelta=currentBest.result?.complete&&route.baseScore!==null?currentBest.result.score-route.baseScore:null;
  route.passesBlind=route.requiredScore!==null&&currentBest.result?.complete?currentBest.result.score>=route.requiredScore:null;
  const scaling=projectScaling(route.lineup,catalog,nowContext,forecastInput,runState);
  route.scaling=scaling.details;
  route.brokenJokers=scaling.brokenIds;
  route.projectedWarnings=scaling.warnings;
  route.projectedLineup=scaling.projectedLineup;
  const futureContext=applyForecastContext(nowContext,forecastInput,scaling.projectedStates);
  const futureBest=bestScoringOrder(route.projectedLineup,catalog,scenario,futureContext);
  route.projectedLineup=futureBest.lineup;
  route.projectedScore=futureBest.result?.complete?futureBest.result.score:null;
  route.projectedStatus=futureBest.result?.complete?"projected":"blocked";
  route.projectedBlockers=futureBest.result?.blockers||[];
  route.projectedDelta=futureBest.result?.complete&&route.baseScore!==null?futureBest.result.score-route.baseScore:null;
  route.reachesEplus=route.ePlusTarget!==null&&futureBest.result?.complete?futureBest.result.score>=route.ePlusTarget:null;
  route.orderRefinement=route.lineup.length<=5?"All Joker orders tested for this route.":"Canonical, current and reverse orders compared (larger build).";
  return route;
}

function compareRoutes(a,b,requiredScore,ePlusTarget){
  if(requiredScore!==null){
    const aa=a.passesBlind===true?1:a.passesBlind===false?0:-1;
    const bb=b.passesBlind===true?1:b.passesBlind===false?0:-1;
    if(aa!==bb)return bb-aa;
  }
  if(ePlusTarget!==null){
    const aa=a.reachesEplus===true?1:a.reachesEplus===false?0:-1;
    const bb=b.reachesEplus===true?1:b.reachesEplus===false?0:-1;
    if(aa!==bb)return bb-aa;
  }
  if(a.projectedScore!==null&&b.projectedScore!==null&&a.projectedScore!==b.projectedScore)return b.projectedScore-a.projectedScore;
  if(a.currentScore!==null&&b.currentScore!==null&&a.currentScore!==b.currentScore)return b.currentScore-a.currentScore;
  if(a.strategyScore!==b.strategyScore)return b.strategyScore-a.strategyScore;
  if(a.reserveMet!==b.reserveMet)return Number(b.reserveMet)-Number(a.reserveMet);
  if(a.moneyAfter!==b.moneyAfter)return b.moneyAfter-a.moneyAfter;
  return a.risk.length-b.risk.length;
}
function milestoneTimeline(stage){
  const current=stageOrdinal(stage);
  return MILESTONE_STAGES.map(name=>({stage:name,ordinal:stageOrdinal(name),distance:stageOrdinal(name)-current,
    status:stageOrdinal(name)<current?"passed":stageOrdinal(name)===current?"current":"upcoming"}))
    .filter(item=>item.distance>=0);
}

export function buildEPlusRoutePlan({
  runState={},catalog=[],scenario=null,settings={},forecastInput={},deckState=null,
  requiredScore=null,ePlusTarget=null,topCount=8
}={}){
  const cards=Array.isArray(catalog)?catalog:[];
  const byId=new Map(cards.map(card=>[card.id,card]));
  const deckMetrics=deckState?.initialized?getDeckMetrics(deckState):null;
  const routeSettings={
    ...settings,
    ...(deckMetrics?.complete?{
      fullDeckSize:deckMetrics.fullDeckSize,
      stoneCardsInDeck:deckMetrics.stoneCardsInDeck,
      enhancedCardsInDeck:deckMetrics.enhancedCardsInDeck,
      cardsAddedCurrent:deckMetrics.cardsAddedCurrent,
      cardsDestroyedCurrent:deckMetrics.cardsDestroyedCurrent
    }:{}),
    handLevels:{...(settings.handLevels||{}),...(deckState?.handLevels||{})}
  };
  const deckSync=deckState?.initialized
    ?reconcileScenarioWithDeck(scenario,deckState)
    :{scenario,matched:0,missing:[],unsupportedCards:[],complete:false};
  const routeScenario=deckSync.complete&&(deckSync.missing.length||deckSync.unsupportedCards.length)?null:deckSync.scenario;
  const owned=getCurrentLineup(runState);
  const actual=owned.map(slot=>({...slot,card:byId.get(slot.cardId)||null}));
  const options=knownOptions(runState,byId,owned);
  const freeSlots=Math.max(0,(runState.owned||[]).filter(slot=>!slot).length);
  const sellable=actual.filter(slot=>slot.card&&slot.edition!=="Negative")
    .map(slot=>({...slot,value:strategicFit(slot.card,owned.filter(item=>item.slotIndex!==slot.slotIndex),byId,runState).score}))
    .sort((a,b)=>a.value-b.value);
  const nowContext=currentContext(runState,routeScenario,routeSettings,n(runState.money));
  const base=evaluateLineup(owned,cards,routeScenario,nowContext);
  const baseScore=base.complete?base.score:null;
  const forecast={...DEFAULT_FORECAST,...forecastInput};
  const candidates=[];
  for(const selected of subsets(options)){
    if(selected.filter(item=>item.source==="milestone").length>1)continue;
    const shortage=Math.max(0,selected.length-freeSlots);
    if(shortage===0){
      const row=routeCandidate({selected,replaceSlot:null,owned,runState,scenario:routeScenario,catalog:cards,settings:routeSettings,forecastInput:forecast,requiredScore,ePlusTarget,baseScore});
      if(row)candidates.push(row);
    }else if(shortage===1){
      for(const slot of sellable){
        const row=routeCandidate({selected,replaceSlot:slot,owned,runState,scenario:routeScenario,catalog:cards,settings:routeSettings,forecastInput:forecast,requiredScore,ePlusTarget,baseScore});
        if(row)candidates.push(row);
      }
    }
  }
  if(!candidates.some(row=>row.actions.length===1&&row.actions[0].type==="save")){
    const baseline=routeCandidate({selected:[],replaceSlot:null,owned,runState,scenario:routeScenario,catalog:cards,settings:routeSettings,forecastInput:forecast,requiredScore,ePlusTarget,baseScore});
    if(baseline)candidates.push(baseline);
  }
  const unique=new Map();
  for(const row of candidates){
    const key=row.lineup.map(slot=>slot.cardId+"@"+slot.edition).sort().join("|")+"::"+row.actions.filter(action=>action.type==="sell").map(action=>action.name).join(",");
    if(!unique.has(key))unique.set(key,row);
  }
  let ranked=[...unique.values()].sort((a,b)=>compareRoutes(a,b,requiredScore,ePlusTarget));
  for(const route of ranked.slice(0,12))refineRouteOrder(route,runState,routeScenario,cards,routeSettings,forecast);
  ranked.sort((a,b)=>compareRoutes(a,b,requiredScore,ePlusTarget));
  const supported=new Set(getSupportedJokerIds());
  const unsupported=actual.filter(row=>row.card&&!supported.has(row.cardId))
    .map(row=>({id:row.cardId,name:row.card.name,reason:"No verified hand-scoring adapter is available yet."}));
  const scaling=projectScaling(owned,cards,nowContext,forecast,runState);
  const packs=packAdvice(runState,byId,owned);
  const inventory=getInventoryCounts(runState);
  const warnings=[];
  if(!routeScenario?.playedCards?.length)warnings.push(deckSync.complete&&(deckSync.missing.length||deckSync.unsupportedCards.length)
    ?"The saved scoring hand cannot be reconciled with the complete deck snapshot. A required card is missing or has an unmodeled enhancement, edition or seal; exact damage is blocked until corrected."
    :"No scoring hand is saved. Route comparisons can use card fit and economy only; exact damage and blind survival cannot be calculated.");
  if(deckSync.unsupportedCards?.length&&!deckSync.complete)warnings.push("Some modeled deck cards use unmodeled enhancements, editions or seals. If one appears in the scoring hand, enter a verified supported equivalent before relying on exact damage.");
  else if(!base.complete)warnings.push(...(base.blockers||[]));
  if(unsupported.length)warnings.push("The current Joker lineup includes effects without verified scoring adapters. Final damage is withheld rather than guessed.");
  if(requiredScore===null)warnings.push("Enter the visible next-blind score requirement to test immediate survival.");
  if(ePlusTarget===null)warnings.push("Enter your E+ benchmark to test the projected future hand.");
  if(packs.unknown.length)warnings.push("Sealed pack contents and reroll outcomes are unknown; they are not assigned invented values.");
  if(!deckMetrics?.complete)warnings.push("The Deck Evolution model is not a verified full-deck snapshot. Manual full-deck counters remain authoritative for Stone/Joker and enhanced-card calculations.");
  if(deckMetrics?.initialized&&!deckMetrics.complete&&deckSync.missing.length)warnings.push(deckSync.missing.length+" scoring card(s) could not be matched to the partial deck model; those hand cards remain as entered in Scoring Simulator.");
  if(deckMetrics?.unmodeledSeals)warnings.push(deckMetrics.unmodeledSeals+" Blue/Purple or custom seal card(s) are recorded. Their downstream triggers are not fully simulated by the scoring engine.");
  if(deckMetrics?.unmodeledEnhancements)warnings.push(deckMetrics.unmodeledEnhancements+" custom enhancement(s) are recorded in the deck snapshot. Their scoring effects are not modeled.");
  if(deckMetrics?.unmodeledEditions)warnings.push(deckMetrics.unmodeledEditions+" custom edition(s) are recorded in the deck snapshot. Their scoring effects are not modeled.");
  return {
    generatedAt:new Date().toISOString(),runNumber:i(runState.runNumber,1),
    stage:runState.stage||"1-1",ordinal:stageOrdinal(runState.stage||"1-1"),
    money:n(runState.money),reserve:getPlanningReserve(runState),
    currentScore:baseScore,currentScoreStatus:base.complete?"exact":"blocked",
    currentChips:base.complete?base.chips:null,currentMult:base.complete?base.mult:null,
    requiredScore,ePlusTarget,
    passesBlind:requiredScore!==null&&base.complete?base.score>=requiredScore:null,
    remainingRounds:Math.max(0,36-stageOrdinal(runState.stage||"1-1")),
    owned:actual.map(row=>({id:row.cardId,name:row.card?.name||row.cardId,edition:row.edition,slotIndex:row.slotIndex})),
    freeSlots,propsAvailable:inventory.propsAvailable,ghostsAvailable:inventory.ghostsAvailable,
    deckModel:deckMetrics?{...deckMetrics,stateKey:DECK_STATE_KEY}:null,
    deckSync:{matched:deckSync.matched,missing:deckSync.missing,unsupportedCards:deckSync.unsupportedCards||[],complete:deckSync.complete},
    scaling:scaling.details,scalingWarnings:scaling.warnings,
    milestones:milestoneTimeline(runState.stage||"1-1"),
    nextMilestone:milestoneTimeline(runState.stage||"1-1").find(item=>item.status==="upcoming")||null,
    routes:ranked.slice(0,clamp(topCount,1,20,8)),routeCount:ranked.length,
    packs:packs.known,unknownPacks:packs.unknown,
    inventoryAdvice:inventoryAdvice(runState,byId,owned,deckState),
    unsupported,warnings,forecast,
    timeline:[
      {phase:"Current shop",stage:runState.stage||"1-1",objective:"Compare the actual recorded offers. Spend only when the hand-score or long-term synergy gain justifies the cash and slot cost."},
      {phase:"Early route",stage:"through 3-3",objective:"Stabilize Chips and Mult, retain high-upside scaling pieces, and protect a route to the first free Rare–Legendary milestone draft."},
      {phase:"Mid route",stage:"3-3 to 8-3",objective:"Build repeatable scaling through verified triggers and deck shaping; keep cash available for high-value visible offers."},
      {phase:"Late route",stage:"8-3 to 12-3",objective:"Favor proven multipliers, retriggers, and surviving scaling effects. Replace only when the score gain is worth losing the old Joker."}
    ],
    modelLimitations:[
      "This version enumerates current visible Joker offers and any recorded current milestone choices. Future shop offers, blind requirements, reroll outcomes, pack contents, and income remain unknown until entered.",
      "Future scaling uses your entered event forecasts. Those are scenarios, not estimated probabilities.",
      "Projected damage replays the same entered hand at projected Joker states; it does not simulate future draws, future hands, Boss Blinds, or all 36 rounds.",
      "The planner does not buy, sell, reroll, open packs, consume cards, or advance the run. It ranks a route for your decision."
    ]
  };
}

export function createRouteSettings(input={}){
  return {
    requiredScore:input.requiredScore??"",
    ePlusTarget:input.ePlusTarget??"",
    fullDeckSize:n(input.fullDeckSize,52),
    stoneCardsInDeck:n(input.stoneCardsInDeck),
    enhancedCardsInDeck:n(input.enhancedCardsInDeck),
    cardsAddedCurrent:n(input.cardsAddedCurrent),
    cardsDestroyedCurrent:n(input.cardsDestroyedCurrent),
    cardsDiscardedCurrent:n(input.cardsDiscardedCurrent),
    propsUsedCurrent:n(input.propsUsedCurrent),
    astrologyUsesCurrent:n(input.astrologyUsesCurrent),
    jokerStates:input.jokerStates&&typeof input.jokerStates==="object"?input.jokerStates:{},
    handLevels:input.handLevels&&typeof input.handLevels==="object"?input.handLevels:{},
    forecast:{...DEFAULT_FORECAST,...(input.forecast||{})}
  };
}
