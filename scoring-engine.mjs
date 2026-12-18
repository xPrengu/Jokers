export const BASE_HANDS = {
  "High Card": { chips: 5, mult: 1, chipStep: 10, multStep: 1 },
  "Pair": { chips: 10, mult: 2, chipStep: 15, multStep: 1 },
  "Two Pair": { chips: 20, mult: 2, chipStep: 20, multStep: 1 },
  "Three of a Kind": { chips: 30, mult: 3, chipStep: 20, multStep: 2 },
  "Straight": { chips: 30, mult: 4, chipStep: 30, multStep: 3 },
  "Flush": { chips: 35, mult: 4, chipStep: 15, multStep: 2 },
  "Full House": { chips: 40, mult: 4, chipStep: 25, multStep: 2 },
  "Four of a Kind": { chips: 60, mult: 7, chipStep: 30, multStep: 3 },
  "Straight Flush": { chips: 100, mult: 8, chipStep: 40, multStep: 4 },
  "Five of a Kind": { chips: 120, mult: 12, chipStep: 35, multStep: 3 },
  "Flush House": { chips: 140, mult: 14, chipStep: 40, multStep: 4 },
  "Flush Five": { chips: 160, mult: 16, chipStep: 50, multStep: 3 }
};

export const RANK_VALUES = { "2":2,"3":3,"4":4,"5":5,"6":6,"7":7,"8":8,"9":9,"10":10,J:10,Q:10,K:10,A:11 };
export const VALID_SUITS = ["Spades","Hearts","Clubs","Diamonds"];
export const EDITION_EFFECTS = {
  Foil: { chips: 50 },
  Holographic: { mult: 10 },
  Polychrome: { xMult: 1.5 },
  Negative: {}
};
export const EDITION_JOKER_MULTIPLIERS = {
  Foil: 1.5, Holographic: 2, Polychrome: 3, Negative: 5
};

const SUPPORTED_JOKERS = new Set([
  "joker-killer","joker-big-eater","joker-smiley-face","joker-bull","joker-cavendish",
  "joker-ice-cream","joker-gros-michel","joker-scary-face","joker-droll-joker",
  "joker-crazy-joker","joker-mad-joker","joker-zany-joker","joker-jolly-joker",
  "joker-gluttonous-joker","joker-lusty-joker","joker-precision-bet","joker-showhand",
  "joker-geometric-amplification","joker-clay-miner","joker-magic-mask","joker-sailor-moon",
  "joker-two-pair","joker-bootstraps","joker-sock-and-buskin","joker-acrobat",
  "joker-spare-trousers","joker-popcorn","joker-baseball-card","joker-stone-joker",
  "joker-fortune-teller","joker-erosion","joker-card-sharp","joker-constellation",
  "joker-pareidolia","joker-fibonacci","joker-smeared-joker","joker-ceremonial-dagger",
  "joker-four-fingers","joker-trapeze-artist","joker-ride-the-bus","joker-pi",
  "joker-hat-trick","joker-refrigerator","joker-driver-s-license","joker-stuntman",
  "joker-the-tribe","joker-the-order","joker-the-family","joker-the-trio","joker-the-duo",
  "joker-hologram","joker-diamond-joker","joker-killer-rare","joker-rainbow-island",
  "joker-four-stroke-engine","joker-edition-joker","joker-three-sword-style","joker-ouroboros"
]);

const STATE_ONLY_JOKERS = new Set([
  "joker-magician","joker-star-wish","joker-astronomer","joker-cartomancer",
  "joker-merry-andy","joker-certificate","joker-trading-card","joker-luchador",
  "joker-marble-joker","joker-invisible-joker","joker-chicot","joker-perkeo",
  "joker-transform","joker-continuous-strike"
]);

const FOOD_JOKERS = new Set([
  "joker-gros-michel","joker-cavendish","joker-popcorn","joker-ice-cream"
]);

const RANK_CIRCLES = new Set(["6","8","9","10","Q"]);
const FIBONACCI_RANKS = new Set(["A","2","3","5","8"]);
const FOUR_STROKE_RANKS = new Set(["A","8","7","6"]);
export function getSupportedJokerIds() {
  return [...SUPPORTED_JOKERS];
}

export function getStateOnlyJokerIds() {
  return [...STATE_ONLY_JOKERS];
}

const FACE_RANKS = new Set(["J","Q","K"]);
const STRAIGHT_PRIORITY = [
  "Flush Five","Flush House","Five of a Kind","Straight Flush","Four of a Kind",
  "Full House","Flush","Straight","Three of a Kind","Two Pair","Pair","High Card"
];

