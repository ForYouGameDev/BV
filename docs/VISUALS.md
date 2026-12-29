# Visual filters and post-processing

Settings menu -> "Visual filters and effects". All changes apply live and are saved (`blockverse.visuals`).

## What exists (tested)
- 15 colour filters (`src/post/presets.js`): Original, Vibrant, Cinematic, Dreamy Pastel, Fantasy Magical, Mystical Blue, Golden Sunset, Teal and Orange, Natural, Autumn Warm, Cold Winter, Retro Vintage, Black and White, Soft Bright, Deep Contrast. Filter strength + saturation/contrast/temperature sliders. Original button restores the unfiltered look.
- Bloom (threshold / intensity / radius / quality, reduced resolution), vignette, film grain, sharpening, chromatic aberration, FXAA-lite, soft highlight shoulder.
- Effects level: Off / Auto (follows Graphics preset) / Very Low .. Ultra / Custom (`TIERS` in `src/post/settings.js`).
- Auto-reduce: frame-time monitor lowers effects in steps (bloom -> sharpen/chroma/AA -> everything) and recovers when the frame is fast again.
- Architecture (`src/post/pipeline.js`): scene -> one render target (half float when available) -> optional bloom (3 small passes) -> one final pass. Targets allocated lazily, resized only when the drawing buffer changes, shared fullscreen triangle + materials, nothing allocated per frame, disposed by `post.dispose()`. When nothing is enabled the original `renderer.render(scene, camera)` path runs unchanged. HUD is DOM, never filtered.

## Test results (software GL, 480x270, headless)
- Neutral pipeline output == direct render in the same frame (mean RGB identical); 14 non-original presets all change the image; Mono is grey; bloom adds light (mean +2.8 RGB) on the test scene; no console errors; settings persist across reload.
- NOT measured: real phone GPU frame times (software GL timings are meaningless).

## Not implemented
SSAO/AO, SSR/water reflections, depth of field, motion blur, light shafts, caustics, time-of-day/biome responsive grading, sunlight/ambient/exposure sliders, per-block selective bloom layers (glow comes from HDR values > threshold; on devices without half-float buffers bloom is less selective).
