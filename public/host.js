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
  const { phase, round, rounds, players, slots } = state;
  $("round").textContent = round ? `Question ${round} of ${rounds}` : "Wits & Wagers";
  const join = joinOptions[joinChoice];
  $("join-url").textContent = phase !== "lobby" && join ? `Join: ${join.url.replace("http://", "")}` : "";
  $("question").textContent = phase === "lobby" ? "Join on your phone" : phase === "final" ? "Final scores" : state.question;

  $("status").textContent = statusText();
  document.body.classList.toggle("crowded", slots.length >= 7 && phase !== "final");

  setHTML($("stage"), stageHTML());
  setHTML($("players"), phase === "final" ? "" : ranked(players).map(playerHTML).join(""));
  $("phone-hint").hidden = !(phase === "lobby" && players.length && !players.some((p) => p.host));
  renderControls();
  fitRows();
}

// Shrinks the guess rows (or the lobby QR code) just enough for the whole page
// to fit on screen. Repeats because rows with many bets can wrap and stay tall.
function fitRows() {
  const root = document.body.style;
  root.removeProperty("--row");
  root.removeProperty("--qr");
  const overflow = () => document.documentElement.scrollHeight - window.innerHeight;
  const qr = document.querySelector(".join-panel img");
  if (qr) {
    if (overflow() > 0) root.setProperty("--qr", `${Math.max(180, qr.offsetHeight - overflow())}px`);
  } else if (document.querySelector(".mat")) {
    for (let row = 76; overflow() > 0 && row > 34; ) {
      row = Math.max(34, row - Math.max(1, overflow() / state.slots.length));
      root.setProperty("--row", `${row}px`);
    }
  }
}
window.addEventListener("resize", fitRows);

function statusText() {
  if (state.slots.length < 2) return "";
  return {
    guesses: "Talk it over, then bet on the best guess",
    bet: "Place your bets",
    closed: state.needsAnswer ? "Bets are closed. Look up the answer and enter it below." : "Bets are closed",
  }[state.phase] || "";
}

function playerHTML(p) {
  const delta = state.results?.scores[p.id]?.delta;
  const canManage = ["lobby", "results"].includes(state.phase); // hidden mid-round to save space
  const ready = state.phase === "guess" && p.guessed;
  return `<li class="${p.online ? "" : "offline"} ${ready ? "ready" : ""}">
    <span class="tag color-${p.color}">${ready ? "✓ " : ""}${esc(p.name)}</span>
    <b>${p.score}</b>
    ${delta ? `<em class="${delta > 0 ? "up" : "down"}">${signed(delta)}</em>` : ""}
    ${canManage ? `<button data-host="${p.id}" class="star" aria-pressed="${p.host}" title="${p.host ? "Stop hosting from this phone" : "Host from this phone"}"
      aria-label="${p.host ? `Stop ${esc(p.name)} hosting` : `Make ${esc(p.name)} a host`}">${p.host ? "★" : "☆"}</button>
    <button data-kick="${p.id}" title="Remove player" aria-label="Remove ${esc(p.name)}">×</button>` : ""}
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
    return `<ol class="final ${players.length > 7 ? "long" : ""}">${ranked(players).map((p) =>
      `<li class="${placeOf(players, p) === 1 ? "first" : ""}"><span>${placeOf(players, p)}</span>
        <span>${esc(p.name)}</span><b>${p.score}</b></li>`).join("")}</ol>`;
  }
  if (slots.length < 2) return `<p class="status">Nobody guessed. Try a different question.</p>`;

  // The arrow runs beside the guesses only, not the "too high" row above them.
  const arrow = slots.length > 2
    ? `<div class="arrow" style="grid-row: 2 / span ${slots.length - 1}"><span>Lower</span><i></i><span>Higher</span></div>`
    : "";
  const answer = results ? `<p class="status">Answer: <strong>${formatNumber(results.answer, question)}</strong></p>` : "";
  return `${answer}<div class="mat">${arrow}${slots.map((slot, i) => {
    const bets = players.flatMap((p) => p.bets.filter((b) => b.slot === i).map((b) =>
      `<li class="color-${p.color}">${esc(p.name)}${b.extra ? ` <b>+${b.extra}</b>` : ""}</li>`));
    const outcome = results ? (results.winner === i ? "winner" : "loser") : "";
    return `<section class="slot ${outcome}">
      <span class="odds">${slot.payout}:1</span>
      <strong class="${slot.value === null ? "words" : ""}">${slot.value === null ? "All guesses are too high" : fitNumber(slot.value, question)}</strong>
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

$("players").addEventListener("click", (e) => {
  const star = e.target.closest("[data-host]");
  if (star) return socket.emit("host", "toggleHost", Number(star.dataset.host));
  const button = e.target.closest("[data-kick]");
  if (!button) return;
  const player = state.players.find((p) => p.id === Number(button.dataset.kick));
  if (player && confirm(`Remove ${player.name} and their score?`)) socket.emit("host", "kick", player.id);
});
