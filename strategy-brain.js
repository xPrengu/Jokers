import { buildCandidatePool } from "./strategy-brain.mjs";
import { getDeckMetrics } from "./deck-evolution.mjs";

const $=selector=>document.querySelector(selector);
const esc=value=>String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
const BUILD_KEY="jokermtt-build-lab-v1";
const SCENARIO_KEY="jokermtt-strategy-scenario-v1";
const DECK_STATE_KEY="jokermtt-deck-evolution-v1";
let catalog=[];
let build={baseSlots:5,slots:[]};
let scenario=null;
let deckState=null;
let worker=null;
let lastResults=null;
let toastTimer=0;

function toast(message){
  const el=$("#toast");el.textContent=message;el.classList.add("show");
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove("show"),2800);
}
function fmt(value){
  return Number(value||0).toLocaleString("en-US",{maximumFractionDigits:2});
}
function savedValue(key){
  try{return JSON.parse(localStorage.getItem(key)||"null");}catch{return null;}
}
function renderDeckSearchStatus(){
  const metrics=getDeckMetrics(deckState);
  const checkbox=$("#searchDeckCards");
  if(metrics.complete){
    checkbox.disabled=false;
    checkbox.checked=true;
    $("#deckSearchStatus").textContent="Confirmed deck available · "+metrics.fullDeckSize+" tracked cards · sampled card states are preserved.";
  }else{
    checkbox.disabled=true;
    checkbox.checked=false;
    $("#deckSearchStatus").textContent="No confirmed full deck snapshot. Search will use only the entered Scoring Simulator hand.";
  }
}
function renderScenario(){
  const played=scenario?.playedCards||[],held=scenario?.heldCards||[];
  if(!scenario||!played.length){
    $("#scenarioStatus").textContent="No hand saved";
    $("#scenarioStatus").className="pill warn";
    $("#scenarioSummary").innerHTML='<div class="empty-state">No scoring hand has been sent to the Brain. Enter the exact played and held cards in Scoring Simulator first.</div>';
    $("#runContextSummary").textContent="No run context loaded.";
    $("#startSearch").disabled=true;
    return;
  }
  $("#scenarioStatus").textContent="Scenario ready";
  $("#scenarioStatus").className="pill";
  const chips=played.map(card=>({
    label:(card.rank||"?")+({Spades:"♠",Hearts:"♥",Clubs:"♣",Diamonds:"♦"}[card.suit]||""),
    caption:[card.enhancement!=="Base"?card.enhancement:null,card.edition!=="Base"?card.edition:null,card.seal!=="None"?card.seal+" Seal":null].filter(Boolean).join(" · ")||"Played"
  })).concat(held.map(card=>({
    label:(card.rank||"?")+({Spades:"♠",Hearts:"♥",Clubs:"♣",Diamonds:"♦"}[card.suit]||""),
    caption:[card.enhancement!=="Base"?card.enhancement:null,card.edition!=="Base"?card.edition:null,card.seal!=="None"?card.seal+" Seal":null].filter(Boolean).join(" · ")||"Held"
  })));
  $("#scenarioSummary").innerHTML=chips.map((card,index)=>{
    const isHeld=index>=played.length;
    return '<div class="scenario-card '+(isHeld?"held":"")+'"><strong>'+esc(card.label)+'</strong><small>'+esc(card.caption)+'</small></div>';
  }).join("");
  const c=scenario.context||{};
  $("#runContextSummary").textContent=
    "Hand level "+(c.handLevel||1)+" · Round "+(c.roundNumber||1)+" · $"+fmt(c.money)+
    " · Deck "+(c.deckSize||52)+" · Props "+(c.propsUsed||0)+" · Astrology "+(c.astrologyUses||0)+
    (c.isFinalHandOfRound?" · Final hand":"");
  $("#startSearch").disabled=false;
}
function refreshCandidatePreview(){
  if(!scenario||!catalog.length)return;
  try{
    const pool=buildCandidatePool({catalog,build,scenario});
    $("#candidateSummary").innerHTML=
      '<span class="candidate-dot"></span><span><strong>'+pool.candidates.length+' candidate Jokers</strong> shortlisted from '+
      pool.activeCount+' active Jokers ('+pool.supportedCount+' currently supported by the scoring engine). '+
      pool.excluded.length+' unsupported/state-only Jokers excluded; '+pool.pruned.length+' supported Jokers outside this reference-hand shortlist. Full-deck search reranks against sampled card configurations.</span>';
  }catch(error){
    $("#candidateSummary").innerHTML='<span class="candidate-dot"></span><span>'+esc(error.message)+'</span>';
    $("#startSearch").disabled=true;
  }
}
function setProgress(progress){
  $("#progressWrap").hidden=false;
  const percent=Math.max(0,Math.min(100,Number(progress.percent)||0));
  $("#progressBar").style.width=percent+"%";
  $("#progressPercent").textContent=percent+"%";
  if(progress.phase==="refinement"){
    $("#progressTitle").textContent="Optimizing Joker editions and order";
    $("#progressCount").textContent=(progress.refined||0)+" of "+(progress.totalToRefine||0)+" finalist builds refined · "+fmt(progress.scoreEvaluations||0)+" scoring evaluations";
  }else{
    $("#progressTitle").textContent="Evaluating Joker build combinations";
    $("#progressCount").textContent=fmt(progress.evaluated)+" / "+fmt(progress.total)+" compositions · "+fmt(progress.allCombinations)+" available";
  }
  $("#progressTime").textContent=(Math.max(0,progress.elapsedMs||0)/1000).toFixed(1)+"s";
}
function renderLineup(result){
  return result.lineup.map((slot,index)=>
    '<span class="joker-tag">'+String(index+1)+". "+esc(slot.name)+'<span class="edition">'+esc(slot.edition)+'</span></span>'
  ).join("");
}
function renderTrace(result){
  const rows=(result.trace||[]).slice(0,32);
  return rows.map(row=>
    '<div class="trace-item"><div><strong>'+esc(row.event)+'</strong><span>'+esc(row.detail||"")+'</span></div>'+
    '<b>'+(row.chips!==undefined?"C "+fmt(row.chips):"")+(row.mult!==undefined?" · M "+fmt(row.mult):"")+'</b></div>'
  ).join("")||'<p>No trace details were returned.</p>';
}
function cardLabel(card){
  const suits={Spades:"♠",Hearts:"♥",Clubs:"♣",Diamonds:"♦"};
  return (card.rank||"Stone")+(suits[card.suit]||"");
}
function renderCardConfiguration(config){
  if(!config)return '<p class="card-config-note">No separate card configuration was returned.</p>';
  const cards=config.playedCards||[];
  const held=config.heldCards||[];
  const chips=cards.map(card=>
    '<span class="card-config-chip"><strong>'+esc(cardLabel(card))+'</strong><small>'+
    esc([card.enhancement!=="Base"?card.enhancement:null,card.edition!=="Base"?card.edition:null,card.seal!=="None"?card.seal+" Seal":null,card.debuffed?"Debuffed":null,card.faceDown?"Face down":null].filter(Boolean).join(" · ")||"Base card")+
    '</small></span>'
  ).join("");
  const heldHtml=held.length
    ?'<p class="card-config-note">Held: '+held.map(card=>esc(cardLabel(card))).join(", ")+'</p>'
    :"";
  return '<div class="card-configuration"><div class="card-config-heading"><strong>'+esc(config.label||"Card configuration")+'</strong><span>'+esc(config.source==="deck-sample"?"Sampled from deck":"Entered hand")+'</span></div><div class="card-config-list">'+(chips||'<span class="card-config-note">No played cards</span>')+'</div>'+heldHtml+'</div>';
}
function renderResults(result){
  lastResults=result;
  const best=result.best||[];
  const current=result.currentBuild;
  const compare=current?'<div class="results-notes"><h3>Current saved build comparison</h3><p>Current build peak score: <strong>'+fmt(current.score)+'</strong>. Best searched peak score: <strong>'+fmt(best[0]?.score)+'</strong>. Difference: <strong>'+(best[0]?fmt(best[0].score-current.score):"—")+'</strong>.</p></div>':"";
  const cardSearch=result.cardSearch||{};
  let html='<div class="results-header"><div><p class="eyebrow">SEARCH COMPLETE</p><h2>'+(result.status==="cancelled"?"Search stopped":"Highest-scoring build and card configurations")+'</h2>'+
    '<p>Evaluated '+fmt(result.evaluated)+' Joker compositions and '+fmt(result.scoreEvaluations||0)+' scoring scenarios in '+(result.durationMs/1000).toFixed(1)+'s. '+
    (result.exhaustive?"All compositions in the shortlisted Joker pool were evaluated.":"The search stopped at its evaluation budget.")+
    '</p></div><span class="result-count">'+best.length+' results</span></div>';
  if(best.length){
    html+='<div class="result-grid">'+best.map((row,index)=>
      '<article class="result-card '+(index===0?"best":"")+'">'+
      '<div class="result-card-head"><div><span class="result-rank">RANK '+String(index+1).padStart(2,"0")+'</span><div class="lineup-tags">'+renderLineup(row)+'</div></div>'+
      '<div class="result-score">'+fmt(row.score)+'<small>PEAK HAND SCORE</small></div></div>'+
      '<div class="result-stats"><div class="chips"><span>CHIPS</span><strong>'+fmt(row.chips)+'</strong></div>'+
      '<div class="mult"><span>MULT</span><strong>'+fmt(row.mult)+'</strong></div>'+
      '<div class="score"><span>HAND</span><strong>'+esc(row.hand)+'</strong></div></div>'+
      renderCardConfiguration(row.cardConfiguration)+
      '<div class="result-actions"><button class="btn btn-outline" type="button" data-apply-result="'+index+'">Apply Joker build</button><button class="btn btn-quiet" type="button" data-apply-hand="'+index+'">Use card hand</button></div>'+
      '<details class="result-details"><summary>Scoring trace</summary><div class="trace-list">'+renderTrace(row)+'</div>'+
      ((row.warnings||[]).length?'<div class="results-notes"><ul>'+row.warnings.slice(0,5).map(w=>'<li>'+esc(w)+'</li>').join("")+'</ul></div>':"")+
      '</details></article>'
    ).join("")+'</div>';
  }else{
    html+='<div class="empty-state">No complete candidate builds were returned. Review scoring blockers and the supported Joker list.</div>';
  }
  html+=compare;
  html+='<div class="results-notes"><h3>Search coverage</h3><p>Tested '+result.pool.testedJokers+' supported Jokers from '+result.pool.activeJokers+' active catalog entries. Excluded '+result.pool.excluded.length+' unsupported/state-only Jokers and shortlisted out '+result.pool.shortlistedOut.length+'.</p>'+
    '<p>Card search: '+(cardSearch.usedFullDeck?"confirmed deck of "+fmt(cardSearch.deckSize)+" cards":"entered hand only")+' · '+fmt(cardSearch.scenarioCount||1)+' scored configurations · '+fmt(cardSearch.sampledCombinations||0)+' sampled combinations · '+fmt(cardSearch.validCombinations||0)+' valid samples.</p>'+
    (cardSearch.representedHandTypes?.length?'<p>Represented hand types: '+cardSearch.representedHandTypes.map(esc).join(", ")+'.</p>':"")+
    '<details><summary>Show excluded Jokers ('+result.pool.excluded.length+')</summary><ul>'+result.pool.excluded.map(item=>'<li>'+esc(item.name)+': '+esc(item.reason)+'</li>').join("")+'</ul></details>'+
    '<details><summary>Show supported Jokers not shortlisted ('+result.pool.shortlistedOut.length+')</summary><ul>'+result.pool.shortlistedOut.map(item=>'<li>'+esc(item.name)+': '+esc(item.reason)+'</li>').join("")+'</ul></details>'+
    '<p>'+esc(result.orderRefinement||"")+'</p><p>'+esc(cardSearch.note||"")+'</p><p>'+esc(result.note)+'</p></div>';
  $("#resultsPanel").innerHTML=html;
  $("#progressWrap").hidden=false;
  $("#progressBar").style.width="100%";
  $("#progressPercent").textContent="100%";
  $("#progressTitle").textContent=result.status==="cancelled"?"Search cancelled":"Search complete";
  $("#progressCount").textContent=fmt(result.scoreEvaluations||0)+" scoring evaluations";
  $("#progressTime").textContent=(result.durationMs/1000).toFixed(1)+"s";
}
function applyResult(index){
  const row=lastResults?.best?.[index];
  if(!row)return;
  const next={...build};
  const capacity=Math.max(Number(build.baseSlots)||5,row.lineup.length);
  next.slots=Array.from({length:capacity},(_,i)=>row.lineup[i]?({
    cardId:row.lineup[i].cardId,edition:row.lineup[i].edition||"Base"
  }):null);
  next.updatedAt=new Date().toISOString();
  try{
    localStorage.setItem(BUILD_KEY,JSON.stringify(next));
    build=next;
    toast("Lineup saved to Build Laboratory. Your deck targets and notes were preserved.");
  }catch(error){toast("Could not save the lineup: "+error.message);}
}