export function evaluateHand(input = {}) {
  const catalog = Array.isArray(input.catalog) ? input.catalog : [];
  const catalogById = new Map(catalog.map(card => [card.id, card]));
  const playedCards = Array.isArray(input.playedCards) ? input.playedCards.slice(0,5).map(normalizeCard) : [];
  const heldCards = Array.isArray(input.heldCards) ? input.heldCards.map(normalizeCard) : [];
  const jokerSlots = normalizeJokers(input.jokers || [], catalogById);
  const context = normalizeContext(input.context || {});
  const rng = typeof input.rng === "function" ? input.rng : Math.random;
  const blockers = [];
  const warnings = [];
  const randomOutcomes = [];
  const trace = [];
  const destroyedCards = [];
  let moneyEarned = 0;
  let chips = 0;
  let mult = 0;
  let circleCount = 0;

  if (!playedCards.length) blockers.push("Add at least one played card.");
  if (Array.isArray(input.playedCards) && input.playedCards.length > 5) blockers.push("The scoring input is limited to five played cards.");
  if (playedCards.some(card => !card.rank && card.enhancement !== "Stone")) {
    blockers.push("Every non-Stone played card needs a rank.");
  }
  if (playedCards.some(card => !card.suit && !["Stone","Wild"].includes(card.enhancement))) {
    blockers.push("Every non-Stone, non-Wild played card needs a suit.");
  }

  const jokerIds = jokerSlots.map(slot => slot.cardId);
  const hasJoker = id => jokerIds.includes(id);
  const pareidolia = hasJoker("joker-pareidolia");
  const fourFingers = hasJoker("joker-four-fingers");
  const smeared = hasJoker("joker-smeared-joker");
  const sailorMoon = hasJoker("joker-sailor-moon");
  const sockAndBuskin = hasJoker("joker-sock-and-buskin");
  const fourStroke = hasJoker("joker-four-stroke-engine");
  const refrigerator = hasJoker("joker-refrigerator");
  const baseballCount = jokerSlots.filter(slot => slot.cardId === "joker-baseball-card").length;

  for (const slot of jokerSlots) {
    if (!slot.card) {
      blockers.push("A selected Joker is missing from the current catalog: " + slot.cardId);
    } else if (!SUPPORTED_JOKERS.has(slot.cardId) && !STATE_ONLY_JOKERS.has(slot.cardId)) {
      blockers.push("Scoring rule not implemented: " + slot.card.name + " (" + slot.cardId + ").");
    }
    if (!["Base","Foil","Holographic","Polychrome","Negative"].includes(slot.edition)) {
      blockers.push("Unrecognized Joker edition on " + (slot.card?.name || slot.cardId) + ": " + slot.edition + ".");
    }
  }

  for (const card of [...playedCards,...heldCards]) {
    if (!["Base","Score","Mult","Lucky","Glass","Steel","Gold","Stone","Wild","Shadow","Quantum","Tump","Beast Tamer","Other"].includes(card.enhancement) && !card.debuffed) {
      blockers.push(cardLabel(card) + " has an unrecognized enhancement: " + card.enhancement + ".");
    }
    if (!["Base","Foil","Holographic","Polychrome","Negative"].includes(card.edition) && !card.debuffed) {
      blockers.push(cardLabel(card) + " has an unrecognized edition: " + card.edition + ".");
    }
    if (card.enhancement !== "Stone" && !Object.prototype.hasOwnProperty.call(RANK_VALUES,card.rank) && !card.debuffed) {
      blockers.push(cardLabel(card) + " has an unrecognized rank: " + card.rank + ".");
    }
    if (!["Stone","Wild"].includes(card.enhancement) && !VALID_SUITS.includes(card.suit) && !card.debuffed) {
      blockers.push(cardLabel(card) + " has an unrecognized suit: " + card.suit + ".");
    }
    if (card.enhancement === "Other" && !card.debuffed) {
      blockers.push("A card uses the generic Other enhancement; select its exact enhancement before calculating.");
    }
    if (card.enhancement === "Beast Tamer" && Number(card.level || 1) > 1 && !card.debuffed) {
      blockers.push("Beast Tamer level 2 scoring is not specified in the current catalog; only level 1 is encoded.");
    }
    if (!["None","Red","Blue","Gold","Purple","Black"].includes(card.seal) && !card.debuffed) {
      blockers.push("Unrecognized seal: " + card.seal + ".");
    }
  }

  if (hasJoker("joker-yorick")) {
    blockers.push("Yorick's source transcription contains ambiguous threshold notation (20[0] and 100[0]); enter a verified effect before scoring.");
  }
  if (hasJoker("joker-blueprint") || hasJoker("joker-brainstorm")) {
    blockers.push("Blueprint/Brainstorm ability copying is marked Incompatible in the JokerMTT source and is not implemented in this scoring pass.");
  }
  if (hasJoker("joker-showhand") && context.handNumberInRound !== 1) {
    blockers.push("Showhand permits only one play; this scenario is not the first hand of the round.");
  }
  if (hasJoker("joker-hat-trick") && playedCards.length > 3) {
    blockers.push("Hat Trick sets the hand size to 3; this entered hand has more than three cards.");
  }
  if (hasJoker("joker-transform") && context.handNumberInRound === 1 &&
      playedCards.some(card => card.faceDown && card.enhancement === "Base" && card.edition === "Base" && !card.debuffed)) {
    blockers.push("Transform! randomly editions face-down unenhanced scoring cards on the first hand; record the resolved edition on each affected card before scoring.");
  }

  if (blockers.length) {
    return resultObject({
      complete:false, blockers, warnings, trace, randomOutcomes, destroyedCards,
      moneyEarned, chips:0, mult:0, partialScore:null, hand:null, jokerOrder:jokerSlots.map(slot=>slot.card?.name || slot.cardId)
    });
  }

  const hand = classifyHand(playedCards, {
    fourFingers, smeared, sailorMoon, pareidolia,
    twoPairOverride:hasJoker("joker-two-pair")
  });
  const nativeHandType = hand.type;
  const threeSwordStyle = hasJoker("joker-three-sword-style");
  if (threeSwordStyle) {
    hand.nativeType = nativeHandType;
    hand.type = "Three of a Kind";
    hand.flags = {
      flush:false, straight:false, pair:true, twoPair:false,
      threeOfKind:true, fourOfKind:false, rankGroups:hand.flags.rankGroups
    };
  }
  if (hasJoker("joker-continuous-strike") && context.roundNumber === 1 && hand.type === "Four of a Kind") {
    blockers.push("Continuous Strike's 'first round' growth timing and when its X Mult increase applies are not sufficiently specified.");
  }
  if (!hand || !BASE_HANDS[hand.type]) {
    blockers.push("This card combination could not be classified as a supported JokerMTT poker hand.");
    return resultObject({complete:false,blockers,warnings,trace,randomOutcomes,destroyedCards,moneyEarned,chips:0,mult:0,partialScore:null,hand:null,jokerOrder:jokerSlots.map(s=>s.card?.name||s.cardId)});
  }

  const baseLevel = Math.max(1,Math.floor(Number(context.handLevels[hand.type] ?? context.handLevel) || 1));
  const level = baseLevel + (threeSwordStyle ? 3 : 0);
  const handBase = BASE_HANDS[hand.type];
  chips = handBase.chips + (level-1)*handBase.chipStep;
  mult = handBase.mult + (level-1)*handBase.multStep;
  addTrace(trace,"Poker hand base",hand.type + " level " + level,{chips,mult});

  let scoringCards = uniqueCards([...hand.scoringCards,...playedCards.filter(card=>card.enhancement==="Stone")]);
  const playedOrder = new Map(playedCards.map((card,index)=>[card.instanceId,index]));
  scoringCards.sort((a,b)=>(playedOrder.get(a.instanceId)??999)-(playedOrder.get(b.instanceId)??999));
  const ouroborosApplied = hasJoker("joker-ouroboros") && playedCards.length === 5;
  if (ouroborosApplied) {
    const lastPlayed = playedCards[playedCards.length-1];
    const lastIndex = scoringCards.findIndex(card=>card.instanceId===lastPlayed.instanceId);
    if (lastIndex > 0) scoringCards = [scoringCards[lastIndex],...scoringCards.slice(0,lastIndex),...scoringCards.slice(lastIndex+1)];
  }
  const tumpEligible = [...playedCards,...heldCards].every(card =>
    card.debuffed || card.enhancement === "Base" || card.enhancement === "Tump"
  );
  const scoringIds = new Set(scoringCards.map(card=>card.instanceId));
  const faceFor = card => pareidolia || FACE_RANKS.has(effectiveRank(card,sailorMoon));
  const suitGroup = card => normalizeSuitGroup(card,smeared);

  for (const card of scoringCards) {
    if (card.debuffed) {
      warnings.push(cardLabel(card) + " is debuffed and contributes no scoring trigger.");
      continue;
    }
    const isFace = faceFor(card);
    const effectiveSuitGroup = suitGroup(card);
    const repeatReasons = [];
    if (card.seal === "Red") repeatReasons.push("Red Seal");
    if (sockAndBuskin && isFace) repeatReasons.push("Sock and Buskin");
    if (fourStroke && FOUR_STROKE_RANKS.has(effectiveRank(card,sailorMoon))) repeatReasons.push("Four-Stroke Engine");

    let randomExtra = 0;
    if (card.enhancement === "Shadow" && chance(rng,0.5,"Shadow Card: 1/2 chance for two extra triggers",card,randomOutcomes)) {
      randomExtra += 2;
      repeatReasons.push("Shadow Card");
    }
    if (card.enhancement === "Quantum" && chance(rng,0.2,"Quantum Card: 1/5 chance for one extra trigger",card,randomOutcomes)) {
      randomExtra += 1;
      repeatReasons.push("Quantum Card");
    }

    const repeats = 1 + (card.seal === "Red" ? 1 : 0) +
      (sockAndBuskin && isFace ? 1 : 0) +
      (fourStroke && FOUR_STROKE_RANKS.has(effectiveRank(card,sailorMoon)) ? 1 : 0) + randomExtra;
    let queuedTriggers = repeats;
    let trigger = 0;
    let blackSealExtraTriggers = 0;

    while (trigger < queuedTriggers) {
      trigger++;
      const beforeChips=chips, beforeMult=mult;
      const rank=effectiveRank(card,sailorMoon);
      const rankChips=card.enhancement==="Stone" ? 50 : (RANK_VALUES[rank] || 0);
      chips += rankChips;
      let detail = card.enhancement==="Stone" ? "+50 Stone Scores" : "+" + rankChips + " rank Scores";

      if (card.enhancement==="Score") { chips+=30; detail += ", +30 Score Card"; }
      if (card.enhancement==="Mult") { mult+=4; detail += ", +4 Mult Card"; }
      if (card.enhancement==="Lucky") {
        if (chance(rng,0.2,"Lucky Card: 1/5 chance for +20 Mult",card,randomOutcomes)) { mult+=20; detail += ", +20 Lucky Mult"; }
        if (chance(rng,0.1,"Lucky Card: 1/10 chance for $10",card,randomOutcomes)) { moneyEarned+=10; detail += ", +$10 Lucky payout"; }
      }
      if (card.enhancement==="Glass") { mult*=2; detail += ", X2 Glass Mult"; }
      if (card.enhancement==="Beast Tamer" && Number(card.level || 1)===1) { mult*=1.5; detail += ", X1.5 Beast Tamer Mult"; }
      if (card.enhancement==="Tump" && tumpEligible) {
        chips+=50; mult+=20; mult*=2;
        detail += ", Tump +50 Scores, +20 Mult, X2 Mult";
      } else if (card.enhancement==="Tump") {
        detail += ", Tump bonus inactive because another enhancement type is present";
      }

      if (card.seal==="Gold") {
        const gold = trigger===1 ? 3 : 1;
        moneyEarned += gold;
        detail += ", Gold Seal +$" + gold;
      }

      const edition=EDITION_EFFECTS[card.edition] || {};
      if (edition.chips) { chips+=edition.chips; detail += ", +" + edition.chips + " Foil"; }
      if (edition.mult) { mult+=edition.mult; detail += ", +" + edition.mult + " Holographic"; }
      if (edition.xMult) { mult*=edition.xMult; detail += ", X" + edition.xMult + " Polychrome"; }

      for (const slot of jokerSlots) {
        const id=slot.cardId;
        if (id==="joker-smiley-face" && isFace) { mult+=5; detail += ", Smiley Face +5"; }
        if (id==="joker-scary-face" && isFace) { chips+=30; detail += ", Scary Face +30"; }
        if (id==="joker-gluttonous-joker" && matchesSuitEffect(card,["Clubs","Spades"],smeared)) { mult+=3; detail += ", Gluttonous Joker +3"; }
        if (id==="joker-lusty-joker" && matchesSuitEffect(card,["Hearts","Diamonds"],smeared)) { mult+=3; detail += ", Lusty Joker +3"; }
        if (id==="joker-fibonacci" && FIBONACCI_RANKS.has(rank)) { mult+=8; detail += ", Fibonacci +8"; }
        if (id==="joker-pi" && RANK_CIRCLES.has(rank)) {
          mult+=3.14; circleCount++; detail += ", Pi +3.14";
          if (circleCount%4===0) { mult*=3.14; detail += ", Pi X3.14 (every fourth circle)"; }
        }
      }
      addTrace(trace,cardLabel(card)+" trigger "+trigger,detail,{
        chipsDelta:round4(chips-beforeChips),multDelta:round4(mult-beforeMult),
        chips,mult,triggerCount:queuedTriggers,retriggerSources:repeatReasons
      });

      if (card.seal==="Black" && blackSealExtraTriggers < 3 &&
          chance(rng,0.25,"Black Seal: 1/4 chance to retrigger (maximum 3 extra)",card,randomOutcomes)) {
        blackSealExtraTriggers++;
        queuedTriggers++;
        if (!repeatReasons.includes("Black Seal")) repeatReasons.push("Black Seal");
      }
    }

    if (card.enhancement==="Glass" && chance(rng,0.25,"Glass Card: 1/4 chance to self-destruct after scoring",card,randomOutcomes)) {
      destroyedCards.push(card.instanceId);
    }
  }

  for (const card of heldCards) {
    if (card.debuffed) continue;
    if (card.enhancement==="Steel") {
      const before=mult;mult*=1.5;
      addTrace(trace,cardLabel(card)+" held in hand","Steel Card X1.5 Mult",{multDelta:round4(mult-before),chips,mult});
    }
    if (card.enhancement==="Beast Tamer") {
      if (Number(card.level || 1)!==1) blockers.push("Held Beast Tamer level 2 effect is not verified.");
      else {
        const before=mult;mult*=1.5;
        addTrace(trace,cardLabel(card)+" held in hand","Beast Tamer level 1 X1.5 Mult",{multDelta:round4(mult-before),chips,mult});
      }
    }
    if (card.enhancement==="Gold" && context.isFinalHandOfRound) {
      moneyEarned+=3;
      addTrace(trace,cardLabel(card)+" held at round end","Gold Card +$3",{moneyEarned});
    }
  }

  const hasFlush=hand.flags.flush;
  const hasStraight=hand.flags.straight;
  const hasPair=hand.flags.pair;
  const hasTwoPair=hand.flags.twoPair;
  const hasThree=hand.flags.threeOfKind;
  const hasFour=hand.flags.fourOfKind;
  const hasBaseball=baseballCount>0;
  const hasRefrigerator=refrigerator;
  const hasEditionJoker=hasJoker("joker-edition-joker");

  for (const slot of jokerSlots) {
    const card=slot.card, id=slot.cardId, state=context.jokerStates[id] || slot.state || {};
    if (!card) continue;
    const beforeChips=chips, beforeMult=mult;
    const edition=slot.edition || "Base";
    const standardEdition=EDITION_EFFECTS[edition] || {};
    if (standardEdition.chips) { chips+=standardEdition.chips; }
    if (standardEdition.mult) { mult+=standardEdition.mult; }

    let description=[];
    switch(id) {
      case "joker-killer": chips+=200; description.push("+200 Scores"); break;
      case "joker-big-eater": mult+=numberState(state,"currentMult",state.eatenGrosMichel?15:12); description.push("Big Eater +" + numberState(state,"currentMult",state.eatenGrosMichel?15:12) + " Mult"); break;
      case "joker-bull": { const value=2*Math.max(0,context.money);chips+=value;description.push("Bull +" + value + " Scores from money");break; }
      case "joker-cavendish": mult*=3;description.push("X3 Mult");break;
      case "joker-ice-cream": { const value=numberState(state,"currentChips",150);chips+=value;description.push("Ice Cream +" + value + " Scores");break; }
      case "joker-gros-michel": mult+=numberState(state,"currentMult",15);description.push("Gros Michel +" + numberState(state,"currentMult",15) + " Mult");break;
      case "joker-droll-joker": if(hasFlush){mult+=15;description.push("+15 Mult (Flush)");}break;
      case "joker-crazy-joker": if(hasStraight){mult+=18;description.push("+18 Mult (Straight)");}break;
      case "joker-mad-joker": if(hasTwoPair){mult+=10;description.push("+10 Mult (Two Pair)");}break;
      case "joker-zany-joker": if(hasThree){mult+=12;description.push("+12 Mult (contains Three of a Kind)");}break;
      case "joker-jolly-joker": if(hasPair){mult+=8;description.push("+8 Mult (Pair)");}break;
      case "joker-geometric-amplification": mult+=40;description.push("+40 Mult");break;
      case "joker-clay-miner": {const value=4*context.stoneCardsInDeck;mult+=value;description.push("+"+value+" Mult from Stone cards");break;}
      case "joker-precision-bet": {const value=numberState(state,"currentMult",0);mult+=value;description.push("Precision Bet current +" + value + " Mult");break;}
      case "joker-showhand": mult*=5;description.push("X5 Mult (first and only allowed play)");break;
      case "joker-magic-mask": {const value=numberState(state,"currentMult",0);mult+=value;description.push("Magic Mask current +" + value + " Mult");break;}
      case "joker-bootstraps": {const value=Math.floor(context.money/5)*2;mult+=value;description.push("Bootstraps +" + value + " Mult");break;}
      case "joker-acrobat": if(context.isFinalHandOfRound){mult*=3;description.push("X3 Mult (final hand)");}break;
      case "joker-spare-trousers": {
        let value=numberState(state,"currentMult",0);
        if(hasTwoPair)value+=2;
        mult+=value;description.push("Spare Trousers current +" + value + " Mult"+(hasTwoPair?" (includes this hand's +2)":""));
        break;
      }
      case "joker-ceremonial-dagger": {const value=numberState(state,"currentMult",0);mult+=value;description.push("Ceremonial Dagger current +" + value + " Mult");break;}
      case "joker-popcorn": {const value=numberState(state,"currentMult",15);mult+=value;description.push("Popcorn current +" + value + " Mult");break;}
      case "joker-stone-joker": {const value=25*context.stoneCardsInDeck;chips+=value;description.push("Stone Joker +" + value + " Scores");break;}
      case "joker-fortune-teller": {const x=numberState(state,"currentXMult",1+context.propsUsed*0.1);mult*=x;description.push("X"+round4(x)+" Mult from Props used");break;}
      case "joker-erosion": {const value=Math.max(0,52-context.deckSize)*4;mult+=value;description.push("Erosion +" + value + " Mult");break;}
      case "joker-card-sharp": if(context.handWasPlayedThisRound){mult*=2.5;description.push("X2.5 Mult (repeat hand)");}break;
      case "joker-constellation": {const x=numberState(state,"currentXMult",1+context.astrologyUses*0.1);mult*=x;description.push("X"+round4(x)+" Mult from Astrology used");break;}
      case "joker-hat-trick":
        chips+=666;
        if(hasPair)mult+=66;
        if(hand.type==="Three of a Kind")mult*=6;
        description.push("+666 Scores"+(hasPair?", +66 Mult":"")+(hand.type==="Three of a Kind"?", X6 Mult":""));
        break;
      case "joker-trapeze-artist": {
        let x=numberState(state,"currentXMult",1);
        if(hasStraight)x+=0.5;
        mult*=x;description.push("Trapeze Artist X"+round4(x)+" Mult"+(hasStraight?" (gains X0.5)":""));break;
      }
      case "joker-ride-the-bus": {const x=numberState(state,"currentXMult",1);mult*=x;description.push("Ride the Bus X"+round4(x)+" Mult");break;}
      case "joker-stuntman": mult*=5;description.push("X5 Mult");break;
      case "joker-the-tribe": if(hasFlush){mult*=2.5;description.push("X2.5 Mult (Flush)");}break;
      case "joker-the-order": if(hasStraight){mult*=3;description.push("X3 Mult (Straight)");}break;
      case "joker-the-family": if(hasFour){mult*=4;description.push("X4 Mult (Four of a Kind)");}break;
      case "joker-the-trio": if(hasThree){mult*=3;description.push("X3 Mult (contains Three of a Kind)");}break;
      case "joker-the-duo": if(hasPair){mult*=2;description.push("X2 Mult (Pair)");}break;
      case "joker-hologram": {const x=numberState(state,"currentXMult",1+context.cardsAddedToDeck*0.25);mult*=x;description.push("Hologram X"+round4(x)+" Mult");break;}
      case "joker-diamond-joker": {const x=numberState(state,"currentXMult",1+context.stoneCardsInDeck*0.5);mult*=x;description.push("Diamond Joker X"+round4(x)+" Mult");break;}
      case "joker-killer-rare": {const x=numberState(state,"currentXMult",1+context.cardsDestroyedTotal*0.25);mult*=x;description.push("Rare Killer X"+round4(x)+" Mult");break;}
      case "joker-rainbow-island": {
        let x=numberState(state,"currentXMult",1);
        if(hasFlush)x+=0.5;
        mult*=x;description.push("Rainbow Island X"+round4(x)+" Mult"+(hasFlush?" (gains X0.5)":""));break;
      }
      case "joker-pi": break;
      case "joker-driver-s-license": {
        const x=numberState(state,"currentXMult",Math.pow(3,Math.floor(context.enhancedCardsInDeck/9)));
        mult*=x;description.push("Driver's License X"+round4(x)+" Mult");break;
      }
      case "joker-four-stroke-engine": description.push("Card retriggers were applied during the card pass");break;
      case "joker-four-fingers": description.push("Four-card Flush/Straight detection enabled");break;
      case "joker-smeared-joker": description.push("Hearts/Diamonds and Clubs/Spades suit equivalence enabled");break;
      case "joker-pareidolia": description.push("All played cards treated as face cards");break;
      case "joker-sailor-moon": description.push("Face-down ranks treated as Aces");break;
      case "joker-two-pair": description.push("A Two Pair can qualify as Four of a Kind");break;
      case "joker-sock-and-buskin": description.push("Face-card retriggers were applied during the card pass");break;
      case "joker-baseball-card": description.push("Uncommon Joker multipliers applied at their own positions");break;
      case "joker-refrigerator": description.push("Food Joker bonuses applied at each food Joker's position");break;
      case "joker-edition-joker": {
        let factors=[];
        for(const other of jokerSlots) {
          const otherEdition=other.edition || "Base";
          const factor=EDITION_JOKER_MULTIPLIERS[otherEdition];
          if(factor){mult*=factor;factors.push((other.card?.name||other.cardId)+" X"+factor);}
        }
        description.push(factors.length?"Edition Joker: "+factors.join(", "):"No edited Jokers to multiply");
        break;
      }
      default: break;
    }

    if (refrigerator && FOOD_JOKERS.has(id)) {
      chips+=50;
      mult+=20;
      mult*=2;
      description.push("Refrigerator: +50 Scores, +20 Mult, X2 Mult");
    }
    if (hasBaseball && card.rarity==="Uncommon") {
      const factor=Math.pow(1.5,baseballCount);
      mult*=factor;
      description.push("Baseball Card X"+round4(factor)+" Mult (Uncommon Joker)");
    }
    if (standardEdition.xMult) {
      mult*=standardEdition.xMult;
      description.push("Polychrome X"+standardEdition.xMult);
    }
    addTrace(trace,card.name,description.join("; ") || "No direct hand-scoring change",{
      chipsDelta:round4(chips-beforeChips),multDelta:round4(mult-beforeMult),chips,mult,edition
    });
  }

  if (context.plasmaDeck) {
    const balanced=Math.floor((chips+mult)/2);
    chips=balanced;mult=balanced;
    addTrace(trace,"Plasma Deck","Chips and Mult balanced to their floored average",{chips,mult});
  }

  const score=Math.floor(chips*mult);
  const finalWarnings=[...warnings];
  if (randomOutcomes.length) finalWarnings.push("This score uses sampled outcomes for chance-based effects. It is a simulation result, not a guaranteed future roll.");
  if (threeSwordStyle) finalWarnings.push("Three-Sword Style overrides the poker-hand label to Three of a Kind and adds three levels; the original hand's normally selected scoring-card subset is retained.");
  if (ouroborosApplied) finalWarnings.push("Ouroboros moves the final played card to the front of the scoring-trigger order when five cards are played.");
  if (jokerSlots.some(slot=>STATE_ONLY_JOKERS.has(slot.cardId))) {
    finalWarnings.push("State-only Jokers are treated as already reflected in the entered hand, hand levels, deck counts, or run state; their dealing/economy/shop effects are not re-simulated here.");
  }
  if (jokerSlots.some(slot=>["joker-magic-mask","joker-precision-bet","joker-ceremonial-dagger","joker-spare-trousers","joker-popcorn","joker-big-eater","joker-ice-cream","joker-trapeze-artist","joker-ride-the-bus","joker-hologram","joker-diamond-joker","joker-killer-rare","joker-rainbow-island","joker-fortune-teller","joker-constellation","joker-driver-s-license"].includes(slot.cardId))) {
    finalWarnings.push("Dynamic Joker values default to the catalog's starting/currently shown value unless overridden in Joker state JSON.");
  }

  return resultObject({
    complete:blockers.length===0,blockers,warnings:finalWarnings,trace,randomOutcomes,destroyedCards,
    moneyEarned,chips,mult,score,hand:{type:hand.type,nativeType:nativeHandType,level,scoringCardIds:scoringCards.map(card=>card.instanceId),
      playedCardCount:playedCards.length,scoringCardCount:scoringIds.size,flags:hand.flags},
    jokerOrder:jokerSlots.map(slot=>slot.card?.name||slot.cardId),
    retriggeredCards:trace.filter(item=>item.event.includes("trigger")).map(item=>item.event),
    assumptions:[
      "Only the supplied played/held cards and Joker lineup are evaluated.",
      "Run-state values such as money, deck counts, hand level, current Joker counters, and prior hands must match the live run.",
      "Boss Blind effects are not simulated; enter already-resolved card/debuff states or use Chicot for Boss Blind disabling."
    ]
  });

  function resultObject(data) {
    const result={...data,score:data.complete?data.score:null,partialScore:Number.isFinite(data.chips)&&Number.isFinite(data.mult)?Math.floor(data.chips*data.mult):null};
    return result;
  }
}

