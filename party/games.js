// The mini-games. Each one is:
//   start(ctx)            -> data `d` for the round
//   view(d, id, ctx)      -> what a phone may see; id is null for the TV. Keep secrets out of it.
//   input(d, id, msg, ctx)   a message from a phone that is playing this round
//   finish(d, ctx)        -> { points: { id: n }, reveal: {...} }
// ctx: ids, rand, pick, shuffle, elapsed(), stage(seconds, fn), after(ms, fn), end(), update(),
//      everyone(test) (ignores phones that dropped out), stat(id, key, n)

const { likely, faker } = require("./content");

const PLACES = [100, 70, 50, 35, 25, 15, 10];

// Points by finishing place. Ties share a place. `better` is lower-is-better.
function byPlace(entries) {
  const points = {};
  for (const [id, n] of entries) points[id] = PLACES[entries.filter(([, o]) => o < n).length] || 5;
  return points;
}

const POP_RATE = 0.14;
const popValue = (ms) => Math.round(10 * Math.exp((POP_RATE * ms) / 1000));

// Board Brawl: squares are numbered left to right, top to bottom.
const PIECES = ["knight", "bishop", "rook", "queen"];
const STRAIGHT = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIAGONAL = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const MOVES = {
  knight: { steps: [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]], slides: false },
  bishop: { steps: DIAGONAL, slides: true },
  rook: { steps: STRAIGHT, slides: true },
  queen: { steps: [...STRAIGHT, ...DIAGONAL], slides: true },
};
function legalMoves(piece, from, size, occupied) {
  const moves = [];
  for (const [dx, dy] of MOVES[piece].steps) {
    let x = (from % size) + dx;
    let y = Math.floor(from / size) + dy;
    while (x >= 0 && y >= 0 && x < size && y < size) {
      const square = y * size + x;
      moves.push(square);
      if (!MOVES[piece].slides || occupied.includes(square)) break;
      x += dx;
      y += dy;
    }
  }
  return moves;
}

