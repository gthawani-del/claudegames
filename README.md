# Ekdum Games
Free 3D browser games. The landing page is `index.html`, built from `games.js`.

| Game | Folder | About |
|---|---|---|
| Delivery Challenge | [`games/delivery-challenge`](games/delivery-challenge) | three.js street race: steal the parcel and deliver it first, on three Mumbai maps |
| Surf | [`games/surf`](games/surf) | WebGL 2 surfing: stay ahead of the break for 45 seconds |
| Santa Mech | [`games/santa-mech`](games/santa-mech) | WebGL 2 brawler: protect the tree from three waves of robots |
| Raftaar: Nau Duniya | [`games/raftaar`](games/raftaar) | WebGL 2 arcade racer: cross nine worlds before the clock runs out |

## Run locally

No build step. Serve the repo and open http://localhost:8000:

```bash
python3 -m http.server
```

## Add a game

1. Put it in `games/<name>/` with its own `index.html`, using relative paths.
2. Add its art to `covers/`: `<name>-tall.webp` (720x960, the lower third calm for the title) and `<name>-wide.webp` (1600x760, the left half calm).
3. Add an entry to `games.js` with `<name>` as its `id`. The banner, the poster and the Continue row come from that.

## Reuse models

[`workshop`](workshop) holds the models and surfaces of all games, with a picture catalogue and an exporter.