function normalizeJokers(slots,catalogById) {
  return slots.filter(Boolean).map((slot,index)=>{
    const cardId=typeof slot.cardId==="string"?slot.cardId:typeof slot.id==="string"?slot.id:null;
    const card=catalogById.get(cardId)||slot.card||null;
    return {cardId,card,edition:slot.edition||"Base",state:slot.state||{},index};
  });
}

function normalizeContext(input) {
  return {
    money:nonNegative(input.money,0),deckSize:nonNegative(input.deckSize,52),
    stoneCardsInDeck:nonNegative(input.stoneCardsInDeck,0),
    enhancedCardsInDeck:nonNegative(input.enhancedCardsInDeck,0),
    propsUsed:nonNegative(input.propsUsed,0),astrologyUses:nonNegative(input.astrologyUses,0),
    cardsDiscardedTotal:nonNegative(input.cardsDiscardedTotal,0),
    cardsDestroyedTotal:nonNegative(input.cardsDestroyedTotal,0),
    cardsAddedToDeck:nonNegative(input.cardsAddedToDeck,0),
    roundNumber:Math.max(1,Math.floor(Number(input.roundNumber)||1)),
    handNumberInRound:Math.max(1,Math.floor(Number(input.handNumberInRound)||1)),
    isFinalHandOfRound:Boolean(input.isFinalHandOfRound),
    handWasPlayedThisRound:Boolean(input.handWasPlayedThisRound),
    handLevel:Math.max(1,Math.floor(Number(input.handLevel)||1)),
    handLevels:input.handLevels&&typeof input.handLevels==="object"?input.handLevels:{},
    jokerStates:input.jokerStates&&typeof input.jokerStates==="object"?input.jokerStates:{},
    cardsAddedToDeck:nonNegative(input.cardsAddedToDeck,0),
    plasmaDeck:Boolean(input.plasmaDeck)
  };
}

