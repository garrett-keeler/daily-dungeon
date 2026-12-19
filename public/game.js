// Daily Dungeon browser game.
// The server asks dungeon.sh for a 40x20 map; this file handles play.
//
// The 800 map tiles stay in the DOM after a floor loads. A persistent player
// sprite slides from tile to tile with CSS transforms, so movement can animate
// instead of teleporting. 2D skin zooms a camera onto that sprite. 3D skin
// hands the same grid to renderer3d.js.

import { createDungeon3D } from '/renderer3d.js';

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

// How long one step / bump / attack animation lasts.
const MOVE_MS = 140;
const BUMP_MS = 160;
// Keep at most two waiting steps so held keys stay responsive without lag.
const QUEUE_LIMIT = 2;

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

const SKINS = ['terminal', '2d', '3d'];
const SKIN_LABELS = {
  terminal: 'Skin: Terminal',
  '2d': 'Skin: 2D',
  '3d': 'Skin: 3D',
};

const els = {
  viewport: document.getElementById('viewport'),
  camera: document.getElementById('camera'),
  map: document.getElementById('map'),
  torch: document.getElementById('torch'),
  playerSprite: document.getElementById('player-sprite'),
  playerBody: document.getElementById('player-body'),
  view3d: document.getElementById('view3d'),
  webglFallback: document.getElementById('webgl-fallback'),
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
  skin: 'terminal',
  log: [],
  busy: false,
  gameOver: false,
  tileEls: [],
};

// Keyboard / D-pad input is queued so a step can finish sliding before the next one.
const input = {
  queue: [],
  held: [],
  animating: false,
};

const dungeon3d = createDungeon3D({
  viewport: els.viewport,
  canvas: els.view3d,
  fallback: els.webglFallback,
});

function is2D() {
  return state.skin === '2d';
}

function is3D() {
  return state.skin === '3d';
}

function worldSnapshot() {
  return {
    grid: state.grid,
    player: { x: state.player.x, y: state.player.y },
    monsters: state.monsters,
    explored: state.explored,
    fogEnabled: state.fogEnabled,
  };
}

function sync3D({ rebuild } = { rebuild: false }) {
  if (!is3D() || !state.grid.length) return;
  if (rebuild) {
    dungeon3d.loadFloor(worldSnapshot());
  } else {
    dungeon3d.syncWorld(worldSnapshot());
  }
}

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

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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

function tileSize() {
  const tile = state.tileEls[0] && state.tileEls[0][0];
  if (!tile) return 16;
  return tile.getBoundingClientRect().width;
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
  els.skinBtn.textContent = SKIN_LABELS[state.skin];
  els.skinBtn.setAttribute('aria-pressed', String(state.skin !== 'terminal'));
}

function renderLog() {
  els.logLines.innerHTML = state.log.map((line) => `<li>${line}</li>`).join('');
}

function applySkinClasses() {
  els.map.classList.toggle('skin-dungeon', is2D());
  els.viewport.classList.toggle('skin-dungeon', is2D());
  els.viewport.classList.toggle('skin-3d', is3D());
  els.viewport.classList.toggle('zoomed', is2D());
  els.viewport.classList.toggle('fog-on', state.fogEnabled);
  dungeon3d.setActive(is3D());
  if (is3D() && !dungeon3d.available) {
    els.webglFallback.classList.remove('hidden');
  } else {
    els.webglFallback.classList.add('hidden');
  }
}

// The player is drawn as a sprite on top of the tiles, so a tile never has to
// become "the player". That lets the sprite slide while the floor stays put.
function tileKind(symbol) {
  if (symbol === '#') return 'wall';
  if (symbol === 'E') return 'exit';
  if (symbol === 'M') return 'monster';
  if (symbol === 'L') return 'loot';
  return 'floor';
}

function tileGlyph(symbol) {
  if (symbol === 'S' || symbol === '.') return '.';
  return symbol;
}

function buildMapTiles() {
  els.map.replaceChildren();
  state.tileEls = [];
  for (let y = 0; y < HEIGHT; y += 1) {
    const row = [];
    for (let x = 0; x < WIDTH; x += 1) {
      const tile = document.createElement('div');
      tile.className = 'tile';
      els.map.appendChild(tile);
      row.push(tile);
    }
    state.tileEls.push(row);
  }
}

