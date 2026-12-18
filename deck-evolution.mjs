export const DECK_STATE_KEY="jokermtt-deck-evolution-v1";
export const DECK_RANKS=["A","2","3","4","5","6","7","8","9","10","J","Q","K"];
export const DECK_SUITS=["Spades","Hearts","Clubs","Diamonds"];
export const DECK_ENHANCEMENTS=["Base","Score","Mult","Lucky","Glass","Steel","Gold","Stone","Wild","Shadow","Quantum","Tump","Beast Tamer"];
export const DECK_EDITIONS=["Base","Foil","Holographic","Polychrome"];
export const DECK_SEALS=["None","Red","Gold","Black","Blue","Purple"];
export const POKER_HANDS=[
  "High Card","Pair","Two Pair","Three of a Kind","Straight","Flush",
  "Full House","Four of a Kind","Straight Flush","Five of a Kind",
  "Flush House","Flush Five"
];

const MAX_DECK_CARDS=208;
const clone=value=>JSON.parse(JSON.stringify(value));
const keyFor=(cardId,index)=>String(cardId||"unknown")+"::"+Number(index||0);
const idFor=(card)=>String(card?.instanceId||card?.id||"");
const allowed=(value,values,fallback)=>values.includes(value)?value:fallback;

export function createEmptyDeckState(){
  return {
    version:1,initialized:false,baselineCount:0,cards:[],
    stats:{cardsAddedTotal:0,cardsDestroyedTotal:0},
    handLevels:Object.fromEntries(POKER_HANDS.map(hand=>[hand,1])),
    usedInventoryKeys:[],lastPropOrAstrologyId:null,history:[]
  };
}

export function createStandardDeckState(){
  const cards=[];
  for(const suit of DECK_SUITS)for(const rank of DECK_RANKS){
    cards.push({
      instanceId:"base-"+suit.toLowerCase()+"-"+rank,
      rank,suit,enhancement:"Base",edition:"Base",seal:"None",level:1
    });
  }
  return {
    ...createEmptyDeckState(),
    initialized:true,baselineCount:cards.length,cards
  };
}

export function normalizeDeckState(input){
  if(!input||typeof input!=="object")return createEmptyDeckState();
  const fallback=createEmptyDeckState();
  const cards=Array.isArray(input.cards)?input.cards.slice(0,MAX_DECK_CARDS).map((card,index)=>({
    instanceId:String(card.instanceId||card.id||("deck-import-"+(index+1))),
    rank:DECK_RANKS.includes(card.rank)?card.rank:null,
    suit:DECK_SUITS.includes(card.suit)?card.suit:null,
    enhancement:allowed(card.enhancement,DECK_ENHANCEMENTS,"Base"),
    edition:allowed(card.edition,DECK_EDITIONS,"Base"),
    seal:allowed(card.seal,DECK_SEALS,"None"),
    level:Math.max(1,Math.floor(Number(card.level)||1)),
    faceDown:Boolean(card.faceDown),
    debuffed:Boolean(card.debuffed)
  })):[];
  const seen=new Set();
  for(const card of cards){
    if(!card.instanceId||seen.has(card.instanceId))throw new Error("Deck card IDs must be unique.");
    seen.add(card.instanceId);
  }
  const handLevels={...fallback.handLevels};
  if(input.handLevels&&typeof input.handLevels==="object"){
    for(const hand of POKER_HANDS){
      const level=Number(input.handLevels[hand]);
      if(Number.isFinite(level)&&level>=1)handLevels[hand]=Math.min(999,Math.floor(level));
    }
  }
  return {
    version:1,
    initialized:Boolean(input.initialized),
    baselineCount:Math.max(0,Math.min(MAX_DECK_CARDS,Math.floor(Number(input.baselineCount)||0))),
    cards,
    stats:{
      cardsAddedTotal:Math.max(0,Math.floor(Number(input.stats?.cardsAddedTotal)||0)),
      cardsDestroyedTotal:Math.max(0,Math.floor(Number(input.stats?.cardsDestroyedTotal)||0))
    },
    handLevels,
    usedInventoryKeys:Array.isArray(input.usedInventoryKeys)?[...new Set(input.usedInventoryKeys.map(String))].slice(-200):[],
    lastPropOrAstrologyId:input.lastPropOrAstrologyId?String(input.lastPropOrAstrologyId):null,
    history:Array.isArray(input.history)?input.history.slice(-60):[]
  };
}