function normalizeCard(input={}) {
  return {
    instanceId:String(input.instanceId||input.id||("card-"+Math.random().toString(36).slice(2))),
    rank:input.rank||null,suit:input.suit||null,
    enhancement:input.enhancement||"Base",edition:input.edition||"Base",
    seal:input.seal||"None",debuffed:Boolean(input.debuffed),
    faceDown:Boolean(input.faceDown),level:Math.max(1,Math.floor(Number(input.level)||1))
  };
}

function effectiveRank(card,sailorMoon) {
  if(card.enhancement==="Stone")return null;
  if(sailorMoon&&card.faceDown)return "A";
  return card.rank;
}

function normalizeSuitGroup(card,smeared) {
  if(card.enhancement==="Stone")return null;
  if(card.enhancement==="Wild")return "Wild";
  if(!card.suit)return null;
  if(!smeared)return card.suit;
  if(card.suit==="Hearts"||card.suit==="Diamonds")return "Hearts/Diamonds";
  if(card.suit==="Clubs"||card.suit==="Spades")return "Clubs/Spades";
  return card.suit;
}

function matchesSuitEffect(card,suits,smeared) {
  if(card.enhancement==="Wild")return true;
  if(!card.suit)return false;
  if(smeared) {
    const cardGroup=normalizeSuitGroup(card,true);
    const targetGroup=suits.some(s=>["Hearts","Diamonds"].includes(s))&&suits.some(s=>["Clubs","Spades"].includes(s))
      ?null:suits.some(s=>["Hearts","Diamonds"].includes(s))?"Hearts/Diamonds":"Clubs/Spades";
    return cardGroup===targetGroup;
  }
  return suits.includes(card.suit);
}

