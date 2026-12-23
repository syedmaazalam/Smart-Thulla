/* engine.js - Client-side port of game.py + bots.py for static Firebase Hosting.
   Provides localApiCall(url, body, method) matching the Flask API contract. */

const OPENING_ROUND_NO_THULLA = true;
const STARTING_SUIT = "spades";
const STARTING_RANK = "A";

const ENG_SUITS = ["spades", "hearts", "diamonds", "clubs"];
const ENG_SUIT_ORDER = { spades: 0, hearts: 1, clubs: 2, diamonds: 3 };
const ENG_SUIT_SYMBOLS = { spades: "\u2660", hearts: "\u2665", diamonds: "\u2666", clubs: "\u2663" };
const ENG_RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
const ENG_RANK_VALUES = {
  "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7,
  "8": 8, "9": 9, "10": 10, "J": 11, "Q": 12, "K": 13, "A": 14,
};

let LOCAL_GAME = null;

function engCreateDeck() {
  const deck = [];
  for (const suit of ENG_SUITS) {
    for (const rank of ENG_RANKS) {
      deck.push({ suit, rank, value: ENG_RANK_VALUES[rank] });
    }
  }
  return deck;
}

function engShuffleDeck(deck) {
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function engDealCards(deck, numPlayers = 4) {
  const hands = Array.from({ length: numPlayers }, () => []);
  deck.forEach((card, i) => hands[i % numPlayers].push(card));
  return hands;
}

function engSortHand(hand) {
  return [...hand].sort((a, b) => ENG_SUIT_ORDER[a.suit] - ENG_SUIT_ORDER[b.suit] || a.value - b.value);
}

function engCardMatches(card, suit, rank) {
  return card.suit === suit && card.rank === rank;
}

function engFindStartingPlayer(players) {
  for (let i = 0; i < players.length; i++) {
    if (players[i].hand.some((c) => c.suit === STARTING_SUIT && c.rank === STARTING_RANK)) {
      return i;
    }
  }
  return 0;
}

function engStartNewGame(playerName = "Player", difficulty = "medium") {
  let cleanName = (playerName || "Player").trim().slice(0, 18) || "Player";
  let cleanDiff = (difficulty || "medium").toLowerCase();
  if (!["easy", "medium", "hard"].includes(cleanDiff)) cleanDiff = "medium";

  const hands = engDealCards(engShuffleDeck(engCreateDeck()), 4);
  const players = [
    { name: cleanName, hand: engSortHand(hands[0]), is_bot: false, personality: "human", finished: false, position: null, thulla_given: 0, thulla_received: 0 },
    { name: "Ali", hand: engSortHand(hands[1]), is_bot: true, personality: "defensive", finished: false, position: null, thulla_given: 0, thulla_received: 0 },
    { name: "Hamza", hand: engSortHand(hands[2]), is_bot: true, personality: "aggressive", finished: false, position: null, thulla_given: 0, thulla_received: 0 },
    { name: "Ahmed", hand: engSortHand(hands[3]), is_bot: true, personality: "balanced", finished: false, position: null, thulla_given: 0, thulla_received: 0 },
  ];

  const starter = engFindStartingPlayer(players);
  const gameId = (typeof crypto !== "undefined" && crypto.randomUUID)
    ? crypto.randomUUID()
    : `g-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

  return {
    game_id: gameId,
    version: 1,
    difficulty: cleanDiff,
    players,
    round_number: 1,
    is_opening_round: true,
    opening_starter: starter,
    current_player: starter,
    required_suit: null,
    table_cards: [],
    discard_pile: [],
    missing_suits: { 0: new Set(), 1: new Set(), 2: new Set(), 3: new Set() },
    phase: "playing",
    paused_from: null,
    round_result: null,
    finish_order: [],
    rankings: [],
    game_over: false,
    message: starter === 0
      ? "Your turn – Play the Ace of Spades to begin"
      : `${players[starter].name} holds the Ace of Spades and will start`,
    stats_recorded: false,
  };
}

function engGetActivePlayers(game) {
  return game.players.map((p, i) => (!p.finished ? i : -1)).filter((i) => i !== -1);
}

function engGetValidCards(game, playerIndex) {
  const player = game.players[playerIndex];
  const hand = player.hand;
  if (game.phase !== "playing" || player.finished || !hand.length) return [];

  if (game.is_opening_round && game.table_cards.length === 0) {
    const ace = hand.find((c) => c.suit === STARTING_SUIT && c.rank === STARTING_RANK);
    return ace ? [ace] : [];
  }
  if (!game.required_suit) return [...hand];
  const matching = hand.filter((c) => c.suit === game.required_suit);
  return matching.length ? matching : [...hand];
}

function engFindHighestCard(tableCards, requiredSuit) {
  let highest = null;
  for (const entry of tableCards) {
    if (entry.card.suit === requiredSuit) {
      if (!highest || entry.card.value > highest.card.value) highest = entry;
    }
  }
  return highest;
}

function engCheckThulla(game, card) {
  if (game.is_opening_round && OPENING_ROUND_NO_THULLA) return false;
  if (!game.required_suit) return false;
  return card.suit !== game.required_suit;
}

function engGetNextPlayer(game, fromIndex) {
  for (let offset = 1; offset <= 4; offset++) {
    const idx = (fromIndex + offset) % 4;
    if (!game.players[idx].finished) return idx;
  }
  return fromIndex;
}

function engPlayCard(game, playerIndex, suit, rank) {
  if (game.phase !== "playing") return [false, "Cannot play right now."];
  if (playerIndex !== game.current_player) return [false, "Wait for your turn."];
  const player = game.players[playerIndex];
  if (player.finished) return [false, "This player has already finished."];

  const cardIdx = player.hand.findIndex((c) => engCardMatches(c, suit, rank));
  if (cardIdx === -1) return [false, "This card is not in your hand."];

  const valid = engGetValidCards(game, playerIndex);
  if (!valid.some((c) => engCardMatches(c, suit, rank))) {
    if (game.is_opening_round && game.table_cards.length === 0) return [false, "Play the Ace of Spades to begin."];
    return [false, `Please follow ${game.required_suit}.`];
  }

  const [chosen] = player.hand.splice(cardIdx, 1);
  if (!game.required_suit) game.required_suit = chosen.suit;
  if (chosen.suit !== game.required_suit) game.missing_suits[playerIndex].add(game.required_suit);

  const isThulla = engCheckThulla(game, chosen);
  game.table_cards.push({ player: playerIndex, card: chosen, is_thulla: isThulla });
  game.version += 1;

  if (isThulla) {
    const highest = engFindHighestCard(game.table_cards, game.required_suit);
    const receiverIdx = highest.player;
    const receiverName = game.players[receiverIdx].name;
    const count = game.table_cards.length;
    game.phase = "round_complete";
    game.round_result = {
      type: "thulla",
      giver: playerIndex,
      giver_name: player.name,
      receiver: receiverIdx,
      receiver_name: receiverName,
      highest_card: highest.card,
      thulla_card: chosen,
      card_count: count,
      next_starter: receiverIdx,
    };
    game.message = receiverIdx === 0
      ? `You received Thulla! Collecting ${count} cards.`
      : playerIndex === 0
        ? `You gave Thulla to ${receiverName}!`
        : `THULLA! ${receiverName} collects ${count} cards.`;
    return [true, null];
  }

  if (game.table_cards.length >= engGetActivePlayers(game).length) {
    if (game.is_opening_round) {
      const starter = game.opening_starter;
      game.phase = "round_complete";
      game.round_result = {
        type: "opening",
        winner: starter,
        winner_name: game.players[starter].name,
        highest_card: game.table_cards[0].card,
        card_count: game.table_cards.length,
        next_starter: starter,
      };
      game.message = `Opening round complete. ${game.players[starter].name} leads next.`;
    } else {
      const highest = engFindHighestCard(game.table_cards, game.required_suit);
      game.phase = "round_complete";
      game.round_result = {
        type: "normal",
        winner: highest.player,
        winner_name: game.players[highest.player].name,
        highest_card: highest.card,
        card_count: game.table_cards.length,
        next_starter: highest.player,
      };
      game.message = `${game.players[highest.player].name} wins this round.`;
    }
    return [true, null];
  }

  const nextIdx = engGetNextPlayer(game, playerIndex);
  game.current_player = nextIdx;
  if (nextIdx === 0) {
    const hasSuit = game.players[0].hand.some((c) => c.suit === game.required_suit);
    const sym = ENG_SUIT_SYMBOLS[game.required_suit] || "";
    game.message = hasSuit
      ? `Your turn – Follow ${game.required_suit} ${sym}`
      : game.is_opening_round
        ? `No ${game.required_suit} – Discard any card`
        : `No ${game.required_suit}! Give Thulla!`;
  } else {
    game.message = `${game.players[nextIdx].name}'s turn...`;
  }
  return [true, null];
}

