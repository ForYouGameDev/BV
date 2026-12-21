# Sun and moon shadows

Pause menu > Graphics details > Shadows: Off / Low (24 m) / Medium (40 m) / High (64 m). Default: Off on VERY LOW and LOW, Low on MEDIUM, Medium on HIGH, High on ULTRA.

How it stays cheap (`src/sky/shadows.js`, shader part in `src/world/streamer.js`):
- One depth map around the player, drawn from the sun (day) or the moon (night, weaker). Only terrain blocks (including leaves) cast shadows. Flowers, water, dragons and the player do not cast shadows.
- The map is not redrawn every frame. It is redrawn when the light has moved 1.2-2.6 degrees (at most once every 3-6 s), when the player walked a third of the way to the map edge, or after chunk changes (new chunks wait 0.6 s, your own building/breaking 0.12 s).
- A new light direction is drawn into a second map and cross-faded over 2.5-3 s, so shadows glide. If the clock is set by hand (more than 25 degrees) it snaps.
- Texel snapping: shadow edges do not crawl while walking.
- Sun shadow fades out at dusk, the direction changes while it is invisible, then the moon shadow fades in. Overcast weather weakens shadows; underground they are off; deep night without moon light has none.
- Redraws are skipped while frames are slow (>50 ms). Automatic optimisation lowers the tier from level 3 and turns shadows off from level 5.
- The light never goes lower than about 14 degrees, so shadows are never endless streaks.

Tests: `tests/shadows.test.mjs` (stub renderer: redraw counts, smooth fades, dusk hand-over, snapping, optimisation levels). Browser run: shadows draw, no shader errors, about 5 redraws a minute while standing still.

Limits: measured only on software rendering; **GPU cost on phones is unknown**. Shadows have no soft penumbra beyond 3x3 filtering, leaves cast as full cubes, and baked ambient darkness under trees adds to the shadow.

## Trees
Trees still cast shadows on the ground, but by default leaves, logs and mushroom caps do not get shadow darkening themselves (Graphics details > "Shadows also on trees and leaves" turns it on). Shadow darkness has its own slider.