export function getDeckMetrics(input){
  const state=normalizeDeckState(input);
  return {
    initialized:state.initialized,
    fullDeckSize:state.cards.length,
    stoneCardsInDeck:state.cards.filter(card=>card.enhancement==="Stone").length,
    enhancedCardsInDeck:state.cards.filter(card=>card.enhancement!=="Base").length,
    cardsAddedCurrent:state.stats.cardsAddedTotal,
    cardsDestroyedCurrent:state.stats.cardsDestroyedTotal,
    handLevels:{...state.handLevels},
    cards:state.cards.length
  };
}

export function addDeckCard(input,cardInput){
  const state=normalizeDeckState(input);
  if(state.cards.length>=MAX_DECK_CARDS)throw new Error("The deck model is limited to 208 cards.");
  const rank=cardInput?.enhancement==="Stone"?null:allowed(cardInput?.rank,DECK_RANKS,null);
  const suit=cardInput?.enhancement==="Stone"?null:allowed(cardInput?.suit,DECK_SUITS,null);
  if(!rank)throw new Error("Choose a valid rank.");
  if(!suit)throw new Error("Choose a valid suit.");
  const id=String(cardInput.instanceId||("manual-"+Date.now()+"-"+Math.random().toString(36).slice(2,8)));
  if(state.cards.some(card=>card.instanceId===id))throw new Error("That card ID already exists.");
  state.cards.push({
    instanceId:id,rank,suit,
    enhancement:allowed(cardInput.enhancement,DECK_ENHANCEMENTS,"Base"),
    edition:allowed(cardInput.edition,DECK_EDITIONS,"Base"),
    seal:allowed(cardInput.seal,DECK_SEALS,"None"),
    level:Math.max(1,Math.floor(Number(cardInput.level)||1))
  });
  state.initialized=true;
  state.stats.cardsAddedTotal++;
  return state;
}

export function removeDeckCard(input,instanceId){
  const state=normalizeDeckState(input);
  const index=state.cards.findIndex(card=>card.instanceId===instanceId);
  if(index<0)throw new Error("The selected deck card no longer exists.");
  const [removed]=state.cards.splice(index,1);
  state.stats.cardsDestroyedTotal++;
  state.history.push({
    action:"Manual removal",card:cardLabel(removed),
    note:"Removed from the modeled deck. Confirm this was destroyed in-game before using destruction-based Joker counters."
  });
  state.history=state.history.slice(-60);
  return state;
}

function cardLabel(card){
  const rank=card.rank||"No rank";
  const suit=card.suit||"No suit";
  return rank+" of "+suit+(card.enhancement!=="Base"?" · "+card.enhancement:"");
}
function updateEnhancement(card,enhancement){
  const result={...card,enhancement,level:enhancement==="Beast Tamer"?1:1};
  if(enhancement==="Stone"){result.rank=null;result.suit=null;}
  return result;
}
function requireTargets(cards,selectedIds,min,max){
  const unique=[...new Set((selectedIds||[]).map(String))];
  if(unique.length<min||unique.length>max)throw new Error("Select "+(min===max?min:"between "+min+" and "+max)+" target card"+(max===1?"":"s")+".");
  const selected=unique.map(id=>cards.find(card=>card.instanceId===id));
  if(selected.some(card=>!card))throw new Error("A selected target is no longer in the modeled deck.");
  return selected;
}
function withHistory(state,record){
  state.history.push(record);
  state.history=state.history.slice(-60);
  return state;
}

