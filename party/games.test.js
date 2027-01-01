const test = require("node:test");
const assert = require("node:assert");
const { games, legalMoves, byPlace } = require("./games");
const sorted = (list) => [...list].sort((a, b) => a - b);

test("knights jump in an L and stay on the board", () => {
  assert.deepEqual(sorted(legalMoves("knight", 0, 8, [])), [10, 17]);
  assert.equal(legalMoves("knight", 27, 8, [26, 28, 19, 35]).length, 8);
});
test("sliding pieces can capture but not pass through", () => {
  assert.deepEqual(sorted(legalMoves("rook", 0, 6, [2, 6])), [1, 2, 6]);
  assert.deepEqual(sorted(legalMoves("bishop", 0, 6, [14])), [7, 14]);
  assert.equal(legalMoves("queen", 27, 8, []).length, 27);
});
test("ties share a place", () => {
  assert.deepEqual(byPlace([["a", -30], ["b", -30], ["c", -10]]), { a: 100, b: 100, c: 50 });
});
test("in the dots game, going over scores nothing", () => {
  const ctx = { ids: ["under", "exact", "over", "asleep"] };
  const { points } = games.dots.finish({ answer: 40, guess: { under: 30, exact: 40, over: 41 } }, ctx);
  assert.deepEqual(points, { exact: 100, under: 70 });
});

test("nobody gets the same word twice before the list runs out", () => {
  const decks = {};
  const shuffle = (list) => [...list].sort(() => Math.random() - 0.5);
  const ctx = {
    ids: ["a"], shuffle, pick: (l) => l[0], rand: Math.random, elapsed: () => 0, stage() {}, update() {}, updateSoon() {},
    draw: (name, list) => { if (!decks[name]?.length) decks[name] = shuffle(list); return decks[name].pop(); },
  };
  const d = games.salad.start(ctx);
  const seen = new Set();
  for (let n = 0; n < 250; n++) {
    const word = d.q.a.options[d.q.a.ok[0]];
    assert.ok(!seen.has(word), word);
    assert.equal(new Set(d.q.a.options).size, 4);
    assert.equal([...word].sort().join(""), [...d.q.a.text].sort().join(""));
    seen.add(word);
    games.salad.input(d, "a", { n, i: d.q.a.ok[0] }, ctx);
  }
});
