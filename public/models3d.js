// Sculpted 3D actors for Daily Dungeon.
// Built from capsules, lathes, spheres, and extruded curves so the knight and
// monsters read as organic dark-fantasy figures instead of stacked boxes.
// Joints stay named groups so the renderer can drive walk, cape, and sword.

import * as THREE from 'three';

function mesh(geo, mat, { cast = true, receive = false } = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
}

function lathe(points, segments, mat) {
  return mesh(new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), segments), mat);
}

function capsule(radius, length, mat, segs = 8) {
  return mesh(new THREE.CapsuleGeometry(radius, length, 5, segs), mat);
}

function heaterShield() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.2);
  shape.quadraticCurveTo(0.17, 0.18, 0.16, 0.02);
  shape.quadraticCurveTo(0.14, -0.16, 0, -0.26);
  shape.quadraticCurveTo(-0.14, -0.16, -0.16, 0.02);
  shape.quadraticCurveTo(-0.17, 0.18, 0, 0.2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.035,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

function taperedBlade() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.028, 0);
  shape.lineTo(0.028, 0);
  shape.lineTo(0.018, 0.42);
  shape.lineTo(0, 0.52);
  shape.lineTo(-0.018, 0.42);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 1,
  });
  geo.center();
  return geo;
}

function curvedCape() {
  const geo = new THREE.PlaneGeometry(0.38, 0.7, 8, 10);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const drop = 0.35 - y;
    pos.setZ(i, -0.02 - Math.abs(x) * 0.12 - drop * 0.08 + Math.sin(x * 8) * 0.01);
    pos.setX(i, x * (1 + drop * 0.18));
  }
  geo.computeVertexNormals();
  return geo;
}

