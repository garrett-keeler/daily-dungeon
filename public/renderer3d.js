// Daily Dungeon 3D skin.
// Builds a stone dungeon from the same 40x20 grid that dungeon.sh prints.
// Tile (x, y) sits at world (x, y) so free-roam positions round back to tiles
// with Math.round. game.js owns real-time rules; this module draws the world.

import * as THREE from 'three';
import {
  buildKnight, buildMonster, buildChest, buildExit, buildSconce, buildPillar, buildArch,
} from './models3d.js';

const WIDTH = 40;
const HEIGHT = 20;
const TILE = 1;
const WALL_HEIGHT = 1.68;
const SIGHT_RADIUS = 5;

function tileKey(x, y) {
  return `${x},${y}`;
}

function tileCenter(x, y) {
  return { x: x * TILE, z: y * TILE };
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function angleDelta(from, to) {
  let delta = to - from;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

function hash2(x, y) {
  let h = Math.imul(x + 19, 374761393) ^ Math.imul(y + 7, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return h >>> 0;
}

function canUseWebGL() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

function makeStandard(options) {
  return new THREE.MeshStandardMaterial({
    roughness: 0.86,
    metalness: 0.08,
    ...options,
  });
}

function mapsFromImage(image) {
  const w = image.width;
  const h = image.height;
  const src = document.createElement('canvas');
  src.width = w;
  src.height = h;
  const sctx = src.getContext('2d');
  sctx.drawImage(image, 0, 0);
  const pixels = sctx.getImageData(0, 0, w, h);
  const lum = new Float32Array(w * h);
  for (let i = 0, p = 0; i < pixels.data.length; i += 4, p += 1) {
    lum[p] = (pixels.data[i] * 0.3 + pixels.data[i + 1] * 0.59 + pixels.data[i + 2] * 0.11) / 255;
  }

  const normal = sctx.createImageData(w, h);
  const rough = sctx.createImageData(w, h);
  const bump = sctx.createImageData(w, h);
  const sample = (x, y) => lum[((y + h) % h) * w + ((x + w) % w)];

  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      const dx = sample(x + 1, y) - sample(x - 1, y);
      const dy = sample(x, y + 1) - sample(x, y - 1);
      const nx = -dx * 2.4;
      const ny = -dy * 2.4;
      const nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      normal.data[i] = Math.round((nx / len * 0.5 + 0.5) * 255);
      normal.data[i + 1] = Math.round((ny / len * 0.5 + 0.5) * 255);
      normal.data[i + 2] = Math.round((nz / len * 0.5 + 0.5) * 255);
      normal.data[i + 3] = 255;
      const l = lum[y * w + x];
      bump.data[i] = bump.data[i + 1] = bump.data[i + 2] = Math.round(l * 255);
      bump.data[i + 3] = 255;
      const r = Math.round(Math.max(48, 220 - l * 110));
      rough.data[i] = rough.data[i + 1] = rough.data[i + 2] = r;
      rough.data[i + 3] = 255;
    }
  }

  const normalCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  normalCanvas.width = bumpCanvas.width = roughCanvas.width = w;
  normalCanvas.height = bumpCanvas.height = roughCanvas.height = h;
  normalCanvas.getContext('2d').putImageData(normal, 0, 0);
  bumpCanvas.getContext('2d').putImageData(bump, 0, 0);
  roughCanvas.getContext('2d').putImageData(rough, 0, 0);

  const normalMap = new THREE.CanvasTexture(normalCanvas);
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  for (const tex of [normalMap, bumpMap, roughnessMap]) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.NoColorSpace;
  }
  return { normalMap, bumpMap, roughnessMap };
}

