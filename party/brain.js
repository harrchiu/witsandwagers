// Quick brain games. Same shape as the ones in games.js, with the shared result layout.
// Games with `keypad` in their view get a number pad on the phone.
const { makeDotsRound } = require("../shapes");

const int = (ctx, low, high) => low + Math.floor(ctx.rand() * (high - low + 1));
const SUMS = 10;
const WORDS = `
  MIDNIGHT BALLOON COUNTDOWN FIREWORK JANUARY DECEMBER CONFETTI DANCING KARAOKE HANGOVER BLANKET PENGUIN
  DIAMOND VOLCANO CHICKEN MONSTER PYRAMID TORNADO UNICORN VAMPIRE WIZARD ZOMBIE PANCAKE BURRITO AVOCADO
  ELEPHANT DINOSAUR SANDWICH UMBRELLA BACKPACK KEYBOARD HOSPITAL MUSTACHE SKELETON TREASURE DETECTIVE
  CROCODILE CHOCOLATE ASTRONAUT BUTTERFLY PINEAPPLE SPAGHETTI CHAMPAGNE COCKTAIL GLITTER SPARKLER FESTIVAL
  BIRTHDAY CARNIVAL PARADE COSTUME LANTERN CANDLE TRUMPET GUITAR DRUMMER CONCERT HEADPHONES MICROPHONE
  PLAYLIST SAXOPHONE ORCHESTRA GIRAFFE KANGAROO HEDGEHOG SQUIRREL OCTOPUS DOLPHIN LOBSTER FLAMINGO OSTRICH
  PELICAN HAMSTER RACCOON GORILLA CHEETAH LEOPARD PANTHER BUFFALO REINDEER TORTOISE SCORPION MOSQUITO LADYBUG
  WOODPECKER ALLIGATOR JELLYFISH STARFISH SEAHORSE PORCUPINE CHIPMUNK PEACOCK MUSHROOM BROCCOLI CUCUMBER
  EGGPLANT POPCORN PRETZEL CUPCAKE BROWNIE LASAGNA MEATBALL DUMPLING NOODLES OMELETTE CROISSANT MILKSHAKE
  LEMONADE ESPRESSO COCONUT BLUEBERRY CRANBERRY CINNAMON KETCHUP MUSTARD PICKLES PEPPERONI HAMBURGER
  CHEESECAKE MARSHMALLOW WATERMELON GRAPEFRUIT AIRPORT SUITCASE PASSPORT VACATION AIRPLANE SUBMARINE
  HELICOPTER MOTORCYCLE SCOOTER TRACTOR ROCKET SATELLITE TELESCOPE SPACESHIP GALAXY ECLIPSE METEOR GRAVITY
  ROBOT SCIENTIST MICROSCOPE MAGNET BATTERY COMPUTER INTERNET PASSWORD TELEPHONE TELEVISION CAMERA PRINTER
  MOUNTAIN WATERFALL DESERT JUNGLE ISLAND GLACIER AVALANCHE HURRICANE LIGHTNING THUNDER BLIZZARD SNOWMAN
  ICICLE RAINBOW SUNSHINE SUNSET SEASHELL SANDCASTLE LIGHTHOUSE HARBOR CANYON MEADOW FOREST CAMPFIRE COMPASS
  HAMMOCK LANDSLIDE EARTHQUAKE WHIRLPOOL QUICKSAND FOOTBALL BASEBALL BASKETBALL VOLLEYBALL BADMINTON BOWLING
  SWIMMING WRESTLING GYMNAST MARATHON TROPHY REFEREE STADIUM SKATEBOARD SNOWBOARD SURFING CHAMPION DARTBOARD
  CHECKMATE JOYSTICK DOCTOR DENTIST TEACHER PLUMBER CARPENTER ARCHITECT MAGICIAN COMEDIAN PRESIDENT PRINCESS
  KNIGHT PIRATE COWBOY GANGSTER SHERIFF LIBRARIAN FIREMAN BUTCHER WAITRESS LAWYER BEDROOM KITCHEN BATHROOM
  ELEVATOR STAIRCASE CHIMNEY FURNITURE CURTAIN PILLOW MATTRESS BLENDER TOASTER MICROWAVE DISHWASHER TOOTHBRUSH
  SHAMPOO MIRROR SCISSORS HAMMER LADDER BUCKET WRENCH TOOLBOX DOORBELL MAILBOX NECKLACE BRACELET EARRING
  SUNGLASSES SWEATER PAJAMAS SNEAKERS SLIPPERS RAINCOAT TUXEDO POCKET ZIPPER BUTTON LEATHER PERFUME LIPSTICK
  HAIRCUT TATTOO WALLET JEWELRY DRAGON MERMAID WEREWOLF LEPRECHAUN PHOENIX GOBLIN WITCHCRAFT POTION DUNGEON
  CASTLE LABYRINTH MYSTERY HAUNTED GRAVEYARD COFFIN SHADOW NIGHTMARE PROPHECY FAIRYTALE KINGDOM HOMEWORK
  CLASSROOM NOTEBOOK CALENDAR DICTIONARY NEWSPAPER ENVELOPE LIBRARY MUSEUM THEATER CINEMA POPSICLE PLAYGROUND
  TRAMPOLINE CAROUSEL CROSSWALK SIDEWALK SKYSCRAPER RESTAURANT SUPERMARKET`.trim().split(/\s+/);