export function buildKnight(mats) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  root.scale.setScalar(1.18);

  const hips = new THREE.Group();
  hips.position.y = 0.5;
  body.add(hips);

  const pelvis = lathe([
    [0.02, -0.08], [0.13, -0.07], [0.16, -0.02], [0.15, 0.05], [0.08, 0.08], [0.02, 0.08],
  ], 14, mats.armorDark);
  hips.add(pelvis);
  const belt = mesh(new THREE.TorusGeometry(0.145, 0.018, 8, 18), mats.gold);
  belt.rotation.x = Math.PI / 2;
  belt.position.y = 0.05;
  hips.add(belt);

  function makeLeg(side) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.09, -0.04, 0);
    const thigh = capsule(0.055, 0.16, mats.armor, 10);
    thigh.position.y = -0.12;
    const shin = new THREE.Group();
    shin.position.y = -0.26;
    const shinMesh = capsule(0.048, 0.15, mats.armorDark, 10);
    shinMesh.position.y = -0.1;
    const boot = lathe([
      [0.02, 0], [0.055, 0.01], [0.06, 0.05], [0.05, 0.09], [0.03, 0.1],
    ], 10, mats.armorDark);
    boot.position.set(0, -0.24, 0.03);
    boot.rotation.x = 0.15;
    const knee = mesh(new THREE.SphereGeometry(0.058, 12, 10), mats.armor);
    knee.position.y = -0.25;
    const greave = mesh(new THREE.CylinderGeometry(0.052, 0.046, 0.12, 10), mats.armor);
    greave.position.y = -0.12;
    shin.add(shinMesh, greave, boot);
    hip.add(thigh, shin, knee);
    hips.add(hip);
    return { hip, shin };
  }

  function makeArm(side) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.23, 0.34, 0);
    const pauldron = mesh(new THREE.SphereGeometry(0.1, 14, 12), mats.armor);
    pauldron.scale.set(1.2, 0.72, 1.05);
    const rim = mesh(new THREE.TorusGeometry(0.09, 0.012, 8, 16), mats.gold);
    rim.rotation.x = Math.PI / 2.4;
    rim.position.y = -0.02;
    const upper = capsule(0.048, 0.14, mats.armor, 10);
    upper.position.y = -0.13;
    const forearm = new THREE.Group();
    forearm.position.y = -0.24;
    const forearmMesh = capsule(0.042, 0.13, mats.armorDark, 10);
    forearmMesh.position.y = -0.09;
    const gauntlet = lathe([
      [0.02, 0], [0.05, 0.01], [0.055, 0.05], [0.04, 0.08],
    ], 10, mats.armor);
    gauntlet.position.y = -0.2;
    forearm.add(forearmMesh, gauntlet);
    shoulder.add(pauldron, rim, upper, forearm);
    hips.add(shoulder);
    return { shoulder, forearm };
  }

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  const torso = lathe([
    [0.04, -0.02], [0.15, 0.0], [0.175, 0.1], [0.17, 0.22], [0.14, 0.32], [0.08, 0.36], [0.03, 0.37],
  ], 16, mats.armor);
  torso.position.y = 0.06;
  hips.add(torso);
  const breast = mesh(new THREE.SphereGeometry(0.13, 14, 10), mats.armor);
  breast.scale.set(1.15, 0.85, 0.7);
  breast.position.set(0, 0.24, 0.06);
  hips.add(breast);
  const ridge = mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.28, 8), mats.armorDark);
  ridge.position.set(0, 0.24, 0.145);
  hips.add(ridge);
  const gorget = mesh(new THREE.TorusGeometry(0.09, 0.028, 8, 16), mats.armor);
  gorget.rotation.x = Math.PI / 2;
  gorget.position.y = 0.44;
  hips.add(gorget);

  const cape = new THREE.Group();
  cape.position.set(0, 0.4, -0.12);
  const capeTop = mesh(curvedCape(), mats.cape);
  capeTop.position.y = -0.28;
  const capeLow = mesh(curvedCape(), mats.cape);
  capeLow.scale.set(0.92, 0.72, 1);
  capeLow.position.set(0, -0.52, -0.04);
  cape.add(capeTop, capeLow);
  hips.add(cape);

  const helmet = new THREE.Group();
  helmet.position.y = 0.56;
  const skull = lathe([
    [0.02, -0.11], [0.11, -0.1], [0.135, -0.02], [0.13, 0.07], [0.09, 0.13], [0.03, 0.15],
  ], 18, mats.armor);
  const visor = mesh(new THREE.BoxGeometry(0.17, 0.034, 0.035), mats.visor);
  visor.position.set(0, 0.015, 0.12);
  const visorGlow = mesh(new THREE.BoxGeometry(0.12, 0.012, 0.02), mats.bladeGlow, { cast: false });
  visorGlow.position.set(0, 0.015, 0.135);
  const brow = mesh(new THREE.TorusGeometry(0.09, 0.012, 6, 12, Math.PI), mats.armorDark);
  brow.rotation.x = Math.PI / 2;
  brow.position.set(0, 0.04, 0.04);
  const nasal = mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.1, 8), mats.armorDark);
  nasal.position.set(0, -0.03, 0.12);
  const crest = mesh(new THREE.SphereGeometry(0.045, 10, 8), mats.plume);
  crest.scale.set(0.45, 1.6, 1.5);
  crest.position.set(0, 0.16, -0.02);
  const crestTail = mesh(new THREE.CapsuleGeometry(0.02, 0.16, 4, 8), mats.plume);
  crestTail.rotation.x = 0.9;
  crestTail.position.set(0, 0.12, -0.12);
  helmet.add(skull, visor, visorGlow, brow, nasal, crest, crestTail);
  hips.add(helmet);

  const shield = new THREE.Group();
  const shieldFace = mesh(heaterShield(), mats.armor);
  const shieldRim = mesh(new THREE.TorusGeometry(0.15, 0.012, 8, 20), mats.gold);
  shieldRim.scale.set(1, 1.25, 1);
  const boss = mesh(new THREE.SphereGeometry(0.04, 12, 10), mats.gold);
  boss.position.z = 0.03;
  shield.add(shieldFace, shieldRim, boss);
  shield.position.set(-0.08, -0.12, 0.08);
  shield.rotation.y = 0.2;
  leftArm.forearm.add(shield);

  const sword = new THREE.Group();
  const hilt = mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.13, 8), mats.iron);
  const pommel = mesh(new THREE.SphereGeometry(0.028, 10, 8), mats.gold);
  pommel.position.y = -0.08;
  const guard = mesh(new THREE.CapsuleGeometry(0.016, 0.16, 4, 8), mats.gold);
  guard.rotation.z = Math.PI / 2;
  guard.position.y = 0.07;
  const blade = mesh(taperedBlade(), mats.blade);
  blade.position.y = 0.34;
  const fuller = mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.36, 6), mats.bladeGlow);
  fuller.position.set(0, 0.32, 0.01);
  sword.add(hilt, pommel, guard, blade, fuller);
  sword.position.set(0.02, -0.2, 0.05);
  sword.rotation.x = 0.15;
  rightArm.forearm.add(sword);

  const torch = new THREE.Group();
  const handle = mesh(new THREE.CylinderGeometry(0.02, 0.026, 0.26, 8), mats.wood);
  const flame = mesh(new THREE.SphereGeometry(0.055, 10, 8), mats.flame, { cast: false });
  flame.scale.set(0.8, 1.35, 0.8);
  flame.position.y = 0.18;
  const core = mesh(new THREE.SphereGeometry(0.028, 8, 8), mats.flameCore, { cast: false });
  core.position.y = 0.16;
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
  root.position.y = 1.22;
  const back = mesh(new THREE.PlaneGeometry(0.62, 0.09), new THREE.MeshBasicMaterial({ color: 0x1a1010, depthTest: false }), { cast: false });
  const fill = mesh(new THREE.PlaneGeometry(0.58, 0.06), new THREE.MeshBasicMaterial({ color: 0xff5d7a, depthTest: false }), { cast: false });
  fill.position.z = 0.01;
  root.add(back, fill);
  root.visible = false;
  return { root, fill };
}

