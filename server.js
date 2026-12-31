const crypto = require("crypto");
const express = require("express");
const http = require("http");
const os = require("os");
const path = require("path");
const QRCode = require("qrcode");
const { Server } = require("socket.io");
const { buildSlots, winningSlot, validBets, scorePlayer } = require("./game");
const questions = require("./questions.json");

const PORT = Number(process.env.PORT) || 3000;
const ROUNDS = Number(process.env.ROUNDS) || 7;
const GUESS_SECONDS = Number(process.env.GUESS_SECONDS) || 30;
const COLORS = 12; // matches the .color-N classes in styles.css
const GRACE_MS = 700; // lets last-instant submissions arrive over Wi-Fi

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
const game = { phase: "lobby", round: 0, betSeconds: Number(process.env.BET_SECONDS) || 30 };
clearRound();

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
    answer: null, // stays null until reveal when the host answers later
    guesses: {}, // player id -> number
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

function setPhase(phase, seconds, onTimeout) {
  clearTimeout(timer);
  game.phase = phase;
  game.endsAt = seconds ? Date.now() + seconds * 1000 : null;
  if (seconds) timer = setTimeout(onTimeout, seconds * 1000 + GRACE_MS);
  broadcast();
}

function startQuestion({ question, answer }) {
  clearRound();
  game.question = question;
  game.answer = answer;
  setPhase("guess", GUESS_SECONDS, endGuessing);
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

function everyoneGuessed() {
  return [...players.values()].every((p) => !p.sockets.size || p.id in game.guesses);
}

// Only the laptop's host screen can do these; host phones can do the rest.
const laptopOnly = ["toggleHost", "kick"];

const hostActions = {
  // Starts the game or the next round. With no custom question, draws one.
  // A custom question with a null answer gets its answer at reveal.
  next(custom) {
    if (!["lobby", "results"].includes(game.phase)) return;
    if (!players.size || game.round >= ROUNDS) return;
    let question = drawQuestion;
    if (custom) {
      const text = String(custom.question || "").trim().slice(0, 300);
      if (!text || (custom.answer !== null && !Number.isFinite(custom.answer))) return;
      question = () => ({ question: text, answer: custom.answer });
    }
    game.round++;
    startQuestion(question());
  },
  skip() {
    const nobodyGuessed = game.phase === "guesses" && game.slots.length === 1;
    const noAnswerFound = game.phase === "closed" && game.answer === null;
    if (game.phase === "guess" || nobodyGuessed || noAnswerFound) startQuestion(drawQuestion());
  },
  endGuessing() {
    if (game.phase === "guess") endGuessing();
  },
  startBetting() {
    if (game.phase === "guesses" && game.slots.length > 1) setPhase("bet", game.betSeconds, endBetting);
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
    }
    broadcast();
  },
};

// ---------- Sending state ----------

// Everything here is visible to every phone, so the answer appears only once
// `results` is set, and guesses only once guessing is over.
function publicState() {
  return {
    phase: game.phase,
    round: game.round,
    rounds: ROUNDS,
    betSeconds: game.betSeconds,
    question: game.question,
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
      guessed: p.id in game.guesses,
      bets: game.bets[p.id] || [],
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
  const you = p ? { id: p.id, guess: game.guesses[p.id] ?? null } : null;
  socket.emit("state", { ...state, you });
}

// ---------- Connections ----------

io.on("connection", (socket) => {
  const { key, token } = socket.handshake.auth || {};

  if (token !== undefined) {
    if (token !== hostToken) return socket.emit("bad-token");
    socket.on("host", (action, data) => {
      if (Object.hasOwn(hostActions, action)) hostActions[action](data);
    });
    joinOptions().then((options) => socket.emit("join-options", options));
    return sendState(socket);
  }

  if (typeof key !== "string" || key.length < 8) return socket.disconnect();
  socket.data.key = key;
  const me = () => players.get(key);
  if (me()) {
    me().sockets.add(socket.id);
    broadcast();
  } else {
    sendState(socket);
  }

  socket.on("join", (rawName, reply) => {
    if (typeof reply !== "function" || me()) return;
    const name = String(rawName || "").trim().slice(0, 16);
    if (!name) return reply("Enter a name.");
    const match = [...players].find(([, p]) => p.name.toLowerCase() === name.toLowerCase());
    if (match) {
      // Someone who lost their saved key can take their old seat back.
      const [oldKey, old] = match;
      if (old.sockets.size) return reply("That name is taken.");
      players.delete(oldKey);
      players.set(key, old);
    } else {
      players.set(key, { id: nextPlayerId++, name, color: pickColor(), host: false, score: 0, sockets: new Set() });
    }
    me().sockets.add(socket.id);
    reply(null);
    broadcast();
  });

  socket.on("host", (action, data) => {
    if (!me()?.host || laptopOnly.includes(action)) return;
    if (Object.hasOwn(hostActions, action)) hostActions[action](data);
  });

  socket.on("guess", (value) => {
    if (game.phase !== "guess" || !me() || !Number.isFinite(value)) return;
    game.guesses[me().id] = value;
    if (everyoneGuessed()) endGuessing();
    else broadcast();
  });

  // Bets can change freely until time runs out or the host closes them.
  socket.on("bets", (bets) => {
    if (game.phase !== "bet" || !me()) return;
    if (!validBets(bets, game.slots.length, me().score)) return;
    game.bets[me().id] = bets.map(({ slot, extra }) => ({ slot, extra }));
    broadcast();
  });

  socket.on("disconnect", () => {
    if (!me()) return;
    me().sockets.delete(socket.id);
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
