// Daily Dungeon 3D skin.
// Builds a stone dungeon from the same 40x20 grid that dungeon.sh prints,
// then walks an articulated knight through it with a Diablo-style follow camera.
//
// game.js owns the rules (movement, combat, fog, loot, monster AI).
// This module draws the world, interpolates actors, and plays combat juice.

import * as THREE from 'three';
import { buildKnight, buildMonster, buildChest, buildExit, buildSconce } from './models3d.js';

const WIDTH = 40;
const HEIGHT = 20;
const TILE = 1;
const WALL_HEIGHT = 1.62;
const SIGHT_RADIUS = 5;

const FACE_YAW = {
  down: 0,
  up: Math.PI,
  right: Math.PI / 2,
  left: -Math.PI / 2,
};

const DIR_VEC = {
  up: { x: 0, z: -1 },
  down: { x: 0, z: 1 },
  left: { x: -1, z: 0 },
  right: { x: 1, z: 0 },
};

function tileKey(x, y) {
  return `${x},${y}`;
}

function tileCenter(x, y) {
  return { x: (x + 0.5) * TILE, z: (y + 0.5) * TILE };
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(t) {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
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

// Turn a color tile into bump + roughness maps so torchlight catches stone grain.
function mapsFromImage(image) {
  const w = image.width;
  const h = image.height;
  const src = document.createElement('canvas');
  src.width = w;
  src.height = h;
  const sctx = src.getContext('2d');
  sctx.drawImage(image, 0, 0);
  const pixels = sctx.getImageData(0, 0, w, h);
  const bump = sctx.createImageData(w, h);
  const rough = sctx.createImageData(w, h);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const lum = pixels.data[i] * 0.3 + pixels.data[i + 1] * 0.59 + pixels.data[i + 2] * 0.11;
    bump.data[i] = bump.data[i + 1] = bump.data[i + 2] = lum;
    bump.data[i + 3] = 255;
    const r = Math.max(40, 230 - lum * 0.45);
    rough.data[i] = rough.data[i + 1] = rough.data[i + 2] = r;
    rough.data[i + 3] = 255;
  }
  const bumpCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  bumpCanvas.width = roughCanvas.width = w;
  bumpCanvas.height = roughCanvas.height = h;
  bumpCanvas.getContext('2d').putImageData(bump, 0, 0);
  roughCanvas.getContext('2d').putImageData(rough, 0, 0);
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  for (const tex of [bumpMap, roughnessMap]) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  return { bumpMap, roughnessMap };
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
      playMove() { return Promise.resolve(); },
      playBump() { return Promise.resolve(); },
      playAttack() { return Promise.resolve(); },
      playMonsterMoves() { return Promise.resolve(); },
      playLoot() {},
      shake() {},
      projectTile() { return null; },
      resize() {},
      dispose() {},
    };
  }

  fallback.classList.add('hidden');

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  // Soft contact shadows. Newer Three builds map PCFSoftShadowMap onto PCF.
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.22;
  renderer.setClearColor(0x05070b, 1);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x05070b, 0.04);

  const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 80);
  const cameraLook = new THREE.Vector3();
  const cameraGoal = new THREE.Vector3();
  const lookGoal = new THREE.Vector3();
  const shakeOffset = new THREE.Vector3();
  let shakeAmt = 0;

  const ambient = new THREE.AmbientLight(0xb7c4d6, 0.3);
  const hemi = new THREE.HemisphereLight(0xc5d4e8, 0x2a1c12, 0.26);
  const sun = new THREE.DirectionalLight(0xffe2b8, 0.2);
  sun.position.set(6, 12, 4);
  scene.add(ambient, hemi, sun);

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
    cape: makeStandard({ color: 0x1f4f9a, roughness: 0.78, metalness: 0.05 }),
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
  };

  const loader = new THREE.TextureLoader();
  function applyTileMaps(url, targets) {
    loader.load(url, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = 4;
      const maps = mapsFromImage(tex.image);
      targets.forEach((mat) => {
        mat.map = tex;
        mat.bumpMap = maps.bumpMap;
        mat.bumpScale = 0.045;
        mat.roughnessMap = maps.roughnessMap;
        mat.needsUpdate = true;
      });
    });
  }
  applyTileMaps('/tiles/wall.png', [mats.wallSide, mats.stone, mats.wallTrim]);
  applyTileMaps('/tiles/floor.png', [mats.floor]);

  const geos = {
    wall: new THREE.BoxGeometry(TILE * 0.96, WALL_HEIGHT, TILE * 0.96),
    trim: new THREE.BoxGeometry(TILE * 1.04, 0.12, TILE * 1.04),
    plinth: new THREE.BoxGeometry(TILE * 1.02, 0.1, TILE * 1.02),
    pillar: new THREE.BoxGeometry(0.22, WALL_HEIGHT + 0.12, 0.22),
    floor: new THREE.BoxGeometry(TILE, 0.08, TILE),
    chest: new THREE.BoxGeometry(0.46, 0.28, 0.32),
    chestLid: new THREE.BoxGeometry(0.48, 0.08, 0.34),
    band: new THREE.BoxGeometry(0.5, 0.05, 0.06),
    step: new THREE.BoxGeometry(0.72, 0.1, 0.18),
    frame: new THREE.BoxGeometry(0.12, 0.72, 0.12),
  };

  const wallMaterials = [
    mats.wallSide, mats.wallSide, mats.wallTop, mats.floor, mats.wallSide, mats.wallSide,
  ];

  let tiles = [];
  let monsters = {};
  let chests = {};
  let sconces = [];
  let snapshot = null;
  let active = false;
  let facing = 'down';
  let yaw = FACE_YAW.down;

  const knight = buildKnight(mats);
  actorRoot.add(knight.root);

  const slashArc = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.78, 22, 1, -0.2, Math.PI * 1.15), mats.slash);
  slashArc.visible = false;
  actorRoot.add(slashArc);

  const embers = makeParticleSystem(48, 0xffb15a, 0.045);
  const sparkles = makeParticleSystem(36, 0xffe08a, 0.05);
  scene.add(embers.points, sparkles.points);

  const clock = new THREE.Clock();
  const anim = { move: null, bump: null, attack: null, monsterMoves: null, flash: 0 };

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
    trim.receiveShadow = true;
    const plinth = new THREE.Mesh(geos.plinth, mats.wallTrim);
    plinth.position.set(c.x, 0.05, c.z);
    plinth.receiveShadow = true;
    group.add(wall, trim, plinth);

    const openN = !isWall(x, y - 1);
    const openS = !isWall(x, y + 1);
    const openW = !isWall(x - 1, y);
    const openE = !isWall(x + 1, y);
    const corner = (openN || openS) && (openW || openE);
    if (corner) {
      const pillar = new THREE.Mesh(geos.pillar, mats.wallTrim);
      pillar.position.set(c.x + (openE ? 0.4 : openW ? -0.4 : 0), (WALL_HEIGHT + 0.12) / 2, c.z + (openS ? 0.4 : openN ? -0.4 : 0));
      pillar.castShadow = true;
      group.add(pillar);
    }
    return group;
  }

  function maybeSconce(x, y, group) {
    if (hash2(x, y) % 9 !== 0) return;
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
      ambient.intensity = 0.26;
      hemi.intensity = 0.18;
      sun.intensity = 0.07;
      scene.fog.density = 0.036;
    } else {
      ambient.intensity = 0.7;
      hemi.intensity = 0.52;
      sun.intensity = 0.4;
      scene.fog.density = 0.006;
    }

    // Keep only nearby sconce lights alive so the torch stays the hero light.
    sconces.forEach((sconce) => {
      const near = !fogEnabled || inSight(sconce.x, sconce.y, player);
      sconce.root.visible = near && (!fogEnabled || snapshot.explored.has(tileKey(sconce.x, sconce.y)));
      sconce.glow.intensity = sconce.root.visible ? 1.35 : 0;
    });

    Object.entries(monsters).forEach(([key, monster]) => {
      if (monster.dead) return;
      const [mx, my] = key.split(',').map(Number);
      const visible = !fogEnabled || inSight(mx, my, player);
      monster.root.visible = visible && (!fogEnabled || snapshot.explored.has(key));
      const info = snapshot.monsters[key];
      const near = Math.abs(mx - player.x) + Math.abs(my - player.y) <= 3;
      const damaged = info && info.hp < info.maxHp;
      const adjacent = Math.abs(mx - player.x) + Math.abs(my - player.y) <= 1;
      updateHpBar(monster, info ? info.hp : 1, info ? info.maxHp || info.hp : 1, monster.root.visible && (near || damaged || adjacent));
    });
  }

  function placeKnight(x, y) {
    const c = tileCenter(x, y);
    knight.root.position.set(c.x, 0, c.z);
  }

  function clearDungeon() {
    while (dungeonRoot.children.length) dungeonRoot.remove(dungeonRoot.children[0]);
    Object.values(monsters).forEach((monster) => actorRoot.remove(monster.root));
    tiles = [];
    monsters = {};
    chests = {};
    sconces = [];
  }

  function loadFloor(next) {
    snapshot = next;
    clearDungeon();
    facing = 'down';
    yaw = FACE_YAW.down;
    knight.root.rotation.y = yaw;

    for (let y = 0; y < HEIGHT; y += 1) {
      const row = [];
      for (let x = 0; x < WIDTH; x += 1) {
        const group = new THREE.Group();
        const symbol = next.grid[y][x];
        group.add(addFloor(x, y));
        if (symbol === '#') group.add(addWall(x, y));
        if (symbol === 'E') group.add(buildExit(mats, geos));
        if (symbol !== '#' && symbol !== 'E') maybeSconce(x, y, group);
        if (symbol === 'L') {
          const chest = buildChest(mats, geos);
          const c = tileCenter(x, y);
          chest.root.position.set(c.x, 0, c.z);
          group.add(chest.root);
          chests[tileKey(x, y)] = chest;
        }
        if (symbol === 'M') {
          const kind = hash2(x, y) % 2 === 0 ? 'skeleton' : 'goblin';
          const monster = buildMonster(mats, kind);
          const c = tileCenter(x, y);
          monster.root.position.set(c.x, 0, c.z);
          actorRoot.add(monster.root);
          monsters[tileKey(x, y)] = monster;
        }
        dungeonRoot.add(group);
        row.push({ group, symbol });
      }
      tiles.push(row);
    }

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
        if (monsters[key] && symbol !== 'M' && !monsters[key].dead && !monsters[key].movedAway) {
          monsters[key].dying = 0.001;
        }
      }
    }

    // Re-key monsters that chased onto a new tile.
    const nextMonsters = {};
    Object.entries(next.monsters).forEach(([key, info]) => {
      const [x, y] = key.split(',').map(Number);
      let monster = monsters[key];
      if (!monster) {
        monster = Object.values(monsters).find((item) => item.pendingKey === key);
      }
      if (!monster) {
        const kind = hash2(x, y) % 2 === 0 ? 'skeleton' : 'goblin';
        monster = buildMonster(mats, kind);
        actorRoot.add(monster.root);
        const c = tileCenter(x, y);
        monster.root.position.set(c.x, 0, c.z);
      }
      monster.maxHp = info.maxHp;
      nextMonsters[key] = monster;
    });
    Object.values(monsters).forEach((monster) => {
      if (!Object.values(nextMonsters).includes(monster) && !monster.dead && monster.dying <= 0) {
        monster.dying = 0.001;
      }
    });
    monsters = { ...monsters, ...nextMonsters };
    applyFog();
  }

  function playMove(from, to, dirName) {
    facing = dirName;
    return new Promise((resolve) => {
      anim.move = { from, to, dirName, start: performance.now(), duration: 0.26, resolve };
    });
  }

  function playBump(dirName) {
    facing = dirName;
    return new Promise((resolve) => {
      anim.bump = { dirName, start: performance.now(), duration: 0.18, resolve };
    });
  }

  function playAttack(dirName, x, y, { killed }) {
    facing = dirName;
    const monster = monsters[tileKey(x, y)];
    if (monster) {
      monster.hit = 0.28;
      monster.lunge = 0.22;
      if (killed) monster.dying = 0.001;
    }
    anim.flash = 0.18;
    shake(0.08);
    slashArc.visible = true;
    return new Promise((resolve) => {
      anim.attack = { dirName, x, y, start: performance.now(), duration: 0.28, resolve };
    });
  }

  function playMonsterMoves(moves) {
    if (!moves.length) return Promise.resolve();
    moves.forEach((move) => {
      const monster = monsters[tileKey(move.from.x, move.from.y)];
      if (!monster) return;
      monster.pendingKey = tileKey(move.to.x, move.to.y);
      monster.movedAway = true;
      monsters[tileKey(move.to.x, move.to.y)] = monster;
    });
    return new Promise((resolve) => {
      anim.monsterMoves = { moves, start: performance.now(), duration: 0.22, resolve };
    });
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
  }

  function shake(amount) {
    shakeAmt = Math.max(shakeAmt, amount);
  }

  function projectTile(x, y) {
    const c = tileCenter(x, y);
    const v = new THREE.Vector3(c.x, 1.05, c.z).project(camera);
    const rect = canvas.getBoundingClientRect();
    return {
      x: (v.x * 0.5 + 0.5) * rect.width,
      y: (-v.y * 0.5 + 0.5) * rect.height,
    };
  }

  function idlePose(time) {
    const breath = Math.sin(time * 2.1) * 0.012;
    knight.hips.position.y = 0.46 + breath;
    knight.leftLeg.hip.rotation.x = lerp(knight.leftLeg.hip.rotation.x, 0, 0.14);
    knight.rightLeg.hip.rotation.x = lerp(knight.rightLeg.hip.rotation.x, 0, 0.14);
    knight.leftArm.shoulder.rotation.x = lerp(knight.leftArm.shoulder.rotation.x, 0.1, 0.14);
    if (!anim.attack) {
      knight.rightArm.shoulder.rotation.x = lerp(knight.rightArm.shoulder.rotation.x, 0.08, 0.14);
    }
    knight.cape.rotation.x = 0.14 + Math.sin(time * 1.6) * 0.05;
  }

  function walkPose(phase) {
    const swing = Math.sin(phase * Math.PI * 2);
    knight.leftLeg.hip.rotation.x = swing * 0.68;
    knight.rightLeg.hip.rotation.x = -swing * 0.68;
    knight.leftLeg.shin.rotation.x = Math.max(0, -swing) * 0.5;
    knight.rightLeg.shin.rotation.x = Math.max(0, swing) * 0.5;
    knight.leftArm.shoulder.rotation.x = -swing * 0.42;
    if (!anim.attack) knight.rightArm.shoulder.rotation.x = swing * 0.48;
    knight.hips.position.y = 0.46 + Math.abs(swing) * 0.038;
    knight.cape.rotation.x = 0.2 + swing * 0.12;
  }

  function updateKnight(dt, time) {
    const targetYaw = FACE_YAW[facing] ?? yaw;
    yaw += angleDelta(yaw, targetYaw) * Math.min(1, dt * 12);
    knight.root.rotation.y = yaw;

    if (anim.move) {
      const elapsed = (performance.now() - anim.move.start) / 1000;
      const u = smoothstep(elapsed / anim.move.duration);
      const a = tileCenter(anim.move.from.x, anim.move.from.y);
      const b = tileCenter(anim.move.to.x, anim.move.to.y);
      knight.root.position.x = lerp(a.x, b.x, u);
      knight.root.position.z = lerp(a.z, b.z, u);
      walkPose((elapsed / anim.move.duration) % 1);
      if (elapsed >= anim.move.duration) {
        placeKnight(anim.move.to.x, anim.move.to.y);
        const done = anim.move.resolve;
        anim.move = null;
        done();
      }
    } else if (anim.bump) {
      const elapsed = (performance.now() - anim.bump.start) / 1000;
      const u = elapsed / anim.bump.duration;
      const dir = DIR_VEC[anim.bump.dirName];
      const recoil = Math.sin(Math.min(1, u) * Math.PI) * 0.12;
      const home = snapshot ? tileCenter(snapshot.player.x, snapshot.player.y) : knight.root.position;
      knight.root.position.x = home.x + dir.x * recoil;
      knight.root.position.z = home.z + dir.z * recoil;
      idlePose(time);
      if (elapsed >= anim.bump.duration) {
        if (snapshot) placeKnight(snapshot.player.x, snapshot.player.y);
        const done = anim.bump.resolve;
        anim.bump = null;
        done();
      }
    } else {
      idlePose(time);
    }

    if (anim.attack) {
      const elapsed = (performance.now() - anim.attack.start) / 1000;
      const u = elapsed / anim.attack.duration;
      const slash = Math.sin(Math.min(1, u) * Math.PI);
      knight.rightArm.shoulder.rotation.x = -slash * 1.85;
      knight.rightArm.forearm.rotation.x = -slash * 0.7;
      knight.body.position.z = slash * 0.08;
      slashArc.position.copy(knight.root.position);
      slashArc.position.y = 0.72;
      slashArc.rotation.set(-Math.PI / 2.4, yaw, 0);
      mats.slash.opacity = Math.max(0.15, slash);
      if (elapsed >= anim.attack.duration) {
        knight.rightArm.forearm.rotation.x = 0;
        knight.body.position.z = 0;
        slashArc.visible = false;
        mats.slash.opacity = 0;
        const done = anim.attack.resolve;
        anim.attack = null;
        done();
      }
    }

    const flicker = 0.86 + Math.sin(time * 17.0) * 0.08 + Math.sin(time * 29.0) * 0.05;
    knight.glow.intensity = (snapshot && snapshot.fogEnabled ? 8.5 : 4.2) * flicker;
    knight.flame.scale.setScalar(0.9 + flicker * 0.15);
    knight.flame.position.y = 0.18 + Math.sin(time * 21) * 0.01;
    if (anim.flash > 0) {
      anim.flash -= dt;
      knight.glow.intensity += 1.8 * Math.max(0, anim.flash / 0.18);
    }
  }

  function updateMonsters(dt, time) {
    if (!snapshot) return;

    if (anim.monsterMoves) {
      const elapsed = (performance.now() - anim.monsterMoves.start) / 1000;
      const u = smoothstep(elapsed / anim.monsterMoves.duration);
      anim.monsterMoves.moves.forEach((move) => {
        const monster = monsters[tileKey(move.to.x, move.to.y)];
        if (!monster) return;
        const a = tileCenter(move.from.x, move.from.y);
        const b = tileCenter(move.to.x, move.to.y);
        monster.root.position.x = lerp(a.x, b.x, u);
        monster.root.position.z = lerp(a.z, b.z, u);
      });
      if (elapsed >= anim.monsterMoves.duration) {
        anim.monsterMoves.moves.forEach((move) => {
          const fromKey = tileKey(move.from.x, move.from.y);
          const toKey = tileKey(move.to.x, move.to.y);
          const monster = monsters[toKey];
          if (monster) {
            const c = tileCenter(move.to.x, move.to.y);
            monster.root.position.set(c.x, 0, c.z);
            monster.movedAway = false;
            monster.pendingKey = null;
          }
          if (fromKey !== toKey) delete monsters[fromKey];
        });
        const done = anim.monsterMoves.resolve;
        anim.monsterMoves = null;
        done();
      }
    }

    Object.entries(monsters).forEach(([key, monster]) => {
      if (monster.dead) return;
      const [mx, my] = key.split(',').map(Number);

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

      monster.body.position.y = Math.sin(time * 2.4 + mx) * 0.02;
      monster.body.rotation.z = Math.sin(time * 1.7 + my) * 0.04;
      if (monster.leftArm.rotation) {
        monster.leftArm.rotation.x = Math.sin(time * 2.2) * 0.1;
        monster.rightArm.rotation.x = -Math.sin(time * 2.2) * 0.1;
      }
      if (monster.hpBar && monster.hpBar.root.visible) {
        monster.hpBar.root.quaternion.copy(camera.quaternion);
      }

      const dx = snapshot.player.x - mx;
      const dy = snapshot.player.y - my;
      if (dx * dx + dy * dy <= 25) {
        const target = Math.atan2(dx, dy);
        monster.root.rotation.y += angleDelta(monster.root.rotation.y, target) * Math.min(1, dt * 5);
      }

      if (monster.hit > 0) {
        monster.hit -= dt;
        const flash = Math.max(0, monster.hit / 0.28);
        monster.eyeL.material.emissiveIntensity = 1.8 + flash * 2;
        monster.eyeR.material.emissiveIntensity = 1.8 + flash * 2;
        monster.body.position.z = -flash * 0.14;
      } else if (monster.lunge > 0) {
        monster.lunge -= dt;
        monster.body.position.z = Math.sin((1 - monster.lunge / 0.22) * Math.PI) * 0.16;
      } else {
        monster.body.position.z = 0;
      }
    });

    Object.values(chests).forEach((chest) => {
      if (chest.opened) {
        chest.lidPivot.rotation.x = lerp(chest.lidPivot.rotation.x, -1.1, 0.28);
        chest.root.scale.setScalar(lerp(chest.root.scale.x, 0.001, 0.18));
        if (chest.root.scale.x < 0.08) chest.root.visible = false;
      } else {
        chest.glow.intensity = 0.5 + Math.sin(time * 3.2) * 0.14;
      }
    });

    sconces.forEach((sconce, i) => {
      const flicker = 0.85 + Math.sin(time * 15 + i) * 0.12;
      sconce.flame.scale.setScalar(flicker);
      if (sconce.root.visible) sconce.glow.intensity = 1.2 * flicker;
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

    // Soft idle sparkle above unopened chests and the exit.
    Object.values(chests).forEach((chest, idx) => {
      if (chest.opened || !chest.root.visible) return;
      chest.glow.intensity = 0.45 + Math.sin(time * 3 + idx) * 0.12;
    });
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
    playMove,
    playBump,
    playAttack,
    playMonsterMoves,
    playLoot,
    shake,
    projectTile,
    resize,
    dispose,
  };
}
