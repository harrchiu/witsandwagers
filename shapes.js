// Shapes and Dots modes: a scatter to memorize, and how many there were.

const SHAPES = ["circle", "square", "triangle", "star"];
const COLORS = ["red", "blue", "yellow", "black"];
const WIDTH = 900; // the scene is drawn on a 900 x 500 board
const HEIGHT = 500;
const MIN_ANSWER = 3;

const randomInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
const pick = (list) => list[randomInt(0, list.length - 1)];

function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = randomInt(0, i);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// About 12 shapes in round 1, up to about 30 in round 10.
const shapeCount = (round) => 10 + 2 * Math.min(round, 10) + randomInt(-1, 1);

// One shape per grid cell, nudged off center, so nothing ever overlaps. The
// grid gets finer, and the shapes smaller, as there are more of them.
function makeScene(round) {
  const count = shapeCount(round);
  const rows = [4, 5, 6].find((r) => r * Math.floor((WIDTH * r) / HEIGHT) >= count * 1.15) || 6;
  const columns = Math.floor((WIDTH * rows) / HEIGHT);
  const cellWidth = WIDTH / columns;
  const cellHeight = HEIGHT / rows;
  const cells = shuffle([...Array(columns * rows).keys()]).slice(0, count);
  return cells.map((cell) => {
    const size = Math.round((cellHeight * randomInt(52, 76)) / 100);
    const nudge = Math.floor(cellHeight / 2 - size * 0.55);
    return {
      shape: pick(SHAPES),
      color: pick(COLORS),
      x: ((cell % columns) + 0.5) * cellWidth + randomInt(-nudge, nudge),
      y: (Math.floor(cell / columns) + 0.5) * cellHeight + randomInt(-nudge, nudge),
      size,
      turn: randomInt(-20, 20),
    };
  });
}

// A null shape or color in `ask` means any.
const countMatches = (scene, ask) =>
  scene.filter((s) => (!ask.shape || s.shape === ask.shape) && (!ask.color || s.color === ask.color)).length;

function makeShapesRound(round) {
  for (;;) {
    const scene = makeScene(round);
    const kind = pick(["shape", "color", "both"]);
    const asks = (kind === "color" ? [null] : SHAPES).flatMap((shape) =>
      (kind === "shape" ? [null] : COLORS).map((color) => ({ shape, color })));
    const ask = shuffle(asks).find((a) => countMatches(scene, a) >= MIN_ANSWER);
    if (ask) return { scene, ask, answer: countMatches(scene, ask) };
  }
}

// Averages 16 dots in round 1 and 70 in round 10, varied by up to a quarter so
// the round number doesn't give the answer away.
function dotCount(round) {
  const average = 10 + 6 * Math.min(round, 10);
  return randomInt(Math.ceil(average * 0.75), Math.floor(average * 1.25));
}

// Identical dots, placed at random with a gap between them.
function makeDotsRound(round) {
  const size = 30;
  const spacing = 42;
  const count = dotCount(round);
  const scene = [];
  while (scene.length < count) {
    const x = randomInt(size, WIDTH - size);
    const y = randomInt(size, HEIGHT - size);
    if (scene.every((dot) => Math.hypot(dot.x - x, dot.y - y) >= spacing)) {
      scene.push({ shape: "circle", color: "black", x, y, size, turn: 0 });
    }
  }
  return { scene, ask: null, answer: count };
}

module.exports = { makeShapesRound, makeDotsRound, countMatches };