const TARGETED_RULES={
  "prop-amplification-blessing":{name:"Amplification Blessing",min:1,max:2,kind:"enhancement",value:"Mult"},
  "prop-clubs-conversion":{name:"Clubs Conversion",min:1,max:3,kind:"suit",value:"Clubs"},
  "prop-death-festival":{name:"Death Festival",min:1,max:2,kind:"destroy"},
  "prop-diamond-conversion":{name:"Diamond Conversion",min:1,max:3,kind:"suit",value:"Diamonds"},
  "prop-double-blessing":{name:"Double Blessing",min:1,max:2,kind:"enhancement",value:"Score"},
  "prop-golden-deity":{name:"Golden Deity",min:1,max:1,kind:"enhancement",value:"Gold"},
  "prop-heart-conversion":{name:"Heart Conversion",min:1,max:3,kind:"suit",value:"Hearts"},
  "prop-iron-husk":{name:"Iron Husk",min:1,max:1,kind:"enhancement",value:"Steel"},
  "prop-luck-talisman":{name:"Luck Talisman",min:1,max:1,kind:"enhancement",value:"Lucky"},
  "prop-metamorphosis":{name:"Metamorphosis",min:2,max:2,kind:"metamorphosis"},
  "prop-phantom-crown":{name:"Phantom Crown",min:1,max:1,kind:"enhancement",value:"Shadow"},
  "prop-prophet-s-eye":{name:"Prophet's Eye",min:1,max:1,kind:"enhancement",value:"Wild"},
  "prop-quantum-twins":{name:"Quantum Twins",min:2,max:2,kind:"enhancement",value:"Quantum"},
  "prop-sacred-codex":{name:"Sacred Codex",min:1,max:1,kind:"enhancement",value:"Tump"},
  "prop-shattered-mirror":{name:"Shattered Mirror",min:1,max:1,kind:"enhancement",value:"Glass"},
  "prop-spades-conversion":{name:"Spades Conversion",min:1,max:3,kind:"suit",value:"Spades"},
  "prop-sprout-mark":{name:"Sprout Mark",min:1,max:2,kind:"rankUp"},
  "prop-stone-seal":{name:"Stone Seal",min:1,max:1,kind:"enhancement",value:"Stone"},
  "prop-zebra":{name:"Zebra",min:2,max:2,kind:"enhancement",value:"Beast Tamer"},
  "ghost-blue-brand":{name:"Blue Brand",min:1,max:1,kind:"seal",value:"Blue"},
  "ghost-dark-brand":{name:"Dark Brand",min:1,max:1,kind:"seal",value:"Black"},
  "ghost-gold-brand":{name:"Gold Brand",min:1,max:1,kind:"seal",value:"Gold"},
  "ghost-purple-brand":{name:"Purple Brand",min:1,max:1,kind:"seal",value:"Purple"},
  "ghost-red-brand":{name:"Red Brand",min:1,max:1,kind:"seal",value:"Red"},
  "ghost-spectrum-brand":{name:"Spectrum Brand",min:1,max:1,kind:"randomEdition"}
};

export function getDeterministicConsumableRule(cardId){
  return TARGETED_RULES[cardId]||({
    "ghost-awakening-codex":{name:"Awakening Codex",min:0,max:0,kind:"handLevels"},
    "ghost-mirror":{name:"Mirror",min:1,max:1,kind:"duplicate",copies:2},
    "prop-greedy-tentacles":{name:"Greedy Tentacles",min:0,max:0,kind:"doubleMoney"},
    "prop-harvest-bell":{name:"Harvest Bell",min:0,max:0,kind:"harvestMoney"}
  })[cardId]||null;
}

