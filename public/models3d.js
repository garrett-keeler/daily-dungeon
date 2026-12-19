// Articulated 3D actors for Daily Dungeon.
// These are built from Three.js primitives so the game stays offline and CI-safe.
// Joints are named groups: the renderer swings hips, arms, cape, and weapons.

import * as THREE from 'three';

function mesh(geo, mat, { cast = true, receive = false } = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
}

export function buildKnight(mats) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  root.scale.setScalar(1.22);

  const hips = new THREE.Group();
  hips.position.y = 0.46;
  body.add(hips);

  const pelvis = mesh(new THREE.BoxGeometry(0.3, 0.12, 0.18), mats.armorDark);
  hips.add(pelvis);
  const belt = mesh(new THREE.BoxGeometry(0.32, 0.05, 0.2), mats.gold);
  belt.position.y = 0.07;
  hips.add(belt);

  function makeLeg(side) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.09, -0.04, 0);
    const thigh = mesh(new THREE.BoxGeometry(0.11, 0.22, 0.12), mats.armor);
    thigh.position.y = -0.12;
    const shin = new THREE.Group();
    shin.position.y = -0.24;
    const shinMesh = mesh(new THREE.BoxGeometry(0.1, 0.2, 0.11), mats.armorDark);
    shinMesh.position.y = -0.1;
    const boot = mesh(new THREE.BoxGeometry(0.12, 0.08, 0.18), mats.armorDark);
    boot.position.set(0, -0.22, 0.03);
    const knee = mesh(new THREE.SphereGeometry(0.055, 8, 8), mats.armor);
    knee.position.y = -0.23;
    shin.add(shinMesh, boot);
    hip.add(thigh, shin, knee);
    hips.add(hip);
    return { hip, shin };
  }

  function makeArm(side) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.24, 0.3, 0);
    const pauldron = mesh(new THREE.SphereGeometry(0.09, 10, 8), mats.armor);
    pauldron.scale.set(1.15, 0.7, 1);
    const upper = mesh(new THREE.BoxGeometry(0.1, 0.2, 0.1), mats.armor);
    upper.position.y = -0.12;
    const forearm = new THREE.Group();
    forearm.position.y = -0.22;
    const forearmMesh = mesh(new THREE.BoxGeometry(0.09, 0.18, 0.09), mats.armorDark);
    forearmMesh.position.y = -0.09;
    const gauntlet = mesh(new THREE.BoxGeometry(0.1, 0.07, 0.1), mats.armor);
    gauntlet.position.y = -0.2;
    forearm.add(forearmMesh, gauntlet);
    shoulder.add(pauldron, upper, forearm);
    hips.add(shoulder);
    return { shoulder, forearm };
  }

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  const torso = mesh(new THREE.BoxGeometry(0.34, 0.36, 0.22), mats.armor);
  torso.position.y = 0.22;
  hips.add(torso);
  const ridge = mesh(new THREE.BoxGeometry(0.06, 0.3, 0.24), mats.armorDark);
  ridge.position.y = 0.22;
  hips.add(ridge);
  const gorget = mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.07, 10), mats.armor);
  gorget.position.y = 0.42;
  hips.add(gorget);

  // Cape is two plates so it can swing while walking.
  const cape = new THREE.Group();
  cape.position.set(0, 0.34, -0.13);
  const capeTop = mesh(new THREE.BoxGeometry(0.32, 0.22, 0.035), mats.cape);
  capeTop.position.y = -0.1;
  const capeLow = mesh(new THREE.BoxGeometry(0.28, 0.28, 0.03), mats.cape);
  capeLow.position.set(0, -0.32, -0.02);
  cape.add(capeTop, capeLow);
  hips.add(cape);

  const helmet = new THREE.Group();
  helmet.position.y = 0.52;
  const skull = mesh(new THREE.BoxGeometry(0.22, 0.2, 0.22), mats.armor);
  const visor = mesh(new THREE.BoxGeometry(0.18, 0.045, 0.04), mats.visor);
  visor.position.set(0, 0.01, 0.11);
  const nasal = mesh(new THREE.BoxGeometry(0.03, 0.1, 0.03), mats.armorDark);
  nasal.position.set(0, -0.02, 0.12);
  const plume = mesh(new THREE.BoxGeometry(0.04, 0.16, 0.18), mats.plume);
  plume.position.set(0, 0.16, -0.02);
  helmet.add(skull, visor, nasal, plume);
  hips.add(helmet);

  // Heater shield on the left arm, torch tucked beside it so lighting still rides with the knight.
  const shield = new THREE.Group();
  const shieldFace = mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 6), mats.armor);
  shieldFace.rotation.z = Math.PI / 2;
  const boss = mesh(new THREE.SphereGeometry(0.045, 8, 8), mats.gold);
  boss.position.x = -0.03;
  shield.add(shieldFace, boss);
  shield.position.set(-0.08, -0.12, 0.08);
  leftArm.forearm.add(shield);

  const sword = new THREE.Group();
  const hilt = mesh(new THREE.BoxGeometry(0.04, 0.12, 0.04), mats.iron);
  const guard = mesh(new THREE.BoxGeometry(0.18, 0.03, 0.04), mats.gold);
  guard.position.y = 0.06;
  const blade = mesh(new THREE.BoxGeometry(0.04, 0.46, 0.018), mats.blade);
  blade.position.y = 0.3;
  const fuller = mesh(new THREE.BoxGeometry(0.012, 0.38, 0.02), mats.bladeGlow);
  fuller.position.y = 0.3;
  sword.add(hilt, guard, blade, fuller);
  sword.position.set(0.02, -0.2, 0.05);
  sword.rotation.x = 0.15;
  rightArm.forearm.add(sword);

  const torch = new THREE.Group();
  const handle = mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.26, 6), mats.wood);
  const flame = mesh(new THREE.ConeGeometry(0.055, 0.14, 7), mats.flame, { cast: false });
  flame.position.y = 0.18;
  const core = mesh(new THREE.SphereGeometry(0.03, 8, 8), mats.flameCore, { cast: false });
  core.position.y = 0.15;
  const glow = new THREE.PointLight(0xffc078, 8.5, 11, 1.35);
  glow.position.y = 0.2;
  glow.castShadow = true;
  glow.shadow.mapSize.set(1024, 1024);
  glow.shadow.camera.near = 0.2;
  glow.shadow.camera.far = 12;
  glow.shadow.radius = 3;
  torch.add(handle, flame, core, glow);
  torch.position.set(-0.02, -0.08, 0.12);
  leftArm.forearm.add(torch);

  return {
    root, body, hips, leftLeg, rightLeg, leftArm, rightArm,
    cape, torch, flame, glow, sword, shield,
  };
}