function updateTile(x, y) {
  const el = state.tileEls[y][x];
  const key = tileKey(x, y);
  const visible = isVisible(x, y);
  const explored = state.explored.has(key) || !state.fogEnabled;

  if (!explored) {
    el.className = 'tile unseen';
    el.textContent = '';
    return;
  }

  const symbol = tileAt(x, y);
  const fogClass = visible ? 'visible' : 'explored';
  el.className = `tile ${tileKind(symbol)} ${fogClass}`;
  el.textContent = tileGlyph(symbol);
}

function updateAllTiles() {
  if (state.tileEls.length !== HEIGHT) {
    buildMapTiles();
  }
  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      updateTile(x, y);
    }
  }
}

function syncMetrics() {
  const size = tileSize();
  els.viewport.style.setProperty('--tile-size', `${size}px`);
  els.playerSprite.style.width = `${size}px`;
  els.playerSprite.style.height = `${size}px`;
}

// Place the sprite on a tile. animate=true lets CSS transition the transform.
function placePlayer(animate) {
  const size = tileSize();
  const x = state.player.x * size;
  const y = state.player.y * size;
  els.playerSprite.style.transition = animate ? '' : 'none';
  els.torch.style.transition = animate ? '' : 'none';
  els.playerSprite.style.transform = `translate(${x}px, ${y}px)`;
  els.torch.style.transform = `translate(${x}px, ${y}px)`;
}

// Dungeon skin: keep the player near the middle of the viewport, but never
// pan past the edges of the 40x20 map. Terminal skin shows the whole map.
function placeCamera(animate) {
  if (!is2D()) {
    els.camera.style.transition = 'none';
    els.camera.style.transform = 'translate(0px, 0px)';
    return;
  }

  const tile = tileSize();
  const viewW = els.viewport.clientWidth;
  const viewH = els.viewport.clientHeight;
  const mapW = WIDTH * tile;
  const mapH = HEIGHT * tile;
  const playerCX = (state.player.x + 0.5) * tile;
  const playerCY = (state.player.y + 0.5) * tile;

  let x = viewW / 2 - playerCX;
  let y = viewH / 2 - playerCY;

  if (mapW <= viewW) {
    x = (viewW - mapW) / 2;
  } else {
    x = Math.min(0, Math.max(viewW - mapW, x));
  }

  if (mapH <= viewH) {
    y = (viewH - mapH) / 2;
  } else {
    y = Math.min(0, Math.max(viewH - mapH, y));
  }

  els.camera.style.transition = animate ? '' : 'none';
  els.camera.style.transform = `translate(${x}px, ${y}px)`;
}

function renderWorld({ snapActors }) {
  renderHud();
  applySkinClasses();
  updateAllTiles();
  syncMetrics();
  placePlayer(!snapActors);
  placeCamera(!snapActors);
  if (is3D()) {
    dungeon3d.resize();
    sync3D({ rebuild: false });
  }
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
  input.queue = [];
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
    buildMapTiles();
    renderWorld({ snapActors: true });
    sync3D({ rebuild: true });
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
  input.queue = [];
  showOverlay({
    kicker: `Floor ${state.floor} cleared`,
    title: `Descending to Floor ${nextFloor}`,
    body: 'The stairs grind shut behind you.',
    button: 'Continue',
    onClick: () => {},
  });
  addLog(`You found the exit. Descending to Floor ${nextFloor}...`);
  renderHud();
  renderLog();

  await wait(900);
  await loadFloor(state.seed, nextFloor, { resetRun: false });
}

// Restart a CSS animation even if the same class is already on the element.
function replayClass(el, className) {
  el.classList.remove(className);
  void el.offsetWidth;
  el.classList.add(className);
}

async function playStep(from, to, dirName) {
  if (is3D()) {
    await dungeon3d.playMove(from, to, dirName);
    return;
  }
  replayClass(els.playerSprite, 'stepping');
  await wait(MOVE_MS);
  els.playerSprite.classList.remove('stepping');
}

async function playBump(dirName) {
  if (is3D()) {
    await dungeon3d.playBump(dirName);
    return;
  }
  replayClass(els.playerSprite, `bump-${dirName}`);
  await wait(BUMP_MS);
  els.playerSprite.classList.remove(`bump-${dirName}`);
}