export function previewConsumable(cardId,selectedIds=[],deckInput,runContext={}){
  const state=normalizeDeckState(deckInput);
  const rule=getDeterministicConsumableRule(cardId);
  if(!rule)return {
    supported:false,cardId,reason:"This effect is random, depends on missing Astrology data, changes an unmodeled state, or is not fully verified. It remains available in the run inventory but is not simulated."
  };
  const selected=requireTargets(state.cards,selectedIds,rule.min,rule.max);
  let changes=[],notes=[],moneyAfter=null,handLevels=null;
  const cards=state.cards.map(card=>({...card}));
  const locate=id=>cards.findIndex(card=>card.instanceId===id);
  if(rule.kind==="enhancement"){
    for(const card of selected){
      const index=locate(card.instanceId);
      cards[index]=updateEnhancement(cards[index],rule.value);
      changes.push(cardLabel(cards[index]));
    }
    if(rule.value==="Tump")notes.push("Tump scoring requires every played and held card to be Base or Tump enhancement.");
    if(rule.value==="Stone")notes.push("Stone Cards have no rank or suit and count toward Stone-based Joker effects.");
    if(rule.value==="Glass")notes.push("Glass has a 1/4 self-destruction chance after scoring; this chance is not applied to the deck forecast.");
    if(rule.value==="Lucky")notes.push("Lucky payouts are random when scoring; this deck model does not roll the chance.");
    if(rule.value==="Beast Tamer")notes.push("Beast Tamer starts at level 1, gives X1.5 Mult when scored, and upgrades to level 2 only if held at round end.");
  }else if(rule.kind==="suit"){
    for(const card of selected){
      const index=locate(card.instanceId);
      cards[index]={...cards[index],suit:rule.value};
      changes.push(cardLabel(cards[index]));
    }
  }else if(rule.kind==="destroy"){
    const ids=new Set(selected.map(card=>card.instanceId));
    const destroyed=cards.filter(card=>ids.has(card.instanceId));
    state.cards=cards.filter(card=>!ids.has(card.instanceId));
    state.stats.cardsDestroyedTotal+=destroyed.length;
    changes=destroyed.map(card=>cardLabel(card));
  }else if(rule.kind==="rankUp"){
    const ordered=["2","3","4","5","6","7","8","9","10","J","Q","K","A"];
    for(const card of selected){
      if(!card.rank)throw new Error(cardLabel(card)+" has no rank and cannot be increased.");
      if(card.rank==="A")throw new Error("Sprout Mark cannot increase an Ace further; its maximum behavior is not specified.");
    }
    for(const card of selected){
      const index=locate(card.instanceId);
      cards[index]={...cards[index],rank:ordered[ordered.indexOf(card.rank)+1]};
      changes.push(cardLabel(cards[index]));
    }
  }else if(rule.kind==="metamorphosis"){
    const [source,donor]=selected;
    const index=locate(source.instanceId);
    cards[index]={
      ...cards[index],rank:donor.rank,suit:donor.suit,
      enhancement:donor.enhancement,edition:donor.edition,
      seal:donor.seal,level:donor.level,faceDown:donor.faceDown,debuffed:donor.debuffed
    };
    changes=[cardLabel(source)+" becomes "+cardLabel(cards[index]),"Donor "+cardLabel(donor)+" remains in the deck."];
    notes.push("The donor is copied into the source card; the donor is not consumed.");
  }else if(rule.kind==="seal"){
    for(const card of selected){
      const index=locate(card.instanceId);
      cards[index]={...cards[index],seal:rule.value};
      changes.push(cardLabel(cards[index])+" · "+rule.value+" Seal");
    }
    if(rule.value==="Blue")notes.push("Blue Seal creates the Astrology card for the final played hand if held at round end and there is room; the Astrology card itself is not modeled.");
    if(rule.value==="Purple")notes.push("Purple Seal creates a Prop when discarded; Prop creation odds and inventory capacity are not modeled.");
    if(rule.value==="Black")notes.push("Black Seal has a 1/4 retrigger chance, chained up to three additional triggers; no random roll is made here.");
  }else if(rule.kind==="randomEdition"){
    notes.push("Spectrum Brand randomly chooses Foil, Holographic or Polychrome. No edition is assigned until the actual result is known.");
    return {supported:false,cardId,reason:notes[0],random:true};
  }else if(rule.kind==="duplicate"){
    if(state.cards.length+rule.copies>MAX_DECK_CARDS)throw new Error("There is not enough modeled deck capacity for two copies.");
    const donor=selected[0];
    for(let n=1;n<=rule.copies;n++){
      const copy={...donor,instanceId:donor.instanceId+"-copy-"+(state.stats.cardsAddedTotal+n)+"-"+Date.now()};
      cards.push(copy);
      changes.push("Added "+cardLabel(copy));
    }
    state.stats.cardsAddedTotal+=rule.copies;
  }else if(rule.kind==="handLevels"){
    handLevels={...state.handLevels};
    for(const hand of POKER_HANDS)handLevels[hand]=Math.min(999,(Number(handLevels[hand])||1)+1);
    state.handLevels=handLevels;
    changes.push("All 12 poker hands gain +1 level.");
  }else if(rule.kind==="doubleMoney"){
    const before=Math.max(0,Number(runContext.money)||0);
    moneyAfter=Math.min(20,before*2);
    notes.push("This is a money preview only. The tournament run's cash is not changed.");
    changes.push("Cash: $"+before+" → $"+moneyAfter+".");
  }else if(rule.kind==="harvestMoney"){
    const total=(Array.isArray(runContext.owned)?runContext.owned:[]).filter(Boolean)
      .reduce((sum,slot)=>sum+Math.max(0,Number(slot.sellValue)||0),0);
    moneyAfter=Math.min(50,total);
    notes.push("This is a money preview only. The tournament run's cash is not changed.");
    changes.push("Joker sell-value total: $"+total+"; Harvest Bell payout: $"+moneyAfter+".");
  }
  state.cards=cards;
  state.initialized=true;
  state.usedInventoryKeys.push(keyFor(cardId,runContext.inventoryIndex));
  if(cardId.startsWith("prop-")||cardId.startsWith("ghost-"))state.lastPropOrAstrologyId=cardId;
  withHistory(state,{
    cardId,cardName:rule.name,changes,note:notes.join(" "),
    targetIds:selected.map(card=>card.instanceId)
  });
  return {
    supported:true,cardId,cardName:rule.name,changes,notes,moneyAfter,
    deckState:state,metrics:getDeckMetrics(state),
    targets:selected.map(card=>({instanceId:card.instanceId,label:cardLabel(card)}))
  };
}

export function importDeckSnapshot(value){
  const parsed=typeof value==="string"?JSON.parse(value):value;
  const state=normalizeDeckState(parsed);
  if(!state.initialized&&!state.cards.length)throw new Error("The imported snapshot contains no modeled deck.");
  return state;
}

export function exportDeckSnapshot(input){
  const state=normalizeDeckState(input);
  return JSON.stringify({
    ...state,exportedAt:new Date().toISOString(),
    description:"JokerMTT modeled deck snapshot. Confirm it matches the live game before trusting projections."
  },null,2);
}
