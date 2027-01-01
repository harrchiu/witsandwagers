const socket = io({ ...QUICK, auth: { tv: true } });
const stage = $("stage");
let join = null;
let before = null;

// ---------- Games, while playing ----------

const BOTTLE = `<svg class="bottle" viewBox="0 0 120 300" aria-hidden="true">
  <path d="M44 6h32v26H44z" fill="#c98f52"/><path d="M40 30h40v14H40z" fill="#16131f"/>
  <path d="M45 44h30v62c0 20 29 28 29 62v112c0 9-5 14-14 14H30c-9 0-14-5-14-14V168c0-34 29-42 29-62z" fill="#1f7a4c"/>
  <path d="M16 186h88v62H16z" fill="#fff6e0"/><path d="M60 196l6 13 14 2-10 10 3 14-13-7-13 7 3-14-10-10 14-2z" fill="#16131f"/></svg>`;

const scoreList = (scores, total) => `<ol class="live">${Object.keys(scores).sort((a, b) => scores[b] - scores[a]).map((id) => `<li>${tag(id)}<strong>${scores[id]}${total ? ` / ${total}` : ""}</strong></li>`).join("")}</ol>`;
const dotScene = (scene) => `<svg class="scene" viewBox="0 0 900 500">${scene.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="${p.size * 0.46}"/>`).join("")}</svg>`;

const lanes = (v, cls) => `<div class="lanes ${cls}" style="--n:${Object.keys(v.scores).length}">${Object.keys(v.scores).map((id, i) => `<div class="racer" data-racer="${id}" style="--i:${i}">${face(id)}<b>${name(id)}</b></div>`).join("")}</div>`;
const crowd = (out, extra = () => "") => `<div class="tags">${state.playing.map((id) => `<span class="${out.includes(id) ? "gone" : ""}">${tag(id, extra(id))}</span>`).join("")}</div>`;
const CARD = (n) => ({ 11: "J", 12: "Q", 13: "K", 14: "A" })[n] || n;

const PAINTS = ["#e0301e", "#1f5fe0", "#12924b", "#f08c00", "#8a2be2", "#d6248a", "#0a9fb5", "#7a4a1e", "#5b6b00", "#16131f"];
const colorOf = (id) => PAINTS[state.playing.indexOf(id) % PAINTS.length];

const play = {
  quick: (v) => `<h1 class="huge">${v.stage === "wait" ? "Get ready…" : esc(v.say)}</h1>${scoreList(v.scores)}`,
  arena: () => `<canvas id="arena" width="1600" height="900"></canvas>`,
  missing: (v) => `<h1>${{ look: "Remember these", dark: "Lights out…", find: "What's gone?", answer: `It was the ${v.gone}` }[v.stage]}</h1>${v.stage === "answer" ? scoreList(v.scores) : `<div class="things">${v.items.map((x) => `<span>${x}</span>`).join("") || "&nbsp;"}</div><p class="say">${v.lap} of ${v.laps}</p>`}`,
  climb: (v) => lanes(v, "wall"),
  lights: (v) => `<h1 class="huge light ${v.green ? "green" : "red"}">${v.green ? "RUN!" : "STOP!"}</h1>${lanes(v, "track")}`,
  dodge: () => `<canvas id="road" width="1600" height="900"></canvas>`,
  snatch: (v) => `<h1>${v.last ? `${name(v.last.by)} got ${v.last.icon}` : "Fingers ready"}</h1>${scoreList(v.scores)}`,
  cards: (v) => `<div class="playing-card">${CARD(v.card)}</div><h1>${v.stage === "call" ? "Higher or lower?" : `${state.playing.length - v.out.length} still in`}</h1>${crowd(v.out)}`,
  rps: (v) => (v.throws ? `<div class="cards">${state.playing.map((id) => `<div class="card">${face(id)}<b>${name(id)}</b><strong>${v.throws[id] || "💤"}</strong></div>`).join("")}</div>${scoreList(v.scores)}` : `<p class="say">Throw ${v.lap} of 3</p><h1 class="huge">🪨 📄 ✂️</h1>`),
  sprint: (v) => `<h1>${state.game.id === "whack" ? "Smack them!" : "Go, go, go!"}</h1>${v.last ? `<p class="say">${name(v.last.by)} smacked ${name(v.last.victim)}</p>` : ""}${scoreList(v.scores)}`,
  sums: (v) => `<h1>${v.done.length ? `${name(v.done[0])} is done! 5 seconds!` : `First to ${v.total}`}</h1>${scoreList(v.scores, v.total)}`,
  lowhigh: (v) => `<h1>Lowest to highest</h1>${scoreList(v.scores)}`,
  number: (v) => (v.scene ? dotScene(v.scene)
    : v.now ? `<div class="house"><span>🏠</span><div class="walkers ${v.now > 0 ? "in" : "out"}" data-beat="${v.beat}">${"🚶".repeat(Math.abs(v.now))}</div></div><h1>${Math.abs(v.now)} ${v.now > 0 ? "in" : "out"}</h1>`
    : v.stage === "guess" ? `<h1 class="huge">${v.question}</h1>${v.hint ? `<p class="say">${v.hint}</p>` : ""}` : `<h1 class="huge">Ready…</h1>`),
  backstab: () => `<h1 class="huge">🗡️ or 🛡️</h1><p class="say">Stab someone, or wait for them to stab you.</p>`,
  pot: (v) => `<p class="say">In the pot</p><h1 class="huge">${v.size}</h1><p class="say">Take too much between you, and the greediest get nothing.</p>`,
  mines: (v) => `<div class="blast">${v.stage === "plant" ? "💣" : "👣"}</div><h1>${v.stage === "plant" ? "Hide your mines." : "Now take a step."}</h1><p class="say">${v.stage === "plant" ? `${v.each} each, on your phone. No peeking.` : "Somebody is about to regret this."}</p>`,
  copycat: (v) => (v.stage === "watch" ? `<div class="word">${v.now || "&nbsp;"}</div><p class="say">${v.shown} of ${v.length}</p>` : `<h1 class="huge">Tap it back!</h1>`),
  chairs: (v) => `<h1 class="huge">${{ music: "🎵 Keep moving 🎵", sit: "SIT!", gone: "Ouch." }[v.stage]}</h1><div class="tags">${state.playing.map((id) => `<span class="${v.inside.includes(id) ? "" : "gone"}">${tag(id, Object.values(v.seats).includes(id) ? " 🪑" : "")}</span>`).join("")}</div>`,
  brawl: (v) => `<div class="brawl"><div class="board" style="--n:${v.size}">${Array.from({ length: v.size ** 2 }, (_, i) => `<i class="${(i + Math.floor(i / v.size)) % 2 ? "dark" : ""}"></i>`).join("")}
    <div id="gems"></div>${Object.keys(v.pos).map((id) => `<div class="token" data-token="${id}">${face(id)}<b>${name(id)}</b></div>`).join("")}</div>
    <div class="brawl-side"><p class="say">Right now you're all</p><h1 id="piece"></h1><p class="say" id="hit"></p><ul id="brawl-scores"></ul></div></div>`,
  pop: (v) => `<div class="pop">${BOTTLE}<div><div class="huge" data-live="pop">10</div>
    <div class="tags">${Object.entries(v.banked).map(([id, n]) => tag(id, ` ${n}`)).join("")}</div></div></div>`,
  lone: (v) => `<h1>Pick 1 to ${v.max}</h1><div class="numbers">${Array.from({ length: v.max }, (_, i) => `<span>${i + 1}</span>`).join("")}</div>
    <p class="say">Tell everyone what you're picking. Lie if you like.</p>`,
  stop: (v) => `<p class="say">Stop it at</p><h1 class="huge">${seconds(v.target)}</h1><div class="clock" data-live="stop"></div>`,
  draw: (v) => `<div class="word">${v.word}</div>
    <div class="tags">${v.early.map((id) => tag(id, " too early")).join("")}</div>`,
  bomb: () => `<div class="ring">${state.playing.map((id, i) => {
    const angle = (i / state.playing.length) * Math.PI * 2 - Math.PI / 2;
    return `<div class="seat" data-seat="${id}" style="left:${50 + 42 * Math.cos(angle)}%;top:${50 + 38 * Math.sin(angle)}%">${face(id)}<b>${name(id)}</b></div>`;
  }).join("")}<div class="bomb">💣</div><div class="bomb">💣</div></div>`,
  steal: (v) => `<h1>Look them in the eye.</h1><div class="pairs">${v.groups.map((g) => `<div class="pair">${g.map((id) => tag(id)).join("")}</div>`).join("")}</div>
    <p class="say">Talk. Promise. Change your mind until the last second.</p>`,
  tug: (v) => `<div class="tug"><ul>${v.teams[0].map((id) => `<li>${tag(id)}</li>`).join("")}</ul><div class="rope"><i></i></div>
    <ul>${v.teams[1].map((id) => `<li>${tag(id)}</li>`).join("")}</ul></div>`,
  likely: (v) => `<p class="say">Who is most likely to</p><h1>${esc(v.prompt)}?</h1>`,
  faker: (v) => (v.stage === "answer"
    ? `<h1>Answer the question on your phone.</h1><p class="say">One of you has a different question. Keep your screen to yourself.</p>`
    : `<p class="say">The real question was</p><h1>${esc(v.question)}</h1>${answers(v.answers)}<p class="say">Somebody answered something else. Who?</p>`),
};

