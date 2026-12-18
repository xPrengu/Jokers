import {
  EDITIONS,HAND_FOCI,RANKS,SUITS,ENHANCEMENTS,SEALS,MAX_TARGETS,
  getCatalogCounts,createEmptyBuild,normalizeBuild,addJoker,removeJoker,
  setJokerEdition,moveJoker,addConsumable,removeConsumable,addDeckTarget,
  removeDeckTarget,updateBuild,searchCatalog,getBuildSummary,
  getScoringReadiness,serializeBuild,BUILD_STORAGE_KEY
} from "./build-lab-engine.mjs";

const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const suitGlyph={Spades:"♠",Hearts:"♥",Clubs:"♣",Diamonds:"♦"};
const rarityClass=v=>String(v||"").toLowerCase().replace(/[^a-z]/g,"");
const glyph=card=>{const w=String(card.name||"?").split(/\s+/);return (w.length>1?w.map(x=>x[0]).join(""):w[0].slice(0,2)).toUpperCase().slice(0,3);};
let catalog=[],build=createEmptyBuild(),selectedSlot=0,currentType="All",currentRarity="All",dragIndex=null,toastTimer=0,saveTimer=0;

function toast(message){
  const node=$("#toast");node.textContent=message;node.classList.add("show");
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>node.classList.remove("show"),2600);
}
function persist(announce=false){
  build.updatedAt=new Date().toISOString();
  try{
    localStorage.setItem(BUILD_STORAGE_KEY,JSON.stringify(build));
    $("#saveState").textContent="Saved locally · "+new Date().toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});
    if(announce)toast("Build saved on this device.");
  }catch(error){
    $("#saveState").textContent="Local save unavailable";
    toast("Browser storage is unavailable. Export the build to keep a copy.");
  }
}
function scheduleSave(){
  $("#saveState").textContent="Unsaved changes…";
  clearTimeout(saveTimer);saveTimer=setTimeout(()=>persist(false),350);
}
function loadSaved(){
  try{const raw=localStorage.getItem(BUILD_STORAGE_KEY);return raw?normalizeBuild(JSON.parse(raw)):createEmptyBuild();}
  catch{return createEmptyBuild();}
}
function cardById(id){return catalog.find(card=>card.id===id)||null;}
function fillSelect(node,values){node.innerHTML=values.map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join("");}
function renderCatalogCounts(){
  const c=getCatalogCounts(catalog),total=c.Joker+c.Prop+c.Ghost;
  $("#allCount").textContent=total;$("#jokerCount").textContent=c.Joker;
  $("#propCount").textContent=c.Prop;$("#ghostCount").textContent=c.Ghost;
  $("#visibleCount").textContent=total+" cards";
  $("#catalogStatus").innerHTML="<i></i> "+c.Joker+" ACTIVE JOKERS · "+c.Prop+" PROPS · "+c.Ghost+" GHOSTS";
}
function renderTabs(){
  $$(".filter-chip[data-type]").forEach(b=>b.classList.toggle("active",b.dataset.type===currentType));
  $$(".rarity-chip").forEach(b=>b.classList.toggle("active",b.dataset.rarity===currentRarity));
  $("#rarityFilters").hidden=currentType!=="All"&&currentType!=="Joker";
  $("#catalogInstruction").textContent=(currentType==="Prop"||currentType==="Ghost")
    ?"Add a Prop or Ghost to the planned-consumables list. Planning does not mark it as owned."
    :"Choose a Joker to place in the selected slot. Select Prop or Ghost to add it to the consumable plan.";
}
function renderCatalog(){
  const matches=searchCatalog(catalog,{query:$("#catalogSearch").value,type:currentType,rarity:currentRarity});
  $("#visibleCount").textContent=matches.length+" cards";
  if(!matches.length){$("#catalogResults").innerHTML='<div class="empty-results">No matching active cards. Try another search or filter.</div>';return;}
  $("#catalogResults").innerHTML=matches.map(card=>{
    const typeLabel=card.type==="Joker"
      ?'<span class="rarity-label '+rarityClass(card.rarity)+'">'+esc(card.rarity)+'</span>'
      :'<span class="type-label '+card.type.toLowerCase()+'">'+esc(card.type)+'</span>';
    const action=card.type==="Joker"?"Add to selected slot":"Add to plan";
    return '<article class="catalog-card" data-card-id="'+esc(card.id)+'">'+
      '<div class="catalog-art" aria-hidden="true">'+esc(glyph(card))+'</div>'+
      '<div class="catalog-details"><div class="catalog-title-row"><strong class="catalog-title">'+esc(card.name)+'</strong></div>'+
      typeLabel+'<p class="catalog-description">'+esc(card.description)+'</p>'+
      '<small class="catalog-source">'+esc(card.source||"Source not recorded")+'</small>'+
      '<div class="catalog-actions"><button class="btn btn-small btn-primary" type="button" data-add-card="'+esc(card.id)+'">'+action+'</button>'+
      '<button class="btn btn-small btn-quiet" type="button" data-detail-card="'+esc(card.id)+'">Details</button></div></div></article>';
  }).join("");
}
function renderSlots(){
  $("#jokerSlots").innerHTML=build.slots.map((slot,index)=>{
    const card=slot?cardById(slot.cardId):null,selected=index===selectedSlot;
    if(!slot)return '<button class="joker-slot slot-empty '+(selected?"selected":"")+'" type="button" data-select-slot="'+index+'" aria-label="Add Joker to slot '+(index+1)+'">'+
      '<span class="slot-top"><span>'+String(index+1).padStart(2,"0")+'</span><span>EMPTY</span></span>'+
      '<span class="slot-add">+</span><strong>ADD JOKER</strong><small>Tap to select this slot</small></button>';
    const name=card?card.name:"Card unavailable",desc=card?card.description:"This saved card ID is not in the catalog.",rarity=card?card.rarity:"Unknown";
    return '<article class="joker-slot '+(selected?"selected":"")+'" draggable="true" data-slot-card="'+index+'" data-select-slot="'+index+'">'+
      '<div class="slot-top"><span>'+String(index+1).padStart(2,"0")+' · '+esc(rarity.toUpperCase())+'</span><button class="drag-handle" type="button" title="Drag to reorder" aria-label="Drag to reorder">⠿</button></div>'+
      '<div class="slot-art">'+esc(card?glyph(card):"?")+'</div><strong class="slot-name">'+esc(name)+'</strong>'+
      '<span class="slot-rarity '+rarityClass(rarity)+'">'+esc(slot.edition)+' EDITION</span><p class="slot-effect">'+esc(desc)+'</p>'+
      '<div class="slot-controls"><select data-edition="'+index+'" aria-label="Joker edition">'+
      EDITIONS.map(e=>'<option '+(e===slot.edition?"selected":"")+'>'+esc(e)+'</option>').join("")+'</select>'+
      '<button class="move-button" type="button" data-move-left="'+index+'" aria-label="Move left" '+(index===0?"disabled":"")+'>←</button>'+
      '<button class="move-button" type="button" data-move-right="'+index+'" aria-label="Move right" '+(index===build.slots.length-1?"disabled":"")+'>→</button>'+
      '<button class="icon-button" type="button" data-remove-joker="'+index+'" aria-label="Remove Joker">×</button></div>'+
      (!card?'<span class="slot-rarity">Archived or missing catalog record</span>':"")+'</article>';
  }).join("");
  const summary=getBuildSummary(build,catalog);
  $("#slotMetric").textContent=summary.slotsUsed+" / "+build.slots.length;
  $("#slotCapacity").textContent=build.baseSlots+" BASE SLOTS";
}
function renderTargets(){
  $("#targetCount").textContent=build.deckTargets.length+" / "+MAX_TARGETS;
  $("#targetMetric").textContent=build.deckTargets.length+" / "+MAX_TARGETS;
  $("#targetList").innerHTML=build.deckTargets.length?build.deckTargets.map((t,i)=>{
    const extra=[t.enhancement!=="Base"?t.enhancement:null,t.seal!=="None"?t.seal+" Seal":null].filter(Boolean).join(" · ");
    return '<span class="target-chip"><strong>'+esc(t.rank)+(suitGlyph[t.suit]||"")+'</strong>'+
      (extra?'<span>'+esc(extra)+'</span>':"")+'<button type="button" data-remove-target="'+i+'" aria-label="Remove target">×</button></span>';
  }).join(""):'<p class="empty-note">No key cards tracked. Add ranks and suits that matter to this build.</p>';
  $("#addTarget").disabled=build.deckTargets.length>=MAX_TARGETS;
}
function renderConsumables(){
  $("#consumableMetric").textContent=build.plannedConsumables.length;
  $("#plannedConsumables").innerHTML=build.plannedConsumables.length?build.plannedConsumables.map((item,i)=>{
    const card=cardById(item.cardId),name=card?card.name:"Missing card";
    return '<div class="planned-item"><span class="planned-icon '+(item.type==="Ghost"?"ghost":"")+'">'+(item.type==="Prop"?"P":"G")+'</span>'+
      '<div><strong>'+esc(name)+'</strong><small>'+esc(item.type)+' · planned, not owned</small></div>'+
      '<button class="icon-button" type="button" data-remove-consumable="'+i+'" aria-label="Remove planned card">×</button></div>';
  }).join(""):'<p class="empty-note">No planned consumables yet.</p>';
}
function renderComposition(){
  const s=getBuildSummary(build,catalog);
  const rows=[["Jokers",s.slotsUsed],["Common",s.byRarity.Common],["Uncommon",s.byRarity.Uncommon],["Rare",s.byRarity.Rare],["Legendary",s.byRarity.Legendary],
    ["Non-base editions",s.byEdition.Foil+s.byEdition.Holographic+s.byEdition.Polychrome+s.byEdition.Negative]];
  $("#compositionSummary").innerHTML=rows.map(r=>'<div class="composition-stat"><span>'+r[0].toUpperCase()+'</span><strong>'+r[1]+'</strong></div>').join("");
}
function renderScoring(){
  const r=getScoringReadiness(build,catalog);
  $("#scoringMetric").textContent="NOT SIMULATED";
  $("#scoringMessage").textContent=r.message;
}
function renderBuild(){
  $("#buildName").value=build.name;$("#handFocus").value=build.handFocus;
  $("#deckRemaining").value=build.deckRemaining;$("#deckNotes").value=build.deckNotes;
  renderSlots();renderTargets();renderConsumables();renderComposition();renderScoring();
}
function setType(type){
  currentType=type;if(type!=="Joker")currentRarity="All";
  renderTabs();renderCatalog();
}
function detail(card){
  $("#dialogTitle").textContent=card.name;
  $("#dialogBody").innerHTML='<div class="dialog-detail"><div class="catalog-title-row"><strong>'+esc(card.name)+'</strong>'+
    '<span class="'+(card.type==="Joker"?"rarity-label "+rarityClass(card.rarity):"type-label "+card.type.toLowerCase())+'">'+esc(card.rarity||card.type)+'</span></div>'+
    '<p>'+esc(card.description)+'</p>'+(card.related?'<p><strong>Related:</strong> '+esc(card.related)+'</p>':"")+
    '<small class="dialog-source">Source: '+esc(card.source||"Not recorded")+'</small></div>';
  if(typeof $("#cardDialog").showModal==="function")$("#cardDialog").showModal();else $("#cardDialog").setAttribute("open","");
}
function addCard(id){
  const card=cardById(id);if(!card)return toast("That card is no longer in the active catalog.");
  try{
    if(card.type==="Joker"){
      const target=selectedSlot<build.slots.length?selectedSlot:null;
      build=addJoker(build,card,target);
      let next=build.slots.findIndex(slot=>!slot);
      selectedSlot=next>=0?next:Math.min(target===null?build.slots.length-1:target,build.slots.length-1);
      renderBuild();scheduleSave();toast(card.name+" added to the build.");
    }else if(card.type==="Prop"||card.type==="Ghost"){
      build=addConsumable(build,card);renderConsumables();$("#consumableMetric").textContent=build.plannedConsumables.length;scheduleSave();
      toast(card.name+" added to the plan.");
    }
  }catch(error){toast(error.message);}
}
function exportBuild(){
  const blob=new Blob([serializeBuild(build)],{type:"application/json"}),url=URL.createObjectURL(blob);
  const a=document.createElement("a");a.href=url;a.download=(build.name.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||"jokermtt-build")+".json";
  a.click();URL.revokeObjectURL(url);toast("Build JSON exported.");
}
async function importBuild(file){
  try{build=normalizeBuild(JSON.parse(await file.text()));let next=build.slots.findIndex(s=>!s);selectedSlot=next>=0?next:0;
    renderBuild();persist(true);renderCatalog();}catch(error){toast("Could not import build: "+error.message);}
}
function bindEvents(){
  $("#catalogSearch").addEventListener("input",renderCatalog);
  $("#clearSearch").addEventListener("click",()=>{$("#catalogSearch").value="";renderCatalog();});
  $$(".filter-chip[data-type]").forEach(b=>b.addEventListener("click",()=>setType(b.dataset.type)));
  $$(".rarity-chip").forEach(b=>b.addEventListener("click",()=>{currentRarity=b.dataset.rarity;renderTabs();renderCatalog();}));
  $("#catalogResults").addEventListener("click",event=>{
    const add=event.target.closest("[data-add-card]"),show=event.target.closest("[data-detail-card]");
    if(add)addCard(add.dataset.addCard);
    if(show){const card=cardById(show.dataset.detailCard);if(card)detail(card);}
  });
  $("#jokerSlots").addEventListener("click",event=>{
    const target=event.target;
    const remove=target.closest("[data-remove-joker]"),left=target.closest("[data-move-left]"),right=target.closest("[data-move-right]");
    const slot=target.closest("[data-select-slot]");
    if(remove){build=removeJoker(build,Number(remove.dataset.removeJoker));renderBuild();scheduleSave();return;}
    if(left){const i=Number(left.dataset.moveLeft);build=moveJoker(build,i,i-1);selectedSlot=i-1;renderBuild();scheduleSave();return;}
    if(right){const i=Number(right.dataset.moveRight);build=moveJoker(build,i,i+1);selectedSlot=i+1;renderBuild();scheduleSave();return;}
    if(slot){selectedSlot=Number(slot.dataset.selectSlot);renderSlots();return;}
  });
  $("#jokerSlots").addEventListener("change",event=>{
    const edition=event.target.closest("[data-edition]");if(!edition)return;
    try{build=setJokerEdition(build,Number(edition.dataset.edition),edition.value);selectedSlot=Number(edition.dataset.edition);renderBuild();scheduleSave();}
    catch(error){toast(error.message);}
  });
  $("#jokerSlots").addEventListener("dragstart",event=>{
    const card=event.target.closest("[data-slot-card]");if(!card)return;
    dragIndex=Number(card.dataset.slotCard);event.dataTransfer.effectAllowed="move";event.dataTransfer.setData("text/plain",String(dragIndex));
  });
  $("#jokerSlots").addEventListener("dragover",event=>{
    const slot=event.target.closest("[data-select-slot]");if(!slot)return;
    event.preventDefault();slot.classList.add("drag-over");
  });
  $("#jokerSlots").addEventListener("dragleave",event=>event.target.closest("[data-select-slot]")?.classList.remove("drag-over"));
  $("#jokerSlots").addEventListener("drop",event=>{
    const slot=event.target.closest("[data-select-slot]");if(!slot||dragIndex===null)return;
    event.preventDefault();const to=Number(slot.dataset.selectSlot);build=moveJoker(build,dragIndex,to);selectedSlot=to;dragIndex=null;renderBuild();scheduleSave();
  });
  $("#handFocus").addEventListener("change",e=>{build=updateBuild(build,{handFocus:e.target.value});scheduleSave();});
  $("#deckRemaining").addEventListener("change",e=>{build=updateBuild(build,{deckRemaining:e.target.value});renderBuild();scheduleSave();});
  $("#deckNotes").addEventListener("input",e=>{build=updateBuild(build,{deckNotes:e.target.value});scheduleSave();});
  $("#buildName").addEventListener("input",e=>{build=updateBuild(build,{name:e.target.value});scheduleSave();});
  $("#addTarget").addEventListener("click",()=>{
    try{build=addDeckTarget(build,{rank:$("#targetRank").value,suit:$("#targetSuit").value,enhancement:$("#targetEnhancement").value,seal:$("#targetSeal").value});renderTargets();scheduleSave();}
    catch(error){toast(error.message);}
  });
  $("#targetList").addEventListener("click",event=>{
    const b=event.target.closest("[data-remove-target]");if(b){build=removeDeckTarget(build,Number(b.dataset.removeTarget));renderTargets();scheduleSave();}
  });
  $("#plannedConsumables").addEventListener("click",event=>{
    const b=event.target.closest("[data-remove-consumable]");if(b){build=removeConsumable(build,Number(b.dataset.removeConsumable));renderConsumables();$("#consumableMetric").textContent=build.plannedConsumables.length;scheduleSave();}
  });
  $$("[data-add-type]").forEach(b=>b.addEventListener("click",()=>{setType(b.dataset.addType);$("#catalogSearch").focus();$("#catalogResults").scrollIntoView({behavior:"smooth",block:"start"});}));
  $("#saveBuild").addEventListener("click",()=>persist(true));
  $("#newBuild").addEventListener("click",()=>{
    if(!confirm("Start a new build? Export the current build first if you want to keep a separate copy."))return;
    build=createEmptyBuild();selectedSlot=0;renderBuild();persist(false);toast("New build created.");
  });
  $("#exportBuild").addEventListener("click",exportBuild);
  $("#importBuildButton").addEventListener("click",()=>$("#importBuildFile").click());
  $("#importBuildFile").addEventListener("change",e=>{const file=e.target.files&&e.target.files[0];if(file)importBuild(file);e.target.value="";});
  $("#closeDialog").addEventListener("click",()=>$("#cardDialog").close());
  $("#cardDialog").addEventListener("click",e=>{if(e.target===$("#cardDialog"))$("#cardDialog").close();});
}
async function initialize(){
  fillSelect($("#handFocus"),HAND_FOCI);fillSelect($("#targetRank"),RANKS);
  fillSelect($("#targetSuit"),SUITS);fillSelect($("#targetEnhancement"),ENHANCEMENTS);fillSelect($("#targetSeal"),SEALS);
  build=loadSaved();let next=build.slots.findIndex(s=>!s);selectedSlot=next>=0?next:0;bindEvents();
  try{
    const response=await fetch("./data/cards.json",{cache:"no-store"});
    if(!response.ok)throw new Error("Catalog request failed ("+response.status+").");
    const data=await response.json();if(!Array.isArray(data))throw new Error("Card catalog format is invalid.");
    catalog=data;renderCatalogCounts();renderTabs();renderCatalog();renderBuild();
  }catch(error){
    $("#catalogStatus").classList.add("error");$("#catalogStatus").textContent="Catalog unavailable";
    $("#catalogResults").innerHTML='<div class="empty-results">Could not load data/cards.json. Open this page through GitHub Pages or a local web server instead of file://. '+esc(error.message)+'</div>';
    renderBuild();
  }
}
initialize();