function makeLimb(radius, length, mat) {
  const hip = new THREE.Group();
  const bone = capsule(radius, length, mat, 8);
  bone.position.y = -length * 0.5;
  hip.add(bone);
  return hip;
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
    const hips = lathe([
      [0.03, 0], [0.12, 0.02], [0.13, 0.08], [0.08, 0.12],
    ], 12, hide);
    hips.position.y = 0.26;
    body.add(hips);
    const torso = mesh(new THREE.SphereGeometry(0.16, 12, 10), hide);
    torso.scale.set(1.05, 1.15, 0.85);
    torso.position.set(0, 0.48, 0.03);
    torso.rotation.x = 0.28;
    body.add(torso);
    const scrap = mesh(new THREE.SphereGeometry(0.13, 10, 8), iron);
    scrap.scale.set(1.15, 0.45, 0.9);
    scrap.position.set(0, 0.54, 0.02);
    body.add(scrap);
    const head = mesh(new THREE.SphereGeometry(0.11, 12, 10), hide);
    head.scale.set(1.05, 0.95, 1.1);
    head.position.set(0, 0.7, 0.08);
    body.add(head);
    const snout = mesh(new THREE.SphereGeometry(0.05, 8, 8), hide);
    snout.scale.set(0.8, 0.6, 1.2);
    snout.position.set(0, 0.66, 0.18);
    body.add(snout);
    const helm = mesh(new THREE.SphereGeometry(0.115, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), iron);
    helm.position.set(0, 0.74, 0.06);
    body.add(helm);
    const hornL = mesh(new THREE.ConeGeometry(0.03, 0.16, 8), mats.bone);
    const hornR = hornL.clone();
    hornL.position.set(-0.09, 0.84, 0.04);
    hornR.position.set(0.09, 0.84, 0.04);
    hornL.rotation.z = 0.55;
    hornR.rotation.z = -0.55;
    hornL.rotation.x = -0.2;
    hornR.rotation.x = -0.2;
    body.add(hornL, hornR);
    const eyeL = mesh(new THREE.SphereGeometry(0.028, 8, 8), eyeMatL, { cast: false });
    const eyeR = mesh(new THREE.SphereGeometry(0.028, 8, 8), eyeMatR, { cast: false });
    eyeL.position.set(-0.045, 0.71, 0.17);
    eyeR.position.set(0.045, 0.71, 0.17);
    body.add(eyeL, eyeR);

    const leftLeg = makeLimb(0.04, 0.22, hide);
    const rightLeg = makeLimb(0.04, 0.22, hide);
    leftLeg.position.set(-0.08, 0.28, 0);
    rightLeg.position.set(0.08, 0.28, 0);
    body.add(leftLeg, rightLeg);
    const leftArm = makeLimb(0.035, 0.22, hide);
    const rightArm = makeLimb(0.035, 0.22, hide);
    leftArm.position.set(-0.18, 0.56, 0.04);
    rightArm.position.set(0.18, 0.56, 0.04);
    leftArm.rotation.z = 0.25;
    rightArm.rotation.z = -0.25;
    body.add(leftArm, rightArm);

    const pauldronL = mesh(new THREE.SphereGeometry(0.06, 8, 8), iron);
    const pauldronR = pauldronL.clone();
    pauldronL.position.set(-0.16, 0.58, 0.02);
    pauldronR.position.set(0.16, 0.58, 0.02);
    body.add(pauldronL, pauldronR);

    const axe = new THREE.Group();
    const haft = mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.34, 8), mats.wood);
    const bit = mesh(new THREE.SphereGeometry(0.08, 8, 6), bladeMat);
    bit.scale.set(1.3, 0.35, 0.18);
    bit.position.set(0.06, 0.14, 0);
    axe.add(haft, bit);
    axe.position.set(0.22, 0.4, 0.12);
    axe.rotation.z = -0.4;
    body.add(axe);

    const eyeGlow = new THREE.PointLight(0xff3030, 1.15, 2.4, 2);
    eyeGlow.position.set(0, 0.72, 0.16);
    body.add(eyeGlow);
    root.scale.setScalar(1.28);
    const bar = hpBar();
    root.add(bar.root);
    return {
      root, body, leftLeg, rightLeg, leftArm, rightArm,
      eyeL, eyeR, hpBar: bar, kind, hit: 0, dying: 0, dead: false,
    };
  }

  const pelvis = lathe([
    [0.03, 0], [0.1, 0.02], [0.11, 0.07], [0.06, 0.1],
  ], 12, rag);
  pelvis.position.y = 0.38;
  body.add(pelvis);
  const spine = mesh(new THREE.CapsuleGeometry(0.028, 0.26, 4, 8), bone);
  spine.position.y = 0.6;
  body.add(spine);
  for (let i = 0; i < 4; i += 1) {
    const rib = mesh(new THREE.TorusGeometry(0.11 - i * 0.008, 0.012, 6, 12, Math.PI), bone);
    rib.rotation.x = Math.PI / 2;
    rib.position.set(0, 0.52 + i * 0.05, 0.01);
    body.add(rib);
  }
  const scrap = mesh(new THREE.SphereGeometry(0.13, 10, 8), iron);
  scrap.scale.set(1.2, 0.4, 0.85);
  scrap.position.y = 0.7;
  body.add(scrap);
  const skull = mesh(new THREE.SphereGeometry(0.1, 14, 12), bone);
  skull.scale.set(0.95, 1.05, 1);
  skull.position.y = 0.88;
  body.add(skull);
  const jaw = mesh(new THREE.SphereGeometry(0.07, 10, 8), bone);
  jaw.scale.set(1, 0.45, 0.9);
  jaw.position.set(0, 0.8, 0.03);
  body.add(jaw);
  const socketL = mesh(new THREE.SphereGeometry(0.028, 8, 8), mats.visor, { cast: false });
  const socketR = socketL.clone();
  socketL.position.set(-0.038, 0.89, 0.08);
  socketR.position.set(0.038, 0.89, 0.08);
  body.add(socketL, socketR);
  const eyeL = mesh(new THREE.SphereGeometry(0.02, 8, 8), eyeMatL, { cast: false });
  const eyeR = mesh(new THREE.SphereGeometry(0.02, 8, 8), eyeMatR, { cast: false });
  eyeL.position.set(-0.038, 0.89, 0.095);
  eyeR.position.set(0.038, 0.89, 0.095);
  body.add(eyeL, eyeR);

  const leftLeg = makeLimb(0.026, 0.32, bone);
  const rightLeg = makeLimb(0.026, 0.32, bone);
  leftLeg.position.set(-0.07, 0.4, 0);
  rightLeg.position.set(0.07, 0.4, 0);
  body.add(leftLeg, rightLeg);
  const leftArm = makeLimb(0.022, 0.28, bone);
  const rightArm = makeLimb(0.022, 0.28, bone);
  leftArm.position.set(-0.16, 0.7, 0);
  rightArm.position.set(0.16, 0.7, 0);
  leftArm.rotation.z = 0.2;
  rightArm.rotation.z = -0.2;
  body.add(leftArm, rightArm);

  const blade = new THREE.Group();
  const steel = mesh(taperedBlade(), bladeMat);
  steel.scale.set(0.7, 0.7, 0.7);
  steel.position.y = 0.16;
  blade.add(steel);
  blade.position.set(0.2, 0.42, 0.08);
  blade.rotation.z = -0.5;
  body.add(blade);

  const eyeGlow = new THREE.PointLight(0xff3030, 1.15, 2.4, 2);
  eyeGlow.position.set(0, 0.9, 0.12);
  body.add(eyeGlow);
  root.scale.setScalar(1.26);
  const bar = hpBar();
  root.add(bar.root);
  return {
    root, body, leftLeg, rightLeg, leftArm, rightArm,
    eyeL, eyeR, hpBar: bar, kind, hit: 0, dying: 0, dead: false,
  };
}

