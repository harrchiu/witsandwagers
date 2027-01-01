const crypto = require("crypto");
const express = require("express");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const QRCode = require("qrcode");
const { Server } = require("socket.io");
const { games, meta } = require("./games");
const { laws } = require("./content");

const PORT = Number(process.env.PORT) || 4000;
const ROUNDS = Number(process.env.ROUNDS) || 7;
const SPEED = Number(process.env.SPEED) || 1; // above 1 shortens everything between games, for testing
const MAX_PLAYERS = 20;
const FACES = ["🦊", "🐸", "🐙", "🦄", "🐼", "🦖", "🐷", "🐵", "🦁", "🐧", "🦉", "🐝", "🦈", "🐢", "🦩", "🐻", "👽", "🤖", "👻", "🤡", "🍕", "🌵", "🍄", "🔥"];
const SECONDS = { pick: 10, intro: 4.5, board: 3.5, final: 30, midnightAfter: 30 };
const MIDNIGHT_HOLD_MS = 120000; // longer than any round, so midnight never lands in the middle of one

// Pages reload themselves when this changes, so nobody is left running an old version after an update.
const pub = path.join(__dirname, "public");
const BUILD = crypto.createHash("sha1").update(fs.readdirSync(pub).filter((f) => /\.(js|css|html)$/.test(f)).map((f) => fs.readFileSync(path.join(pub, f))).join("")).digest("hex").slice(0, 10);

const app = express();
const server = http.createServer(app);
const io = new Server(server, { pingInterval: 5000, pingTimeout: 6000 });
app.get("/tv", (req, res) => res.sendFile(path.join(pub, "tv.html")));
app.use(express.static(pub));

// ---------- State ----------

// Keyed by a private key each phone keeps, so a locked or refreshed phone gets its seat back.
const players = new Map();
let nextId = 1;
const all = () => [...players.values()];
const byId = (id) => all().find((p) => p.id === id);
const online = () => all().filter((p) => p.sockets.size);

// Phases: lobby -> (pick -> intro -> play -> reveal -> board) x ROUNDS -> final -> the next match
// plus "paused" and "midnight", which only happen between rounds.
const s = { phase: "lobby", round: 0, endsAt: null, law: null, played: [], pauseBy: null };
let timer = null;
let resume = null; // what to do after a pause or midnight
let round = null; // the mini-game being played

