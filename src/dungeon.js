// Runs Garrett's dungeon.sh and turns its text map into JSON.
// The bash script stays the source of truth for every floor layout.

const { execFile } = require('child_process');
const path = require('path');
const { isNumericSeed } = require('./seeds');

const SCRIPT_PATH = path.join(__dirname, '..', 'dungeon.sh');
const WIDTH = 40;
const HEIGHT = 20;
const TILES = new Set(['#', '.', 'S', 'E', 'M', 'L']);

function parseDungeonOutput(stdout) {
  const lines = String(stdout).replace(/\r/g, '').replace(/\n$/, '').split('\n');
  if (lines.length !== HEIGHT + 1) {
    throw new Error(`Expected a header plus ${HEIGHT} map rows, got ${lines.length} lines`);
  }

  const header = lines[0];
  const grid = lines.slice(1);

  for (let y = 0; y < HEIGHT; y += 1) {
    const row = grid[y];
    if (row.length !== WIDTH) {
      throw new Error(`Row ${y} should be ${WIDTH} tiles wide`);
    }
    for (const tile of row) {
      if (!TILES.has(tile)) {
        throw new Error(`Unknown tile "${tile}" in dungeon output`);
      }
    }
  }

  const start = findTile(grid, 'S');
  const exit = findTile(grid, 'E');
  if (!start || !exit) {
    throw new Error('Dungeon map is missing a start (S) or exit (E)');
  }

  return { header, width: WIDTH, height: HEIGHT, grid, start, exit };
}

function findTile(grid, symbol) {
  for (let y = 0; y < grid.length; y += 1) {
    const x = grid[y].indexOf(symbol);
    if (x !== -1) {
      return { x, y };
    }
  }
  return null;
}

function runDungeonScript(seed) {
  if (!isNumericSeed(String(seed))) {
    return Promise.reject(new Error('Seed must be numeric'));
  }

  // execFile does not invoke a shell, and the seed is already digits-only.
  return new Promise((resolve, reject) => {
    execFile(
      'bash',
      [SCRIPT_PATH, String(seed)],
      { timeout: 5000, maxBuffer: 64 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          const detail = stderr || error.message;
          reject(new Error(`dungeon.sh failed: ${detail}`));
          return;
        }
        try {
          resolve(parseDungeonOutput(stdout));
        } catch (parseError) {
          reject(parseError);
        }
      }
    );
  });
}

module.exports = {
  WIDTH,
  HEIGHT,
  SCRIPT_PATH,
  parseDungeonOutput,
  runDungeonScript,
};
