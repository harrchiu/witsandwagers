const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private browsing */ } },
};
let key = store.get("omr-key");
if (!key) {
  key = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
  store.set("omr-key", key);
}
const socket = io({ ...QUICK, auth: { key }, reconnectionDelay: 300, reconnectionDelayMax: 1500 });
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

const INK = { red: "#d2231a", blue: "#1f4fd8", green: "#137a3a", orange: "#e07800" };
const now = (msg, label, cls = "", off = false) => `<button data-now="${esc(JSON.stringify(msg))}" class="${cls}" ${off ? "disabled" : ""}>${label}</button>`;
const sixteen = (cell) => `<div class="grid numbers">${Array.from({ length: 16 }, (_, i) => cell(i)).join("")}</div>`;

let typed = "";
let typedFor = "";
function keypad(top, needsEnter) {
  return `<div class="prompt">${top}</div><div class="typed">${typed || "&nbsp;"}</div><div class="keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9, "⌫", 0, needsEnter ? "OK" : ""].map((k) =>
    `<button data-key="${k}" class="${k === "" ? "blank" : ""}">${k}</button>`).join("")}</div>`;
}
function press(k) {
  const v = state.view;
  if (!v?.keypad || k === "") return;
  if (k === "⌫") typed = typed.slice(0, -1);
  else if (k === "OK") { if (typed) send(Number(typed)); return; }
  else if (typed.length < (v.digits || 4)) typed += k;
  // Sums check themselves once enough digits are in.
  if (v.digits && typed.length === v.digits) { send({ n: v.n, value: Number(typed) }); typed = ""; }
  draw();
}

const HOLDS = [["●", "#d2231a"], ["▲", "#1f4fd8"], ["■", "#137a3a"], ["◆", "#8a2be2"]];
const FALL_MS = 1500;

