# claudegames
Games made in claude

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
2. Add a 1280x720 `cover.jpg` to that folder, or `covers/<name>.jpg` if the game must ship without image files.
3. Add an entry to `games.js`. The landing page builds its card from that.

## Reuse models

[`workshop`](workshop) holds the models and surfaces of all games, with a picture catalogue and an exporter.
