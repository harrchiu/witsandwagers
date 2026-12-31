// crypto.randomUUID needs HTTPS, so build the key from getRandomValues.
let key = localStorage.getItem("key");
if (!key) {
  key = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  localStorage.setItem("key", key);
}

const socket = io({ auth: { key } });
let state = null;
let phaseKey = null;
let editingGuess = true;
let bets = [null, null]; // one entry per betting chip: { slot, extra } or null
let selected = 0;
let lastGuess = null; // what this phone last submitted
let betsSent = 0; // counts submissions, so only the reply to the newest one matters
let betsHandled = 0;

$("name").value = localStorage.getItem("name") || "";
socket.on("connect", () => {
  $("offline").hidden = true;
  $("join-error").textContent = "";
  // Bets sent just as the connection dropped may be lost, so send them again.
  if (betsHandled !== betsSent) sendBets();
});
socket.on("seat-refused", (message) => ($("join-error").textContent = message));
socket.on("disconnect", () => ($("offline").hidden = false));

socket.on("state", (next) => {
  const before = state;
  state = next;
  const newPhase = `${state.step}|${state.you?.id}`;
  if (newPhase !== phaseKey) {
    phaseKey = newPhase;
    enterPhase();
  } else if (state.phase === "guess" && state.you) {
    if (editingGuess) {
      // Guessed in another tab on this phone.
      if (before.you.guess === null && state.you.guess !== null) editingGuess = false;
    } else if (state.you.guess === null) {
      // The server doesn't have the guess (yet), so make sure it arrives.
      state.you.guess = lastGuess;
      socket.emit("guess", lastGuess, state.step);
    }
  }
  adoptBets();
  syncTimer(state.msLeft);
  render();
});

const me = () => state.players.find((p) => p.id === state.you?.id);

function enterPhase() {
  if (state.phase === "guess") {
    const saved = state.you?.guess ?? null;
    $("guess").value = saved === null ? "" : formatNumber(saved, state.question);
    $("guess-error").textContent = "";
    editingGuess = saved === null || state.you.editing;
    lastGuess = saved;
  }
  if (state.phase === "bet" && me()) {
    betsHandled = betsSent;
    bets = [me().bets[0] || null, me().bets[1] || null];
    selected = bets[0] && !bets[1] ? 1 : 0;
  }
  window.scrollTo(0, 0);
}

