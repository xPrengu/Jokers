import {
  RUN_STORAGE_KEY,SCENARIO_STORAGE_KEY,ROUTE_SETTINGS_KEY,ROUTE_PLAN_KEY,
  buildEPlusRoutePlan,createRouteSettings,parseOptionalScore,getPlanningReserve,stageOrdinal
} from "./eplus-route-engine.mjs";
import {
  DECK_STATE_KEY,DECK_RANKS,DECK_SUITS,DECK_ENHANCEMENTS,DECK_EDITIONS,DECK_SEALS,
  createEmptyDeckState,createStandardDeckState,normalizeDeckState,getDeckMetrics,
  addDeckCard,updateDeckCard,markDeckSnapshotComplete,removeDeckCard,
  previewConsumable,exportDeckSnapshot,importDeckSnapshot
} from "./deck-evolution.mjs";
import { simulateBlindSurvival } from "./blind-survival.mjs";

const $=selector=>document.querySelector(selector);
const esc=value=>String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
const FORECAST_FIELDS=["singleHandClears","discards","twoPairHands","straightHands","propUses","astrologyUses","cardsAdded","cardsDestroyed","stoneCardsAdded","enhancedCardsAdded","futureJokerBuys","futureJokerSales","magicMaskRoundsLeft"];
let catalog=[],runState=null,scenario=null,settings=null,lastPlan=null,deckState=null,toastTimer=0;
let currentHandSelection=new Set(),discardSelection=new Set();

