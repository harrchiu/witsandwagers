// Shared by the host and player pages.
const $ = (id) => document.getElementById(id);

const esc = (text) =>
  String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Only touches the page when something changed, so a tap is never lost to a
// redraw caused by another player.
function setHTML(el, html) {
  if (el.lastHTML === html) return;
  el.lastHTML = html;
  el.innerHTML = html;
}

// Years read better without a thousands comma.
function formatNumber(value, question) {
  const isYear = /\b(what|which) year\b/i.test(question || "");
  return value.toLocaleString("en-US", { useGrouping: !isYear, maximumFractionDigits: 6 });
}

function parseNumber(text) {
  const clean = text.replace(/[,\s]/g, "");
  return clean && Number.isFinite(Number(clean)) ? Number(clean) : null;
}

const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
const chips = (n) => `${n} ${n === 1 ? "chip" : "chips"}`;
const ranked = (players) => [...players].sort((a, b) => b.score - a.score);
const placeOf = (players, p) => 1 + players.filter((o) => o.score > p.score).length;

// The server sends time remaining, not a clock time, so phone clocks don't matter.
let timerEnd = null;
function syncTimer(msLeft) {
  timerEnd = msLeft === null ? null : Date.now() + msLeft;
  drawTimer();
}
function drawTimer() {
  const el = $("timer");
  el.hidden = timerEnd === null;
  if (timerEnd === null) return;
  const left = Math.max(0, Math.ceil((timerEnd - Date.now()) / 1000));
  el.textContent = left;
  el.classList.toggle("urgent", left <= 5);
}
setInterval(drawTimer, 200);