function classifyHand(cards,options={}) {
  const sailorMoon=options.sailorMoon,smeared=options.smeared;
  const groups=new Map();
  for(const card of cards) {
    const rank=effectiveRank(card,sailorMoon);
    if(!rank)continue;
    if(!groups.has(rank))groups.set(rank,[]);
    groups.get(rank).push(card);
  }
  const groupRows=[...groups.entries()].map(([rank,items])=>({rank,items,count:items.length,value:RANK_VALUES[rank]||0}))
    .sort((a,b)=>b.count-a.count||b.value-a.value);
  const pairGroups=groupRows.filter(row=>row.count>=2);
  const exactPairGroups=groupRows.filter(row=>row.count===2);
  const threeGroup=groupRows.find(row=>row.count>=3);
  const fourGroup=groupRows.find(row=>row.count>=4);
  const fiveGroup=groupRows.find(row=>row.count>=5);
  const twoPair=exactPairGroups.length>=2;

  const flushSubset=findFlush(cards,options.fourFingers,smeared);
  const straightSubset=findStraight(cards,options.fourFingers,sailorMoon);
  const straightFlushSubset=findStraightFlush(cards,options.fourFingers,smeared,sailorMoon);
  const flushFiveGroup=fiveGroup&&isSameFlush(fiveGroup.items,smeared)?fiveGroup:null;
  const flushHouseGroups=groupRows.filter(row=>row.count===3).flatMap(three=>groupRows.filter(row=>row.count===2).map(two=>[...three.items,...two.items]))
    .find(subset=>subset.length===5&&isSameFlush(subset,smeared));
  let selectedType="High Card",selectedCards=[];
  if(flushFiveGroup) {selectedType="Flush Five";selectedCards=flushFiveGroup.items;}
  else if(flushHouseGroups) {selectedType="Flush House";selectedCards=flushHouseGroups;}
  else if(fiveGroup) {selectedType="Five of a Kind";selectedCards=fiveGroup.items;}
  else if(straightFlushSubset) {selectedType="Straight Flush";selectedCards=straightFlushSubset;}
  else if(fourGroup) {selectedType="Four of a Kind";selectedCards=fourGroup.items.slice(0,4);}
  else if(options.twoPairOverride&&twoPair) {selectedType="Four of a Kind";selectedCards=pairGroups.slice(0,2).flatMap(row=>row.items.slice(0,2));}
  else if(threeGroup&&pairGroups.some(row=>row.rank!==threeGroup.rank&&row.count>=2)) {selectedType="Full House";selectedCards=[...threeGroup.items.slice(0,3),...pairGroups.find(row=>row.rank!==threeGroup.rank).items.slice(0,2)];}
  else if(flushSubset) {selectedType="Flush";selectedCards=flushSubset;}
  else if(straightSubset) {selectedType="Straight";selectedCards=straightSubset;}
  else if(threeGroup) {selectedType="Three of a Kind";selectedCards=threeGroup.items.slice(0,3);}
  else if(twoPair) {selectedType="Two Pair";selectedCards=pairGroups.slice(0,2).flatMap(row=>row.items.slice(0,2));}
  else if(pairGroups.length) {selectedType="Pair";selectedCards=pairGroups[0].items.slice(0,2);}
  else {
    const highest=groupRows[0];
    if(highest) {selectedCards=[highest.items[0]];}
  }
  const scoringCards=selectedCards.length?selectedCards:[];
  const stoneCards=cards.filter(card=>card.enhancement==="Stone");
  const rankCount=groupRows.length;
  return {
    type:selectedType,scoringCards,
    flags:{
      flush:Boolean(flushSubset),
      straight:Boolean(straightSubset),
      pair:pairGroups.length>0,
      twoPair:twoPair,
      threeOfKind:!!threeGroup,
      fourOfKind:!!fourGroup||Boolean(options.twoPairOverride&&twoPair),
      rankGroups:rankCount
    }
  };
}

