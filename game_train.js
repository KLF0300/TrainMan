const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const scoreEl = document.getElementById('score');
const wagonsEl = document.getElementById('wagons');

const tile = 21;
const WAGON_POINTS = 100;
const WAGON_COUNT = 16;
const IC4_COLORS = {
  body: '#f8fafc',
  bodyShadow: '#cbd5e1',
  roof: '#94a3b8',
  red: '#c8102e',
  redDark: '#8f1021',
  windowBand: '#0f172a',
  windowGlint: '#7dd3fc',
  wheel: '#111'
};
const map = [
  '11111111111111111111',
  '10000000010000000001',
  '10111111010111111001',
  '10100001000100001001',
  '10101101111101101001',
  '10001000000000001001',
  '11101011100111001001',
  '10000010000001000001',
  '10111010111101011101',
  '10000010000001000001',
  '10111110111101111101',
  '10000000001000000001',
  '11101111101011111011',
  '10001000000000001001',
  '10111011111101111001',
  '10000000000000000001',
  '11111111111111111111'
];

const h = map.length;
const w = map[0].length;

function isWall(x, y) {
  if (x < 0 || y < 0 || x >= w || y >= h) return true;
  return map[y][x] === '1';
}

const roadTiles = [];
for (let y = 0; y < h; y++) {
  for (let x = 0; x < w; x++) {
    if (!isWall(x, y)) roadTiles.push({ x, y });
  }
}

function pickRandomRoadTiles(count, blocked = new Set()) {
  const options = roadTiles.filter(({ x, y }) => !blocked.has(`${x},${y}`));
  for (let i = options.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    [options[i], options[j]] = [options[j], options[i]];
  }
  return options.slice(0, Math.min(count, options.length));
}

const locomotive = { x: 1, y: 1, dir: { x: 1, y: 0 }, nextDir: { x: 1, y: 0 } };
const trainCars = [];
const ghosts = [
  { x: 18, y: 1, c: '#ff4d4d' },
  { x: 18, y: 15, c: '#ff99ff' }
];
const blockedSpawns = new Set([`${locomotive.x},${locomotive.y}`, ...ghosts.map(g => `${g.x},${g.y}`)]);
const wagonPickups = new Set(pickRandomRoadTiles(WAGON_COUNT, blockedSpawns).map(p => `${p.x},${p.y}`));

let score = 0;
let gameOver = false;
let won = false;

let audioCtx;
let musicEnabled = true;
let noteTimer;
const C64_SCALE = [130.81, 164.81, 196.0, 246.94, 261.63, 329.63, 392.0, 493.88];

function ensureAudio() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === 'suspended') audioCtx.resume();
}

function playSidNote(freq, duration = 0.12, type = 'square', volume = 0.045) {
  if (!musicEnabled) return;
  ensureAudio();
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
  gain.gain.setValueAtTime(0.0, audioCtx.currentTime);
  gain.gain.linearRampToValueAtTime(volume, audioCtx.currentTime + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + duration);
  osc.connect(gain).connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + duration);
}

function playPickupJingle() {
  const notes = [523.25, 659.25, 783.99];
  notes.forEach((n, i) => setTimeout(() => playSidNote(n, 0.09, 'square', 0.06), i * 70));
}

function playCrashTone() {
  [220, 196, 174.61].forEach((n, i) => setTimeout(() => playSidNote(n, 0.2, 'sawtooth', 0.05), i * 90));
}

function startBackgroundMusic() {
  if (noteTimer) return;
  let step = 0;
  noteTimer = setInterval(() => {
    const n1 = C64_SCALE[step % C64_SCALE.length];
    const n2 = C64_SCALE[(step + 2) % C64_SCALE.length];
    playSidNote(n1, 0.11, 'triangle', 0.03);
    setTimeout(() => playSidNote(n2, 0.08, 'square', 0.02), 40);
    step++;
  }, 180);
}

