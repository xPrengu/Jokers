import { evaluateHand } from "./scoring-engine.mjs";
import { getDeckMetrics, normalizeDeckState } from "./deck-evolution.mjs";

const MAX_TRIALS=500;
const MAX_SCORE_EVALUATIONS=250000;
const MAX_HANDS=10;
const MAX_DISCARDS=5;

export function simulateBlindSurvival(input={}){
  const state=normalizeDeckState(input.deckState);
  const metrics=getDeckMetrics(state);
  const blockers=[];
  const warnings=[
    "This is a Monte Carlo estimate, not a guarantee. Results depend on the current deck snapshot and entered run state.",
    "The simulator greedily plays the highest-scoring supported hand, keeps unplayed cards, and refills from the remaining deck.",
    "The discard advisor ranks cards by how often they appear in the top-scoring combinations of the current hand. It then tests that shortlist through the same draw simulation; it is not an exhaustive discard or game-tree solver.",
    "Discard-triggered Joker effects, later discard decisions, future Joker scaling, shop actions, and unmodeled Boss Blind rules are not simulated.",
    "Random card/Joker outcomes are sampled with seeded rolls, not analytically averaged. The greedy policy may therefore differ from an optimal human decision."
  ];
  if(!metrics.complete)blockers.push("Confirm a complete Deck Evolution snapshot before running blind survival.");
  if(metrics.unmodeledSeals)warnings.push(metrics.unmodeledSeals+" Blue/Purple or custom seal card(s) are present. Their downstream creation triggers are not modeled.");
  if(metrics.unmodeledEnhancements)warnings.push(metrics.unmodeledEnhancements+" custom enhancement(s) are present. Their scoring effects are not modeled.");
  if(metrics.unmodeledEditions)warnings.push(metrics.unmodeledEditions+" custom edition(s) are present. Their scoring effects are not modeled.");
  const ids=Array.isArray(input.currentHandIds)?input.currentHandIds.map(String):[];
  const unique=[...new Set(ids)];
  if(unique.length!==ids.length)blockers.push("Current hand contains duplicate card selections.");
  const handSize=clampInt(input.handSize,1,12,8);
  if(unique.length<1||unique.length>12)blockers.push("Select between 1 and 12 cards in your current hand.");
  if(unique.length!==handSize)blockers.push("Selected current-hand cards ("+unique.length+") must match the entered hand size ("+handSize+").");
  const byId=new Map(state.cards.map(card=>[card.instanceId,card]));
  const currentHand=unique.map(id=>byId.get(id));
  if(currentHand.some(card=>!card))blockers.push("One or more selected current-hand cards are missing from the deck snapshot.");
  const discardIds=Array.isArray(input.discardIds)?input.discardIds.map(String):[];
  if(new Set(discardIds).size!==discardIds.length)blockers.push("Discard selection contains duplicate cards.");
  if(discardIds.some(id=>!unique.includes(id)))blockers.push("Every discard target must also be selected in the current hand.");
  const discardLimit=clampInt(input.discardsRemaining,0,MAX_DISCARDS,3);
  if(discardIds.length>discardLimit)blockers.push("Selected discards exceed the remaining discard count.");
  const handsRemaining=clampInt(input.handsRemaining,1,MAX_HANDS,4);
  const requestedTrials=clampInt(input.trials,25,MAX_TRIALS,250);
  const target=Number(input.blindTarget);
  if(!Number.isFinite(target)||target<=0)blockers.push("Enter a valid next-Blind score requirement greater than zero.");
  const jokers=Array.isArray(input.jokers)?input.jokers:[];
  const catalog=Array.isArray(input.catalog)?input.catalog:[];
  const context=input.context&&typeof input.context==="object"?input.context:{};
  if(blockers.length)return blocked(blockers,warnings);

  const drawPool=state.cards.filter(card=>!unique.includes(card.instanceId));
  if(drawPool.length===0)blockers.push("No cards remain in the draw pile after accounting for the current hand.");
  const maxPlay=jokers.some(slot=>slot?.cardId==="joker-hat-trick")?3:5;
  const candidateCount=chooseCount(handSize,Math.min(handSize,maxPlay));
  const baseSeed=Number.isFinite(Number(input.seed))?Math.floor(Number(input.seed)):1;
  const common={
    jokers,catalog,
    context:{
      ...context,
      deckSize:metrics.fullDeckSize,
      stoneCardsInDeck:metrics.stoneCardsInDeck,
      enhancedCardsInDeck:metrics.enhancedCardsInDeck,
      cardsAddedToDeck:metrics.cardsAddedCurrent,
      cardsDestroyedTotal:metrics.cardsDestroyedCurrent,
      handLevels:{...(context.handLevels||{}),...metrics.handLevels}
    }
  };
  const suggestion=suggestFirstHandDiscards(currentHand,maxPlay,discardLimit,common,baseSeed);
  if(suggestion.blockers.length)blockers.push(...suggestion.blockers);
  if(blockers.length)return blocked(blockers,warnings);

  const sameDiscardSet=(left,right)=>left.length===right.length&&left.every(id=>right.includes(id));
  const suggestionMatchesManual=suggestion.discardIds.length>0&&sameDiscardSet(suggestion.discardIds,discardIds);
  const batches=1+(suggestion.discardIds.length&&!suggestionMatchesManual?1:0)+(discardIds.length&&!suggestionMatchesManual?1:0);
  const workForRanking=candidateCount;
  const maxSafeTrials=Math.floor((MAX_SCORE_EVALUATIONS-workForRanking)/(handsRemaining*candidateCount*batches));
  if(maxSafeTrials<25)blockers.push("This hand-size / hands-remaining combination exceeds the mobile simulation work limit. Reduce hands remaining or use a smaller current hand.");
  if(blockers.length)return blocked(blockers,warnings);
  const trials=Math.min(requestedTrials,maxSafeTrials);
  if(trials<requestedTrials)warnings.push("Trial count was reduced from "+requestedTrials+" to "+trials+" to keep the simulation within the mobile performance budget.");
  if(!suggestion.discardIds.length)warnings.push(suggestion.reason);

  const keep=runBatch({currentHand,handSize,discardIds:[],drawPool,common,target,handsRemaining,trials,seed:baseSeed});
  const suggested=suggestion.discardIds.length
    ?(suggestionMatchesManual
      ?runBatch({currentHand,handSize,discardIds:suggestion.discardIds,drawPool,common,target,handsRemaining,trials,seed:baseSeed})
      :runBatch({currentHand,handSize,discardIds:suggestion.discardIds,drawPool,common,target,handsRemaining,trials,seed:baseSeed}))
    :null;
  const selected=discardIds.length
    ?(suggestionMatchesManual?suggested:runBatch({currentHand,handSize,discardIds,drawPool,common,target,handsRemaining,trials,seed:baseSeed}))
    :null;
  if(!keep.complete||suggested&&!suggested.complete||selected&&!selected.complete){
    return blocked([...new Set([...(keep.blockers||[]),...(suggested?.blockers||[]),...(selected?.blockers||[])])],warnings);
  }

  const options=[{key:"keep",stats:keep}];
  if(suggested)options.push({key:"suggested-discard",stats:suggested});
  if(selected&&!suggestionMatchesManual)options.push({key:"selected-discard",stats:selected});
  const best=options.reduce((current,next)=>{
    if(next.stats.clearProbability>current.stats.clearProbability+0.0001)return next;
    if(Math.abs(next.stats.clearProbability-current.stats.clearProbability)<=0.0001&&next.stats.averageTotalScore>current.stats.averageTotalScore)return next;
    return current;
  });
  let recommendation=best.key;
  if(suggestionMatchesManual&&best.key==="suggested-discard")recommendation="selected-discard";
  const reasons={
    keep:"Keeping the current hand performed at least as well as the tested discard options in this simulation.",
    "suggested-discard":"The discard advisor's suggested cards produced the strongest estimated result among the tested options.",
    "selected-discard":"Your selected discard produced the strongest estimated result among the tested options."
  };
  return {
    complete:true,
    target,
    handsRemaining,
    discardsRemaining:discardLimit,
    trials,
    requestedTrials,
    deckSize:metrics.fullDeckSize,
    currentHandSize:handSize,
    selectedDiscardCount:discardIds.length,
    suggestedDiscardIds:suggestion.discardIds,
    suggestedDiscardRanks:suggestion.ranks,
    suggestionReason:suggestion.reason,
    keep,
    suggested,
    selected,
    suggestionMatchesManual,
    recommendation,
    recommendationReason:reasons[recommendation],
    warnings
  };
}