function findStraightFlush(cards,allowFour,smeared,sailorMoon) {
  const sizes=cards.length>=5?[5,...(allowFour?[4]:[])]:allowFour&&cards.length>=4?[4]:[];
  for(const size of sizes) {
    for(const subset of combinations(cards.filter(card=>card.enhancement!=="Stone"),size)) {
      if(isSameFlush(subset,smeared) && isStraightSubset(subset,sailorMoon)) return subset;
    }
  }
  return null;
}
function isStraightSubset(subset,sailorMoon) {
  const ranks=subset.map(card=>effectiveRank(card,sailorMoon));
  if(ranks.some(rank=>!rank))return false;
  const values=[...new Set(ranks.map(rank=>RANK_VALUES[rank]===11?14:RANK_VALUES[rank]))].sort((a,b)=>a-b);
  if(values.length!==subset.length)return false;
  return values.every((value,index)=>index===0||value===values[index-1]+1) ||
    (values.length===5 && [2,3,4,5,14].every(value=>values.includes(value)));
}

function findFlush(cards,allowFour,smeared) {
  for(const size of (cards.length>=5?[5,...(allowFour?[4]:[])]:allowFour&&cards.length>=4?[4]:[])) {
    const subsets=combinations(cards,size);
    const match=subsets.find(subset=>isSameFlush(subset,smeared));
    if(match)return match;
  }
  return null;
}

