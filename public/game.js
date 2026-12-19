// Daily Dungeon browser game.
// The server asks dungeon.sh for a 40x20 map; this file handles play.

const WIDTH = 40;
const HEIGHT = 20;
const SIGHT_RADIUS = 5;
const MAX_HP = 20;
const PLAYER_DAMAGE = 4;
const MONSTER_HP = 6;
const MONSTER_DAMAGE = 2;
const KILL_SCORE = 10;
const POTION_HEAL = 6;
const LOG_LIMIT = 3;

const DIRS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

const KEY_DIRS = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  w: 'up',
  a: 'left',
  s: 'down',
  d: 'right',
  W: 'up',
  A: 'left',
  S: 'down',
  D: 'right',
};

const els = {
  map: document.getElementById('map'),
  hpFill: document.getElementById('hp-fill'),
  hpText: document.getElementById('hp-text'),
  floorText: document.getElementById('floor-text'),
  scoreText: document.getElementById('score-text'),
  goldText: document.getElementById('gold-text'),
  seedText: document.getElementById('seed-text'),
  logLines: document.getElementById('log-lines'),
  overlay: document.getElementById('overlay'),
  overlayKicker: document.getElementById('overlay-kicker'),
  overlayTitle: document.getElementById('overlay-title'),
  overlayBody: document.getElementById('overlay-body'),
  overlayBtn: document.getElementById('overlay-btn'),
  fogBtn: document.getElementById('fog-btn'),
  skinBtn: document.getElementById('skin-btn'),
  helpDialog: document.getElementById('help-dialog'),
  seedInput: document.getElementById('seed-input'),
};

const state = {
  seed: '',
  floor: 1,
  grid: [],
  player: { x: 0, y: 0 },
  hp: MAX_HP,
  gold: 0,
  score: 0,
  monsters: {},
  explored: new Set(),
  fogEnabled: true,
  dungeonSkin: false,
  log: [],
  busy: false,
  gameOver: false,
};

function tileKey(x, y) {
  return `${x},${y}`;
}

function inBounds(x, y) {
  return x >= 0 && y >= 0 && x < WIDTH && y < HEIGHT;
}

function tileAt(x, y) {
  return state.grid[y][x];
}

function setTile(x, y, symbol) {
  const row = state.grid[y];
  state.grid[y] = row.slice(0, x) + symbol + row.slice(x + 1);
}

// Same inputs always produce the same loot, so a seed is replayable.
function hashString(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function lootForTile(x, y) {
  const roll = hashString(`${state.seed}:${state.floor}:${x}:${y}`);
  if (roll % 2 === 0) {
    return { kind: 'gold', gold: 5 + (roll % 16) };
  }
  return { kind: 'potion', heal: POTION_HEAL };
}

function addLog(message) {
  state.log.push(message);
  if (state.log.length > LOG_LIMIT) {
    state.log.shift();
  }
  renderLog();
}

function inSight(x, y) {
  const dx = x - state.player.x;
  const dy = y - state.player.y;
  return dx * dx + dy * dy <= SIGHT_RADIUS * SIGHT_RADIUS;
}

function isVisible(x, y) {
  return !state.fogEnabled || inSight(x, y);
}

function revealAroundPlayer() {
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      if (inSight(x, y)) {
        state.explored.add(tileKey(x, y));
      }
    }
  }
}

function monsterAt(x, y) {
  return state.monsters[tileKey(x, y)];
}

function renderHud() {
  const hpRatio = Math.max(0, state.hp) / MAX_HP;
  els.hpFill.style.width = `${hpRatio * 100}%`;
  els.hpFill.style.background = hpRatio > 0.35
    ? 'linear-gradient(90deg, #1fbf86, #3ee0a0)'
    : 'linear-gradient(90deg, #c23b55, #ff5d7a)';
  els.hpText.textContent = `${Math.max(0, state.hp)}/${MAX_HP}`;
  els.floorText.textContent = String(state.floor);
  els.scoreText.textContent = String(state.score);
  els.goldText.textContent = String(state.gold);
  els.seedText.textContent = state.seed || '—';
  els.fogBtn.textContent = state.fogEnabled ? 'Fog: On' : 'Fog: Off';
  els.fogBtn.setAttribute('aria-pressed', String(state.fogEnabled));
  els.map.classList.toggle('skin-dungeon', state.dungeonSkin);
  els.skinBtn.textContent = state.dungeonSkin ? 'Skin: Dungeon' : 'Skin: Terminal';
  els.skinBtn.setAttribute('aria-pressed', String(state.dungeonSkin));
}