function toast(message){
  const node=$("#toast");node.textContent=message;node.classList.add("show");
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>node.classList.remove("show"),2600);
}
function readStorage(key){
  try{return JSON.parse(localStorage.getItem(key)||"null");}catch{return null;}
}
function formatScore(value){
  if(value===null||value===undefined||!Number.isFinite(Number(value)))return "—";
  const n=Number(value);
  if(Math.abs(n)>=1e9||n!==0&&Math.abs(n)<.001)return n.toExponential(3);
  return n.toLocaleString("en-US",{maximumFractionDigits:3});
}
function formatMoney(value){return "$"+Math.round(Number(value)||0).toLocaleString("en-US");}
function makeDefaultSettings(){
  const current=runState||{};
  const saved=readStorage(ROUTE_SETTINGS_KEY);
  const base=saved||scenario?.context||{};
  const props=current.inventory?.filter(item=>item?.type==="Prop"&&item.spent).length||0;
  return createRouteSettings({
    ...base,
    fullDeckSize:base.fullDeckSize??52,
    stoneCardsInDeck:base.stoneCardsInDeck??scenario?.context?.stoneCardsInDeck??0,
    enhancedCardsInDeck:base.enhancedCardsInDeck??scenario?.context?.enhancedCardsInDeck??0,
    cardsAddedCurrent:base.cardsAddedCurrent??scenario?.context?.cardsAddedToDeck??0,
    cardsDestroyedCurrent:base.cardsDestroyedCurrent??scenario?.context?.cardsDestroyedTotal??0,
    cardsDiscardedCurrent:base.cardsDiscardedCurrent??scenario?.context?.cardsDiscardedTotal??0,
    propsUsedCurrent:base.propsUsedCurrent??scenario?.context?.propsUsed??props,
    astrologyUsesCurrent:base.astrologyUsesCurrent??scenario?.context?.astrologyUses??0,
    jokerStates:base.jokerStates??scenario?.context?.jokerStates??{},
    forecast:base.forecast||{}
  });
}
function loadSourceData(){
  runState=readStorage(RUN_STORAGE_KEY);
  scenario=readStorage(SCENARIO_STORAGE_KEY);
  deckState=normalizeDeckState(readStorage(DECK_STATE_KEY));
  settings=makeDefaultSettings();
}
function fillInputs(){
  $("#requiredScore").value=settings.requiredScore??"";
  $("#ePlusTarget").value=settings.ePlusTarget??"";
  const deckMetrics=deckState?getDeckMetrics(deckState):null;
  const visibleSettings=deckMetrics?.complete?{
    ...settings,
    fullDeckSize:deckMetrics.fullDeckSize,
    stoneCardsInDeck:deckMetrics.stoneCardsInDeck,
    enhancedCardsInDeck:deckMetrics.enhancedCardsInDeck,
    cardsAddedCurrent:deckMetrics.cardsAddedCurrent,
    cardsDestroyedCurrent:deckMetrics.cardsDestroyedCurrent
  }:settings;
  for(const id of ["fullDeckSize","stoneCardsInDeck","enhancedCardsInDeck","cardsAddedCurrent","cardsDestroyedCurrent","cardsDiscardedCurrent","propsUsedCurrent","astrologyUsesCurrent"]){
    $("#"+id).value=visibleSettings[id]??0;
  }
  $("#jokerStates").value=JSON.stringify(settings.jokerStates||{},null,2);
  FORECAST_FIELDS.forEach(id=>$("#"+id).value=settings.forecast[id]??0);
}
function captureInputs(){
  let jokerStates={};
  const text=$("#jokerStates").value.trim();
  if(text){
    const parsed=JSON.parse(text);
    if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))throw new Error("Joker counters must be a JSON object.");
    jokerStates=parsed;
  }
  const numeric={};
  for(const id of ["fullDeckSize","stoneCardsInDeck","enhancedCardsInDeck","cardsAddedCurrent","cardsDestroyedCurrent","cardsDiscardedCurrent","propsUsedCurrent","astrologyUsesCurrent"]){
    const value=Number($("#"+id).value);
    if(!Number.isFinite(value)||value<0)throw new Error(id+" must be zero or greater.");
    numeric[id]=Math.floor(value);
  }
  const forecast={};
  FORECAST_FIELDS.forEach(id=>{
    const value=Number($("#"+id).value);
    if(!Number.isFinite(value)||value<0)throw new Error(id+" must be zero or greater.");
    forecast[id]=Math.floor(value);
  });
  const deckMetrics=deckState?getDeckMetrics(deckState):null;
  if(deckMetrics?.complete){
    numeric.fullDeckSize=deckMetrics.fullDeckSize;
    numeric.stoneCardsInDeck=deckMetrics.stoneCardsInDeck;
    numeric.enhancedCardsInDeck=deckMetrics.enhancedCardsInDeck;
    numeric.cardsAddedCurrent=deckMetrics.cardsAddedCurrent;
    numeric.cardsDestroyedCurrent=deckMetrics.cardsDestroyedCurrent;
  }
  return createRouteSettings({
    requiredScore:$("#requiredScore").value,
    ePlusTarget:$("#ePlusTarget").value,
    ...numeric,jokerStates,forecast,
    handLevels:{...(scenario?.context?.handLevels||{}),...(deckMetrics?.handLevels||{})}
  });
}
function persistSettings(){
  settings=captureInputs();
  localStorage.setItem(ROUTE_SETTINGS_KEY,JSON.stringify(settings));
  $("#saveStatus").textContent="Assumptions saved on this device.";
}
function renderRunSnapshot(){
  if(!runState){
    $("#runStatus").textContent="No run found";
    $("#runStatus").className="pill bad";
    $("#runTitle").textContent="No active run record";
    $("#runSubtitle").textContent="Open the run tracker and record your current stage, money, Jokers and shop offers first.";
    $("#runMetrics").innerHTML="";
    $("#runLineup").innerHTML='<span class="empty-small">No acquired Jokers recorded.</span>';
    $("#shopSummary").textContent="No shop data loaded.";
    return;
  }
  const stage=runState.stage||"1-1";
  const owned=(runState.owned||[]).filter(Boolean);
  const offers=(runState.shop?.jokers||[]).filter(item=>item?.cardId&&!item.purchased).length;
  const packs=(runState.shop?.packs||[]).filter(item=>item?.status!=="done").length;
  const reserve=getPlanningReserve(runState);
  const remaining=Math.max(0,36-stageOrdinal(stage));
  $("#runStatus").textContent="Run "+String(runState.runNumber||1).padStart(2,"0")+" · Live";
  $("#runStatus").className="pill";
  $("#runTitle").textContent="Run "+String(runState.runNumber||1).padStart(2,"0")+" · Stage "+stage;
  $("#runSubtitle").textContent=(runState.goal||"E+ damage")+" · "+(runState.handFocus||"Balanced")+" hand focus · "+remaining+" stages remaining";
  const metrics=[
    ["STAGE",stage],["MONEY",formatMoney(runState.money)],["JOKERS",owned.length+" / "+(runState.baseSlots||5)],["FREE SLOTS",Math.max(0,(runState.owned||[]).filter(x=>!x).length)],["RESERVE",formatMoney(reserve)]
  ];
  $("#runMetrics").innerHTML=metrics.map((item,index)=>'<div class="run-metric"><span>'+item[0]+'</span><strong class="'+(index===1?"money":"")+'">'+esc(item[1])+'</strong></div>').join("");
  $("#runLineup").innerHTML=owned.length?owned.map((slot,index)=>{
    const card=catalog.find(row=>row.id===slot.cardId);
    return '<span class="run-joker">'+(index+1)+". "+esc(card?.name||slot.cardId)+'<small>'+esc(slot.edition||"Base")+'</small></span>';
  }).join(""):'<span class="empty-small">No Jokers currently recorded.</span>';
  $("#shopSummary").textContent=offers+" unpurchased Joker offers · "+packs+" unopened/open packs · "+(runState.inventory||[]).filter(item=>!item.spent).length+" available consumables";
}
function persistDeck(){
  localStorage.setItem(DECK_STATE_KEY,JSON.stringify(deckState));
}
function deckCardLabel(card){
  const suit={Spades:"♠",Hearts:"♥",Clubs:"♣",Diamonds:"♦"}[card.suit]||"";
  return (card.rank||"No rank")+suit;
}
function renderDeck(){
  const metrics=getDeckMetrics(deckState);
  $("#deckStatus").textContent=metrics.complete?"Full snapshot · "+metrics.fullDeckSize+" cards":metrics.initialized?"Partial model · "+metrics.trackedCardCount+" tracked":"Not initialized";
  $("#deckStatus").className=metrics.initialized?"pill":"pill warn";
  $("#deckMetricSize").textContent=metrics.complete?metrics.fullDeckSize:metrics.initialized?metrics.trackedCardCount+" tracked":"—";
  $("#deckMetricStone").textContent=metrics.complete?metrics.stoneCardsInDeck:metrics.initialized?metrics.trackedStoneCards+" tracked":"—";
  $("#deckMetricEnhanced").textContent=metrics.complete?metrics.enhancedCardsInDeck:metrics.initialized?metrics.trackedEnhancedCards+" tracked":"—";
  $("#deckMetricAdded").textContent=metrics.complete?metrics.cardsAddedCurrent:"—";
  $("#deckMetricDestroyed").textContent=metrics.complete?metrics.cardsDestroyedCurrent:"—";
  if($("#deckHistoricalAdded"))$("#deckHistoricalAdded").value=metrics.complete?metrics.cardsAddedCurrent:($("#deckHistoricalAdded").value||0);
  if($("#deckHistoricalDestroyed"))$("#deckHistoricalDestroyed").value=metrics.complete?metrics.cardsDestroyedCurrent:($("#deckHistoricalDestroyed").value||0);
  const used=new Set(deckState.usedInventoryKeys||[]);
  const choices=(runState?.inventory||[]).map((item,index)=>({item,index}))
    .filter(({item,index})=>item&&!item.spent&&!used.has(String(item.cardId)+"::"+index));
  $("#deckConsumable").innerHTML='<option value="">Select an unused consumable</option>'+
    choices.map(({item,index})=>{
      const card=catalog.find(row=>row.id===item.cardId)||item;
      return '<option value="'+index+'">'+esc(card.name||item.name)+' · '+esc(item.type)+'</option>';
    }).join("");
  const list=$("#deckCardList");
  if(!deckState.initialized||!deckState.cards.length){
    list.innerHTML='<p class="empty-small">'+(deckState.initialized?"The modeled deck is empty. Add cards or import a corrected snapshot.":"No modeled deck yet. Initialize a standard deck or import your own snapshot.")+'</p>';
  }else{
    list.innerHTML=deckState.cards.map((card,index)=>{
      const tags=[];
      if(card.enhancement!=="Base")tags.push('<span class="deck-card-tag enhanced">'+esc(card.enhancement)+(card.enhancement==="Beast Tamer"?" Lv"+card.level:"")+'</span>');
      if(card.edition!=="Base")tags.push('<span class="deck-card-tag">'+esc(card.edition)+'</span>');
      if(card.seal!=="None")tags.push('<span class="deck-card-tag">'+esc(card.seal)+" Seal"+'</span>');
      if(card.faceDown)tags.push('<span class="deck-card-tag">Face down</span>');
      if(card.debuffed)tags.push('<span class="deck-card-tag">Debuffed</span>');
      const optionList=(values,current,field)=>values.map(value=>'<option value="'+esc(value)+'" '+(value===current?'selected':'')+'>'+esc(value||"None")+'</option>').join("");
      const rankOptions='<option value="">No rank</option>'+optionList(DECK_RANKS,card.rank,"rank");
      const suitOptions='<option value="">No suit</option>'+optionList(DECK_SUITS,card.suit,"suit");
      const inHand=currentHandSelection.has(card.instanceId);
      const discard=discardSelection.has(card.instanceId);
      return '<div class="deck-card-row">'+
        '<input type="checkbox" data-deck-target="'+esc(card.instanceId)+'" aria-label="Select '+esc(deckCardLabel(card))+' for consumable">'+
        '<input type="checkbox" data-current-hand="'+esc(card.instanceId)+'" '+(inHand?"checked":"")+' aria-label="Mark '+esc(deckCardLabel(card))+' in current hand">'+
        '<input type="checkbox" data-discard-target="'+esc(card.instanceId)+'" '+(discard?"checked":"")+' '+(inHand?"":"disabled")+' aria-label="Mark '+esc(deckCardLabel(card))+' for discard">'+
        '<div class="deck-card-main"><strong>'+esc(deckCardLabel(card))+'</strong><small>Card '+(index+1)+' · '+esc(card.instanceId)+'</small></div>'+
        '<div class="deck-card-tags">'+(tags.join("")||'<span class="deck-card-tag">Base</span>')+'</div>'+
        '<details class="deck-card-edit"><summary>Edit</summary><div class="deck-edit-fields">'+
          '<label>Rank<select data-deck-edit-field="rank">'+rankOptions+'</select></label>'+
          '<label>Suit<select data-deck-edit-field="suit">'+suitOptions+'</select></label>'+
          '<label>Enhancement<select data-deck-edit-field="enhancement">'+optionList(DECK_ENHANCEMENTS,card.enhancement)+'</select></label>'+
          '<label>Edition<select data-deck-edit-field="edition">'+optionList(DECK_EDITIONS,card.edition)+'</select></label>'+
          '<label>Seal<select data-deck-edit-field="seal">'+optionList(DECK_SEALS,card.seal)+'</select></label>'+
          '<label class="deck-edit-check"><input type="checkbox" data-deck-edit-field="faceDown" '+(card.faceDown?"checked":"")+'> Face down</label>'+
          '<label class="deck-edit-check"><input type="checkbox" data-deck-edit-field="debuffed" '+(card.debuffed?"checked":"")+'> Debuffed</label>'+
          '<button class="tiny-button" type="button" data-save-deck-card="'+esc(card.instanceId)+'">Save</button>'+
        '</div></details>'+
        '<button class="tiny-button" type="button" data-remove-deck-card="'+esc(card.instanceId)+'">Remove</button>'+
        '</div>';
    }).join("");
  }
  const history=$("#deckHistory");
  history.innerHTML=deckState.history.length
    ?'<div class="deck-history-list">'+[...deckState.history].reverse().map(item=>
      '<article class="deck-history-item"><strong>'+esc(item.cardName||item.action||"Deck change")+'</strong><p>'+esc((item.changes||[]).join(" · "))+'</p>'+(item.note?'<p>'+esc(item.note)+'</p>':"")+'</article>'
    ).join("")+'</div>'
    :'<p class="empty-small">No simulated or manual changes yet.</p>';
  currentHandSelection=new Set([...currentHandSelection].filter(id=>deckState.cards.some(card=>card.instanceId===id)));
  discardSelection=new Set([...discardSelection].filter(id=>currentHandSelection.has(id)));
  updateDeckTargetCount();
  updateBlindSelectionCount();
}
function updateBlindSelectionCount(){
  $("#currentHandSelectionCount").textContent=currentHandSelection.size+" / "+$("#blindCurrentHandSize").value+" current-hand cards selected";
  $("#discardSelectionCount").textContent=discardSelection.size+" discard targets selected";
}
function handleBlindCardSelection(event){
  const handBox=event.target.closest("[data-current-hand]");
  const discardBox=event.target.closest("[data-discard-target]");
  if(handBox){
    const id=handBox.dataset.currentHand;
    if(handBox.checked){
      if(currentHandSelection.size>=12){handBox.checked=false;toast("Current hand selection is limited to twelve cards.");return;}
      currentHandSelection.add(id);
    }else{
      currentHandSelection.delete(id);discardSelection.delete(id);
    }
    renderDeck();
  }else if(discardBox){
    const id=discardBox.dataset.discardTarget;
    if(discardBox.checked){
      const allowance=Number($("#blindDiscardsRemaining").value||0);
      if(discardSelection.size>=allowance){discardBox.checked=false;toast("Discard targets cannot exceed your remaining discards.");return;}
      discardSelection.add(id);
    }else discardSelection.delete(id);
    updateBlindSelectionCount();
  }
}
function blindStatsHtml(label,stats,trials){
  if(!stats)return "";
  return '<article class="blind-stat-card"><strong>'+esc(label)+'</strong>'+
    '<div class="blind-clear-rate">'+(stats.clearProbability*100).toFixed(1)+'%</div><small>Estimated Blind-clear chance · '+stats.clearedTrials+'/'+trials+' trials</small>'+
    '<div class="blind-stat-grid">'+
      '<span>Average total<strong>'+formatScore(stats.averageTotalScore)+'</strong></span>'+
      '<span>10th percentile<strong>'+formatScore(stats.p10TotalScore)+'</strong></span>'+
      '<span>Median total<strong>'+formatScore(stats.medianTotalScore)+'</strong></span>'+
      '<span>90th percentile<strong>'+formatScore(stats.p90TotalScore)+'</strong></span>'+
      '<span>Avg. discards used<strong>'+Number(stats.averageDiscardsUsed||0).toFixed(2)+'</strong></span>'+
      '<span>Avg. discard actions<strong>'+Number(stats.averageDiscardActions||0).toFixed(2)+'</strong></span>'+
      '<span>Avg. hands played<strong>'+Number(stats.averageHandsPlayed||0).toFixed(2)+'</strong></span>'+
      '<span>Cards played / hand<strong>'+Number(stats.averageCardsPlayedPerHand||0).toFixed(2)+'</strong></span>'+
    '</div>'+
    '<p class="blind-hand-averages">Average score by hand: '+stats.averageScorePerHand.map((value,index)=>"H"+(index+1)+" "+formatScore(value)).join(" · ")+'</p>'+
    '<p class="blind-hand-averages">Best-hand types: '+Object.entries(stats.handTypeCounts).sort((a,b)=>b[1]-a[1]).slice(0,5).map(([name,count])=>esc(name)+" ("+count+")").join(" · ")+'</p></article>';
}
function renderBlindResult(result){
  const target=$("#blindResults");
  if(!result.complete){
    target.innerHTML='<div class="blind-error"><strong>Simulation blocked</strong><ul>'+result.blockers.map(item=>'<li>'+esc(item)+'</li>').join("")+'</ul></div>';
    return;
  }
  const same=result.suggestionMatchesManual;
  const suggestedNames=(result.suggestedDiscardIds||[]).map(id=>{
    const card=deckState.cards.find(item=>item.instanceId===id);
    return card?deckCardLabel(card):id;
  });
  const cards=[
    blindStatsHtml("NO-DISCARD BASELINE",result.keep,result.trials),
    blindStatsHtml(same?"MODEL-GUIDED PLAN · SAME AS YOUR DISCARD":"ADAPTIVE MULTI-HAND PLAN",result.suggested,result.trials)
  ];
  if(result.selected&&!same)cards.push(blindStatsHtml("YOUR MANUAL FIRST DISCARD + ADAPTIVE PLAN",result.selected,result.trials));
  const bestStats=result.recommendation==="suggested-discard"?result.suggested:
    result.recommendation==="selected-discard"?result.selected:result.keep;
  const delta=(bestStats.clearProbability-result.keep.clearProbability)*100;
  const decision={
    keep:"Use the no-discard baseline",
    "suggested-discard":"Use the adaptive multi-hand plan",
    "selected-discard":"Use your manual first discard, then adapt"
  }[result.recommendation]||"Use the adaptive multi-hand plan";
  const suggestionText=suggestedNames.length
    ?"First-hand suggestion: "+suggestedNames.join(", ")+". "
    :"First-hand suggestion: none; retain the current hand. ";
  target.innerHTML=
    '<div class="blind-result-heading"><div><span class="eyebrow">ESTIMATED OUTCOME</span><h3>Blind target: '+formatScore(result.target)+'</h3><p>'+result.trials+' trials used'+(result.requestedTrials!==result.trials?' (requested '+result.requestedTrials+')':'')+' · '+result.handsRemaining+' hands per trial · '+result.deckSize+' cards in full deck</p></div><span class="pill">'+(result.suggested.clearProbability>=.8?"High estimate":result.suggested.clearProbability>=.4?"Uncertain":"Low estimate")+'</span></div>'+
    '<div class="blind-result-grid">'+cards.join("")+'</div>'+
    '<div class="blind-recommendation"><strong>Multi-hand decision</strong><p>'+esc(suggestionText)+esc(result.suggestionReason)+' '+esc(decision)+'. Clear-rate difference from the no-discard baseline: '+(delta>=0?"+":"")+delta.toFixed(1)+' percentage points. '+esc(result.recommendationReason)+'</p></div>'+
    '<div class="blind-warnings">'+result.warnings.map(item=>'<p>'+esc(item)+'</p>').join("")+'</div>';
}
function runBlindSimulation(){
  try{
    settings=captureInputs();
    const ids=[...currentHandSelection];
    const discardIds=[...discardSelection];
    const jokerSlots=(runState?.owned||[]).filter(Boolean).map(slot=>({
      cardId:slot.cardId,edition:slot.edition||"Base"
    }));
    const context={
      ...(scenario?.context||{}),
      roundNumber:stageOrdinal(runState?.stage||"1-1"),
      money:Number(runState?.money??scenario?.context?.money??0),
      deckSize:settings.fullDeckSize,
      stoneCardsInDeck:settings.stoneCardsInDeck,
      enhancedCardsInDeck:settings.enhancedCardsInDeck,
      cardsAddedToDeck:settings.cardsAddedCurrent,
      cardsDestroyedTotal:settings.cardsDestroyedCurrent,
      cardsDiscardedTotal:settings.cardsDiscardedCurrent,
      propsUsed:settings.propsUsedCurrent,
      astrologyUses:settings.astrologyUsesCurrent,
      jokerStates:{...(scenario?.context?.jokerStates||{}),...(settings.jokerStates||{})},
      handLevels:{...(scenario?.context?.handLevels||{}),...(settings.handLevels||{})}
    };
    const result=simulateBlindSurvival({
      deckState,currentHandIds:ids,discardIds,jokers:jokerSlots,catalog,context,
      blindTarget:$("#blindTarget").value,
      handSize:$("#blindCurrentHandSize").value,
      handsRemaining:$("#blindHandsRemaining").value,
      discardsRemaining:$("#blindDiscardsRemaining").value,
      trials:$("#blindTrials").value
    });
    renderBlindResult(result);
  }catch(error){
    $("#blindResults").innerHTML='<div class="blind-error">'+esc(error.message)+'</div>';
  }
}

