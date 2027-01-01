// Quick Quick!: a run of tiny jobs, a few seconds each, all on the phone.
const LAPS = 8;

module.exports = (byPlace) => {
  const nine = (ctx, good, bad, count) => {
    const spots = new Set(ctx.shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8]).slice(0, count));
    return Array.from({ length: 9 }, (_, i) => ({ icon: spots.has(i) ? good : bad, good: spots.has(i) }));
  };
  const mixed = (ctx, good, others) => ctx.shuffle([good, ...ctx.shuffle(others).slice(0, 8)]).map((icon) => ({ icon, good: icon === good }));
  const FOOD = ["🍕", "🍔", "🌮", "🍩", "🍉", "🍟", "🧁", "🍣", "🥑", "🍇"];
  const BALLS = ["🔴", "🔵", "🟢", "🟡", "🟣", "🟠", "⚫", "⚪", "🟤"];
  const JOBS = [
    () => ({ say: "Swat the flies!", tiles: (ctx) => nine(ctx, "🪰", "🌸", 4) }),
    () => ({ say: "Pop every balloon!", tiles: (ctx) => nine(ctx, "🎈", "🌵", 5) }),
    () => ({ say: "Wake the cat!", big: "😴", taps: 15 }),
    () => ({ say: "Shake the champagne!", big: "🍾", taps: 20 }),
    () => ({ say: "DON'T touch it!", big: "🔴", dont: true }),
    () => ({ say: "Let the baby sleep!", big: "👶", dont: true }),
    (ctx) => { const food = ctx.pick(FOOD); return { say: `Eat the ${food}!`, tiles: (c) => mixed(c, food, FOOD.filter((x) => x !== food)) }; },
    () => ({ say: "Hit the blue one!", tiles: (ctx) => mixed(ctx, "🔵", BALLS.filter((x) => x !== "🔵")) }),
    () => ({ say: "Find the happy one!", tiles: (ctx) => nine(ctx, "😀", "😡", 1) }),
    () => ({ say: "Steal the diamond!", tiles: (ctx) => nine(ctx, "💎", "💣", 1) }),
    () => ({ say: "Save the chicks!", tiles: (ctx) => nine(ctx, "🐥", "🔥", 3) }),
    () => ({ say: "Kiss the frog!", tiles: (ctx) => nine(ctx, "🐸", "🦀", 1) }),
  ];

  const settle = (d, id, ok, ctx) => {
    d.mine[id] = ok;
    // Everyone who does it scores. The first one scores extra.
    if (ok) d.score[id] += !d.job.dont && !Object.entries(d.mine).some(([other, won]) => other !== id && won) ? 3 : 2;
  };

  function next(d, ctx) {
    if (d.n >= LAPS) return ctx.end();
    d.stage = "wait";
    ctx.untimed();
    ctx.update();
    ctx.after(d.n ? 1100 : 900, () => {
      d.n++;
      d.stage = "go";
      d.mine = {};
      d.taps = Object.fromEntries(ctx.ids.map((id) => [id, 0]));
      d.job = d.jobs[d.n - 1];
      d.tiles = d.job.tiles ? Object.fromEntries(ctx.ids.map((id) => [id, d.job.tiles(ctx)])) : null;
      ctx.stage(d.job.dont ? 3 : 5, () => close(d, ctx));
      ctx.update();
    });
  }

  function close(d, ctx) {
    if (d.stage !== "go") return;
    for (const id of ctx.ids) if (!(id in d.mine)) settle(d, id, !!d.job.dont && ctx.online(id), ctx);
    next(d, ctx);
  }

  const quick = {
    name: "Quick Quick!", color: "#ffd1f0", isNew: 5, lively: true, kind: "quick", revealMs: 6000,
    rule: "Eight tiny jobs, a few seconds each. Do what your phone says. Fast.",
    start(ctx) {
      const d = { n: 0, stage: "wait", mine: {}, taps: {}, job: null, tiles: null, score: Object.fromEntries(ctx.ids.map((id) => [id, 0])), jobs: ctx.shuffle(JOBS).slice(0, LAPS).map((make) => make(ctx)) };
      ctx.after(0, () => next(d, ctx));
      return d;
    },
    view: (d, id) => ({
      n: d.n, stage: d.stage, say: d.job?.say || "", big: d.job?.big || "", scores: d.score,
      mine: id ? d.mine[id] ?? null : null,
      tiles: id && d.tiles ? d.tiles[id].map((t) => t.icon) : null,
      done: Object.keys(d.mine),
    }),
    input(d, id, msg, ctx) {
      if (d.stage !== "go" || id in d.mine || !Array.isArray(msg) || msg[0] !== d.n) return;
      if (d.job.dont) settle(d, id, false, ctx);
      else if (d.job.taps) {
        if (++d.taps[id] < d.job.taps) return;
        settle(d, id, true, ctx);
      } else {
        const tile = d.tiles[id][msg[1]];
        if (!tile?.icon) return;
        if (!tile.good) settle(d, id, false, ctx);
        else {
          tile.icon = "";
          if (!d.tiles[id].some((t) => t.good && t.icon)) settle(d, id, true, ctx);
        }
      }
      if (ctx.ids.every((x) => x in d.mine || !ctx.online(x))) return close(d, ctx);
      ctx.updateSoon(id);
    },
    finish: (d, ctx) => ({ points: byPlace(Object.entries(d.score).filter(([, n]) => n > 0).map(([id, n]) => [id, -n])), reveal: { title: "is quickest of all.", lines: Object.fromEntries(ctx.ids.map((id) => [id, `${d.score[id]} points`])) } }),
  };
  return { quick };
};