function renderLog() {
  els.logLines.innerHTML = state.log.map((line) => `<li>${line}</li>`).join('');
}

function tileClass(x, y, symbol) {
  if (state.player.x === x && state.player.y === y) {
    return 'player';
  }
  if (symbol === '#') return 'wall';
  if (symbol === 'E') return 'exit';
  if (symbol === 'M') return 'monster';
  if (symbol === 'L') return 'loot';
  return 'floor';
}

function tileGlyph(x, y, symbol) {
  if (state.player.x === x && state.player.y === y) {
    return '@';
  }
  if (symbol === 'S') {
    return '.';
  }
  return symbol === '.' ? '.' : symbol;
}

function renderMap() {
  const cells = [];
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const key = tileKey(x, y);
      const visible = isVisible(x, y);
      const explored = state.explored.has(key) || !state.fogEnabled;
      const symbol = tileAt(x, y);

      if (!explored) {
        cells.push('<div class="tile unseen"></div>');
        continue;
      }

      const kind = tileClass(x, y, symbol);
      const fogClass = visible ? 'visible' : 'explored';
      cells.push(`<div class="tile ${kind} ${fogClass}">${tileGlyph(x, y, symbol)}</div>`);
    }
  }
  els.map.innerHTML = cells.join('');
}

function render() {
  renderHud();
  renderMap();
  renderLog();
}

function showOverlay({ kicker, title, body, button, onClick }) {
  els.overlayKicker.textContent = kicker;
  els.overlayTitle.textContent = title;
  els.overlayBody.textContent = body;
  els.overlayBtn.textContent = button;
  els.overlayBtn.onclick = onClick;
  els.overlay.classList.remove('hidden');
}

function hideOverlay() {
  els.overlay.classList.add('hidden');
}

function cloneGrid(grid) {
  return grid.slice();
}

function indexMonsters(grid) {
  const monsters = {};
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      if (grid[y][x] === 'M') {
        monsters[tileKey(x, y)] = { hp: MONSTER_HP };
      }
    }
  }
  return monsters;
}

async function fetchFloor(seed, floor) {
  const params = new URLSearchParams({ seed, floor: String(floor) });
  const response = await fetch(`/api/dungeon?${params}`);
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || 'Could not load dungeon');
  }
  return data;
}

async function loadFloor(seed, floor, { resetRun }) {
  state.busy = true;
  try {
    const dungeon = await fetchFloor(seed, floor);

    state.seed = dungeon.seed;
    state.floor = dungeon.floor;
    state.grid = cloneGrid(dungeon.grid);
    state.player = { x: dungeon.start.x, y: dungeon.start.y };
    state.monsters = indexMonsters(state.grid);
    state.explored = new Set();
    state.gameOver = false;

    if (resetRun) {
      state.hp = MAX_HP;
      state.gold = 0;
      state.score = 0;
      state.log = [];
    }

    setTile(state.player.x, state.player.y, '.');
    revealAroundPlayer();
    hideOverlay();
    addLog(`Entered Floor ${state.floor} (map seed ${dungeon.floorSeed}).`);
    render();
  } finally {
    state.busy = false;
  }
}

async function startRun(seed) {
  try {
    await loadFloor(seed, 1, { resetRun: true });
    addLog(`Seed ${state.seed}: find the exit, grab loot, survive.`);
    renderLog();
  } catch (error) {
    addLog(error.message);
  }
}

