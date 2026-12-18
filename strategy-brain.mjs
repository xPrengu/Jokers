import { evaluateHand, getSupportedJokerIds } from "./scoring-engine.mjs";
import { EDITIONS, getDeckMetrics, normalizeDeckState } from "./deck-evolution.mjs";

export const MAX_SEARCH_EVALUATIONS = 1_000_000;
export const DEFAULT_SEARCH_EVALUATIONS = 100_000;
export const MAX_CANDIDATE_JOKERS = 43;
export const MAX_CARD_SCENARIOS = 24;
const CARD_SAMPLE_SIZE = 2400;
const EDITION_CHOICES = ["Base","Foil","Holographic","Polychrome","Negative"];

const SYNERGY_CORE = new Set([
  "joker-pareidolia","joker-sock-and-buskin","joker-four-stroke-engine",
  "joker-four-fingers","joker-smeared-joker","joker-baseball-card",
  "joker-refrigerator","joker-edition-joker","joker-two-pair","joker-sailor-moon"
]);

const MULTIPLIER_FIRST_IDS = new Set([
  "joker-cavendish","joker-showhand","joker-acrobat","joker-trapeze-artist",
  "joker-ride-the-bus","joker-stuntman","joker-the-tribe","joker-the-order",
  "joker-the-family","joker-the-trio","joker-the-duo","joker-hologram",
  "joker-diamond-joker","joker-killer-rare","joker-rainbow-island",
  "joker-fortune-teller","joker-constellation","joker-driver-s-license"
]);

function safeNumber(value,fallback=0){
  const n=Number(value);
  return Number.isFinite(n)?n:fallback;
}

export function countCombinations(n,k){
  if(!Number.isInteger(n)||!Number.isInteger(k)||n<0||k<0||k>n)return 0;
  const r=Math.min(k,n-k);
  let value=1;
  for(let i=1;i<=r;i++)value=value*(n-r+i)/i;
  return Math.round(value);
}

export function buildCardScenarioPool({
  deckState=null,scenario={},maxScenarios=12,sampleSize=CARD_SAMPLE_SIZE,
  seed=481516,evaluate=evaluateHand
}={}){
  const current={
    ...scenario,
    playedCards:Array.isArray(scenario.playedCards)?scenario.playedCards:[],
    heldCards:Array.isArray(scenario.heldCards)?scenario.heldCards:[],
    context:scenario.context||{},
    source:"entered-hand",
    label:"Entered Scoring Simulator hand"
  };
  const state=normalizeDeckState(deckState);
  const metrics=getDeckMetrics(state);
  if(!metrics.complete){
    return {
      scenarios:[current],sampledCombinations:0,validCombinations:0,
      excludedCombinations:0,deckSize:metrics.trackedCardCount||0,
      usedFullDeck:false,
      note:"No confirmed complete Deck Evolution snapshot was available; only the entered hand was searched.",
      scoreEvaluations:0
    };
  }
  if(state.cards.length<3){
    return {
      scenarios:[current],sampledCombinations:0,validCombinations:0,
      excludedCombinations:0,deckSize:state.cards.length,usedFullDeck:true,
      note:"The modeled deck has fewer than three cards; only the entered hand was searched.",
      scoreEvaluations:0
    };
  }
  const limit=clampInt(maxScenarios,2,MAX_CARD_SCENARIOS,12);
  const samples=clampInt(sampleSize,100,10000,CARD_SAMPLE_SIZE);
  const rng=mulberry32(seed);
  const byType=new Map();
  const ranked=[];
  const seen=new Set();
  let validCombinations=0,excludedCombinations=0,scoreEvaluations=0;
  const sizes=[3,4,5].filter(size=>size<=state.cards.length);
  for(let sample=0;sample<samples;sample++){
    const size=sizes[sample%sizes.length];
    const chosen=sampleDistinctIndices(state.cards.length,size,rng);
    const cards=chosen.map(index=>state.cards[index]);
    const key=cards.map(card=>card.instanceId).sort().join("|");
    if(seen.has(key))continue;
    seen.add(key);
    const candidate={
      playedCards:cards.map(cloneCard),
      heldCards:[],
      context:current.context,
      source:"deck-sample",
      label:"Deck sample · "+size+" played cards"
    };
    const result=evaluate({
      catalog:[],playedCards:candidate.playedCards,heldCards:[],
      jokers:[],context:candidate.context,
      rng:mulberry32(seed+sample*8191+97)
    });
    scoreEvaluations++;
    if(!result.complete){excludedCombinations++;continue;}
    validCombinations++;
    const row={scenario:candidate,score:result.score,hand:result.hand?.type||"Unknown",key};
    ranked.push(row);
    const previous=byType.get(row.hand);
    if(!previous||row.score>previous.score)byType.set(row.hand,row);
  }
  ranked.sort((a,b)=>b.score-a.score);
  const selected=[];
  const selectedKeys=new Set();
  const add=row=>{
    if(!row||selected.length>=limit-1||selectedKeys.has(row.key))return;
    selectedKeys.add(row.key);selected.push(row);
  };
  for(const row of [...byType.values()].sort((a,b)=>b.score-a.score))add(row);
  for(const row of ranked)add(row);
  const scenarios=[current,...selected.map(row=>row.scenario)];
  return {
    scenarios,
    sampledCombinations:samples,
    validCombinations,
    excludedCombinations,
    deckSize:state.cards.length,
    usedFullDeck:true,
    scenarioCount:scenarios.length,
    representedHandTypes:[...new Set(selected.map(row=>row.hand))],
    note:"Card hands were sampled from the confirmed deck. Each sample uses its current rank, suit, enhancement, edition, seal, debuff and face-down state. The full set of deck combinations was not exhaustively enumerated; sampled deck hands have no held cards.",
    scoreEvaluations
  };
}