function applyCardConfiguration(index){
  const row=lastResults?.best?.[index];
  const config=row?.cardConfiguration;
  if(!config?.playedCards?.length)return toast("No card configuration is available for this result.");
  const nextScenario={
    playedCards:config.playedCards.map(card=>({...card})),
    heldCards:(config.heldCards||[]).map(card=>({...card})),
    context:scenario?.context||{},
    createdAt:new Date().toISOString(),
    source:"Strategy Brain peak-build optimizer"
  };
  try{
    localStorage.setItem(SCENARIO_KEY,JSON.stringify(nextScenario));
    window.location.href="./scoring-simulator.html";
  }catch(error){toast("Could not apply the card configuration: "+error.message);}
}

function startSearch(){
  if(!scenario||!catalog.length)return toast("Send a valid reference hand from Scoring Simulator first.");
  if(worker)worker.terminate();
  const useDeck=Boolean($("#searchDeckCards").checked&&getDeckMetrics(deckState).complete);
  const payload={
    catalog,build,scenario,
    deckState:useDeck?deckState:null,
    cardSearch:useDeck,
    maxCardScenarios:Number($("#cardScenarioCount").value||12),
    slots:Number($("#slotCount").value||5),
    maxEvaluations:Number($("#searchBudget").value||100000),
    topCount:Number($("#resultCount").value||10),
    refineCount:18,
    chunkSize:600
  };
  worker=new Worker("./strategy-brain-worker.mjs",{type:"module"});
  $("#startSearch").disabled=true;$("#stopSearch").disabled=false;
  $("#progressWrap").hidden=false;$("#progressBar").style.width="0%";
  $("#progressTitle").textContent="Preparing card and Joker candidate pools";
  $("#progressPercent").textContent="0%";
  $("#progressCount").textContent=useDeck?"Sampling card configurations from the confirmed deck":"Preparing the entered-hand search";
  $("#progressTime").textContent="0s";
  worker.onmessage=event=>{
    const message=event.data||{};
    if(message.type==="progress")setProgress(message.progress);
    if(message.type==="complete"){
      renderResults(message.result);
      $("#stopSearch").disabled=true;$("#startSearch").disabled=false;
      worker.terminate();worker=null;
    }
    if(message.type==="error"){
      toast(message.message);
      $("#progressTitle").textContent="Search stopped";
      $("#progressCount").textContent=message.message;
      $("#stopSearch").disabled=true;$("#startSearch").disabled=false;
      worker.terminate();worker=null;
    }
  };
  worker.onerror=event=>{
    toast("Search worker failed: "+(event.message||"unknown error"));
    $("#stopSearch").disabled=true;$("#startSearch").disabled=false;
    worker?.terminate();worker=null;
  };
  worker.postMessage({type:"start",payload});
}
function stopSearch(){
  if(!worker)return;
  worker.postMessage({type:"cancel"});
  $("#stopSearch").disabled=true;
  $("#progressTitle").textContent="Stopping after current calculation batch…";
}
async function initialize(){
  build=savedValue(BUILD_KEY)||{baseSlots:5,slots:[]};
  scenario=savedValue(SCENARIO_KEY);
  deckState=savedValue(DECK_STATE_KEY);
  renderDeckSearchStatus();
  try{
    const response=await fetch("./data/cards.json",{cache:"no-store"});
    if(!response.ok)throw new Error("Could not load data/cards.json.");
    catalog=await response.json();
    renderScenario();refreshCandidatePreview();
    $("#slotCount").value=String(Math.max(1,Math.min(8,Number(build.baseSlots)||5)));
    if(!scenario?.playedCards?.length)$("#resultsPanel").innerHTML='<div class="empty-results"><div class="empty-symbol">✣</div><div><h2>Enter a reference hand before searching</h2><p>Strategy Brain needs a scored reference hand and run state. With a confirmed deck snapshot it can then search alternative card configurations.</p><a class="btn btn-outline" href="./scoring-simulator.html">Open Scoring Simulator</a></div></div>';
  }catch(error){
    $("#scenarioStatus").textContent="Setup failed";$("#scenarioStatus").className="pill bad";
    $("#scenarioSummary").textContent=error.message;
    $("#startSearch").disabled=true;
  }
  $("#startSearch").addEventListener("click",startSearch);
  $("#stopSearch").addEventListener("click",stopSearch);
  $("#resultsPanel").addEventListener("click",event=>{
    const button=event.target.closest("[data-apply-result]");
    if(button)applyResult(Number(button.dataset.applyResult));
    const handButton=event.target.closest("[data-apply-hand]");
    if(handButton)applyCardConfiguration(Number(handButton.dataset.applyHand));
  });
  $("#searchDeckCards").addEventListener("change",()=>{
    if($("#searchDeckCards").checked&&!getDeckMetrics(deckState).complete){
      $("#searchDeckCards").checked=false;
      toast("A confirmed Deck Evolution snapshot is required for full-deck card search.");
    }
  });
  window.addEventListener("beforeunload",()=>worker?.terminate());
}
initialize();
