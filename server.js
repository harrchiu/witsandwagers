const crypto = require("crypto");
const express = require("express");
const http = require("http");
const os = require("os");
const path = require("path");
const QRCode = require("qrcode");
const { Server } = require("socket.io");
const { buildSlots, winningSlot, validBets, scorePlayer } = require("./game");
const { makeShapesRound, makeDotsRound } = require("./shapes");
const questions = require("./questions.json");

const PORT = Number(process.env.PORT) || 3000;
const ROUNDS = { // per game mode
  trivia: Number(process.env.ROUNDS) || 7,
  shapes: Number(process.env.ROUNDS) || 10,
  dots: Number(process.env.ROUNDS) || 10,
};
const GUESS_SECONDS = Number(process.env.GUESS_SECONDS) || 30;
const READY_SECONDS = 3; // shapes and dots modes: countdown before they appear
const SHOW_SECONDS = Number(process.env.SHOW_SECONDS) || 3; // shapes and dots modes: how long they stay up
const COLORS = 12; // matches the .color-N classes in styles.css
const GRACE_MS = 700; // lets last-instant submissions arrive over Wi-Fi
const AWAY_MS = 5000; // how long a phone can drop out before guessing stops waiting for it

const hostToken = crypto.randomBytes(8).toString("hex");
const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.get("/host", (req, res) => res.sendFile(path.join(__dirname, "public", "host.html")));
app.use(express.static(path.join(__dirname, "public")));

// ---------- State ----------

// Keyed by a private key each phone keeps in localStorage, so a locked phone
// or page refresh reconnects to the same player. Only `id` is ever shared.
const players = new Map();
let nextPlayerId = 1;

// Phases: lobby -> guess -> guesses -> bet -> closed -> results -> (guess | final)
// Shapes and dots modes go through ready -> show before each guess.
// `step` goes up with every new phase or question. Clients send it back, so a
// late or repeated message meant for an earlier step is ignored.
const game = { phase: "lobby", mode: "trivia", hideBets: false, step: 0, round: 0, betSeconds: Number(process.env.BET_SECONDS) || 30 };
clearRound();

// Phones asking to take over an offline player's seat: request id -> { socket, key, playerId }
const seatRequests = new Map();
let nextRequestId = 1;

let timer = null;
let deck = [];

// First color nobody is using. Past 12 players, colors repeat.
function pickColor() {
  const used = new Set([...players.values()].map((p) => p.color));
  for (let i = 0; i < COLORS; i++) if (!used.has(i)) return i;
  return players.size % COLORS;
}

function clearRound() {
  Object.assign(game, {
    question: null,
    scene: null, // shapes and dots modes: what the big screen shows
    ask: null, // shapes mode: { shape, color } to count, null meaning any
    answer: null, // stays null until reveal when the host answers later
    guesses: {}, // player id -> number
    editing: new Set(), // ids of players changing a guess; the old one counts if time runs out
    slots: [],
    bets: {}, // player id -> [{ slot, extra }]
    results: null,
    endsAt: null,
  });
}

