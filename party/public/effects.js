// Sound is made on the spot, so there are no files to load. Browsers keep it off until a click.
let audio = null;
function soundOn() {
  audio ??= new AudioContext();
  audio.resume();
}

function tone(freq, { at = 0, length = 0.15, type = "square", volume = 0.12, to = freq } = {}) {
  if (!audio) return;
  const t = audio.currentTime + at;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + length);
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(gain).connect(audio.destination);
  osc.start(t);
  osc.stop(t + length);
}

function noise({ at = 0, length = 0.5, volume = 0.5, cutoff = 1200 } = {}) {
  if (!audio) return;
  const t = audio.currentTime + at;
  const buffer = audio.createBuffer(1, audio.sampleRate * length, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
  const source = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  const gain = audio.createGain();
  source.buffer = buffer;
  filter.type = "lowpass";
  filter.frequency.value = cutoff;
  gain.gain.value = volume;
  source.connect(filter).connect(gain).connect(audio.destination);
  source.start(t);
}

const sounds = {
  tick: () => tone(880, { length: 0.05, volume: 0.06 }),
  bombTick: () => tone(220, { length: 0.06, volume: 0.15 }),
  blip: () => tone(520, { length: 0.09, to: 780 }),
  pass: () => tone(300, { length: 0.12, to: 900, type: "sawtooth" }),
  join: () => [523, 784].forEach((f, i) => tone(f, { at: i * 0.08 })),
  intro: () => [196, 262, 330, 392].forEach((f, i) => tone(f, { at: i * 0.09, length: 0.2, type: "sawtooth" })),
  go: () => tone(1046, { length: 0.35, volume: 0.2 }),
  trap: () => tone(160, { length: 0.12, volume: 0.1 }),
  reveal: () => [392, 494, 587].forEach((f, i) => tone(f, { at: i * 0.07, length: 0.25, type: "triangle", volume: 0.2 })),
  fanfare: () => [523, 523, 523, 698, 880, 784, 880, 1046].forEach((f, i) => tone(f, { at: [0, 0.12, 0.24, 0.36, 0.6, 0.84, 0.96, 1.1][i], length: i === 7 ? 0.8 : 0.2, volume: 0.14 })),
  pop: () => { tone(180, { length: 0.12, to: 1400, type: "sine", volume: 0.5 }); noise({ at: 0.06, length: 0.9, volume: 0.35, cutoff: 5000 }); },
  boom: () => { noise({ length: 1.3, volume: 1, cutoff: 500 }); tone(90, { length: 1, to: 25, type: "sine", volume: 0.6 }); },
  bell: () => [392, 784, 1176].forEach((f) => tone(f, { length: 1.4, type: "sine", volume: 0.15 })),
};

// ---------- Confetti and fireworks ----------

const sky = $("sky");
const pen = sky.getContext("2d");
let bits = [];
let lastFrame = 0;
const COLORS = ["#ffc629", "#ff6a5a", "#5fe0a5", "#7cc7ff", "#b9a0ff", "#ff9fc0", "#c6ee4f"];
const any = (items) => items[Math.floor(Math.random() * items.length)];
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

function burst(x, y, { count = 90, power = 9, color = null, square = true, life = 2.6 } = {}) {
  if (calm) return;
  const wasIdle = !bits.length;
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = power * (0.25 + Math.random());
    bits.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, color: color || any(COLORS), size: square ? 7 + Math.random() * 9 : 4, square, life, age: 0, spin: Math.random() * 6 });
  }
  if (wasIdle) { lastFrame = performance.now(); requestAnimationFrame(drawSky); }
}
const confetti = () => [0.2, 0.5, 0.8].forEach((x, i) => setTimeout(() => burst(innerWidth * x, innerHeight * 0.35, { power: 13 }), i * 180));
const firework = () => {
  burst(innerWidth * (0.1 + Math.random() * 0.8), innerHeight * (0.1 + Math.random() * 0.4), { color: any(COLORS), square: false, power: 7, life: 1.8, count: 110 });
  noise({ length: 0.7, volume: 0.35, cutoff: 700 });
};

function drawSky(now) {
  const step = Math.min(3, (now - lastFrame) / 16.7);
  lastFrame = now;
  if (sky.width !== innerWidth || sky.height !== innerHeight) { sky.width = innerWidth; sky.height = innerHeight; }
  pen.clearRect(0, 0, sky.width, sky.height);
  for (const b of bits) {
    b.age += step / 60;
    b.vx *= 0.97 ** step;
    b.vy = b.vy * 0.97 ** step + (b.square ? 0.22 : 0.07) * step;
    b.x += b.vx * step;
    b.y += b.vy * step;
    pen.globalAlpha = Math.max(0, 1 - b.age / b.life);
    pen.fillStyle = b.color;
    pen.save();
    pen.translate(b.x, b.y);
    pen.rotate(b.spin + b.age * 5);
    pen.fillRect(-b.size / 2, -b.size / 4, b.size, b.square ? b.size / 2 : b.size);
    pen.restore();
  }
  bits = bits.filter((b) => b.age < b.life);
  if (bits.length) requestAnimationFrame(drawSky);
  else pen.clearRect(0, 0, sky.width, sky.height);
}