const play = {
  arena: (v) => (v.out.includes(state.you) ? `<h1>You're out!</h1>${note("Boo whoever did it.")}`
    : `${v.pad ? "" : `<h1>Watch the TV</h1>`}<div class="pad ${v.role || ""}" ${v.pad ? "" : "hidden"} style="--mine:${PAINTS[state.playing.indexOf(state.you) % PAINTS.length]}"><div class="knob">${v.role === "zombie" ? "🧟" : me().face}</div><p>${v.role === "zombie" ? "BRAINS! Catch them." : v.role === "human" ? "Run!" : "Drag to move"}</p></div>${v.mode === "bikes" ? "" : `<button class="slab dash" data-now='"dash"'>${v.button}</button>`}`),
  quick: (v) => (v.stage === "wait" ? `<h1 class="huge">${v.mine === true ? "✅" : v.mine === false ? "❌" : "👀"}</h1>`
    : v.mine !== null ? `<h1 class="huge">${v.mine ? "✅" : "❌"}</h1>${note(v.mine ? "Done!" : "Nope!")}`
      : `<h1>${esc(v.say)}</h1>${v.tiles ? `<div class="nine">${v.tiles.map((t, i) => now([v.n, i], t, t ? "" : "empty", !t)).join("")}</div>` : `<button class="slab pull" data-now="${esc(JSON.stringify([v.n, 0]))}">${v.big}</button>`}`),
  missing: (v) => (v.stage === "answer" ? `<h1 class="huge">${v.gone}</h1>${note(v.mine === v.gone ? "You got it!" : "That's the one that went.")}`
    : v.mine ? `<h1 class="huge">${v.mine}</h1>${note("Locked in.")}`
    : v.stage === "find" ? `<h1>What's gone?</h1><div class="answers two-by-two thing-picks">${v.options.map((x) => now(x, x)).join("")}</div>` : `<h1>Watch the TV</h1>`),
  climb: (v) => `<div class="your-hold">Your holds: <span style="color:${HOLDS[v.mark][1]}">${HOLDS[v.mark][0]}</span></div><div class="climb">${[...v.rows].reverse().map((row, r) =>
    row.map((h, i) => (r === v.rows.length - 1 ? now({ n: v.n, i }, HOLDS[h][0], "next", false).replace("<button", `<button style="color:${HOLDS[h][1]}"`) : `<span style="color:${HOLDS[h][1]}">${HOLDS[h][0]}</span>`)).join("")).join("")}</div>
    <div class="pump"><i data-live="pump"></i></div>${note("Arms fill up as you climb. Slow down to shake out.")}`,
  lights: () => `<h1>Watch the TV</h1><button class="slab pull" data-now="1">Run!</button>`,
  dodge: (v) => (v.out.includes(state.you) ? `<h1 class="huge">🥞</h1>${note("Flattened.")}`
    : `<div class="dodge"><div class="falling" data-live="dodge"></div>${[0, 1, 2].map((l) => `<button data-lane="${l}">${v.lane === l ? me().face : ""}</button>`).join("")}</div>`),
  snatch: (v) => `<h1>${v.scores[state.you]}</h1><div class="loot">${sixteen((i) => {
    const item = v.items.find((x) => x.cell === i);
    return now(item?.n ?? 0, item?.icon ?? "", item ? "" : "empty", !item);
  })}</div>${note("💎 10 · 💰 25 · 👑 50 · 💣 −20")}`,
  cards: (v) => (v.out.includes(state.you) ? `<h1>You're out.</h1>${note("Boo the others.")}` : v.stage === "flip" ? `<h1>Still in!</h1>`
    : v.mine ? `<h1>${v.mine === "higher" ? "⬆️ Higher" : "⬇️ Lower"}</h1>${note("Fingers crossed.")}`
    : `<h1>The card is ${({ 11: "a Jack", 12: "a Queen", 13: "a King", 14: "an Ace (high)" })[v.card] || v.card}</h1><div class="two">${now("higher", "⬆️<b>Higher</b>")}${now("lower", "⬇️<b>Lower</b>")}</div>`),
  rps: (v) => (v.stage === "show" ? `<h1>You've beaten ${v.scores[state.you]}</h1>` : v.mine ? `<h1 class="huge">${v.mine}</h1>` : `<h1>Throw ${v.lap} of 3</h1><div class="answers">${["🪨", "📄", "✂️"].map((x) => now(x, x)).join("")}</div>`),
  sums: (v) => (v.keypad ? keypad(`${esc(v.text)}`, false) + note(`${v.n + 1} of ${v.total}`) : `<h1>Done!</h1>${note("Gloat freely.")}`),
  number: (v) => (v.mine !== null ? `<h1 class="huge">${v.mine}</h1>${note("Locked in.")}` : v.keypad ? keypad(v.question, true) + (v.hint ? note(v.hint) : "") : `<h1>Watch the TV</h1>`),
  lowhigh: (v) => `<h1>${v.hidden ? "Lowest first!" : "Remember…"}</h1>${sixteen((i) => {
    const c = v.cells.find((x) => x.cell === i);
    return now({ key: v.key, cell: i }, c?.value ?? (c ? "?" : ""), c ? (c.tapped ? "on" : "") : "blank", !c || c.tapped);
  })}${note(`${v.scores[state.you]} cleared`)}`,
  sprint(v) {
    if (v.holes) return `<h1>Smack them!</h1><div class="holes">${v.holes.map((who, i) => now({ tick: v.tick, i }, who === "bomb" ? "💣" : who ? `${person(who).face}<b>${who === state.you ? "YOU" : name(who)}</b>` : "", who ? "up" : "")).join("")}</div>${note(`You have ${v.scores[state.you]}.`)}`;
    return `<div class="prompt ${v.layout}" ${v.q.ink ? `style="color:${INK[v.q.ink]}"` : ""}>${esc(v.q.text)}</div>
      <div class="answers ${v.layout}">${v.q.options.map((o, i) => now({ n: v.n, i }, esc(o))).join("")}</div>${note(`${v.scores[state.you]} right`)}`;
  },
  backstab: (v) => `<h1>${v.mine ? (v.mine === "shield" ? "Shield up." : `Knife out for ${name(v.mine)}.`) : "Stab or shield?"}</h1>${v.mine ? note("Look innocent.") : `<button class="slab short" data-do="send" data-value='"shield"'>🛡️ Shield</button><div class="grid">${v.targets.map((id) => `<button data-do="send" data-value='"${id}"'>🗡️ ${face(id)}<b>${name(id)}</b></button>`).join("")}</div>`}`,
  pot: (v) => `<h1>${v.mine ? `You took ${v.mine}.` : `The pot has ${v.size}. Take…`}</h1>${v.mine ? note("Hope nobody else was greedy.") : `<div class="answers two-by-two">${v.options.map((n) => `<button data-do="send" data-value="${n}">${n}</button>`).join("")}</div>`}`,
  mines(v) {
    const left = v.each - v.mines.length;
    const title = v.stage === "plant" ? (left ? `Hide ${left === 1 ? "a mine" : `${left} mines`}` : "Hidden. Act casual.") : v.step === null ? "Take a step" : "Fingers crossed…";
    return `<h1>${title}</h1>${sixteen((i) => now(i, v.mines.includes(i) ? "💣" : v.step === i ? "👣" : "", v.step === i ? "on" : "", v.mines.includes(i) || (v.stage === "plant" ? !left : v.step !== null)))}${note(v.stage === "walk" ? "Your own mines are marked." : "Where will people step?")}`;
  },
  copycat: (v) => (v.stage === "watch" ? `<h1>Watch the TV</h1>${note("Remember the order.")}`
    : v.out ? `<h1>${v.typed === v.length ? "Perfect!" : "Wrong one!"}</h1>${note(`${v.typed} of ${v.length}`)}`
    : `<h1>${v.typed + 1} of ${v.length}</h1><div class="answers two-by-two">${v.symbols.map((x) => now(x, x)).join("")}</div>`),
  chairs(v) {
    if (!v.inside.includes(state.you)) return `<h1>No chair for you.</h1>${note("You're out. Distract the others.")}`;
    if (v.stage === "music") return `<h1>🎵 Wait for it… 🎵</h1>${note("Chairs appear here when the music stops.")}`;
    if (Object.values(v.seats).includes(state.you)) return `<h1 class="huge">🪑</h1>${note("Safe. For now.")}`;
    return `<h1>SIT!</h1>${sixteen((i) => now(i, v.chairs.includes(i) ? (v.seats[i] ? person(v.seats[i]).face : "🪑") : "", v.chairs.includes(i) ? "" : "blank", !v.chairs.includes(i) || i in v.seats))}`;
  },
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

const PAINTS = ["#e0301e", "#1f5fe0", "#12924b", "#f08c00", "#8a2be2", "#d6248a", "#0a9fb5", "#7a4a1e", "#5b6b00", "#16131f"];
const isIn = () => state.playing?.includes(state.you);

function render() {
  const p = me();
  if (state.phase === "lobby") {
    return `<h1>You're in, ${esc(p.name)}.</h1>${note("The host starts the game from the big screen.")}`;
  }
  if (state.phase === "pick") {
    if (state.pick.by !== p.id) return `<h1>${name(state.pick.by)} is picking the next game</h1>${note("Last place gets to choose.")}`;
    return `<h1>You pick the next game</h1><div class="options">${state.pick.options.map((g) =>
      `<button data-do="pick" data-value="${g.id}" style="background:${g.color}"><b>${esc(g.name)}</b><span>${esc(g.rule)}</span></button>`).join("")}</div><button data-do="reroll">🎲 3 new games</button>`;
  }
  if (state.phase === "intro") return `<h1 class="name">${esc(state.game.name)}</h1><p class="rule">${esc(state.game.rule)}</p>`;
  if (state.phase === "play") return isIn() && state.view ? play[state.game.kind || state.game.id](state.view) : `<h1>You're in from the next game</h1>`;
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
  const question = `${state.round} ${state.phase} ${state.view?.n}`; // a new question clears the keypad
  if (question !== typedFor) { typed = ""; typedFor = question; }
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
  if (state.phase !== "play") stick = null;
  if (state.phase === "play" && was.phase === "play" && (state.view?.role !== was.view?.role || state.view?.out?.includes?.(state.you) && !was.view?.out?.includes?.(state.you))) buzz(400);
  if (state.phase === "play" && was.phase !== "play") { unsentTaps = 0; buzz(60); }
  const holding = (s) => s.phase === "play" && s.game.id === "bomb" && s.view?.holders.includes(s.you);
  if (state.phase === "play" && was.phase === "play" && state.view?.wrong > was.view?.wrong) {
    buzz(300);
    const pause = state.game.kind === "sprint" ? 900 : 300;
    stage.classList.add("frozen");
    setTimeout(() => stage.classList.remove("frozen"), pause);
  }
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
  const laneButton = e.target.closest("[data-lane]");
  if (laneButton) {
    const lane = Number(laneButton.dataset.lane);
    if (state.view.lane === lane) return;
    buzz(15);
    send({ lane, at: elapsed() });
    state.view.lane = lane; // no waiting for the laptop to answer
    return draw();
  }
  const keyButton = e.target.closest("[data-key]");
  if (keyButton) { buzz(10); return press(keyButton.dataset.key); }
  const quick = e.target.closest("[data-now]");
  if (quick) {
    if (!quick.disabled) { buzz(15); send(JSON.parse(quick.dataset.now)); }
    return;
  }
  const button = e.target.closest("[data-tap]");
  if (!button || state.phase !== "play") return;
  tap();
  button.classList.remove("hit");
  void button.offsetWidth; // restarts the animation
  button.classList.add("hit");
});
// The joystick starts wherever the thumb lands.
let stick = null;
let lastSent = 0;
function steer(x, y, always) {
  if (!always && performance.now() - lastSent < 45) return;
  lastSent = performance.now();
  send({ x, y });
}
stage.addEventListener("pointerdown", (e) => {
  const pad = e.target.closest(".pad");
  if (pad) stick = { id: e.pointerId, x: e.clientX, y: e.clientY };
});
addEventListener("pointermove", (e) => {
  if (stick?.id !== e.pointerId) return;
  let x = (e.clientX - stick.x) / 55;
  let y = (e.clientY - stick.y) / 55;
  const size = Math.hypot(x, y);
  if (size > 1) { // the centre follows, so changing direction stays quick
    x /= size;
    y /= size;
    stick.x = e.clientX - x * 55;
    stick.y = e.clientY - y * 55;
  }
  const knob = stage.querySelector(".knob");
  if (knob) knob.style.transform = `translate(${x * 60}px, ${y * 60}px)`;
  stick.now = [x, y];
  steer(x, y);
});
setInterval(() => { if (stick?.now && state?.phase === "play") steer(...stick.now, true); }, 150); // in case the last move was skipped
function letGo(e) {
  if (stick?.id !== e.pointerId) return;
  stick = null;
  const knob = stage.querySelector(".knob");
  if (knob) knob.style.transform = "";
  if (state.phase === "play" && state.game.kind === "arena" && state.game.id !== "bikes") steer(0, 0, true);
}
addEventListener("pointerup", letGo);
addEventListener("pointercancel", letGo);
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
  if (state.phase === "play" && state.game.id === "climb" && live("pump")) {
    const level = Math.max(0, state.view.pump - (performance.now() - state.at) * 0.00032);
    live("pump").style.width = `${Math.min(100, level * 100)}%`;
    live("pump").style.background = level > 0.7 ? "var(--red)" : "var(--ink)";
  }
  if (state.phase === "play" && state.game.id === "dodge" && live("dodge")) {
    const t = elapsed();
    live("dodge").innerHTML = state.view.drops.filter((d) => d.at - t < FALL_MS && t - d.at < 150).map((d) => d.lanes.map((l) =>
      `<span style="left:${l * 33.33}%;top:${(1 - (d.at - t) / FALL_MS) * 82}%">${d.icon}</span>`).join("")).join("");
  }
  if (state.phase === "midnight" && live("midnight")) {
    const left = toMidnight();
    live("midnight").textContent = left > 10 ? clockText(left) : left > 0 ? left : "🎆";
    document.body.classList.toggle("party", left <= 0);
  } else document.body.classList.remove("party");
}
requestAnimationFrame(frame);

socket.on("state", (next) => { if (!checkBuild(next)) return; state = next; state.at = performance.now(); syncClocks(); draw(); react(); });
socket.on("connect", () => { $("offline").hidden = true; });
socket.on("disconnect", () => { $("offline").hidden = false; });
// A phone coming back from sleep reconnects right away instead of waiting its turn.
document.addEventListener("visibilitychange", () => { if (!document.hidden && !socket.connected) socket.connect(); });
