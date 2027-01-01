// Host controls, shared by the big screen and any phone made host.
// Uses the page's `socket` and `state`.
$("host-controls").innerHTML = `
  <div id="seat-requests"></div>
  <form id="answer-form" hidden>
    <input id="late-answer" placeholder="Correct answer" aria-label="Correct answer" inputmode="decimal" autocomplete="off">
    <button class="primary">Reveal answer</button>
    <span id="late-error" class="error" role="alert"></span>
  </form>
  <div id="mode" role="group" aria-label="Game mode" hidden>
    <button data-mode="trivia">Trivia</button>
    <button data-mode="shapes">Shapes</button>
    <button data-mode="dots">Dots</button>
  </div>
  <div id="controls"></div>
  <div id="bet-time" hidden>
    <span>Betting time</span>
    <button data-step="-5" aria-label="5 seconds less">−5</button>
    <b id="bet-seconds"></b>
    <button data-step="5" aria-label="5 seconds more">+5</button>
  </div>
  <label id="hide-bets" hidden><input type="checkbox"> Hide bets on the big screen for the last 10 seconds</label>
  <details id="custom" hidden>
    <summary>Ask your own question</summary>
    <form id="custom-form">
      <input id="custom-question" placeholder="Question" aria-label="Question" maxlength="300" autocomplete="off" required>
      <input id="custom-answer" class="masked" placeholder="Answer (hidden)" aria-label="Answer" inputmode="decimal" autocomplete="off">
      <button value="now">Ask with this answer</button>
      <button value="later">Ask, answer later</button>
      <span id="custom-error" class="error" role="alert"></span>
    </form>
  </details>
`;

// New buttons appear where the last ones were, so they stay disabled for a
// moment. Otherwise a double-click would press the next step's button too.
const BUTTON_PAUSE_MS = 600;
let pausedStep = null;
let paused = false;
let pauseTimer = null;
function pauseOnNewStep() {
  if (state.step === pausedStep) return;
  pausedStep = state.step;
  paused = true;
  clearTimeout(pauseTimer);
  pauseTimer = setTimeout(() => {
    paused = false;
    renderControls();
  }, BUTTON_PAUSE_MS);
}

function renderControls() {
  pauseOnNewStep();
  const { phase, round, rounds, players } = state;
  setHTML($("controls"), buttons().map(([action, label, primary]) =>
    `<button data-action="${action}" class="${primary ? "primary" : ""}" ${paused ? "disabled" : ""}>${label}</button>`).join(""));
  setHTML($("seat-requests"), state.seatRequests.map(({ id, name }) =>
    `<p>Someone wants to rejoin as <b>${esc(name)}</b>
      <button data-seat="allowSeat" data-id="${id}">Let them in</button>
      <button data-seat="refuseSeat" data-id="${id}">No</button></p>`).join(""));
  const askAnswer = phase === "closed" && state.needsAnswer;
  if (askAnswer && $("answer-form").hidden) {
    $("answer-form").reset();
    $("late-error").textContent = "";
    $("answer-form").hidden = false;
    if (document.body.classList.contains("host")) $("late-answer").focus();
  }
  $("answer-form").hidden = !askAnswer;
  $("bet-time").hidden = !["lobby", "guess", "guesses", "results"].includes(phase);
  $("bet-seconds").textContent = `${state.betSeconds}s`;
  $("mode").hidden = $("hide-bets").hidden = phase !== "lobby";
  $("hide-bets").firstChild.checked = state.hideBets;
  for (const button of $("mode").children) button.setAttribute("aria-pressed", button.dataset.mode === state.mode);
  $("custom").hidden = !(state.mode === "trivia" && players.length && (phase === "lobby" || (phase === "results" && round < rounds)));
}

function buttons() {
  const { phase, players, slots, round, rounds, mode } = state;
  const different = { shapes: "Different shapes", dots: "Different dots" }[mode] || "Different question";
  switch (phase) {
    case "lobby": return players.length ? [["next", "Start game", true]] : [];
    case "guess": return [["endGuessing", "Stop guessing", true], ["skip", different]];
    case "guesses": return slots.length > 1 ? [["startBetting", "Start betting", true]] : [["skip", different, true]];
    case "ready":
    case "show": return [];
    case "bet": return [["addBetTime", "+10 seconds"], ["endBetting", "Close bets", true]];
    case "closed": return state.needsAnswer ? [["skip", "Can't find it? Different question"]] : [["reveal", "Reveal answer", true]];
    case "results": return round < rounds ? [["next", mode === "trivia" ? "Next question" : "Next round", true], ["finish", "End game now"]] : [["finish", "Final scores", true]];
    case "final": return [["newGame", "Play again", true]];
  }
}

$("controls").addEventListener("click", (e) => {
  const button = e.target.closest("[data-action]");
  if (button) socket.emit("host", button.dataset.action, null, state.step);
});

$("seat-requests").addEventListener("click", (e) => {
  const button = e.target.closest("[data-seat]");
  if (button) socket.emit("host", button.dataset.seat, Number(button.dataset.id));
});

$("mode").addEventListener("click", (e) => {
  const button = e.target.closest("[data-mode]");
  if (button) socket.emit("host", "setMode", button.dataset.mode);
});

$("hide-bets").addEventListener("change", (e) => socket.emit("host", "setHideBets", e.target.checked));

$("bet-time").addEventListener("click", (e) => {
  const button = e.target.closest("[data-step]");
  if (button) socket.emit("host", "setBetSeconds", state.betSeconds + Number(button.dataset.step));
});

addCommasWhileTyping($("late-answer"));
$("answer-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const answer = parseNumber($("late-answer").value);
  $("late-error").textContent = answer === null ? "Enter a number." : "";
  if (answer !== null) socket.emit("host", "reveal", answer, state.step);
});

$("custom-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const later = e.submitter?.value === "later";
  const answer = later ? null : parseNumber($("custom-answer").value);
  const missing = !later && answer === null;
  $("custom-error").textContent = missing ? "Enter a number, or choose “Ask, answer later”." : "";
  if (missing) return;
  socket.emit("host", "next", { question: $("custom-question").value, answer }, state.step);
  e.target.reset();
  $("custom").open = false;
});