export function buildChest(mats) {
  const root = new THREE.Group();
  const base = mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.22, 8), mats.wood, { receive: true });
  base.scale.set(1.25, 1, 0.9);
  base.position.y = 0.12;
  const panel = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.2, 8), mats.wood);
  panel.scale.set(1.28, 1, 0.92);
  panel.position.y = 0.13;

  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 0.24, -0.15);
  const lid = mesh(
    new THREE.CylinderGeometry(0.2, 0.2, 0.52, 16, 1, false, 0, Math.PI),
    mats.wood,
  );
  lid.rotation.z = Math.PI / 2;
  lid.position.set(0, 0.0, 0.15);
  lidPivot.add(lid);

  const strapL = mesh(new THREE.TorusGeometry(0.2, 0.015, 8, 14, Math.PI), mats.iron);
  strapL.rotation.y = Math.PI / 2;
  strapL.position.set(-0.13, 0.24, 0);
  const strapR = strapL.clone();
  strapR.position.x = 0.13;
  const band = mesh(new THREE.TorusGeometry(0.23, 0.016, 8, 16), mats.iron);
  band.rotation.x = Math.PI / 2;
  band.scale.set(1.2, 0.88, 1);
  band.position.y = 0.13;
  const lock = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 10), mats.gold);
  lock.rotation.x = Math.PI / 2;
  lock.position.set(0, 0.2, 0.2);
  const rivetGeo = new THREE.SphereGeometry(0.016, 8, 6);
  [[-0.2, 0.08, 0.15], [0.2, 0.08, 0.15], [-0.2, 0.18, 0.15], [0.2, 0.18, 0.15]].forEach(([x, y, z]) => {
    const rivet = mesh(rivetGeo, mats.gold);
    rivet.position.set(x, y, z);
    root.add(rivet);
  });
  const glow = new THREE.PointLight(0xffc14a, 1.05, 3.0, 2);
  glow.position.y = 0.42;
  const inner = mesh(new THREE.SphereGeometry(0.06, 8, 8), mats.gold, { cast: false });
  inner.position.y = 0.2;
  root.add(base, panel, lidPivot, strapL, strapR, band, lock, glow, inner);
  root.scale.setScalar(1.15);
  return { root, lidPivot, glow, opened: false };
}