const rand = () => crypto.randomInt(2 ** 32) / 2 ** 32;
const pick = (list) => list[Math.floor(rand() * list.length)];
function shuffle(list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
// Deals from a shuffled deck, so nothing repeats until everything has come up.
const decks = {};
function draw(name, list) {
  if (!decks[name]?.length) decks[name] = shuffle(list);
  return decks[name].pop();
}

const multiplier = () => (s.round >= ROUNDS ? 3 : s.round > ROUNDS / 2 ? 2 : 1);

function setPhase(phase, seconds, next) {
  clearTimeout(timer);
  s.phase = phase;
  const ms = seconds ? (seconds * 1000) / SPEED : null;
  s.endsAt = ms && Date.now() + ms;
  if (ms) timer = setTimeout(next, ms);
  broadcast();
}

// ---------- Match flow ----------

// Every step between rounds comes through here, so pausing and midnight never cut a game off.
function between(next) {
  if (midnightSoon()) return startMidnight(next);
  if (s.pauseBy) {
    resume = next;
    return setPhase("paused");
  }
  next();
}

function startMatch() {
  if (online().length < 2) return toLobby();
  for (const p of all()) Object.assign(p, { score: 0, gain: 0, stats: {} });
  Object.assign(s, { round: 0, played: [], final: null });
  nextRound();
}

function toLobby() {
  s.round = 0;
  setPhase("lobby");
}

// ORDER=chairs,whack plays those games first. The names are the ones used in the code.
const order = (process.env.ORDER || "").split(",").filter((id) => Object.hasOwn(games, id));
const timesPlayed = {};

// Seats, crowns and games played survive a restart, for updating mid-party. Forgotten after 12 hours.
const SAVE_FILE = process.env.SAVE_FILE || path.join(__dirname, ".tonight.json");
function save() {
  const seats = [...players].map(([key, { id, name, face, crowns, streak }]) => [key, { id, name, face, crowns, streak }]);
  fs.writeFile(SAVE_FILE, JSON.stringify({ at: Date.now(), nextId, timesPlayed, decks, seats }), () => {});
}
try {
  const saved = JSON.parse(fs.readFileSync(SAVE_FILE, "utf8"));
  if (Date.now() - saved.at < 12 * 3600 * 1000) {
    nextId = saved.nextId;
    Object.assign(timesPlayed, saved.timesPlayed);
    Object.assign(decks, saved.decks);
    for (const [key, p] of saved.seats) players.set(key, { ...p, score: 0, gain: 0, stats: {}, sockets: new Set() });
  }
} catch { /* nothing saved yet */ }

function nextRound() {
  const here = online();
  if (here.length < 2) return toLobby();
  for (const p of all()) p.gain = 0;
  s.round++;
  const allowed = Object.keys(games).filter((id) => !games[id].benched && here.length >= (games[id].min || 2));
  const opener = order.findIndex((id) => here.length >= (games[id].min || 2));
  if (opener >= 0) return intro(order.splice(opener, 1)[0]);
  const options = threeGames(allowed, []);
  // Round 1 is a surprise. After that, last place chooses.
  if (s.round === 1 || options.length === 1) return intro(options[0]);
  const low = Math.min(...here.map((p) => p.score));
  s.pick = { by: pick(here.filter((p) => p.score === low)).id, options, allowed, shown: options };
  startPick();
}

function startPick() {
  setPhase("pick", SECONDS.pick, () => intro(pick(s.pick.options)));
}

// Three games nobody has played tonight, until those run out. Then the least played.
function threeGames(allowed, skip) {
  let fresh = allowed.filter((id) => !skip.includes(id) && !s.played.includes(id));
  if (!fresh.length) fresh = allowed.filter((id) => id !== s.played.at(-1));
  const taste = (id) => Number(games[id].isNew || 0) + (games[id].lively ? 1 : 0) - (games[id].brainy ? 1.5 : 0);
  const ranked = shuffle(fresh).sort((a, b) => (timesPlayed[a] || 0) - (timesPlayed[b] || 0) || taste(b) - taste(a));
  const firstBrainy = ranked.find((id) => games[id].brainy);
  return ranked.filter((id) => !games[id].brainy || id === firstBrainy).slice(0, 3);
}

// "3 new games": swaps the choices for three that haven't been shown this time.
function rerollPick() {
  if (s.phase !== "pick") return;
  let options = threeGames(s.pick.allowed, s.pick.shown);
  if (options.every((id) => s.pick.options.includes(id)) || options.some((id) => s.pick.shown.includes(id))) {
    s.pick.shown = [];
    options = threeGames(s.pick.allowed, s.pick.options);
  }
  s.pick.options = options;
  s.pick.shown = [...s.pick.shown, ...options];
  startPick();
}

function intro(id) {
  timesPlayed[id] = (timesPlayed[id] || 0) + 1;
  save();
  s.game = id;
  s.played.push(id);
  setPhase("intro", SECONDS.intro, play);
}

function play() {
  const game = games[s.game];
  const ids = online().map((p) => p.id);
  if (ids.length < (game.min || 2)) return abandonRound();
  const started = Date.now();
  const timers = new Set();
  let stageTimer = null;
  let soon = null;
  const mine = round = { ids, timers, game, over: false };
  const ctx = mine.ctx = {
    ids, rand, pick, shuffle, draw,
    name: (id) => byId(id)?.name ?? "someone",
    online: (id) => Boolean(byId(id)?.sockets.size),
    elapsed: () => Date.now() - started,
    after(ms, fn) {
      const t = setTimeout(() => { timers.delete(t); if (!mine.over) fn(); }, ms);
      timers.add(t);
      return t;
    },
    stage(seconds, fn) {
      clearTimeout(stageTimer);
      s.endsAt = game.noTimer ? null : Date.now() + seconds * 1000;
      stageTimer = ctx.after(seconds * 1000 + 300, fn); // a little grace for Wi-Fi
    },
    everyone: (test) => ids.every((id) => !ctx.online(id) || test(id)),
    update: () => { if (!mine.over) broadcast(); },
    // Hides the countdown between the parts of a game.
    untimed() { clearTimeout(stageTimer); s.endsAt = null; },
    // `id` is whoever just tapped: they see the result right away, everyone else a moment later.
    updateSoon(id) {
      if (mine.over) return;
      const tapper = id && byId(id);
      if (tapper) for (const sid of tapper.sockets) { const socket = io.sockets.sockets.get(sid); if (socket) send(socket); }
      soon ??= ctx.after(100, () => { soon = null; broadcast(); });
    },
    // Fast updates for the big screen only.
    tv(data) { for (const socket of io.sockets.sockets.values()) if (socket.data.tv) socket.emit("arena", data); },
    stat(id, key, n = 1) { const p = byId(id); if (p) p.stats[key] = (p.stats[key] || 0) + n; },
    end: () => { if (!mine.over) endRound(); },
  };
  clearTimeout(timer);
  s.phase = "play";
  s.endsAt = null;
  mine.data = game.start(ctx);
  broadcast();
}

function stopRound() {
  if (!round) return;
  round.over = true;
  for (const t of round.timers) clearTimeout(t);
}

function endRound() {
  const { game, data, ctx } = round;
  const { points, reveal } = game.finish(data, ctx);
  stopRound();
  for (const p of all()) p.gain = (points[p.id] || 0) * multiplier();
  round.reveal = reveal;
  setPhase("reveal", game.revealMs / 1000, () => {
    for (const p of all()) p.score += p.gain; // kept back until now so phones don't spoil the reveal
    setPhase("board", SECONDS.board, () => (s.round >= ROUNDS ? endMatch() : between(nextRound)));
  });
}

// Skips to another game without using up the round.
function abandonRound() {
  stopRound();
  s.round--;
  between(nextRound);
}

const AWARDS = {
  bombed: ["Blast Magnet", (n) => `blown up ${times(n)}`],
  eaten: ["Light Snack", (n) => `eaten ${times(n)}`],
  tripped: ["Two Left Feet", (n) => `tripped ${times(n)}`],
  shoved: ["Lightweight", (n) => `shoved off the ring ${times(n)}`],
  bitten: ["Brains for Dinner", (n) => `bitten ${times(n)}`],
  crashed: ["License Revoked", (n) => `crashed ${times(n)}`],
  fell: ["Gravity's Favorite", (n) => `fell off the wall ${times(n)}`],
  caught: ["Zero Self Control", (n) => `moved on red ${times(n)}`],
  stabs: ["Et Tu", (n) => `stabbed ${n === 1 ? "a friend" : `${n} friends`} in the back`],
  whacked: ["Most Punchable Face", (n) => `got smacked ${times(n)}`],
  greedy: ["Hand in the Cookie Jar", (n) => `caught with the pot ${times(n)}`],
  captures: ["Grandmaster of Violence", (n) => `captured ${n} ${n === 1 ? "person" : "people"} in Board Brawl`],
  steals: ["Biggest Snake", (n) => `stole ${times(n)}`],
  betrayed: ["Too Pure for This World", (n) => `betrayed ${times(n)}`],
  popped: ["Never Learned", (n) => `got greedy and popped ${times(n)}`],
  boomed: ["Crash Test Dummy", (n) => `blown up ${times(n)}`],
  early: ["Itchy Trigger Finger", (n) => `jumped the gun ${times(n)}`],
  votes: ["The Usual Suspect", (n) => `named ${times(n)} by the room`],
  fooled: ["Professional Liar", (n) => `got away with faking it ${times(n)}`],
  clock: ["Human Metronome", () => "stopped the clock within a tenth of a second"],
  clash: ["Great Minds", (n) => `picked the same number as someone ${times(n)}`],
  taps: ["Broke Their Screen", (n) => `mashed ${n} taps in Tug of War`],
};
const times = (n) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);

