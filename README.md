# BLOCKVERSE

Made by ShadowArc Games. An original 3D voxel sandbox for web and Android, built with Three.js.
Current version: **Milestone 1**. See [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md).

## Build the APK on GitHub

1. Create a new empty repository on github.com.
2. Upload the contents of this folder so that `package.json` is at the repository root.
   Using git keeps the hidden `.github` folder (drag-and-drop uploads can miss it):

   ```bash
   cd blockverse
   git init -b main
   git add .
   git commit -m "BLOCKVERSE milestone 1"
   git remote add origin https://github.com/YOUR_NAME/YOUR_REPO.git
   git push -u origin main
   ```
3. Open the **Actions** tab and wait for **Android APK** to finish.
4. Open that run, download **blockverse-debug-apk** under *Artifacts*, and unzip it.
5. Copy `app-debug.apk` to your phone and open it. Allow "install unknown apps" when asked.

To rebuild without a push: **Actions → Android APK → Run workflow**.

This is a debug APK, for testing. A Play Store release needs a signed release build.
Each CI run signs with a new debug key, so uninstall the old version before installing a new one.

## AAB for Google Play

Every run also produces **blockverse-aab**. To get a signed one, make an upload key once
(needs Java) and keep the file and passwords safe. Never commit it.

```bash
keytool -genkeypair -v -keystore upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 upload.jks     # macOS: base64 -i upload.jks
```

In **Settings → Secrets and variables → Actions**, add `KEYSTORE_BASE64` (the output above),
`KEYSTORE_PASSWORD`, `KEY_ALIAS` (`upload`) and `KEY_PASSWORD` (same as the keystore password
unless you set a different one). Then run the workflow again.

The package name is `com.shadowarcgames.blockverse`. Google Play does not allow changing it
after the first upload.

## Play in the browser (GitHub Pages)

In **Settings → Pages**, set **Source** to **GitHub Actions**, then run the **GitHub Pages** workflow.

## Run locally (Node 22 or newer)

```bash
npm install
npm run serve          # http://localhost:8080
npm test               # game logic tests
npx playwright install chromium && npm run test:browser
```

## Controls

| Action | Desktop | Touch |
|---|---|---|
| Move | WASD / arrows | left joystick |
| Look | mouse | drag anywhere else |
| Jump / swim up | Space | Jump |
| Sprint | Shift | Sprint (toggle) |
| Crouch | C or Left Ctrl | Crouch (toggle) |
| Break / place | left / right click | Break / Place (hold to repeat) |
| Choose block | 1–9, wheel, middle click | tap the hotbar |
| Pause | Esc | ❚❚ or Android Back |

## Test panel and weather (new)
- Press **T** (or tap **TEST**) in game. Sections: Status, Time and sky, Weather, Lightning, Tornado, Particles, Graphics, Audio, Player and flight.
- **F** toggles test flight. Weather sounds and music are generated live; files in `assets/sounds` (rain, wind, thunder, tornado, birds, night, forest, music_menu) replace them.
- `npm run test:browser` runs the game test and `tests/environment.mjs` (screenshots go to `test-results/`).

## Dragons (new)
- Open the test panel (T), section **Dragons**, spawn one. Walk close, press **E** three times to tame, **E** again to ride.
- Riding: mouse look steers, **W** throttle, **Shift** boost, **Space** climb, **C** dive. Slow down near the ground to land, **E** to dismount. On a phone: the Ride/Feed button appears near a dragon; Jump = climb, Crouch = dive.

## Sounds (3D + echo)
Put your files in `assets/sounds/` (`.ogg`, `.mp3` or `.wav`). Names and fallbacks are in `assets/sounds/README.txt`; `npm run sounds` regenerates it. Variants: `name_1.ogg`, `name_2.ogg`. Use mono, dry files for 3D sounds; the game adds echo itself. Press T in game, section "Sound effects", to test each sound (a dot marks loaded files).

## Biomes (new)
20 biomes with blended borders, vegetation, per-biome fog, particles and sound. M opens the biome map (visited places only). The developer panel (T) has teleport buttons. See docs/BIOMES.md.

## Performance
- Settings: pause menu > Performance (auto optimization, adaptive resolution, battery saver, FPS target, entity distance, background sim). Manual quality choices are never overwritten by AUTO.
- Overlay/graph: T panel > Performance (developer).
- Saves: world edits and player position are stored in IndexedDB; the pause menu has an erase-save button.
- `npm run bench` – CPU mesh benchmark. See `docs/PERFORMANCE.md` for measured numbers and limitations.