function hpBar() {
  const root = new THREE.Group();
  root.position.y = 1.15;
  const back = mesh(new THREE.PlaneGeometry(0.62, 0.09), new THREE.MeshBasicMaterial({ color: 0x1a1010, depthTest: false }), { cast: false });
  const fill = mesh(new THREE.PlaneGeometry(0.58, 0.06), new THREE.MeshBasicMaterial({ color: 0xff5d7a, depthTest: false }), { cast: false });
  fill.position.z = 0.01;
  root.add(back, fill);
  root.visible = false;
  return { root, fill };
}

export function buildMonster(mats, kind) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const bone = mats.bone.clone();
  const rag = mats.rag.clone();
  const hide = mats.hide.clone();
  const iron = mats.iron.clone();
  const bladeMat = mats.blade.clone();
  const eyeMatL = mats.eye.clone();
  const eyeMatR = mats.eye.clone();

  if (kind === 'goblin') {
    const hips = mesh(new THREE.BoxGeometry(0.24, 0.12, 0.16), hide);
    hips.position.y = 0.28;
    body.add(hips);
    const torso = mesh(new THREE.BoxGeometry(0.28, 0.26, 0.18), hide);
    torso.position.set(0, 0.46, 0.02);
    torso.rotation.x = 0.18;
    body.add(torso);
    const scrap = mesh(new THREE.BoxGeometry(0.22, 0.1, 0.2), iron);
    scrap.position.set(0, 0.5, 0.02);
    body.add(scrap);
    const head = mesh(new THREE.BoxGeometry(0.2, 0.16, 0.18), hide);
    head.position.set(0, 0.68, 0.06);
    body.add(head);
    const helm = mesh(new THREE.BoxGeometry(0.22, 0.08, 0.2), iron);
    helm.position.set(0, 0.76, 0.05);
    body.add(helm);
    const hornL = mesh(new THREE.ConeGeometry(0.035, 0.14, 6), bone);
    const hornR = hornL.clone();
    hornL.position.set(-0.1, 0.84, 0.04);
    hornR.position.set(0.1, 0.84, 0.04);
    hornL.rotation.z = 0.4;
    hornR.rotation.z = -0.4;
    body.add(hornL, hornR);
    const eyeL = mesh(new THREE.SphereGeometry(0.028, 8, 8), eyeMatL, { cast: false });
    const eyeR = mesh(new THREE.SphereGeometry(0.028, 8, 8), eyeMatR, { cast: false });
    eyeL.position.set(-0.05, 0.69, 0.15);
    eyeR.position.set(0.05, 0.69, 0.15);
    body.add(eyeL, eyeR);
    const leftLeg = mesh(new THREE.BoxGeometry(0.08, 0.26, 0.08), hide);
    const rightLeg = leftLeg.clone();
    leftLeg.position.set(-0.08, 0.14, 0);
    rightLeg.position.set(0.08, 0.14, 0);
    body.add(leftLeg, rightLeg);
    const leftArm = mesh(new THREE.BoxGeometry(0.07, 0.24, 0.07), hide);
    const rightArm = leftArm.clone();
    leftArm.position.set(-0.18, 0.42, 0.04);
    rightArm.position.set(0.18, 0.42, 0.04);
    body.add(leftArm, rightArm);
    const axeHaft = mesh(new THREE.BoxGeometry(0.03, 0.28, 0.03), mats.wood);
    axeHaft.position.set(0.22, 0.34, 0.1);
    const axe = mesh(new THREE.BoxGeometry(0.16, 0.08, 0.03), bladeMat);
    axe.position.set(0.22, 0.48, 0.1);
    body.add(axeHaft, axe);
    const eyeGlow = new THREE.PointLight(0xff3030, 1.15, 2.4, 2);
    eyeGlow.position.set(0, 0.7, 0.16);
    body.add(eyeGlow);
    root.scale.setScalar(1.18);
    const bar = hpBar();
    root.add(bar.root);
    return {
      root, body, leftLeg, rightLeg, leftArm, rightArm,
      eyeL, eyeR, hpBar: bar, kind, hit: 0, dying: 0, dead: false,
    };
  }

  // Skeleton warrior: skull, ribs, armor scraps, rusty blade.
  const pelvis = mesh(new THREE.BoxGeometry(0.22, 0.1, 0.14), rag);
  pelvis.position.y = 0.4;
  body.add(pelvis);
  const spine = mesh(new THREE.BoxGeometry(0.07, 0.3, 0.07), bone);
  spine.position.y = 0.58;
  body.add(spine);
  const ribs = mesh(new THREE.BoxGeometry(0.28, 0.22, 0.14), bone);
  ribs.position.y = 0.6;
  body.add(ribs);
  const scrap = mesh(new THREE.BoxGeometry(0.3, 0.08, 0.16), iron);
  scrap.position.y = 0.68;
  body.add(scrap);
  const skull = mesh(new THREE.BoxGeometry(0.18, 0.16, 0.18), bone);
  skull.position.y = 0.84;
  body.add(skull);
  const jaw = mesh(new THREE.BoxGeometry(0.14, 0.05, 0.12), bone);
  jaw.position.set(0, 0.75, 0.04);
  body.add(jaw);
  const eyeL = mesh(new THREE.SphereGeometry(0.03, 8, 8), eyeMatL, { cast: false });
  const eyeR = mesh(new THREE.SphereGeometry(0.03, 8, 8), eyeMatR, { cast: false });
  eyeL.position.set(-0.045, 0.85, 0.09);
  eyeR.position.set(0.045, 0.85, 0.09);
  body.add(eyeL, eyeR);

  function limb(x, y, h) {
    const part = mesh(new THREE.BoxGeometry(0.055, h, 0.055), bone);
    part.position.set(x, y, 0);
    body.add(part);
    return part;
  }
  const leftLeg = limb(-0.07, 0.2, 0.34);
  const rightLeg = limb(0.07, 0.2, 0.34);
  const leftArm = limb(-0.18, 0.56, 0.3);
  const rightArm = limb(0.18, 0.56, 0.3);
  const blade = mesh(new THREE.BoxGeometry(0.03, 0.36, 0.02), bladeMat);
  blade.position.set(0.22, 0.38, 0.08);
  blade.rotation.z = -0.45;
  body.add(blade);
  const eyeGlow = new THREE.PointLight(0xff3030, 1.15, 2.4, 2);
  eyeGlow.position.set(0, 0.86, 0.12);
  body.add(eyeGlow);
  root.scale.setScalar(1.16);
  const bar = hpBar();
  root.add(bar.root);
  return {
    root, body, leftLeg, rightLeg, leftArm, rightArm,
    eyeL, eyeR, hpBar: bar, kind, hit: 0, dying: 0, dead: false,
  };
}

