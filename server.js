// Daily Dungeon web server.
// One process serves the browser game and the JSON API.
// Every map comes from: bash dungeon.sh <seed>

const path = require('path');
const express = require('express');
const { parseSeed, parseFloor, seedForFloor, dailySeed } = require('./src/seeds');
const { runDungeonScript } = require('./src/dungeon');

const PORT = Number(process.env.PORT) || 3000;

function createApp() {
  const app = express();

  app.get('/healthz', (_req, res) => {
    res.status(200).type('text/plain').send('OK');
  });

  app.get('/api/dungeon', async (req, res) => {
    const seed = parseSeed(req.query.seed);
    const floor = parseFloor(req.query.floor);

    if (seed === null) {
      res.status(400).json({ error: 'Seed must match ^[0-9]+$' });
      return;
    }
    if (floor === null) {
      res.status(400).json({ error: 'Floor must be a positive integer' });
      return;
    }

    const floorSeed = seedForFloor(seed, floor);

    try {
      const dungeon = await runDungeonScript(floorSeed);
      res.json({
        seed,
        floor,
        floorSeed,
        dailySeed: dailySeed(),
        header: dungeon.header,
        width: dungeon.width,
        height: dungeon.height,
        grid: dungeon.grid,
        start: dungeon.start,
        exit: dungeon.exit,
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Failed to generate dungeon' });
    }
  });

  // Serve Three.js from node_modules so Skin: 3D works offline, in Docker, and in CI
  // without a CDN or a frontend bundler. three.module.js imports ./three.core.js.
  app.use(
    '/vendor/three',
    express.static(path.join(__dirname, 'node_modules/three/build'), {
      fallthrough: false,
      setHeaders(res, filePath) {
        if (filePath.endsWith('.js')) {
          res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
        }
      },
    })
  );

  app.use(express.static(path.join(__dirname, 'public')));

  return app;
}

if (require.main === module) {
  const app = createApp();
  app.listen(PORT, () => {
    console.log(`Daily Dungeon running at http://localhost:${PORT}`);
  });
}

module.exports = { createApp };
