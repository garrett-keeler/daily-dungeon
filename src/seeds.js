// Seed helpers for Daily Dungeon.
// Floor 1 always uses the base seed so `GET /api/dungeon?seed=42`
// matches `bash dungeon.sh 42`. Later floors mix in the floor number
// so every player still sees the same Floor 2, Floor 3, and so on.

const SEED_PATTERN = /^[0-9]+$/;
const MAX_SEED_DIGITS = 18;
const MAX_FLOOR = 999;

function isNumericSeed(value) {
  return typeof value === 'string' && SEED_PATTERN.test(value) && value.length <= MAX_SEED_DIGITS;
}

function dailySeed(now = new Date()) {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const day = String(now.getUTCDate()).padStart(2, '0');
  return `${year}${month}${day}`;
}

function parseSeed(value) {
  if (value === undefined || value === null || value === '') {
    return dailySeed();
  }
  if (!isNumericSeed(String(value))) {
    return null;
  }
  return String(value);
}

function parseFloor(value) {
  if (value === undefined || value === null || value === '') {
    return 1;
  }
  if (!SEED_PATTERN.test(String(value))) {
    return null;
  }
  const floor = Number(value);
  if (!Number.isInteger(floor) || floor < 1 || floor > MAX_FLOOR) {
    return null;
  }
  return floor;
}

function seedForFloor(baseSeed, floor) {
  if (floor <= 1) {
    return String(baseSeed);
  }
  // Keep the result numeric so dungeon.sh still accepts it.
  const mixed = BigInt(baseSeed) * 1000003n + BigInt(floor);
  return mixed.toString();
}

module.exports = {
  SEED_PATTERN,
  MAX_FLOOR,
  isNumericSeed,
  dailySeed,
  parseSeed,
  parseFloor,
  seedForFloor,
};