function suggestFirstHandDiscards(currentHand,maxPlay,discardLimit,common,seed){
  if(discardLimit<1)return {discardIds:[],ranks:[],blockers:[],reason:"No discards remain, so the advisor did not propose a discard."};
  if(currentHand.length<=maxPlay)return {discardIds:[],ranks:[],blockers:[],reason:"Every card in the current hand can be used in one scoring play; no automatic discard was proposed."};
  const groups=combinations(currentHand,Math.min(maxPlay,currentHand.length));
  const ranked=[];
  const blockers=[];
  for(let index=0;index<groups.length;index++){
    const playedCards=groups[index];
    const result=evaluateHand({
      ...common,
      playedCards,
      heldCards:currentHand.filter(card=>!playedCards.some(played=>played.instanceId===card.instanceId)),
      rng:mulberry32(seed+index*8191+97)
    });
    if(!result.complete){
      blockers.push(...(result.blockers||[]));
      return {discardIds:[],ranks:[],blockers:[...new Set(blockers)].slice(0,12),reason:"The current-hand discard ranking could not be completed."};
    }
    ranked.push({score:result.score,ids:playedCards.map(card=>card.instanceId)});
  }
  ranked.sort((a,b)=>b.score-a.score);
  const topCount=Math.max(1,Math.ceil(ranked.length*.1));
  const top=ranked.slice(0,topCount);
  const useCounts=new Map(currentHand.map(card=>[card.instanceId,0]));
  for(const candidate of top){
    for(const id of candidate.ids)useCounts.set(id,(useCounts.get(id)||0)+1);
  }
  const ranks=currentHand.map(card=>({
    id:card.instanceId,
    topPlayCount:useCounts.get(card.instanceId)||0,
    topPlayRate:(useCounts.get(card.instanceId)||0)/top.length
  })).sort((a,b)=>a.topPlayCount-b.topPlayCount||a.topPlayRate-b.topPlayRate);
  const discardIds=ranks.slice(0,Math.min(discardLimit,currentHand.length-maxPlay)).map(item=>item.id);
  return {
    discardIds,
    ranks,
    blockers:[],
    reason:discardIds.length
      ?"Suggested cards are the least frequent contributors among the top 10% of currently available scoring combinations. Their value is then checked against simulated draws."
      :"No discard candidate could be separated from the top-scoring current-hand combinations."
  };
}

