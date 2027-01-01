const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private browsing */ } },
};
let key = store.get("omr-key");
if (!key) {
  key = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
  store.set("omr-key", key);
}
const socket = io({ auth: { key }, reconnectionDelay: 300, reconnectionDelayMax: 1500 });
const stage = $("stage");
const buzz = (pattern) => navigator.vibrate?.(pattern);
const me = () => state.players.find((p) => p.id === state.you);
const send = (msg) => socket.emit("play", msg, state.round);

let chosenFace = store.get("omr-face");
let goSeenAt = null; // Quick Draw: when this phone heard GO
let unsentTaps = 0;
let before = null;

// Buttons marked data-tap act the moment they're touched. data-do buttons act on release.
const tapButton = (label, cls = "") => `<button class="slab ${cls}" data-tap="1">${label}</button>`;
const people = (ids, mine) => `<div class="grid">${ids.map((id) =>
  `<button data-do="send" data-value='"${id}"' class="${mine === id ? "on" : ""}" ${mine ? "disabled" : ""}>${face(id)}<b>${id === state.you ? "Me" : name(id)}</b></button>`).join("")}</div>`;
const numbers = (from, to, mine) => `<div class="grid numbers">${Array.from({ length: to - from + 1 }, (_, i) => i + from).map((n) =>
  `<button data-do="send" data-value="${n}" class="${mine === n ? "on" : ""}" ${mine !== null ? "disabled" : ""}>${n}</button>`).join("")}</div>`;
const note = (text) => `<p class="note">${text}</p>`;