export function buildExit(mats) {
  const root = new THREE.Group();
  for (let i = 0; i < 11; i += 1) {
    const angle = i * 0.52;
    const radius = 0.08 + i * 0.018;
    const step = mesh(new THREE.CylinderGeometry(0.16, 0.17, 0.055, 10), mats.stone, { receive: true });
    step.position.set(Math.cos(angle) * radius, -0.02 - i * 0.055, Math.sin(angle) * radius);
    root.add(step);
  }
  const well = mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.5, 14, 1, true), mats.stone);
  well.position.y = -0.28;
  const mist = mesh(new THREE.CircleGeometry(0.2, 18), mats.portal, { cast: false });
  mist.rotation.x = -Math.PI / 2;
  mist.position.y = -0.48;
  const glow = new THREE.PointLight(0xffd27a, 1.5, 3.8, 2);
  glow.position.set(0, 0.08, 0);
  const rim = mesh(new THREE.TorusGeometry(0.34, 0.035, 8, 20), mats.stone);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.04;
  root.add(well, mist, glow, rim);
  return root;
}

export function buildSconce(mats) {
  const root = new THREE.Group();
  const bracket = mesh(new THREE.TorusGeometry(0.06, 0.012, 6, 10, Math.PI), mats.iron);
  bracket.rotation.y = Math.PI / 2;
  const arm = mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.16, 8), mats.iron);
  arm.rotation.x = Math.PI / 2;
  arm.position.z = 0.08;
  const cup = mesh(new THREE.SphereGeometry(0.05, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), mats.iron);
  cup.position.set(0, 0.02, 0.16);
  const flame = mesh(new THREE.SphereGeometry(0.045, 8, 8), mats.flame, { cast: false });
  flame.scale.set(0.75, 1.4, 0.75);
  flame.position.set(0, 0.1, 0.16);
  const glow = new THREE.PointLight(0xffb15a, 1.4, 4.2, 1.8);
  glow.position.set(0, 0.12, 0.16);
  root.add(bracket, arm, cup, flame, glow);
  return { root, flame, glow };
}

export function buildPillar(mats) {
  const root = new THREE.Group();
  const base = mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.12, 10), mats.wallTrim, { receive: true });
  base.position.y = 0.06;
  const shaft = mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.42, 12), mats.wallSide, { receive: true });
  shaft.position.y = 0.82;
  shaft.castShadow = true;
  const capital = mesh(new THREE.CylinderGeometry(0.16, 0.11, 0.12, 10), mats.wallTrim);
  capital.position.y = 1.56;
  capital.castShadow = true;
  root.add(base, shaft, capital);
  return root;
}

export function buildArch(mats) {
  const root = new THREE.Group();
  const arch = mesh(new THREE.TorusGeometry(0.42, 0.07, 8, 16, Math.PI), mats.wallTrim);
  arch.rotation.z = Math.PI;
  arch.position.y = 1.18;
  arch.castShadow = true;
  root.add(arch);
  return root;
}