const answers = (given, mark) => `<div class="cards">${state.playing.map((id) =>
  `<div class="card ${mark === id ? "marked" : ""}">${face(id)}<b>${name(id)}</b><strong>${given[id] ?? "–"}</strong></div>`).join("")}</div>`;

// ---------- Games, results ----------

const rows = (items) => `<ol class="rows">${items.map(([id, text, good], i) =>
  `<li class="${good ? "good" : ""}" style="--i:${items.length - 1 - i}">${tag(id)}<span>${text}</span><strong>${person(id).gain ? `+${person(id).gain}` : "0"}</strong></li>`).join("")}</ol>`;
const byGain = (ids) => [...ids].sort((a, b) => person(b).gain - person(a).gain);

const reveal = {
  shared(r) {
    const order = byGain(Object.keys(r.lines));
    const title = /^[a-z]/.test(r.title) ? (person(order[0]).gain ? `${name(order[0])} ${esc(r.title)}` : "Nobody gets a thing.") : esc(r.title);
    return `<h1>${title}</h1>${r.note ? `<p class="say">${r.note}</p>` : ""}${rows(order.map((id, i) => [id, esc(r.lines[id]), i === 0 && person(id).gain > 0]))}`;
  },
  brawl(r) {
    const order = [...state.playing].sort((a, b) => r.points[b] - r.points[a]);
    return `<h1>${r.points[order[0]] ? `${name(order[0])} rules the board.` : "Nobody moved?"}</h1>${rows(order.map((id, i) => [id, `${r.points[id]} on the board, ${r.hits[id]} captured`, i === 0]))}`;
  },
  pop(r) {
    const safe = byGain(Object.keys(r.banked));
    const greedy = state.playing.filter((id) => !(id in r.banked));
    return `<h1>${r.popped ? `Popped at ${r.popValue}!` : `Everyone's out. It would have popped at ${r.popValue}.`}</h1>
      ${rows([...safe.map((id) => [id, `banked ${r.banked[id]}`, true]), ...greedy.map((id) => [id, "soaked"])])}`;
  },
  lone(r) {
    const at = (n) => Object.keys(r.picks).filter((id) => r.picks[id] === n);
    const best = Math.max(0, ...Object.values(r.picks).filter((n) => at(n).length === 1));
    return `<h1>${best ? `${name(at(best)[0])} got away with ${best}.` : "Nobody gets a thing."}</h1>
      <div class="columns">${Array.from({ length: r.max }, (_, i) => {
        const who = at(i + 1);
        return `<div class="${who.length > 1 ? "clash" : who.length ? "alone" : ""}" style="--i:${i}">${who.map((id) => `<div class="stacked">${face(id)}<b>${name(id)}</b></div>`).join("")}<span>${i + 1}</span></div>`;
      }).join("")}</div>`;
  },
  stop(r) {
    const off = (id) => r.times[id] - r.target;
    const order = Object.keys(r.times).sort((a, b) => Math.abs(off(a)) - Math.abs(off(b)));
    const never = state.playing.filter((id) => !(id in r.times));
    return `<h1>The target was ${seconds(r.target)}</h1>${rows([
      ...order.map((id, i) => [id, `${seconds(r.times[id])} <small>${off(id) < 0 ? "early" : "late"} by ${seconds(Math.abs(off(id)))}</small>`, i === 0]),
      ...never.map((id) => [id, "never stopped"])])}`;
  },
  draw(r) {
    const quick = Object.keys(r.taps).filter((id) => r.taps[id] !== "early").sort((a, b) => r.taps[a] - r.taps[b]);
    const rest = state.playing.filter((id) => !quick.includes(id));
    return `<h1>${quick.length ? `${name(quick[0])} is the fastest.` : "Everybody fell for it."}</h1>${rows([
      ...quick.map((id, i) => [id, `${seconds(r.taps[id], 3)} s`, i === 0]),
      ...rest.map((id) => [id, r.taps[id] === "early" ? "fell for a trap" : "asleep"])])}`;
  },
  bomb: (r) => `<div class="blast">💥</div><h1>${list(r.out.map(name))} blew up.</h1>
    ${rows(byGain(state.playing).map((id) => [id, r.out.includes(id) ? "toast" : `held it ${seconds(r.held[id] || 0, 1)} s`, !r.out.includes(id) && r.held[id] > 0]))}`,
  steal: (r) => `<div class="pairs">${r.groups.map((g, i) => {
    const thieves = g.filter((id) => r.steal[id]);
    const result = !thieves.length ? "True friends." : g.length === 1 ? "Nobody to betray."
      : thieves.length === 1 ? `${name(thieves[0])} takes everything.` : "Greed. Nobody gets a thing.";
    return `<div class="pair shown" style="--i:${i * Math.min(2, 6 / r.groups.length)}">${g.map((id) => `<span class="choice ${r.steal[id] ? "steal" : "split"}">${tag(id)}<strong>${r.steal[id] ? "Steal" : "Split"}</strong></span>`).join("")}<p>${result}</p></div>`;
  }).join("")}</div>`,
  tug(r) {
    const mvp = Object.keys(r.taps).sort((a, b) => r.taps[b] - r.taps[a])[0];
    return `<h1>${r.winner < 0 ? "Dead even!" : `${list(r.teams[r.winner].map(name))} ${r.teams[r.winner].length > 1 ? "win" : "wins"} the rope.`}</h1>
      ${mvp ? `<p class="say">${name(mvp)} did the most work: ${r.taps[mvp]} taps.</p>` : ""}
      ${rows(byGain(state.playing).map((id) => [id, `${r.taps[id] || 0} taps`, r.teams[r.winner]?.includes(id)]))}`;
  },
  likely(r) {
    const got = (id) => Object.keys(r.votes).filter((v) => r.votes[v] === id);
    const order = state.playing.filter((id) => got(id).length).sort((a, b) => got(b).length - got(a).length);
    return `<p class="say">Most likely to ${esc(r.prompt)}</p><h1>${r.top.length ? `${list(r.top.map(name))}. Obviously.` : "You can't agree on anything."}</h1>
      <ol class="rows votes">${order.map((id, i) => `<li class="${r.top.includes(id) ? "good" : ""}" style="--i:${order.length - 1 - i}">${tag(id)}<span>${got(id).map((v) => face(v)).join("")}</span><strong>${got(id).length}</strong></li>`).join("")}</ol>`;
  },
  faker(r) {
    const right = state.playing.filter((id) => r.votes[id] === r.faker);
    return `<p class="say">The faker was</p><h1 class="late">${face(r.faker)} ${name(r.faker)}</h1>
      <p class="say late">They were asked: “${esc(r.fake)}”</p>${answers(r.answers, r.faker)}
      <p class="say late">${r.caught ? "Caught." : "And they got away with it."} ${right.length ? `${list(right.map(name))} saw through it.` : "Nobody saw it."}</p>`;
  },
};

// ---------- Between games ----------

const url = () => esc((join?.[0]?.url || "").replace("http://", ""));

function lobby() {
  const ready = state.players.filter((p) => p.online).length >= 2;
  return `<div class="lobby"><div><h1 class="title">One<br>More<br>Round</h1>
    <p class="say">${ready ? "Press Start when everyone's in." : "Needs 2 people. Best with 4 or more."}</p>
    <button class="big" data-tv="start" ${ready ? "" : "disabled"}>Start</button></div>
    ${join ? `<div class="scan"><img src="${join[0].qr}" alt="QR code to join"><strong>${url()}</strong>
      ${join.length > 1 ? `<button data-tv="address">Phones can't open it? Try another address</button>` : "<span>Scan to play. Same Wi-Fi as this laptop.</span>"}</div>` : ""}</div>`;
}

const pickScreen = () => `<h1>${face(state.pick.by)} ${name(state.pick.by)}, you pick the next game.</h1>
  <p class="say">${state.round > 1 ? "Last place gets to choose." : ""} ${stakes()}</p>
  <div class="posters">${state.pick.options.map((g) => `<button data-choose="${g.id}" style="background:${g.color}"><strong>${esc(g.name)}</strong><span>${esc(g.rule)}</span></button>`).join("")}</div>
  <button data-tv="reroll">🎲 3 new games</button>`;

const introScreen = () => `${stakes() ? `<p class="stamp">${stakes()}</p>` : ""}<h1 class="huge">${esc(state.game.name)}</h1><p class="say rule">${esc(state.game.rule)}</p>`;

function board() {
  const top = Math.max(1, ...state.players.map((p) => p.score));
  const left = state.rounds - state.round;
  return `<h1>${left === 0 ? "And that's it." : left === 1 ? "Last round next. Triple points." : `${left} rounds to go`}</h1>
    <ol class="race">${ranked().map((p) => `<li>${tag(p.id)}<div><i style="--from:${(p.score - p.gain) / top};--to:${p.score / top}"></i></div><strong>${p.score}</strong></li>`).join("")}</ol>`;
}

function finalScreen() {
  const f = state.final;
  const champ = person(f.winners[0]);
  return `<div class="final"><div><div class="crowned">👑${f.winners.map((id) => face(id)).join("")}</div>
      <h1>${list(f.winners.map(name))} ${f.winners.length > 1 ? "share" : "takes"} the crown</h1>
      <p class="say">${champ.score} points${champ.streak > 1 ? `. That's ${champ.streak} in a row. Somebody stop them.` : ""}</p>
      <div class="law-box">${state.law ? `<small>${esc(state.law.by)}'s law for the next match</small><b>${esc(state.law.text)}</b>` : `<small>${esc(champ.name)} is choosing a law for the next match</small>${f.laws.map((l) => `<span>${esc(l)}</span>`).join("")}`}</div></div>
    <div><ul class="awards">${f.awards.map((a, i) => `<li style="--i:${i}">${face(a.id)}<div><strong>${a.title}</strong><span>${name(a.id)} ${a.why}</span></div></li>`).join("")}</ul>
      <p class="again"><b>One more round?</b> ${f.again.length} of ${state.players.filter((p) => p.online).length} are in. It starts by itself.</p></div></div>`;
}

const midnightScreen = () => `<div class="midnight"><p class="say" data-live="midnight-label"></p><div class="count" data-live="midnight"></div></div>`;

function render() {
  const phase = state.phase;
  if (phase === "lobby") return lobby();
  if (phase === "pick") return pickScreen();
  if (phase === "intro") return introScreen();
  if (phase === "play") return state.view ? play[state.game.kind || state.game.id](state.view) : "";
  if (phase === "reveal") return (reveal[state.game.id] || reveal.shared)(state.reveal);
  if (phase === "board") return board();
  if (phase === "final") return finalScreen();
  if (phase === "midnight") return midnightScreen();
  return `<h1 class="huge">Paused</h1><p class="say">${esc(state.pauseBy || "")} needed a minute. Anyone can resume.</p>`;
}

const finished = (v) => (Array.isArray(v?.done) ? v.done : []);

function draw() {
  paint();
  if (state.phase === "play" && state.game.kind === "arena" && state.view && floor?.round !== `${state.round} ${state.game.id}`) newFloor();
  if (state.phase !== "play") { floor = null; runners = {}; }
  setHTML(stage, render());

  const inMatch = !["lobby", "midnight"].includes(state.phase);
  $("where").textContent = inMatch ? `Round ${state.round} of ${state.rounds}${stakes() ? ` · ${stakes()}` : ""}` : "";
  $("law").textContent = state.law && inMatch && state.phase !== "final" ? `${state.law.by}'s law: ${state.law.text}` : "";
  const people = state.phase === "lobby" ? state.players : ranked();
  setHTML($("people"), people.map((p) => `<li class="${p.online ? "" : "away"} ${finished(state.view).includes(p.id) ? "done" : ""}">
    <button data-kick="${p.id}" title="Remove ${esc(p.name)}">${face(p.id)}<b>${esc(p.name)}</b>${p.crowns ? `<span>👑${p.crowns}</span>` : ""}${inMatch ? `<span>${p.score}</span>` : ""}</button></li>`).join(""));
  setHTML($("join-corner"), join && state.phase !== "lobby" ? `<span>Join in<br><b>${url()}</b></span><img src="${join[0].qr}" alt="QR code to join">` : "");
  document.querySelector('[data-tv="pause"]').textContent = state.pauseBy ? "Resume" : "Pause";

  if (state.phase === "play" && state.view && state.game.id === "brawl") moveBrawl();
  if (state.phase === "play" && state.view?.top && state.view.scores) {
    for (const el of stage.querySelectorAll(".racer")) el.style.setProperty("--at", state.view.scores[el.dataset.racer] / state.view.top);
  }
  if (state.phase === "play" && state.view && state.game.id === "bomb") moveBombs();
  if (state.phase === "play" && state.view && state.game.id === "tug") stage.style.setProperty("--pull", state.view.pull);
}

function moveBrawl() {
  const v = state.view;
  const place = (sq) => `left:${((sq % v.size) * 100) / v.size}%;top:${(Math.floor(sq / v.size) * 100) / v.size}%`;
  setHTML($("gems"), v.gems.map((g) => `<div style="${place(g)}">💎</div>`).join(""));
  for (const token of stage.querySelectorAll(".token")) token.style.cssText = place(v.pos[token.dataset.token]);
  setHTML($("piece"), `${PIECE_ICONS[v.piece]} ${v.piece}s`);
  setHTML($("hit"), v.last ? `${name(v.last.by)} captured ${name(v.last.victim)}` : "&nbsp;");
  setHTML($("brawl-scores"), Object.keys(v.points).sort((a, b) => v.points[b] - v.points[a]).map((id) => `<li>${tag(id)}<strong>${v.points[id]}</strong></li>`).join(""));
}

function moveBombs() {
  const { holders, out } = state.view;
  for (const seat of stage.querySelectorAll(".seat")) {
    seat.classList.toggle("holding", holders.includes(seat.dataset.seat));
    seat.classList.toggle("out", out.includes(seat.dataset.seat));
  }
  stage.querySelectorAll(".bomb").forEach((bomb, i) => {
    const seat = stage.querySelector(`[data-seat="${holders[i]}"]`);
    bomb.hidden = !seat;
    if (seat) Object.assign(bomb.style, { left: seat.style.left, top: seat.style.top });
  });
}

// ---------- Joystick games ----------

let arenaNow = null; // the latest positions from the server
let barAt = 0; // the spinning bar in Jump!
let lastBlast = 0;
let drawn = {}; // where each player is on screen, easing towards the latest
let floor = null; // paint and trails, which stay put
socket.on("arena", (data) => {
  if (data.mode === "dodge") {
    if (state?.view?.lanes) state.view.lanes[data.id] = data.lane;
    return;
  }
  arenaNow = data;
  const newest = Math.max(0, ...(data.blasts || []).map((b) => b[0]));
  if (newest > lastBlast) noise({ length: 0.45, volume: 0.7, cutoff: 500 });
  lastBlast = data.blasts ? Math.max(newest, lastBlast) : 0;
  if (!floor || !state || floor.round !== `${state.round} ${state.game?.id}`) return;
  for (const [cell, who] of data.fresh || []) paintCell(cell, who);
  if (data.mode === "bikes") {
    for (const [id, x, y, out] of data.p) {
      const was = floor.at[id];
      if (was && !out) {
        floor.pen.strokeStyle = colorOf(id);
        floor.pen.beginPath();
        floor.pen.moveTo(was[0] * 10, was[1] * 10);
        floor.pen.lineTo(x * 10, y * 10);
        floor.pen.stroke();
      }
      floor.at[id] = [x, y];
    }
  }
});
function paintCell(cell, who) {
  if (who < 0) return;
  floor.pen.fillStyle = PAINTS[who % PAINTS.length];
  floor.pen.globalAlpha = 0.75;
  floor.pen.clearRect((cell % 32) * 50, Math.floor(cell / 32) * 50, 50, 50);
  floor.pen.fillRect((cell % 32) * 50, Math.floor(cell / 32) * 50, 50, 50);
}
function newFloor() {
  const canvas = Object.assign(document.createElement("canvas"), { width: 1600, height: 900 });
  floor = { round: `${state.round} ${state.game.id}`, canvas, pen: canvas.getContext("2d"), at: {} };
  Object.assign(floor.pen, { lineWidth: 12, lineCap: "round" });
  drawn = {};
  arenaNow = null;
  (state.view.paint || []).forEach((who, cell) => paintCell(cell, who));
}
// Look Out!: a three-lane road coming towards the viewer. Everyone dodges the same things.
const FAR = 2400; // how long before impact something appears
let runners = {};
function drawRoad() {
  const canvas = $("road");
  if (!canvas || !state.view?.lanes) return;
  const ink = canvas.getContext("2d");
  const t = elapsed();
  // near = 0 at the horizon, 1 where the players are
  const spot = (lane, near) => ({ x: 800 + (lane - 1) * (60 + 400 * near), y: 130 + 590 * near, size: 0.18 + 0.82 * near });
  ink.clearRect(0, 0, 1600, 900);
  ink.fillStyle = "#3b3850";
  ink.beginPath();
  ink.moveTo(705, 130); ink.lineTo(895, 130); ink.lineTo(1640, 900); ink.lineTo(-40, 900);
  ink.fill();
  ink.strokeStyle = "#fff6e0";
  for (const side of [-0.5, 0.5]) { // dashes rush past
    for (let k = 0; k < 9; k++) {
      const from = (((k + t / 420) % 9) / 9) ** 2 * 1.3;
      const a = spot(1 + side, from);
      const b = spot(1 + side, from * 1.12 + 0.01);
      ink.lineWidth = 3 + 12 * from;
      ink.beginPath(); ink.moveTo(a.x, a.y); ink.lineTo(b.x, b.y); ink.stroke();
    }
  }
  ink.textAlign = "center";
  ink.textBaseline = "middle";
  const coming = state.view.drops.filter((d) => d.at - t < FAR && t - d.at < 260).sort((a, b) => b.at - a.at);
  const drawDrops = (items) => {
    for (const drop of items) {
      const near = Math.max(0, 1 - (drop.at - t) / FAR) ** 2;
      for (const lane of drop.lanes) {
        const at = spot(lane, near);
        ink.fillStyle = "#000";
        ink.font = `${Math.round(210 * at.size)}px sans-serif`;
        ink.fillText(drop.icon, at.x, at.y - 40 * at.size);
      }
    }
  };
  drawDrops(coming.filter((d) => d.at > t));
  for (const id of state.playing) {
    const lane = state.view.lanes[id];
    const out = state.view.out.includes(id);
    const together = state.playing.filter((p) => state.view.lanes[p] === lane && !state.view.out.includes(p));
    const gap = Math.min(125, 400 / Math.max(1, together.length));
    const x = spot(lane, 1).x + (out ? 0 : (together.indexOf(id) - (together.length - 1) / 2) * gap);
    const r = (runners[id] ??= { x, gone: 0 });
    r.x += (x - r.x) * 0.35;
    r.gone = out ? Math.min(1, r.gone + 0.025) : 0;
    if (r.gone === 1) continue;
    ink.save();
    ink.translate(r.x, 740 - Math.abs(Math.sin(t / 110)) * 16 - r.gone * 700);
    ink.rotate(r.gone * 14);
    ink.globalAlpha = 1 - r.gone;
    ink.beginPath(); ink.arc(0, 0, 54, 0, 7);
    ink.fillStyle = "#fff"; ink.fill();
    ink.lineWidth = 8; ink.strokeStyle = colorOf(id); ink.stroke();
    ink.fillStyle = "#000"; ink.font = "68px sans-serif"; ink.fillText(person(id).face, 0, 5);
    ink.font = "700 30px Instrument, sans-serif";
    const wide = ink.measureText(person(id).name).width + 24;
    ink.fillStyle = "#16131f"; ink.beginPath(); ink.roundRect(-wide / 2, 62, wide, 38, 19); ink.fill();
    ink.fillStyle = "#fff6e0"; ink.fillText(person(id).name, 0, 82);
    ink.restore();
  }
  drawDrops(coming.filter((d) => d.at <= t));
  ink.fillStyle = "#16131f";
  ink.font = "70px Bowlby, sans-serif";
  ink.fillText(`${state.playing.length - state.view.out.length} left`, 800, 62);
}

function drawArena() {
  const canvas = $("arena");
  if (!canvas || !arenaNow) return;
  const ink = canvas.getContext("2d");
  ink.clearRect(0, 0, 1600, 900);
  if (arenaNow.mode === "sumo") {
    ink.fillStyle = "#fff6e0";
    ink.strokeStyle = "#16131f";
    ink.lineWidth = 14;
    ink.beginPath();
    ink.arc(800, 450, arenaNow.ring * 10, 0, 7);
    ink.fill();
    ink.stroke();
  }
  if (arenaNow.ice) {
    ink.fillStyle = "#15577a";
    ink.fillRect(0, 0, 1600, 900);
    [...arenaNow.ice].forEach((c, cell) => {
      if (c === "2") return;
      ink.fillStyle = c === "1" ? "#8fc7dd" : "#f2fcff";
      ink.fillRect((cell % 32) * 50 + 1, Math.floor(cell / 32) * 50 + 1, 48, 48);
    });
  }
  ink.drawImage(floor.canvas, 0, 0);
  if (arenaNow.mode === "jump") {
    ink.fillStyle = "#fff6e0";
    ink.beginPath(); ink.arc(800, 450, 415, 0, 7); ink.fill();
    ink.lineWidth = 34;
    ink.lineCap = "round";
    ink.strokeStyle = "#e0301e";
    const arm = (angle) => { ink.beginPath(); ink.moveTo(800, 450); ink.lineTo(800 + Math.cos(angle) * 405, 450 + Math.sin(angle) * 405); ink.stroke(); };
    barAt = Math.abs(arenaNow.bar - barAt) > 1 ? arenaNow.bar : barAt + (arenaNow.bar - barAt) * 0.5;
    arm(barAt);
    if (arenaNow.soon && !arenaNow.double) ink.globalAlpha = 0.25; // a warning before the second arm
    if (arenaNow.soon) arm(barAt + Math.PI);
    ink.globalAlpha = 1;
  }
  ink.textAlign = "center";
  ink.textBaseline = "middle";
  if (arenaNow.mode === "crown" && !arenaNow.holder) { ink.font = "80px sans-serif"; ink.fillStyle = "#000"; ink.fillText("👑", 800, 450); }
  ink.fillStyle = "#000";
  ink.font = "44px sans-serif";
  for (const [x, y, icon] of arenaNow.snacks || []) ink.fillText(icon, x * 10, y * 10);
  for (const [x, y, left] of arenaNow.bombs || []) {
    ink.font = `${70 + Math.sin(left / (left < 600 ? 30 : 90)) * 10}px sans-serif`;
    ink.fillText("💣", x * 10, y * 10);
  }
  const players = arenaNow.size ? [...arenaNow.p].sort((a, b) => arenaNow.size[a[0]] - arenaNow.size[b[0]]) : arenaNow.p;
  for (const [id, x, y, out] of players) {
    const at = (drawn[id] ??= { x, y, gone: 0 });
    at.x += (x - at.x) * 0.45;
    at.y += (y - at.y) * 0.45;
    at.gone = out ? Math.min(1, at.gone + 0.05) : 0;
    if (at.gone === 1) continue;
    const zombie = arenaNow.zombies?.includes(id);
    ink.save();
    ink.translate(at.x * 10, at.y * 10);
    ink.scale(1 - at.gone, 1 - at.gone);
    ink.rotate(at.gone * 6);
    const size = arenaNow.size ? arenaNow.size[id] * 10 : arenaNow.mode === "bikes" ? 34 : arenaNow.ice ? 38 : 50;
    if (arenaNow.blink?.includes(id)) ink.globalAlpha = 0.45 + 0.4 * Math.sin(performance.now() / 50);
    const air = arenaNow.air?.[id] || 0;
    if (air) {
      ink.fillStyle = "#16131f40";
      ink.beginPath(); ink.ellipse(0, 20, 44, 20, 0, 0, 7); ink.fill();
      ink.translate(0, -air * 90);
      ink.scale(1 + air * 0.25, 1 + air * 0.25);
    }
    ink.beginPath();
    ink.arc(0, 0, size, 0, 7);
    ink.fillStyle = zombie ? "#3f7a1f" : "#fff";
    ink.fill();
    ink.lineWidth = 8;
    ink.strokeStyle = zombie ? "#16131f" : colorOf(id);
    ink.stroke();
    ink.fillStyle = "#000";
    ink.font = `${size * 1.25}px sans-serif`;
    ink.fillText(zombie ? "🧟" : person(id).face, 0, size * 0.08);
    if (arenaNow.holder === id) { ink.font = "62px sans-serif"; ink.fillText("👑", 0, -66); }
    const label = `${person(id).name}${arenaNow.score ? ` ${arenaNow.score[id]}` : ""}`;
    ink.font = "700 30px Instrument, sans-serif";
    const wide = ink.measureText(label).width + 24;
    ink.fillStyle = "#16131f";
    // Keep name tags on the screen.
    const tagX = Math.max(wide / 2 + 6, Math.min(1594 - wide / 2, at.x * 10)) - at.x * 10;
    const tagY = at.y * 10 > 790 ? -size - 48 : size + 8;
    ink.beginPath();
    ink.roundRect(tagX - wide / 2, tagY, wide, 38, 19);
    ink.fill();
    ink.fillStyle = "#fff6e0";
    ink.fillText(label, tagX, tagY + 20);
    ink.restore();
  }
  for (const [, x, y, age] of arenaNow.blasts || []) {
    ink.globalAlpha = 1 - age;
    ink.fillStyle = "#ff5a1f";
    ink.beginPath(); ink.arc(x * 10, y * 10, 200 * Math.min(1, 0.4 + age * 2), 0, 7); ink.fill();
    ink.fillStyle = "#ffe27a";
    ink.beginPath(); ink.arc(x * 10, y * 10, 110 * Math.min(1, 0.4 + age * 2), 0, 7); ink.fill();
    ink.globalAlpha = 1;
  }
}

// ---------- Sound and effects when things change ----------

function react() {
  const was = before;
  before = state;
  if (!was) return;
  if (state.players.length > was.players.length) sounds.join();
  if (state.phase !== was.phase) {
    if (state.phase === "intro") sounds.intro();
    if (state.phase === "final" && was.phase !== "midnight") { sounds.fanfare(); confetti(); }
    if (state.phase === "reveal") {
      if (state.game.id === "pop" && state.reveal.popped) { sounds.pop(); burst(innerWidth / 2, innerHeight / 2, { color: "#fff6e0", count: 160, power: 15 }); }
      else if (state.game.id === "bomb" || state.reveal.boom) sounds.boom();
      else sounds.reveal();
    }
    return;
  }
  const v = state.view;
  const old = was.view;
  if (!v || !old || state.round !== was.round) return;
  if (state.game.id === "brawl") {
    if (v.last?.n !== old.last?.n) { sounds.trap(); noise({ length: 0.25, volume: 0.5, cutoff: 900 }); }
    else if (String(v.gems) !== String(old.gems)) sounds.blip();
    if (v.piece !== old.piece) sounds.intro();
  }
  if (state.game.id === "chairs" && v.stage === "sit" && old.stage !== "sit") sounds.go();
  if (state.game.id === "copycat" && v.now && v.shown !== old.shown) tone(260 + v.shown * 70, { length: 0.3, type: "triangle", volume: 0.2 });
  if (state.game.id === "lights" && v.green !== old.green) (v.green ? sounds.go : sounds.trap)();
  if (state.game.id === "snatch" && v.last?.n !== old.last?.n) (v.last.icon === "💣" ? sounds.boom : sounds.blip)();
  if (state.game.id === "dodge" && v.out.length > old.out.length) noise({ length: 0.4, volume: 0.7, cutoff: 500 });
  if (state.game.kind === "arena" && v.out.length > old.out.length) { noise({ length: 0.5, volume: 0.8, cutoff: 700 }); tone(500, { length: 0.5, to: 60, type: "sawtooth" }); }
  if (state.game.id === "missing" && v.stage !== old.stage) (v.stage === "dark" ? sounds.trap : sounds.blip)();
  if (["cards", "rps"].includes(state.game.id) && v.stage !== old.stage) sounds.reveal();
  if (state.game.id === "house" && v.beat !== old.beat) sounds.blip();
  if (state.game.id === "bomb" && v.out.length > old.out.length) sounds.boom();
  else if (state.game.id === "bomb" && String(v.holders) !== String(old.holders)) sounds.pass();
  if (finished(v).length > finished(old).length) sounds.blip();
  if (state.game.id === "pop" && Object.keys(v.banked).length > Object.keys(old.banked).length) sounds.blip();
}

function onTick(left) {
  if (left <= 5 && left > 0 && state.phase === "play") sounds.tick();
}

let nextBombTick = 0;
let nextNote = 0;
const TUNE = [392, 494, 587, 494, 440, 523, 659, 523];
let noteAt = 0;
let lastMidnight = null;
let nextFirework = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (!state) return;
  const live = (key) => stage.querySelector(`[data-live="${key}"]`);
  const id = state.phase === "play" ? state.game.id : null;
  if (id === "dodge") drawRoad();
  if (state.game?.kind === "arena" && id && state.view && floor) drawArena();
  if (id === "pop" && state.view) {
    const t = Math.max(0, elapsed());
    live("pop").textContent = Math.round(10 * Math.exp((state.view.rate * t) / 1000));
    stage.style.setProperty("--shake", Math.min(1, t / 14000));
  }
  if (id === "stop" && state.view) {
    const t = Math.max(0, elapsed());
    live("stop").textContent = t < state.view.hideAt ? seconds(t) : "?.??";
  }
  if (id === "chairs" && state.view?.stage === "music" && now > nextNote) {
    tone(TUNE[noteAt++ % TUNE.length], { length: 0.16, type: "triangle", volume: 0.25 });
    nextNote = now + 170;
  }
  if (id === "bomb" && state.view && now > nextBombTick) {
    sounds.bombTick();
    nextBombTick = now + Math.max(110, 700 - elapsed() / 30);
  }
  if (state.phase === "midnight") {
    const left = toMidnight();
    live("midnight-label").textContent = left > 10 ? "Find your people. Midnight in" : left > 0 ? "" : "Happy New Year";
    live("midnight").textContent = left > 10 ? clockText(left) : left > 0 ? left : state.newYear;
    if (left !== lastMidnight && left <= 10 && left > 0) sounds.bell();
    if (left <= 0 && lastMidnight > 0) { sounds.fanfare(); confetti(); }
    if (left <= 0 && now > nextFirework) { firework(); nextFirework = now + 250 + Math.random() * 500; }
    lastMidnight = left;
  }
}
requestAnimationFrame(frame);
setInterval(() => {
  if (!state) return;
  const left = toMidnight();
  $("to-midnight").textContent = left > 0 && left < 6 * 3600 && state.phase !== "midnight" ? `Midnight in ${clockText(left)}` : "";
}, 250);

// ---------- Connection and controls ----------

socket.on("state", (next) => { if (!checkBuild(next)) return; state = next; syncClocks(); draw(); react(); });
socket.on("join-options", (options) => { join = options; if (state) draw(); });
socket.on("connect", () => { $("offline").hidden = true; });
socket.on("disconnect", () => { $("offline").hidden = false; });
socket.on("emoji", (emoji, from) => {
  const el = document.createElement("span");
  el.innerHTML = `${esc(emoji)}<b>${esc(from)}</b>`;
  el.style.left = `${5 + Math.random() * 88}%`;
  $("emoji").append(el);
  setTimeout(() => el.remove(), 3200);
});

document.addEventListener("click", (e) => {
  soundOn();
  document.querySelector('[data-tv="sound"]').hidden = true;
  const kick = e.target.closest("[data-kick]");
  if (kick && confirm(`Remove ${person(kick.dataset.kick).name} from the game?`)) return socket.emit("tv", "kick", kick.dataset.kick);
  const choose = e.target.closest("[data-choose]");
  if (choose) return socket.emit("tv", "choose", choose.dataset.choose);
  const action = e.target.closest("[data-tv]")?.dataset.tv;
  if (action === "full") {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen();
  } else if (action === "address") {
    join.push(join.shift());
    draw();
  } else if (action && action !== "sound") socket.emit("tv", action);
});
let idle;
document.addEventListener("mousemove", () => {
  document.body.classList.add("moving");
  clearTimeout(idle);
  idle = setTimeout(() => document.body.classList.remove("moving"), 2500);
});
