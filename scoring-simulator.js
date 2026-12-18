import { evaluateHand } from "./scoring-engine.mjs";

const $=selector=>document.querySelector(selector);
const esc=value=>String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
const BUILD_KEY="jokermtt-build-lab-v1";
const SCENARIO_KEY="jokermtt-strategy-scenario-v1";
const RANKS=["A","K","Q","J","10","9","8","7","6","5","4","3","2"];
const SUITS=["Spades","Hearts","Clubs","Diamonds"];
const ENHANCEMENTS=["Base","Score","Mult","Lucky","Glass","Steel","Gold","Stone","Wild","Shadow","Quantum","Tump","Beast Tamer","Other"];
const EDITIONS=["Base","Foil","Holographic","Polychrome","Negative"];
const SEALS=["None","Red","Blue","Gold","Purple","Black"];
let catalog=[];
let build=null;
let toastTimer=0;
let cardCounter=0;
let latestResult=null;

function toast(message){
  const el=$("#toast");el.textContent=message;el.classList.add("show");
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove("show"),2600);
}
function options(values,selected,placeholder){
  let output=placeholder?'<option value="">'+esc(placeholder)+'</option>':"";
  output+=values.map(value=>'<option value="'+esc(value)+'" '+(value===selected?"selected":"")+'>'+esc(value)+'</option>').join("");
  return output;
}
function createCardRow(container,type,initial={}){
  const held=type==="held";
  const list=held?$("#heldCards"):$("#playedCards");
  const count=held?list.children.length: list.children.length;
  const id="sim-card-"+(++cardCounter);
  const row=document.createElement("article");
  row.className="card-row "+(held?"held":"played");
  row.dataset.cardRow=id;
  row.innerHTML=
    '<label class="field"><span>RANK</span><select data-field="rank">'+options(RANKS,initial.rank||"","Select")+'</select></label>'+
    '<label class="field"><span>SUIT</span><select data-field="suit">'+options(SUITS,initial.suit||"","Select")+'</select></label>'+
    '<label class="field"><span>ENHANCEMENT</span><select data-field="enhancement">'+options(ENHANCEMENTS,initial.enhancement||"Base")+'</select></label>'+
    '<label class="field"><span>EDITION</span><select data-field="edition">'+options(EDITIONS,initial.edition||"Base")+'</select></label>'+
    '<label class="field"><span>SEAL</span><select data-field="seal">'+options(SEALS,initial.seal||"None")+'</select></label>'+
    '<button class="remove-card" type="button" data-remove-card aria-label="Remove card">×</button>'+
    '<div class="row-meta">'+
      '<label class="inline-check"><input type="checkbox" data-field="faceDown" '+(initial.faceDown?"checked":"")+'> Face down</label>'+
      '<label class="inline-check"><input type="checkbox" data-field="debuffed" '+(initial.debuffed?"checked":"")+'> Debuffed</label>'+
      (initial.enhancement==="Beast Tamer"?'<label class="inline-check">Level <select data-field="level">'+options(["1","2"],String(initial.level||1))+'</select></label>':"")+
    '</div>';
  list.appendChild(row);
  updateCounts();
  return row;
}
function updateCounts(){
  $("#playedCount").textContent=$("#playedCards").children.length+" / 5";
  $("#heldCount").textContent=$("#heldCards").children.length+" / 8";
  $("#addPlayedCard").disabled=$("#playedCards").children.length>=5;
  $("#addHeldCard").disabled=$("#heldCards").children.length>=8;
}
function readCardRows(container){
  return [...container.children].map((row,index)=>{
    const get=name=>row.querySelector('[data-field="'+name+'"]');
    return {
      instanceId:row.dataset.cardRow||("card-"+index),
      rank:get("rank").value||null,
      suit:get("suit").value||null,
      enhancement:get("enhancement").value||"Base",
      edition:get("edition").value||"Base",
      seal:get("seal").value||"None",
      faceDown:get("faceDown").checked,
      debuffed:get("debuffed").checked,
      level:Number(get("level").value||1)
    };
  });
}
function readJSONField(selector,label){
  const value=$(selector).value.trim();
  if(!value)return {};
  try{
    const parsed=JSON.parse(value);
    if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))throw new Error("must be a JSON object");
    return parsed;
  }catch(error){throw new Error(label+" must be valid JSON: "+error.message);}
}
function readContext(){
  const handLevels=readJSONField("#handLevels","Hand levels");
  const jokerStates=readJSONField("#jokerStates","Joker state");
  return {
    handLevel:Number($("#handLevel").value||1),
    roundNumber:Number($("#roundNumber").value||1),
    handNumberInRound:Number($("#handNumber").value||1),
    money:Number($("#money").value||0),
    deckSize:Number($("#deckSize").value||52),
    stoneCardsInDeck:Number($("#stoneCount").value||0),
    enhancedCardsInDeck:Number($("#enhancedCount").value||0),
    propsUsed:Number($("#propsUsed").value||0),
    astrologyUses:Number($("#astrologyUsed").value||0),
    cardsAddedToDeck:Number($("#cardsAdded").value||0),
    cardsDestroyedTotal:Number($("#cardsDestroyed").value||0),
    cardsDiscardedTotal:Number($("#cardsDiscarded").value||0),
    handWasPlayedThisRound:$("#sameHandPlayed").checked,
    isFinalHandOfRound:$("#finalHand").checked,
    plasmaDeck:$("#plasmaDeck").checked,
    handLevels,jokerStates
  };
}
function currentJokers(){
  if(!build||!Array.isArray(build.slots))return [];
  return build.slots.filter(Boolean).map(slot=>({
    cardId:slot.cardId,edition:slot.edition||"Base"
  }));
}
function renderLineup(){
  const slots=currentJokers();
  $("#jokerCount").textContent=slots.length+" Jokers";
  if(!slots.length){
    $("#jokerLineup").innerHTML='<div class="empty-state">No saved Joker lineup. Add cards in Build Laboratory first.</div>';
    return;
  }
  $("#jokerLineup").innerHTML=slots.map((slot,index)=>{
    const card=catalog.find(item=>item.id===slot.cardId);
    return '<div class="joker-slot"><span class="position">POSITION '+(index+1)+'</span><strong>'+esc(card?card.name:slot.cardId)+'</strong><small class="edition">'+esc(slot.edition)+' edition</small><small>'+esc(card?card.rarity:"Missing catalog record")+'</small></div>';
  }).join("");
}
function formatNumber(value){
  if(!Number.isFinite(Number(value)))return "—";
  return Number(value).toLocaleString("en-US",{maximumFractionDigits:4});
}
function issueBlock(title,items,kind){
  if(!items||!items.length)return "";
  return '<div class="'+(kind==="bad"?"issue-list":"warning-list")+'"><strong>'+esc(title)+'</strong><ul>'+
    items.map(item=>'<li>'+esc(item)+'</li>').join("")+'</ul></div>';
}
function renderResults(result){
  latestResult=result;
  const container=$("#resultsPanel");
  const handLabel=result.hand?result.hand.type+" · Level "+result.hand.level:"Hand not classified";
  const scoreDisplay=result.complete?formatNumber(result.score):"WITHHELD";
  const status=result.complete?"Score calculated":"Exact score withheld";
  const statusClass=result.complete?"good":"bad";
  let html='<div class="results-head"><div><p class="eyebrow">SIMULATION RESULT</p><h2>'+esc(status)+'</h2><p>'+esc(handLabel)+'</p></div>'+
    '<div><div class="score-value">'+scoreDisplay+'</div><div class="score-caption">'+(result.complete?"Scores = Chips × Mult":"Resolve the blockers below")+'</div></div></div>'+
    '<div class="status-line '+statusClass+'"><span>'+(result.complete?"✓":"!")+'</span>'+esc(result.complete?"All selected scoring effects are supported.":"The engine refused to present a final damage number.")+'</div>'+
    '<div class="score-breakdown">'+
      '<div class="breakdown-metric chips"><span>CHIPS / SCORES</span><strong>'+formatNumber(result.chips)+'</strong></div>'+
      '<div class="breakdown-metric mult"><span>MULT</span><strong>'+formatNumber(result.mult)+'</strong></div>'+
      '<div class="breakdown-metric score"><span>'+(result.complete?"FINAL SCORE":"PARTIAL ONLY")+'</span><strong>'+(result.complete?formatNumber(result.score):"—")+'</strong></div>'+
    '</div>';
  html+=issueBlock("SCORING BLOCKERS",result.blockers,"bad");
  html+=issueBlock("ASSUMPTIONS & WARNINGS",result.warnings,"warn");
  if(result.moneyEarned)html+='<p class="field-note">Separate cash effects resolved by this hand: <strong>$'+formatNumber(result.moneyEarned)+'</strong>. Cash is not included in the hand score.</p>';
  if(result.trace&&result.trace.length){
    html+='<h3 class="trace-title">Scoring breakdown · left to right</h3><table class="trace-table"><thead><tr><th>TRIGGER</th><th>EFFECT</th><th>CHIPS</th><th>MULT</th></tr></thead><tbody>';
    html+=result.trace.map(row=>'<tr><td><strong>'+esc(row.event)+'</strong></td><td class="detail">'+esc(row.detail||"")+'</td><td>'+(row.chips!==undefined?formatNumber(row.chips):"—")+'</td><td>'+(row.mult!==undefined?formatNumber(row.mult):"—")+'</td></tr>').join("");
    html+='</tbody></table>';
  }
  if(result.randomOutcomes&&result.randomOutcomes.length){
    html+='<h3 class="trace-title">Sampled chance outcomes</h3><div class="random-grid">'+result.randomOutcomes.map(row=>
      '<span class="random-chip '+(row.success?"success":"failed")+'">'+esc(row.card)+" · "+esc(row.effect)+" · "+(row.success?"TRIGGERED":"DID NOT TRIGGER")+"</span>"
    ).join("")+'</div>';
  }
  if(result.destroyedCards&&result.destroyedCards.length){
    html+='<p class="field-note">Cards marked for destruction after scoring: '+result.destroyedCards.length+'. This destruction does not retroactively alter this hand’s score.</p>';
  }
  if(result.assumptions&&result.assumptions.length)html+=issueBlock("MODEL SCOPE",result.assumptions,"warn");
  container.innerHTML=html;
  container.scrollIntoView({behavior:"smooth",block:"start"});
}
function getSavedBuild(){
  try{
    const raw=localStorage.getItem(BUILD_KEY);
    return raw?JSON.parse(raw):null;
  }catch{return null;}
}
function setBuildState(){
  build=getSavedBuild();
  if(build&&Number.isFinite(Number(build.deckRemaining)))$("#deckSize").value=build.deckRemaining;
  if(build&&build.handFocus&&build.handFocus!=="Balanced"){
    // Hand focus is a build note; the entered cards determine the scored poker hand.
  }
  renderLineup();
}
function simulate(){
  try{
    const playedCards=readCardRows($("#playedCards"));
    const heldCards=readCardRows($("#heldCards"));
    if(!playedCards.length)return toast("Add at least one played card.");
    const result=evaluateHand({
      playedCards,heldCards,jokers:currentJokers(),catalog,
      context:readContext()
    });
    renderResults(result);
  }catch(error){toast(error.message);}
}
function resetScenario(){
  $("#playedCards").innerHTML="";
  $("#heldCards").innerHTML="";
  const defaults={
    handLevel:1,roundNumber:1,handNumber:1,money:0,deckSize:build?.deckRemaining||52,
    stoneCount:0,enhancedCount:0,propsUsed:0,astrologyUsed:0,cardsAdded:0,cardsDestroyed:0,cardsDiscarded:0
  };
  const ids={handLevel:"handLevel",roundNumber:"roundNumber",handNumber:"handNumber",money:"money",deckSize:"deckSize",stoneCount:"stoneCount",enhancedCount:"enhancedCount",propsUsed:"propsUsed",astrologyUsed:"astrologyUsed",cardsAdded:"cardsAdded",cardsDestroyed:"cardsDestroyed",cardsDiscarded:"cardsDiscarded"};
  Object.entries(defaults).forEach(([key,value])=>$("#"+ids[key]).value=value);
  ["sameHandPlayed","finalHand","plasmaDeck"].forEach(id=>$("#"+id).checked=false);
  $("#handLevels").value="";$("#jokerStates").value="";
  updateCounts();
  $("#resultsPanel").innerHTML='<div class="results-empty"><div class="result-symbol">×</div><div><h2>Ready to calculate</h2><p>Add your played cards and confirm the run state, then calculate.</p></div></div>';
}
function bindEvents(){
  $("#addPlayedCard").addEventListener("click",()=>{if($("#playedCards").children.length>=5)return;createCardRow($("#playedCards"),"played");});
  $("#addHeldCard").addEventListener("click",()=>{if($("#heldCards").children.length>=8)return;createCardRow($("#heldCards"),"held");});
  document.body.addEventListener("click",event=>{
    const remove=event.target.closest("[data-remove-card]");
    if(remove){remove.closest("[data-card-row]").remove();updateCounts();}
  });
  document.body.addEventListener("change",event=>{
    if(!event.target.matches('[data-field="enhancement"]'))return;
    const row=event.target.closest("[data-card-row]");
    const level=row?.querySelector(".level-field");
    if(level)level.hidden=event.target.value!=="Beast Tamer";
  });
  $("#simulate").addEventListener("click",simulate);
  $("#sendToBrain").addEventListener("click",()=>{
    try{
      const playedCards=readCardRows($("#playedCards"));
      const heldCards=readCardRows($("#heldCards"));
      if(!playedCards.length)return toast("Add at least one played card first.");
      const scenario={playedCards,heldCards,context:readContext(),createdAt:new Date().toISOString()};
      localStorage.setItem(SCENARIO_KEY,JSON.stringify(scenario));
      window.location.href="./strategy-brain.html";
    }catch(error){toast(error.message);}
  });
  $("#sendToRoute").addEventListener("click",()=>{
    try{
      const playedCards=readCardRows($("#playedCards"));
      const heldCards=readCardRows($("#heldCards"));
      if(!playedCards.length)return toast("Add at least one played card first.");
      const scenario={playedCards,heldCards,context:readContext(),createdAt:new Date().toISOString()};
      localStorage.setItem(SCENARIO_KEY,JSON.stringify(scenario));
      window.location.href="./eplus-route-planner.html";
    }catch(error){toast(error.message);}
  });
  $("#resetScenario").addEventListener("click",resetScenario);
}
function restoreSavedScenario(){
  let saved=null;
  try{saved=JSON.parse(localStorage.getItem(SCENARIO_KEY)||"null");}catch{return;}
  if(!saved||!Array.isArray(saved.playedCards)||!saved.playedCards.length)return;
  $("#playedCards").innerHTML="";
  $("#heldCards").innerHTML="";
  for(const card of saved.playedCards.slice(0,5))createCardRow($("#playedCards"),"played",card);
  for(const card of (saved.heldCards||[]).slice(0,8))createCardRow($("#heldCards"),"held",card);
  const context=saved.context||{};
  const fields={
    handLevel:"handLevel",roundNumber:"roundNumber",handNumberInRound:"handNumber",
    money:"money",deckSize:"deckSize",stoneCardsInDeck:"stoneCount",
    enhancedCardsInDeck:"enhancedCount",propsUsed:"propsUsed",astrologyUses:"astrologyUsed",
    cardsAddedToDeck:"cardsAdded",cardsDestroyedTotal:"cardsDestroyed",
    cardsDiscardedTotal:"cardsDiscarded"
  };
  Object.entries(fields).forEach(([key,id])=>{
    if(context[key]!==undefined&&Number.isFinite(Number(context[key])))$("#"+id).value=context[key];
  });
  $("#sameHandPlayed").checked=Boolean(context.handWasPlayedThisRound);
  $("#finalHand").checked=Boolean(context.isFinalHandOfRound);
  $("#plasmaDeck").checked=Boolean(context.plasmaDeck);
  $("#handLevels").value=JSON.stringify(context.handLevels||{},null,2);
  $("#jokerStates").value=JSON.stringify(context.jokerStates||{},null,2);
  updateCounts();
}
async function initialize(){
  try{
    const response=await fetch("./data/cards.json",{cache:"no-store"});
    if(!response.ok)throw new Error("Could not load the JokerMTT card catalog.");
    catalog=await response.json();
    setBuildState();
    restoreSavedScenario();
    bindEvents();
    updateCounts();
  }catch(error){
    $("#jokerLineup").innerHTML='<div class="empty-state">'+esc(error.message)+'</div>';
    bindEvents();
  }
}
initialize();
