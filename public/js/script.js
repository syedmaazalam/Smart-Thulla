/* script.js - Frontend controller for THULLA card game.
   Communicates with the Flask backend using Fetch API.
   Game rules live in Python; this file handles UI, timers, sounds, and local stats. */

const SUIT_SYMBOLS = {
  spades: "\u2660",
  hearts: "\u2665",
  diamonds: "\u2666",
  clubs: "\u2663",
};
const SUIT_ORDER = { spades: 0, hearts: 1, clubs: 2, diamonds: 3 };
const STATS_KEY = "thulla_stats_v1";
const PREFS_KEY = "thulla_prefs_v1";

// App state
let gameState = null;
let selectedDifficulty = "medium";
let selectedCard = null;
let botTimer = null;
let roundTimer = null;
let isRequestBusy = false;
let audioCtx = null;

// Load preferences & stats
let prefs = loadPrefs();
let stats = loadStats();

function loadPrefs() {
  const defaults = {
    sound: true,
    volume: 60,
    animations: true,
    fastMode: false,
    confirmRestart: true,
    sortMode: "suit_rank",
  };
  try {
    return Object.assign({}, defaults, JSON.parse(localStorage.getItem(PREFS_KEY) || "{}"));
  } catch {
    return defaults;
  }
}

function savePrefs() {
  localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  applyPrefsToUI();
}

function loadStats() {
  const defaults = {
    games: 0,
    first: 0,
    second: 0,
    third: 0,
    bhabhi: 0,
    thullaGiven: 0,
    thullaReceived: 0,
    currentStreak: 0,
    bestStreak: 0,
  };
  try {
    return Object.assign({}, defaults, JSON.parse(localStorage.getItem(STATS_KEY) || "{}"));
  } catch {
    return defaults;
  }
}

function saveStats() {
  localStorage.setItem(STATS_KEY, JSON.stringify(stats));
}

// ==================== SOUND EFFECTS (Web Audio API) ====================
function playTone(freq, duration, type = "sine", gainLevel = 0.08) {
  if (!prefs.sound) return;
  try {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === "suspended") audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.value = gainLevel * (prefs.volume / 100);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + duration);
    osc.stop(audioCtx.currentTime + duration);
  } catch {
    // Ignore audio errors on restricted devices
  }
}

function soundCardPlay() { playTone(380, 0.07, "triangle", 0.1); }
const faahAudio = new Audio("audio/faah.mp3");
function soundThulla() {
  if (!prefs.sound) return;
  try {
    faahAudio.currentTime = 0;
    faahAudio.volume = Math.max(0.1, prefs.volume / 100);
    faahAudio.play().catch(() => {
      playTone(190, 0.18, "sawtooth", 0.12);
    });
  } catch {
    playTone(190, 0.18, "sawtooth", 0.12);
  }
}
function soundWin() {
  playTone(523, 0.14, "sine", 0.1);
  setTimeout(() => playTone(659, 0.14, "sine", 0.1), 120);
  setTimeout(() => playTone(784, 0.25, "sine", 0.12), 240);
}
function soundClick() { playTone(620, 0.04, "sine", 0.05); }

// ==================== HELPERS ====================
function clearTimers() {
  if (botTimer) { clearTimeout(botTimer); botTimer = null; }
  if (roundTimer) { clearTimeout(roundTimer); roundTimer = null; }
}

function showScreen(id) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
  document.getElementById(id).classList.add("active");
}

function openModal(id) {
  document.getElementById(id).classList.remove("hidden");
}

function closeModal(id) {
  document.getElementById(id).classList.add("hidden");
}

function showError(msg) {
  const toast = document.getElementById("error-toast");
  toast.textContent = msg;
  toast.classList.remove("hidden");
  setTimeout(() => toast.classList.add("hidden"), 2600);
}

function isRedSuit(suit) {
  return suit === "hearts" || suit === "diamonds";
}

function isCardValid(card, validCards) {
  return validCards.some((c) => c.suit === card.suit && c.rank === card.rank);
}

function sortCardsForDisplay(cards) {
  const copy = [...cards];
  if (prefs.sortMode === "rank") {
    copy.sort((a, b) => a.value - b.value || SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit]);
  } else {
    copy.sort((a, b) => SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit] || a.value - b.value);
  }
  return copy;
}

function isTouchLayout() {
  return window.matchMedia("(max-width: 768px)").matches;
}

