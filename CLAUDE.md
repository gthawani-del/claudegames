# claudegames

## Feature freeze

No new features until the retention test.

Approved exceptions:

- **Surfing mode** (`games/surf`), approved by the project owner on 2026-12-26 as a new feature. The exception covers this mode only.
- **Landing page redesign** (`index.html`, `games.js`, `covers/`) as Ekdum Games, approved by the project owner on 2026-12-26. It covers the banner, the Continue row and the posters. Not covered: garage, changeable controls, accounts, search.
- **Ekdum link** (`.ekdum`) on the start screen of every game, back to the landing page, approved by the project owner on 2026-12-26.
- **Delivery Challenge: gears and speedometer, comic falls, Vimal ki pichkari, chappal hits** (`games/delivery-challenge`), approved by the project owner on 2026-12-26.

## Surf (`games/surf`)

- No libraries, build step, asset files or network requests. `index.html` plus `js/`, and it must open from disk. Its card image is in `covers/` for that reason.
- The wave formula exists twice: `js/wave.js` (physics) and the `SEA` shader in `js/render.js` (picture). Change both together, or the board leaves the water.
- `js/wave.js` and `js/sim.js` never call `Math.random()`. The same seed and inputs must give the same score.
- The simulation runs in fixed 1/60 s steps, whatever the display rate.
