// Live games on the big screen, with each phone as a joystick.
// The server runs the physics 25 times a second and sends positions to the TV only.
const W = 160;
const H = 90;
const R = 5; // how big a player is
const TICK = 40;
const START = 1800; // everyone stands still first, to find themselves
const CELL = 5; // size of a paint square
const COLS = W / CELL;
const ROWS = H / CELL;

const clamp = (n, low, high) => Math.max(low, Math.min(high, n));

module.exports = (byPlace) => {
  const lasted = (d, ctx) => byPlace(ctx.ids.map((id) => [id, -(d.out[id] ?? 1e9)]));
  const sec = (ms) => `${(ms / 1000).toFixed(1)} s`;

  function arena({ mode, seconds, ready = START, setup = () => {}, step, finish, frame = () => ({}), push = 1, wall = true, speed = () => 1, drive = true, ...about }) {
    return {
      ...about, kind: "arena", isNew: 4, lively: true, revealMs: 6000,
      start(ctx) {
        const d = { p: {}, out: {}, order: ctx.ids, last: 0 };
        ctx.shuffle(ctx.ids).forEach((id, i) => {
          const angle = (i / ctx.ids.length) * Math.PI * 2;
          d.p[id] = { x: W / 2 + Math.cos(angle) * 27, y: H / 2 + Math.sin(angle) * 27, vx: 0, vy: 0, dx: 0, dy: 0, dash: 0, angle: angle + Math.PI };
        });
        setup(d, ctx);
        const tick = () => {
          const now = ctx.elapsed();
          const dt = Math.min(0.1, (now - d.last) / 1000);
          d.last = now;
          if (now > ready) {
            if (drive) move(d, dt, now, ctx);
            step(d, dt, now, ctx);
          }
          ctx.tv({ mode, p: ctx.ids.map((id) => [id, Math.round(d.p[id].x * 10) / 10, Math.round(d.p[id].y * 10) / 10, id in d.out ? 1 : 0]), ...frame(d, now, ctx) });
          ctx.after(TICK, tick);
        };
        ctx.after(0, tick);
        ctx.stage(seconds, () => ctx.end());
        return d;
      },
      view: (d, id, ctx) => ({ mode, out: Object.keys(d.out), order: d.order, role: about.role ? about.role(d, id) : null, paint: id ? null : d.paint || null, at: ctx.elapsed() }),
      input(d, id, msg, ctx) {
        const p = d.p[id];
        if (id in d.out || !msg) return;
        if (msg === "dash") {
          const now = ctx.elapsed();
          const size = Math.hypot(p.dx, p.dy);
          if (now < ready || now < p.dash || size < 0.2) return;
          p.dash = now + 1200;
          p.vx += (p.dx / size) * 75;
          p.vy += (p.dy / size) * 75;
        } else if (Number.isFinite(msg.x) && Number.isFinite(msg.y)) {
          const size = Math.max(1, Math.hypot(msg.x, msg.y));
          p.dx = msg.x / size;
          p.dy = msg.y / size;
        }
      },
      finish,
    };

    function move(d, dt, now, ctx) {
      const live = ctx.ids.filter((id) => !(id in d.out));
      for (const id of live) {
        const p = d.p[id];
        const go = ctx.online(id) && now > (p.stun || 0) ? 135 * speed(d, id) : 0;
        p.vx = (p.vx + p.dx * go * dt) * Math.exp(-2.8 * dt);
        p.vy = (p.vy + p.dy * go * dt) * Math.exp(-2.8 * dt);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (wall) {
          if (p.x < R || p.x > W - R) p.vx *= -0.6;
          if (p.y < R || p.y > H - R) p.vy *= -0.6;
          p.x = clamp(p.x, R, W - R);
          p.y = clamp(p.y, R, H - R);
        }
      }
      live.forEach((a, i) => live.slice(i + 1).forEach((b) => {
        const [p, q] = [d.p[a], d.p[b]];
        const dx = q.x - p.x || 0.01;
        const dy = q.y - p.y;
        const gap = Math.hypot(dx, dy);
        if (gap >= R * 2) return;
        const [nx, ny] = [dx / gap, dy / gap];
        const overlap = (R * 2 - gap) / 2;
        p.x -= nx * overlap; p.y -= ny * overlap;
        q.x += nx * overlap; q.y += ny * overlap;
        const closing = (p.vx - q.vx) * nx + (p.vy - q.vy) * ny;
        if (closing > 0) {
          const hit = closing * push;
          p.vx -= nx * hit; p.vy -= ny * hit;
          q.vx += nx * hit; q.vy += ny * hit;
        }
        if (d.touch) d.touch(a, b, now);
      }));
    }
  }

  const knockOut = (d, id, now, ctx) => {
    d.out[id] = now;
    ctx.update();
    if (ctx.ids.length - Object.keys(d.out).length <= 1) ctx.after(900, () => ctx.end());
  };

  const sumo = arena({
    mode: "sumo", name: "Sumo Smash", color: "#ff9e7a", seconds: 40, wall: false, push: 1.25,
    rule: "Your phone is a joystick. Shove everyone off the ring. Two lives each, and it's shrinking.",
    setup(d, ctx) { d.fell = Object.fromEntries(ctx.ids.map((id) => [id, 0])); },
    step(d, dt, now, ctx) {
      d.ring = Math.max(9, 43 - ((now - START) / 1000) * 0.95);
      const live = ctx.ids.filter((id) => !(id in d.out));
      for (const id of live) {
        if (Math.hypot(d.p[id].x - W / 2, d.p[id].y - H / 2) > d.ring + 1 && Object.keys(d.out).length < ctx.ids.length - 1) {
          ctx.stat(id, "shoved");
          if (++d.fell[id] >= 2) knockOut(d, id, now, ctx);
          else Object.assign(d.p[id], { x: W / 2, y: H / 2, vx: 0, vy: 0 }); // a second life
        }
      }
    },
    frame: (d) => ({ ring: d.ring ?? 43, score: Object.fromEntries(Object.entries(d.fell).map(([id, n]) => [id, n ? "❤️" : "❤️❤️"])) }),
    finish: (d, ctx) => ({ points: lasted(d, ctx), reveal: { title: "cannot be moved.", lines: Object.fromEntries(ctx.ids.map((id) => [id, id in d.out ? `shoved off after ${sec(d.out[id])}` : "still standing"])) } }),
  });

  const crown = arena({
    mode: "crown", name: "Crown Chase", color: "#ffd84d", seconds: 28,
    rule: "Your phone is a joystick. Grab the crown and run. Touch whoever has it to steal it.",
    setup(d, ctx) {
      d.held = Object.fromEntries(ctx.ids.map((id) => [id, 0]));
      d.holder = null;
      d.safe = 0;
      d.touch = (a, b, now) => {
        if (now < d.safe || (d.holder !== a && d.holder !== b)) return;
        d.holder = d.holder === a ? b : a;
        d.safe = now + 700;
      };
    },
    speed: (d, id) => (d.holder === id ? 0.88 : 1),
    step(d, dt, now, ctx) {
      if (d.holder) d.held[d.holder] += dt * 1000;
      else d.holder = ctx.ids.find((id) => Math.hypot(d.p[id].x - W / 2, d.p[id].y - H / 2) < R + 3) || null;
    },
    frame: (d) => ({ holder: d.holder, score: Object.fromEntries(Object.entries(d.held).map(([id, ms]) => [id, Math.round(ms / 100) / 10])) }),
    finish: (d, ctx) => ({ points: byPlace(Object.entries(d.held).filter(([, ms]) => ms > 0).map(([id, ms]) => [id, -ms])), reveal: { title: "wore it best.", lines: Object.fromEntries(ctx.ids.map((id) => [id, `held it for ${sec(d.held[id])}`])) } }),
  });

  const paint = arena({
    mode: "paint", name: "Paint Fight", color: "#e6e0ff", seconds: 27,
    rule: "Your phone is a joystick. Cover the floor in your color. Paint right over everyone else.",
    setup(d) { d.paint = Array(COLS * ROWS).fill(-1); d.fresh = []; },
    step(d, dt, now, ctx) {
      d.fresh = [];
      ctx.ids.forEach((id, who) => {
        const { x, y } = d.p[id];
        for (let row = Math.max(0, Math.floor((y - 6) / CELL)); row <= Math.min(ROWS - 1, Math.floor((y + 6) / CELL)); row++) {
          for (let col = Math.max(0, Math.floor((x - 6) / CELL)); col <= Math.min(COLS - 1, Math.floor((x + 6) / CELL)); col++) {
            const cell = row * COLS + col;
            if (d.paint[cell] === who || Math.hypot((col + 0.5) * CELL - x, (row + 0.5) * CELL - y) > 6) continue;
            d.paint[cell] = who;
            d.fresh.push([cell, who]);
          }
        }
      });
    },
    frame: (d, now, ctx) => ({ fresh: d.fresh, score: Object.fromEntries(ctx.ids.map((id, who) => [id, `${Math.round((d.paint.filter((c) => c === who).length / d.paint.length) * 100)}%`])) }),
    finish(d, ctx) {
      const count = (id) => d.paint.filter((c) => c === ctx.ids.indexOf(id)).length;
      return { points: byPlace(ctx.ids.filter(count).map((id) => [id, -count(id)])), reveal: { title: "owns the floor.", lines: Object.fromEntries(ctx.ids.map((id) => [id, `${Math.round((count(id) / d.paint.length) * 100)}% of the floor`])) } };
    },
  });

  const zombie = arena({
    mode: "zombie", name: "Zombie Tag", color: "#a9d98a", seconds: 27, min: 3, ready: 3000,
    rule: "Your phone is a joystick. One of you is a zombie. Run. If they touch you, you're one too.",
    role: (d, id) => (id ? (id in d.bitten ? "zombie" : "human") : null),
    setup(d, ctx) {
      d.bitten = {};
      d.bites = {};
      d.first = ctx.shuffle(ctx.ids).slice(0, ctx.ids.length >= 7 ? 2 : 1);
      for (const id of d.first) d.bitten[id] = 0;
      // Zombies start in the middle, everyone else around the edge.
      ctx.ids.filter((id) => !d.first.includes(id)).forEach((id, i, people) => {
        const angle = (i / people.length) * Math.PI * 2;
        Object.assign(d.p[id], { x: W / 2 + Math.cos(angle) * 66, y: H / 2 + Math.sin(angle) * 36 });
      });
      d.first.forEach((id, i) => Object.assign(d.p[id], { x: W / 2 + i * 12, y: H / 2 }));
      d.touch = (a, b, now) => {
        if ((a in d.bitten) === (b in d.bitten)) return;
        const [biter, victim] = a in d.bitten ? [a, b] : [b, a];
        if (now < (d.p[biter].stun || 0)) return; // still turning
        d.bitten[victim] = now;
        d.p[victim].stun = now + 1000;
        d.bites[biter] = (d.bites[biter] || 0) + 1;
        ctx.stat(victim, "bitten");
        ctx.update();
        if (Object.keys(d.bitten).length === ctx.ids.length) ctx.after(900, () => ctx.end());
      };
    },
    speed: (d, id) => (d.first.includes(id) ? 1.08 : 1),
    step() {},
    frame: (d) => ({ zombies: Object.keys(d.bitten) }),
    finish(d, ctx) {
      const points = {};
      const lines = {};
      const others = ctx.ids.length - d.first.length;
      for (const id of ctx.ids) {
        const bites = d.bites[id] || 0;
        const bit = `${bites} ${bites === 1 ? "bite" : "bites"}`;
        if (d.first.includes(id)) {
          const caught = Object.keys(d.bitten).length - d.first.length;
          points[id] = Math.round((100 * caught) / others);
          lines[id] = `started it, ${bit}`;
        } else if (id in d.bitten) {
          points[id] = Math.min(80, Math.round((60 * d.bitten[id]) / 27000) + bites * 10);
          lines[id] = `lasted ${sec(d.bitten[id])}, ${bit}`;
        } else {
          points[id] = 100;
          lines[id] = "survived";
        }
      }
      const safe = others + d.first.length - Object.keys(d.bitten).length;
      return { points, reveal: { title: safe ? `${safe} survived.` : "No survivors.", lines } };
    },
  });

  const bikes = arena({
    mode: "bikes", name: "Light Bikes", color: "#8fb8ff", seconds: 50, drive: false,
    rule: "Your phone is a joystick. You can't stop. Hit a wall or a trail and you're gone.",
    setup(d, ctx) {
      d.trail = new Map(); // "x,y" -> [player, time]
      ctx.shuffle(ctx.ids).forEach((id, i) => {
        const angle = (i / ctx.ids.length) * Math.PI * 2;
        Object.assign(d.p[id], { x: W / 2 + Math.cos(angle) * 62, y: H / 2 + Math.sin(angle) * 32, angle: angle + Math.PI });
      });
    },
    step(d, dt, now, ctx) {
      const pace = 22 + (now / 1000) * 0.7;
      const crashed = [];
      for (const id of ctx.ids.filter((x) => !(x in d.out))) {
        const p = d.p[id];
        if (Math.hypot(p.dx, p.dy) > 0.3) {
          let turn = Math.atan2(p.dy, p.dx) - p.angle;
          turn = Math.atan2(Math.sin(turn), Math.cos(turn)); // the short way round
          p.angle += clamp(turn, -4.5 * dt, 4.5 * dt);
        }
        const steps = Math.ceil(pace * dt * 2); // small steps, so nobody skips through a trail
        for (let i = 0; i < steps; i++) {
          p.x += (Math.cos(p.angle) * pace * dt) / steps;
          p.y += (Math.sin(p.angle) * pace * dt) / steps;
          const spot = `${Math.floor(p.x)},${Math.floor(p.y)}`;
          const there = d.trail.get(spot);
          if (p.x < 0 || p.y < 0 || p.x > W || p.y > H || (there && (there[0] !== id || now - there[1] > 350))) { crashed.push(id); break; }
          if (!there) d.trail.set(spot, [id, now]);
        }
      }
      for (const id of crashed) { knockOut(d, id, now, ctx); ctx.stat(id, "crashed"); }
    },
    finish: (d, ctx) => ({ points: lasted(d, ctx), reveal: { title: "rides alone.", lines: Object.fromEntries(ctx.ids.map((id) => [id, id in d.out ? `crashed after ${sec(d.out[id])}` : "never crashed"])) } }),
  });

  return { sumo, crown, paint, zombie, bikes };
};