export function buildCandidatePool({
  catalog=[],build={},scenario={},scenarios=null,evaluate=evaluateHand,
  maxCandidates=MAX_CANDIDATE_JOKERS
}={}){
  const active=catalog.filter(card=>card&&card.type==="Joker"&&card.status!=="retired");
  const supported=new Set(getSupportedJokerIds());
  const supportedCards=active.filter(card=>supported.has(card.id));
  const excluded=active.filter(card=>!supported.has(card.id)).map(card=>({
    id:card.id,name:card.name,reason:"Scoring rule is not implemented or is intentionally state-only."
  }));
  const existing=(Array.isArray(build.slots)?build.slots:[]).filter(Boolean);
  const existingById=new Map();
  for(const slot of existing)if(!existingById.has(slot.cardId))existingById.set(slot.cardId,slot);
  const scenariosToScore=validScenarios(scenarios?.length?scenarios:[scenario]);
  const baselineScores=[];
  let scoreEvaluations=0;
  for(const candidateScenario of scenariosToScore){
    const base=evaluate({
      catalog,playedCards:candidateScenario.playedCards||[],
      heldCards:candidateScenario.heldCards||[],jokers:[],
      context:candidateScenario.context||{},rng:mulberry32(92017+scoreEvaluations)
    });
    scoreEvaluations++;
    if(base.complete)baselineScores.push(base.score);
  }
  if(!baselineScores.length)throw new Error("None of the candidate card configurations can be scored. Resolve the entered hand or verify the Deck Evolution card enhancements first.");
  const baseScore=Math.max(...baselineScores);
  const rows=supportedCards.map(card=>{
    const old=existingById.get(card.id);
    const edition=old?.edition||"Base";
    let bestScore=-Infinity,scoreable=false;
    for(let index=0;index<scenariosToScore.length;index++){
      const candidateScenario=scenariosToScore[index];
      const result=evaluate({
        catalog,playedCards:candidateScenario.playedCards||[],
        heldCards:candidateScenario.heldCards||[],
        jokers:[{cardId:card.id,edition,state:candidateScenario.context?.jokerStates?.[card.id]||{}}],
        context:candidateScenario.context||{},
        rng:mulberry32(150001+index*8191)
      });
      scoreEvaluations++;
      if(result.complete){scoreable=true;bestScore=Math.max(bestScore,result.score);}
    }
    const delta=scoreable?bestScore-baseScore:-Infinity;
    const support=SYNERGY_CORE.has(card.id)?1.75:0;
    return {card,edition,delta,rankScore:(Number.isFinite(delta)?delta:0)+support,individuallyScoreable:scoreable};
  });
  const keep=new Set(existing.map(slot=>slot.cardId));
  for(const row of rows)if(SYNERGY_CORE.has(row.card.id))keep.add(row.card.id);
  const limit=Math.max(1,Math.min(active.length,Math.max(Number(maxCandidates)||MAX_CANDIDATE_JOKERS,keep.size)));
  const ranked=[...rows].sort((a,b)=>b.rankScore-a.rankScore||a.card.name.localeCompare(b.card.name));
  const chosen=new Map();
  for(const row of ranked)if(keep.has(row.card.id))chosen.set(row.card.id,row);
  for(const row of ranked){
    if(chosen.size>=limit)break;
    chosen.set(row.card.id,row);
  }
  const candidates=[...chosen.values()].sort((a,b)=>b.rankScore-a.rankScore||a.card.name.localeCompare(b.card.name));
  const candidateIds=new Set(candidates.map(row=>row.card.id));
  const pruned=ranked.filter(row=>!candidateIds.has(row.card.id)).map(row=>({
    id:row.card.id,name:row.card.name,reason:"Outside the current top "+limit+" candidate shortlist for the searched card configurations."
  }));
  return {
    baseScore,candidates,excluded,pruned,
    supportedCount:supportedCards.length,activeCount:active.length,
    candidateLimit:limit,scoreEvaluations
  };
}

