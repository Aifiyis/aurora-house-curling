# LANTERN CURLING — source layout

- `main.js` — game state, stone physics (friction, curl, collisions), the AI
  skip (draw / guard / freeze / takeout), input, synthesized WebAudio, HUD,
  title/end banners, and the staged screenshot scenes (`?shot=cover|aim|score|title`).
- `aurora-art.js` — presentation layer: palette, the two top-down sweepers
  scrubbing ahead of a running stone, the wide aurora brush trail they paint,
  and the coloured score pills (end / hammer / score readable at a glance).
- `../assets/arena.jpg`, `../assets/stone.jpg` — painted arena backdrop and
  red-handle stone hero art, drawn under/over the canvas sheet.
- `../index.html` — offline static entry, one 1280×720 canvas, no network.
