// Real-time 3D action helpers for Skin: 3D.
// Positions live in tile-index space: standing on tile (5, 3) means (x, z) = (5, 3).
// Integer tiles for Terminal / 2D are (Math.round(x), Math.round(z)).

export const WIDTH = 40;
export const HEIGHT = 20;
export const PLAYER_RADIUS = 0.28;
export const MONSTER_RADIUS = 0.26;
export const PLAYER_SPEED = 4.35;
export const MONSTER_SPEED = 2.55;
export const ACCEL = 24;
export const DECEL = 28;
export const ATTACK_RANGE = 1.58;
export const ATTACK_ARC = Math.PI * 0.72;
export const ATTACK_COOLDOWN = 0.46;
export const ATTACK_HIT_AT = 0.14;
export const MONSTER_MELEE = 0.92;
export const MONSTER_TELEGRAPH = 0.38;
export const MONSTER_ATTACK_COOLDOWN = 1.15;
export const SIGHT_RADIUS = 5;

export function tileKey(x, y) {
  return `${x},${y}`;
}

export function inBounds(x, y) {
  return x >= 0 && y >= 0 && x < WIDTH && y < HEIGHT;
}

export function tileAt(grid, x, y) {
  if (!inBounds(x, y)) return '#';
  return grid[y][x];
}

export function isWallTile(grid, x, y) {
  return tileAt(grid, x, y) === '#';
}

export function isWalkableTile(grid, x, y) {
  const tile = tileAt(grid, x, y);
  return tile !== '#';
}

export function roundTile(x, z) {
  return { x: Math.round(x), y: Math.round(z) };
}

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function hypot(x, z) {
  return Math.hypot(x, z);
}

export function angleDelta(from, to) {
  let delta = to - from;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

export function yawFromDir(x, z) {
  if (x === 0 && z === 0) return 0;
  return Math.atan2(x, z);
}

function closestOnAabb(px, pz, minX, minZ, maxX, maxZ) {
  return {
    x: clamp(px, minX, maxX),
    z: clamp(pz, minZ, maxZ),
  };
}

// Push a circle out of one wall AABB. Corner hits produce a diagonal normal,
// which is what lets the player slide around stone corners instead of snagging.
export function resolveCircleAabb(x, z, radius, minX, minZ, maxX, maxZ) {
  const closest = closestOnAabb(x, z, minX, minZ, maxX, maxZ);
  let dx = x - closest.x;
  let dz = z - closest.z;
  const distSq = dx * dx + dz * dz;

  if (distSq >= radius * radius) {
    return { x, z, hit: false };
  }

  if (distSq > 1e-10) {
    const dist = Math.sqrt(distSq);
    const push = (radius - dist) / dist;
    return { x: x + dx * push, z: z + dz * push, hit: true };
  }

  const left = x - minX;
  const right = maxX - x;
  const top = z - minZ;
  const bottom = maxZ - z;
  const nearest = Math.min(left, right, top, bottom);
  if (nearest === left) return { x: minX - radius, z, hit: true };
  if (nearest === right) return { x: maxX + radius, z, hit: true };
  if (nearest === top) return { x, z: minZ - radius, hit: true };
  return { x, z: maxZ + radius, hit: true };
}

export function resolveWalls(x, z, radius, grid) {
  let px = x;
  let pz = z;
  const minTX = Math.floor(px - radius - 0.5);
  const maxTX = Math.ceil(px + radius + 0.5);
  const minTY = Math.floor(pz - radius - 0.5);
  const maxTY = Math.ceil(pz + radius + 0.5);

  for (let iter = 0; iter < 3; iter += 1) {
    for (let ty = minTY; ty <= maxTY; ty += 1) {
      for (let tx = minTX; tx <= maxTX; tx += 1) {
        if (!isWallTile(grid, tx, ty)) continue;
        const resolved = resolveCircleAabb(px, pz, radius, tx - 0.5, ty - 0.5, tx + 0.5, ty + 0.5);
        px = resolved.x;
        pz = resolved.z;
      }
    }
  }

  px = clamp(px, 0.5 + radius, WIDTH - 1.5 - radius);
  pz = clamp(pz, 0.5 + radius, HEIGHT - 1.5 - radius);
  return { x: px, z: pz };
}

export function accelerate(vx, vz, wishX, wishZ, dt, maxSpeed, accel, decel) {
  const wishLen = Math.hypot(wishX, wishZ);
  let tx = 0;
  let tz = 0;
  if (wishLen > 0.001) {
    const scale = Math.min(1, wishLen);
    tx = (wishX / wishLen) * maxSpeed * scale;
    tz = (wishZ / wishLen) * maxSpeed * scale;
  }
  const rate = wishLen > 0.001 ? accel : decel;
  const dx = tx - vx;
  const dz = tz - vz;
  const delta = Math.hypot(dx, dz);
  const maxDelta = rate * dt;
  if (delta <= maxDelta || delta < 1e-6) {
    return { vx: tx, vz: tz };
  }
  return {
    vx: vx + (dx / delta) * maxDelta,
    vz: vz + (dz / delta) * maxDelta,
  };
}

export function integrateActor(actor, wishX, wishZ, dt, grid, radius, maxSpeed) {
  const nextVel = accelerate(actor.vx, actor.vz, wishX, wishZ, dt, maxSpeed, ACCEL, DECEL);
  actor.vx = nextVel.vx;
  actor.vz = nextVel.vz;
  const moved = resolveWalls(actor.x + actor.vx * dt, actor.z + actor.vz * dt, radius, grid);
  actor.x = moved.x;
  actor.z = moved.z;
  actor.speed = Math.hypot(actor.vx, actor.vz);
  if (actor.speed > 0.12) {
    actor.yawTarget = yawFromDir(actor.vx, actor.vz);
  }
}

export function separateCircles(a, b, minDist) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const dist = Math.hypot(dx, dz);
  if (dist >= minDist || dist < 1e-6) return;
  const push = (minDist - dist) * 0.5;
  const nx = dx / dist;
  const nz = dz / dist;
  a.x -= nx * push;
  a.z -= nz * push;
  b.x += nx * push;
  b.z += nz * push;
}