function orderTier(row,hasEditionJoker){
  const id=row.cardId;
  if(id==="joker-edition-joker")return 9;
  if(MULTIPLIER_FIRST_IDS.has(id))return 5;
  const card=row.card;
  const description=String(card?.description||"");
  if(/\bX\s*\d+(?:\.\d+)?\s*Mult|\bX\s*\d+(?:\.\d+)?\s*Scores/i.test(description))return 5;
  if(hasEditionJoker&&row.edition==="Polychrome")return 4;
  if(card?.rarity==="Uncommon")return 2;
  return 1;
}

export function canonicalOrder(lineup){
  const hasEditionJoker=lineup.some(row=>row.cardId==="joker-edition-joker");
  return [...lineup].sort((a,b)=>orderTier(a,hasEditionJoker)-orderTier(b,hasEditionJoker));
}

export function permutations(items){
  const out=[];
  const walk=(remaining,chosen)=>{
    if(!remaining.length){out.push(chosen);return;}
    for(let i=0;i<remaining.length;i++){
      walk([...remaining.slice(0,i),...remaining.slice(i+1)],[...chosen,remaining[i]]);
    }
  };
  walk([...items],[]);
  return out;
}

function validScenarios(scenarios){
  return scenarios.filter(row=>row&&Array.isArray(row.playedCards)&&row.playedCards.length>0);
}

function lineupResult(lineup,scenarios,catalog,evaluate){
  const hasHatTrick=lineup.some(row=>row.cardId==="joker-hat-trick");
  let best=null,evaluationCount=0;
  const blockers=[];
  for(let index=0;index<scenarios.length;index++){
    const candidateScenario=scenarios[index];
    if(hasHatTrick&&(candidateScenario.playedCards||[]).length>3)continue;
    const result=evaluate({
      catalog,
      playedCards:candidateScenario.playedCards||[],
      heldCards:candidateScenario.heldCards||[],
      jokers:lineup.map(row=>({
        cardId:row.cardId,edition:row.edition||"Base",state:row.state||{}
      })),
      context:candidateScenario.context||{},
      rng:mulberry32(271828+index*65537+lineup.length*97)
    });
    evaluationCount++;
    if(!result.complete){blockers.push(...(result.blockers||[]));continue;}
    if(!best||result.score>best.result.score){
      best={
        result,scenario:candidateScenario,scenarioIndex:index,
        evaluationCount
      };
    }
  }
  if(!best)return {
    complete:false,evaluationCount,
    blockers:[...new Set(blockers.length?blockers:["No candidate card configuration is compatible with this Joker lineup."])].slice(0,12)
  };
  return {...best,complete:true,evaluationCount};
}

