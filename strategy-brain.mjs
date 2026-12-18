import { evaluateHand, getSupportedJokerIds } from "./scoring-engine.mjs";

export const MAX_SEARCH_EVALUATIONS = 1_000_000;
export const DEFAULT_SEARCH_EVALUATIONS = 100_000;
export const MAX_CANDIDATE_JOKERS = 43;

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

export function buildCandidatePool({catalog=[],build={},scenario={},evaluate=evaluateHand,maxCandidates=MAX_CANDIDATE_JOKERS}={}){
  const active=catalog.filter(card=>card&&card.type==="Joker"&&card.status!=="retired");
  const supported=new Set(getSupportedJokerIds());
  const supportedCards=active.filter(card=>supported.has(card.id));
  const excluded=active.filter(card=>!supported.has(card.id)).map(card=>({
    id:card.id,name:card.name,reason:"Scoring rule is not implemented or is intentionally state-only."
  }));
  const existing=(Array.isArray(build.slots)?build.slots:[]).filter(Boolean);
  const existingById=new Map();
  for(const slot of existing)if(!existingById.has(slot.cardId))existingById.set(slot.cardId,slot);
  const context=scenario.context||{};
  const base=evaluate({
    catalog,playedCards:scenario.playedCards||[],heldCards:scenario.heldCards||[],
    jokers:[],context
  });
  if(!base.complete)throw new Error("The entered hand is not scoreable yet: "+(base.blockers||[]).join(" "));
  const rows=supportedCards.map(card=>{
    const old=existingById.get(card.id);
    const edition=old?.edition||"Base";
    const result=evaluate({
      catalog,playedCards:scenario.playedCards||[],heldCards:scenario.heldCards||[],
      jokers:[{cardId:card.id,edition,state:context.jokerStates?.[card.id]||{}}],
      context
    });
    const delta=result.complete?result.score-base.score:-Infinity;
    const support=SYNERGY_CORE.has(card.id)?1.75:0;
    return {card,edition,delta,rankScore:(Number.isFinite(delta)?delta:0)+support,
      individuallyScoreable:result.complete};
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
    id:row.card.id,name:row.card.name,reason:"Outside the current top "+limit+" candidate shortlist for this hand."
  }));
  return {
    baseScore:base.score,candidates,excluded,pruned,
    supportedCount:supportedCards.length,activeCount:active.length,
    candidateLimit:limit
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

function lineupResult(lineup,scenario,catalog,evaluate){
  return evaluate({
    catalog,playedCards:scenario.playedCards,heldCards:scenario.heldCards,
    jokers:lineup.map(row=>({cardId:row.cardId,edition:row.edition||"Base",state:row.state||{}})),
    context:scenario.context||{}
  });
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

export async function searchBuilds({
  catalog=[],build={},scenario={},slots=5,maxEvaluations=DEFAULT_SEARCH_EVALUATIONS,
  topCount=10,refineCount=24,chunkSize=1200,onProgress=()=>{},shouldCancel=()=>false,
  yieldControl=()=>new Promise(resolve=>setTimeout(resolve,0)),evaluate=evaluateHand
}={}){
  const safeSlots=Math.max(1,Math.min(12,Math.floor(safeNumber(slots,5))));
  const budget=Math.max(1,Math.min(MAX_SEARCH_EVALUATIONS,Math.floor(safeNumber(maxEvaluations,DEFAULT_SEARCH_EVALUATIONS))));
  const pool=buildCandidatePool({catalog,build,scenario,evaluate});
  if(pool.candidates.length<safeSlots)throw new Error("Only "+pool.candidates.length+" supported Jokers are available for a "+safeSlots+"-slot search.");
  const total=countCombinations(pool.candidates.length,safeSlots);
  const planned=Math.min(total,budget);
  const best=[];
  const started=Date.now();
  let evaluated=0,cancelled=false;
  const currentLineup=(build.slots||[]).filter(Boolean).map(slot=>{
    const card=catalog.find(item=>item.id===slot.cardId);
    return {cardId:slot.cardId,card,edition:slot.edition||"Base",state:scenario.context?.jokerStates?.[slot.cardId]||{}};
  }).filter(row=>row.card);
  let currentResult=null;
  if(currentLineup.length&&currentLineup.length<=safeSlots){
    const result=lineupResult(currentLineup,scenario,catalog,evaluate);
    if(result.complete)currentResult={lineup:currentLineup,result};
  }
  for(const combo of makeCombinations(pool.candidates,safeSlots)){
    if(shouldCancel()){cancelled=true;break;}
    const raw=combo.map(row=>({
      cardId:row.card.id,card:row.card,
      edition:row.edition||"Base",
      state:scenario.context?.jokerStates?.[row.card.id]||{}
    }));
    const ordered=canonicalOrder(raw);
    const result=lineupResult(ordered,scenario,catalog,evaluate);
    insertTop(best,{lineup:ordered,result},Math.max(refineCount*2,topCount));
    evaluated++;
    if(evaluated%chunkSize===0){
      onProgress({phase:"search",evaluated,total:planned,allCombinations:total,
        percent:Math.min(99,Math.floor(evaluated/planned*100)),elapsedMs:Date.now()-started});
      await yieldControl();
    }
    if(evaluated>=planned)break;
  }
  if(!cancelled){
    const refine=best.slice(0,refineCount);
    for(let i=0;i<refine.length;i++){
      if(shouldCancel()){cancelled=true;break;}
      const candidate=refine[i];
      let refined={lineup:candidate.lineup,result:candidate.result};
      for(const order of permutations(candidate.lineup)){
        const result=lineupResult(order,scenario,catalog,evaluate);
        if(result.complete&&result.score>refined.result.score)refined={lineup:order,result};
      }
      best[i]=refined;
      if((i+1)%4===0){
        onProgress({phase:"ordering",evaluated,refined:i+1,totalToRefine:refine.length,
          percent:Math.min(99,Math.floor((i+1)/refine.length*100)),elapsedMs:Date.now()-started});
        await yieldControl();
      }
    }
  }
  best.sort((a,b)=>b.result.score-a.result.score);
  const deduped=[],seen=new Set();
  for(const row of best){
    const key=row.lineup.map(slot=>slot.cardId+"@"+slot.edition).sort().join("|");
    if(seen.has(key))continue;
    seen.add(key);deduped.push(row);
    if(deduped.length>=topCount)break;
  }
  return {
    status:cancelled?"cancelled":"completed",
    evaluated,totalCombinations:total,searchBudget:budget,
    exhaustive:evaluated===total&&!cancelled,
    orderRefinement:safeSlots<=5?"All permutations tested for the top refined compositions.":"Canonical and reverse orders tested for top compositions; full permutation search is limited to 5 slots.",
    refinedLineups:Math.min(refineCount,best.length),
    durationMs:Date.now()-started,
    baselineScore:pool.baseScore,
    currentBuild:currentResult?serializeLineup(currentResult):null,
    best:deduped.map(serializeLineup),
    pool:{
      activeJokers:pool.activeCount,supportedJokers:pool.supportedCount,
      testedJokers:pool.candidates.length,
      candidates:pool.candidates.map(row=>({id:row.card.id,name:row.card.name,rarity:row.card.rarity,individualDelta:round(row.delta)})),
      excluded:pool.excluded,
      shortlistedOut:pool.pruned
    },
    note:"This search optimizes the entered single hand and entered run state. It is not a complete multi-round policy search and does not assume unknown or unsupported Joker effects."
  };
}

function serializeLineup(row){
  return {
    score:row.result.score,chips:row.result.chips,mult:row.result.mult,
    hand:row.result.hand?.type||"Unknown",
    jokerOrder:row.lineup.map(slot=>slot.card?.name||slot.cardId),
    lineup:row.lineup.map(slot=>({
      cardId:slot.cardId,name:slot.card?.name||slot.cardId,
      rarity:slot.card?.rarity||"Unknown",edition:slot.edition||"Base"
    })),
    trace:row.result.trace,
    warnings:row.result.warnings
  };
}

function round(value){
  return Math.round((Number(value)||0)*100)/100;
}