module.exports = (byPlace, sprint) => {
  // Everyone types one number; closest wins.
  const closest = (d, ctx, title, bustOver = false) => ({
    points: byPlace(Object.entries(d.guess).filter(([, n]) => !bustOver || n <= d.answer).map(([id, n]) => [id, Math.abs(n - d.answer)])),
    reveal: {
      title,
      lines: Object.fromEntries(ctx.ids.map((id) => {
        const off = d.guess[id] - d.answer;
        return [id, !(id in d.guess) ? "no answer" : bustOver && off > 0 ? `${d.guess[id]}, went over by ${off}` : off === 0 ? `${d.guess[id]}, exactly right` : `${d.guess[id]}, off by ${Math.abs(off)}`];
      })),
    },
  });
  function guess(d, id, msg, ctx) {
    if (d.stage !== "guess" || id in d.guess || !Number.isInteger(msg) || msg < 0 || msg > 9999) return;
    d.guess[id] = msg;
    if (ctx.everyone((p) => p in d.guess)) ctx.end();
    else ctx.update();
  }
  const ask = (d, ctx) => {
    d.stage = "guess";
    ctx.stage(13, () => ctx.end());
    ctx.update();
  };
  const guessView = (d, id) => ({ stage: d.stage, keypad: d.stage === "guess", mine: d.guess[id] ?? null, done: Object.keys(d.guess) });

  const dots = {
    name: "How Many Dots?", color: "#fff0b8", isNew: true, kind: "number", revealMs: 7000,
    rule: "Dots flash on the TV for 3 seconds. Closest wins, but go over and you get nothing.",
    start(ctx) {
      const { scene, answer } = makeDotsRound(int(ctx, 2, 9));
      const d = { stage: "ready", scene, answer, guess: {} };
      ctx.after(1200, () => { d.stage = "show"; ctx.update(); });
      ctx.after(4200, () => ask(d, ctx));
      return d;
    },
    view: (d, id) => ({ ...guessView(d, id), question: "How many dots?", hint: "Go over and you get nothing.", scene: !id && d.stage === "show" ? d.scene : null }),
    input: guess,
    finish: (d, ctx) => closest(d, ctx, `There were ${d.answer} dots.`, true),
  };

  const house = {
    name: "Full House", color: "#a8e6cf", isNew: true, kind: "number", revealMs: 7000,
    rule: "People go in and out of the house. Keep track. How many are left inside?",
    start(ctx) {
      const d = { stage: "ready", answer: int(ctx, 1, 4), now: null, beat: 0, guess: {} };
      const steps = [d.answer];
      for (let i = 0; i < 7; i++) {
        const out = d.answer > 1 && ctx.rand() < 0.45;
        const n = out ? -int(ctx, 1, Math.min(4, d.answer)) : int(ctx, 1, 5);
        d.answer += n;
        steps.push(n);
      }
      let at = 1000;
      steps.forEach((n, i) => {
        ctx.after(at, () => { d.stage = "show"; d.now = n; d.beat = i + 1; ctx.update(); });
        at += 1700 - i * 110; // speeds up
      });
      ctx.after(at, () => { d.now = null; ask(d, ctx); });
      return d;
    },
    view: (d, id) => ({ ...guessView(d, id), question: "How many are inside?", now: id ? null : d.now, beat: d.beat }),
    input: guess,
    finish: (d, ctx) => closest(d, ctx, `There were ${d.answer} inside.`),
  };

  function sum(ctx) {
    const kind = int(ctx, 0, 2);
    const [a, b] = [int(ctx, 2, 9), int(ctx, 2, 9)];
    if (kind === 0) return { text: `${a} + ${b}`, answer: a + b };
    if (kind === 1) return { text: `${a + b} − ${b}`, answer: a };
    return { text: `${a} × ${b}`, answer: a * b };
  }
  const sums = {
    name: "10 Sums", color: "#a5b8ff", isNew: true, kind: "sums", revealMs: 7000,
    rule: "10 quick sums. First one done wins, and everyone else has 5 seconds left.",
    start(ctx) {
      const d = { list: Array.from({ length: SUMS }, () => sum(ctx)), at: {}, wrong: {}, time: {} };
      for (const id of ctx.ids) { d.at[id] = 0; d.wrong[id] = 0; }
      ctx.stage(35, () => ctx.end());
      return d;
    },
    view(d, id) {
      const q = d.list[d.at[id]];
      return { total: SUMS, scores: d.at, n: d.at[id], wrong: d.wrong[id], keypad: Boolean(q), text: q?.text, digits: q && String(q.answer).length, done: Object.keys(d.time) };
    },
    input(d, id, msg, ctx) {
      if (!msg || msg.n !== d.at[id] || id in d.time) return;
      if (msg.value !== d.list[msg.n].answer) d.wrong[id]++;
      else if (++d.at[id] === SUMS) {
        d.time[id] = ctx.elapsed();
        if (ctx.everyone((p) => p in d.time)) return ctx.end();
        if (Object.keys(d.time).length === 1) ctx.stage(5, () => ctx.end());
      }
      ctx.update();
    },
    finish(d, ctx) {
      const entries = ctx.ids.filter((id) => d.at[id]).map((id) => [id, (d.time[id] ?? 1e6) - d.at[id] * 1e7]);
      return { points: byPlace(entries), reveal: { title: "has the youngest brain.", lines: Object.fromEntries(ctx.ids.map((id) => [id, id in d.time ? `all ${SUMS} in ${(d.time[id] / 1000).toFixed(1)} s` : `${d.at[id]} of ${SUMS}`])) } };
    },
  };

  const lowhigh = {
    name: "Low to High", color: "#ffc9a8", isNew: true, kind: "lowhigh", revealMs: 6000,
    rule: "Numbers flash on your phone, then hide. Tap them from lowest to highest.",
    start(ctx) {
      const d = { boards: {}, level: {}, cleared: {}, wrong: {} };
      d.deal = (id) => {
        const count = Math.min(5, 3 + Math.floor(d.level[id] / 3));
        const cells = ctx.shuffle(Array.from({ length: 16 }, (_, i) => i)).slice(0, count);
        const values = ctx.shuffle(Array.from({ length: 20 }, (_, i) => i + 1)).slice(0, count);
        const board = { cells: cells.map((cell, i) => ({ cell, value: values[i] })), tapped: [], hidden: false, key: (d.boards[id]?.key || 0) + 1 };
        d.boards[id] = board;
        ctx.after(900 + count * 350, () => { board.hidden = true; if (d.boards[id] === board) ctx.update(); });
      };
      for (const id of ctx.ids) { d.level[id] = 0; d.cleared[id] = 0; d.wrong[id] = 0; d.deal(id); }
      ctx.stage(20, () => ctx.end());
      return d;
    },
    view(d, id) {
      const b = d.boards[id];
      return {
        scores: d.cleared, wrong: d.wrong[id], key: b?.key, hidden: b?.hidden,
        cells: b && b.cells.map(({ cell, value }) => ({ cell, value: !b.hidden || b.tapped.includes(cell) ? value : null, tapped: b.tapped.includes(cell) })),
      };
    },
    input(d, id, msg, ctx) {
      const b = d.boards[id];
      if (!msg || msg.key !== b.key || !b.hidden || b.tapped.includes(msg.cell)) return;
      const left = b.cells.filter((c) => !b.tapped.includes(c.cell)).sort((x, y) => x.value - y.value);
      if (!left.some((c) => c.cell === msg.cell)) return;
      if (left[0].cell !== msg.cell) {
        d.wrong[id]++;
        d.level[id] = Math.max(0, d.level[id] - 1);
        d.deal(id);
      } else {
        b.tapped.push(msg.cell);
        if (left.length === 1) { d.cleared[id]++; d.level[id]++; d.deal(id); }
      }
      ctx.update();
    },
    finish: (d, ctx) => ({
      points: byPlace(ctx.ids.filter((id) => d.cleared[id]).map((id) => [id, d.wrong[id] / 100 - d.cleared[id]])),
      reveal: { title: "has a photographic memory.", lines: Object.fromEntries(ctx.ids.map((id) => [id, `${d.cleared[id]} cleared, ${d.wrong[id]} missed`])) },
    }),
  };

  const salad = sprint({
    name: "Word Salad", color: "#d5ee8a", title: "swallowed a dictionary.", seconds: 25,
    rule: "Unscramble the word and tap the right one. Mistakes freeze you.",
    make(ctx, id) {
      const word = ctx.draw(`salad ${id}`, WORDS); // everyone has their own deck, so no repeats
      const others = ctx.shuffle(WORDS.filter((w) => w !== word)).sort((a, b) => Math.abs(a.length - word.length) - Math.abs(b.length - word.length)).slice(0, 3);
      const options = ctx.shuffle([word, ...others]);
      let text = word;
      while (text === word) text = ctx.shuffle([...word]).join("");
      return { text, options, ok: [options.indexOf(word)] };
    },
    layout: "words",
  });

  const THINGS = ["🍕", "🚀", "🎸", "🌵", "👻", "🎈", "🐸", "🍩", "⚽", "🎩", "🦄", "🍉", "🚗", "💎", "🧦", "🍔", "🦖", "🎁", "🥑", "🐙", "☂️", "🔑", "🍿"];
  const LAPS = 4;
  const missing = {
    name: "Who Took It?", color: "#f3b6e0", isNew: 3, kind: "missing", revealMs: 6000,
    rule: "Look at the stuff on the TV. Something gets stolen. Tap what's gone, fast.",
    start(ctx) {
      const d = { lap: 0, stage: "look", items: [], gone: null, options: [], taps: {}, score: Object.fromEntries(ctx.ids.map((id) => [id, 0])) };
      const go = () => {
        d.lap++;
        d.stage = "look";
        d.taps = {};
        d.items = ctx.shuffle(THINGS).slice(0, 3 + d.lap);
        d.gone = ctx.pick(d.items);
        d.options = ctx.shuffle([d.gone, ...ctx.shuffle(d.items.filter((x) => x !== d.gone)).slice(0, 3)]);
        ctx.update();
        ctx.after(2800, () => { d.stage = "dark"; ctx.update(); });
        ctx.after(3500, () => { d.stage = "find"; d.items = ctx.shuffle(d.items.filter((x) => x !== d.gone)); ctx.stage(6, d.close); ctx.update(); });
      };
      d.close = () => {
        if (d.stage !== "find") return;
        d.stage = "answer";
        ctx.untimed();
        ctx.update();
        ctx.after(1800, () => (d.lap >= LAPS ? ctx.end() : go()));
      };
      ctx.after(0, go);
      return d;
    },
    view: (d, id) => ({
      stage: d.stage, lap: d.lap, laps: LAPS, scores: d.score, items: id || d.stage === "dark" ? [] : d.items,
      options: d.stage === "find" ? d.options : [], mine: d.taps[id] ?? null, gone: d.stage === "answer" ? d.gone : null,
      done: d.stage === "find" ? Object.keys(d.taps) : [],
    }),
    input(d, id, msg, ctx) {
      if (d.stage !== "find" || id in d.taps || !d.options.includes(msg)) return;
      const ahead = Object.values(d.taps).filter((x) => x === d.gone).length;
      d.taps[id] = msg;
      if (msg === d.gone) d.score[id] += Math.max(1, 3 - ahead);
      if (ctx.everyone((p) => p in d.taps)) d.close();
      else ctx.update();
    },
    finish: (d, ctx) => ({
      points: byPlace(Object.entries(d.score).filter(([, n]) => n > 0).map(([id, n]) => [id, -n])),
      reveal: { title: "notices everything.", lines: Object.fromEntries(ctx.ids.map((id) => [id, `${d.score[id]} ${d.score[id] === 1 ? "point" : "points"}`])) },
    }),
  };

  return { missing, dots, sums, lowhigh, house, salad };
};