async function playAttack(dirName, x, y) {
  if (is3D()) {
    const monster = monsterAt(x, y);
    const killed = Boolean(monster) && monster.hp - PLAYER_DAMAGE <= 0;
    await dungeon3d.playAttack(dirName, x, y, { killed });
    return;
  }
  const monsterTile = state.tileEls[y][x];
  replayClass(els.playerSprite, `lunge-${dirName}`);
  replayClass(monsterTile, 'hit');
  await wait(BUMP_MS);
  els.playerSprite.classList.remove(`lunge-${dirName}`);
  monsterTile.classList.remove('hit');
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
    await playBump(dirName);
    return;
  }

  if (tileAt(nextX, nextY) === 'M') {
    await playAttack(dirName, nextX, nextY);
    fight(nextX, nextY);
    revealAroundPlayer();
    renderWorld({ snapActors: true });
    sync3D({ rebuild: false });
    return;
  }

  const from = { x: state.player.x, y: state.player.y };
  state.player = { x: nextX, y: nextY };

  if (tileAt(nextX, nextY) === 'L') {
    collectLoot(nextX, nextY);
  }

  revealAroundPlayer();
  renderHud();
  updateAllTiles();
  placePlayer(true);
  placeCamera(true);
  sync3D({ rebuild: false });
  await playStep(from, { x: nextX, y: nextY }, dirName);

  if (tileAt(nextX, nextY) === 'E') {
    await descend();
  }
}

function enqueueMove(dirName) {
  if (!DIRS[dirName] || state.gameOver) return;
  if (input.queue.length >= QUEUE_LIMIT) {
    input.queue[input.queue.length - 1] = dirName;
  } else {
    input.queue.push(dirName);
  }
  pumpMoves();
}

function nextQueuedDir() {
  if (input.queue.length) return input.queue.shift();
  if (input.held.length) return input.held[input.held.length - 1];
  return null;
}

async function pumpMoves() {
  if (input.animating || state.busy || state.gameOver) return;
  const dirName = nextQueuedDir();
  if (!dirName) return;

  input.animating = true;
  try {
    await tryMove(dirName);
  } finally {
    input.animating = false;
  }

  if (!state.busy && !state.gameOver && (input.queue.length || input.held.length)) {
    pumpMoves();
  }
}

function rememberHeld(dirName) {
  input.held = input.held.filter((dir) => dir !== dirName);
  input.held.push(dirName);
}

function forgetHeld(dirName) {
  input.held = input.held.filter((dir) => dir !== dirName);
}

function refreshLayout() {
  if (!state.tileEls.length) return;
  applySkinClasses();
  syncMetrics();
  placePlayer(false);
  placeCamera(false);
  if (is3D()) dungeon3d.resize();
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
    renderWorld({ snapActors: true });
  });

  els.skinBtn.addEventListener('click', () => {
    const index = SKINS.indexOf(state.skin);
    state.skin = SKINS[(index + 1) % SKINS.length];
    renderWorld({ snapActors: true });
    sync3D({ rebuild: is3D() });
  });

  document.getElementById('restart-btn').addEventListener('click', () => {
    startRun(state.seed);
  });

  document.getElementById('help-btn').addEventListener('click', () => {
    els.helpDialog.showModal();
  });

  document.querySelector('.dpad').addEventListener('pointerdown', (event) => {
    const button = event.target.closest('[data-dir]');
    if (!button) return;
    event.preventDefault();
    const dir = button.getAttribute('data-dir');
    if (dir === 'wait') {
      addLog('You wait and listen.');
      return;
    }
    enqueueMove(dir);
  });

  window.addEventListener('keydown', (event) => {
    const dir = KEY_DIRS[event.key];
    if (!dir) return;
    event.preventDefault();
    // Ignore the browser's key-repeat; held movement is driven by our own queue.
    if (event.repeat) return;
    rememberHeld(dir);
    enqueueMove(dir);
  });

  window.addEventListener('keyup', (event) => {
    const dir = KEY_DIRS[event.key];
    if (!dir) return;
    forgetHeld(dir);
  });

  window.addEventListener('resize', refreshLayout);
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
