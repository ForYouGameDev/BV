/** Run after `npx cap add android`: landscape, full screen, icon and splash. */
import { copyFile, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const main = 'android/app/src/main';
const appId = JSON.parse(await readFile('capacitor.config.json', 'utf8')).appId;

const manifestPath = `${main}/AndroidManifest.xml`;
let manifest = await readFile(manifestPath, 'utf8');
if (!manifest.includes('android:screenOrientation')) {
  if (!manifest.includes('<activity')) throw new Error('No <activity> in AndroidManifest.xml');
  manifest = manifest.replace('<activity', '<activity\n            android:screenOrientation="sensorLandscape"');
  await writeFile(manifestPath, manifest);
}

await writeFile(`${main}/java/${appId.replaceAll('.', '/')}/MainActivity.java`, `package ${appId};

import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (!hasFocus) return;
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat bars =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        bars.hide(WindowInsetsCompat.Type.systemBars());
    }
}
`);

const gradlePath = 'android/app/build.gradle';
const { version } = JSON.parse(await readFile('package.json', 'utf8'));
let gradle = await readFile(gradlePath, 'utf8');
if (!/versionCode \d+/.test(gradle)) throw new Error('versionCode not found in build.gradle');
gradle = gradle.replace(/versionCode \d+/, `versionCode ${Number(process.env.GITHUB_RUN_NUMBER ?? 1)}`)
  .replace(/versionName "[^"]*"/, `versionName "${version}"`);
await writeFile(gradlePath, gradle);

// Placeholder launcher icon and splash. Removing the adaptive XML makes Android use the PNGs.
const res = `${main}/res`;
for (const dir of await readdir(res)) {
  if (dir === 'mipmap-anydpi-v26') { await rm(path.join(res, dir), { recursive: true }); continue; }
  for (const file of await readdir(path.join(res, dir))) {
    const target = path.join(res, dir, file);
    if (dir.startsWith('mipmap-') && /^ic_launcher(_round)?\.png$/.test(file)) await copyFile('assets/icons/icon.png', target);
    if (dir.startsWith('drawable') && file === 'splash.png') await copyFile('assets/icons/splash.png', target);
  }
}
console.log('Android project patched.');