function runBatch({currentHand,handSize,discardIds,drawPool,common,target,handsRemaining,trials,seed}){
  const totals=[];
  const handScores=Array.from({length:handsRemaining},()=>[]);
  const handTypes={};
  const blockers=[];
  let cleared=0,invalid=0;
  for(let trial=0;trial<trials;trial++){
    const rng=mulberry32(seed+trial*104729);
    const pile=drawPool.slice();
    shuffle(pile,rng);
    const discarded=new Set(discardIds);
    let hand=currentHand.filter(card=>!discarded.has(card.instanceId)).map(cloneCard);
    const draw=(count)=>{
      for(let i=0;i<count&&pile.length;i++)hand.push(cloneCard(pile.pop()));
    };
    draw(Math.max(0,handSize-hand.length));
    let total=0,valid=true;
    for(let turn=0;turn<handsRemaining&&hand.length;turn++){
      const result=bestPlay(hand,{
        ...common,
        context:{
          ...common.context,
          handNumberInRound:Math.max(1,Number(common.context.handNumberInRound)||1)+turn,
          isFinalHandOfRound:Boolean(common.context.isFinalHandOfRound)||turn===handsRemaining-1
        }
      },seed+trial*104729+turn*15485863);
      if(!result.complete){
        valid=false;
        blockers.push(...result.blockers);
        break;
      }
      total+=result.score;
      handScores[turn].push(result.score);
      handTypes[result.hand.type]=(handTypes[result.hand.type]||0)+1;
      const used=new Set(result.playedCards.map(card=>card.instanceId));
      hand=hand.filter(card=>!used.has(card.instanceId));
      draw(Math.max(0,handSize-hand.length));
    }
    if(!valid){invalid++;continue;}
    totals.push(total);
    if(total>=target)cleared++;
  }
  if(invalid>0)return {complete:false,blockers:[...new Set(blockers)].slice(0,12)};
  const sorted=totals.slice().sort((a,b)=>a-b);
  return {
    complete:true,
    clearProbability:trials?cleared/trials:0,
    clearedTrials:cleared,
    averageTotalScore:mean(totals),
    medianTotalScore:quantile(sorted,.5),
    p10TotalScore:quantile(sorted,.1),
    p90TotalScore:quantile(sorted,.9),
    averageScorePerHand:handScores.map(scores=>mean(scores)),
    handTypeCounts:handTypes,
    sampleTotals:totals.slice(0,Math.min(30,totals.length))
  };
}

