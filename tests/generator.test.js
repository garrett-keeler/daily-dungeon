const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const path = require('node:path');
const { parseDungeonOutput } = require('../src/dungeon');
const { dailySeed, parseSeed, parseFloor, seedForFloor } = require('../src/seeds');

const SCRIPT = path.join(__dirname, '..', 'dungeon.sh');

function runGenerator(seed) {
  return execFileSync('bash', [SCRIPT, seed], { encoding: 'utf8' });
}

describe('dungeon.sh', () => {
  it('prints the same map twice for seed 42', () => {
    const first = runGenerator('42');
    const second = runGenerator('42');
    assert.equal(first, second);
    assert.match(first, /^Daily Dungeon \| Seed: 42 \| Floor 1\n/);
  });

  it('exits non-zero for an invalid seed', () => {
    const result = spawnSync('bash', [SCRIPT, 'abc'], { encoding: 'utf8' });
    assert.notEqual(result.status, 0);
  });

  it('parses into a 40x20 grid with start and exit', () => {
    const parsed = parseDungeonOutput(runGenerator('42'));
    assert.equal(parsed.width, 40);
    assert.equal(parsed.height, 20);
    assert.equal(parsed.grid.length, 20);
    assert.equal(parsed.grid[0].length, 40);
    assert.equal(parsed.grid[parsed.start.y][parsed.start.x], 'S');
    assert.equal(parsed.grid[parsed.exit.y][parsed.exit.x], 'E');
  });
});

describe('seeds', () => {
  it('builds the UTC daily seed as YYYYMMDD', () => {
    const seed = dailySeed(new Date('2026-12-19T04:27:00Z'));
    assert.equal(seed, '20261219');
  });

  it('rejects non-numeric seeds and keeps floor 1 on the base seed', () => {
    assert.equal(parseSeed('42'), '42');
    assert.equal(parseSeed('42;rm'), null);
    assert.equal(parseFloor('2'), 2);
    assert.equal(parseFloor('0'), null);
    assert.equal(seedForFloor('42', 1), '42');
    assert.equal(seedForFloor('42', 2), seedForFloor('42', 2));
    assert.notEqual(seedForFloor('42', 2), '42');
  });
});
