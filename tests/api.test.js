const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../server');
const { dailySeed, seedForFloor } = require('../src/seeds');

let server;
let baseUrl;

before(async () => {
  const app = createApp();
  server = await new Promise((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

after(async () => {
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
});

async function get(path) {
  const response = await fetch(`${baseUrl}${path}`);
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { response, text, json };
}

describe('HTTP API', () => {
  it('returns 200 OK from /healthz', async () => {
    const { response, text } = await get('/healthz');
    assert.equal(response.status, 200);
    assert.equal(text, 'OK');
  });

  it('returns dungeon JSON for seed 42', async () => {
    const { response, json } = await get('/api/dungeon?seed=42');
    assert.equal(response.status, 200);
    assert.equal(json.seed, '42');
    assert.equal(json.floor, 1);
    assert.equal(json.floorSeed, '42');
    assert.equal(json.width, 40);
    assert.equal(json.height, 20);
    assert.equal(json.grid.length, 20);
    assert.equal(json.grid[json.start.y][json.start.x], 'S');
  });

  it('defaults to today\'s UTC daily seed', async () => {
    const { response, json } = await get('/api/dungeon');
    assert.equal(response.status, 200);
    assert.equal(json.seed, dailySeed());
    assert.equal(json.dailySeed, dailySeed());
  });

  it('rejects command-injection seeds', async () => {
    const { response, json } = await get('/api/dungeon?seed=42;id');
    assert.equal(response.status, 400);
    assert.match(json.error, /Seed must match/);
  });

  it('derives a stable floor 2 map that differs from floor 1', async () => {
    const floor1 = await get('/api/dungeon?seed=42&floor=1');
    const floor2a = await get('/api/dungeon?seed=42&floor=2');
    const floor2b = await get('/api/dungeon?seed=42&floor=2');

    assert.equal(floor2a.response.status, 200);
    assert.equal(floor2a.json.floorSeed, seedForFloor('42', 2));
    assert.deepEqual(floor2a.json.grid, floor2b.json.grid);
    assert.notDeepEqual(floor1.json.grid, floor2a.json.grid);
  });

  it('serves the frontend', async () => {
    const { response, text } = await get('/');
    assert.equal(response.status, 200);
    assert.match(text, /Daily Dungeon/);
    assert.match(text, /game\.js/);
    assert.match(text, /view3d/);
    assert.match(text, /joystick/);
    assert.match(text, /mute-btn/);
    assert.match(text, /Skin: 3D/);
  });

  it('serves Three.js modules for the 3D skin', async () => {
    const moduleFile = await get('/vendor/three/three.module.js');
    const coreFile = await get('/vendor/three/three.core.js');
    const renderer = await get('/renderer3d.js');
    const models = await get('/models3d.js');
    const action = await get('/action3d.js');
    const audio = await get('/sfx.js');

    assert.equal(moduleFile.response.status, 200);
    assert.match(moduleFile.text, /three\.core\.js/);
    assert.equal(coreFile.response.status, 200);
    assert.match(coreFile.text, /REVISION/);
    assert.equal(renderer.response.status, 200);
    assert.match(renderer.text, /createDungeon3D/);
    assert.equal(models.response.status, 200);
    assert.match(models.text, /buildKnight/);
    assert.equal(action.response.status, 200);
    assert.match(action.text, /resolveWalls/);
    assert.equal(audio.response.status, 200);
    assert.match(audio.text, /unlockAudio/);
  });
});
