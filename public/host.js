const token = new URLSearchParams(location.search).get("token") || "";
const socket = io({ auth: { token } });
let joinOptions = []; // [{ url, qr, local }], best guess first
let joinChoice = 0;
let state = null;

socket.on("bad-token", () => {
  $("question").textContent = "This host link isn't valid";
  setHTML($("stage"), "<p>Open the host link printed in the terminal. It changes each time the server starts.</p>");
});
socket.on("join-options", (options) => {
  joinOptions = options;
  joinChoice = 0;
  if (state) render();
});
socket.on("state", (next) => {
  state = next;
  syncTimer(state.msLeft);
  render();
});
socket.on("disconnect", () => ($("round").textContent = "Server disconnected"));

function render() {
  const { phase, round, rounds, players } = state;
  $("round").textContent = round ? `Question ${round} of ${rounds}` : "Wits & Wagers";
  const join = joinOptions[joinChoice];
  $("join-url").textContent = phase !== "lobby" && join ? `Join: ${join.url.replace("http://", "")}` : "";
  $("question").textContent = phase === "lobby" ? "Join on your phone" : phase === "final" ? "Final scores" : state.question;

  setHTML($("stage"), stageHTML());
  setHTML($("players"), phase === "final" ? "" : ranked(players).map(playerHTML).join(""));
  setHTML($("controls"), buttons().map(([action, label, primary]) =>
    `<button data-action="${action}" class="${primary ? "primary" : ""}">${label}</button>`).join(""));
  const askAnswer = phase === "closed" && state.needsAnswer;
  if (askAnswer && $("answer-form").hidden) {
    $("answer-form").reset();
    $("late-error").textContent = "";
    $("answer-form").hidden = false;
    $("late-answer").focus();
  }
  $("answer-form").hidden = !askAnswer;
  $("bet-time").hidden = !["lobby", "guess", "guesses", "results"].includes(phase);
  $("bet-seconds").textContent = `${state.betSeconds}s`;
  $("custom").hidden = !(players.length && (phase === "lobby" || (phase === "results" && round < rounds)));
}

function buttons() {
  const { phase, players, slots, round, rounds } = state;
  switch (phase) {
    case "lobby": return players.length ? [["next", "Start game", true]] : [];
    case "guess": return [["endGuessing", "Stop guessing", true], ["skip", "Different question"]];
    case "guesses": return slots.length > 1 ? [["startBetting", "Start betting", true]] : [["skip", "Different question", true]];
    case "bet": return [["endBetting", "Close bets", true]];
    case "closed": return state.needsAnswer ? [["skip", "Can't find it? Different question"]] : [["reveal", "Reveal answer", true]];
    case "results": return round < rounds ? [["next", "Next question", true], ["finish", "End game now"]] : [["finish", "Final scores", true]];
    case "final": return [["newGame", "Play again", true]];
  }
}

function playerHTML(p) {
  const delta = state.results?.scores[p.id]?.delta;
  const ready = state.phase === "guess" && p.guessed;
  return `<li class="${p.online ? "" : "offline"} ${ready ? "ready" : ""}">
    <span class="tag color-${p.color}">${ready ? "✓ " : ""}${esc(p.name)}</span>
    <b>${p.score}</b>
    ${delta ? `<em class="${delta > 0 ? "up" : "down"}">${signed(delta)}</em>` : ""}
    <button data-kick="${p.id}" title="Remove player" aria-label="Remove ${esc(p.name)}">×</button>
  </li>`;
}

function stageHTML() {
  const { phase, players, slots, results, question } = state;
  if (phase === "lobby") {
    const join = joinOptions[joinChoice];
    if (!join) return "";
    if (join.local) return `<p class="status">This laptop isn't on Wi-Fi. Connect it, then refresh this page.</p>`;
    return `<div class="join-panel"><img src="${join.qr}" alt="QR code to join">
      <div><p>Join the same Wi-Fi, then scan with your camera or go to</p><p class="url">${esc(join.url)}</p>
      <p>${players.length ? `${players.length} joined` : "Waiting for players…"}</p>
      ${joinOptions.length > 1 ? `<button data-next-address>Page won't load? Try another address (${joinChoice + 1} of ${joinOptions.length})</button>` : ""}</div></div>`;
  }
  if (phase === "guess") {
    return `<p class="status">${players.filter((p) => p.guessed).length} of ${players.length} guesses in</p>
      <p>Closest without going over wins.</p>`;
  }
  if (phase === "final") {
    return `<ol class="final">${ranked(players).map((p) =>
      `<li class="${placeOf(players, p) === 1 ? "first" : ""}"><span>${placeOf(players, p)}</span>
        <span>${esc(p.name)}</span><b>${p.score}</b></li>`).join("")}</ol>`;
  }
  if (slots.length < 2) return `<p class="status">Nobody guessed. Try a different question.</p>`;

  const status = {
    guesses: "Talk it over, then bet on the best guess.",
    bet: "Place your bets",
    closed: state.needsAnswer ? "Bets are closed. Look up the answer and enter it below." : "Bets are closed",
    results: results && `Answer: <strong>${formatNumber(results.answer, question)}</strong>`,
  }[phase];
  return `<p class="status">${status}</p><div class="mat">${slots.map((slot, i) => {
    const bets = players.flatMap((p) => p.bets.filter((b) => b.slot === i).map((b) =>
      `<li class="color-${p.color}">${esc(p.name)}${b.extra ? ` <b>+${b.extra}</b>` : ""}</li>`));
    const outcome = results ? (results.winner === i ? "winner" : "loser") : "";
    return `<section class="slot ${outcome}">
      <span class="odds">${slot.payout}:1</span>
      <strong class="${slot.value === null ? "words" : ""}">${slot.value === null ? "All guesses too high" : formatNumber(slot.value, question)}</strong>
      <small>${esc(slot.by.join(", "))}</small>
      <ul>${bets.join("")}</ul>
    </section>`;
  }).join("")}</div>`;
}

$("stage").addEventListener("click", (e) => {
  if (!e.target.closest("[data-next-address]")) return;
  joinChoice = (joinChoice + 1) % joinOptions.length;
  render();
});

$("controls").addEventListener("click", (e) => {
  const button = e.target.closest("[data-action]");
  if (button) socket.emit("host", button.dataset.action);
});

$("bet-time").addEventListener("click", (e) => {
  const button = e.target.closest("[data-step]");
  if (button) socket.emit("host", "setBetSeconds", state.betSeconds + Number(button.dataset.step));
});

$("players").addEventListener("click", (e) => {
  const button = e.target.closest("[data-kick]");
  if (!button) return;
  const player = state.players.find((p) => p.id === Number(button.dataset.kick));
  if (player && confirm(`Remove ${player.name} and their score?`)) socket.emit("host", "kick", player.id);
});

$("answer-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const answer = parseNumber($("late-answer").value);
  $("late-error").textContent = answer === null ? "Enter a number." : "";
  if (answer !== null) socket.emit("host", "reveal", answer);
});

$("custom-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const later = e.submitter?.value === "later";
  const answer = later ? null : parseNumber($("custom-answer").value);
  const missing = !later && answer === null;
  $("custom-error").textContent = missing ? "Enter a number, or choose “Ask, answer later”." : "";
  if (missing) return;
  socket.emit("host", "next", { question: $("custom-question").value, answer });
  e.target.reset();
  $("custom").open = false;
});