function makeParticleSystem(count, color, size) {
  const positions = new Float32Array(count * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color,
    size,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return { points, positions, count, life: new Float32Array(count) };
}

export function createDungeon3D({ viewport, canvas, fallback }) {
  const available = canUseWebGL();
  if (!available) {
    return {
      available: false,
      setActive(active) {
        fallback.classList.toggle('hidden', !active);
        canvas.style.display = 'none';
      },
      loadFloor() {},
      syncWorld() {},
      setRealtime() {},
      playSlash() {},
      playHit() {},
      playLoot() {},
      shake() {},
      projectWorld() { return null; },
      projectTile() { return null; },
      resize() {},
      dispose() {},
    };
  }

  fallback.classList.add('hidden');

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.setClearColor(0x05070b, 1);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x07090f, 0.038);

  const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 80);
  const cameraLook = new THREE.Vector3();
  const cameraGoal = new THREE.Vector3();
  const lookGoal = new THREE.Vector3();
  const shakeOffset = new THREE.Vector3();
  let shakeAmt = 0;

  const ambient = new THREE.AmbientLight(0x9aacc4, 0.34);
  const hemi = new THREE.HemisphereLight(0xb7c8de, 0x3a2416, 0.32);
  const sun = new THREE.DirectionalLight(0xffe2b8, 0.18);
  sun.position.set(6, 12, 4);
  const rim = new THREE.DirectionalLight(0x8fb4ff, 0.28);
  rim.position.set(-5, 6, -7);
  scene.add(ambient, hemi, sun, rim);

  const dungeonRoot = new THREE.Group();
  const actorRoot = new THREE.Group();
  scene.add(dungeonRoot, actorRoot);

  const mats = {
    wallSide: makeStandard({ color: 0xf0ebe3 }),
    wallTop: makeStandard({ color: 0x5a564e, roughness: 0.95 }),
    wallTrim: makeStandard({ color: 0x6d675c, roughness: 0.9 }),
    floor: makeStandard({ color: 0xf2ece2 }),
    wood: makeStandard({ color: 0x6b3e1f, roughness: 0.7 }),
    iron: makeStandard({ color: 0x8a9098, metalness: 0.72, roughness: 0.32 }),
    gold: makeStandard({
      color: 0xffd166, emissive: 0xffb000, emissiveIntensity: 0.55, metalness: 0.6, roughness: 0.3,
    }),
    stone: makeStandard({ color: 0x9aa0a8 }),
    portal: makeStandard({ color: 0xffe08a, emissive: 0xffc14a, emissiveIntensity: 1.5 }),
    armor: makeStandard({ color: 0xc5ced6, metalness: 0.78, roughness: 0.28 }),
    armorDark: makeStandard({ color: 0x6d7680, metalness: 0.7, roughness: 0.34 }),
    cape: makeStandard({ color: 0x1f4f9a, roughness: 0.78, metalness: 0.05, side: THREE.DoubleSide }),
    plume: makeStandard({ color: 0xb4233a, roughness: 0.7 }),
    visor: makeStandard({ color: 0x1a1e24, metalness: 0.4, roughness: 0.4 }),
    bone: makeStandard({ color: 0xf0e6d2, roughness: 0.62, emissive: 0x6a5840, emissiveIntensity: 0.4 }),
    rag: makeStandard({ color: 0x4a302c, roughness: 0.85 }),
    hide: makeStandard({ color: 0x6a7a48, roughness: 0.8 }),
    blade: makeStandard({ color: 0xd5dee6, metalness: 0.85, roughness: 0.22 }),
    bladeGlow: makeStandard({
      color: 0xdff6ff, emissive: 0x7ad7ff, emissiveIntensity: 0.7, metalness: 0.6, roughness: 0.2,
    }),
    eye: makeStandard({ color: 0xff2a2a, emissive: 0xff1a1a, emissiveIntensity: 1.8 }),
    flame: new THREE.MeshBasicMaterial({ color: 0xffb347 }),
    flameCore: new THREE.MeshBasicMaterial({ color: 0xfff1c2 }),
    slash: new THREE.MeshBasicMaterial({
      color: 0xe8fbff, transparent: true, opacity: 0.0, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }),
    debris: makeStandard({ color: 0x8b8478, roughness: 0.92 }),
  };

  const loader = new THREE.TextureLoader();
  function applyTileMaps(url, targets) {
    loader.load(url, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = 8;
      const maps = mapsFromImage(tex.image);
      targets.forEach((mat) => {
        mat.map = tex;
        mat.normalMap = maps.normalMap;
        mat.normalScale = new THREE.Vector2(0.85, 0.85);
        mat.bumpMap = maps.bumpMap;
        mat.bumpScale = 0.06;
        mat.roughnessMap = maps.roughnessMap;
        mat.needsUpdate = true;
      });
    });
  }
  applyTileMaps('/tiles/wall.png', [mats.wallSide, mats.stone, mats.wallTrim]);
  applyTileMaps('/tiles/floor.png', [mats.floor, mats.debris]);

  const geos = {
    wall: new THREE.BoxGeometry(TILE * 0.98, WALL_HEIGHT, TILE * 0.98),
    trim: new THREE.BoxGeometry(TILE * 1.04, 0.1, TILE * 1.04),
    plinth: new THREE.BoxGeometry(TILE * 1.06, 0.16, TILE * 1.06),
    wainscot: new THREE.BoxGeometry(TILE * 1.02, 0.28, TILE * 1.02),
    floor: new THREE.BoxGeometry(TILE, 0.08, TILE),
    crack: new THREE.BoxGeometry(0.42, 0.015, 0.06),
    pebble: new THREE.SphereGeometry(0.045, 7, 6),
  };

  const wallMaterials = [
    mats.wallSide, mats.wallSide, mats.wallTop, mats.floor, mats.wallSide, mats.wallSide,
  ];

  let tiles = [];
  let monsters = {};
  let chests = {};
  let sconces = [];
  let snapshot = null;
  let realtime = null;
  let active = false;
  let yaw = 0;
  let walkPhase = 0;
  let lastStride = 0;

  const knight = buildKnight(mats);
  actorRoot.add(knight.root);

  const slashArc = new THREE.Mesh(
    new THREE.RingGeometry(0.28, 1.18, 28, 1, -0.35, Math.PI * 1.35),
    mats.slash,
  );
  slashArc.rotation.x = -Math.PI / 2.15;
  slashArc.visible = false;
  actorRoot.add(slashArc);

  const embers = makeParticleSystem(56, 0xffb15a, 0.045);
  const sparkles = makeParticleSystem(40, 0xffe08a, 0.05);
  const sparks = makeParticleSystem(48, 0xfff1b0, 0.055);
  const sconceEmbers = makeParticleSystem(40, 0xff9a4a, 0.035);
  scene.add(embers.points, sparkles.points, sparks.points, sconceEmbers.points);

  const clock = new THREE.Clock();
  const anim = { slash: 0, flash: 0 };

  function isWall(x, y) {
    if (!snapshot || x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) return true;
    return snapshot.grid[y][x] === '#';
  }

  function addFloor(x, y) {
    const floor = new THREE.Mesh(geos.floor, mats.floor);
    const c = tileCenter(x, y);
    floor.position.set(c.x, -0.04, c.z);
    floor.receiveShadow = true;
    return floor;
  }

  function addDebris(x, y, group) {
    const h = hash2(x, y);
    if (h % 5 !== 0) return;
    const c = tileCenter(x, y);
    if (h % 2 === 0) {
      const pebble = new THREE.Mesh(geos.pebble, mats.debris);
      pebble.scale.set(1.1, 0.45, 0.9);
      pebble.position.set(c.x + ((h % 7) - 3) * 0.06, 0.02, c.z + ((h % 5) - 2) * 0.07);
      pebble.receiveShadow = true;
      group.add(pebble);
    } else {
      const crack = new THREE.Mesh(geos.crack, mats.debris);
      crack.position.set(c.x, 0.005, c.z);
      crack.rotation.y = (h % 12) * 0.4;
      group.add(crack);
    }
  }

  function addWall(x, y) {
    const group = new THREE.Group();
    const c = tileCenter(x, y);
    const wall = new THREE.Mesh(geos.wall, wallMaterials);
    wall.position.set(c.x, WALL_HEIGHT / 2, c.z);
    wall.castShadow = true;
    wall.receiveShadow = true;
    const trim = new THREE.Mesh(geos.trim, mats.wallTrim);
    trim.position.set(c.x, WALL_HEIGHT + 0.04, c.z);
    trim.castShadow = true;
    const plinth = new THREE.Mesh(geos.plinth, mats.wallTrim);
    plinth.position.set(c.x, 0.08, c.z);
    plinth.receiveShadow = true;
    const wainscot = new THREE.Mesh(geos.wainscot, mats.stone);
    wainscot.position.set(c.x, 0.22, c.z);
    wainscot.receiveShadow = true;
    group.add(wall, trim, plinth, wainscot);

    const openN = !isWall(x, y - 1);
    const openS = !isWall(x, y + 1);
    const openW = !isWall(x - 1, y);
    const openE = !isWall(x + 1, y);
    const corner = (openN || openS) && (openW || openE);
    if (corner) {
      const pillar = buildPillar(mats);
      pillar.position.set(
        c.x + (openE ? 0.38 : openW ? -0.38 : 0),
        0,
        c.z + (openS ? 0.38 : openN ? -0.38 : 0),
      );
      group.add(pillar);
    }

    const doorwayNS = openN && openS && !openW && !openE;
    const doorwayEW = openW && openE && !openN && !openS;
    if (doorwayNS || doorwayEW) {
      const arch = buildArch(mats);
      arch.position.set(c.x, 0, c.z);
      if (doorwayEW) arch.rotation.y = Math.PI / 2;
      group.add(arch);
    }
    return group;
  }

  function maybeSconce(x, y, group) {
    if (hash2(x, y) % 8 !== 0) return;
    const dirs = [
      { dx: 0, dy: -1, rot: Math.PI },
      { dx: 0, dy: 1, rot: 0 },
      { dx: -1, dy: 0, rot: Math.PI / 2 },
      { dx: 1, dy: 0, rot: -Math.PI / 2 },
    ];
    const wallDir = dirs.find((d) => isWall(x + d.dx, y + d.dy));
    if (!wallDir) return;
    const sconce = buildSconce(mats);
    const c = tileCenter(x, y);
    sconce.root.position.set(c.x + wallDir.dx * 0.42, 0.95, c.z + wallDir.dy * 0.42);
    sconce.root.rotation.y = wallDir.rot;
    group.add(sconce.root);
    sconces.push({ ...sconce, x, y });
  }

  function inSight(x, y, player) {
    const dx = x - player.x;
    const dy = y - player.y;
    return dx * dx + dy * dy <= SIGHT_RADIUS * SIGHT_RADIUS;
  }

  function updateHpBar(monster, hp, maxHp, show) {
    if (!monster.hpBar) return;
    monster.hpBar.root.visible = show && !monster.dead;
    const ratio = Math.max(0, Math.min(1, hp / Math.max(1, maxHp)));
    monster.hpBar.fill.scale.x = ratio;
    monster.hpBar.fill.position.x = (ratio - 1) * 0.22;
    monster.hpBar.root.quaternion.copy(camera.quaternion);
  }

  function applyFog() {
    if (!snapshot) return;
    const { fogEnabled, player, explored } = snapshot;
    for (let y = 0; y < HEIGHT; y += 1) {
      for (let x = 0; x < WIDTH; x += 1) {
        tiles[y][x].group.visible = !fogEnabled || explored.has(tileKey(x, y));
      }
    }

    if (fogEnabled) {
      ambient.intensity = 0.3;
      hemi.intensity = 0.24;
      sun.intensity = 0.08;
      rim.intensity = 0.22;
      scene.fog.density = 0.034;
    } else {
      ambient.intensity = 0.72;
      hemi.intensity = 0.55;
      sun.intensity = 0.38;
      rim.intensity = 0.3;
      scene.fog.density = 0.006;
    }

    sconces.forEach((sconce) => {
      const near = !fogEnabled || inSight(sconce.x, sconce.y, player);
      sconce.root.visible = near && (!fogEnabled || snapshot.explored.has(tileKey(sconce.x, sconce.y)));
      sconce.glow.intensity = sconce.root.visible ? 1.35 : 0;
    });

    Object.values(monsters).forEach((monster) => {
      if (monster.dead) return;
      const mx = monster.tileX;
      const my = monster.tileY;
      const visible = !fogEnabled || inSight(mx, my, player);
      monster.root.visible = visible && (!fogEnabled || snapshot.explored.has(tileKey(mx, my)));
      const info = monster.info;
      const near = Math.hypot(mx - player.x, my - player.y) <= 3.2;
      const damaged = info && info.hp < info.maxHp;
      updateHpBar(monster, info ? info.hp : 1, info ? info.maxHp || info.hp : 1, monster.root.visible && (near || damaged));
    });
  }

  function placeKnight(x, z) {
    knight.root.position.set(x, 0, z);
  }

  function clearDungeon() {
    while (dungeonRoot.children.length) dungeonRoot.remove(dungeonRoot.children[0]);
    Object.values(monsters).forEach((monster) => actorRoot.remove(monster.root));
    tiles = [];
    monsters = {};
    chests = {};
    sconces = [];
  }

  function spawnMonsterMesh(id, x, y, kind) {
    const monster = buildMonster(mats, kind);
    monster.id = id;
    monster.tileX = x;
    monster.tileY = y;
    const c = tileCenter(x, y);
    monster.root.position.set(c.x, 0, c.z);
    actorRoot.add(monster.root);
    monsters[id] = monster;
    return monster;
  }

  function loadFloor(next) {
    snapshot = next;
    realtime = null;
    clearDungeon();
    yaw = 0;
    knight.root.rotation.y = yaw;
    walkPhase = 0;

    for (let y = 0; y < HEIGHT; y += 1) {
      const row = [];
      for (let x = 0; x < WIDTH; x += 1) {
        const group = new THREE.Group();
        const symbol = next.grid[y][x];
        group.add(addFloor(x, y));
        if (symbol !== '#') addDebris(x, y, group);
        if (symbol === '#') group.add(addWall(x, y));
        if (symbol === 'E') {
          const exit = buildExit(mats);
          const c = tileCenter(x, y);
          exit.position.set(c.x, 0, c.z);
          group.add(exit);
        }
        if (symbol !== '#' && symbol !== 'E') maybeSconce(x, y, group);
        if (symbol === 'L') {
          const chest = buildChest(mats);
          const c = tileCenter(x, y);
          chest.root.position.set(c.x, 0, c.z);
          group.add(chest.root);
          chests[tileKey(x, y)] = chest;
        }
        dungeonRoot.add(group);
        row.push({ group, symbol });
      }
      tiles.push(row);
    }

    const list = next.actors || Object.entries(next.monsters || {}).map(([key, info]) => {
      const [x, y] = key.split(',').map(Number);
      return { id: key, x, z: y, kind: hash2(x, y) % 2 === 0 ? 'skeleton' : 'goblin', hp: info.hp, maxHp: info.maxHp };
    });
    list.forEach((actor) => {
      const monster = spawnMonsterMesh(actor.id, Math.round(actor.x), Math.round(actor.z), actor.kind);
      monster.info = actor;
    });

    placeKnight(next.player.x, next.player.y);
    applyFog();
    snapCamera();
  }

  function syncWorld(next) {
    snapshot = next;
    if (!tiles.length) {
      loadFloor(next);
      return;
    }

    for (let y = 0; y < HEIGHT; y += 1) {
      for (let x = 0; x < WIDTH; x += 1) {
        const key = tileKey(x, y);
        const symbol = next.grid[y][x];
        if (chests[key] && symbol !== 'L') {
          chests[key].opened = true;
          chests[key].glow.intensity = 0.1;
        }
      }
    }

    const live = new Set();
    const list = next.actors || [];
    list.forEach((actor) => {
      live.add(actor.id);
      let monster = monsters[actor.id];
      if (!monster) {
        monster = spawnMonsterMesh(actor.id, Math.round(actor.x), Math.round(actor.z), actor.kind);
      }
      monster.info = actor;
      monster.tileX = Math.round(actor.x);
      monster.tileY = Math.round(actor.z);
      if (actor.dead && !monster.dead && monster.dying <= 0) monster.dying = 0.001;
    });
    Object.values(monsters).forEach((monster) => {
      if (!live.has(monster.id) && !monster.dead && monster.dying <= 0) monster.dying = 0.001;
    });
    applyFog();
  }

  function setRealtime(state) {
    realtime = state;
  }

  function burstSparks(x, y, z) {
    for (let i = 0; i < sparks.count; i += 1) {
      sparks.positions[i * 3] = x + (Math.random() - 0.5) * 0.3;
      sparks.positions[i * 3 + 1] = y + Math.random() * 0.4;
      sparks.positions[i * 3 + 2] = z + (Math.random() - 0.5) * 0.3;
      sparks.life[i] = 0.22 + Math.random() * 0.18;
    }
    sparks.points.geometry.attributes.position.needsUpdate = true;
  }

  function playSlash() {
    anim.slash = 0.28;
    slashArc.visible = true;
  }

  function playHit(id, x, z) {
    const monster = monsters[id];
    if (monster) monster.hit = 0.28;
    anim.flash = 0.16;
    burstSparks(x, 0.7, z);
    shake(0.1);
  }

  function playLoot(x, y) {
    const c = tileCenter(x, y);
    for (let i = 0; i < sparkles.count; i += 1) {
      sparkles.positions[i * 3] = c.x + (Math.random() - 0.5) * 0.4;
      sparkles.positions[i * 3 + 1] = 0.3 + Math.random() * 0.4;
      sparkles.positions[i * 3 + 2] = c.z + (Math.random() - 0.5) * 0.4;
      sparkles.life[i] = 0.45 + Math.random() * 0.25;
    }
    sparkles.points.geometry.attributes.position.needsUpdate = true;
    const chest = chests[tileKey(x, y)];
    if (chest) chest.opened = true;
  }

  function shake(amount) {
    shakeAmt = Math.max(shakeAmt, amount);
  }

  function projectWorld(x, z, y = 1.05) {
    const v = new THREE.Vector3(x, y, z).project(camera);
    const rect = canvas.getBoundingClientRect();
    return {
      x: (v.x * 0.5 + 0.5) * rect.width,
      y: (-v.y * 0.5 + 0.5) * rect.height,
    };
  }

  function projectTile(x, y) {
    return projectWorld(x, y);
  }

  function idlePose(time) {
    const breath = Math.sin(time * 2.1) * 0.012;
    knight.hips.position.y = 0.5 + breath;
    knight.leftLeg.hip.rotation.x = lerp(knight.leftLeg.hip.rotation.x, 0, 0.14);
    knight.rightLeg.hip.rotation.x = lerp(knight.rightLeg.hip.rotation.x, 0, 0.14);
    knight.leftArm.shoulder.rotation.x = lerp(knight.leftArm.shoulder.rotation.x, 0.1, 0.14);
    if (anim.slash <= 0) {
      knight.rightArm.shoulder.rotation.x = lerp(knight.rightArm.shoulder.rotation.x, 0.08, 0.14);
    }
    knight.cape.rotation.x = 0.14 + Math.sin(time * 1.6) * 0.05;
  }

  function walkPose(phase, speed) {
    const amp = Math.min(1, speed / 3.2);
    const swing = Math.sin(phase * Math.PI * 2);
    knight.leftLeg.hip.rotation.x = swing * 0.72 * amp;
    knight.rightLeg.hip.rotation.x = -swing * 0.72 * amp;
    knight.leftLeg.shin.rotation.x = Math.max(0, -swing) * 0.55 * amp;
    knight.rightLeg.shin.rotation.x = Math.max(0, swing) * 0.55 * amp;
    knight.leftArm.shoulder.rotation.x = -swing * 0.46 * amp;
    if (anim.slash <= 0) knight.rightArm.shoulder.rotation.x = swing * 0.5 * amp;
    knight.hips.position.y = 0.5 + Math.abs(swing) * 0.04 * amp;
    knight.cape.rotation.x = 0.18 + swing * 0.16 * amp + speed * 0.03;
    knight.cape.rotation.z = Math.sin(phase * Math.PI * 2 + 0.6) * 0.08 * amp;
  }

  function updateKnight(dt, time) {
    const player = realtime && realtime.player;
    if (player) {
      placeKnight(player.x, player.z);
      yaw += angleDelta(yaw, player.yaw) * Math.min(1, dt * 12);
      knight.root.rotation.y = yaw;
      const speed = player.speed || 0;
      if (speed > 0.18) {
        walkPhase += dt * (1.6 + speed * 0.85);
        walkPose(walkPhase, speed);
        const stride = Math.floor(walkPhase * 2);
        if (stride !== lastStride) {
          lastStride = stride;
          if (realtime.onFootstep) realtime.onFootstep();
        }
      } else {
        idlePose(time);
      }
    } else if (snapshot) {
      placeKnight(snapshot.player.x, snapshot.player.y);
      idlePose(time);
    }

    if (anim.slash > 0) {
      anim.slash -= dt;
      const u = 1 - Math.max(0, anim.slash) / 0.28;
      const slash = Math.sin(Math.min(1, u) * Math.PI);
      knight.rightArm.shoulder.rotation.x = -slash * 1.95;
      knight.rightArm.shoulder.rotation.y = slash * 0.85;
      knight.rightArm.forearm.rotation.x = -slash * 0.75;
      knight.body.position.z = slash * 0.08;
      slashArc.position.copy(knight.root.position);
      slashArc.position.y = 0.7;
      slashArc.rotation.set(-Math.PI / 2.15, yaw, 0);
      mats.slash.opacity = Math.max(0.12, slash);
      if (anim.slash <= 0) {
        knight.rightArm.forearm.rotation.x = 0;
        knight.rightArm.shoulder.rotation.y = 0;
        knight.body.position.z = 0;
        slashArc.visible = false;
        mats.slash.opacity = 0;
      }
    }

    const flicker = 0.86 + Math.sin(time * 17.0) * 0.08 + Math.sin(time * 29.0) * 0.05;
    knight.glow.intensity = (snapshot && snapshot.fogEnabled ? 8.2 : 4.2) * flicker;
    knight.flame.scale.setScalar(0.9 + flicker * 0.15);
    knight.flame.position.y = 0.18 + Math.sin(time * 21) * 0.01;
    if (anim.flash > 0) {
      anim.flash -= dt;
      knight.glow.intensity += 1.8 * Math.max(0, anim.flash / 0.16);
    }
  }

  function swingLimb(limb, amount) {
    if (!limb) return;
    if (limb.rotation) limb.rotation.x = amount;
  }

  function updateMonsters(dt, time) {
    const actors = realtime && realtime.monsters ? realtime.monsters : [];
    actors.forEach((actor) => {
      const monster = monsters[actor.id];
      if (!monster || monster.dead) return;
      monster.root.position.set(actor.x, 0, actor.z);
      monster.tileX = Math.round(actor.x);
      monster.tileY = Math.round(actor.z);
      monster.info = actor;
      monster.root.rotation.y += angleDelta(monster.root.rotation.y, actor.yaw || 0) * Math.min(1, dt * 8);
      const stride = Math.sin(time * 8 + actor.x) * Math.min(1, (actor.speed || 0) / 2);
      swingLimb(monster.leftLeg, stride * 0.45);
      swingLimb(monster.rightLeg, -stride * 0.45);
      swingLimb(monster.leftArm, -stride * 0.3);
      if (actor.ai === 'telegraph') {
        swingLimb(monster.rightArm, -1.1);
        monster.body.rotation.x = -0.18;
      } else if (actor.ai === 'strike') {
        swingLimb(monster.rightArm, 0.9);
        monster.body.rotation.x = 0.2;
      } else {
        swingLimb(monster.rightArm, stride * 0.3);
        monster.body.rotation.x = 0;
      }
    });

    Object.values(monsters).forEach((monster) => {
      if (monster.dead) return;
      if (monster.dying > 0) {
        monster.dying += dt;
        const u = Math.min(1, monster.dying / 0.45);
        monster.body.rotation.x = u * 1.4;
        monster.body.position.y = -u * 0.2;
        monster.root.traverse((obj) => {
          if (obj.material && obj.material.opacity !== undefined) {
            obj.material.transparent = true;
            obj.material.opacity = 1 - u;
          }
        });
        if (u >= 1) {
          monster.dead = true;
          monster.root.visible = false;
        }
        return;
      }

      monster.body.position.y = Math.sin(time * 2.4 + monster.tileX) * 0.02;
      if (monster.hpBar && monster.hpBar.root.visible) {
        monster.hpBar.root.quaternion.copy(camera.quaternion);
      }
      if (monster.hit > 0) {
        monster.hit -= dt;
        const flash = Math.max(0, monster.hit / 0.28);
        monster.eyeL.material.emissiveIntensity = 1.8 + flash * 2;
        monster.eyeR.material.emissiveIntensity = 1.8 + flash * 2;
        monster.body.position.z = -flash * 0.14;
      } else {
        monster.body.position.z = 0;
      }
    });

    Object.values(chests).forEach((chest) => {
      if (chest.opened) {
        chest.lidPivot.rotation.x = lerp(chest.lidPivot.rotation.x, -1.15, 0.22);
        chest.glow.intensity = 0.15;
      } else {
        chest.glow.intensity = 0.55 + Math.sin(time * 3.2) * 0.16;
      }
    });

    sconces.forEach((sconce, i) => {
      const flicker = 0.85 + Math.sin(time * 15 + i) * 0.12;
      sconce.flame.scale.setScalar(flicker);
      if (sconce.root.visible) sconce.glow.intensity = 1.25 * flicker;
    });
  }

  function updateParticles(dt, time) {
    const origin = knight.torch.getWorldPosition(new THREE.Vector3());
    for (let i = 0; i < embers.count; i += 1) {
      embers.life[i] -= dt;
      if (embers.life[i] <= 0) {
        embers.life[i] = 0.4 + Math.random() * 0.5;
        embers.positions[i * 3] = origin.x + (Math.random() - 0.5) * 0.05;
        embers.positions[i * 3 + 1] = origin.y;
        embers.positions[i * 3 + 2] = origin.z + (Math.random() - 0.5) * 0.05;
      } else {
        embers.positions[i * 3 + 1] += dt * 0.35;
        embers.positions[i * 3] += Math.sin(time * 8 + i) * dt * 0.08;
      }
    }
    embers.points.geometry.attributes.position.needsUpdate = true;

    for (let i = 0; i < sparkles.count; i += 1) {
      if (sparkles.life[i] > 0) {
        sparkles.life[i] -= dt;
        sparkles.positions[i * 3 + 1] += dt * 0.55;
      } else {
        sparkles.positions[i * 3 + 1] = -10;
      }
    }
    sparkles.points.geometry.attributes.position.needsUpdate = true;

    for (let i = 0; i < sparks.count; i += 1) {
      if (sparks.life[i] > 0) {
        sparks.life[i] -= dt;
        sparks.positions[i * 3 + 1] += dt * 0.8;
        sparks.positions[i * 3] += (Math.random() - 0.5) * dt * 0.6;
      } else {
        sparks.positions[i * 3 + 1] = -10;
      }
    }
    sparks.points.geometry.attributes.position.needsUpdate = true;

    const liveSconces = sconces.filter((s) => s.root.visible);
    for (let i = 0; i < sconceEmbers.count; i += 1) {
      sconceEmbers.life[i] -= dt;
      if (sconceEmbers.life[i] <= 0 && liveSconces.length) {
        const sconce = liveSconces[i % liveSconces.length];
        const pos = sconce.flame.getWorldPosition(new THREE.Vector3());
        sconceEmbers.life[i] = 0.35 + Math.random() * 0.4;
        sconceEmbers.positions[i * 3] = pos.x;
        sconceEmbers.positions[i * 3 + 1] = pos.y;
        sconceEmbers.positions[i * 3 + 2] = pos.z;
      } else if (sconceEmbers.life[i] > 0) {
        sconceEmbers.positions[i * 3 + 1] += dt * 0.4;
      } else {
        sconceEmbers.positions[i * 3 + 1] = -10;
      }
    }
    sconceEmbers.points.geometry.attributes.position.needsUpdate = true;
  }

  function cameraOffset() {
    const mobile = viewport.clientWidth < 720;
    const distance = mobile ? 7.6 : 6.3;
    const pitch = THREE.MathUtils.degToRad(50);
    return new THREE.Vector3(0, Math.sin(pitch) * distance, Math.cos(pitch) * distance);
  }

  function snapCamera() {
    const offset = cameraOffset();
    camera.position.copy(knight.root.position).add(offset);
    cameraLook.copy(knight.root.position);
    cameraLook.y = 0.55;
    camera.lookAt(cameraLook);
  }

  function updateCamera(dt) {
    const offset = cameraOffset();
    cameraGoal.copy(knight.root.position).add(offset);
    lookGoal.copy(knight.root.position);
    lookGoal.y = 0.55;
    const damp = 1 - Math.exp(-dt * 6.2);
    camera.position.lerp(cameraGoal, damp);
    cameraLook.lerp(lookGoal, damp);
    if (shakeAmt > 0.002) {
      shakeOffset.set((Math.random() - 0.5) * shakeAmt, (Math.random() - 0.5) * shakeAmt * 0.6, (Math.random() - 0.5) * shakeAmt);
      shakeAmt *= Math.exp(-dt * 10);
    } else {
      shakeOffset.set(0, 0, 0);
      shakeAmt = 0;
    }
    camera.position.add(shakeOffset);
    camera.lookAt(cameraLook);
  }

  function resize() {
    const width = Math.max(1, viewport.clientWidth);
    const height = Math.max(1, viewport.clientHeight);
    camera.aspect = width / height;
    camera.fov = width < 720 ? 52 : 46;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }

  function tick() {
    if (!active) return;
    const dt = Math.min(0.08, clock.getDelta());
    const time = clock.elapsedTime;
    updateKnight(dt, time);
    updateMonsters(dt, time);
    updateParticles(dt, time);
    updateCamera(dt);
    renderer.render(scene, camera);
  }

  function setActive(nextActive) {
    active = Boolean(nextActive) && available;
    canvas.style.display = active ? 'block' : 'none';
    fallback.classList.add('hidden');
    if (active) {
      resize();
      clock.getDelta();
      renderer.setAnimationLoop(tick);
    } else {
      renderer.setAnimationLoop(null);
    }
  }

  function dispose() {
    renderer.setAnimationLoop(null);
    renderer.dispose();
  }

  resize();

  return {
    available: true,
    setActive,
    loadFloor,
    syncWorld,
    setRealtime,
    playSlash,
    playHit,
    playLoot,
    shake,
    projectWorld,
    projectTile,
    resize,
    dispose,
  };
}
