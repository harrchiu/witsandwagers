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

// ---------- Shapes mode ----------

const SHAPE_COLORS = { red: "#d2342a", blue: "#1f66c9", yellow: "#f7b900", black: "#1b1f1d" };
const SHAPE_PATHS = { // drawn inside a 100 x 100 box centered on 0,0
  circle: "M-46 0a46 46 0 1 0 92 0a46 46 0 1 0 -92 0z",
  square: "M-42 -42h84v84h-84z",
  triangle: "M0 -45L48 40H-48z",
  star: "M0 -50L14 -17L49 -15L22 7L31 41L0 22L-31 41L-22 7L-49 -15L-14 -17z",
};

function sceneHTML(scene) {
  return `<svg class="scene" viewBox="0 0 900 500">${scene.map((s) =>
    `<path d="${SHAPE_PATHS[s.shape]}" fill="${SHAPE_COLORS[s.color]}"
      transform="translate(${s.x} ${s.y}) rotate(${s.turn}) scale(${s.size / 100})"/>`).join("")}</svg>`;
}

// The shape to count, as a picture. For any color, it has stripes of every color.
function askIcon({ shape, color }) {
  const label = [color, shape].filter(Boolean).join(" ") + "s";
  let art;
  if (color) {
    art = `<path d="${SHAPE_PATHS[shape]}" fill="${SHAPE_COLORS[color]}"/>`;
  } else {
    const colors = Object.values(SHAPE_COLORS);
    art = `<clipPath id="ask-${shape}"><path d="${SHAPE_PATHS[shape]}"/></clipPath><g clip-path="url(#ask-${shape})">${
      colors.map((c, i) => `<rect x="${-50 + i * 25}" y="-50" width="25.5" height="100" fill="${c}"/>`).join("")}</g>`;
  }
  return `<span class="ask"><svg viewBox="-52 -52 104 104" role="img" aria-label="${label}">${art}</svg></span>`;
}

function questionHTML() {
  const { ask } = state;
  if (!ask) return esc(state.question ?? "");
  if (ask.shape) return `How many <span class="nowrap">${askIcon(ask)}?</span>`;
  return `How many <span class="nowrap"><span class="ask word ${ask.color}" style="color: ${SHAPE_COLORS[ask.color]}">${ask.color}</span> shapes?</span>`;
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
  const countingDown = state?.phase === "ready"; // shown large in the middle instead
  el.hidden = timerEnd === null || countingDown;
  if (timerEnd === null) return;
  const left = Math.max(0, Math.ceil((timerEnd - Date.now()) / 1000));
  el.textContent = left;
  if (countingDown) for (const big of document.querySelectorAll(".countdown")) big.textContent = Math.max(1, left);
  el.classList.toggle("urgent", left <= 5);
}
setInterval(drawTimer, 100);
