# Santa Mech — project readme

A single-file browser game. Santa rides a giant armoured mech through a snowy night city, stomping and punching robots, protecting the tree and Mira. Built in raw WebGL2 with no Three.js and no external models, textures or audio files. Everything is generated in code.

## Status (honest)

- Playable in desktop and simulated mobile browsers (headless Chrome with SwiftShader).
- NOT tested on a real iPhone or Android phone.
- Sound is synthesised and produces signal in tests, but has NOT been listened to by a human.
- Balance was tuned with simulated runs, not real players.
- Not photoreal. No Blender models are included; the look comes from lighting, shaders and procedural geometry.

## Files

- `index.html` — the built game. Open it in a browser (or host it on any static host). This is the only file needed to play.
- `src/shell.html` — HTML/CSS shell: title, buttons (play, skip, pause, mute, quit, again), HUD and touch-control markup.
- `src/1_engine.js` — WebGL2 renderer: PBR-style BRDF, procedural sky, shadow map, planar reflections, fur shells, bloom, composite (chromatic aberration, vignette, grain, hurt tint).
- `src/2_models.js` — mesh builder (boxes, bevels, lofts, ellipsoids, tori, hair/beard strands) and the models: Santa, three robot kinds, Mira, city, tree, cars, debris.
- `src/3_rig.js` — 28-bone skeleton, 2-bone IK for legs and arms, procedural walk cycle, pose table and blending, visor emotion.
- `src/4_audio.js` — WebAudio synthesis: SFX set and two-track music sequencer (traditional tunes).
- `src/5_game.js` — game state, waves, enemy state machine, boss, revive cinematic, camera scripts, HUD, input (keyboard, touch), boot.
- `src/test.html` — minimal test page.
- `build.sh` — concatenates the `src/` modules into `index.html`. It works from any folder.

## Controls

- Desktop: WASD / arrows move, J punch, K stomp, L beam, Shift dash, Esc / P pause.
- Touch: virtual stick on the left, drag to look, four action buttons.

## Build

    bash games/santa-mech/build.sh

Edit files in `src/`, then rebuild. Do not edit `index.html` directly.

## Planned enhancements (full list, prioritised)

Priority key: P0 = blocks a good first impression or a real play session; P1 = big gain in fun or clarity; P2 = polish; P3 = nice to have.

### P0 — verify and fix before anything else
1. Real-device test on an iPhone and a mid-tier Android (performance, touch, camera, audio). Every result so far is from simulated browsers.
2. Sound check by a human with headphones and a phone speaker. Confirm the mix and that music is audible.
3. iOS silent-mode check. Game audio may be muted by the silent switch; decide whether to accept that or add an unlock path.
4. Quality-tier auto-downgrade check on a real phone. It currently drops the render scale after about 14 s of heavy load; confirm it does not look broken.

### P0 — audio
5. Rebalance the mix: bring the big hits (slam, boom, hit) down, duck the battle music under them, and raise music slightly.
6. Add ducking: music volume dips briefly when a large impact plays.
7. Voiced lines for Mira and Santa (about 8–10 short lines). Record on a phone, then add them. Add a robotic effect on Santa's voice.
8. Add a short sting for wave clears and a distinct sound for the revive.

### P1 — combat and feel
9. Tap-to-lock aim assist. Aim was an original complaint and is the most likely cause of mobile quitting.
10. Hitstop (very short freeze on heavy hits) to make impacts read clearly.
11. Screen shake tied to stomp and boss attacks, with a strength cap so it does not hurt readability.
12. Clearer enemy telegraphs: a visible wind-up colour or ground marker before each big attack.
13. Dodge window indicator for the boss attack, so players learn timing.
14. Combo multiplier shown on the HUD with a short decay bar.

### P1 — camera
15. Camera wall-avoidance is in place; test it in the city corners on a phone and add a fallback view if a corner still traps the camera.
16. A "lock to boss" camera toggle for the boss fight.

### P1 — balance and content
17. Five-person playtest. Record where players die or quit, then tune only those waves or enemies.
18. Add a tutorial wave that teaches punch, stomp and beam in order, with one prompt each.
19. Difficulty setting (easy / normal / hard) that changes enemy HP and damage only.
20. A fourth enemy kind for variety in later waves.

### P2 — presentation
21. Title screen with a short animated camera orbit of Santa before Play.
22. Victory and defeat screens with a time, combo and rescue summary.
23. Better damage-number readability (contrast outline, short fade).
24. Snow and light-trail particle tuning for the night city.
25. Subtle screen-space ambient occlusion toggle for high-quality devices.

### P2 — accessibility and UX
26. Remappable touch-button layout (left-handed option).
27. Reduced-motion option that turns off shake, grain and chromatic aberration.
28. Colour-blind-safe enemy colours (use shape or pattern as well as colour).
29. Text size setting for captions.

### P2 — performance (only if real-device tests show a need)
30. Lower shadow-map size on low tier.
31. Merge more static geometry to reduce draw calls.
32. Reduce fur shell count on low tier.

### P3 — longer-term
33. Blender-made hero model for Santa, replacing the procedural mech (needs Blender on the author's machine; not available in the build sandbox). Use `blender-real-human` only if a human figure is needed.
34. Music: an original track in place of the traditional tunes, if the licence or identity requires it.
35. Leaderboard or local best-time record.
36. Installable home-screen version (manifest and offline cache).
37. Localisation of captions and HUD text.

## Known issues

- Sound has not been heard by a person; the mix may be too loud on hits and may drown the music.
- Some camera framings were tuned in simulated runs only.
- Balance numbers come from simulated runs and may not match human play.
- On very old phones the shader load may be too heavy; the tier system should downgrade, but this is untested.

## Credits and licences

- All code is original to this project.
- Christmas carols "God Rest Ye Merry" and "Silent Night" are traditional public-domain melodies; the synthesised arrangements are original.
- Fonts (Saira Condensed, Big Shoulders Display) load from Google Fonts under their open licences.