const games = {
  brawl: {
    name: "Board Brawl",
    rule: "You're all chess pieces, all moving at once. Grab gems, land on people. Your piece keeps changing.",
    color: "#45cfc4",
    revealMs: 7000,
    start(ctx) {
      const size = ctx.ids.length > 4 ? 8 : 6;
      const spots = ctx.shuffle(Array.from({ length: size * size }, (_, i) => i));
      const d = { size, piece: 0, pos: {}, gems: [], points: {}, hits: {}, ready: {}, last: null };
      for (const id of ctx.ids) { d.pos[id] = spots.pop(); d.points[id] = 0; d.hits[id] = 0; d.ready[id] = 0; }
      d.gems = spots.splice(0, size === 8 ? 5 : 3);
      for (let i = 1; i < PIECES.length; i++) ctx.after(i * 8000, () => { d.piece = i; ctx.update(); });
      ctx.stage(32, () => ctx.end());
      return d;
    },
    empty(d, ctx) {
      const used = [...Object.values(d.pos), ...d.gems];
      return ctx.pick(Array.from({ length: d.size ** 2 }, (_, i) => i).filter((i) => !used.includes(i)));
    },
    view: (d, id) => ({
      size: d.size, piece: PIECES[d.piece], pos: d.pos, gems: d.gems, points: d.points, last: d.last,
      moves: id in d.pos ? legalMoves(PIECES[d.piece], d.pos[id], d.size, Object.values(d.pos)) : [],
    }),
    input(d, id, square, ctx) {
      const now = ctx.elapsed();
      if (now < d.ready[id] || !legalMoves(PIECES[d.piece], d.pos[id], d.size, Object.values(d.pos)).includes(square)) return;
      const victim = ctx.ids.find((p) => p !== id && d.pos[p] === square);
      d.pos[id] = square;
      d.ready[id] = now + 450;
      if (victim) {
        d.points[id] += 20;
        d.hits[id]++;
        ctx.stat(id, "captures");
        d.pos[victim] = games.brawl.empty(d, ctx);
        d.ready[victim] = now + 900;
        d.last = { by: id, victim, n: (d.last?.n || 0) + 1 };
      }
      if (d.gems.includes(square)) {
        d.points[id] += 10;
        d.gems = d.gems.filter((g) => g !== square);
        d.gems.push(games.brawl.empty(d, ctx));
      }
      ctx.update();
    },
    // Scored by place, so a wild round is worth the same as any other game.
    finish(d) {
      const scored = Object.entries(d.points).filter(([, n]) => n > 0).map(([id, n]) => [id, -n]);
      return { points: byPlace(scored), reveal: { points: d.points, hits: d.hits } };
    },
  },

  pop: {
    name: "Pop the Cork",
    rule: "Points climb until the cork pops. Bank yours before it does.",
    color: "#ffc629",
    revealMs: 6000,
    start(ctx) {
      const d = { banked: {}, popAt: Math.min(18000, 3000 - Math.log(1 - ctx.rand()) * 6000), popped: false };
      ctx.after(d.popAt, () => { d.popped = true; ctx.end(); });
      return d;
    },
    view: (d, id, ctx) => ({ at: ctx.elapsed(), rate: POP_RATE, banked: d.banked }),
    input(d, id, msg, ctx) {
      if (id in d.banked) return;
      d.banked[id] = popValue(ctx.elapsed());
      ctx.stat(id, "bank", d.banked[id]);
      if (ctx.everyone((p) => p in d.banked)) ctx.end();
      else ctx.update();
    },
    finish(d, ctx) {
      if (d.popped) for (const id of ctx.ids) if (!(id in d.banked)) ctx.stat(id, "popped");
      return { points: { ...d.banked }, reveal: { banked: d.banked, popped: d.popped, popValue: popValue(d.popAt) } };
    },
  },

  lone: {
    name: "Lone Wolf",
    rule: "Pick a number. Higher is worth more, but if anyone else picks it, you both get nothing.",
    color: "#7cc7ff",
    revealMs: 8000,
    start(ctx) {
      const d = { max: Math.min(12, Math.max(4, ctx.ids.length + 1)), picks: {} };
      ctx.stage(15, () => ctx.end());
      return d;
    },
    view: (d, id) => ({ max: d.max, mine: d.picks[id] ?? null, done: Object.keys(d.picks) }),
    input(d, id, msg, ctx) {
      if (!Number.isInteger(msg) || msg < 1 || msg > d.max || id in d.picks) return;
      d.picks[id] = msg;
      if (ctx.everyone((p) => p in d.picks)) ctx.end();
      else ctx.update();
    },
    finish(d, ctx) {
      const points = {};
      const picks = Object.entries(d.picks);
      for (const [id, n] of picks) {
        const alone = picks.filter(([, o]) => o === n).length === 1;
        points[id] = alone ? Math.round((100 * n) / d.max) : 0;
        if (!alone) ctx.stat(id, "clash");
      }
      return { points, reveal: { max: d.max, picks: d.picks } };
    },
  },

  stop: {
    name: "Stop the Clock",
    rule: "The clock disappears. Keep counting, then stop it on time.",
    color: "#5fe0a5",
    revealMs: 8000,
    start(ctx) {
      const d = { target: 6000 + Math.floor(ctx.rand() * 6) * 1000, times: {} };
      ctx.stage(d.target / 1000 + 4, () => ctx.end());
      return d;
    },
    noTimer: true, // a visible countdown would give it away
    view: (d, id, ctx) => ({ at: ctx.elapsed(), target: d.target, hideAt: 3000, done: id in d.times }),
    // The phone times itself so Wi-Fi delay doesn't count, as long as it roughly agrees with us.
    input(d, id, msg, ctx) {
      if (id in d.times) return;
      const ours = ctx.elapsed();
      d.times[id] = Math.round(Number.isFinite(msg) && Math.abs(msg - ours) < 500 ? msg : ours);
      if (ctx.everyone((p) => p in d.times)) ctx.end();
      else ctx.update();
    },
    finish(d, ctx) {
      const off = Object.entries(d.times).map(([id, t]) => [id, Math.abs(t - d.target)]);
      for (const [id, n] of off) if (n <= 100) ctx.stat(id, "clock");
      return { points: byPlace(off), reveal: { target: d.target, times: d.times } };
    },
  },

  draw: {
    name: "Quick Draw",
    rule: "Watch the TV. Tap when it says GO. Anything else is a trap.",
    color: "#ff8a3d",
    revealMs: 7000,
    start(ctx) {
      const d = { word: "READY", goAt: null, taps: {} };
      const traps = ctx.shuffle(["NO", "GOAT", "GOOSE", "SLOW", "GUAC", "NOW?", "GLOW", "SNOW", "GOOD", "GONE", "60", "TAP"]);
      const count = 1 + Math.floor(ctx.rand() * 5);
      let at = 1200;
      for (let i = 0; i < count; i++) {
        at += 700 + ctx.rand() * 1700;
        ctx.after(at, () => { d.word = traps[i]; ctx.update(); });
      }
      ctx.after(at + 900 + ctx.rand() * 2000, () => {
        d.word = "GO";
        d.goAt = ctx.elapsed();
        ctx.update();
        ctx.after(3000, () => ctx.end());
      });
      return d;
    },
    view: (d, id) => ({ word: id ? null : d.word, go: d.goAt !== null, mine: d.taps[id] ?? null, early: Object.keys(d.taps).filter((p) => d.taps[p] === "early") }),
    input(d, id, msg, ctx) {
      if (id in d.taps) return;
      if (d.goAt === null) {
        d.taps[id] = "early";
        ctx.stat(id, "early");
      } else {
        const ours = ctx.elapsed() - d.goAt;
        d.taps[id] = Math.round(Number.isFinite(msg) && msg > 0 && msg <= ours + 50 ? msg : ours);
      }
      if (ctx.everyone((p) => p in d.taps)) ctx.after(400, () => ctx.end());
      ctx.update();
    },
    finish(d) {
      return { points: byPlace(Object.entries(d.taps).filter(([, t]) => t !== "early")), reveal: { taps: d.taps } };
    },
  },

  bomb: {
    name: "Hot Potato",
    rule: "Holding the bomb earns points every second. Pass it before it blows.",
    color: "#ff6a5a",
    revealMs: 6000,
    start(ctx) {
      const holders = ctx.shuffle(ctx.ids).slice(0, ctx.ids.length >= 7 ? 2 : 1);
      const d = { bombs: holders.map((holder) => ({ holder, since: 0, live: true })), held: {}, out: [] };
      for (const bomb of d.bombs) {
        ctx.after(11000 + ctx.rand() * 14000, () => {
          bomb.live = false;
          d.out.push(bomb.holder);
          ctx.stat(bomb.holder, "boomed");
          if (d.bombs.some((b) => b.live)) ctx.update();
          else ctx.end();
        });
      }
      return d;
    },
    targets: (d, ctx) => ctx.ids.filter((p) => ctx.online(p) && !d.out.includes(p) && !d.bombs.some((b) => b.live && b.holder === p)),
    view(d, id, ctx) {
      const holders = d.bombs.filter((b) => b.live).map((b) => b.holder);
      return { at: ctx.elapsed(), holders, out: d.out, targets: holders.includes(id) ? games.bomb.targets(d, ctx) : [] };
    },
    input(d, id, msg, ctx) {
      const bomb = d.bombs.find((b) => b.live && b.holder === id);
      const now = ctx.elapsed();
      if (!bomb || now - bomb.since < 350 || !games.bomb.targets(d, ctx).includes(msg)) return;
      d.held[id] = (d.held[id] || 0) + now - bomb.since;
      bomb.holder = msg;
      bomb.since = now;
      ctx.update();
    },
    finish(d, ctx) {
      const points = {};
      for (const id of ctx.ids) points[id] = d.out.includes(id) ? 0 : Math.min(100, 30 + Math.round((d.held[id] || 0) / 100));
      return { points, reveal: { out: d.out, held: d.held } };
    },
  },

  steal: {
    name: "Split or Steal",
    rule: "100 points between you. Both split: share it. One steals: they take it all. Both steal: nothing.",
    color: "#b9a0ff",
    revealMs: 11000,
    start(ctx) {
      const order = ctx.shuffle(ctx.ids);
      const groups = [];
      while (order.length) groups.push(order.splice(0, order.length === 3 ? 3 : 2));
      ctx.stage(15, () => ctx.end());
      return { groups, steal: {} };
    },
    view: (d, id) => ({
      groups: d.groups,
      partners: (d.groups.find((g) => g.includes(id)) || []).filter((p) => p !== id),
      mine: d.steal[id] ?? null,
      done: Object.keys(d.steal),
    }),
    input(d, id, msg, ctx) { // can change until time runs out
      if (typeof msg !== "boolean") return;
      d.steal[id] = msg;
      ctx.update();
    },
    finish(d, ctx) {
      const points = {};
      for (const group of d.groups) {
        const thieves = group.filter((id) => d.steal[id]);
        for (const id of group) {
          if (!thieves.length) points[id] = 50;
          else points[id] = thieves.length === 1 && thieves[0] === id ? 100 : 0;
          if (d.steal[id]) ctx.stat(id, "steals");
          else if (thieves.length) ctx.stat(id, "betrayed");
        }
      }
      return { points, reveal: { groups: d.groups, steal: d.steal } };
    },
  },

  tug: {
    name: "Tug of War",
    rule: "Two teams. Mash your phone as fast as you can.",
    color: "#c6ee4f",
    revealMs: 6000,
    start(ctx) {
      const order = ctx.shuffle(ctx.ids);
      const half = Math.ceil(order.length / 2);
      const d = { teams: [order.slice(0, half), order.slice(half)], taps: {}, pull: 0 };
      ctx.stage(12, () => ctx.end());
      return d;
    },
    view: (d, id) => ({ teams: d.teams, pull: d.pull, side: d.teams.findIndex((t) => t.includes(id)) }),
    input(d, id, msg, ctx) {
      if (!Number.isInteger(msg) || msg < 1) return;
      d.taps[id] = (d.taps[id] || 0) + Math.min(msg, 8);
      // Averages, so uneven teams are fair. 1 or -1 means pulled all the way over.
      const [left, right] = d.teams.map((t) => t.reduce((sum, p) => sum + (d.taps[p] || 0), 0) / t.length);
      d.pull = Math.max(-1, Math.min(1, (right - left) / 25));
      if (Math.abs(d.pull) === 1) ctx.end();
      else ctx.updateSoon();
    },
    finish(d, ctx) {
      const winner = d.pull === 0 ? -1 : d.pull < 0 ? 0 : 1;
      const points = {};
      const top = Math.max(0, ...Object.values(d.taps));
      for (const id of ctx.ids) {
        const mvp = top > 0 && d.taps[id] === top;
        points[id] = (d.teams[winner]?.includes(id) ? 60 : 0) + (mvp ? 40 : 0);
        if (d.taps[id]) ctx.stat(id, "taps", d.taps[id]);
      }
      return { points, reveal: { teams: d.teams, winner, taps: d.taps, pull: d.pull } };
    },
  },

  likely: {
    name: "Most Likely To",
    rule: "Vote for who it is. Score if you agree with the room.",
    color: "#ff9fc0",
    min: 3,
    revealMs: 8000,
    start(ctx) {
      ctx.stage(15, () => ctx.end());
      return { prompt: ctx.draw("likely", likely), votes: {} };
    },
    view: (d, id, ctx) => ({ prompt: d.prompt, choices: ctx.ids, mine: d.votes[id] ?? null, done: Object.keys(d.votes) }),
    input(d, id, msg, ctx) {
      if (!ctx.ids.includes(msg) || id in d.votes) return;
      d.votes[id] = msg;
      if (ctx.everyone((p) => p in d.votes)) ctx.end();
      else ctx.update();
    },
    finish(d, ctx) {
      const count = {};
      for (const v of Object.values(d.votes)) { count[v] = (count[v] || 0) + 1; ctx.stat(v, "votes"); }
      const most = Math.max(0, ...Object.values(count));
      const top = most > 1 ? Object.keys(count).filter((id) => count[id] === most) : [];
      const points = {};
      for (const id of ctx.ids) points[id] = (top.includes(d.votes[id]) ? 60 : 0) + (top.includes(id) ? 40 : 0);
      return { points, reveal: { prompt: d.prompt, votes: d.votes, top } };
    },
  },

  faker: {
    name: "The Faker",
    rule: "Everyone answers the same question, except one of you. Find them. It might be you.",
    color: "#f4e3bd",
    min: 3,
    revealMs: 9000,
    start(ctx) {
      const [real, fake] = ctx.draw("faker", faker);
      const d = { stage: "answer", real, fake, faker: ctx.pick(ctx.ids), answers: {}, votes: {} };
      d.toVote = () => {
        d.stage = "vote";
        ctx.stage(30, () => ctx.end());
        ctx.update();
      };
      ctx.stage(16, d.toVote);
      return d;
    },
    view(d, id, ctx) {
      const yours = id && (id === d.faker ? d.fake : d.real);
      if (d.stage === "answer") return { stage: d.stage, yours, mine: d.answers[id] ?? null, done: Object.keys(d.answers) };
      return { stage: d.stage, yours, question: d.real, answers: d.answers, choices: ctx.ids.filter((p) => p !== id), mine: d.votes[id] ?? null, done: Object.keys(d.votes) };
    },
    input(d, id, msg, ctx) {
      if (d.stage === "answer") {
        if (!Number.isInteger(msg) || msg < 0 || msg > 10 || id in d.answers) return;
        d.answers[id] = msg;
        if (ctx.everyone((p) => p in d.answers)) return d.toVote();
      } else {
        if (!ctx.ids.includes(msg) || msg === id || id in d.votes) return;
        d.votes[id] = msg;
        if (ctx.everyone((p) => p in d.votes)) return ctx.end();
      }
      ctx.update();
    },
    finish(d, ctx) {
      const points = {};
      const right = ctx.ids.filter((id) => d.votes[id] === d.faker);
      const caught = right.length * 2 >= ctx.ids.length - 1;
      for (const id of ctx.ids) points[id] = right.includes(id) ? 60 : 0;
      points[d.faker] = caught ? 0 : 100;
      if (!caught) ctx.stat(d.faker, "fooled");
      return { points, reveal: { faker: d.faker, real: d.real, fake: d.fake, answers: d.answers, votes: d.votes, caught } };
    },
  },
};

Object.assign(games, require("./moregames")(byPlace), require("./arena")(byPlace), require("./micro")(byPlace));

// Benched: too much thinking or scheming for this crowd. Delete a name to bring that game back.
for (const id of ["sums", "lowhigh", "house", "copycat", "capitals", "steal", "backstab", "pot", "lone"]) games[id].benched = true;
// The grabby, physical ones come up first and most.
for (const id of ["chairs", "climb", "whack", "lights", "bomb", "tug", "dodge", "snatch", "brawl", "draw"]) games[id].lively = true;
// Thinking games that stay come up later, and never more than one at a time.
for (const id of ["salad", "movies", "dots"]) games[id].brainy = true;

const meta = (id) => ({ id, name: games[id].name, rule: games[id].rule, color: games[id].color, kind: games[id].kind });

module.exports = { legalMoves, games, meta, byPlace, popValue };
