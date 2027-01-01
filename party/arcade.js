// Fast arcade free-for-alls. Same shape as the games in games.js, with the shared result layout.
const int = (ctx, low, high) => low + Math.floor(ctx.rand() * (high - low + 1));
const best = (scores) => Object.entries(scores).filter(([, n]) => n > 0).map(([id, n]) => [id, -n]);
const each = (ctx, value) => Object.fromEntries(ctx.ids.map((id) => [id, value(id)]));
const range = (n) => Array.from({ length: n }, (_, i) => i);

const MOVIES = [["🚢🧊💔", "Titanic"], ["🦁👑", "The Lion King"], ["🐠🔍", "Finding Nemo"], ["🦇👨", "Batman"], ["🕷️👨", "Spider-Man"], ["👻🚫", "Ghostbusters"], ["🦖🏝️", "Jurassic Park"], ["❄️👸⛄", "Frozen"], ["🤠🚀🧸", "Toy Story"], ["🦈🏊", "Jaws"], ["💍🌋🧙", "The Lord of the Rings"], ["⚡👓🧙", "Harry Potter"], ["👽🚲🌕", "E.T."], ["🐀👨‍🍳", "Ratatouille"], ["🎈🏠👴", "Up"], ["🐼🥋", "Kung Fu Panda"], ["🍫🏭", "Charlie and the Chocolate Factory"], ["🥊🏆", "Rocky"], ["🤖🌱", "WALL-E"], ["🧠😡😢😄", "Inside Out"], ["🏎️🔥😤", "Fast & Furious"], ["👠🎃🐭", "Cinderella"], ["🧜‍♀️🌊", "The Little Mermaid"], ["🐝🎬", "Bee Movie"], ["🌀💤🏙️", "Inception"], ["🃏🤡", "Joker"], ["👸🍎7️⃣", "Snow White"], ["🏠👦🎄", "Home Alone"]];
const CAPITALS = [["France", "Paris"], ["Japan", "Tokyo"], ["Canada", "Ottawa"], ["Australia", "Canberra"], ["Brazil", "Brasília"], ["Egypt", "Cairo"], ["Italy", "Rome"], ["Spain", "Madrid"], ["Portugal", "Lisbon"], ["Greece", "Athens"], ["Turkey", "Ankara"], ["Norway", "Oslo"], ["Sweden", "Stockholm"], ["Finland", "Helsinki"], ["Ireland", "Dublin"], ["Austria", "Vienna"], ["Hungary", "Budapest"], ["Poland", "Warsaw"], ["Germany", "Berlin"], ["Belgium", "Brussels"], ["Denmark", "Copenhagen"], ["Thailand", "Bangkok"], ["Vietnam", "Hanoi"], ["South Korea", "Seoul"], ["China", "Beijing"], ["India", "New Delhi"], ["Kenya", "Nairobi"], ["Morocco", "Rabat"], ["Peru", "Lima"], ["Chile", "Santiago"], ["Argentina", "Buenos Aires"], ["Cuba", "Havana"], ["New Zealand", "Wellington"], ["Iceland", "Reykjavík"], ["Philippines", "Manila"]];