function bestPlay(hand,input,seed){
  const maxPlay=input.jokers.some(slot=>slot?.cardId==="joker-hat-trick")?3:5;
  const size=Math.min(maxPlay,hand.length);
  if(size<1)return {complete:false,blockers:["No cards are available to play."]};
  const groups=combinations(hand,size);
  let best=null;
  const blockers=[];
  for(let index=0;index<groups.length;index++){
    const playedCards=groups[index];
    const result=evaluateHand({
      ...input,
      playedCards,
      heldCards:hand.filter(card=>!playedCards.some(played=>played.instanceId===card.instanceId)),
      rng:mulberry32(seed+index*8191)
    });
    if(!result.complete){
      blockers.push(...(result.blockers||[]));
      return {complete:false,blockers:[...new Set(blockers)].slice(0,12)};
    }
    if(!best||result.score>best.score){
      best={complete:true,score:result.score,hand:result.hand,playedCards};
    }
  }
  return best||{complete:false,blockers:[...new Set(blockers)].slice(0,12)};
}

function chooseCount(n,k){
  if(k<0||k>n)return 0;
  let value=1;
  for(let index=1;index<=Math.min(k,n-k);index++)value=value*(n-index+1)/index;
  return Math.round(value);
}
function combinations(items,size){
  const result=[];
  const walk=(start,chosen)=>{
    if(chosen.length===size){result.push(chosen.slice());return;}
    for(let i=start;i<=items.length-(size-chosen.length);i++){
      chosen.push(items[i]);walk(i+1,chosen);chosen.pop();
    }
  };
  walk(0,[]);
  return result;
}
function cloneCard(card){return {...card};}
function shuffle(items,rng){
  for(let i=items.length-1;i>0;i--){
    const j=Math.floor(rng()*(i+1));
    [items[i],items[j]]=[items[j],items[i]];
  }
}
function mulberry32(seed){
  let value=(Number(seed)||1)>>>0;
  return function(){
    value+=0x6D2B79F5;
    let t=value;
    t=Math.imul(t^(t>>>15),t|1);
    t^=t+Math.imul(t^(t>>>7),t|61);
    return ((t^(t>>>14))>>>0)/4294967296;
  };
}
function mean(values){return values.length?values.reduce((sum,value)=>sum+value,0)/values.length:0;}
function quantile(sorted,q){
  if(!sorted.length)return 0;
  return sorted[Math.min(sorted.length-1,Math.max(0,Math.floor((sorted.length-1)*q)))];
}
function clampInt(value,min,max,fallback){
  const number=Number(value);
  return Number.isFinite(number)?Math.min(max,Math.max(min,Math.floor(number))):fallback;
}
function blocked(blockers,warnings){
  return {complete:false,clearProbability:null,averageTotalScore:null,blockers:[...new Set(blockers)],warnings};
}
