const test = require("node:test");
const assert = require("node:assert");
const { buildSlots, winningSlot, validBets, scorePlayer } = require("./game");
const { makeShapesRound, makeDotsRound, countMatches } = require("./shapes");

const payouts = (guesses) => buildSlots(guesses).map((s) => s.payout);

test("odd number of guesses puts the middle one on 2:1", () => {
  assert.deepEqual(payouts([30, 10, 20]), [6, 3, 2, 3]);
  assert.deepEqual(payouts([5]), [6, 2]);
  assert.deepEqual(payouts([1, 2, 3, 4, 5, 6, 7]), [6, 5, 4, 3, 2, 3, 4, 5]);
});

test("even number of guesses skips 2:1", () => {
  assert.deepEqual(payouts([1, 2]), [6, 3, 3]);
  assert.deepEqual(payouts([1, 2, 3, 4]), [6, 4, 3, 3, 4]);
});

test("ties share a slot, and payouts cap at 5:1", () => {
  assert.deepEqual(buildSlots([7, 7, 9]).map((s) => s.value), [null, 7, 9]);
  assert.deepEqual(payouts([1, 2, 3, 4, 5, 6, 7, 8, 9]), [6, 5, 5, 4, 3, 2, 3, 4, 5, 5]);
});

test("closest without going over wins", () => {
  const slots = buildSlots([10, 20, 30]);
  assert.equal(winningSlot(slots, 29), 2);
  assert.equal(winningSlot(slots, 30), 3);
  assert.equal(winningSlot(slots, 9), 0);
});

test("scoring: bonus, payout, and lost extra chips", () => {
  const slots = buildSlots([10, 20, 30]);
  assert.deepEqual(
    scorePlayer({ guess: 30, bets: [{ slot: 3, extra: 4 }, { slot: 1, extra: 2 }], slots, winner: 3 }),
    { bonus: 3, won: 15, lost: 2, delta: 16 }
  );
  assert.equal(scorePlayer({ guess: 10, bets: [{ slot: 0, extra: 0 }], slots, winner: 0 }).delta, 6);
  assert.equal(scorePlayer({ guess: undefined, slots, winner: 1 }).delta, 0);
});

test("bets are limited to two chips and the player's bankroll", () => {
  assert.ok(validBets([{ slot: 1, extra: 3 }, { slot: 1, extra: 2 }], 3, 5));
  assert.ok(!validBets([{ slot: 1, extra: 3 }, { slot: 1, extra: 3 }], 3, 5));
  assert.ok(!validBets([{ slot: 3, extra: 0 }], 3, 5));
  assert.ok(!validBets([{ slot: 0, extra: -1 }], 3, 5));
  assert.ok(!validBets(Array(3).fill({ slot: 0, extra: 0 }), 3, 5));
});

test("shapes rounds have a countable answer and nothing overlaps", () => {
  const kinds = new Set();
  for (let i = 0; i < 1000; i++) {
    const round = 1 + (i % 10);
    const { scene, ask, answer } = makeShapesRound(round);
    assert.ok(Math.abs(scene.length - (10 + 2 * round)) <= 1);
    kinds.add(`${!!ask.shape}${!!ask.color}`);
    assert.ok(ask.shape || ask.color);
    assert.equal(answer, countMatches(scene, ask));
    assert.ok(answer >= 3);
    for (const [j, a] of scene.entries()) {
      assert.ok(a.x > a.size / 2 && a.x < 900 - a.size / 2 && a.y > a.size / 2 && a.y < 500 - a.size / 2);
      for (const b of scene.slice(j + 1)) assert.ok(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) >= (a.size + b.size) / 2);
    }
  }
  assert.equal(kinds.size, 3);
});

test("dots rounds grow, never overlap, and the answer is the number of dots", () => {
  for (let i = 0; i < 1000; i++) {
    const round = 1 + (i % 10);
    const { scene, answer } = makeDotsRound(round);
    assert.equal(answer, scene.length);
    assert.ok(Math.abs(answer - (10 + 6 * round)) <= (10 + 6 * round) / 4);
    for (const [j, a] of scene.entries()) {
      assert.ok(a.x >= 30 && a.x <= 870 && a.y >= 30 && a.y <= 470);
      for (const b of scene.slice(j + 1)) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > a.size);
    }
  }
});
