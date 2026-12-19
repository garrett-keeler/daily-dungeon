# Daily Dungeon

Daily Dungeon is a browser roguelike powered by [`dungeon.sh`](./dungeon.sh), a seeded Bash map generator. The same numeric seed always prints the same 40×20 dungeon. Today's **Daily Dungeon** seed is the UTC date as `YYYYMMDD`, so every player explores the same Floor 1 on a given day.

This repo is being built in public: the Bash script stays the real generator, and the web app runs it instead of rewriting the algorithm in JavaScript.

## How `dungeon.sh` powers the browser app

1. The player opens the site. The Node server serves the static files in `public/`.
2. The browser asks `GET /api/dungeon?seed=<num>&floor=<num>`.
3. The server checks that the seed matches `^[0-9]+$`, then runs:

   ```bash
   bash dungeon.sh <seed>
   ```

4. Floor 1 uses the base seed, so `seed=42` matches `bash dungeon.sh 42`. Later floors mix the base seed with the floor number, so Floor 2 is also deterministic.
5. The server parses the header plus the 40×20 grid and returns JSON. The frontend draws the map, fog of war, combat, loot, and stairs.

`dungeon.sh` still works on its own:

```bash
bash dungeon.sh 42
```

## Play

- The game opens in `Skin: 3D`. The Skin button cycles `Terminal → 2D → 3D`. Terminal shows the whole 40×20 map. 2D zooms in on the art tiles. 3D builds a Three.js dungeon from the same `dungeon.sh` grid.
- In `Skin: 3D`, move freely with WASD, arrows, or the analog joystick. Walls use circle collision with corner sliding. Press Space, click the 3D view, or tap Attack to swing a sword arc.
- Terminal and 2D still move `@` tile by tile. Switching skins snaps the 3D hero to `Math.round` tile coordinates so the other skins stay in sync.
- `#` walls block movement.
- Fog of war hides unexplored tiles, dims tiles you have already seen, and lights tiles near you. Toggle Fog off for a full-map demo.
- In Terminal and 2D, bump `M` or press Space / Attack to fight. You strike first; a surviving monster hits back. Nearby monsters chase you after each turn.
- In 3D, monsters pursue in real time, telegraph a swing, then strike on a cooldown so you can dodge and kite.
- Sound is procedural Web Audio. Use Sound: On / Off in the toolbar.
- Step on `L` to collect gold or a healing potion.
- Step on `E` to descend to the next floor.
- Reach 0 HP and the run ends. Retry starts the same seed again.

## Run locally

You need Node.js 18+ and Bash.

```bash
npm install
npm start
```

Then open [http://localhost:3000](http://localhost:3000).

Useful checks:

```bash
curl http://localhost:3000/healthz
curl "http://localhost:3000/api/dungeon?seed=42"
npm test
```

`GET /healthz` returns `200 OK` so a Raspberry Pi or uptime monitor can probe the process later.

## Run with Docker

The image installs Bash so `dungeon.sh` can run inside the container.

```bash
docker build -t daily-dungeon .
docker run --rm -p 3000:3000 daily-dungeon
```

Then open [http://localhost:3000](http://localhost:3000).

## API

| Route | What it does |
| --- | --- |
| `GET /healthz` | Returns `200 OK` |
| `GET /api/dungeon` | Today's UTC daily seed, Floor 1 |
| `GET /api/dungeon?seed=42&floor=1` | Seed 42, Floor 1 |
| `GET /api/dungeon?seed=42&floor=2` | Seed 42, Floor 2 (derived map seed) |

Invalid seeds return HTTP 400.

## Project layout

```
dungeon.sh          # seeded Bash map generator (source of truth)
server.js           # Express server: API + static files
src/dungeon.js      # runs dungeon.sh and parses the map
src/seeds.js        # daily seed, validation, per-floor seeds
public/             # browser game (HTML, CSS, JS, 3D renderer)
public/renderer3d.js  # Three.js dungeon, PBR stone, follow camera
public/models3d.js    # sculpted knight, monsters, chests, stairs, sconces
public/action3d.js    # free-roam collision, pathing, and 3D combat helpers
public/sfx.js         # procedural Web Audio cues
tests/              # generator and API tests
Dockerfile
.github/workflows/ci.yml
```