function endMatch() {
  const best = Math.max(...all().map((p) => p.score));
  const winners = all().filter((p) => p.score === best);
  for (const p of all()) {
    p.streak = winners.includes(p) ? (p.streak || 0) + 1 : 0;
    if (winners.includes(p)) p.crowns++;
  }
  save();
  const awards = [];
  for (const key of shuffle(Object.keys(AWARDS))) {
    const taken = awards.map((a) => a.id);
    const top = all().filter((p) => p.stats[key] && !taken.includes(p.id)).sort((a, b) => b.stats[key] - a.stats[key])[0];
    if (top && awards.length < 3) awards.push({ id: top.id, title: AWARDS[key][0], why: AWARDS[key][1](top.stats[key]) });
  }
  s.law = null;
  s.final = { winners: winners.map((p) => p.id), awards, laws: [1, 2, 3].map(() => draw("laws", laws)), again: [] };
  showFinal();
}

function showFinal() {
  setPhase("final", SECONDS.final, leaveFinal);
}

function setLaw(text) {
  const by = byId(s.final.winners[0]);
  s.law = { text, by: by ? by.name : "The champion" };
}

function leaveFinal() {
  if (!s.law) setLaw(pick(s.final.laws));
  between(startMatch);
}

// ---------- Midnight ----------