function insertTop(list,candidate,limit){
  if(!candidate.result?.complete)return;
  list.push(candidate);
  list.sort((a,b)=>b.result.score-a.result.score);
  if(list.length>limit)list.length=limit;
}

function* makeCombinations(items,k){
  const chosen=[];
  function* walk(start){
    if(chosen.length===k){yield chosen.slice();return;}
    for(let i=start;i<=items.length-(k-chosen.length);i++){
      chosen.push(items[i]);
      yield* walk(i+1);
      chosen.pop();
    }
  }
  yield* walk(0);
}

function optimizeEditions(candidate,scenarios,catalog,evaluate,budgetState){
  let best={...candidate,lineup:candidate.lineup.slice()};
  for(let pass=0;pass<2;pass++){
    let changed=false;
    for(let slotIndex=0;slotIndex<best.lineup.length;slotIndex++){
      let slotBest=best;
      for(const edition of EDITION_CHOICES){
        if(budgetState.used>=budgetState.limit)break;
        const lineup=best.lineup.map((row,index)=>index===slotIndex?{...row,edition}:row);
        const result=lineupResult(lineup,scenarios,catalog,evaluate);
        budgetState.used+=result.evaluationCount||0;
        if(result.complete&&result.result.score>slotBest.result.score){
          slotBest={lineup,result:result.result,scenario:result.scenario,scenarioIndex:result.scenarioIndex};
        }
      }
      if(slotBest!==best){best=slotBest;changed=true;}
      if(budgetState.used>=budgetState.limit)break;
    }
    if(!changed||budgetState.used>=budgetState.limit)break;
  }
  return best;
}

function refineBuild(candidate,scenarios,catalog,evaluate,safeSlots,budgetState){
  let best=optimizeEditions(candidate,scenarios,catalog,evaluate,budgetState);
  const orders=safeSlots<=5
    ?permutations(best.lineup)
    :[canonicalOrder(best.lineup),[...canonicalOrder(best.lineup)].reverse()];
  let refined={...best};
  for(const order of orders){
    if(budgetState.used>=budgetState.limit)break;
    const result=lineupResult(order,scenarios,catalog,evaluate);
    budgetState.used+=result.evaluationCount||0;
    if(result.complete&&result.result.score>refined.result.score){
      refined={lineup:order,result:result.result,scenario:result.scenario,scenarioIndex:result.scenarioIndex};
    }
  }
  if(budgetState.used<budgetState.limit){
    refined=optimizeEditions(refined,scenarios,catalog,evaluate,budgetState);
  }
  return refined;
}