function updateDeckTargetCount(){
  const count=$("#deckCardList [data-deck-target]:checked").length;
  $("#deckTargetCount").textContent=count+" selected";
}
function showDeckOperation(message,kind=""){
  const node=$("#deckOperationResult");
  node.className="deck-operation-result"+(kind?" "+kind:"");
  node.textContent=message;
}
function confirmFullDeck(){
  try{
    const historicalAdded=Number($("#deckHistoricalAdded").value);
    const historicalDestroyed=Number($("#deckHistoricalDestroyed").value);
    if(!Number.isInteger(historicalAdded)||historicalAdded<0||!Number.isInteger(historicalDestroyed)||historicalDestroyed<0)
      throw new Error("Historical card event totals must be whole numbers of zero or greater.");
    deckState=markDeckSnapshotComplete(deckState,{
      cardsAddedTotal:historicalAdded,cardsDestroyedTotal:historicalDestroyed
    });
    persistDeck();renderDeck();fillInputs();
    showDeckOperation("Confirmed all "+deckState.cards.length+" current playing cards. Historical events retained: "+historicalAdded+" added and "+historicalDestroyed+" destroyed.","success");
    if(runState)calculate();
  }catch(error){showDeckOperation(error.message,"warning");}
}
function initializeStandardDeck(){
  if(deckState.initialized&&deckState.cards.length&&!confirm("Replace the current modeled deck with a fresh standard 52-card deck? This only changes the Deck Evolution snapshot."))return;
  deckState=createStandardDeckState();
  currentHandSelection.clear();discardSelection.clear();
  persistDeck();renderDeck();fillInputs();
  showDeckOperation("Initialized a standard 52-card reference deck. Confirm it matches the live game before relying on full-deck counts.","success");
  toast("Deck snapshot initialized. Your live run was not changed.");
}
function addManualDeckCard(){
  try{
    deckState=addDeckCard(deckState,{
      rank:$("#deckCardRank").value,
      suit:$("#deckCardSuit").value,
      enhancement:$("#deckCardEnhancement").value,
      edition:$("#deckCardEdition").value,
      seal:$("#deckCardSeal").value
    });
    persistDeck();renderDeck();fillInputs();
    showDeckOperation("Added one modeled card. Route scoring now uses the updated deck metrics.","success");
  }catch(error){showDeckOperation(error.message,"warning");}
}
function simulateDeckConsumable(){
  const raw=$("#deckConsumable").value;
  if(raw==="")return showDeckOperation("Select a Prop or Ghost from your run inventory first.","warning");
  const inventoryIndex=Number(raw),item=runState?.inventory?.[inventoryIndex];
  if(!item)return showDeckOperation("That inventory item is no longer available. Refresh the run.","warning");
  const selectedIds=$("#deckCardList [data-deck-target]:checked").map(node=>node.dataset.deckTarget);
  try{
    const result=previewConsumable(item.cardId,selectedIds,deckState,{
      inventoryIndex,money:runState.money,owned:runState.owned,
      handLevels:scenario?.context?.handLevels||settings?.handLevels||{}
    });
    if(!result.supported)return showDeckOperation(result.reason,"warning");
    deckState=result.deckState;
    persistDeck();renderDeck();fillInputs();
    const outcome=[...(result.changes||[]),...(result.notes||[])].join(" ");
    showDeckOperation(item.name+": "+outcome+" This is a simulated effect; the actual run inventory and money were not changed.","success");
    if(runState)calculate();
  }catch(error){showDeckOperation(error.message,"warning");}
}
function exportDeck(){
  if(!deckState.initialized)return showDeckOperation("Initialize or import a deck before exporting.","warning");
  const blob=new Blob([exportDeckSnapshot(deckState)],{type:"application/json"});
  const url=URL.createObjectURL(blob),link=document.createElement("a");
  link.href=url;link.download="jokermtt-deck-snapshot.json";link.click();URL.revokeObjectURL(url);
  toast("Deck snapshot exported.");
}
function importDeck(event){
  const file=event.target.files?.[0];if(!file)return;
  const reader=new FileReader();
  reader.onload=()=>{
    try{
      deckState=importDeckSnapshot(String(reader.result));
      currentHandSelection.clear();discardSelection.clear();
      persistDeck();renderDeck();fillInputs();
      showDeckOperation("Imported "+deckState.cards.length+" modeled cards. Confirm the snapshot matches the live game.","success");
      if(runState)calculate();
    }catch(error){showDeckOperation("Import failed: "+error.message,"warning");}
    event.target.value="";
  };
  reader.readAsText(file);
}
function handleDeckCardActions(event){
  const remove=event.target.closest("[data-remove-deck-card]");
  if(remove){
    try{
      const countAsDestroyed=confirm("Was this card actually destroyed in the game? OK counts it as a destruction; Cancel removes it from the model as a correction only.");
      deckState=removeDeckCard(deckState,remove.dataset.removeDeckCard,{countAsDestroyed});
      persistDeck();renderDeck();fillInputs();
      showDeckOperation("Removed the card from the modeled deck and incremented the modeled destruction counter. Check that this matches the actual in-game event.","success");
      if(runState)calculate();
    }catch(error){showDeckOperation(error.message,"warning");}
  }
  const save=event.target.closest("[data-save-deck-card]");
  if(save){
    const details=save.closest(".deck-card-edit");
    const value=field=>details.querySelector('[data-deck-edit-field="'+field+'"]').value||null;
    try{
      deckState=updateDeckCard(deckState,save.dataset.saveDeckCard,{
        rank:value("rank"),suit:value("suit"),enhancement:value("enhancement"),
        edition:value("edition"),seal:value("seal")
      });
      persistDeck();renderDeck();fillInputs();
      showDeckOperation("Updated the modeled card without changing the in-game added/destroyed counters.","success");
      if(runState)calculate();
    }catch(error){showDeckOperation(error.message,"warning");}
  }
  if(event.target.matches("[data-deck-target]"))updateDeckTargetCount();
  if(event.type==="change"&&event.target.matches("[data-current-hand],[data-discard-target]"))handleBlindCardSelection(event);
}