// MIDNIGHT_IN=90 pretends midnight is 90 seconds after start, to try it out.
const midnight = process.env.MIDNIGHT_IN
  ? Date.now() + Number(process.env.MIDNIGHT_IN) * 1000
  : new Date(new Date().getFullYear() + 1, 0, 1).getTime();
const newYear = new Date(midnight + 43200000).getFullYear();
let midnightDone = false;
const midnightSoon = () => !midnightDone && midnight - Date.now() < MIDNIGHT_HOLD_MS;

function startMidnight(next) {
  midnightDone = true;
  clearTimeout(timer);
  s.phase = "midnight";
  s.endsAt = null;
  broadcast();
  timer = setTimeout(() => between(next), Math.max(0, midnight - Date.now()) + SECONDS.midnightAfter * 1000);
}

setInterval(() => {
  if (!midnightSoon()) return;
  if (s.phase === "lobby") startMidnight(toLobby);
  else if (s.phase === "final") startMidnight(showFinal);
  else if (s.phase === "paused") startMidnight(resume);
}, 500);

// ---------- Sending state ----------

function publicState() {
  const inGame = ["intro", "play", "reveal"].includes(s.phase);
  return {
    build: BUILD,
    phase: s.phase,
    round: s.round,
    rounds: ROUNDS,
    multiplier: multiplier(),
    msLeft: s.endsAt && Math.max(0, s.endsAt - Date.now()),
    pauseBy: s.pauseBy,
    law: s.law,
    msToMidnight: midnight - Date.now(),
    newYear,
    faces: FACES,
    game: inGame ? meta(s.game) : null,
    pick: s.phase === "pick" ? { by: s.pick.by, options: s.pick.options.map(meta) } : null,
    reveal: s.phase === "reveal" ? round.reveal : null,
    final: s.phase === "final" ? s.final : null,
    playing: ["play", "reveal"].includes(s.phase) ? round.ids : null,
    players: all().map((p) => ({
      id: p.id, name: p.name, face: p.face, score: p.score, crowns: p.crowns, streak: p.streak || 0,
      online: p.sockets.size > 0, gain: ["reveal", "board"].includes(s.phase) ? p.gain : 0,
    })),
  };
}

function send(socket, state = publicState()) {
  const you = players.get(socket.data.key)?.id ?? null;
  const id = socket.data.tv ? null : you;
  const view = s.phase === "play" && round.data ? round.game.view(round.data, id, round.ctx) : null;
  socket.emit("state", { ...state, you, view });
}

function broadcast() {
  const state = publicState();
  for (const socket of io.sockets.sockets.values()) if (socket.data.ready) send(socket, state);
}

// ---------- Connections ----------

function togglePause(name) {
  s.pauseBy = s.pauseBy ? null : name;
  if (!s.pauseBy && s.phase === "paused") return between(resume);
  broadcast();
}

const tvActions = {
  start: () => s.phase === "lobby" && between(startMatch),
  pause: () => togglePause("the TV"),
  reroll: rerollPick,
  choose: (id) => s.phase === "pick" && s.pick.options.includes(id) && intro(id),
  skip() {
    if (["pick", "intro", "play"].includes(s.phase)) abandonRound();
  },
  end() {
    if (!["pick", "intro", "play", "reveal", "board", "paused"].includes(s.phase)) return;
    stopRound();
    s.pauseBy = null;
    if (all().some((p) => p.score)) endMatch();
    else toLobby();
  },
  kick(id) {
    for (const [key, p] of players) if (p.id === id) players.delete(key);
    save();
    broadcast();
  },
};

