# Save and resume

Code: `src/storage/saves.js` (IndexedDB, batching, atomic writes), `src/storage/session.js` (validation, backup checkpoint, safe restore, world list), wiring in `main.js`.

## What is stored (per world = seed + generator version)
- Changed blocks only, one small record per edited chunk. Terrain is never stored: the seed regenerates it (a different seed can never appear after resuming).
- One meta record: player X/Y/Z, yaw/pitch, swimming/flying/crouching flag, camera view, hotbar blocks + selected slot (the inventory of the creative game), mode, health (null: not implemented), clock/weather, character selection.
- Discoveries (biomes, animals) are stored by their own modules per world id. Settings stay in localStorage.
- Survival, hunger and experience do not exist in the game yet, so they are not saved.

## Safety
- Every write is ONE IndexedDB transaction (all-or-nothing). Meta record = schema version + FNV checksum + the previous valid record (`prev`).
- A damaged or interrupted current record falls back to the previous checkpoint ("Restored from the previous checkpoint"). Records from a newer game are never overwritten. Old v1 records are migrated.
- Unreadable save -> saving stays OFF for the session (an incomplete state never overwrites a valid save). Quota errors keep changes in memory, report once and retry.
- After loading, the saved position is moved out of terrain, swimming positions are kept in the water (never above the surface), a "swimming" save on now-dry ground stands on the ground, a walking save in mid-air drops to the ground.

## When it saves
Block edits (debounced 2 s, max 10 s), inventory/hotbar changes (1.5 s), periodic autosave (15/30/60 s or changes only; Pause menu -> Autosave), page hidden, `pagehide`, `freeze`, Capacitor `pause`, returning to the menu. `navigator.storage.persist()` is requested so Android WebView/browsers do not evict the data.

## Menu
CONTINUE (only if a saved world exists) resumes the last played world. NEW WORLD asks for confirmation when worlds exist; typing the seed of an existing world resumes it. "Saved worlds" lists every world to resume. Starting a new world never deletes another one. "Erase saved world for this seed" removes only that world.

## Tests
`tests/session.test.mjs`, `tests/saves.test.mjs` (node) and `tests/resume.mjs` (browser: save, close page, reopen, CONTINUE restores position/yaw/hotbar/placed block; a corrupted meta record is recovered from the backup).