function renderScenarioStatus(){
  const status=$("#scenarioStatus");
  if(scenario?.playedCards?.length){
    status.innerHTML='<span class="status-dot ready"></span><span>'+scenario.playedCards.length+' played cards'+(scenario.heldCards?.length?" · "+scenario.heldCards.length+" held":"")+' loaded from Scoring Simulator.</span><a href="./scoring-simulator.html">Edit scenario</a>';
  }else{
    status.innerHTML='<span class="status-dot"></span><span>No hand scenario loaded. Exact damage and blind survival will remain unavailable.</span><a href="./scoring-simulator.html">Enter a hand</a>';
  }
}
function routeActionText(action){
  if(action.type==="buy")return "Buy "+action.name+" for "+formatMoney(action.price);
  if(action.type==="milestone")return "Take "+action.name+" (free milestone Joker)";
  if(action.type==="sell")return "Sell "+action.name+" for "+formatMoney(action.value);
  return "Keep the current build and save money";
}
function badge(text,kind=""){return '<span class="route-badge '+kind+'">'+esc(text)+'</span>';}
function renderRouteCard(route,index){
  const projected=route.projectedScore===null?"BLOCKED":formatScore(route.projectedScore);
  const actions=route.actions.map(action=>'<div class="route-action">'+esc(routeActionText(action))+'</div>').join("");
  const flags=[];
  if(route.passesBlind===true)flags.push(badge("Passes next blind","good"));
  else if(route.passesBlind===false)flags.push(badge("Below next blind target","bad"));
  if(route.reachesEplus===true)flags.push(badge("Reaches E+ target","good"));
  else if(route.reachesEplus===false)flags.push(badge("Below E+ benchmark","warn"));
  flags.push(route.reserveMet?badge("Keeps cash reserve","good"):badge("Below cash reserve","warn"));
  if(route.currentStatus!=="exact")flags.push(badge("Current score blocked","bad"));
  const lineup=route.lineup.map((slot,i)=>{
    const card=catalog.find(item=>item.id===slot.cardId);
    return '<span class="lineup-card">'+(i+1)+". "+esc(card?.name||slot.cardId)+'<em>'+esc(slot.edition||"Base")+'</em></span>';
  }).join("");
  const projectedIds=(route.projectedLineup||route.lineup).map(slot=>slot.cardId+"@"+(slot.edition||"Base")).join("|");
  const currentIds=route.lineup.map(slot=>slot.cardId+"@"+(slot.edition||"Base")).join("|");
  const projectedLineupChanged=projectedIds!==currentIds;
  const projectedLineup=projectedLineupChanged
    ?'<div class="lineup-heading">PROJECTED SURVIVING LINEUP</div><div class="lineup-list">'+(route.projectedLineup||[]).map((slot,i)=>{
      const card=catalog.find(item=>item.id===slot.cardId);
      return '<span class="lineup-card">'+(i+1)+". "+esc(card?.name||slot.cardId)+'<em>'+esc(slot.edition||"Base")+'</em></span>';
    }).join("")+'</div>'
    :'';

  let risk="";
  if(route.risk.length)risk='<ul class="risk-list">'+route.risk.map(item=>'<li>'+esc(item)+'</li>').join("")+'</ul>';
  const blockers=route.currentBlockers.length?'<ul class="blockers">'+route.currentBlockers.slice(0,4).map(item=>'<li>'+esc(item)+'</li>').join("")+'</ul>':"";
  const delta=route.currentDelta===null?"—":(route.currentDelta>=0?"+":"")+formatScore(route.currentDelta);
  return '<article class="route-card '+(index===0?"best":"")+'">'+
    '<div class="route-card-head"><div><span class="route-rank">ROUTE '+String(index+1).padStart(2,"0")+'</span><div class="route-action-list">'+actions+'</div></div>'+
    '<div class="route-score">'+projected+'<span>PROJECTED FINAL-HAND SCORE</span></div></div>'+
    '<div class="route-badges">'+flags.join("")+'</div>'+
    '<div class="route-stats">'+
      '<div class="route-stat score"><span>CURRENT SCORE</span><strong>'+formatScore(route.currentScore)+'</strong></div>'+
      '<div class="route-stat"><span>CHIPS × MULT</span><strong>'+formatScore(route.chips)+' × '+formatScore(route.mult)+'</strong></div>'+
      '<div class="route-stat money"><span>MONEY AFTER ROUTE</span><strong>'+formatMoney(route.moneyAfter)+'</strong></div>'+
      '<div class="route-stat"><span>NOW SCORE DELTA</span><strong>'+delta+'</strong></div>'+
    '</div>'+
    '<div class="lineup-heading">RECOMMENDED LEFT-TO-RIGHT JOKER LINEUP</div><div class="lineup-list">'+lineup+'</div>'+
    '<p class="field-note">'+esc(route.orderRefinement||"Joker order retained from the current run.")+'</p>'+
    projectedLineup+risk+blockers+
    (route.projectedWarnings.length?'<details class="risk-list"><summary>Projected warnings</summary><ul>'+route.projectedWarnings.map(item=>'<li>'+esc(item)+'</li>').join("")+'</ul></details>':"")+
    '</article>';
}
function renderRoutes(plan){
  const panel=$("#routeResults");
  const best=plan.routes[0];
  const headline=best?(best.actions.length===1&&best.actions[0].type==="save"?"Recommended route: preserve your build":"Recommended visible-shop route"):"No feasible route found";
  const current=plan.currentScore===null?"Not calculated":formatScore(plan.currentScore);
  const target=plan.requiredScore===null?"Blind target not entered":(plan.passesBlind===true?"Current hand clears the entered blind target":"Current hand does not clear the entered blind target");
  let html='<div class="results-header"><div><p class="eyebrow">ROUTE SEARCH RESULTS</p><h2>'+esc(headline)+'</h2><p>Current hand score: '+esc(current)+' · '+esc(target)+'. Compared '+plan.routeCount+' feasible current-shop route(s).</p></div>'+
    '<div class="results-actions"><button class="btn btn-outline" id="saveRoutePlan" type="button">Save route plan</button><button class="btn btn-quiet" id="exportRoutePlan" type="button">Export JSON</button></div></div>';
  if(plan.warnings.length)html+='<ul class="risk-list">'+plan.warnings.map(item=>'<li>'+esc(item)+'</li>').join("")+'</ul>';
  if(plan.routes.length)html+='<div class="route-grid">'+plan.routes.map((route,index)=>renderRouteCard(route,index)).join("")+'</div>';
  else html+='<div class="empty-small">No feasible routes could be calculated from the recorded run. Check the money, offers and Joker slots.</div>';
  panel.innerHTML=html;
  $("#saveRoutePlan").addEventListener("click",saveRoutePlan);
  $("#exportRoutePlan").addEventListener("click",exportRoutePlan);
}
function renderScaling(plan){
  const container=$("#scalingResults");
  if(!plan.scaling.length){
    container.innerHTML='<p class="empty-small">No tracked scaling Jokers are currently in the run. Add known counters or build a scaling lineup to see a projection.</p>';
    return;
  }
  container.innerHTML='<table class="scaling-table"><thead><tr><th>JOKER</th><th>CURRENT</th><th>PROJECTED</th><th>DRIVER</th></tr></thead><tbody>'+
    plan.scaling.map(item=>'<tr class="'+(item.broken?"broken-row":"")+'"><td><strong>'+esc(item.name)+'</strong>'+(item.broken?'<br><small>Projected to break / self-destruct</small>':"")+'</td><td>'+formatScore(item.current)+'</td><td>'+(item.broken?"LOST":formatScore(item.projected))+'</td><td>'+esc(item.explanation)+'</td></tr>').join("")+
    '</tbody></table>'+
    (plan.scalingWarnings.length?'<ul class="risk-list">'+plan.scalingWarnings.map(item=>'<li>'+esc(item)+'</li>').join("")+'</ul>':"");
}
function renderMilestones(plan){
  const container=$("#milestoneTimeline");
  container.innerHTML=plan.milestones.length?plan.milestones.map(item=>
    '<div class="milestone-row '+item.status+'"><strong class="milestone-stage">'+item.stage+'</strong><div><strong>'+ (item.status==="passed"?"Milestone passed":item.status==="current"?"Current milestone draft":"Free Rare–Legendary draft")+'</strong><small>'+ (item.status==="passed"?"Already behind your current stage":item.status==="current"?"Enter all three choices and compare":item.distance+" stage(s) away")+'</small></div><span class="milestone-state">'+item.status.toUpperCase()+'</span></div>'
  ).join(""):'<p class="empty-small">No remaining milestone drafts.</p>';
}
function renderPacks(plan){
  const container=$("#packResults");
  const known=plan.packs||[],unknown=plan.unknownPacks||[],inventory=plan.inventoryAdvice||[];
  const cards=[];
  for(const item of known){
    cards.push('<article class="pack-card"><strong>'+esc(item.type)+' pack · recorded choices</strong><p>'+(item.complete?"Recommended picks from the opened pack:":"Not enough valid cards entered to complete the selection.")+'</p><ul>'+
      item.picks.map(pick=>'<li><strong>'+esc(pick.name)+'</strong> — fit '+pick.fit.score.toFixed(1)+"/10; "+esc(pick.fit.reasons.join("; "))+'</li>').join("")+
      '</ul></article>');
  }
  for(const item of unknown){
    cards.push('<article class="pack-card unknown-pack"><strong>'+esc(item.type)+' pack · '+formatMoney(item.price)+'</strong><p>Sealed pack. Its contents and pick odds are unknown.</p><p>'+esc(item.note)+'</p></article>');
  }
  if(inventory.length){
    cards.push('<div class="inventory-advice-heading">AVAILABLE CONSUMABLES · RANKED BY CURRENT FIT</div>');
    for(const item of inventory){
      cards.push('<article class="pack-card"><strong>'+esc(item.name)+' · '+esc(item.type)+' · fit '+item.score.toFixed(1)+'/10</strong>'+
        '<p>'+esc(item.description)+'</p><p><strong>Risk:</strong> '+esc(item.risk)+'</p>'+
        '<p><strong>Target:</strong> '+esc(item.targetAdvice)+'</p>'+
        '<p>'+esc(item.timing)+'</p><ul>'+item.reasons.map(reason=>'<li>'+esc(reason)+'</li>').join("")+'</ul>'+
        (item.source?'<small>'+esc(item.source)+'</small>':"")+'</article>');
    }
  }else{
    cards.push('<p class="empty-small">No unused Prop or Ghost cards are currently recorded in inventory.</p>');
  }
  container.innerHTML=cards.join("");
}
function renderModelNotes(plan){
  const notes=[
    "Future shops, reroll outcomes, pack contents, blind requirements and future income are not known until entered.",
    "Scaling forecasts assume the event counts you entered actually happen. They are not probability estimates.",
    "Projected damage replays the same entered hand at projected Joker states. It does not simulate future draws, Boss Blinds or all 36 rounds.",
    "The route planner never buys, sells, rerolls, opens packs, consumes cards or advances your game."
  ];
  if(plan.unsupported.length)notes.push("Unsupported current Jokers: "+plan.unsupported.map(item=>item.name).join(", ")+". Exact damage is withheld.");
  $("#modelNotes").innerHTML=notes.map((item,index)=>'<div class="model-note"><strong>'+["Known information","Forecast assumptions","Damage simulation boundary","Player control","Unsupported rules"][index]+'</strong><p>'+esc(item)+'</p></div>').join("");
}
function calculate(){
  try{
    if(!runState)throw new Error("No run record found. Open the main run tracker and save a current run first.");
    settings=captureInputs();
    localStorage.setItem(ROUTE_SETTINGS_KEY,JSON.stringify(settings));
    const required=parseOptionalScore(settings.requiredScore);
    const ePlus=parseOptionalScore(settings.ePlusTarget);
    lastPlan=buildEPlusRoutePlan({
      runState,catalog,scenario,settings,
      forecastInput:settings.forecast,
      requiredScore:required,ePlusTarget:ePlus,topCount:8
    });
    renderRoutes(lastPlan);renderScaling(lastPlan);renderMilestones(lastPlan);renderPacks(lastPlan);renderModelNotes(lastPlan);
    $("#saveStatus").textContent="Assumptions saved · "+new Date().toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});
  }catch(error){toast(error.message);}
}
function saveRoutePlan(){
  if(!lastPlan)return;
  const saved={...lastPlan,savedAt:new Date().toISOString(),sourceRunStorageKey:RUN_STORAGE_KEY};
  try{localStorage.setItem(ROUTE_PLAN_KEY,JSON.stringify(saved));toast("Route plan saved on this device. The run tracker was not changed.");}
  catch(error){toast("Could not save this plan: "+error.message);}
}
function exportRoutePlan(){
  if(!lastPlan)return;
  const blob=new Blob([JSON.stringify(lastPlan,null,2)],{type:"application/json"});
  const url=URL.createObjectURL(blob),link=document.createElement("a");
  link.href=url;link.download="jokermtt-eplus-route-plan.json";link.click();URL.revokeObjectURL(url);
  toast("Route plan exported.");
}
function resetForecast(){
  FORECAST_FIELDS.forEach(id=>$("#"+id).value=id==="magicMaskRoundsLeft"?6:0);
  persistSettings();toast("Future-event assumptions reset to zero.");
}
function refreshRun(){
  loadSourceData();fillInputs();renderRunSnapshot();renderScenarioStatus();renderDeck();
  if(lastPlan){$("#routeResults").innerHTML='<div class="empty-results"><span class="empty-symbol">⌖</span><div><h2>Run refreshed</h2><p>Recalculate to compare routes against the latest tracker state.</p></div></div>';lastPlan=null;}
  toast("Run and scoring scenario refreshed from local browser storage.");
}
function bind(){
  $("#simulateBlindSurvival").addEventListener("click",runBlindSimulation);
  $("#blindCurrentHandSize").addEventListener("change",updateBlindSelectionCount);
  $("#blindDiscardsRemaining").addEventListener("change",()=>{
    const limit=Number($("#blindDiscardsRemaining").value||0);
    if(discardSelection.size>limit){
      discardSelection=new Set([...discardSelection].slice(0,limit));
      renderDeck();
    }
  });
  $("#initializeDeck").addEventListener("click",initializeStandardDeck);
  $("#confirmFullDeck").addEventListener("click",confirmFullDeck);
  $("#addDeckCard").addEventListener("click",addManualDeckCard);
  $("#simulateConsumable").addEventListener("click",simulateDeckConsumable);
  $("#exportDeck").addEventListener("click",exportDeck);
  $("#importDeck").addEventListener("click",()=>$("#deckImportFile").click());
  $("#deckImportFile").addEventListener("change",importDeck);
  $("#deckCardList").addEventListener("click",handleDeckCardActions);
  $("#deckCardList").addEventListener("change",handleDeckCardActions);
  $("#deckCardEnhancement").addEventListener("change",()=>{
    const stone=$("#deckCardEnhancement").value==="Stone";
    $("#deckCardRank").disabled=stone;$("#deckCardSuit").disabled=stone;
  });
  $("#refreshRun").addEventListener("click",refreshRun);
  $("#calculateRoutes").addEventListener("click",calculate);
  $("#resetForecast").addEventListener("click",resetForecast);
  ["requiredScore","ePlusTarget","fullDeckSize","stoneCardsInDeck","enhancedCardsInDeck","cardsAddedCurrent","cardsDestroyedCurrent","cardsDiscardedCurrent","propsUsedCurrent","astrologyUsesCurrent","jokerStates",...FORECAST_FIELDS].forEach(id=>{
    $("#"+id).addEventListener("change",()=>{try{persistSettings();}catch(error){toast(error.message);}});
  });
}
async function initialize(){
  bind();
  loadSourceData();
  try{
    const response=await fetch("./data/cards.json",{cache:"no-store"});
    if(!response.ok)throw new Error("Could not load current JokerMTT card catalog.");
    catalog=await response.json();
    fillInputs();renderRunSnapshot();renderScenarioStatus();renderDeck();
    if(!runState){
      $("#routeResults").innerHTML='<div class="empty-results"><span class="empty-symbol">⌖</span><div><h2>Start from your active run</h2><p>Open the main run tracker, enter your actual stage, money, Jokers and shop offers, then return here.</p><a class="btn btn-outline" href="./index.html">Open run tracker</a></div></div>';
    }else{
      const saved=readStorage(ROUTE_PLAN_KEY);
      if(saved?.runNumber===runState.runNumber&&saved?.stage===runState.stage){
        $("#routeResults").innerHTML='<div class="empty-results"><span class="empty-symbol">⌖</span><div><h2>Previous route plan available</h2><p>Recalculate to reflect any changes to your shop or build, or use the saved JSON export from your previous plan.</p></div></div>';
      }
    }
  }catch(error){toast(error.message);}
}
initialize();