io.on("connection", (socket) => {
  const { key, tv } = socket.handshake.auth || {};
  socket.data.ready = true;
  if (tv) {
    socket.data.tv = true;
    socket.on("tv", (action, arg) => {
      if (typeof action === "string" && Object.hasOwn(tvActions, action)) tvActions[action](arg);
    });
    joinOptions().then((options) => socket.emit("join-options", options));
    return send(socket);
  }

  if (typeof key !== "string" || key.length < 8) return socket.disconnect();
  socket.data.key = key;
  const me = () => players.get(key);
  if (me()) {
    me().sockets.add(socket.id);
    broadcast();
  } else send(socket);

  socket.on("join", (rawName, face, reply) => {
    if (typeof reply !== "function" || me()) return;
    const name = typeof rawName === "string" ? rawName.trim().slice(0, 12) : "";
    if (!name) return reply("Enter a name.");
    const match = [...players].find(([, p]) => p.name.toLowerCase() === name.toLowerCase());
    if (match && match[1].sockets.size) return reply("Someone is already using that name.");
    if (match) { // same person on a different phone or browser
      players.delete(match[0]);
      players.set(key, match[1]);
    } else {
      if (players.size >= MAX_PLAYERS) return reply("The game is full.");
      const free = FACES.filter((f) => !all().some((p) => p.face === f));
      // Latecomers start level with last place, not at zero.
      const score = s.round && players.size ? Math.min(...all().map((p) => p.score)) : 0;
      players.set(key, {
        id: `p${nextId++}`, name, face: free.includes(face) ? face : pick(free),
        score, gain: 0, crowns: 0, stats: {}, sockets: new Set(),
      });
    }
    me().sockets.add(socket.id);
    reply(null);
    save();
    broadcast();
  });

  socket.on("play", (msg, roundNumber) => {
    const p = me();
    // The round number stops a late tap from counting in the next game.
    if (!p || s.phase !== "play" || roundNumber !== s.round || !round.ids.includes(p.id)) return;
    round.game.input(round.data, p.id, msg, round.ctx);
  });

  socket.on("pause", () => me() && togglePause(me().name));
  socket.on("pick", (id) => {
    if (s.phase === "pick" && s.pick.by === me()?.id && s.pick.options.includes(id)) intro(id);
  });
  socket.on("reroll", () => s.pick?.by === me()?.id && rerollPick());
  socket.on("law", (i) => {
    if (s.phase !== "final" || s.law || s.final.winners[0] !== me()?.id || !s.final.laws[i]) return;
    setLaw(s.final.laws[i]);
    broadcast();
  });
  socket.on("again", () => {
    if (s.phase !== "final" || !me() || s.final.again.includes(me().id)) return;
    s.final.again.push(me().id);
    if (online().every((p) => s.final.again.includes(p.id))) leaveFinal();
    else broadcast();
  });

  let lastEmoji = 0;
  socket.on("emoji", (emoji) => {
    if (!me() || !["😂", "🔥", "💀", "🐍", "👏", "😭"].includes(emoji) || Date.now() - lastEmoji < 120) return;
    lastEmoji = Date.now();
    for (const other of io.sockets.sockets.values()) if (other.data.tv) other.emit("emoji", emoji, me().name);
  });

  socket.on("disconnect", () => {
    me()?.sockets.delete(socket.id);
    broadcast();
  });
});

// ---------- Startup ----------

// A bug in one mini-game shouldn't wipe tonight's crowns. "Skip game" on the TV gets past it.
process.on("uncaughtException", (err) => {
  if (!server.listening) { console.error(err); process.exit(1); }
  console.error("Something broke, but the game is still running:", err);
});

function localAddresses() {
  if (process.env.HOST_IP) return [process.env.HOST_IP];
  const virtual = /^(docker|br-|veth|virbr|utun|tun|tap|tailscale|zt|vmnet|vboxnet|bridge)|vEthernet|VirtualBox|VMware|WSL/i;
  const rank = (ip) => (ip.startsWith("192.168.") ? 0 : ip.startsWith("10.") ? 1 : 2);
  return Object.entries(os.networkInterfaces())
    .filter(([name]) => !virtual.test(name))
    .flatMap(([, addrs]) => addrs)
    .filter((a) => a.family === "IPv4" && !a.internal && !a.address.startsWith("169.254."))
    .map((a) => a.address)
    .sort((a, b) => rank(a) - rank(b));
}

function joinOptions() {
  const addresses = localAddresses();
  return Promise.all((addresses.length ? addresses : ["localhost"]).map(async (address) => {
    const url = `http://${address}:${PORT}`;
    return { url, qr: await QRCode.toDataURL(url, { width: 800, margin: 2 }) };
  }));
}

server.on("error", (err) => {
  if (err.code !== "EADDRINUSE") throw err;
  console.error(`Port ${PORT} is already in use. Set the PORT environment variable to another number.`);
  process.exit(1);
});

server.listen(PORT, "0.0.0.0", () => {
  const [address] = localAddresses();
  console.log(`\nONE MORE ROUND\n\nPut this on the TV:\n  http://localhost:${PORT}/tv`);
  console.log(`\nPhones join at (or scan the QR code on the TV):\n  http://${address || "localhost"}:${PORT}`);
  if (!address) console.log("  No Wi-Fi address found. Connect to Wi-Fi, then refresh the TV page.");
  console.log("\nPress Ctrl+C to stop.\n");
});
