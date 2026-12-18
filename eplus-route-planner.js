import {
  RUN_STORAGE_KEY,SCENARIO_STORAGE_KEY,ROUTE_SETTINGS_KEY,ROUTE_PLAN_KEY,
  buildEPlusRoutePlan,createRouteSettings,parseOptionalScore,getPlanningReserve,stageOrdinal
} from "./eplus-route-engine.mjs";

const $=selector=>document.querySelector(selector);
const esc=value=>String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
const FORECAST_FIELDS=["singleHandClears","discards","twoPairHands","straightHands","propUses","astrologyUses","cardsAdded","cardsDestroyed","stoneCardsAdded","enhancedCardsAdded","futureJokerBuys","futureJokerSales","magicMaskRoundsLeft"];
let catalog=[],runState=null,scenario=null,settings=null,lastPlan=null,toastTimer=0;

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
  settings=makeDefaultSettings();
}
function fillInputs(){
  $("#requiredScore").value=settings.requiredScore??"";
  $("#ePlusTarget").value=settings.ePlusTarget??"";
  for(const id of ["fullDeckSize","stoneCardsInDeck","enhancedCardsInDeck","cardsAddedCurrent","cardsDestroyedCurrent","cardsDiscardedCurrent","propsUsedCurrent","astrologyUsesCurrent"]){
    $( "#"+id ).value=settings[id]??0;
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
  return createRouteSettings({
    requiredScore:$("#requiredScore").value,
    ePlusTarget:$("#ePlusTarget").value,
    ...numeric,jokerStates,forecast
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
  loadSourceData();fillInputs();renderRunSnapshot();renderScenarioStatus();
  if(lastPlan){$("#routeResults").innerHTML='<div class="empty-results"><span class="empty-symbol">⌖</span><div><h2>Run refreshed</h2><p>Recalculate to compare routes against the latest tracker state.</p></div></div>';lastPlan=null;}
  toast("Run and scoring scenario refreshed from local browser storage.");
}
function bind(){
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
    fillInputs();renderRunSnapshot();renderScenarioStatus();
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