// ==================== API CALLS ====================
async function apiCall(url, body = null, method = "POST") {
  isRequestBusy = true;
  try {
    const data = localApiCall(url, body, method);
    if (data.state) {
      gameState = data.state;
      renderGame();
    }
    if (!data.ok) {
      if (data.error) showError(data.error);
      return null;
    }
    return data;
  } finally {
    isRequestBusy = false;
  }
}

// ==================== RENDERING ====================
function createCardElement(card, extraClass = "") {
  const el = document.createElement("div");
  const color = isRedSuit(card.suit) ? "red" : "black";
  const sym = SUIT_SYMBOLS[card.suit] || "";
  const isFace = ["J", "Q", "K", "A"].includes(card.rank);

  el.className = `card ${color} ${isFace ? "card-face" : ""} ${extraClass}`;
  el.innerHTML = `
    <div class="card-corner top"><span>${card.rank}</span><span class="suit">${sym}</span></div>
    <div class="card-center">${isFace ? `<span>${card.rank}</span><span>${sym}</span>` : sym}</div>
    <div class="card-corner bottom"><span>${card.rank}</span><span class="suit">${sym}</span></div>
  `;
  return el;
}

function renderBotStack(playerIndex, count) {
  const stack = document.getElementById(`stack-${playerIndex}`);
  if (!stack) return;
  stack.innerHTML = "";
  const visible = Math.min(count, 5);
  for (let i = 0; i < visible; i++) {
    const back = document.createElement("div");
    back.className = "mini-back";
    stack.appendChild(back);
  }
}

function renderGame() {
  if (!gameState) return;
  document.body.classList.toggle("no-anim", !prefs.animations);

  // Header
  document.getElementById("round-badge").textContent = `Round ${gameState.round_number}`;
  document.getElementById("diff-badge").textContent = gameState.difficulty;
  document.getElementById("discard-count").textContent = gameState.discard_count;
  document.getElementById("game-message").textContent = gameState.message;

  // Required suit pill
  const pill = document.getElementById("required-suit-pill");
  if (gameState.required_suit) {
    const sym = SUIT_SYMBOLS[gameState.required_suit];
    pill.textContent = `Suit: ${gameState.required_suit.toUpperCase()} ${sym}`;
    pill.classList.remove("hidden", "red");
    if (isRedSuit(gameState.required_suit)) pill.classList.add("red");
  } else {
    pill.classList.add("hidden");
  }

  // Players
  gameState.players.forEach((p) => {
    const countEl = document.getElementById(`count-${p.index}`);
    if (countEl) countEl.textContent = p.card_count;

    if (p.index === 0) {
      document.getElementById("human-name").textContent = p.name;
      document.getElementById("human-avatar").textContent = p.name.charAt(0).toUpperCase();
      const finInline = document.getElementById("finished-0");
      finInline.textContent = p.finished ? `(${ordinal(p.position)})` : "";
      return;
    }

    const seat = document.getElementById(`seat-${p.index}`);
    const isActive = gameState.phase === "playing" && gameState.current_player === p.index;
    seat.classList.toggle("active-turn", isActive);
    seat.classList.toggle("thinking", isActive && p.is_bot);
    seat.classList.toggle("is-finished", p.finished);
    seat.classList.toggle(
      "thulla-target",
      Boolean(
        gameState.round_result &&
        gameState.round_result.type === "thulla" &&
        gameState.round_result.receiver === p.index
      )
    );

    const finBadge = document.getElementById(`finished-${p.index}`);
    finBadge.textContent = p.finished ? `Finished · ${ordinal(p.position)}` : "";
    renderBotStack(p.index, p.card_count);
  });

  // Played cards on the table
  for (let i = 0; i < 4; i++) {
    document.getElementById(`played-slot-${i}`).innerHTML = "";
  }
  const highest = gameState.highest_card;
  gameState.table_cards.forEach((entry) => {
    const slot = document.getElementById(`played-slot-${entry.player}`);
    const extra = ["played-card"];
    if (entry.is_thulla) extra.push("thulla-card");
    else if (
      highest &&
      entry.card.suit === highest.suit &&
      entry.card.rank === highest.rank
    ) {
      extra.push("highest-highlight");
    }
    slot.appendChild(createCardElement(entry.card, extra.join(" ")));
  });

  // Human hand
  const handEl = document.getElementById("human-hand");
  handEl.innerHTML = "";
  const isHumanTurn = gameState.phase === "playing" && gameState.current_player === 0;
  document.getElementById("turn-pill").classList.toggle("hidden", !isHumanTurn);

  const sortedHand = sortCardsForDisplay(gameState.human_hand);
  sortedHand.forEach((card) => {
    const playable = isHumanTurn && isCardValid(card, gameState.valid_cards);
    const isSelected =
      selectedCard &&
      selectedCard.suit === card.suit &&
      selectedCard.rank === card.rank &&
      playable;

    const el = createCardElement(
      card,
      `${playable ? "playable" : "disabled"} ${isSelected ? "selected" : ""}`
    );
    el.setAttribute("role", "listitem");
    el.setAttribute("tabindex", playable ? "0" : "-1");
    el.setAttribute("aria-label", `${card.rank} of ${card.suit}${playable ? "" : " (disabled)"}`);

    if (playable) {
      el.addEventListener("click", () => onCardClicked(card));
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onCardClicked(card);
        }
      });
    }
    handEl.appendChild(el);
  });

  // Mobile play button
  const mobileBtn = document.getElementById("mobile-play-btn");
  mobileBtn.classList.toggle("hidden", !(isTouchLayout() && isHumanTurn && selectedCard));

  // Round result banner
  const banner = document.getElementById("result-banner");
  if (gameState.phase === "round_complete" && gameState.round_result) {
    const res = gameState.round_result;
    banner.classList.remove("hidden", "thulla");
    if (res.type === "thulla") {
      banner.classList.add("thulla");
      document.getElementById("result-banner-title").textContent = "THULLA!";
      document.getElementById("result-banner-sub").textContent =
        `${res.receiver_name} collects ${res.card_count} cards`;
    } else if (res.type === "opening") {
      document.getElementById("result-banner-title").textContent = "ROUND 1 COMPLETE";
      document.getElementById("result-banner-sub").textContent =
        `${res.winner_name} leads next`;
    } else {
      document.getElementById("result-banner-title").textContent = "ROUND CLEAR";
      document.getElementById("result-banner-sub").textContent =
        `${res.winner_name} wins this round`;
    }
  } else {
    banner.classList.add("hidden");
  }

  // Game Over
  if (gameState.phase === "game_over") {
    showGameOverModal();
  }
}

