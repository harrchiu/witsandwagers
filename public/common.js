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
const isYear = (question) => /\b(what|which) year\b/i.test(question || "");

function formatNumber(value, question) {
  return value.toLocaleString("en-US", { useGrouping: !isYear(question), maximumFractionDigits: 6 });
}

// A number on one line that shrinks when it's too long for its box.
function fitNumber(value, question) {
  const text = formatNumber(value, question);
  const digits = text.replace(/[,.]/g, "").length;
  const length = digits + (text.length - digits) / 2; // commas and points are narrow
  return `<span class="fit" style="--length: ${length}"><span>${text}</span></span>`;
}

function parseNumber(text) {
  const clean = text.replace(/[,\s]/g, "");
  return clean && Number.isFinite(Number(clean)) ? Number(clean) : null;
}

// Adds thousands commas while typing, keeping the cursor next to the same digit.
function addCommasWhileTyping(input) {
  input.addEventListener("input", () => {
    const parts = input.value.replace(/[,\s]/g, "").match(/^(-?)(\d*)(\.\d*)?$/);
    if (!parts || isYear(state?.question)) return;
    const [, sign, whole, decimals = ""] = parts;
    const kept = input.value.slice(0, input.selectionStart).replace(/[,\s]/g, "").length;
    const text = sign + whole.replace(/\B(?=(\d{3})+$)/g, ",") + decimals;
    if (text === input.value) return;
    let cursor = 0;
    for (let seen = 0; seen < kept; cursor++) if (text[cursor] !== ",") seen++;
    input.value = text;
    input.setSelectionRange(cursor, cursor);
  });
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
