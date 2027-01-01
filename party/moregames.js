// Free-for-all games: no teams and no talking needed. Same shape as the ones in games.js.
// Results share one layout: reveal = { title, lines: { id: text } }.
// `title` follows the winner's name, or stands alone when it starts with a capital.

const winnersFirst = (scores) => Object.entries(scores).filter(([, n]) => n > 0).map(([id, n]) => [id, -n]);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const range = (n) => Array.from({ length: n }, (_, i) => i);
const int = (ctx, low, high) => low + Math.floor(ctx.rand() * (high - low + 1));

module.exports = (byPlace) => {
  // ---------- Sprints: everyone races through their own questions ----------

  function sprint({ name, rule, color, title, make, seconds = 20, layout = "two-by-two" }) {
    return {
      name, rule, color, isNew: true, kind: "sprint", revealMs: 6000,
      start(ctx) {
        const each = (value) => Object.fromEntries(ctx.ids.map((id) => [id, value()]));
        const zero = () => 0;
        const d = { at: each(zero), right: each(zero), wrong: each(zero), until: each(zero), q: each(() => make(ctx)) };
        ctx.stage(seconds, () => ctx.end());
        return d;
      },
      view(d, id) {
        const q = d.q[id];
        return { scores: d.right, layout, n: d.at[id], wrong: d.wrong[id], q: q ? { text: q.text, ink: q.ink, options: q.options } : null };
      },
      input(d, id, msg, ctx) {
        if (!msg || msg.n !== d.at[id] || !d.q[id].options[msg.i] || ctx.elapsed() < d.until[id]) return;
        if (d.q[id].ok.includes(msg.i)) d.right[id]++;
        else { // a short freeze, so mashing doesn't work
          d.wrong[id]++;
          d.until[id] = ctx.elapsed() + 900;
        }
        d.at[id]++;
        d.q[id] = make(ctx);
        ctx.update();
      },
      finish(d, ctx) {
        const scores = Object.fromEntries(ctx.ids.map((id) => [id, d.right[id] * 2 - d.wrong[id]]));
        return { points: byPlace(winnersFirst(scores)), reveal: { title, lines: Object.fromEntries(ctx.ids.map((id) => [id, `${d.right[id]} right, ${d.wrong[id]} wrong`])) } };
      },
    };
  }

  const INKS = ["red", "blue", "green", "orange"];
  const ANIMALS = ["🐶", "🐱", "🐭", "🐹", "🐰", "🦊", "🐻", "🐼", "🐨", "🐯", "🦁", "🐮", "🐷", "🐸", "🐵", "🐔", "🐧", "🐦", "🦆", "🦉", "🐴", "🦄", "🐝", "🐙", "🦀", "🐢", "🐍", "🐳", "🦋", "🐌"];
  const WAYS = ["up", "left", "right", "down"];
  const OPPOSITE = { up: "down", down: "up", left: "right", right: "left" };

  const ink = sprint({
    name: "Liar Ink", color: "#ffd6a5", title: "sees through lies.",
    rule: "Tap the color you SEE, not the word you read. Mistakes freeze you.",
    make(ctx) {
      const [word, color] = ctx.shuffle(INKS);
      return { text: word, ink: color, options: INKS, ok: [INKS.indexOf(color)] };
    },
  });

  const find = sprint({
    name: "Zoo Escape", color: "#b7e07a", title: "has eagle eyes.", layout: "many",
    rule: "Find the animal at the top of your phone. Faster than everyone else.",
    make(ctx) {
      const options = ctx.shuffle(ANIMALS).slice(0, 25);
      const target = int(ctx, 0, 24);
      return { text: options[target], options, ok: [target] };
    },
  });

  const opposite = sprint({
    name: "Opposite Day", color: "#ffb3d1", title: "follows orders beautifully.", layout: "arrows",
    rule: "Do exactly what it says. NOT left means anything but left.",
    make(ctx) {
      const way = ctx.pick(WAYS);
      const kind = int(ctx, 0, 2);
      const text = [way, `NOT ${way}`, `opposite of ${way}`][kind];
      const good = [[way], WAYS.filter((w) => w !== way), [OPPOSITE[way]]][kind];
      return { text, options: ["↑", "←", "→", "↓"], ok: good.map((w) => WAYS.indexOf(w)) };
    },
  });

  // ---------- The rest ----------

  const whack = {
    name: "Whack a Friend", color: "#f2a65a", isNew: true, kind: "sprint", revealMs: 6000,
    rule: "Smack your friends' faces. Plus 2 for you, minus 1 for them. Don't hit yourself or a bomb.",
    start(ctx) {
      const d = { holes: {}, score: {}, hit: {}, tick: 0, last: null };
      for (const id of ctx.ids) { d.score[id] = 0; d.hit[id] = 0; }
      const deal = () => {
        d.tick++;
        for (const id of ctx.ids) {
          const rivals = ctx.ids.filter((p) => p !== id);
          const up = [ctx.pick(rivals), ctx.pick(rivals), ctx.pick([id, "bomb", ctx.pick(rivals)])];
          d.holes[id] = ctx.shuffle([...up, ...Array(9 - up.length).fill(null)]);
        }
      };
      const loop = () => { deal(); ctx.update(); ctx.after(1000, loop); };
      deal();
      ctx.after(1000, loop);
      ctx.stage(20, () => ctx.end());
      return d;
    },
    view: (d, id) => ({ scores: d.score, holes: d.holes[id] || null, tick: d.tick, last: d.last }),
    input(d, id, msg, ctx) {
      const who = msg && msg.tick === d.tick && Number.isInteger(msg.i) ? d.holes[id][msg.i] : null;
      if (!who) return;
      d.holes[id][msg.i] = null;
      if (who === "bomb" || who === id) d.score[id] -= 3;
      else {
        d.score[id] += 2;
        d.score[who]--;
        d.hit[who]++;
        ctx.stat(who, "whacked");
        d.last = { by: id, victim: who };
      }
      ctx.update();
    },
    finish(d, ctx) {
      const low = Math.min(0, ...Object.values(d.score));
      return {
        points: byPlace(Object.entries(d.score).map(([id, n]) => [id, low - n])),
        reveal: { title: "has a mean streak.", lines: Object.fromEntries(ctx.ids.map((id) => [id, `${d.score[id]} points, smacked ${plural(d.hit[id], "time")}`])) },
      };
    },
  };

  const backstab = {
    name: "Backstab", color: "#c9a7f5", isNew: true, revealMs: 8000,
    rule: "Stab someone for 60. If they had their shield up, they get the 60 instead. Shielding for nothing: 20.",
    start(ctx) {
      ctx.stage(12, () => ctx.end());
      return { moves: {} };
    },
    view: (d, id, ctx) => ({ targets: ctx.ids.filter((p) => p !== id), mine: d.moves[id] ?? null, done: Object.keys(d.moves) }),
    input(d, id, msg, ctx) {
      if (id in d.moves || msg === id || (msg !== "shield" && !ctx.ids.includes(msg))) return;
      d.moves[id] = msg;
      if (ctx.everyone((p) => p in d.moves)) ctx.end();
      else ctx.update();
    },
    finish(d, ctx) {
      const points = {};
      const lines = {};
      for (const id of ctx.ids) {
        const move = d.moves[id];
        const attackers = ctx.ids.filter((p) => d.moves[p] === id);
        if (move === "shield") {
          points[id] = attackers.length ? Math.min(120, attackers.length * 60) : 20;
          lines[id] = attackers.length ? `blocked ${attackers.map(ctx.name).join(", ")}` : "shielded from nobody";
        } else if (move) {
          const blocked = d.moves[move] === "shield";
          points[id] = blocked ? 0 : 60;
          lines[id] = blocked ? `stabbed ${ctx.name(move)}'s shield` : `stabbed ${ctx.name(move)}`;
          if (!blocked) ctx.stat(id, "stabs");
        } else {
          points[id] = 0;
          lines[id] = "froze";
        }
      }
      return { points, reveal: { title: "Trust no one.", lines } };
    },
  };

  const pot = {
    name: "Greedy Pot", color: "#f7d046", isNew: true, revealMs: 8000,
    rule: "Secretly take what you want. If the pot runs dry, the greediest get nothing.",
    start(ctx) {
      ctx.stage(12, () => ctx.end());
      return { size: ctx.ids.length * 40, takes: {} };
    },
    view: (d, id) => ({ size: d.size, options: [10, 30, 50, 100], mine: d.takes[id] ?? null, done: Object.keys(d.takes) }),
    input(d, id, msg, ctx) {
      if (id in d.takes || ![10, 30, 50, 100].includes(msg)) return;
      d.takes[id] = msg;
      if (ctx.everyone((p) => p in d.takes)) ctx.end();
      else ctx.update();
    },
    finish(d, ctx) {
      const taken = Object.values(d.takes);
      const total = taken.reduce((a, b) => a + b, 0);
      const broke = total > d.size;
      const most = Math.max(0, ...taken);
      const points = {};
      const lines = {};
      for (const id of ctx.ids) {
        const n = d.takes[id] || 0;
        const caught = broke && n === most;
        points[id] = caught ? 0 : n;
        lines[id] = !n ? "took nothing" : caught ? `grabbed ${n} and got caught` : `took ${n}`;
        if (caught) ctx.stat(id, "greedy");
      }
      return { points, reveal: { title: broke ? `You took ${total} from a pot of ${d.size}.` : `${d.size - total} left over. You could have taken more.`, lines } };
    },
  };

  const mines = {
    name: "Minefield", color: "#ff8f70", isNew: true, revealMs: 8000,
    rule: "Hide your mines. Then everyone takes a step. 50 for surviving, 40 for each person you blow up.",
    start(ctx) {
      const d = { stage: "plant", each: ctx.ids.length <= 5 ? 2 : 1, mines: {}, steps: {} };
      for (const id of ctx.ids) d.mines[id] = [];
      d.walk = () => {
        d.stage = "walk";
        ctx.stage(10, () => ctx.end());
        ctx.update();
      };
      ctx.stage(11, d.walk);
      return d;
    },
    view: (d, id) => ({
      stage: d.stage, each: d.each, mines: d.mines[id] || [], step: d.steps[id] ?? null,
      done: Object.keys(d.mines).filter((p) => (d.stage === "plant" ? d.mines[p].length >= d.each : p in d.steps)),
    }),
    input(d, id, msg, ctx) {
      if (!Number.isInteger(msg) || msg < 0 || msg > 15 || d.mines[id].includes(msg)) return;
      if (d.stage === "plant") {
        if (d.mines[id].length >= d.each) return;
        d.mines[id].push(msg);
        if (ctx.everyone((p) => d.mines[p].length >= d.each)) return d.walk();
      } else {
        if (id in d.steps) return;
        d.steps[id] = msg;
        if (ctx.everyone((p) => p in d.steps)) return ctx.end();
      }
      ctx.update();
    },
    finish(d, ctx) {
      const points = Object.fromEntries(ctx.ids.map((id) => [id, 0]));
      const lines = {};
      let booms = 0;
      for (const id of ctx.ids) {
        if (!(id in d.steps)) { lines[id] = "never moved"; continue; }
        const owners = ctx.ids.filter((p) => p !== id && d.mines[p].includes(d.steps[id]));
        if (!owners.length) { points[id] += 50; lines[id] = "made it across"; continue; }
        booms++;
        ctx.stat(id, "boomed");
        lines[id] = `stepped on ${owners.map((p) => `${ctx.name(p)}'s`).join(" and ")} mine`;
        for (const p of owners) points[p] += 40;
      }
      return { points, reveal: { title: booms ? `${plural(booms, "person", "people")} blown up.` : "Everyone made it. Boring.", lines, boom: booms > 0 } };
    },
  };

  const RECALL = 4; // how many to remember
  const SYMBOLS = ["🍕", "🚀", "🎸", "🌵", "👻", "🎈"];
  const copycat = {
    name: "Total Recall", color: "#8fd3ff", isNew: true, revealMs: 7000,
    rule: "Watch the TV and remember the order. Then tap it back. One mistake and you're done.",
    start(ctx) {
      const d = { order: range(RECALL).map(() => ctx.pick(SYMBOLS)), shown: 0, now: null, stage: "watch", typed: {}, time: {} };
      for (const id of ctx.ids) d.typed[id] = 0;
      d.order.forEach((symbol, i) => {
        ctx.after(600 + i * 900, () => { d.now = symbol; d.shown = i + 1; ctx.update(); });
        ctx.after(600 + i * 900 + 700, () => { d.now = null; ctx.update(); });
      });
      ctx.after(600 + RECALL * 900, () => { d.stage = "repeat"; ctx.stage(9, () => ctx.end()); ctx.update(); });
      return d;
    },
    view: (d, id) => ({ stage: d.stage, now: id ? null : d.now, shown: d.shown, length: RECALL, symbols: SYMBOLS, typed: d.typed[id] ?? 0, out: id in d.time, done: Object.keys(d.time) }),
    input(d, id, msg, ctx) {
      if (d.stage !== "repeat" || id in d.time || !SYMBOLS.includes(msg)) return;
      if (msg === d.order[d.typed[id]]) d.typed[id]++;
      else d.time[id] = ctx.elapsed();
      if (d.typed[id] === d.order.length) d.time[id] = ctx.elapsed();
      if (ctx.everyone((p) => p in d.time)) ctx.end();
      else ctx.update();
    },
    finish(d, ctx) {
      const entries = ctx.ids.filter((id) => d.typed[id]).map((id) => [id, (d.time[id] ?? 1e6) - d.typed[id] * 1e7]);
      return { points: byPlace(entries), reveal: { title: "remembers everything.", note: d.order.join(" "), lines: Object.fromEntries(ctx.ids.map((id) => [id, `${d.typed[id]} of ${RECALL} in order`])) } };
    },
  };

  const chairs = {
    name: "Musical Chairs", color: "#ffa8a8", isNew: true, revealMs: 6000, noTimer: true,
    rule: "When the music stops, grab a chair on your phone. There aren't enough.",
    start(ctx) {
      const d = { stage: "music", inside: [...ctx.ids], lasted: {}, lap: 0, seats: {}, chairs: [] };
      const music = () => {
        d.stage = "music";
        ctx.after(int(ctx, 1800, 5000), stop);
        ctx.update();
      };
      const stop = () => {
        d.stage = "sit";
        d.lap++;
        d.seats = {};
        const count = d.inside.length > 6 ? Math.floor(d.inside.length * 0.7) : d.inside.length - 1;
        d.chairs = ctx.shuffle(range(16)).slice(0, Math.max(1, count));
        const lap = d.lap;
        d.close = () => {
          if (d.lap !== lap || d.stage !== "sit") return;
          d.stage = "gone";
          const sitting = Object.values(d.seats);
          for (const id of d.inside) if (!sitting.includes(id)) d.lasted[id] = d.lap;
          d.inside = d.inside.filter((id) => sitting.includes(id));
          ctx.update();
          ctx.after(1500, () => (d.inside.length > 1 ? music() : ctx.end()));
        };
        ctx.after(4000, d.close);
        ctx.update();
      };
      ctx.after(int(ctx, 2500, 5000), stop);
      return d;
    },
    view: (d, id) => ({ stage: d.stage, inside: d.inside, chairs: d.stage === "music" ? [] : d.chairs, seats: d.stage === "music" ? {} : d.seats }),
    input(d, id, msg, ctx) {
      if (d.stage !== "sit" || !d.inside.includes(id) || !d.chairs.includes(msg) || msg in d.seats || Object.values(d.seats).includes(id)) return;
      d.seats[msg] = id;
      if (Object.keys(d.seats).length === d.chairs.length) d.close();
      else ctx.update();
    },
    finish(d, ctx) {
      const laps = (id) => d.lasted[id] ?? d.lap + 1;
      return {
        points: byPlace(ctx.ids.map((id) => [id, -laps(id)])),
        reveal: { title: "gets the last chair.", lines: Object.fromEntries(ctx.ids.map((id) => [id, id in d.lasted ? `out in round ${d.lasted[id]}` : "still sitting"])) },
      };
    },
  };

  return { ...require("./brain")(byPlace, sprint), ...require("./arcade")(byPlace, sprint), ink, find, opposite, whack, backstab, pot, mines, copycat, chairs };
};