module.exports = (byPlace, sprint) => {
  // ---------- Rock climbing ----------
  const TOP = 30;
  const PUMPED = 10; // a full forearm
  const pumpNow = (d, id, now) => Math.max(0, d.pump[id] - ((now - d.moved[id]) * 3.2) / 1000);
  const climb = {
    name: "Free Solo", color: "#f0a884", isNew: 2, kind: "climb", revealMs: 7000,
    rule: "Climb using only YOUR holds. Wrong hold: you slip. Go too fast and your arms give out.",
    start(ctx) {
      const d = { at: {}, rows: {}, pump: {}, moved: {}, falls: {}, slips: {}, mark: {}, top: null };
      for (const id of ctx.ids) {
        d.at[id] = d.pump[id] = d.moved[id] = d.falls[id] = d.slips[id] = 0;
        d.mark[id] = int(ctx, 0, 3);
        d.rows[id] = range(TOP + 4).map(() => ctx.shuffle([0, 1, 2, 3]));
      }
      ctx.stage(30, () => ctx.end());
      return d;
    },
    view: (d, id, ctx) => ({
      scores: d.at, top: TOP, mark: d.mark[id], n: d.at[id],
      rows: id in d.at ? d.rows[id].slice(d.at[id], d.at[id] + 4) : [],
      pump: id in d.at ? pumpNow(d, id, ctx.elapsed()) / PUMPED : 0, wrong: (d.falls[id] || 0) + (d.slips[id] || 0),
    }),
    input(d, id, msg, ctx) {
      if (!msg || msg.n !== d.at[id] || !Number.isInteger(msg.i) || msg.i < 0 || msg.i > 3) return;
      const now = ctx.elapsed();
      const pump = pumpNow(d, id, now) + 1;
      d.moved[id] = now;
      d.pump[id] = pump;
      if (pump >= PUMPED) {
        d.at[id] = Math.max(0, d.at[id] - 6);
        d.pump[id] = 3;
        d.falls[id]++;
        ctx.stat(id, "fell");
      } else if (d.rows[id][d.at[id]][msg.i] !== d.mark[id]) {
        d.at[id] = Math.max(0, d.at[id] - 2);
        d.slips[id]++;
      } else if (++d.at[id] >= TOP) return ctx.end();
      ctx.updateSoon(id);
    },
    finish: (d, ctx) => ({
      points: byPlace(best(d.at)),
      reveal: { title: "is king of the mountain.", lines: each(ctx, (id) => `${d.at[id] >= TOP ? "topped out" : `${d.at[id]} of ${TOP} holds`}, ${d.falls[id] + d.slips[id]} falls`) },
    }),
  };

  // ---------- Red light, green light ----------
  const GOAL = 150;
  const STEP_MS = 110; // mashing faster than this doesn't help
  const lights = {
    name: "Red Light", color: "#9be08f", isNew: 2, kind: "lights", revealMs: 6000,
    rule: "Mash to run while the TV is green. Move on red and you get dragged back.",
    start(ctx) {
      const d = { green: false, since: 0, at: each(ctx, () => 0), stepped: each(ctx, () => -1e9), caught: each(ctx, () => 0) };
      const flip = () => {
        d.green = !d.green;
        d.since = ctx.elapsed();
        ctx.update();
        ctx.after(d.green ? int(ctx, 1300, 3800) : int(ctx, 1200, 2600), flip);
      };
      ctx.after(1500, flip);
      ctx.stage(45, () => ctx.end());
      return d;
    },
    view: (d, id) => ({ green: id ? null : d.green, scores: d.at, top: GOAL, wrong: d.caught[id] }),
    input(d, id, msg, ctx) {
      const now = ctx.elapsed();
      if (d.green) {
        if (now - d.stepped[id] < STEP_MS) return;
        d.stepped[id] = now;
        if (++d.at[id] >= GOAL) return ctx.end();
      } else if (now - d.since > 350 && now - d.stepped[id] > 400 && d.at[id] > 0) { // time to react
        d.stepped[id] = now;
        d.at[id] = Math.max(0, d.at[id] - 15);
        d.caught[id]++;
        ctx.stat(id, "caught");
      }
      ctx.updateSoon();
    },
    finish: (d, ctx) => ({ points: byPlace(best(d.at)), reveal: { title: "crosses the line.", lines: each(ctx, (id) => `${d.at[id]} of ${GOAL}, moved on red ${d.caught[id]}×`) } }),
  };

  // ---------- Dodge ----------
  const LATE = 250;
  const dodge = {
    name: "Look Out!", color: "#9ec9ff", isNew: 2, kind: "dodge", revealMs: 6000, noTimer: true,
    rule: "Stuff is falling. Tap a lane to dodge. Last one standing wins.",
    start(ctx) {
      const d = { moves: each(ctx, () => [{ at: 0, lane: 1 }]), out: {}, drops: [] };
      d.laneAt = (id, when) => d.moves[id].findLast((m) => m.at <= when).lane;
      let at = 2600;
      let gap = 1150;
      while (at < 40000) {
        const when = at;
        const lanes = ctx.shuffle([0, 1, 2]).slice(0, ctx.rand() < 0.55 ? 2 : 1);
        d.drops.push({ at: Math.round(at), lanes, icon: ctx.pick(["🎹", "🧊", "🍾", "🪨", "🛋️"]) });
        ctx.after(at + LATE, () => { // waits for taps still on their way, so Wi-Fi delay is forgiven
          const alive = ctx.ids.filter((id) => !(id in d.out));
          const hit = alive.filter((id) => lanes.includes(d.laneAt(id, when)));
          for (const id of hit) { d.out[id] = when; ctx.stat(id, "squashed"); }
          if (alive.length - hit.length <= 1) ctx.after(700, () => ctx.end());
          if (hit.length) ctx.update();
        });
        at += gap;
        gap = Math.max(430, gap * 0.955);
      }
      ctx.after(at + 500, () => ctx.end());
      return d;
    },
    view: (d, id, ctx) => ({ at: ctx.elapsed(), lane: id in d.moves ? d.moves[id].at(-1).lane : 1, lanes: id ? null : each(ctx, (p) => d.moves[p].at(-1).lane), out: Object.keys(d.out), drops: d.drops }),
    input(d, id, msg, ctx) {
      if (!msg || ![0, 1, 2].includes(msg.lane) || id in d.out) return;
      // The phone says when it was tapped. Believed only if it's about right.
      const now = ctx.elapsed();
      const at = Number.isFinite(msg.at) ? Math.min(now, Math.max(now - LATE, msg.at)) : now;
      d.moves[id].push({ at: Math.max(at, d.moves[id].at(-1).at), lane: msg.lane });
      ctx.tv({ mode: "dodge", id, lane: msg.lane });
    },
    finish: (d, ctx) => ({ points: byPlace(ctx.ids.map((id) => [id, -(d.out[id] ?? 1e9)])), reveal: { title: "outlasts everyone.", lines: each(ctx, (id) => (id in d.out ? `flattened after ${(d.out[id] / 1000).toFixed(1)} s` : "still standing")) } }),
  };

  // ---------- Snatch ----------
  const LOOT = { "💎": 10, "💰": 25, "👑": 50, "💣": -20 };
  const PILE = ["💎", "💎", "💎", "💎", "💰", "💰", "💣", "💣", "💣"];
  const snatch = {
    name: "Snatch!", color: "#ffe27a", isNew: 2, kind: "snatch", revealMs: 6000,
    rule: "Loot pops up all over every phone. First finger gets it. Don't grab the bombs.",
    start(ctx) {
      const d = { score: each(ctx, () => 0), items: [], n: 0, last: null };
      const most = Math.min(10, 4 + ctx.ids.length); // more people, more loot
      const spawn = () => {
        const free = range(16).filter((cell) => !d.items.some((x) => x.cell === cell));
        if (d.items.length < most) {
          const item = { cell: ctx.pick(free), icon: ctx.rand() < 0.04 ? "👑" : ctx.pick(PILE), n: ++d.n };
          d.items.push(item);
          ctx.after(item.icon === "💣" ? int(ctx, 800, 1500) : int(ctx, 1500, 3000), () => { d.items = d.items.filter((x) => x !== item); ctx.updateSoon(); });
          ctx.updateSoon();
        }
        ctx.after(int(ctx, 100, 320), spawn);
      };
      ctx.after(600, spawn);
      ctx.stage(25, () => ctx.end());
      return d;
    },
    view: (d) => ({ scores: d.score, items: d.items, last: d.last }),
    input(d, id, msg, ctx) {
      const item = d.items.find((x) => x.n === msg);
      if (!item) return;
      d.items = d.items.filter((x) => x !== item);
      d.score[id] += LOOT[item.icon];
      d.last = { by: id, icon: item.icon, n: item.n };
      ctx.update();
    },
    finish: (d, ctx) => ({ points: byPlace(best(d.score)), reveal: { title: "has the stickiest fingers.", lines: each(ctx, (id) => `${d.score[id]} of loot`) } }),
  };

  // ---------- Higher or lower ----------
  const cards = {
    name: "Higher or Lower", color: "#f5a3b5", isNew: 2, kind: "cards", revealMs: 6000,
    rule: "Will the next card be higher or lower? One wrong call and you're out.",
    start(ctx) {
      const d = { card: int(ctx, 4, 12), next: null, calls: {}, out: {}, lap: 0, stage: "call" };
      const call = () => {
        d.lap++;
        d.stage = "call";
        d.calls = {};
        const lap = d.lap;
        d.flip = () => {
          if (d.stage !== "call" || d.lap !== lap) return;
          d.stage = "flip";
          ctx.untimed();
          const old = d.card;
          while (d.card === old) d.card = int(ctx, 2, 14);
          const good = d.card > old ? "higher" : "lower";
          for (const id of ctx.ids) if (!(id in d.out) && d.calls[id] !== good) d.out[id] = lap;
          ctx.update();
          const alive = ctx.ids.filter((id) => !(id in d.out)).length;
          ctx.after(2000, () => (alive <= 1 || lap >= 9 ? ctx.end() : call()));
        };
        ctx.stage(5, d.flip);
        ctx.update();
      };
      ctx.after(0, call);
      return d;
    },
    view: (d, id) => ({ card: d.card, stage: d.stage, out: Object.keys(d.out), mine: d.calls[id] ?? null, done: d.stage === "call" ? Object.keys(d.calls) : [] }),
    input(d, id, msg, ctx) {
      if (d.stage !== "call" || !["higher", "lower"].includes(msg) || id in d.out || id in d.calls || !d.flip) return;
      d.calls[id] = msg;
      if (ctx.everyone((p) => p in d.out || p in d.calls)) d.flip();
      else ctx.update();
    },
    finish: (d, ctx) => ({ points: byPlace(ctx.ids.map((id) => [id, -(d.out[id] ?? 99)])), reveal: { title: "can see the future.", lines: each(ctx, (id) => (id in d.out ? `out on card ${d.out[id]}` : `never wrong in ${d.lap} cards`)) } }),
  };

  // ---------- Rock paper scissors, against the whole room ----------
  const BEATS = { "🪨": "✂️", "📄": "🪨", "✂️": "📄" };
  const rps = {
    name: "RPS Royale", color: "#c4b5fd", isNew: 2, kind: "rps", revealMs: 6000,
    rule: "Rock, paper, scissors against everyone at once. A point for each person you beat. Three throws.",
    start(ctx) {
      const d = { lap: 0, stage: "throw", throws: {}, score: each(ctx, () => 0) };
      const go = () => {
        d.lap++;
        d.stage = "throw";
        d.throws = {};
        const lap = d.lap;
        d.show = () => {
          if (d.stage !== "throw" || d.lap !== lap) return;
          d.stage = "show";
          ctx.untimed();
          for (const id of ctx.ids) for (const other of ctx.ids) if (id !== other && d.throws[id] && (!d.throws[other] || BEATS[d.throws[id]] === d.throws[other])) d.score[id]++;
          ctx.update();
          ctx.after(3000, () => (lap >= 3 ? ctx.end() : go()));
        };
        ctx.stage(6, d.show);
        ctx.update();
      };
      ctx.after(0, go);
      return d;
    },
    view: (d, id) => ({ lap: d.lap, stage: d.stage, scores: d.score, throws: d.stage === "show" ? d.throws : null, mine: d.throws[id] ?? null, done: d.stage === "throw" ? Object.keys(d.throws) : [] }),
    input(d, id, msg, ctx) {
      if (d.stage !== "throw" || !d.show || id in d.throws || !Object.hasOwn(BEATS, msg)) return;
      d.throws[id] = msg;
      if (ctx.everyone((p) => p in d.throws)) d.show();
      else ctx.update();
    },
    finish: (d, ctx) => ({ points: byPlace(best(d.score)), reveal: { title: "beats the room.", lines: each(ctx, (id) => `beat ${d.score[id]}`) } }),
  };

  // ---------- Quizzes ----------
  const quiz = (deck, pairs) => (ctx, id) => {
    const [text, answer] = ctx.draw(`${deck} ${id}`, pairs);
    const wrong = ctx.shuffle(pairs.map(([, a]) => a).filter((a) => a !== answer)).slice(0, 3);
    const options = ctx.shuffle([answer, ...wrong]);
    return { text, options, ok: [options.indexOf(answer)] };
  };
  const movies = sprint({ name: "Emoji Movies", color: "#ffb86b", title: "needs to go outside more.", seconds: 25, layout: "words", rule: "Name the movie from the emoji. Mistakes freeze you.", make: quiz("movies", MOVIES) });
  const capitals = sprint({ name: "Capital Gains", color: "#8ee3d1", title: "owns a globe.", seconds: 25, layout: "words", rule: "Tap the capital city. Mistakes freeze you.", make: quiz("capitals", CAPITALS) });
  movies.isNew = capitals.isNew = 2;

  return { climb, lights, dodge, snatch, cards, rps, movies, capitals };
};