function engBuildRankings(game) {
  return game.finish_order.map((idx, i) => {
    const p = game.players[idx];
    const pos = i + 1;
    p.position = pos;
    return {
      position: pos,
      player_index: idx,
      name: p.name,
      is_bot: p.is_bot,
      personality: p.personality,
      card_count: p.hand.length,
      thulla_given: p.thulla_given,
      thulla_received: p.thulla_received,
      is_bhabhi: pos === 4,
    };
  });
}

function engFinishRound(game) {
  if (game.phase !== "round_complete" || !game.round_result) return [false, "Round not ready."];
  const res = game.round_result;
  const playedOrder = game.table_cards.map((e) => e.player);
  let nextStarter;

  if (res.type === "thulla") {
    const receiver = game.players[res.receiver];
    const giver = game.players[res.giver];
    receiver.thulla_received += 1;
    giver.thulla_given += 1;
    const collected = game.table_cards.map((e) => e.card);
    receiver.hand = engSortHand(receiver.hand.concat(collected));
    collected.forEach((c) => game.missing_suits[res.receiver].delete(c.suit));
    nextStarter = res.receiver;
  } else {
    game.table_cards.forEach((e) => game.discard_pile.push(e.card));
    nextStarter = res.next_starter;
  }

  playedOrder.forEach((idx) => {
    const p = game.players[idx];
    if (!p.finished && p.hand.length === 0) {
      p.finished = true;
      game.finish_order.push(idx);
      p.position = game.finish_order.length;
    }
  });

  game.table_cards = [];
  game.required_suit = null;
  game.round_result = null;
  game.is_opening_round = false;
  game.round_number += 1;
  game.version += 1;

  const active = engGetActivePlayers(game);
  if (active.length <= 1) {
    if (active.length === 1 && !game.finish_order.includes(active[0])) {
      game.finish_order.push(active[0]);
    }
    game.game_over = true;
    game.phase = "game_over";
    game.rankings = engBuildRankings(game);
    const lastIdx = game.finish_order[game.finish_order.length - 1] ?? 0;
    game.message = `Game Over! ${game.players[lastIdx].name} is the Bhabhi!`;
    return [true, null];
  }

  if (game.players[nextStarter].finished) nextStarter = engGetNextPlayer(game, nextStarter);
  game.current_player = nextStarter;
  game.phase = "playing";
  game.message = nextStarter === 0
    ? "Your turn – Play any card"
    : `${game.players[nextStarter].name} leads the next round`;
  return [true, null];
}