function directionAngle(dir) {
  if (dir.x < 0) return Math.PI;
  if (dir.y > 0) return Math.PI / 2;
  if (dir.y < 0) return -Math.PI / 2;
  return 0;
}

function drawWheel(x, y, r = 2.4) {
  ctx.fillStyle = IC4_COLORS.wheel;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function drawTrainUnit(x, y, dir, options = {}) {
  const cx = x * tile + tile / 2;
  const cy = y * tile + tile / 2;
  const { cab = false, pickup = false, index = 0 } = options;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(directionAngle(dir));

  ctx.fillStyle = IC4_COLORS.bodyShadow;
  ctx.fillRect(-8, -6, 15, 12);
  ctx.fillStyle = IC4_COLORS.body;
  ctx.fillRect(-7, -7, 14, 12);
  ctx.fillStyle = IC4_COLORS.roof;
  ctx.fillRect(-6, -8, 12, 3);
  ctx.fillStyle = IC4_COLORS.windowBand;
  ctx.fillRect(-4, -5, 9, 4);
  ctx.fillStyle = IC4_COLORS.windowGlint;
  ctx.fillRect(-3, -4, 2, 1);

  ctx.fillStyle = pickup ? '#ef4444' : IC4_COLORS.red;
  ctx.fillRect(-7, 1, 4, 5);
  if (!cab) ctx.fillRect(4, 1, 3, 5);

  if (cab) {
    ctx.fillStyle = IC4_COLORS.red;
    ctx.beginPath();
    ctx.moveTo(5, -7);
    ctx.lineTo(10, -4);
    ctx.lineTo(10, 4);
    ctx.lineTo(5, 7);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = IC4_COLORS.redDark;
    ctx.fillRect(6, 4, 2, 3);
    ctx.fillStyle = IC4_COLORS.windowBand;
    ctx.beginPath();
    ctx.moveTo(4, -5);
    ctx.lineTo(8, -3);
    ctx.lineTo(8, 2);
    ctx.lineTo(4, 1);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(8, -1, 2, 1);
    ctx.fillRect(8, 3, 2, 1);
    ctx.fillStyle = IC4_COLORS.windowBand;
    ctx.font = '4px Arial';
    ctx.fillText('DSB', -7, 0);
  } else {
    ctx.fillStyle = index % 2 === 0 ? IC4_COLORS.bodyShadow : '#e2e8f0';
    ctx.fillRect(-1, 2, 3, 4);
  }

  drawWheel(-5, 7, 1.7);
  drawWheel(4, 7, 1.7);
  ctx.restore();
}

function drawLocomotive() {
  drawTrainUnit(locomotive.x, locomotive.y, locomotive.dir, { cab: true });
}

function drawTrainCar(x, y, index, dir) {
  drawTrainUnit(x, y, dir, { index });
}

function drawWagonPickup(x, y) {
  drawTrainUnit(x, y, { x: 1, y: 0 }, { pickup: true });
}

function draw() {
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (map[y][x] === '1') {
        ctx.fillStyle = '#0033cc';
        ctx.fillRect(x * tile, y * tile, tile, tile);
      }
    }
  }

  for (const key of wagonPickups) {
    const [x, y] = key.split(',').map(Number);
    drawWagonPickup(x, y);
  }

  for (let i = trainCars.length - 1; i >= 0; i--) {
    drawTrainCar(trainCars[i].x, trainCars[i].y, i, trainCars[i].dir);
  }
  drawLocomotive();

  for (const g of ghosts) {
    ctx.fillStyle = g.c;
    ctx.beginPath();
    ctx.arc(g.x * tile + tile / 2, g.y * tile + tile / 2, tile / 2 - 2, 0, Math.PI * 2);
    ctx.fill();
  }

  if (gameOver) {
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#fff';
    ctx.font = '26px Arial';
    ctx.fillText(won ? 'Alle togvogne samlet!' : 'Game Over', won ? 58 : 135, 200);
  }
}

