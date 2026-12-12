import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const androidDir = path.join(root, 'android');
const appMainDir = path.join(androidDir, 'app', 'src', 'main');
const manifestPath = path.join(appMainDir, 'AndroidManifest.xml');
const javaRootDir = path.join(appMainDir, 'java');
const pluginSourcePath = path.join(root, 'android-native', 'EchoWifiPlugin.java');

if (!fs.existsSync(androidDir)) {
  console.error('Folder android/ tidak ditemukan. Jalankan "npx cap add android" terlebih dahulu.');
  process.exit(1);
}

// 1. Cari MainActivity.java di dalam android/app/src/main/java
function findMainActivity(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findMainActivity(fullPath);
      if (found) return found;
    } else if (entry.name === 'MainActivity.java') {
      return fullPath;
    }
  }
  return null;
}

const mainActivityPath = findMainActivity(javaRootDir);
if (!mainActivityPath) {
  console.error('MainActivity.java tidak ditemukan di android/app/src/main/java');
  process.exit(1);
}

const mainActivityDir = path.dirname(mainActivityPath);
let mainActivityCode = fs.readFileSync(mainActivityPath, 'utf8');
const packageMatch = mainActivityCode.match(/package\s+([a-zA-Z0-9_.]+);/);
const packageName = packageMatch ? packageMatch[1] : 'com.echofs.absensi';

// 2. Salin EchoWifiPlugin.java dengan package yang sesuai MainActivity
let pluginCode = fs.readFileSync(pluginSourcePath, 'utf8');
pluginCode = pluginCode.replace(/^package\s+[a-zA-Z0-9_.]+;/, `package ${packageName};`);
fs.writeFileSync(path.join(mainActivityDir, 'EchoWifiPlugin.java'), pluginCode, 'utf8');

// 3. Daftarkan EchoWifiPlugin di MainActivity.java sebelum super.onCreate
if (!mainActivityCode.includes('registerPlugin(EchoWifiPlugin.class)')) {
  if (mainActivityCode.includes('super.onCreate(savedInstanceState);')) {
    mainActivityCode = mainActivityCode.replace(
      'super.onCreate(savedInstanceState);',
      'registerPlugin(EchoWifiPlugin.class);\n        super.onCreate(savedInstanceState);'
    );
  } else {
    mainActivityCode = mainActivityCode.replace(
      'public class MainActivity extends BridgeActivity {',
      `public class MainActivity extends BridgeActivity {\n    @Override\n    public void onCreate(Bundle savedInstanceState) {\n        registerPlugin(EchoWifiPlugin.class);\n        super.onCreate(savedInstanceState);\n    }`
    );
  }
  fs.writeFileSync(mainActivityPath, mainActivityCode, 'utf8');
}

// 4. Tambahkan izin Kamera, Wi-Fi, dan Lokasi ke AndroidManifest.xml
let manifest = fs.readFileSync(manifestPath, 'utf8');
const requiredPermissions = [
  '<uses-permission android:name="android.permission.CAMERA" />',
  '<uses-permission android:name="android.permission.ACCESS_WIFI_STATE" />',
  '<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
  '<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />',
  '<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />',
  '<uses-feature android:name="android.hardware.camera" android:required="false" />',
  '<uses-feature android:name="android.hardware.wifi" android:required="false" />',
];

const missingPermissions = requiredPermissions.filter((perm) => {
  const nameMatch = perm.match(/android:name="([^"]+)"/);
  return nameMatch ? !manifest.includes(nameMatch[1]) : !manifest.includes(perm);
});

if (missingPermissions.length > 0) {
  manifest = manifest.replace(
    '</manifest>',
    `    ${missingPermissions.join('\n    ')}\n</manifest>`
  );
  fs.writeFileSync(manifestPath, manifest, 'utf8');
}

console.log(`Konfigurasi Android selesai (package: ${packageName}).`);