function engChooseBotCard(game, botIndex, valid) {
  if (!valid.length) return null;
  if (valid.length === 1) return valid[0];
  const diff = game.difficulty;
  const personality = game.players[botIndex].personality;
  if (diff === "easy") return valid[Math.floor(Math.random() * valid.length)];

  const req = game.required_suit;
  if (!req) {
    const sorted = [...valid].sort((a, b) => a.value - b.value);
    if (diff === "hard") {
      const groups = {};
      valid.forEach((c) => { (groups[c.suit] = groups[c.suit] || []).push(c); });
      const others = [0, 1, 2, 3].filter((i) => i !== botIndex && !game.players[i].finished);
      const bestSuit = Object.keys(groups).sort((sa, sb) => {
        const ra = others.filter((i) => game.missing_suits[i].has(sa)).length * 10 - groups[sa].length;
        const rb = others.filter((i) => game.missing_suits[i].has(sb)).length * 10 - groups[sb].length;
        return ra - rb;
      })[0];
      const cand = groups[bestSuit].sort((a, b) => a.value - b.value);
      return cand[0];
    }
    return personality === "aggressive" && sorted.length > 2 ? sorted[2] : sorted[0];
  }

  const following = valid.filter((c) => c.suit === req);
  if (!following.length) {
    return [...valid].sort((a, b) => b.value - a.value)[0];
  }
  const highEntry = engFindHighestCard(game.table_cards, req);
  const currentHigh = highEntry ? highEntry.card.value : 0;
  const safe = following.filter((c) => c.value < currentHigh);
  if (safe.length) return safe.sort((a, b) => b.value - a.value)[0];
  return following.sort((a, b) => a.value - b.value)[0];
}

