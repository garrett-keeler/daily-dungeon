// Daily Dungeon 3D skin.
// Builds a stone dungeon from the same 40x20 grid that dungeon.sh prints,
// then walks an articulated knight through it with a Diablo-style follow camera.
//
// game.js owns the rules (movement, combat, fog, loot). This module only draws
// and animates. Call createDungeon3D() once, then loadFloor / playMove / etc.

import * as THREE from 'three';

const WIDTH = 40;
const HEIGHT = 20;
const TILE = 1;
const WALL_HEIGHT = 1.55;
const SIGHT_RADIUS = 5;

// Grid y grows downward on the 2D map. In 3D that becomes +Z, so "up" is -Z.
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

// Shortest signed turn from `from` to `to`, in radians.
function angleDelta(from, to) {
  let delta = to - from;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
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
      resize() {},
      dispose() {},
    };
  }

  fallback.classList.add('hidden');

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;
  renderer.setClearColor(0x05070b, 1);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x05070b, 0.045);

  const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 80);
  const cameraLook = new THREE.Vector3();
  const cameraGoal = new THREE.Vector3();
  const lookGoal = new THREE.Vector3();

  // Soft fill so Fog: Off still reads as a dungeon, not a black void.
  const ambient = new THREE.AmbientLight(0xb7c4d6, 0.32);
  const hemi = new THREE.HemisphereLight(0xc5d4e8, 0x2a1c12, 0.28);
  const sun = new THREE.DirectionalLight(0xffe2b8, 0.22);
  sun.position.set(6, 12, 4);
  scene.add(ambient, hemi, sun);

  const dungeonRoot = new THREE.Group();
  scene.add(dungeonRoot);

  const loader = new THREE.TextureLoader();
  const wallTex = loader.load('/tiles/wall.png');
  const floorTex = loader.load('/tiles/floor.png');
  for (const tex of [wallTex, floorTex]) {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
  }

  const geos = {
    wall: new THREE.BoxGeometry(TILE, WALL_HEIGHT, TILE),
    floor: new THREE.BoxGeometry(TILE, 0.08, TILE),
    chest: new THREE.BoxGeometry(0.46, 0.28, 0.32),
    chestLid: new THREE.BoxGeometry(0.48, 0.08, 0.34),
    band: new THREE.BoxGeometry(0.5, 0.05, 0.06),
    step: new THREE.BoxGeometry(0.72, 0.1, 0.18),
    frame: new THREE.BoxGeometry(0.12, 0.7, 0.12),
  };

  const mats = {
    wallSide: makeStandard({ map: wallTex, color: 0xf0ebe3 }),
    wallTop: makeStandard({ color: 0x5a564e, roughness: 0.95 }),
    floor: makeStandard({ map: floorTex, color: 0xf2ece2 }),
    wood: makeStandard({ color: 0x6b3e1f, roughness: 0.7 }),
    iron: makeStandard({ color: 0x8a9098, metalness: 0.7, roughness: 0.35 }),
    gold: makeStandard({
      color: 0xffd166,
      emissive: 0xffb000,
      emissiveIntensity: 0.55,
      metalness: 0.6,
      roughness: 0.3,
    }),
    stone: makeStandard({ map: wallTex, color: 0x9aa0a8 }),
    portal: makeStandard({
      color: 0xffe08a,
      emissive: 0xffc14a,
      emissiveIntensity: 1.4,
    }),
    armor: makeStandard({ color: 0xb7c0c8, metalness: 0.72, roughness: 0.32 }),
    armorDark: makeStandard({ color: 0x6d7680, metalness: 0.65, roughness: 0.38 }),
    cape: makeStandard({ color: 0x1f4f9a, roughness: 0.78, metalness: 0.05 }),
    visor: makeStandard({ color: 0x1a1e24, metalness: 0.4, roughness: 0.4 }),
    bone: makeStandard({
      color: 0xf0e6d2,
      roughness: 0.62,
      emissive: 0x6a5840,
      emissiveIntensity: 0.55,
    }),
    rag: makeStandard({ color: 0x4a302c, roughness: 0.85 }),
    blade: makeStandard({ color: 0xc5ced6, metalness: 0.8, roughness: 0.25 }),
    eye: makeStandard({
      color: 0xff2a2a,
      emissive: 0xff1a1a,
      emissiveIntensity: 1.6,
    }),
    flame: new THREE.MeshBasicMaterial({ color: 0xffb347 }),
    flameCore: new THREE.MeshBasicMaterial({ color: 0xfff1c2 }),
  };

  const wallMaterials = [
    mats.wallSide, mats.wallSide, mats.wallTop, mats.floor, mats.wallSide, mats.wallSide,
  ];

  // Live scene objects, rebuilt on every floor load.
  let tiles = [];
  let monsters = {};
  let chests = {};
  let snapshot = null;
  let active = false;
  let facing = 'down';
  let yaw = FACE_YAW.down;

  const knight = buildKnight();
  scene.add(knight.root);

  const clock = new THREE.Clock();
  const anim = {
    move: null,
    bump: null,
    attack: null,
    flash: 0,
  };

  function buildKnight() {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    root.scale.setScalar(1.18);

    const hips = new THREE.Group();
    hips.position.y = 0.42;
    body.add(hips);

    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.18), mats.armorDark);
    pelvis.castShadow = true;
    hips.add(pelvis);

    function makeLeg(side) {
      const hip = new THREE.Group();
      hip.position.set(side * 0.08, -0.04, 0);
      const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.22, 0.1), mats.armor);
      thigh.position.y = -0.12;
      thigh.castShadow = true;
      const shin = new THREE.Group();
      shin.position.y = -0.24;
      const shinMesh = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.2, 0.09), mats.armorDark);
      shinMesh.position.y = -0.1;
      shinMesh.castShadow = true;
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, 0.16), mats.armorDark);
      boot.position.set(0, -0.22, 0.03);
      boot.castShadow = true;
      shin.add(shinMesh, boot);
      hip.add(thigh, shin);
      hips.add(hip);
      return { hip, shin };
    }

    function makeArm(side) {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.2, 0.28, 0);
      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.2, 0.09), mats.armor);
      upper.position.y = -0.1;
      upper.castShadow = true;
      const forearm = new THREE.Group();
      forearm.position.y = -0.2;
      const forearmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.08), mats.armorDark);
      forearmMesh.position.y = -0.09;
      forearmMesh.castShadow = true;
      forearm.add(forearmMesh);
      shoulder.add(upper, forearm);
      hips.add(shoulder);
      return { shoulder, forearm };
    }

    const leftLeg = makeLeg(-1);
    const rightLeg = makeLeg(1);
    const leftArm = makeArm(-1);
    const rightArm = makeArm(1);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.2), mats.armor);
    torso.position.y = 0.2;
    torso.castShadow = true;
    hips.add(torso);

    const cape = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.42, 0.04), mats.cape);
    cape.position.set(0, 0.08, -0.13);
    cape.castShadow = true;
    hips.add(cape);

    const helmet = new THREE.Group();
    helmet.position.y = 0.46;
    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.22), mats.armor);
    skull.castShadow = true;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 0.04), mats.visor);
    visor.position.set(0, 0.01, 0.11);
    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.08, 0.16), mats.armorDark);
    crest.position.y = 0.12;
    helmet.add(skull, visor, crest);
    hips.add(helmet);

    // Steel sword in the right hand.
    const sword = new THREE.Group();
    const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.12, 0.04), mats.iron);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.04), mats.iron);
    guard.position.y = 0.06;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.42, 0.02), mats.blade);
    blade.position.y = 0.28;
    blade.castShadow = true;
    sword.add(hilt, guard, blade);
    sword.position.set(0, -0.2, 0.04);
    sword.rotation.x = 0.2;
    rightArm.forearm.add(sword);

    // Warm torch in the left hand. The PointLight rides with the knight.
    const torch = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.28, 6), mats.wood);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.14, 7), mats.flame);
    flame.position.y = 0.2;
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), mats.flameCore);
    core.position.y = 0.16;
    const glow = new THREE.PointLight(0xffc078, 8.5, 11, 1.35);
    glow.position.y = 0.22;
    glow.castShadow = true;
    glow.shadow.mapSize.set(1024, 1024);
    glow.shadow.camera.near = 0.2;
    glow.shadow.camera.far = 10;
    torch.add(handle, flame, core, glow);
    torch.position.set(0, -0.16, 0.05);
    leftArm.forearm.add(torch);

    return {
      root,
      body,
      hips,
      leftLeg,
      rightLeg,
      leftArm,
      rightArm,
      cape,
      torch,
      flame,
      glow,
    };
  }

  function buildMonster() {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);

    // Per-monster materials so a hit flash or death fade cannot leak onto others.
    const bone = mats.bone.clone();
    const rag = mats.rag.clone();
    const bladeMat = mats.blade.clone();
    const eyeMatL = mats.eye.clone();
    const eyeMatR = mats.eye.clone();

    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.1, 0.14), rag);
    pelvis.position.y = 0.38;
    pelvis.castShadow = true;
    pelvis.receiveShadow = false;
    body.add(pelvis);

    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.08), bone);
    spine.position.y = 0.56;
    body.add(spine);

    const ribs = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.2, 0.14), bone);
    ribs.position.y = 0.58;
    ribs.castShadow = true;
    ribs.receiveShadow = false;
    body.add(ribs);

    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.18), bone);
    skull.position.y = 0.8;
    skull.castShadow = true;
    skull.receiveShadow = false;
    body.add(skull);

    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), eyeMatL);
    const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), eyeMatR);
    eyeL.position.set(-0.045, 0.81, 0.09);
    eyeR.position.set(0.045, 0.81, 0.09);
    body.add(eyeL, eyeR);

    function limb(x, y, h) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.06, h, 0.06), bone);
      mesh.position.set(x, y, 0);
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      body.add(mesh);
      return mesh;
    }

    const leftLeg = limb(-0.07, 0.2, 0.32);
    const rightLeg = limb(0.07, 0.2, 0.32);
    const leftArm = limb(-0.18, 0.55, 0.28);
    const rightArm = limb(0.18, 0.55, 0.28);

    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.34, 0.02), bladeMat);
    blade.position.set(0.2, 0.38, 0.08);
    blade.rotation.z = -0.4;
    body.add(blade);

    const eyeGlow = new THREE.PointLight(0xff3030, 1.1, 2.4, 2);
    eyeGlow.position.set(0, 0.82, 0.12);
    body.add(eyeGlow);
    root.scale.setScalar(1.15);

    return {
      root,
      body,
      leftLeg,
      rightLeg,
      leftArm,
      rightArm,
      eyeL,
      eyeR,
      hit: 0,
      dying: 0,
      dead: false,
    };
  }

  function buildChest() {
    const root = new THREE.Group();
    const base = new THREE.Mesh(geos.chest, mats.wood);
    base.position.y = 0.18;
    base.castShadow = true;
    base.receiveShadow = true;
    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, 0.32, -0.16);
    const lid = new THREE.Mesh(geos.chestLid, mats.wood);
    lid.position.set(0, 0.04, 0.16);
    lid.castShadow = true;
    lidPivot.add(lid);
    const bandA = new THREE.Mesh(geos.band, mats.iron);
    bandA.position.set(0, 0.18, 0.14);
    const bandB = bandA.clone();
    bandB.position.z = -0.14;
    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.04), mats.gold);
    lock.position.set(0, 0.22, 0.18);
    const glow = new THREE.PointLight(0xffc14a, 0.55, 2.2, 2);
    glow.position.y = 0.4;
    root.add(base, lidPivot, bandA, bandB, lock, glow);
    return { root, lidPivot, glow, opened: false };
  }

  function buildExit() {
    const root = new THREE.Group();
    for (let i = 0; i < 4; i += 1) {
      const step = new THREE.Mesh(geos.step, mats.stone);
      step.position.set(0, -0.02 - i * 0.08, 0.22 - i * 0.16);
      step.receiveShadow = true;
      step.castShadow = true;
      root.add(step);
    }
    const left = new THREE.Mesh(geos.frame, mats.stone);
    const right = left.clone();
    left.position.set(-0.4, 0.32, 0.28);
    right.position.set(0.4, 0.32, 0.28);
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.12, 0.14), mats.stone);
    lintel.position.set(0, 0.68, 0.28);
    const portal = new THREE.Mesh(new THREE.CircleGeometry(0.22, 16), mats.portal);
    portal.rotation.x = -Math.PI / 2;
    portal.position.set(0, -0.28, -0.18);
    const glow = new THREE.PointLight(0xffd27a, 1.1, 3.4, 2);
    glow.position.set(0, 0.1, -0.1);
    root.add(left, right, lintel, portal, glow);
    return root;
  }

  function clearDungeon() {
    while (dungeonRoot.children.length) {
      dungeonRoot.remove(dungeonRoot.children[0]);
    }
    tiles = [];
    monsters = {};
    chests = {};
  }

  function addFloor(x, y) {
    const floor = new THREE.Mesh(geos.floor, mats.floor);
    const c = tileCenter(x, y);
    floor.position.set(c.x, -0.04, c.z);
    floor.receiveShadow = true;
    return floor;
  }

  function addWall(x, y) {
    const wall = new THREE.Mesh(geos.wall, wallMaterials);
    const c = tileCenter(x, y);
    wall.position.set(c.x, WALL_HEIGHT / 2, c.z);
    wall.castShadow = true;
    wall.receiveShadow = true;
    return wall;
  }

  function inSight(x, y, player) {
    const dx = x - player.x;
    const dy = y - player.y;
    return dx * dx + dy * dy <= SIGHT_RADIUS * SIGHT_RADIUS;
  }

  function applyFog() {
    if (!snapshot) return;
    const { fogEnabled, player, explored } = snapshot;
    for (let y = 0; y < HEIGHT; y += 1) {
      for (let x = 0; x < WIDTH; x += 1) {
        const tile = tiles[y][x];
        if (!fogEnabled) {
          tile.group.visible = true;
          continue;
        }
        const exploredTile = explored.has(tileKey(x, y));
        tile.group.visible = exploredTile;
      }
    }

    // Fog on: the torch is the main light, explored rooms stay dim.
    // Fog off: lift the fill lights so the whole 3D map is softly visible.
    if (fogEnabled) {
      ambient.intensity = 0.28;
      hemi.intensity = 0.2;
      sun.intensity = 0.08;
      scene.fog.density = 0.038;
      knight.glow.intensity = 8.5;
      knight.glow.distance = 11;
    } else {
      ambient.intensity = 0.72;
      hemi.intensity = 0.55;
      sun.intensity = 0.42;
      scene.fog.density = 0.006;
      knight.glow.intensity = 4.2;
      knight.glow.distance = 9;
    }

    // Nearby monsters turn toward the knight when they can see each other.
    Object.entries(monsters).forEach(([key, monster]) => {
      if (monster.dead) return;
      const [mx, my] = key.split(',').map(Number);
      const visible = !fogEnabled || inSight(mx, my, player);
      monster.root.visible = visible && (!fogEnabled || snapshot.explored.has(key));
    });
  }

  function placeKnight(x, y) {
    const c = tileCenter(x, y);
    knight.root.position.set(c.x, 0, c.z);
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
        if (symbol === '#') {
          group.add(addWall(x, y));
        }
        if (symbol === 'E') {
          group.add(buildExit());
        }
        if (symbol === 'L') {
          const chest = buildChest();
          const c = tileCenter(x, y);
          chest.root.position.set(c.x, 0, c.z);
          group.add(chest.root);
          chests[tileKey(x, y)] = chest;
        }
        if (symbol === 'M') {
          const monster = buildMonster();
          const c = tileCenter(x, y);
          monster.root.position.set(c.x, 0, c.z);
          group.add(monster.root);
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

    // Remove loot / monsters that the rules just cleared, and open collected chests.
    for (let y = 0; y < HEIGHT; y += 1) {
      for (let x = 0; x < WIDTH; x += 1) {
        const key = tileKey(x, y);
        const symbol = next.grid[y][x];
        if (chests[key] && symbol !== 'L') {
          chests[key].opened = true;
          chests[key].glow.intensity = 0.1;
        }
        if (monsters[key] && symbol !== 'M' && !monsters[key].dead) {
          monsters[key].dying = 0.001;
        }
      }
    }

    applyFog();
  }

  function playMove(from, to, dirName) {
    facing = dirName;
    return new Promise((resolve) => {
      anim.move = {
        from,
        to,
        dirName,
        start: performance.now(),
        duration: 0.32,
        resolve,
      };
    });
  }

  function playBump(dirName) {
    facing = dirName;
    return new Promise((resolve) => {
      anim.bump = { dirName, start: performance.now(), duration: 0.2, resolve };
    });
  }

  function playAttack(dirName, x, y, { killed }) {
    facing = dirName;
    const monster = monsters[tileKey(x, y)];
    if (monster) {
      monster.hit = 0.28;
      if (killed) monster.dying = 0.001;
    }
    anim.flash = 0.18;
    return new Promise((resolve) => {
      anim.attack = { dirName, start: performance.now(), duration: 0.3, resolve };
    });
  }

  function idlePose(time) {
    const breath = Math.sin(time * 2.1) * 0.012;
    knight.hips.position.y = 0.42 + breath;
    knight.leftLeg.hip.rotation.x = lerp(knight.leftLeg.hip.rotation.x, 0, 0.12);
    knight.rightLeg.hip.rotation.x = lerp(knight.rightLeg.hip.rotation.x, 0, 0.12);
    knight.leftArm.shoulder.rotation.x = lerp(knight.leftArm.shoulder.rotation.x, 0.08, 0.12);
    if (!anim.attack) {
      knight.rightArm.shoulder.rotation.x = lerp(knight.rightArm.shoulder.rotation.x, 0.08, 0.12);
    }
    knight.cape.rotation.x = 0.12 + Math.sin(time * 1.6) * 0.04;
  }

  function walkPose(phase) {
    // Opposite arm / leg swing: a real stride, not a sliding statue.
    const swing = Math.sin(phase * Math.PI * 2);
    knight.leftLeg.hip.rotation.x = swing * 0.62;
    knight.rightLeg.hip.rotation.x = -swing * 0.62;
    knight.leftLeg.shin.rotation.x = Math.max(0, -swing) * 0.45;
    knight.rightLeg.shin.rotation.x = Math.max(0, swing) * 0.45;
    knight.leftArm.shoulder.rotation.x = -swing * 0.5;
    if (!anim.attack) {
      knight.rightArm.shoulder.rotation.x = swing * 0.5;
    }
    knight.hips.position.y = 0.42 + Math.abs(swing) * 0.035;
    knight.cape.rotation.x = 0.18 + swing * 0.1;
  }

  function updateKnight(dt, time) {
    const targetYaw = FACE_YAW[facing] ?? yaw;
    yaw += angleDelta(yaw, targetYaw) * Math.min(1, dt * 10);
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
      const home = snapshot ? tileCenter(snapshot.player.x, snapshot.player.y) : { x: knight.root.position.x, z: knight.root.position.z };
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
      // Sword arm swings forward in a visible slash arc, then recovers.
      const slash = Math.sin(Math.min(1, u) * Math.PI);
      knight.rightArm.shoulder.rotation.x = -slash * 1.7;
      knight.rightArm.forearm.rotation.x = -slash * 0.6;
      knight.body.position.z = slash * 0.08;
      if (elapsed >= anim.attack.duration) {
        knight.rightArm.forearm.rotation.x = 0;
        knight.body.position.z = 0;
        const done = anim.attack.resolve;
        anim.attack = null;
        done();
      }
    }

    // Torch flicker: intensity, flame scale, and a tiny light jitter.
    const flicker = 0.86 + Math.sin(time * 17.0) * 0.08 + Math.sin(time * 29.0) * 0.05;
    knight.glow.intensity = (snapshot && snapshot.fogEnabled ? 8.5 : 4.2) * flicker;
    knight.flame.scale.setScalar(0.9 + flicker * 0.15);
    knight.flame.position.y = 0.2 + Math.sin(time * 21) * 0.01;

    if (anim.flash > 0) {
      anim.flash -= dt;
      knight.glow.intensity += 1.8 * Math.max(0, anim.flash / 0.18);
    }
  }

  function updateMonsters(dt, time) {
    if (!snapshot) return;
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

      // Idle breathing / sway.
      monster.body.position.y = Math.sin(time * 2.4 + mx) * 0.02;
      monster.body.rotation.z = Math.sin(time * 1.7 + my) * 0.04;
      monster.leftArm.rotation.x = Math.sin(time * 2.2) * 0.08;
      monster.rightArm.rotation.x = -Math.sin(time * 2.2) * 0.08;

      const dx = snapshot.player.x - mx;
      const dy = snapshot.player.y - my;
      if (dx * dx + dy * dy <= 16) {
        const target = Math.atan2(dx, dy);
        monster.root.rotation.y += angleDelta(monster.root.rotation.y, target) * Math.min(1, dt * 4);
      }

      if (monster.hit > 0) {
        monster.hit -= dt;
        const flash = Math.max(0, monster.hit / 0.28);
        monster.eyeL.material.emissiveIntensity = 1.6 + flash * 2;
        monster.eyeR.material.emissiveIntensity = 1.6 + flash * 2;
        monster.body.position.z = -flash * 0.12;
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
        chest.glow.intensity = 0.45 + Math.sin(time * 3.2) * 0.12;
      }
    });
  }

  function cameraOffset() {
    // ~50° pitch: high enough to read corridors, low enough to see wall faces.
    const mobile = viewport.clientWidth < 720;
    const distance = mobile ? 7.6 : 6.3;
    const pitch = THREE.MathUtils.degToRad(50);
    return new THREE.Vector3(
      0,
      Math.sin(pitch) * distance,
      Math.cos(pitch) * distance
    );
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
    const damp = 1 - Math.exp(-dt * 5.5);
    camera.position.lerp(cameraGoal, damp);
    cameraLook.lerp(lookGoal, damp);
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
    resize,
    dispose,
  };
}