function isSameFlush(cards,smeared) {
  const ordinary=cards.filter(card=>card.enhancement!=="Wild"&&card.enhancement!=="Stone");
  if(cards.some(card=>card.enhancement==="Stone"))return false;
  if(!ordinary.length)return true;
  return ordinary.every(card=>normalizeSuitGroup(card,smeared)===normalizeSuitGroup(ordinary[0],smeared));
}

function findStraight(cards,allowFour,sailorMoon) {
  for(const size of (cards.length>=5?[5,...(allowFour?[4]:[])]:allowFour&&cards.length>=4?[4]:[])) {
    for(const subset of combinations(cards.filter(card=>card.enhancement!=="Stone"),size)) {
      if(isStraightSubset(subset,sailorMoon))return subset;
    }
  }
  return null;
}

function combinations(items,size) {
  const out=[];
  function walk(start,chosen) {
    if(chosen.length===size){out.push(chosen.slice());return;}
    for(let i=start;i<=items.length-(size-chosen.length);i++){chosen.push(items[i]);walk(i+1,chosen);chosen.pop();}
  }
  walk(0,[]);
  return out;
}

function sameCardSet(a,b) {
  if(!a||!b||a.length!==b.length)return false;
  const ids=new Set(a.map(card=>card.instanceId));
  return b.every(card=>ids.has(card.instanceId));
}