function stepEntity(e, dir) {
  const nx = e.x + dir.x;
  const ny = e.y + dir.y;
  if (!isWall(nx, ny)) {
    e.x = nx;
    e.y = ny;
    return true;
  }
  return false;
}

function updateHud() {
  scoreEl.textContent = `Score: ${score}`;
  wagonsEl.textContent = `Togvogne tilbage: ${wagonPickups.size}`;
}

function moveTrain() {
  if (!isWall(locomotive.x + locomotive.nextDir.x, locomotive.y + locomotive.nextDir.y)) {
    locomotive.dir = locomotive.nextDir;
  }
  const previousLocomotive = { x: locomotive.x, y: locomotive.y, dir: locomotive.dir };
  const previousCars = trainCars.map(car => ({ x: car.x, y: car.y, dir: car.dir }));
  if (!stepEntity(locomotive, locomotive.dir)) return;

  for (let i = 0; i < trainCars.length; i++) {
    const follower = i === 0 ? previousLocomotive : previousCars[i - 1];
    trainCars[i].x = follower.x;
    trainCars[i].y = follower.y;
    trainCars[i].dir = follower.dir;
  }

  const key = `${locomotive.x},${locomotive.y}`;
  if (wagonPickups.has(key)) {
    wagonPickups.delete(key);
    score += WAGON_POINTS;
    const newCarPosition = previousCars.length > 0 ? previousCars[previousCars.length - 1] : previousLocomotive;
    trainCars.push({ x: newCarPosition.x, y: newCarPosition.y, dir: newCarPosition.dir });
    updateHud();
    playPickupJingle();
  }
}

function moveGhosts() {
  for (const g of ghosts) {
    const dirs = [
      { x: 1, y: 0 },
      { x: -1, y: 0 },
      { x: 0, y: 1 },
      { x: 0, y: -1 }
    ].filter(d => !isWall(g.x + d.x, g.y + d.y));

    dirs.sort((a, b) => {
      const da = Math.abs((g.x + a.x) - locomotive.x) + Math.abs((g.y + a.y) - locomotive.y);
      const db = Math.abs((g.x + b.x) - locomotive.x) + Math.abs((g.y + b.y) - locomotive.y);
      return da - db;
    });

    if (dirs.length === 0) continue;
    const pick = Math.random() < 0.7 ? dirs[0] : dirs[(Math.random() * dirs.length) | 0];
    stepEntity(g, pick);
  }
}

function trainOccupies(x, y) {
  return locomotive.x === x && locomotive.y === y || trainCars.some(car => car.x === x && car.y === y);
}

function checkCollision() {
  for (const g of ghosts) {
    if (trainOccupies(g.x, g.y)) {
      gameOver = true;
      won = false;
      playCrashTone();
    }
  }
}

function tick() {
  if (!gameOver) {
    moveTrain();
    moveGhosts();
    checkCollision();
    if (wagonPickups.size === 0) {
      gameOver = true;
      won = true;
    }
  }
  draw();
}

document.addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();
  if (key === 'arrowup' || key === 'w') { ensureAudio(); startBackgroundMusic(); locomotive.nextDir = { x: 0, y: -1 }; }
  if (key === 'arrowdown' || key === 's') { ensureAudio(); startBackgroundMusic(); locomotive.nextDir = { x: 0, y: 1 }; }
  if (key === 'arrowleft' || key === 'a') { ensureAudio(); startBackgroundMusic(); locomotive.nextDir = { x: -1, y: 0 }; }
  if (key === 'arrowright' || key === 'd') { ensureAudio(); startBackgroundMusic(); locomotive.nextDir = { x: 1, y: 0 }; }
  if (key === 'm') musicEnabled = !musicEnabled;
});

updateHud();
draw();
setInterval(tick, 170);
