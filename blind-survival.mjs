import { evaluateHand } from "./scoring-engine.mjs";
import { getDeckMetrics, normalizeDeckState } from "./deck-evolution.mjs";

const MAX_TRIALS=500;
const MAX_SCORE_EVALUATIONS=750000;
const MIN_SAFE_TRIALS=10;
const MAX_HANDS=10;
const MAX_DISCARDS=5;
const MAX_DISCARD_ACTIONS_PER_HAND=2;
const LOOKAHEAD_WEIGHT=0.65;

export function simulateBlindSurvival(input={}){
  const state=normalizeDeckState(input.deckState);
  const metrics=getDeckMetrics(state);
  const blockers=[];
  const warnings=[
    "This is a Monte Carlo estimate, not a guarantee. Results depend on the current deck snapshot and entered run state.",
    "Each simulated hand can use up to two discard actions. The planner tests discard candidates with sampled replacement draws, then chooses a scoring play.",
    "At simulation start, every modeled card outside the selected current hand is assumed to be in the draw pile. Any cards already in the in-game discard pile are not separately identified.",
    "Play selection uses a one-hand lookahead on a small set of candidate plays to estimate the value of cards kept for the next hand.",
    "Dynamic Joker growth, discard-triggered Joker effects, random consumable effects, shop actions, and unmodeled Boss Blind rules are not simulated."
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
  if(discardIds.length>=handSize&&discardIds.length)blockers.push("Keep at least one card in hand when selecting a manual discard.");

  const handsRemaining=clampInt(input.handsRemaining,1,MAX_HANDS,4);
  const requestedTrials=clampInt(input.trials,25,MAX_TRIALS,250);
  const target=Number(input.blindTarget);
  if(!Number.isFinite(target)||target<=0)blockers.push("Enter a valid next-Blind score requirement greater than zero.");

  const jokers=Array.isArray(input.jokers)?input.jokers:[];
  const catalog=Array.isArray(input.catalog)?input.catalog:[];
  const context=input.context&&typeof input.context==="object"?input.context:{};
  if(blockers.length)return blocked(blockers,warnings);

  const drawPool=state.cards.filter(card=>!unique.includes(card.instanceId));
  if(!drawPool.length)blockers.push("No cards remain in the draw pile after accounting for the current hand.");
  if(blockers.length)return blocked(blockers,warnings);

  const maxPlay=jokers.some(slot=>slot?.cardId==="joker-hat-trick")?3:5;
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
  const baseSeed=Number.isFinite(Number(input.seed))?Math.floor(Number(input.seed)):1;
  const config=makeDecisionConfig(handSize,maxPlay,discardLimit);
  const previewState={drawPile:drawPool.map(cloneCard),discardPile:[]};
  shuffle(previewState.drawPile,mulberry32(baseSeed+7919));
  const previewInput=turnInput(common,0,handsRemaining);
  const previewOptions=rankPlayOptions(currentHand,previewInput,baseSeed+97,"all");
  if(!previewOptions.complete)return blocked(previewOptions.blockers,warnings);
  const preview=chooseDiscardAction({
    hand:currentHand,state:previewState,options:previewOptions.options,
    input:previewInput,handSize,maxPlay,discardsLeft:discardLimit,
    handsLeft:handsRemaining,seed:baseSeed+104729,config
  });
  if(!preview.complete)return blocked(preview.blockers,warnings);

  const suggestion=preview.choice?.discardIds||[];
  const suggestedRanks=preview.ranks||[];
  const suggestionReason=preview.reason;
  const suggestionMatchesManual=setsEqual(suggestion,discardIds);
  const hasManual=discardIds.length>0;

  const playCount=allPlayCount(handSize,maxPlay);
  const maxPlayCount=chooseCount(handSize,Math.min(handSize,maxPlay));
  const adaptiveTurnWork=
    (config.discardActionsPerHand+1)*playCount+
    config.lookaheadCandidates*maxPlayCount+
    config.discardActionsPerHand*config.discardCandidates*config.discardRollouts*maxPlayCount;
  const noDiscardTurnWork=playCount+config.lookaheadCandidates*maxPlayCount;
  const previewWork=playCount+config.discardCandidates*config.discardRollouts*maxPlayCount;
  const strategyWork=handsRemaining*(adaptiveTurnWork+noDiscardTurnWork+(hasManual?adaptiveTurnWork:0));
  const maxSafeTrials=Math.floor((MAX_SCORE_EVALUATIONS-previewWork)/Math.max(1,strategyWork));
  if(maxSafeTrials<MIN_SAFE_TRIALS){
    blockers.push("This hand-size / remaining-hands combination exceeds the mobile simulation work limit. Reduce the current hand size or hands remaining.");
    return blocked(blockers,warnings);
  }
  const trials=Math.min(requestedTrials,maxSafeTrials);
  if(trials<requestedTrials)warnings.push("Trial count was reduced from "+requestedTrials+" to "+trials+" to keep the multi-hand search within the mobile performance budget.");

  const runArgs={currentHand,handSize,drawPool,common,target,handsRemaining,discardsRemaining:discardLimit,trials,seed:baseSeed,maxPlay,config};
  const keep=runBatch({...runArgs,policy:"no-discard",manualDiscardIds:[]});
  const suggested=runBatch({...runArgs,policy:"adaptive",manualDiscardIds:[]});
  const selected=hasManual
    ?runBatch({...runArgs,policy:"manual",manualDiscardIds:discardIds})
    :null;
  if(!keep.complete||!suggested.complete||selected&&!selected.complete){
    return blocked([...new Set([...(keep.blockers||[]),...(suggested.blockers||[]),...(selected?.blockers||[])])],warnings);
  }

  const options=[
    {key:"keep",stats:keep},
    {key:"suggested-discard",stats:suggested}
  ];
  if(selected)options.push({key:"selected-discard",stats:selected});
  const best=chooseBestStrategy(options);
  const reasons={
    keep:"The no-discard policy performed at least as well as the adaptive options in this simulation.",
    "suggested-discard":"The adaptive multi-hand planner produced the strongest estimated result.",
    "selected-discard":"Your manually selected first discard followed by adaptive decisions produced the strongest estimated result."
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
    suggestedDiscardIds:suggestion,
    suggestedDiscardRanks:suggestedRanks,
    suggestionReason,
    keep,
    suggested,
    selected,
    suggestionMatchesManual:suggestionMatchesManual&&discardIds.length>0,
    recommendation:best.key,
    recommendationReason:reasons[best.key],
    decisionModel:{
      lookaheadWeight:LOOKAHEAD_WEIGHT,
      lookaheadCandidates:config.lookaheadCandidates,
      discardCandidatesPerDecision:config.discardCandidates,
      discardRollouts:config.discardRollouts,
      maxDiscardActionsPerHand:config.discardActionsPerHand,
      estimatedScoreEvaluations:previewWork+trials*strategyWork
    },
    warnings
  };
}

function makeDecisionConfig(handSize,maxPlay,discardLimit){
  const compactHand=handSize<=9;
  return {
    lookaheadCandidates:compactHand?Math.min(maxPlay,5):handSize===10?2:1,
    discardCandidates:discardLimit===0?0:compactHand?Math.min(3,discardLimit):1,
    discardRollouts:compactHand?2:1,
    discardActionsPerHand:discardLimit===0?0:handSize<=10?2:1
  };
}

function runBatch({currentHand,handSize,drawPool,common,target,handsRemaining,discardsRemaining,trials,seed,maxPlay,config,policy,manualDiscardIds}){
  const totals=[];
  const handScores=Array.from({length:handsRemaining},()=>[]);
  const handTypes={};
  const blockers=[];
  let cleared=0,invalid=0;
  let totalDiscards=0,totalDiscardActions=0,totalHandsPlayed=0,totalCardsPlayed=0;
  for(let trial=0;trial<trials;trial++){
    const drawRng=mulberry32(seed+trial*104729+17);
    const simState={drawPile:drawPool.map(cloneCard),discardPile:[]};
    shuffle(simState.drawPile,drawRng);
    let hand=currentHand.map(cloneCard);
    let total=0,valid=true,discardsUsed=0,discardActions=0,handsPlayed=0,cardsPlayed=0;

    for(let turn=0;turn<handsRemaining&&hand.length;turn++){
      const input=turnInput(common,turn,handsRemaining);
      let turnDiscardActions=0;

      if(policy==="manual"&&turn===0&&manualDiscardIds.length){
        const applied=applyDiscard(hand,simState,manualDiscardIds,drawRng,handSize);
        if(!applied.complete){valid=false;blockers.push(...applied.blockers);break;}
        hand=applied.hand;
        discardsUsed+=manualDiscardIds.length;
        discardActions++;
        turnDiscardActions++;
      }

      let optionsResult=null;
      while(policy!=="no-discard"&&discardsUsed<discardsRemaining&&
        discardActions<discardsRemaining&&turnDiscardActions<config.discardActionsPerHand){
        optionsResult=rankPlayOptions(hand,input,seed+trial*104729+turn*15485863+turnDiscardActions*8191,"all");
        if(!optionsResult.complete){valid=false;blockers.push(...optionsResult.blockers);break;}
        const decision=chooseDiscardAction({
          hand,state:simState,options:optionsResult.options,input,handSize,maxPlay,
          discardsLeft:Math.max(0,Math.min(discardsRemaining-discardsUsed,discardsRemaining-discardActions)),
          handsLeft:handsRemaining-turn,seed:seed+trial*104729+turn*15485863+turnDiscardActions*65537,
          config
        });
        if(!decision.complete){valid=false;blockers.push(...decision.blockers);break;}
        if(!decision.choice)break;
        const applied=applyDiscard(hand,simState,decision.choice.discardIds,drawRng,handSize);
        if(!applied.complete){valid=false;blockers.push(...applied.blockers);break;}
        hand=applied.hand;
        discardsUsed+=decision.choice.discardIds.length;
        discardActions++;
        turnDiscardActions++;
      }
      if(!valid)break;

      optionsResult=rankPlayOptions(hand,input,seed+trial*104729+turn*15485863+turnDiscardActions*99991,"all");
      if(!optionsResult.complete){valid=false;blockers.push(...optionsResult.blockers);break;}
      const chosen=choosePlayWithLookahead({
        options:optionsResult.options,hand,state:simState,handSize,maxPlay,
        common,turn,handsRemaining,seed:seed+trial*104729+turn*15485863+31337,config
      });
      if(!chosen.complete){valid=false;blockers.push(...chosen.blockers);break;}

      total+=chosen.play.score;
      handScores[turn].push(chosen.play.score);
      handTypes[chosen.play.hand.type]=(handTypes[chosen.play.hand.type]||0)+1;
      const used=new Set(chosen.play.playedCards.map(card=>card.instanceId));
      cardsPlayed+=used.size;
      const played=hand.filter(card=>used.has(card.instanceId));
      simState.discardPile.push(...played);
      hand=hand.filter(card=>!used.has(card.instanceId));
      hand.push(...drawCards(simState,Math.max(0,handSize-hand.length),drawRng));
      handsPlayed++;
    }

    if(!valid){invalid++;continue;}
    totals.push(total);
    totalDiscards+=discardsUsed;
    totalDiscardActions+=discardActions;
    totalHandsPlayed+=handsPlayed;
    totalCardsPlayed+=cardsPlayed;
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
    averageDiscardsUsed:totalDiscards/trials,
    averageDiscardActions:totalDiscardActions/trials,
    averageHandsPlayed:totalHandsPlayed/trials,
    averageCardsPlayedPerHand:totalHandsPlayed?totalCardsPlayed/totalHandsPlayed:0,
    averageDiscardsRemaining:(trials*discardsRemaining-totalDiscards)/trials,
    sampleTotals:totals.slice(0,Math.min(30,totals.length))
  };
}

function chooseDiscardAction({hand,state,options,input,handSize,maxPlay,discardsLeft,handsLeft,seed,config}){
  if(!discardsLeft||!config.discardCandidates||hand.length<2){
    return {complete:true,choice:null,ranks:[],reason:"No eligible discard remains for this decision."};
  }
  const ranks=rankCardsForDiscard(hand,options);
  const maxCount=Math.min(discardsLeft,MAX_DISCARDS,hand.length-1);
  if(maxCount<1)return {complete:true,choice:null,ranks,reason:"The current hand is too small to discard safely."};
  const sizes=config.discardCandidates===1
    ?[maxCount]
    :[1,Math.ceil(maxCount/2),maxCount].filter((size,index,array)=>size<=maxCount&&array.indexOf(size)===index);
  let best=null;
  for(let candidateIndex=0;candidateIndex<sizes.length;candidateIndex++){
    const count=sizes[candidateIndex];
    const discardIds=ranks.slice(0,count).map(item=>item.id);
    let expected=0;
    for(let rollout=0;rollout<config.discardRollouts;rollout++){
      const trialState=copyPiles(state);
      const discarded=hand.filter(card=>discardIds.includes(card.instanceId));
      trialState.discardPile.push(...discarded.map(cloneCard));
      const remaining=hand.filter(card=>!discardIds.includes(card.instanceId)).map(cloneCard);
      const rng=mulberry32(seed+candidateIndex*65537+rollout*104729+count*8191);
      // Candidate evaluation samples a fresh hidden draw order; it must not peek at the trial's future deck order.
      shuffle(trialState.drawPile,rng);
      remaining.push(...drawCards(trialState,count,rng));
      const result=bestMaxPlay(remaining,input,seed+candidateIndex*65537+rollout*104729+count*8191+97);
      if(!result.complete)return {complete:false,blockers:result.blockers};
      expected+=result.score;
    }
    expected/=config.discardRollouts;
    if(!best||expected>best.expectedScore)best={discardIds,expectedScore:expected,count};
  }
  const currentScore=options[0]?.score||0;
  const scarcity=Math.min(1,Math.max(0,(handsLeft-1)/Math.max(1,discardsLeft)));
  const requiredGain=Math.max(1,Math.abs(currentScore)*(0.025+0.075*scarcity));
  if(!best||best.expectedScore<=currentScore+requiredGain){
    return {
      complete:true,choice:null,ranks,
      reason:"No tested discard cleared the improvement threshold after accounting for the remaining hand and discard budget."
    };
  }
  return {
    complete:true,
    choice:best,
    ranks,
    reason:"Discard candidates were ranked by their share of the strongest current-hand plays, then tested using sampled replacement draws."
  };
}

function rankCardsForDiscard(hand,options){
  const topCount=Math.max(1,Math.ceil(options.length*.1));
  const top=options.slice().sort((a,b)=>b.score-a.score).slice(0,topCount);
  const useCounts=new Map(hand.map(card=>[card.instanceId,0]));
  for(const option of top){
    for(const card of option.playedCards)useCounts.set(card.instanceId,(useCounts.get(card.instanceId)||0)+1);
  }
  return hand.map(card=>({
    id:card.instanceId,
    topPlayCount:useCounts.get(card.instanceId)||0,
    topPlayRate:(useCounts.get(card.instanceId)||0)/top.length
  })).sort((a,b)=>a.topPlayCount-b.topPlayCount||a.topPlayRate-b.topPlayRate);
}

function choosePlayWithLookahead({options,hand,state,handSize,maxPlay,common,turn,handsRemaining,seed,config}){
  if(handsRemaining-turn<=1||config.lookaheadCandidates<=0){
    return {complete:true,play:options[0]};
  }
  const bySize=new Map();
  for(const option of options){
    const size=option.playedCards.length;
    if(!bySize.has(size))bySize.set(size,option);
  }
  const candidates=[...bySize.values()].sort((a,b)=>b.score-a.score).slice(0,config.lookaheadCandidates);
  let best=null;
  for(let index=0;index<candidates.length;index++){
    const candidate=candidates[index];
    const nextState=copyPiles(state);
    nextState.discardPile.push(...candidate.playedCards.map(cloneCard));
    const nextHand=hand.filter(card=>!candidate.playedCards.some(played=>played.instanceId===card.instanceId)).map(cloneCard);
    const rng=mulberry32(seed+index*104729+49999);
    // Re-randomize the hidden pile for the lookahead sample instead of using the trial's future draw order.
    shuffle(nextState.drawPile,rng);
    nextHand.push(...drawCards(nextState,Math.max(0,handSize-nextHand.length),rng));
    const nextInput=turnInput(common,turn+1,handsRemaining);
    const next=bestMaxPlay(nextHand,nextInput,seed+index*104729+65537);
    if(!next.complete)return {complete:false,blockers:next.blockers};
    const value=candidate.score+LOOKAHEAD_WEIGHT*next.score;
    if(!best||value>best.value)best={play:candidate,value};
  }
  return {complete:true,play:best?.play||options[0]};
}

function rankPlayOptions(hand,input,seed,mode="all"){
  const maxPlay=input.jokers.some(slot=>slot?.cardId==="joker-hat-trick")?3:5;
  if(!hand.length)return {complete:false,blockers:["No cards are available to play."]};
  const maxSize=Math.min(maxPlay,hand.length);
  const sizes=mode==="max"?[maxSize]:Array.from({length:maxSize},(_,index)=>index+1);
  const options=[],blockers=[];
  let index=0;
  for(const size of sizes){
    for(const playedCards of combinations(hand,size)){
      const result=evaluateHand({
        ...input,
        playedCards,
        heldCards:hand.filter(card=>!playedCards.some(played=>played.instanceId===card.instanceId)),
        rng:mulberry32(seed+index*8191)
      });
      index++;
      if(!result.complete){
        blockers.push(...(result.blockers||[]));
        return {complete:false,blockers:[...new Set(blockers)].slice(0,12)};
      }
      options.push({score:result.score,hand:result.hand,playedCards});
    }
  }
  options.sort((a,b)=>b.score-a.score);
  return {complete:true,options};
}

function bestMaxPlay(hand,input,seed){
  const result=rankPlayOptions(hand,input,seed,"max");
  if(!result.complete)return result;
  return result.options[0]
    ?{complete:true,...result.options[0]}
    :{complete:false,blockers:["No valid scoring play could be selected."]};
}

function applyDiscard(hand,state,discardIds,rng,handSize){
  const selected=new Set(discardIds);
  const discarded=hand.filter(card=>selected.has(card.instanceId));
  if(!discarded.length)return {complete:false,blockers:["The selected discard contains no cards in the current hand."]};
  state.discardPile.push(...discarded.map(cloneCard));
  const remaining=hand.filter(card=>!selected.has(card.instanceId));
  remaining.push(...drawCards(state,discarded.length,rng));
  return {complete:true,hand:remaining.slice(0,handSize)};
}

function drawCards(state,count,rng){
  const drawn=[];
  while(drawn.length<count){
    if(!state.drawPile.length&&state.discardPile.length){
      state.drawPile=state.discardPile.splice(0).map(cloneCard);
      shuffle(state.drawPile,rng);
    }
    if(!state.drawPile.length)break;
    drawn.push(cloneCard(state.drawPile.pop()));
  }
  return drawn;
}

function copyPiles(state){
  return {
    drawPile:state.drawPile.map(cloneCard),
    discardPile:state.discardPile.map(cloneCard)
  };
}

function turnInput(common,turn,handsRemaining){
  const base=Number(common.context.handNumberInRound)||1;
  return {
    ...common,
    context:{
      ...common.context,
      handNumberInRound:Math.max(1,base)+turn,
      isFinalHandOfRound:Boolean(common.context.isFinalHandOfRound)||turn===handsRemaining-1
    }
  };
}

function chooseBestStrategy(options){
  const priority={keep:0,"suggested-discard":1,"selected-discard":2};
  return options.slice().sort((a,b)=>{
    const probability=b.stats.clearProbability-a.stats.clearProbability;
    if(Math.abs(probability)>0.0001)return probability;
    const score=b.stats.averageTotalScore-a.stats.averageTotalScore;
    if(Math.abs(score)>Math.max(1,Math.abs(a.stats.averageTotalScore)*0.0001))return score;
    return priority[a.key]-priority[b.key];
  })[0];
}

function allPlayCount(n,maxPlay){
  let total=0;
  for(let size=1;size<=Math.min(n,maxPlay);size++)total+=chooseCount(n,size);
  return total;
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
    for(let index=start;index<=items.length-(size-chosen.length);index++){
      chosen.push(items[index]);walk(index+1,chosen);chosen.pop();
    }
  };
  walk(0,[]);
  return result;
}
function cloneCard(card){return {...card};}
function shuffle(items,rng){
  for(let index=items.length-1;index>0;index--){
    const other=Math.floor(rng()*(index+1));
    [items[index],items[other]]=[items[other],items[index]];
  }
}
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
function mean(values){return values.length?values.reduce((sum,value)=>sum+value,0)/values.length:0;}
function quantile(sorted,q){
  if(!sorted.length)return 0;
  return sorted[Math.min(sorted.length-1,Math.max(0,Math.floor((sorted.length-1)*q)))];
}
function clampInt(value,min,max,fallback){
  const number=Number(value);
  return Number.isFinite(number)?Math.min(max,Math.max(min,Math.floor(number))):fallback;
}
function setsEqual(left,right){
  return left.length===right.length&&left.every(id=>right.includes(id));
}
function blocked(blockers,warnings){
  return {complete:false,clearProbability:null,averageTotalScore:null,blockers:[...new Set(blockers)],warnings};
}
