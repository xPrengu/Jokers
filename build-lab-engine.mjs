export const BUILD_STORAGE_KEY = "jokermtt-build-lab-v1";
export const EDITIONS = ["Base", "Foil", "Holographic", "Polychrome", "Negative"];
export const HAND_FOCI = ["Balanced","High Card","Pair","Two Pair","Three of a Kind","Straight","Flush","Full House","Four of a Kind","Straight Flush","Face Cards","Hearts","Diamonds","Clubs","Spades"];
export const RANKS = ["A","K","Q","J","10","9","8","7","6","5","4","3","2"];
export const SUITS = ["Spades","Hearts","Clubs","Diamonds"];
export const ENHANCEMENTS = ["Base","Score","Mult","Lucky","Glass","Steel","Gold","Stone","Wild","Shadow","Quantum","Tump","Beast Tamer","Other"];
export const SEALS = ["None","Red","Blue","Gold","Purple","Black"];
export const MAX_SLOTS = 12, MAX_TARGETS = 20, MAX_CONSUMABLES = 12;

export function createEmptyBuild(name = "Untitled Build") {
  return {schemaVersion:1,name:String(name).trim()||"Untitled Build",baseSlots:5,
    slots:Array.from({length:5},()=>null),handFocus:"Balanced",deckRemaining:52,
    deckNotes:"",deckTargets:[],plannedConsumables:[],updatedAt:new Date().toISOString()};
}
export function getCurrentCatalog(cards) {
  return Array.isArray(cards) ? cards.filter(card=>card && card.status!=="retired") : [];
}
export function getCatalogCounts(cards) {
  const current=getCurrentCatalog(cards);
  return current.reduce((o,c)=>{o[c.type]=(o[c.type]||0)+1;if(c.type==="Joker")o[c.rarity]=(o[c.rarity]||0)+1;return o;},
    {Joker:0,Prop:0,Ghost:0,Common:0,Uncommon:0,Rare:0,Legendary:0});
}
export function normalizeBuild(input) {
  const fallback=createEmptyBuild();
  if(!input || typeof input!=="object") return fallback;
  const baseSlots=clampInt(input.baseSlots,1,MAX_SLOTS,5);
  const slots=Array.isArray(input.slots)?input.slots.slice(0,MAX_SLOTS):[];
  while(slots.length<baseSlots)slots.push(null);
  return {
    schemaVersion:1,name:String(input.name||fallback.name).trim().slice(0,60)||fallback.name,
    baseSlots,slots:slots.map(s=>!s||typeof s.cardId!=="string"?null:{cardId:s.cardId,edition:EDITIONS.includes(s.edition)?s.edition:"Base"}),
    handFocus:HAND_FOCI.includes(input.handFocus)?input.handFocus:"Balanced",
    deckRemaining:clampInt(input.deckRemaining,1,208,52),deckNotes:String(input.deckNotes||"").slice(0,300),
    deckTargets:Array.isArray(input.deckTargets)?input.deckTargets.slice(0,MAX_TARGETS).filter(validTarget).map(t=>({
      rank:t.rank,suit:t.suit,enhancement:ENHANCEMENTS.includes(t.enhancement)?t.enhancement:"Base",seal:SEALS.includes(t.seal)?t.seal:"None"})) : [],
    plannedConsumables:Array.isArray(input.plannedConsumables)?input.plannedConsumables.slice(0,MAX_CONSUMABLES)
      .filter(i=>i&&typeof i.cardId==="string"&&["Prop","Ghost"].includes(i.type)).map(i=>({cardId:i.cardId,type:i.type})) : [],
    updatedAt:typeof input.updatedAt==="string"?input.updatedAt:new Date().toISOString()
  };
}
export function addJoker(input,card,targetIndex=null) {
  if(!card||card.type!=="Joker"||card.status==="retired")throw new Error("Choose a current Joker from the catalog.");
  const build=normalizeBuild(input);
  let index=Number.isInteger(targetIndex)?targetIndex:build.slots.findIndex(s=>!s);
  if(index<0)index=build.slots.length;
  if(index>=MAX_SLOTS)throw new Error("Maximum Joker slot count reached.");
  while(build.slots.length<=index)build.slots.push(null);
  build.slots[index]={cardId:card.id,edition:"Base"};
  return touch(build);
}
export function removeJoker(input,index) {
  const build=normalizeBuild(input);
  if(Number.isInteger(index)&&index>=0&&index<build.slots.length)build.slots[index]=null;
  return touch(build);
}
export function setJokerEdition(input,index,edition) {
  if(!EDITIONS.includes(edition))throw new Error("Unknown Joker edition.");
  const build=normalizeBuild(input),slot=build.slots[index];
  if(!slot)throw new Error("Select an occupied Joker slot first.");
  slot.edition=edition;return touch(build);
}
export function moveJoker(input,from,to) {
  const build=normalizeBuild(input);
  if(![from,to].every(Number.isInteger)||from<0||to<0||from>=build.slots.length||to>=build.slots.length||from===to)return build;
  const moved=build.slots.splice(from,1)[0];build.slots.splice(to,0,moved);return touch(build);
}
export function addConsumable(input,card) {
  if(!card||!["Prop","Ghost"].includes(card.type)||card.status==="retired")throw new Error("Only current Prop and Ghost cards can be planned here.");
  const build=normalizeBuild(input);
  if(build.plannedConsumables.some(i=>i.cardId===card.id))throw new Error("That consumable is already in the plan.");
  if(build.plannedConsumables.length>=MAX_CONSUMABLES)throw new Error("Consumable plan is full.");
  build.plannedConsumables.push({cardId:card.id,type:card.type});return touch(build);
}
export function removeConsumable(input,index) {
  const build=normalizeBuild(input);
  if(Number.isInteger(index)&&index>=0&&index<build.plannedConsumables.length)build.plannedConsumables.splice(index,1);
  return touch(build);
}
export function addDeckTarget(input,target) {
  if(!validTarget(target))throw new Error("Choose a valid rank and suit.");
  const build=normalizeBuild(input);
  if(build.deckTargets.length>=MAX_TARGETS)throw new Error("The deck target list is full.");
  build.deckTargets.push({rank:target.rank,suit:target.suit,
    enhancement:ENHANCEMENTS.includes(target.enhancement)?target.enhancement:"Base",
    seal:SEALS.includes(target.seal)?target.seal:"None"});
  return touch(build);
}
export function removeDeckTarget(input,index) {
  const build=normalizeBuild(input);
  if(Number.isInteger(index)&&index>=0&&index<build.deckTargets.length)build.deckTargets.splice(index,1);
  return touch(build);
}
export function updateBuild(input,patch) {return touch(normalizeBuild({...normalizeBuild(input),...patch}));}
export function searchCatalog(cards,{query="",type="All",rarity="All"}={}) {
  const q=String(query).trim().toLowerCase();
  return getCurrentCatalog(cards).filter(card=>{
    const typeOk=type==="All"||card.type===type;
    const rarityOk=card.type!=="Joker"||rarity==="All"||card.rarity===rarity;
    const text=[card.name,card.description,card.related,card.rarity,card.type].join(" ").toLowerCase();
    return typeOk&&rarityOk&&(!q||text.includes(q));
  });
}
export function getBuildSummary(input,cards) {
  const build=normalizeBuild(input),byId=new Map((cards||[]).map(c=>[c.id,c]));
  const selected=build.slots.map((slot,index)=>slot?{index,slot,card:byId.get(slot.cardId)||null}:null);
  const jokers=selected.filter(x=>x&&x.card&&x.card.type==="Joker"),missing=selected.filter(x=>x&&!x.card);
  const byRarity={Common:0,Uncommon:0,Rare:0,Legendary:0,Unknown:0};
  const byEdition={Base:0,Foil:0,Holographic:0,Polychrome:0,Negative:0};
  jokers.forEach(({slot,card})=>{byRarity[Object.hasOwn(byRarity,card.rarity)?card.rarity:"Unknown"]++;byEdition[slot.edition]++;});
  return {slotsUsed:jokers.length,slotCount:build.slots.length,emptySlots:build.slots.length-jokers.length,
    plannedConsumables:build.plannedConsumables.length,deckTargets:build.deckTargets.length,byRarity,byEdition,jokers,missing};
}
export function getScoringReadiness(input,cards) {
  const summary=getBuildSummary(input,cards),unresolved=summary.jokers.filter(x=>!x.card.effectModel);
  return {status:"not-simulated",score:null,exact:false,selectedJokers:summary.slotsUsed,
    structuredEffectCoverage:summary.jokers.length-unresolved.length,totalJokers:summary.jokers.length,
    unresolvedCardNames:unresolved.map(x=>x.card.name),
    message:summary.jokers.length
      ?"No damage estimate is shown: current Joker records contain source-backed effect text, but their effects are not yet encoded and validated as executable scoring rules."
      :"Add Jokers to prepare a build. Damage simulation will activate only after the selected effects have verified scoring rules."};
}
export function serializeBuild(input) {return JSON.stringify(normalizeBuild(input),null,2);}
function validTarget(t){return !!t&&RANKS.includes(t.rank)&&SUITS.includes(t.suit);}
function clampInt(v,min,max,fallback){const n=Number(v);return Number.isFinite(n)?Math.min(max,Math.max(min,Math.floor(n))):fallback;}
function touch(build){build.updatedAt=new Date().toISOString();return build;}