function engPublicState(game) {
  const highest = game.required_suit && game.table_cards.length
    ? engFindHighestCard(game.table_cards, game.required_suit)?.card || null
    : null;
  return {
    game_id: game.game_id,
    version: game.version,
    difficulty: game.difficulty,
    round_number: game.round_number,
    is_opening_round: game.is_opening_round,
    current_player: game.current_player,
    required_suit: game.required_suit,
    highest_card: highest,
    phase: game.phase,
    human_hand: [...game.players[0].hand],
    valid_cards: game.phase === "playing" && game.current_player === 0 ? engGetValidCards(game, 0) : [],
    table_cards: [...game.table_cards],
    discard_count: game.discard_pile.length,
    players: game.players.map((p, i) => ({
      index: i, name: p.name, is_bot: p.is_bot, personality: p.personality,
      card_count: p.hand.length, finished: p.finished, position: p.position,
      thulla_given: p.thulla_given, thulla_received: p.thulla_received,
    })),
    round_result: game.round_result,
    message: game.message,
    game_over: game.game_over,
    rankings: game.rankings,
    stats_recorded: game.stats_recorded,
  };
}

function localApiCall(url, body = null) {
  if (url === "/api/new-game") {
    LOCAL_GAME = engStartNewGame(body?.player_name, body?.difficulty);
    return { ok: true, state: engPublicState(LOCAL_GAME) };
  }
  if (url === "/api/game-state") {
    return { ok: true, state: LOCAL_GAME ? engPublicState(LOCAL_GAME) : null };
  }
  if (url === "/api/restart") {
    const name = LOCAL_GAME ? LOCAL_GAME.players[0].name : "Player";
    const diff = LOCAL_GAME ? LOCAL_GAME.difficulty : "medium";
    LOCAL_GAME = engStartNewGame(name, diff);
    return { ok: true, state: engPublicState(LOCAL_GAME) };
  }
  if (!LOCAL_GAME) return { ok: false, error: "No active game." };
  if (url === "/api/play-card") {
    const [ok, err] = engPlayCard(LOCAL_GAME, 0, body.suit, body.rank);
    return { ok, error: err, state: engPublicState(LOCAL_GAME) };
  }
  if (url === "/api/bot-move") {
    const cur = LOCAL_GAME.current_player;
    const chosen = engChooseBotCard(LOCAL_GAME, cur, engGetValidCards(LOCAL_GAME, cur));
    if (!chosen) return { ok: false, error: "No valid card." };
    const [ok, err] = engPlayCard(LOCAL_GAME, cur, chosen.suit, chosen.rank);
    return { ok, error: err, state: engPublicState(LOCAL_GAME) };
  }
  if (url === "/api/finish-round") {
    const [ok, err] = engFinishRound(LOCAL_GAME);
    return { ok, error: err, state: engPublicState(LOCAL_GAME) };
  }
  if (url === "/api/pause") {
    if (LOCAL_GAME.phase === "playing" || LOCAL_GAME.phase === "round_complete") {
      LOCAL_GAME.paused_from = LOCAL_GAME.phase;
      LOCAL_GAME.phase = "paused";
      LOCAL_GAME.version += 1;
    }
    return { ok: true, state: engPublicState(LOCAL_GAME) };
  }
  if (url === "/api/resume") {
    if (LOCAL_GAME.phase === "paused") {
      LOCAL_GAME.phase = LOCAL_GAME.paused_from || "playing";
      LOCAL_GAME.paused_from = null;
      LOCAL_GAME.version += 1;
    }
    return { ok: true, state: engPublicState(LOCAL_GAME) };
  }
  if (url === "/api/mark-stats-recorded") {
    if (LOCAL_GAME.game_over) LOCAL_GAME.stats_recorded = true;
    return { ok: true };
  }
  return { ok: false, error: "Unknown endpoint." };
}