function fight(x, y) {
  const monster = monsterAt(x, y);
  monster.hp -= PLAYER_DAMAGE;
  addLog(`You hit the monster for ${PLAYER_DAMAGE}.`);

  if (monster.hp <= 0) {
    delete state.monsters[tileKey(x, y)];
    setTile(x, y, '.');
    state.score += KILL_SCORE;
    addLog(`Monster defeated. +${KILL_SCORE} score.`);
    return;
  }

  state.hp -= MONSTER_DAMAGE;
  addLog(`The monster hits back for ${MONSTER_DAMAGE}.`);
  if (state.hp <= 0) {
    state.hp = 0;
    state.gameOver = true;
    addLog('You collapse in the dark.');
    showOverlay({
      kicker: 'Run ended',
      title: 'Game Over',
      body: `Score ${state.score} · Gold ${state.gold} · Floor ${state.floor}`,
      button: 'Retry',
      onClick: () => startRun(state.seed),
    });
  }
}

function collectLoot(x, y) {
  const loot = lootForTile(x, y);
  setTile(x, y, '.');
  if (loot.kind === 'gold') {
    state.gold += loot.gold;
    state.score += loot.gold;
    addLog(`You pick up ${loot.gold} gold.`);
    return;
  }

  const before = state.hp;
  state.hp = Math.min(MAX_HP, state.hp + loot.heal);
  addLog(`You drink a potion. HP ${before} → ${state.hp}.`);
}

async function descend() {
  const nextFloor = state.floor + 1;
  state.busy = true;
  showOverlay({
    kicker: `Floor ${state.floor} cleared`,
    title: `Descending to Floor ${nextFloor}`,
    body: 'The stairs grind shut behind you.',
    button: 'Continue',
    onClick: () => {},
  });
  addLog(`You found the exit. Descending to Floor ${nextFloor}...`);
  render();

  await new Promise((resolve) => setTimeout(resolve, 900));
  await loadFloor(state.seed, nextFloor, { resetRun: false });
}

async function tryMove(dirName) {
  if (state.busy || state.gameOver || !DIRS[dirName]) {
    return;
  }

  const dir = DIRS[dirName];
  const nextX = state.player.x + dir.x;
  const nextY = state.player.y + dir.y;

  if (!inBounds(nextX, nextY) || tileAt(nextX, nextY) === '#') {
    addLog('A wall blocks the way.');
    renderHud();
    return;
  }

  if (tileAt(nextX, nextY) === 'M') {
    fight(nextX, nextY);
    revealAroundPlayer();
    render();
    return;
  }

  state.player = { x: nextX, y: nextY };

  if (tileAt(nextX, nextY) === 'L') {
    collectLoot(nextX, nextY);
  }

  revealAroundPlayer();
  render();

  if (tileAt(nextX, nextY) === 'E') {
    await descend();
  }
}

function bindControls() {
  document.getElementById('daily-btn').addEventListener('click', async () => {
    const response = await fetch('/api/dungeon');
    const data = await response.json();
    await startRun(data.seed);
  });

  document.getElementById('seed-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const seed = els.seedInput.value.trim();
    if (!/^[0-9]+$/.test(seed)) {
      addLog('Seed must be digits only, for example 42.');
      return;
    }
    await startRun(seed);
  });

  document.getElementById('fog-btn').addEventListener('click', () => {
    state.fogEnabled = !state.fogEnabled;
    render();
  });

    els.skinBtn.addEventListener('click', () => {
    state.dungeonSkin = !state.dungeonSkin;
    renderHud();
  });

  document.getElementById('restart-btn').addEventListener('click', () => {
    startRun(state.seed);
  });

  document.getElementById('help-btn').addEventListener('click', () => {
    els.helpDialog.showModal();
  });

  document.querySelector('.dpad').addEventListener('click', (event) => {
    const button = event.target.closest('[data-dir]');
    if (!button) return;
    const dir = button.getAttribute('data-dir');
    if (dir === 'wait') {
      addLog('You wait and listen.');
      return;
    }
    tryMove(dir);
  });

  window.addEventListener('keydown', (event) => {
    const dir = KEY_DIRS[event.key];
    if (!dir) return;
    event.preventDefault();
    tryMove(dir);
  });
}

async function boot() {
  bindControls();
  const response = await fetch('/api/dungeon');
  const data = await response.json();
  els.seedInput.placeholder = data.dailySeed;
  await startRun(data.seed);
}

boot().catch((error) => {
  addLog(error.message);
});