function ordinal(n) {
  if (n === 1) return "1st";
  if (n === 2) return "2nd";
  if (n === 3) return "3rd";
  return "4th";
}

// ==================== GAME FLOW ====================
function onCardClicked(card) {
  if (!gameState || isRequestBusy) return;
  if (isTouchLayout()) {
    if (selectedCard && selectedCard.suit === card.suit && selectedCard.rank === card.rank) {
      submitPlayCard(card);
    } else {
      selectedCard = card;
      soundClick();
      renderGame();
    }
  } else {
    submitPlayCard(card);
  }
}

async function submitPlayCard(card) {
  if (!gameState || isRequestBusy) return;
  selectedCard = null;
  const data = await apiCall("/api/play-card", {
    suit: card.suit,
    rank: card.rank,
    game_id: gameState.game_id,
    version: gameState.version,
  });
  if (data) {
    soundCardPlay();
    scheduleNextStep();
  }
}

function scheduleNextStep() {
  clearTimers();
  if (!gameState) return;
  if (gameState.phase === "paused" || gameState.phase === "game_over") return;

  if (gameState.phase === "round_complete") {
    const isThulla = gameState.round_result && gameState.round_result.type === "thulla";
    if (isThulla) soundThulla();
    const delay = prefs.fastMode ? 1000 : isThulla ? 2200 : 1800;
    roundTimer = setTimeout(async () => {
      const data = await apiCall("/api/finish-round", {
        game_id: gameState.game_id,
        version: gameState.version,
      });
      if (data) scheduleNextStep();
    }, delay);
    return;
  }

  if (gameState.phase === "playing" && gameState.current_player !== 0) {
    const delay = prefs.fastMode ? 280 : 750 + Math.floor(Math.random() * 550);
    botTimer = setTimeout(async () => {
      const data = await apiCall("/api/bot-move", {
        game_id: gameState.game_id,
        version: gameState.version,
      });
      if (data) {
        soundCardPlay();
        scheduleNextStep();
      }
    }, delay);
  }
}

