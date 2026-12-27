# Supermarket Rush 3D

A first-person supermarket management game for desktop and mobile browsers (Three.js, TypeScript, Vite).

## Build and play
Install dependencies and run `npm run build:single` to generate the self-contained `supermarket-rush.html` from the audited source. Then open that file in a current browser. Rebuild after updating source; generated bundles are not included in this source-only audit package.

## Install and develop
Needs Node.js 22.12 or newer.

    npm install
    npm run dev            # development server with hot reload
    npm run build          # type-check and production build into dist/
    npm run build:single   # also writes supermarket-rush.html
    npm run build:poki     # build with the Poki SDK script, into dist-poki/

## Audit notes
See `docs/BUG_BOUNTY.md` for fixed findings and verification limitations.

## Tests (optional)
Need Python 3, `pip install playwright` and Google Chrome (path is `/usr/bin/google-chrome`; edit the scripts if yours differs).

    npm run build:single && npm run build:poki
    python3 tests/e2e.py       # gameplay, saving, navigation, touch
    python3 tests/poki.py      # Poki SDK event order
    python3 tests/memory.py    # leak check
    python3 tests/balance.py   # economy simulation

## Controls
| Action | Desktop | Touch |
|---|---|---|
| Move | WASD / arrows (up, down) | Joystick: drag on the left side |
| Look | Mouse (click to capture) or drag; left/right arrows | Drag on the right side |
| Use / stock / serve | E or left click (hold to stock) | USE button (hold to stock) |
| Run | Shift | Runner button (toggle) |
| Put box back | Q (inside the stock room) | "Put back" button |
| Order / Stock and prices / Upgrades / Staff | O / I / U / H | Bottom bar |
| Pause | Esc or P | Pause button |

## First day
Pick up a box in the stock room, stock a shelf, open the store at the door sign, serve shoppers at the checkout, and order more stock before you run out.

## Layout
    src/core        game loop and orchestration, input, audio, saving
    src/data        products, upgrades, tuning numbers
    src/systems     state, inventory, economy, delivery, upgrades, checkout, objectives (no 3D code)
    src/world       store layout, meshes, characters, collision and pathfinding
    src/player      first-person movement and targeting
    src/customers   shopper AI, queues, path following
    src/staff       employee AI
    src/ui          HUD and menus
    src/platform    Poki SDK adapter
    tests           browser tests