function drawQuestion() {
  if (!deck.length) {
    deck = [...questions];
    for (let i = deck.length - 1; i > 0; i--) {
      const j = crypto.randomInt(i + 1);
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
  }
  return deck.pop();
}

// ---------- Phases ----------

function setPhase(phase, seconds, onTimeout, graceMs = GRACE_MS) {
  clearTimeout(timer);
  if (phase !== game.phase) game.step++;
  game.phase = phase;
  game.endsAt = seconds ? Date.now() + seconds * 1000 : null;
  if (seconds) timer = setTimeout(onTimeout, seconds * 1000 + graceMs);
  broadcast();
}

function startQuestion({ question, answer }) {
  clearRound();
  game.question = question;
  game.answer = answer;
  game.step++;
  setPhase("guess", GUESS_SECONDS, endGuessing);
}

function startScene() {
  clearRound();
  Object.assign(game, game.mode === "dots" ? makeDotsRound(game.round) : makeShapesRound(game.round));
  game.step++;
  setPhase("ready", READY_SECONDS, () => setPhase("show", SHOW_SECONDS, askAboutScene, 0), 0);
}

function askAboutScene() {
  // In shapes mode, clients draw the shape from `ask`.
  game.question = game.mode === "dots" ? "How many dots?" : "How many?";
  setPhase("guess", GUESS_SECONDS, endGuessing);
}

function startRandomRound() {
  if (game.mode === "trivia") startQuestion(drawQuestion());
  else startScene();
}

function endGuessing() {
  game.slots = buildSlots(Object.values(game.guesses));
  setPhase("guesses");
}

function endBetting() {
  setPhase("closed");
}

function reveal() {
  const winner = winningSlot(game.slots, game.answer);
  const scores = {};
  for (const p of players.values()) {
    const result = scorePlayer({
      guess: game.guesses[p.id],
      bets: game.bets[p.id],
      slots: game.slots,
      winner,
    });
    p.score += result.delta;
    scores[p.id] = result;
  }
  game.results = { answer: game.answer, winner, scores };
  setPhase("results");
}

// Ends guessing once nobody is left to wait for.
function endGuessingIfDone() {
  if (game.phase !== "guess" || !Object.keys(game.guesses).length) return false;
  const waiting = [...players.values()].some((p) => {
    const away = !p.sockets.size && Date.now() - p.leftAt >= AWAY_MS;
    return !away && (!(p.id in game.guesses) || (p.sockets.size && game.editing.has(p.id)));
  });
  if (!waiting) endGuessing();
  return !waiting;
}

// ---------- Seats ----------

function connectSeat(player, socket) {
  player.sockets.add(socket.id);
  // The owner is back, so nobody else can have the seat.
  dropRequests((r) => r.playerId === player.id, "That name is taken.");
}

function dropRequests(matches, message) {
  for (const [id, request] of seatRequests) {
    if (!matches(request)) continue;
    seatRequests.delete(id);
    if (message) request.socket.emit("seat-refused", message);
  }
}

// Only the laptop's host screen can do these; host phones can do the rest.
const laptopOnly = ["toggleHost", "kick"];

const hostActions = {
  // Starts the game or the next round. With no custom question, draws one.
  // A custom question with a null answer gets its answer at reveal.
  next(custom) {
    if (!["lobby", "results"].includes(game.phase)) return;
    if (!players.size || game.round >= ROUNDS[game.mode]) return;
    if (custom) {
      if (game.mode !== "trivia") return;
      if (typeof custom.question !== "string") return;
      const text = custom.question.trim().slice(0, 300);
      if (!text || (custom.answer !== null && !Number.isFinite(custom.answer))) return;
      game.round++;
      return startQuestion({ question: text, answer: custom.answer });
    }
    game.round++;
    startRandomRound();
  },
  skip() {
    const nobodyGuessed = game.phase === "guesses" && game.slots.length === 1;
    const noAnswerFound = game.phase === "closed" && game.answer === null;
    if (game.phase === "guess" || nobodyGuessed || noAnswerFound) startRandomRound();
  },
  setMode(mode) {
    if (game.phase !== "lobby" || typeof mode !== "string" || !Object.hasOwn(ROUNDS, mode)) return;
    game.mode = mode;
    broadcast();
  },
  endGuessing() {
    if (game.phase === "guess") endGuessing();
  },
  startBetting() {
    if (game.phase === "guesses" && game.slots.length > 1) setPhase("bet", game.betSeconds, endBetting);
  },
  // Whether the big screen hides bets for the last 10 seconds of betting.
  setHideBets(hide) {
    if (game.phase !== "lobby" || typeof hide !== "boolean") return;
    game.hideBets = hide;
    broadcast();
  },
  // Applies from the next time betting opens.
  setBetSeconds(seconds) {
    if (!Number.isInteger(seconds) || seconds < 5 || seconds > 300) return;
    game.betSeconds = seconds;
    broadcast();
  },
  // Extends the betting that is open now, without changing the usual length.
  addBetTime() {
    if (game.phase !== "bet") return;
    const msLeft = Math.max(0, game.endsAt - Date.now()) + 10000;
    setPhase("bet", msLeft / 1000, endBetting);
  },
  endBetting() {
    if (game.phase === "bet") endBetting();
  },
  reveal(answer) {
    if (game.phase !== "closed") return;
    if (game.answer === null) {
      if (!Number.isFinite(answer)) return;
      game.answer = answer;
    }
    reveal();
  },
  finish() {
    if (game.phase === "results") setPhase("final");
  },
  newGame() {
    if (game.phase !== "final") return;
    for (const p of players.values()) p.score = 0;
    game.round = 0;
    clearRound();
    setPhase("lobby");
  },
  // Lets a player run the game from their own phone while still playing.
  toggleHost(id) {
    for (const p of players.values()) if (p.id === id) p.host = !p.host;
    broadcast();
  },
  kick(id) {
    for (const [key, p] of players) {
      if (p.id !== id) continue;
      players.delete(key);
      delete game.guesses[id];
      delete game.bets[id];
      dropRequests((r) => r.playerId === id, "That player was removed. Join again.");
    }
    if (!endGuessingIfDone()) broadcast();
  },
  allowSeat(id) {
    const request = seatRequests.get(id);
    if (!request) return;
    const [oldKey, player] = [...players].find(([, p]) => p.id === request.playerId);
    players.delete(oldKey);
    players.set(request.key, player);
    seatRequests.delete(id);
    connectSeat(player, request.socket);
    broadcast();
  },
  refuseSeat(id) {
    const request = seatRequests.get(id);
    if (!request) return;
    dropRequests((r) => r === request, "The host said no. Use a different name.");
    broadcast();
  },
};

// `step` is what the sender was looking at. If the game has moved on, ignore it.
function runHostAction(action, data, step) {
  if (typeof action !== "string" || !Object.hasOwn(hostActions, action)) return;
  if (step != null && step !== game.step) return;
  hostActions[action](data);
}

// ---------- Sending state ----------

// Everything here is visible to every phone, so the answer appears only once
// `results` is set, and guesses only once guessing is over.
function publicState() {
  return {
    phase: game.phase,
    step: game.step,
    round: game.round,
    rounds: ROUNDS[game.mode],
    betSeconds: game.betSeconds,
    mode: game.mode,
    hideBets: game.hideBets,
    question: game.question,
    ask: game.question === null ? null : game.ask,
    needsAnswer: game.question !== null && game.answer === null,
    msLeft: game.endsAt ? Math.max(0, game.endsAt - Date.now()) : null,
    slots: game.slots.map((slot) => ({
      ...slot,
      by: [...players.values()]
        .filter((p) => slot.value !== null && game.guesses[p.id] === slot.value)
        .map((p) => p.name),
    })),
    players: [...players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      host: p.host,
      score: p.score,
      online: p.sockets.size > 0,
      guessed: p.id in game.guesses && !game.editing.has(p.id),
      bets: game.bets[p.id] || [],
    })),
    seatRequests: [...seatRequests].map(([id, r]) => ({
      id,
      name: [...players.values()].find((p) => p.id === r.playerId).name,
    })),
    results: game.results,
  };
}