async function startNewGame(name, difficulty) {
  clearTimers();
  selectedCard = null;
  closeModal("gameover-modal");
  closeModal("pause-modal");
  const data = await apiCall("/api/new-game", { player_name: name, difficulty });
  if (data) {
    soundWin();
    showScreen("game-screen");
    scheduleNextStep();
  }
}

// ==================== GAME OVER & STATS ====================
function showGameOverModal() {
  const rankings = gameState.rankings || [];
  const human = rankings.find((r) => r.player_index === 0);
  const titleEl = document.getElementById("gameover-title");

  if (human) {
    if (human.position === 1) {
      titleEl.textContent = "Congratulations! You Won!";
      spawnConfetti();
    } else if (human.position === 2) {
      titleEl.textContent = "Well Played! You Finished Second";
    } else if (human.position === 3) {
      titleEl.textContent = "That Was Close!";
    } else {
      titleEl.textContent = "You're the Bhabhi!";
    }
  }

  const tbody = document.getElementById("rankings-tbody");
  tbody.innerHTML = "";
  rankings.forEach((r) => {
    const tr = document.createElement("tr");
    if (r.player_index === 0) tr.className = "is-human";
    tr.innerHTML = `
      <td>${ordinal(r.position)}${r.is_bhabhi ? " (Bhabhi)" : ""}</td>
      <td>${r.name}</td>
      <td>${r.card_count}</td>
      <td>${r.thulla_given}</td>
      <td>${r.thulla_received}</td>
    `;
    tbody.appendChild(tr);
  });

  if (human && !gameState.stats_recorded) {
    stats.games += 1;
    stats.thullaGiven += human.thulla_given;
    stats.thullaReceived += human.thulla_received;
    if (human.position === 1) {
      stats.first += 1;
      stats.currentStreak += 1;
      if (stats.currentStreak > stats.bestStreak) stats.bestStreak = stats.currentStreak;
    } else {
      stats.currentStreak = 0;
      if (human.position === 2) stats.second += 1;
      else if (human.position === 3) stats.third += 1;
      else stats.bhabhi += 1;
    }
    saveStats();
    gameState.stats_recorded = true;
    localApiCall("/api/mark-stats-recorded");
  }

  openModal("gameover-modal");
}

function spawnConfetti() {
  const layer = document.getElementById("confetti-layer");
  layer.innerHTML = "";
  const colors = ["#D4AF57", "#F0D58A", "#FFFEF9", "#D7263D", "#4ade80"];
  for (let i = 0; i < 28; i++) {
    const piece = document.createElement("div");
    piece.className = "confetti-piece";
    piece.style.left = `${Math.random() * 100}%`;
    piece.style.background = colors[i % colors.length];
    piece.style.animationDelay = `${Math.random() * 1.4}s`;
    layer.appendChild(piece);
  }
}

function renderStats() {
  const grid = document.getElementById("stats-grid");
  const winPct = stats.games ? Math.round((stats.first / stats.games) * 100) : 0;
  const items = [
    ["Games Played", stats.games],
    ["Win Rate", `${winPct}%`],
    ["1st Place Wins", stats.first],
    ["2nd Place", stats.second],
    ["3rd Place", stats.third],
    ["Bhabhi Finishes", stats.bhabhi],
    ["Thulla Given", stats.thullaGiven],
    ["Thulla Received", stats.thullaReceived],
    ["Current Streak", stats.currentStreak],
    ["Best Streak", stats.bestStreak],
  ];
  grid.innerHTML = items
    .map(
      ([label, val]) =>
        `<div class="stat-card"><div class="stat-value">${val}</div><div class="stat-label">${label}</div></div>`
    )
    .join("");
}

function applyPrefsToUI() {
  document.getElementById("pref-sound").checked = prefs.sound;
  document.getElementById("pref-volume").value = prefs.volume;
  document.getElementById("pref-anim").checked = prefs.animations;
  document.getElementById("pref-fast").checked = prefs.fastMode;
  document.getElementById("pref-confirm-restart").checked = prefs.confirmRestart;
  document.getElementById("pref-sort").value = prefs.sortMode;
  document.getElementById("sound-toggle-btn").innerHTML = prefs.sound
    ? `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`
    : `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`;
  document.getElementById("fast-mode-btn").classList.toggle("active", prefs.fastMode);
  document.body.classList.toggle("no-anim", !prefs.animations);
}

// ==================== EVENT WIRING ====================
document.querySelectorAll(".diff-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".diff-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    selectedDifficulty = btn.dataset.diff;
    soundClick();
  });
});