export async function searchBuilds({
  catalog=[],build={},scenario={},deckState=null,cardSearch=true,maxCardScenarios=12,
  cardSampleSize=CARD_SAMPLE_SIZE,slots=5,maxEvaluations=DEFAULT_SEARCH_EVALUATIONS,
  topCount=10,refineCount=18,chunkSize=1200,onProgress=()=>{},shouldCancel=()=>false,
  yieldControl=()=>new Promise(resolve=>setTimeout(resolve,0)),evaluate=evaluateHand
}={}){
  const safeSlots=Math.max(1,Math.min(12,Math.floor(safeNumber(slots,5))));
  const budget=Math.max(1,Math.min(MAX_SEARCH_EVALUATIONS,Math.floor(safeNumber(maxEvaluations,DEFAULT_SEARCH_EVALUATIONS))));
  const cardPool=cardSearch&&deckState
    ?buildCardScenarioPool({deckState,scenario,maxScenarios:maxCardScenarios,sampleSize:cardSampleSize,evaluate})
    :{
      scenarios:validScenarios([scenario]),sampledCombinations:0,validCombinations:0,
      excludedCombinations:0,deckSize:0,usedFullDeck:false,
      note:"Full-deck card search was disabled; the entered card configuration was used.",
      scoreEvaluations:0
    };
  const scenarios=validScenarios(cardPool.scenarios);
  if(!scenarios.length)throw new Error("No valid card configurations were available to search.");
  const pool=buildCandidatePool({catalog,build,scenario,scenarios,evaluate});
  if(pool.candidates.length<safeSlots)throw new Error("Only "+pool.candidates.length+" supported Jokers are available for a "+safeSlots+"-slot search.");
  const total=countCombinations(pool.candidates.length,safeSlots);
  const precomputeEvaluations=(cardPool.scoreEvaluations||0)+(pool.scoreEvaluations||0);
  const availableBudget=Math.max(1,budget-precomputeEvaluations);
  const compositionBudget=Math.max(scenarios.length,Math.floor(availableBudget*.72));
  const planned=Math.min(total,Math.max(1,Math.floor(compositionBudget/scenarios.length)));
  const best=[];
  const started=Date.now();
  let evaluated=0,scoreEvaluations=precomputeEvaluations,cancelled=false;
  const currentLineup=(build.slots||[]).filter(Boolean).map(slot=>{
    const card=catalog.find(item=>item.id===slot.cardId);
    return {cardId:slot.cardId,card,edition:slot.edition||"Base",state:scenario.context?.jokerStates?.[slot.cardId]||{}};
  }).filter(row=>row.card);
  let currentBuild=null;
  if(currentLineup.length&&currentLineup.length<=safeSlots){
    const current=lineupResult(currentLineup,scenarios,catalog,evaluate);
    scoreEvaluations+=current.evaluationCount||0;
    if(current.complete)currentBuild={lineup:currentLineup,result:current.result,scenario:current.scenario,scenarioIndex:current.scenarioIndex};
  }
  for(const combo of makeCombinations(pool.candidates,safeSlots)){
    if(shouldCancel()){cancelled=true;break;}
    if(scoreEvaluations+scenarios.length>budget*0.9)break;
    const raw=combo.map(row=>({
      cardId:row.card.id,card:row.card,edition:row.edition||"Base",
      state:scenario.context?.jokerStates?.[row.card.id]||{}
    }));
    const ordered=canonicalOrder(raw);
    const result=lineupResult(ordered,scenarios,catalog,evaluate);
    scoreEvaluations+=result.evaluationCount||0;
    insertTop(best,{
      lineup:ordered,result:result.result,scenario:result.scenario,
      scenarioIndex:result.scenarioIndex
    },Math.max(refineCount*2,topCount));
    evaluated++;
    if(evaluated%chunkSize===0){
      onProgress({
        phase:"search",evaluated,total:planned,allCombinations:total,
        scoreEvaluations,scenarioCount:scenarios.length,
        percent:Math.min(99,Math.floor(evaluated/planned*100)),
        elapsedMs:Date.now()-started
      });
      await yieldControl();
    }
    if(evaluated>=planned)break;
  }

  if(!cancelled){
    const refine=best.slice(0,refineCount);
    const budgetState={used:scoreEvaluations,limit:budget};
    for(let i=0;i<refine.length;i++){
      if(shouldCancel()){cancelled=true;break;}
      if(budgetState.used>=budget)break;
      best[i]=refineBuild(refine[i],scenarios,catalog,evaluate,safeSlots,budgetState);
      if((i+1)%2===0||i===refine.length-1){
        onProgress({
          phase:"refinement",evaluated,refined:i+1,totalToRefine:refine.length,
          scoreEvaluations:budgetState.used,budget,
          percent:Math.min(99,Math.floor((i+1)/refine.length*100)),
          elapsedMs:Date.now()-started
        });
        await yieldControl();
      }
    }
    scoreEvaluations=budgetState.used;
  }
  best.sort((a,b)=>b.result.score-a.result.score);
  const deduped=[],seen=new Set();
  for(const row of best){
    const key=row.lineup.map(slot=>slot.cardId+"@"+slot.edition).sort().join("|");
    if(seen.has(key))continue;
    seen.add(key);deduped.push(serializeLineup(row));
    if(deduped.length>=topCount)break;
  }
  const poolSummary={
    activeJokers:pool.activeCount,supportedJokers:pool.supportedCount,
    testedJokers:pool.candidates.length,
    candidates:pool.candidates.map(row=>({
      id:row.card.id,name:row.card.name,rarity:row.card.rarity,individualDelta:round(row.delta)
    })),
    excluded:pool.excluded,shortlistedOut:pool.pruned
  };
  return {
    status:cancelled?"cancelled":"completed",
    evaluated,totalCombinations:total,searchBudget:budget,scoreEvaluations,
    exhaustive:evaluated===total&&!cancelled,
    orderRefinement:safeSlots<=5
      ?"The finalist search optimized supported Joker editions, then tested every Joker order while budget allowed."
      :"The finalist search optimized supported Joker editions, then compared canonical and reverse Joker orders.",
    refinedLineups:Math.min(refineCount,best.length),
    durationMs:Date.now()-started,
    baselineScore:pool.baseScore,
    currentBuild:currentBuild?serializeLineup(currentBuild):null,
    best:deduped,
    pool:poolSummary,
    cardSearch:{
      usedFullDeck:cardPool.usedFullDeck,
      deckSize:cardPool.deckSize,
      sampledCombinations:cardPool.sampledCombinations,
      validCombinations:cardPool.validCombinations,
      excludedCombinations:cardPool.excludedCombinations,
      scenarioCount:scenarios.length,
      representedHandTypes:cardPool.representedHandTypes||[],
      note:cardPool.note
    },
    note:"This is a bounded peak-hand search using verified JokerMTT scoring rules. It searches sampled card configurations from the tracked deck, supported Joker compositions, selected Joker editions, and tested Joker orders. It does not prove the global maximum across every possible deck hand, unknown effect, or future run state."
  };
}

