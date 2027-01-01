// Used by both the TV and the phones.
const $ = (id) => document.getElementById(id);
const esc = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

let state = null;

// The server was updated while this page was open: get the new version.
let build = null;
function checkBuild(next) {
  build ??= next.build;
  if (build !== next.build) location.reload();
  return build === next.build;
}
const QUICK = { transports: ["websocket", "polling"], tryAllTransports: true }; // skips the slower starting connection

// Only redraws when something changed, so taps and animations aren't cut off.
function setHTML(el, html) {
  if (el.lastHTML === html) return false;
  el.lastHTML = html;
  el.innerHTML = html;
  return true;
}

const person = (id) => state.players.find((p) => p.id === id) || { id, name: "Someone", face: "👤", score: 0, gain: 0, crowns: 0 };
const name = (id) => esc(person(id).name);
const face = (id, cls = "") => `<span class="face ${cls}">${person(id).face}</span>`;
const tag = (id, extra = "") => `<span class="tag">${face(id)}<b>${name(id)}</b>${extra}</span>`;
const list = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
const PIECE_ICONS = { knight: "♞", bishop: "♝", rook: "♜", queen: "♛" };
const seconds = (ms, places = 2) => (ms / 1000).toFixed(places);
const ranked = () => [...state.players].sort((a, b) => b.score - a.score);
const stakes = () => ({ 2: "Double points", 3: "Triple points" })[state.multiplier] || "";

// The server sends time left rather than a clock time, so device clocks don't matter.
let endsAt = null;
let midnightAt = null;
let roundStart = 0;
let roundKey = "";

function syncClocks() {
  endsAt = state.msLeft === null ? null : performance.now() + state.msLeft;
  midnightAt = performance.now() + state.msToMidnight;
  if (state.phase === "play" && state.view?.at !== undefined) {
    const start = performance.now() - state.view.at;
    const key = `${state.round} ${state.game.id}`;
    // The least-delayed message gives the truest start time.
    roundStart = key === roundKey ? Math.min(roundStart, start) : start;
    roundKey = key;
  } else if (state.phase !== "play") roundKey = "";
}
const elapsed = () => performance.now() - roundStart;
const toMidnight = () => Math.ceil((midnightAt - performance.now()) / 1000);

function clockText(s) {
  const h = Math.floor(s / 3600);
  const m = Math.floor(s / 60) % 60;
  const two = (n) => String(n).padStart(2, "0");
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

function paint() {
  document.body.style.setProperty("--bg", state.game?.color || "");
  document.body.dataset.phase = state.phase;
  document.body.dataset.game = state.game?.id || "";
}

setInterval(() => {
  const timer = $("timer");
  const shown = endsAt !== null && ["pick", "play", "final"].includes(state?.phase);
  timer.hidden = !shown;
  if (!shown) return;
  const left = Math.max(0, Math.ceil((endsAt - performance.now()) / 1000));
  if (timer.textContent !== String(left)) {
    timer.textContent = left;
    timer.classList.toggle("urgent", left <= 5);
    if (typeof onTick === "function") onTick(left);
  }
}, 100);