document.getElementById("play-game-btn").addEventListener("click", () => {
  const name = document.getElementById("player-name-input").value.trim() || "Player";
  startNewGame(name, selectedDifficulty);
});

document.getElementById("mobile-play-btn").addEventListener("click", () => {
  if (selectedCard) submitPlayCard(selectedCard);
});

// Top nav buttons
document.getElementById("sound-toggle-btn").addEventListener("click", () => {
  prefs.sound = !prefs.sound;
  savePrefs();
});
document.getElementById("fast-mode-btn").addEventListener("click", () => {
  prefs.fastMode = !prefs.fastMode;
  savePrefs();
  soundClick();
});
document.getElementById("game-rules-btn").addEventListener("click", () => openModal("rules-modal"));
document.getElementById("home-rules-btn").addEventListener("click", () => openModal("rules-modal"));
document.getElementById("pause-rules-btn").addEventListener("click", () => openModal("rules-modal"));
document.getElementById("game-settings-btn").addEventListener("click", () => openModal("settings-modal"));
document.getElementById("home-settings-btn").addEventListener("click", () => openModal("settings-modal"));
document.getElementById("pause-settings-btn").addEventListener("click", () => openModal("settings-modal"));
document.getElementById("home-stats-btn").addEventListener("click", () => {
  renderStats();
  openModal("stats-modal");
});
document.getElementById("gameover-stats-btn").addEventListener("click", () => {
  renderStats();
  openModal("stats-modal");
});

// Pause / Resume / Restart
document.getElementById("pause-btn").addEventListener("click", async () => {
  clearTimers();
  await apiCall("/api/pause");
  openModal("pause-modal");
});
document.getElementById("resume-btn").addEventListener("click", async () => {
  closeModal("pause-modal");
  await apiCall("/api/resume");
  scheduleNextStep();
});
document.getElementById("restart-btn").addEventListener("click", async () => {
  if (prefs.confirmRestart && !confirm("Restart the current game?")) return;
  clearTimers();
  closeModal("pause-modal");
  const data = await apiCall("/api/restart");
  if (data) scheduleNextStep();
});
document.getElementById("main-menu-btn").addEventListener("click", () => {
  clearTimers();
  closeModal("pause-modal");
  showScreen("home-screen");
});
document.getElementById("play-again-btn").addEventListener("click", () => {
  const name = gameState ? gameState.players[0].name : "Player";
  const diff = gameState ? gameState.difficulty : selectedDifficulty;
  startNewGame(name, diff);
});
document.getElementById("gameover-menu-btn").addEventListener("click", () => {
  clearTimers();
  closeModal("gameover-modal");
  showScreen("home-screen");
});

// Settings inputs
document.getElementById("pref-sound").addEventListener("change", (e) => { prefs.sound = e.target.checked; savePrefs(); });
document.getElementById("pref-volume").addEventListener("input", (e) => { prefs.volume = Number(e.target.value); savePrefs(); });
document.getElementById("pref-anim").addEventListener("change", (e) => { prefs.animations = e.target.checked; savePrefs(); });
document.getElementById("pref-fast").addEventListener("change", (e) => { prefs.fastMode = e.target.checked; savePrefs(); });
document.getElementById("pref-confirm-restart").addEventListener("change", (e) => { prefs.confirmRestart = e.target.checked; savePrefs(); });
document.getElementById("pref-sort").addEventListener("change", (e) => {
  prefs.sortMode = e.target.value;
  savePrefs();
  if (gameState) renderGame();
});

// Reset stats
document.getElementById("reset-stats-btn").addEventListener("click", () => {
  if (!confirm("Reset all personal statistics?")) return;
  stats = { games: 0, first: 0, second: 0, third: 0, bhabhi: 0, thullaGiven: 0, thullaReceived: 0, currentStreak: 0, bestStreak: 0 };
  saveStats();
  renderStats();
});

// Close modals via data-close
document.querySelectorAll("[data-close]").forEach((el) => {
  el.addEventListener("click", () => closeModal(el.dataset.close));
});

// Init on load
applyPrefsToUI();
(async function restoreSession() {
  const data = await apiCall("/api/game-state", null, "GET");
  if (data && data.state) {
    showScreen("game-screen");
    if (data.state.phase === "paused") openModal("pause-modal");
    else scheduleNextStep();
  }
})();