const play = {
  brawl(v) {
    const at = (sq) => Object.keys(v.pos).find((id) => v.pos[id] === sq);
    return `<h1>${PIECE_ICONS[v.piece]} You're a ${v.piece}</h1><div class="board" style="--n:${v.size}">${Array.from({ length: v.size ** 2 }, (_, i) => {
      const who = at(i);
      return `<button data-square="${i}" class="${(i + Math.floor(i / v.size)) % 2 ? "dark" : ""} ${v.moves.includes(i) ? "legal" : ""} ${who === state.you ? "me" : ""}">${who ? person(who).face : v.gems.includes(i) ? "💎" : ""}</button>`;
    }).join("")}</div>${note(`Tap a lit square. 💎 is 10, landing on someone is 20. You have ${v.points[state.you]}.`)}`;
  },
  pop: (v) => (state.you in v.banked
    ? `<h1 class="huge">${v.banked[state.you]}</h1>${note("Banked. Now watch the greedy ones.")}`
    : `<div class="huge" data-live="pop">10</div>${tapButton("Bank it")}`),
  lone: (v) => `<h1>Pick a number nobody else will</h1>${numbers(1, v.max, v.mine)}${note(v.mine ? "Locked in. Say nothing. Or lie." : "Higher is worth more.")}`,
  stop: (v) => (v.done ? `<h1>Stopped.</h1>${note("Keep a straight face.")}` : `<h1>Stop at ${seconds(v.target)}</h1>${tapButton("Stop")}`),
  draw: (v) => (v.mine === "early" ? `<h1>Too early!</h1>${note("It was a trap.")}`
    : v.mine ? `<h1 class="huge">${seconds(v.mine, 3)}</h1>` : `<h1>Watch the TV</h1>${tapButton("Tap on GO")}`),
  bomb: (v) => (v.out.includes(state.you) ? `<h1 class="huge">💥</h1>${note("You're toast.")}`
    : v.holders.includes(state.you) ? `<h1>💣 You have it! Earning points…</h1>
      <div class="grid">${v.targets.map((id) => `<button data-pass="${id}">${face(id)}<b>${name(id)}</b></button>`).join("")}</div>`
    : `<h1>${list(v.holders.map(name))} ${v.holders.length > 1 ? "have bombs" : "has the bomb"}</h1>${note("Be ready. It might come to you.")}`),
  steal: (v) => (v.partners.length ? `<h1>You and ${list(v.partners.map(name))}</h1>
    <div class="two"><button data-do="send" data-value="false" class="${v.mine === false ? "on" : ""}">🤝<b>Split</b></button>
    <button data-do="send" data-value="true" class="${v.mine === true ? "on" : ""}">🐍<b>Steal</b></button></div>
    ${note(v.mine === null ? "If you don't choose, you split." : "You can still change your mind.")}`
    : `<h1>Nobody left to pair with</h1>${note("You get 50 for free.")}`),
  tug: () => tapButton("Pull!", "pull"),
  likely: (v) => `<h1>Most likely to ${esc(v.prompt)}</h1>${people(v.choices, v.mine)}`,
  faker: (v) => (v.stage === "answer" ? `<h1>${esc(v.yours)}</h1>${numbers(0, 10, v.mine)}${note(v.mine === null ? "Don't let anyone see your question." : "Locked in.")}`
    : `<h1>Who's the faker?</h1>${people(v.choices, v.mine)}${note(v.yours === v.question ? "You had the real question." : `It's you. You were asked “${esc(v.yours)}” Act normal.`)}`),
};

const isIn = () => state.playing?.includes(state.you);

function render() {
  const p = me();
  if (state.phase === "lobby") {
    return `<h1>You're in, ${esc(p.name)}.</h1>${note("The host starts the game from the big screen.")}`;
  }
  if (state.phase === "pick") {
    if (state.pick.by !== p.id) return `<h1>${name(state.pick.by)} is picking the next game</h1>${note("Last place gets to choose.")}`;
    return `<h1>You pick the next game</h1><div class="options">${state.pick.options.map((g) =>
      `<button data-do="pick" data-value="${g.id}" style="background:${g.color}"><b>${esc(g.name)}</b><span>${esc(g.rule)}</span></button>`).join("")}</div>`;
  }
  if (state.phase === "intro") return `<h1 class="name">${esc(state.game.name)}</h1><p class="rule">${esc(state.game.rule)}</p>`;
  if (state.phase === "play") return isIn() && state.view ? play[state.game.id](state.view) : `<h1>You're in from the next game</h1>`;
  if (state.phase === "reveal") {
    if (!isIn()) return `<h1>Eyes on the TV</h1>`;
    return `<div class="result"><div class="huge">${p.gain ? `+${p.gain}` : "0"}</div>${note(p.gain ? any(["Nice.", "Keep going.", "They noticed."]) : any(["Ouch.", "Shake it off.", "Blame the Wi-Fi."]))}</div>`;
  }
  if (state.phase === "board") {
    const place = 1 + state.players.filter((o) => o.score > p.score).length;
    const ahead = ranked().filter((o) => o.score > p.score).at(-1);
    return `<div class="huge">${place === 1 ? "👑" : `#${place}`}</div>${note(ahead ? `${ahead.score - p.score} behind ${esc(ahead.name)}` : "You're in the lead. Everyone knows.")}`;
  }
  if (state.phase === "final") {
    const f = state.final;
    const law = f.winners[0] === p.id && !state.law
      ? `<h1>You won. Make a law.</h1><div class="options">${f.laws.map((l, i) => `<button data-do="law" data-value="${i}"><span>${esc(l)}</span></button>`).join("")}</div>`
      : `<h1>${f.winners.includes(p.id) ? "You won 👑" : `${list(f.winners.map(name))} won`}</h1>${f.winners.includes(p.id) ? "" : note(`${person(f.winners[0]).score - p.score} points short.`)}`;
    return `${law}<button class="slab" data-do="again" ${f.again.includes(p.id) ? "disabled" : ""}>${f.again.includes(p.id) ? "You're in" : "One more round"}</button>`;
  }
  if (state.phase === "midnight") return `<div class="huge" data-live="midnight"></div>`;
  return `<h1>Paused</h1>${note(`${esc(state.pauseBy || "Someone")} needed a minute.`)}`;
}

// Same line for the whole result screen, even if the page redraws.
const any = (lines) => lines[state.round % lines.length];

function draw() {
  paint();
  const p = me();
  $("join").hidden = Boolean(p);
  $("bar").hidden = !p;
  stage.hidden = !p;
  $("reactions").hidden = !p || state.phase === "play" || state.phase === "pick";
  if (!p) return drawFaces();
  setHTML($("me"), `${p.face} <b>${esc(p.name)}</b> ${p.crowns ? `👑${p.crowns} ` : ""}${state.phase === "lobby" ? "" : p.score}`);
  $("pause").textContent = state.pauseBy ? "Resume" : "Pause";
  $("pause").hidden = ["lobby", "midnight"].includes(state.phase);
  setHTML(stage, render());
}

function drawFaces() {
  const taken = state.players.map((p) => p.face);
  const free = state.faces.filter((f) => !taken.includes(f));
  if (!free.includes(chosenFace)) chosenFace = free[Math.floor(Math.random() * free.length)];
  setHTML($("faces"), state.faces.map((f) => `<button type="button" data-face="${f}" class="${f === chosenFace ? "on" : ""}" ${taken.includes(f) ? "disabled" : ""}>${f}</button>`).join(""));
}

function react() {
  const was = before;
  before = state;
  if (state.phase !== "play") goSeenAt = null;
  else if (state.game.id === "draw" && state.view?.go) goSeenAt ??= performance.now();
  if (!was) return;
  if (state.phase === "play" && was.phase !== "play") { unsentTaps = 0; buzz(60); }
  const holding = (s) => s.phase === "play" && s.game.id === "bomb" && s.view?.holders.includes(s.you);
  const hit = state.phase === "play" && state.game.id === "brawl" && state.view?.last;
  if (hit && hit.victim === state.you && hit.n !== was.view?.last?.n) buzz([200, 50, 200]);
  if (holding(state) && !holding(was)) buzz([120, 60, 120]);
  if (state.phase === "reveal" && state.game.id === "bomb" && was.phase === "play" && state.reveal.out.includes(state.you)) buzz(900);
  if (state.phase === "pick" && was.phase !== "pick" && state.pick.by === state.you) buzz([80, 60, 80]);
}

function tap() {
  const game = state.game.id;
  buzz(25);
  if (game === "pop") send(1);
  if (game === "stop") send(elapsed());
  if (game === "draw") send(goSeenAt === null ? null : performance.now() - goSeenAt);
  if (game === "tug") unsentTaps++;
}
setInterval(() => {
  if (!unsentTaps || state?.phase !== "play") return;
  send(unsentTaps);
  unsentTaps = 0;
}, 100);

stage.addEventListener("pointerdown", (e) => {
  const pass = e.target.closest("[data-pass]");
  if (pass) return send(pass.dataset.pass);
  const square = e.target.closest("[data-square]");
  if (square) { buzz(15); return send(Number(square.dataset.square)); }
  const button = e.target.closest("[data-tap]");
  if (!button || state.phase !== "play") return;
  tap();
  button.classList.remove("hit");
  void button.offsetWidth; // restarts the animation
  button.classList.add("hit");
});
stage.addEventListener("click", (e) => {
  const button = e.target.closest("[data-do]");
  if (!button || button.disabled) return;
  buzz(25);
  const { do: action, value } = button.dataset;
  if (action === "send") send(JSON.parse(value));
  else socket.emit(action, action === "law" ? Number(value) : value);
});
document.addEventListener("contextmenu", (e) => e.preventDefault());

$("pause").addEventListener("click", () => socket.emit("pause"));
$("reactions").addEventListener("click", (e) => e.target.closest("button") && socket.emit("emoji", e.target.textContent));
$("faces").addEventListener("click", (e) => {
  const f = e.target.closest("[data-face]")?.dataset.face;
  if (f) { chosenFace = f; drawFaces(); }
});
$("name").value = store.get("omr-name") || "";
$("join").addEventListener("submit", (e) => {
  e.preventDefault();
  const typed = $("name").value.trim();
  socket.emit("join", typed, chosenFace, (error) => {
    $("join-error").textContent = error || "";
    if (error) return;
    store.set("omr-name", typed);
    store.set("omr-face", chosenFace);
    $("name").blur();
  });
});

function frame() {
  requestAnimationFrame(frame);
  if (!state) return;
  const live = (k) => stage.querySelector(`[data-live="${k}"]`);
  if (state.phase === "play" && state.game.id === "pop" && state.view && live("pop"))
    live("pop").textContent = Math.round(10 * Math.exp((state.view.rate * Math.max(0, elapsed())) / 1000));
  if (state.phase === "midnight" && live("midnight")) {
    const left = toMidnight();
    live("midnight").textContent = left > 10 ? clockText(left) : left > 0 ? left : "🎆";
    document.body.classList.toggle("party", left <= 0);
  } else document.body.classList.remove("party");
}
requestAnimationFrame(frame);

socket.on("state", (next) => { state = next; syncClocks(); draw(); react(); });
socket.on("connect", () => { $("offline").hidden = true; });
socket.on("disconnect", () => { $("offline").hidden = false; });
// A phone coming back from sleep reconnects right away instead of waiting its turn.
document.addEventListener("visibilitychange", () => { if (!document.hidden && !socket.connected) socket.connect(); });
