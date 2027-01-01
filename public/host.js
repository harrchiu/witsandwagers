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
  clearTimeout(hideTimer);
  if (state.phase === "bet" && state.hideBets) hideTimer = setTimeout(render, state.msLeft - HIDE_BETS_MS);
});

// Bets come back when betting closes, or if the host adds time.
const HIDE_BETS_MS = 10000;
let hideTimer = null;
const betsHidden = () => state.phase === "bet" && state.hideBets && timerEnd - Date.now() <= HIDE_BETS_MS;
socket.on("disconnect", () => ($("round").textContent = "Server disconnected"));

function render() {
  const { phase, round, rounds, players } = state;
  $("round").textContent = round ? `${state.mode === "trivia" ? "Question" : "Round"} ${round} of ${rounds}` : "Wits & Wagers";
  const join = joinOptions[joinChoice];
  $("join-url").textContent = phase !== "lobby" && join ? `Join: ${join.url.replace("http://", "")}` : "";
  setHTML($("question"), { lobby: "Join on your phone", ready: "Get ready", final: "Final scores" }[phase] ?? questionHTML());
  document.body.classList.toggle("showing", phase === "show");

  $("status").textContent = statusText();

  setHTML($("stage"), stageHTML());
  setHTML($("players"), phase === "final" ? "" : ranked(players).map(playerHTML).join(""));
  $("phone-hint").hidden = !(phase === "lobby" && players.length && !players.some((p) => p.host));
  renderControls();
  fitScreen();
}

// Sizes everything from the window. The top bar and footer always stay on
// screen; the question and the rows below it grow into the space that's left.
function fitScreen() {
  if (!state) return;
  const main = document.querySelector("main");
  const mat = document.querySelector(".mat");
  const width = window.innerWidth;
  const height = window.innerHeight;
  const set = (name, px) => document.body.style.setProperty(name, `${px}px`);
  // Sets `name` to the biggest size up to `max` that still fits.
  const grow = (name, min, max, fits) => {
    set(name, max);
    if (fits()) return max;
    for (let i = 0; i < 9; i++) {
      const middle = (min + max) / 2;
      set(name, middle);
      if (fits()) min = middle;
      else max = middle;
    }
    set(name, min);
    return min;
  };
  if (mat) mat.style.height = "";

  // Everything scales from this. Narrow windows wrap text before it gets tiny.
  const unit = Math.max(8, Math.min(height / 36, Math.max(width / 65, 16)));
  const bars = () => document.querySelector("header").offsetHeight + document.querySelector("footer").offsetHeight;
  grow("--page", 8, unit, () => bars() <= height * 0.4);

  const mainFits = () => main.scrollHeight <= main.clientHeight;
  const isLobby = state.phase === "lobby";
  const rows = mat || document.querySelector(".final");
  let size;
  // On a crowded board the question gives up space until the rows are readable.
  for (const scale of rows ? [2.4, 2, 1.7, 1.4, 1.2] : [2.4]) {
    set("--content", 8);
    grow("--question", 10, unit * scale, () => $("question").offsetHeight <= main.clientHeight * (rows ? 0.27 : 0.45));
    size = grow("--content", isLobby ? 80 : 10, isLobby ? height * 0.52 : Math.max(10, unit * 1.45), mainFits);
    if (size >= unit * 1.15) break;
  }

  // Spread the rows over any space left, up to a comfortable row height.
  if (mat) {
    const used = [...main.children].reduce((sum, el) => sum + el.offsetHeight, 0);
    const style = getComputedStyle(main);
    const free = main.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom) - parseFloat(style.rowGap) - used;
    const target = Math.min(mat.offsetHeight + free, state.slots.length * size * 2.6);
    if (target > mat.offsetHeight) mat.style.height = `${Math.floor(target)}px`;
  }
}
window.addEventListener("resize", fitScreen);
// Catches the footer changing by itself, such as opening "Ask your own question".
new ResizeObserver(fitScreen).observe(document.querySelector("footer"));

function statusText() {
  if (state.slots.length < 2) return "";
  return {
    guesses: "Talk it over, then bet on the best guess",
    bet: betsHidden() ? "Place your bets. They're hidden until time's up." : "Place your bets",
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
  if (phase === "ready") return `<p class="countdown">3</p>`;
  if (phase === "show") return state.scene ? sceneHTML(state.scene) : "";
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

  // The arrow runs beside the guesses only, not the "too high" row above them.
  const arrow = slots.length > 2
    ? `<div class="arrow" style="grid-row: 2 / span ${slots.length - 1}"><span>Lower</span><i></i><span>Higher</span></div>`
    : "";
  const answer = results ? `<p class="status answer">Answer: <strong>${formatNumber(results.answer, question)}</strong></p>` : "";
  return `${answer}<div class="mat">${arrow}${slots.map((slot, i) => {
    const bets = betsHidden() ? [] : players.flatMap((p) => p.bets.filter((b) => b.slot === i).map((b) =>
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