export function buildChest(mats, geos) {
  const root = new THREE.Group();
  const base = mesh(geos.chest, mats.wood, { receive: true });
  base.position.y = 0.18;
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 0.32, -0.16);
  const lid = mesh(geos.chestLid, mats.wood);
  lid.position.set(0, 0.04, 0.16);
  lidPivot.add(lid);
  const bandA = mesh(geos.band, mats.iron);
  bandA.position.set(0, 0.18, 0.14);
  const bandB = bandA.clone();
  bandB.position.z = -0.14;
  const lock = mesh(new THREE.BoxGeometry(0.08, 0.08, 0.04), mats.gold);
  lock.position.set(0, 0.22, 0.18);
  const glow = new THREE.PointLight(0xffc14a, 0.7, 2.4, 2);
  glow.position.y = 0.42;
  root.add(base, lidPivot, bandA, bandB, lock, glow);
  return { root, lidPivot, glow, opened: false };
}

export function buildExit(mats, geos) {
  const root = new THREE.Group();
  for (let i = 0; i < 5; i += 1) {
    const step = mesh(geos.step, mats.stone, { receive: true });
    step.position.set(0, -0.02 - i * 0.08, 0.24 - i * 0.15);
    root.add(step);
  }
  const left = mesh(geos.frame, mats.stone);
  const right = left.clone();
  left.position.set(-0.4, 0.34, 0.28);
  right.position.set(0.4, 0.34, 0.28);
  const lintel = mesh(new THREE.BoxGeometry(0.92, 0.12, 0.14), mats.stone);
  lintel.position.set(0, 0.7, 0.28);
  const portal = mesh(new THREE.CircleGeometry(0.24, 18), mats.portal, { cast: false });
  portal.rotation.x = -Math.PI / 2;
  portal.position.set(0, -0.32, -0.2);
  const glow = new THREE.PointLight(0xffd27a, 1.3, 3.6, 2);
  glow.position.set(0, 0.12, -0.1);
  root.add(left, right, lintel, portal, glow);
  return root;
}

export function buildSconce(mats) {
  const root = new THREE.Group();
  const bracket = mesh(new THREE.BoxGeometry(0.06, 0.08, 0.16), mats.iron);
  const cup = mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.06, 8), mats.iron);
  cup.position.set(0, 0.06, 0.08);
  const flame = mesh(new THREE.ConeGeometry(0.045, 0.12, 6), mats.flame, { cast: false });
  flame.position.set(0, 0.14, 0.08);
  const glow = new THREE.PointLight(0xffb15a, 1.4, 4.2, 1.8);
  glow.position.set(0, 0.16, 0.1);
  root.add(bracket, cup, flame, glow);
  return { root, flame, glow };
}