function render() {
  const player = me();
  $("join").hidden = !!player;
  $("game").hidden = $("bar").hidden = !player;
  if (!player) return;

  const { phase, question, you } = state;
  $("my-name").textContent = player.name;
  $("my-name").className = `tag color-${player.color}`;
  $("my-score").textContent = chips(player.score);
  setHTML($("question"), ["lobby", "final"].includes(phase) ? "" : questionHTML());

  $("guess-form").hidden = !(phase === "guess" && editingGuess);
  $("betting").hidden = phase !== "bet";
  if (phase === "bet") renderBetting(player);

  let html = "";
  if (phase === "lobby") {
    html = `<h1>You're in!</h1><p>${player.host ? "Start the game when everyone has joined." : "Watch the big screen. The host will start the game."}</p>`;
  } else if (phase === "ready") {
    html = `<h1>Look at the big screen</h1><p class="countdown">3</p>`;
  } else if (phase === "show") {
    html = `<h1>Look at the big screen</h1>`;
  } else if (phase === "guess" && !editingGuess) {
    html = `<p>Your guess</p><p class="big">${fitNumber(you.guess, question)}</p>
      <button data-change>Change it</button>`;
  } else if (phase === "guesses") {
    html = state.slots.length > 1
      ? `<h1>Guesses are in</h1><p>Betting opens soon.</p>`
      : `<h1>Nobody guessed</h1><p>A new question is on its way.</p>`;
  } else if (phase === "closed") {
    html = `<h1>Bets are closed</h1>${state.needsAnswer ? "<p>The host is looking up the answer.</p>" : ""}${betSummary(player)}`;
  } else if (phase === "results") {
    html = resultHTML(player);
  } else if (phase === "final") {
    const place = placeOf(state.players, player);
    html = `<h1>${place === 1 ? "You win!" : `You finished #${place}`}</h1>
      <p class="big">${chips(player.score)}</p>`;
  }
  setHTML($("message"), html);

  $("host-panel").hidden = !player.host;
  if (player.host) renderControls();
}

function slotLabel(index) {
  const slot = state.slots[index];
  return slot.value === null ? "All guesses are too high" : formatNumber(slot.value, state.question);
}

// Inside of a guess row: odds, the guess, who wrote it, and this player's chips.
function slotRowHTML(index, bets, color) {
  const { value, payout, by } = state.slots[index];
  // Kept on one line: the words are as wide as about 18.5 digits.
  const tooHigh = `<span class="fit" style="--length: 18.5"><span>${slotLabel(index)}</span></span>`;
  const placed = bets.map((bet, i) => bet?.slot !== index ? "" :
    `<span class="chip color-${color}">${i + 1}</span>${bet.extra ? `<small class="extra">+${bet.extra}</small>` : ""}`);
  return `<span class="odds">${payout}:1</span>
    <span class="value">${value === null ? tooHigh : fitNumber(value, state.question)}<small>${esc(by.join(", "))}</small></span>
    <span class="placed">${placed.join("")}</span>`;
}

function betSummary(player) {
  if (!player.bets.length) return "<p>You didn't bet this round.</p>";
  return player.bets
    .map((b) => `<p>${slotLabel(b.slot)} at ${state.slots[b.slot].payout}:1${b.extra ? `, with ${b.extra} extra` : ""}</p>`)
    .join("");
}

function resultHTML(player) {
  const { answer, scores, winner } = state.results;
  const r = scores[player.id] || { bonus: 0, delta: 0 };
  const why = winner === 0
    ? "Every guess was over, so “All guesses are too high” wins."
    : `${slotLabel(winner)} wins: the closest guess without going over.`;
  return `<div><p>The answer</p><p class="big">${fitNumber(answer, state.question)}</p></div>
    <p>${why}</p>
    <div class="slot-list">${state.slots.map((_, i) => `
      <div class="slot-row ${i === winner ? "winner" : "loser"}">
        ${slotRowHTML(i, player.bets, player.color)}
      </div>`).join("")}</div>
    <h1>${r.delta ? `${signed(r.delta)} this round` : "No change this round"}</h1>
    <ul class="breakdown">${resultLines(player, winner, r.bonus).map(([text, detail, amount]) =>
      `<li><span>${text}<small>${detail}</small></span><b>${signed(amount)}</b></li>`).join("")}
      <li class="total"><span>You now have</span><b>${chips(player.score)}</b></li></ul>`;
}

// One line per thing that changed (or didn't change) the player's score.
function resultLines(player, winner, bonus) {
  const lines = [];
  const { guess } = state.you;
  if (bonus) lines.push([`Your guess, ${slotLabel(winner)}, won`, "Bonus for the winning guess", bonus]);
  else if (guess != null) lines.push([`Your guess, ${formatNumber(guess, state.question)}, didn't win`, "No bonus", 0]);
  else lines.push(["You didn't guess", "No bonus", 0]);

  player.bets.forEach(({ slot, extra }, i) => {
    const { payout } = state.slots[slot];
    const name = `Chip ${i + 1} on ${slot === 0 ? `“${slotLabel(slot)}”` : slotLabel(slot)}`;
    if (slot === winner) {
      const stake = extra ? `(1 chip + ${extra} extra) × ${payout}` : `1 chip × ${payout}`;
      lines.push([`${name} won`, stake, (1 + extra) * payout]);
    } else {
      lines.push([`${name} lost`, extra ? `Lost ${extra} extra, betting chip comes back` : "Betting chip comes back", -extra]);
    }
  });
  if (!player.bets.length) lines.push(["You didn't bet", "", 0]);
  return lines;
}

// ---------- Betting ----------

const extraTotal = () => bets.reduce((sum, b) => sum + (b ? b.extra : 0), 0);

function renderBetting(player) {
  const spare = player.score - extraTotal();
  setHTML($("my-chips"), bets.map((bet, i) => `
    <div class="chip-card ${i === selected ? "selected" : ""}">
      <button class="pick" data-chip="${i}" aria-pressed="${i === selected}">
        <span class="chip color-${player.color}">${i + 1}</span>
        <span>${bet ? `${slotLabel(bet.slot)} (${state.slots[bet.slot].payout}:1)` : "Not placed"}</span>
      </button>
      ${bet && player.score > 0 ? `
        <div class="stepper">
          <button data-chip="${i}" data-add="-5" ${bet.extra ? "" : "disabled"}>−5</button>
          <button data-chip="${i}" data-add="-1" ${bet.extra ? "" : "disabled"}>−1</button>
          <span>+${bet.extra} extra</span>
          <button data-chip="${i}" data-add="1" ${spare ? "" : "disabled"}>+1</button>
          <button data-chip="${i}" data-add="5" ${spare ? "" : "disabled"}>+5</button>
          <button data-chip="${i}" data-add="all" ${spare ? "" : "disabled"}>All</button>
        </div>` : ""}
    </div>`).join(""));

  $("hint").textContent = `Tap a guess to place chip ${selected + 1}.` +
    (player.score > 0 ? ` ${chips(spare)} left to add.` : "");

  setHTML($("slots"), state.slots.map((_, i) => `
    <button class="slot-row" data-slot="${i}">
      ${slotRowHTML(i, bets, player.color)}
    </button>`).join(""));
}

function sendBets() {
  const sent = ++betsSent;
  socket.emit("bets", bets.filter(Boolean), state.step, () => {
    if (sent !== betsSent) return;
    betsHandled = sent;
    adoptBets();
    render();
  });
  render();
}

// Shows what the server has, such as bets placed in another tab, unless this
// phone's own latest change is still on its way.
function adoptBets() {
  if (state.phase !== "bet" || !me() || betsHandled !== betsSent) return;
  const saved = me().bets;
  if (JSON.stringify(saved) === JSON.stringify(bets.filter(Boolean))) return;
  bets = [saved[0] || null, saved[1] || null];
  if (bets[selected] && !bets[1 - selected]) selected = 1 - selected;
}

$("slots").addEventListener("click", (e) => {
  const button = e.target.closest("[data-slot]");
  if (!button) return;
  bets[selected] = { slot: Number(button.dataset.slot), extra: bets[selected]?.extra || 0 };
  if (!bets[1 - selected]) selected = 1 - selected;
  sendBets();
});

$("my-chips").addEventListener("click", (e) => {
  const button = e.target.closest("[data-chip]");
  if (!button) return;
  const i = Number(button.dataset.chip);
  // Adding extra chips keeps the selection, so the next tap still places the other chip.
  if (!button.dataset.add) {
    selected = i;
    return render();
  }
  const max = bets[i].extra + me().score - extraTotal();
  const want = button.dataset.add === "all" ? max : bets[i].extra + Number(button.dataset.add);
  bets[i] = { ...bets[i], extra: Math.min(max, Math.max(0, want)) };
  sendBets();
});

// ---------- Joining and guessing ----------

$("join").addEventListener("submit", (e) => {
  e.preventDefault();
  const name = $("name").value.trim();
  localStorage.setItem("name", name);
  socket.emit("join", name, (error) => ($("join-error").textContent = error || ""));
});

addCommasWhileTyping($("guess"));

function submitGuess() {
  const value = parseNumber($("guess").value);
  $("guess-error").textContent = value === null ? "Enter a number." : "";
  if (value === null) return;
  lastGuess = value;
  socket.emit("guess", value, state.step);
  state.you.guess = value;
  editingGuess = false;
  $("guess").blur();
  render();
}

$("guess-form").addEventListener("submit", (e) => {
  e.preventDefault();
  submitGuess();
});

$("message").addEventListener("click", (e) => {
  if (!e.target.closest("[data-change]")) return;
  editingGuess = true;
  socket.emit("edit-guess", state.step);
  render();
  $("guess").focus();
});

// Time's up: send whatever number was typed but not submitted.
setInterval(() => {
  if (state?.phase !== "guess" || !me() || !editingGuess || timerEnd === null) return;
  if (Date.now() >= timerEnd && parseNumber($("guess").value) !== null) submitGuess();
}, 100);
