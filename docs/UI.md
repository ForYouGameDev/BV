# UI system (milestone 1)

## Audit (what existed)
Main menu (nav, new world, characters, settings, credits), pause menu (one long panel: view distance, volume, camera, character, swimming, graphics, dragon, performance, visuals, map), HUD (hotbar, crosshair, debug line, toast, prompt, touch controls, dragon buttons), survival panel, building panel, test panel, biome map. Problems found: pause menu was one long mixed list (autosave and creature volume hidden inside the swimming section), native `confirm()` for destructive action, no accessibility options, no touch-button size/opacity, inconsistent colours.

## Done and tested (tests/ui.test.mjs, tests/ui.mjs)
- Design tokens (`:root` in style.css): colours, radius, spacing, button height, durations, shadow; ivory text, navy panels, turquoise highlights, gold primary actions, red only for danger.
- Reusable components `src/ui/kit.js`: `confirmDialog` (Esc / tap outside cancels, danger style), `createTabs`.
- Pause settings regrouped into tabs by `src/ui/settings-ui.js`: Graphics, Performance, Controls, Audio, Gameplay, Access. Existing controls were moved (same ids and handlers); a test confirms a moved slider still changes the game.
- New real settings (saved in `bv.ui`, restored on reload, reset buttons): menu/hotbar size, text size, high contrast, reduce motion (also follows the OS setting), simple panels (no blur), touch button size and opacity, show/hide FPS line and crosshair.
- Erase-world confirmation uses the new dialog.
- Browser test: 6 tabs each show exactly one pane, no horizontal overflow at 360x640, 640x360, 412x915, 1280x720, settings persist after reload, no console errors.

## Not done yet (honest)
Main menu redesign, world/character selection cards, inventory search/filters, crafting categories/quantity, building tool groups and tooltips, HUD health/hunger restyle, notification queue with icons, drag-and-drop inventory, custom touch-control positioning, keyboard navigation audit, real-phone testing. Not all small-screen panels (survival, building, test) were re-laid out.