function uniqueCards(cards) {
  const seen=new Set();
  return cards.filter(card=>{if(seen.has(card.instanceId))return false;seen.add(card.instanceId);return true;});
}

function chance(rng,probability,label,card,log) {
  const raw=Number(rng());
  const roll=Number.isFinite(raw)?Math.min(0.999999999,Math.max(0,raw)):0.5;
  const success=roll<probability;
  log.push({effect:label,card:cardLabel(card),probability,roll:round4(roll),success});
  return success;
}

function numberState(state,key,fallback) {
  const n=Number(state[key]);
  return Number.isFinite(n)?n:fallback;
}

function nonNegative(value,fallback) {
  const n=Number(value);
  return Number.isFinite(n)?Math.max(0,n):fallback;
}

function cardLabel(card) {
  return card.enhancement==="Stone"?"Stone Card":String(card.rank||"Unknown")+" of "+String(card.suit||"Unknown");
}

function addTrace(trace,event,detail,values) {
  trace.push({event,detail,...values});
}

function round4(value) {
  return Math.round((Number(value)||0)*10000)/10000;
}

function resultObject(data) {
  return {
    complete:data.complete,
    status:data.complete?"scored":"blocked",
    score:data.complete?data.score:null,
    partialScore:data.complete?data.score:data.partialScore,
    chips:round4(data.chips||0),
    mult:round4(data.mult||0),
    moneyEarned:data.moneyEarned||0,
    hand:data.hand||null,
    blockers:data.blockers||[],
    warnings:data.warnings||[],
    trace:data.trace||[],
    randomOutcomes:data.randomOutcomes||[],
    destroyedCards:data.destroyedCards||[],
    jokerOrder:data.jokerOrder||[],
    retriggeredCards:data.retriggeredCards||[],
    assumptions:data.assumptions||[]
  };
}