export function inSight(ax, az, bx, bz, radius = SIGHT_RADIUS) {
  const dx = ax - bx;
  const dz = az - bz;
  return dx * dx + dz * dz <= radius * radius;
}

export function hasLineOfSight(grid, x0, z0, x1, z1) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const dist = Math.hypot(dx, dz);
  const steps = Math.max(2, Math.ceil(dist * 6));
  for (let i = 1; i < steps; i += 1) {
    const t = i / steps;
    const x = x0 + dx * t;
    const z = z0 + dz * t;
    if (isWallTile(grid, Math.round(x), Math.round(z))) return false;
  }
  return true;
}

export function findPath(grid, sx, sy, tx, ty) {
  if (!isWalkableTile(grid, sx, sy) || !isWalkableTile(grid, tx, ty)) return [];
  const start = tileKey(sx, sy);
  const goal = tileKey(tx, ty);
  if (start === goal) return [{ x: tx, y: ty }];

  const queue = [{ x: sx, y: sy }];
  const came = new Map([[start, null]]);
  const dirs = [
    [1, 0], [-1, 0], [0, 1], [0, -1],
    [1, 1], [1, -1], [-1, 1], [-1, -1],
  ];

  while (queue.length) {
    const cur = queue.shift();
    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      const key = tileKey(nx, ny);
      if (came.has(key) || !isWalkableTile(grid, nx, ny)) continue;
      if (dx !== 0 && dy !== 0) {
        if (!isWalkableTile(grid, cur.x + dx, cur.y) || !isWalkableTile(grid, cur.x, cur.y + dy)) {
          continue;
        }
      }
      came.set(key, cur);
      if (key === goal) {
        const path = [{ x: tx, y: ty }];
        let walk = cur;
        while (walk) {
          path.push({ x: walk.x, y: walk.y });
          walk = came.get(tileKey(walk.x, walk.y));
        }
        path.reverse();
        return path;
      }
      queue.push({ x: nx, y: ny });
    }
  }
  return [];
}

export function nearestWalkable(grid, x, z) {
  const origin = roundTile(x, z);
  if (isWalkableTile(grid, origin.x, origin.y)) return origin;
  for (let r = 1; r <= 3; r += 1) {
    for (let dy = -r; dy <= r; dy += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        const tx = origin.x + dx;
        const ty = origin.y + dy;
        if (isWalkableTile(grid, tx, ty)) return { x: tx, y: ty };
      }
    }
  }
  return origin;
}

export function inAttackArc(px, pz, yaw, mx, mz, range, arc) {
  const dx = mx - px;
  const dz = mz - pz;
  const dist = Math.hypot(dx, dz);
  if (dist > range || dist < 0.001) return dist <= range;
  const facingX = Math.sin(yaw);
  const facingZ = Math.cos(yaw);
  const dot = (dx / dist) * facingX + (dz / dist) * facingZ;
  return dot >= Math.cos(arc);
}

export function createMonsterActor(id, x, y, stats, kind) {
  return {
    id,
    x,
    z: y,
    vx: 0,
    vz: 0,
    yaw: 0,
    yawTarget: 0,
    speed: 0,
    hp: stats.hp,
    maxHp: stats.maxHp,
    damage: stats.damage,
    kind,
    ai: 'idle',
    telegraph: 0,
    cooldown: 0.4 + (id % 5) * 0.08,
    path: [],
    pathAge: 0,
    hit: 0,
    dying: 0,
    dead: false,
    knockX: 0,
    knockZ: 0,
  };
}