function serializeLineup(row){
  const scenario=row.scenario||{};
  return {
    score:row.result.score,chips:row.result.chips,mult:row.result.mult,
    hand:row.result.hand?.type||"Unknown",
    jokerOrder:row.lineup.map(slot=>slot.card?.name||slot.cardId),
    lineup:row.lineup.map(slot=>({
      cardId:slot.cardId,name:slot.card?.name||slot.cardId,
      rarity:slot.card?.rarity||"Unknown",edition:slot.edition||"Base"
    })),
    cardConfiguration:{
      source:scenario.source||"entered-hand",
      label:scenario.label||"Entered card configuration",
      playedCards:(scenario.playedCards||[]).map(serializeCard),
      heldCards:(scenario.heldCards||[]).map(serializeCard),
      scenarioIndex:row.scenarioIndex??0
    },
    trace:row.result.trace,
    warnings:row.result.warnings
  };
}

function serializeCard(card){
  return {
    instanceId:card.instanceId||card.id||null,
    rank:card.rank||null,suit:card.suit||null,
    enhancement:card.enhancement||"Base",edition:card.edition||"Base",
    seal:card.seal||"None",level:Number(card.level||1),
    faceDown:Boolean(card.faceDown),debuffed:Boolean(card.debuffed)
  };
}

function sampleDistinctIndices(length,count,rng){
  const indices=Array.from({length},(_,index)=>index);
  for(let index=0;index<count;index++){
    const swap=index+Math.floor(rng()*(length-index));
    [indices[index],indices[swap]]=[indices[swap],indices[index]];
  }
  return indices.slice(0,count).sort((a,b)=>a-b);
}

function clampInt(value,min,max,fallback){
  const number=Number(value);
  return Number.isFinite(number)?Math.min(max,Math.max(min,Math.floor(number))):fallback;
}
function round(value){return Math.round((Number(value)||0)*100)/100;}
function cloneCard(card){return {...card};}
function mulberry32(seed){
  let value=(Number(seed)||1)>>>0;
  return function(){
    value+=0x6D2B79F5;
    let next=value;
    next=Math.imul(next^(next>>>15),next|1);
    next^=next+Math.imul(next^(next>>>7),next|61);
    return ((next^(next>>>14))>>>0)/4294967296;
  };
}
