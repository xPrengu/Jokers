import { buildCandidatePool } from "./strategy-brain.mjs";

const $=selector=>document.querySelector(selector);
const esc=value=>String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
const BUILD_KEY="jokermtt-build-lab-v1";
const SCENARIO_KEY="jokermtt-strategy-scenario-v1";
let catalog=[];
let build={baseSlots:5,slots:[]};
let scenario=null;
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
      pool.excluded.length+' unsupported/state-only Jokers excluded; '+pool.pruned.length+' supported Jokers outside the hand-focused shortlist.</span>';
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
  if(progress.phase==="ordering"){
    $("#progressTitle").textContent="Optimizing left-to-right Joker order";
    $("#progressCount").textContent=(progress.refined||0)+" of "+(progress.totalToRefine||0)+" top lineups refined";
  }else{
    $("#progressTitle").textContent="Evaluating Joker combinations";
    $("#progressCount").textContent=fmt(progress.evaluated)+" / "+fmt(progress.total)+" evaluated · "+fmt(progress.allCombinations)+" available";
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
function renderResults(result){
  lastResults=result;
  const best=result.best||[];
  const current=result.currentBuild;
  const compare=current?'<div class="results-notes"><h3>Current saved build comparison</h3><p>Current build: <strong>'+fmt(current.score)+'</strong> score ('+fmt(current.chips)+' Chips × '+fmt(current.mult)+' Mult). Best searched lineup: <strong>'+fmt(best[0]?.score)+'</strong>. Difference: <strong>'+(best[0]?fmt(best[0].score-current.score):"—")+'</strong>.</p></div>':"";
  let html='<div class="results-header"><div><p class="eyebrow">SEARCH COMPLETE</p><h2>'+(result.status==="cancelled"?"Search stopped":"Highest-scoring lineups")+'</h2>'+
    '<p>Evaluated '+fmt(result.evaluated)+' of '+fmt(result.totalCombinations)+' possible compositions in '+(result.durationMs/1000).toFixed(1)+'s. '+
    (result.exhaustive?"All compositions in this shortlist were evaluated.":"The search stopped at its selected evaluation budget.")+
    '</p></div><span class="result-count">'+best.length+' results</span></div>';
  if(best.length){
    html+='<div class="result-grid">'+best.map((row,index)=>
      '<article class="result-card '+(index===0?"best":"")+'">'+
      '<div class="result-card-head"><div><span class="result-rank">RANK '+String(index+1).padStart(2,"0")+'</span><div class="lineup-tags">'+renderLineup(row)+'</div></div>'+
      '<div class="result-score">'+fmt(row.score)+'<small>FINAL SCORE</small></div></div>'+
      '<div class="result-stats"><div class="chips"><span>CHIPS</span><strong>'+fmt(row.chips)+'</strong></div>'+
      '<div class="mult"><span>MULT</span><strong>'+fmt(row.mult)+'</strong></div>'+
      '<div class="score"><span>HAND</span><strong>'+esc(row.hand)+'</strong></div></div>'+
      '<div class="result-actions"><small>Joker order tested · '+row.lineup.length+' slots</small><button class="btn btn-outline" type="button" data-apply-result="'+index+'">Apply to Build Lab</button></div>'+
      '<details class="result-details"><summary>Scoring trace</summary><div class="trace-list">'+renderTrace(row)+'</div>'+
      ((row.warnings||[]).length?'<div class="results-notes"><ul>'+row.warnings.slice(0,5).map(w=>'<li>'+esc(w)+'</li>').join("")+'</ul></div>':"")+
      '</details></article>'
    ).join("")+'</div>';
  }else{
    html+='<div class="empty-state">No complete candidate builds were returned. Review the scoring blockers in Scoring Simulator.</div>';
  }
  html+=compare;
  html+='<div class="results-notes"><h3>Search coverage and exclusions</h3><p>The search tested '+result.pool.testedJokers+' hand-relevant supported Jokers from '+result.pool.activeJokers+' active catalog entries. It excluded '+result.pool.excluded.length+' unsupported/state-only Jokers and shortlisted out '+result.pool.shortlistedOut.length+' supported Jokers based on single-hand performance and synergy priority.</p>'+
    '<details><summary>Show excluded cards ('+result.pool.excluded.length+')</summary><ul>'+result.pool.excluded.map(item=>'<li>'+esc(item.name)+': '+esc(item.reason)+'</li>').join("")+'</ul></details>'+
    '<details><summary>Show supported cards not shortlisted ('+result.pool.shortlistedOut.length+')</summary><ul>'+result.pool.shortlistedOut.map(item=>'<li>'+esc(item.name)+': '+esc(item.reason)+'</li>').join("")+'</ul></details>'+
    '<p>'+esc(result.orderRefinement||"")+'</p><p>'+esc(result.note)+'</p></div>';
  $("#resultsPanel").innerHTML=html;
  $("#progressWrap").hidden=false;
  $("#progressBar").style.width="100%";
  $("#progressPercent").textContent="100%";
  $("#progressTitle").textContent=result.status==="cancelled"?"Search cancelled":"Search complete";
  $("#progressCount").textContent=fmt(result.evaluated)+" lineups evaluated";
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
function startSearch(){
  if(!scenario||!catalog.length)return toast("Send a valid hand scenario from Scoring Simulator first.");
  if(worker)worker.terminate();
  const payload={
    catalog,build,scenario,
    slots:Number($("#slotCount").value||5),
    maxEvaluations:Number($("#searchBudget").value||100000),
    topCount:Number($("#resultCount").value||10),
    refineCount:24,
    chunkSize:1200
  };
  worker=new Worker("./strategy-brain-worker.mjs",{type:"module"});
  $("#startSearch").disabled=true;$("#stopSearch").disabled=false;
  $("#progressWrap").hidden=false;$("#progressBar").style.width="0%";
  $("#progressTitle").textContent="Preparing candidate pool";
  $("#progressPercent").textContent="0%";
  $("#progressCount").textContent="Ranking single-Joker contributions";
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
  try{
    const response=await fetch("./data/cards.json",{cache:"no-store"});
    if(!response.ok)throw new Error("Could not load data/cards.json.");
    catalog=await response.json();
    renderScenario();refreshCandidatePreview();
    $("#slotCount").value=String(Math.max(1,Math.min(8,Number(build.baseSlots)||5)));
    if(!scenario?.playedCards?.length)$("#resultsPanel").innerHTML='<div class="empty-results"><div class="empty-symbol">✣</div><div><h2>Enter a hand before searching</h2><p>Strategy Brain needs an actual played hand and run state to calculate damage. It cannot infer missing cards or deck contents.</p><a class="btn btn-outline" href="./scoring-simulator.html">Open Scoring Simulator</a></div></div>';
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
  });
  window.addEventListener("beforeunload",()=>worker?.terminate());
}
initialize();