function broadcast() {
  const state = publicState();
  for (const socket of io.sockets.sockets.values()) sendState(socket, state);
}

function sendState(socket, state = publicState()) {
  const p = players.get(socket.data.key);
  const you = p ? { id: p.id, guess: game.guesses[p.id] ?? null, editing: game.editing.has(p.id) } : null;
  // Only the big screen gets the shapes, and only while they're up.
  const scene = socket.data.bigScreen && game.phase === "show" ? game.scene : null;
  socket.emit("state", { ...state, you, scene });
}

// ---------- Connections ----------

io.on("connection", (socket) => {
  const { key, token } = socket.handshake.auth || {};

  if (token !== undefined) {
    if (token !== hostToken) return socket.emit("bad-token");
    socket.data.bigScreen = true;
    socket.on("host", runHostAction);
    joinOptions().then((options) => socket.emit("join-options", options));
    return sendState(socket);
  }

  if (typeof key !== "string" || key.length < 8) return socket.disconnect();
  socket.data.key = key;
  const me = () => players.get(key);
  if (me()) {
    connectSeat(me(), socket);
    broadcast();
  } else {
    sendState(socket);
  }

  socket.on("join", (rawName, reply) => {
    if (typeof reply !== "function" || me()) return;
    const name = typeof rawName === "string" ? rawName.trim().slice(0, 16) : "";
    if (!name) return reply("Enter a name.");
    dropRequests((r) => r.key === key);
    const match = [...players.values()].find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (match) {
      // Someone on a new phone can have their old seat back, if the host agrees.
      if (match.sockets.size) reply("That name is taken.");
      else {
        seatRequests.set(nextRequestId++, { socket, key, playerId: match.id });
        reply(`${match.name} is already playing. If that's you, ask the host to let you in. If not, use a different name.`);
      }
      return broadcast();
    }
    players.set(key, { id: nextPlayerId++, name, color: pickColor(), host: false, score: 0, sockets: new Set() });
    me().sockets.add(socket.id);
    reply(null);
    broadcast();
  });

  socket.on("host", (action, data, step) => {
    if (me()?.host && !laptopOnly.includes(action)) runHostAction(action, data, step);
  });

  const stale = (step) => step != null && step !== game.step;

  socket.on("guess", (value, step) => {
    if (game.phase !== "guess" || stale(step) || !me() || !Number.isFinite(value)) return;
    game.guesses[me().id] = value;
    game.editing.delete(me().id);
    if (!endGuessingIfDone()) broadcast();
  });

  // Keeps guessing open while a player changes their guess.
  socket.on("edit-guess", (step) => {
    if (game.phase !== "guess" || stale(step) || !me() || !(me().id in game.guesses)) return;
    game.editing.add(me().id);
    broadcast();
  });

  // Bets can change freely until time runs out or the host closes them.
  // The reply tells the phone its latest bets were handled, whether or not they were valid.
  socket.on("bets", (bets, step, reply) => {
    if (game.phase === "bet" && !stale(step) && me() && validBets(bets, game.slots.length, me().score)) {
      game.bets[me().id] = bets.map(({ slot, extra }) => ({ slot, extra }));
      broadcast();
    }
    if (typeof reply === "function") reply();
  });

  socket.on("disconnect", () => {
    dropRequests((r) => r.socket === socket);
    const player = me();
    if (player?.sockets.delete(socket.id) && !player.sockets.size) {
      player.leftAt = Date.now();
      setTimeout(endGuessingIfDone, AWAY_MS + 50);
    }
    broadcast();
  });
});

// ---------- Startup ----------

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

// Every address phones might reach, best guess first. Worked out fresh each
// time so it stays right if the laptop changes networks.
function joinOptions() {
  const addresses = localAddresses();
  return Promise.all((addresses.length ? addresses : ["localhost"]).map(async (address) => {
    const url = `http://${address}:${PORT}`;
    return { url, local: address === "localhost", qr: await QRCode.toDataURL(url, { width: 800, margin: 4 }) };
  }));
}

server.on("error", (err) => {
  if (err.code !== "EADDRINUSE") throw err;
  console.error(`Port ${PORT} is already in use. Set the PORT environment variable to another number.`);
  process.exit(1);
});

server.listen(PORT, "0.0.0.0", () => {
  const addresses = localAddresses();
  console.log(`\nHost screen (open on this laptop, keep private):`);
  console.log(`  http://localhost:${PORT}/host?token=${hostToken}`);
  console.log(`\nPlayers join at:\n  http://${addresses[0] || "localhost"}:${PORT}`);
  if (!addresses.length) console.log("  No Wi-Fi address found. Connect to Wi-Fi, then refresh the host screen.");
  console.log("\nPress Ctrl+C to stop.\n");
});
