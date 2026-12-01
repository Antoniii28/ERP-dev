import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
const root = resolve(import.meta.dirname, '..'),
  mobile = join(root, 'apps/mobile');
const packageText = readFileSync(join(mobile, 'package.json'), 'utf8'),
  appText = readFileSync(join(mobile, 'app.json'), 'utf8');
const hash = createHash('sha256')
  .update(packageText + appText)
  .digest('hex')
  .slice(0, 10);
const target = join(root, '.qa-android', 'native-' + hash);
const metadata = join(target, '.jafora-qa-project.json');
const requireMobile = createRequire(join(mobile, 'package.json'));
const expoRoot = dirname(requireMobile.resolve('expo/package.json'));
const expoPackage = JSON.parse(readFileSync(join(expoRoot, 'package.json'), 'utf8')) as {
  version: string;
  bin: { expo: string };
};
const expoCli = join(expoRoot, expoPackage.bin.expo);
if (existsSync(target) && !existsSync(metadata))
  throw new Error('El destino ya existe y no tiene marcador de QA. No se sobrescribe.');
if (!existsSync(target)) {
  mkdirSync(target, { recursive: true });
  writeFileSync(
    metadata,
    JSON.stringify(
      { purpose: 'JAFORA isolated Android QA', hash, expo: expoPackage.version },
      null,
      2,
    ),
  );
  writeFileSync(join(target, 'package.json'), packageText);
  writeFileSync(join(target, 'app.json'), appText);
  cpSync(join(mobile, 'assets'), join(target, 'assets'), { recursive: true, errorOnExist: true });
  for (const name of ['tsconfig.json', 'index.ts', 'App.tsx'])
    if (existsSync(join(mobile, name))) cpSync(join(mobile, name), join(target, name));
  symlinkSync(join(mobile, 'src'), join(target, 'src'), 'junction');
  symlinkSync(join(mobile, 'node_modules'), join(target, 'node_modules'), 'junction');
}
const run = (command: string, args: string[], cwd: string) =>
  new Promise<void>((resolveRun, reject) => {
    const child = spawn(command, args, {
      cwd,
      stdio: 'inherit',
      windowsHide: true,
      env: { ...process.env, CI: '1' },
    });
    child.once('error', reject);
    child.once('exit', (code) =>
      code === 0 ? resolveRun() : reject(new Error('El comando terminó con código ' + code)),
    );
  });
// Caché de Metro PROPIA de cada proyecto nativo de QA: la caché global de %TEMP% reutilizaba
// transformaciones (ruta de la app de Expo Router) de otro proyecto y embebía un bundle antiguo.
writeFileSync(
  join(target, 'metro.config.js'),
  [
    "const path = require('path');",
    "const { getDefaultConfig } = require('expo/metro-config');",
    "const { FileStore } = require('metro-cache');",
    'const config = getDefaultConfig(__dirname);',
    "config.cacheStores = [new FileStore({ root: path.join(__dirname, '.metro-cache') })];",
    'module.exports = config;',
    '',
  ].join('\n'),
);
const ready = join(target, '.prebuild-complete');
if (!existsSync(ready)) {
  await run(
    process.execPath,
    [
      '--import',
      pathToFileURL(join(root, 'scripts/expo-windows-glob.mjs')).href,
      expoCli,
      'prebuild',
      '--platform',
      'android',
      '--no-install',
      '--skip-dependency-update',
      'react,react-native',
    ],
    target,
  );
}
writeFileSync(ready, expoPackage.version + '\n');
// Bound both staging and object paths: generated native modules have deep source trees.
if (process.platform === 'win32') {
  const gradleFile = join(target, 'android/app/build.gradle');
  const source = readFileSync(gradleFile, 'utf8');
  const withoutQa = source.replace(
    /\n\/\/ JAFORA QA native paths begin[\s\S]*?\/\/ JAFORA QA native paths end\n?/g,
    '',
  );
  const staging = join(root, '.qa-android/cxx', hash).replaceAll('\\', '/');
  writeFileSync(
    gradleFile,
    withoutQa +
      '\n// JAFORA QA native paths begin\nandroid {\n  externalNativeBuild { cmake { buildStagingDirectory file("' +
      staging +
      '") } }\n  defaultConfig { externalNativeBuild { cmake { arguments "-DCMAKE_OBJECT_PATH_MAX=240" } } }\n}\n' +
      // La caché de Metro conservaba la ruta de la app de un proyecto nativo anterior (bundle antiguo en el APK).
      'react { extraPackagerArgs = ["--reset-cache"] }\n// JAFORA QA native paths end\n',
  );
}
const sdk =
  process.env.ANDROID_HOME ??
  (process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'Android/Sdk') : undefined);
if (sdk && existsSync(sdk))
  writeFileSync(
    join(target, 'android', 'local.properties'),
    'sdk.dir=' + sdk.replaceAll('\\', '/') + '\n',
  );
writeFileSync(
  join(root, '.qa-android', 'active-project.json'),
  JSON.stringify({ target, hash, expo: expoPackage.version }, null, 2),
);
console.warn(
  'Proyecto nativo de QA: ' +
    target +
    ' (Expo ' +
    expoPackage.version +
    '). Android original conservado.',
);
// Release autónomo: el bundle JS queda embebido y la app no depende de Metro.
// HTTP sin cifrar solo se permite hacia loopback (uso por USB con `adb reverse`), nunca hacia Internet.
const release = process.argv.includes('--release');
// Destino de la compilación (JAFORA_ANDROID_TARGET):
//  - production (por omisión): API pública por HTTPS; sin ninguna excepción de tráfico sin cifrar.
//  - demo: demo local por USB (`adb reverse`) en 127.0.0.1. NO sirve en un teléfono sin el PC.
//  - emulator: emulador de Android (10.0.2.2 es el alias del PC y no existe fuera del emulador).
// Antes, cualquier release sin variable quedaba apuntando a 127.0.0.1 (demo): en un teléfono eso es el propio
// teléfono y la app mostraba «No hay conexión con JAFORA».
const buildTarget = process.env.JAFORA_ANDROID_TARGET ?? 'production';
if (!['production', 'demo', 'emulator'].includes(buildTarget)) throw new Error('JAFORA_ANDROID_TARGET debe ser production, demo o emulator');
const emulatorQa = buildTarget === 'emulator';
const demoUsb = buildTarget === 'demo';
const apkLabel = emulatorQa ? 'emulator-qa' : demoUsb ? 'demo-usb' : 'produccion';
// La URL de producción vive en un solo lugar: el valor por omisión del cliente móvil.
const productionApi = /\?\? '(https:\/\/[^']+)'/.exec(readFileSync(join(mobile, 'src/lib/api.ts'), 'utf8'))?.[1];
if (!productionApi) throw new Error('No se encontró la URL de producción en apps/mobile/src/lib/api.ts');
if (release) {
  // Expo Router no descubre rutas a través de la junction de src al empaquetar el release:
  // se reemplaza el enlace (rmdir elimina solo el enlace, nunca el origen) por una copia real.
  const srcLink = join(target, 'src');
  if (lstatSync(srcLink).isSymbolicLink()) {
    if (process.platform === 'win32') await run(process.env.ComSpec ?? 'cmd.exe', ['/d', '/c', 'rmdir', srcLink], target);
    else unlinkSync(srcLink);
  } else rmSync(srcLink, { recursive: true, force: true });
  cpSync(join(mobile, 'src'), srcLink, { recursive: true });
  if (!existsSync(join(srcLink, 'app', 'index.tsx'))) throw new Error('Copia de src incompleta');
  const resXml = join(target, 'android/app/src/main/res/xml');
  mkdirSync(resXml, { recursive: true });
  writeFileSync(
    join(resXml, 'jafora_network_security.xml'),
    // Producción: todo el tráfico cifrado (HTTPS) con los certificados del sistema; sin excepciones.
    '<?xml version="1.0" encoding="utf-8"?>\n<network-security-config>\n  <base-config cleartextTrafficPermitted="false" />\n' +
      (demoUsb || emulatorQa
        ? '  <domain-config cleartextTrafficPermitted="true">\n    <domain includeSubdomains="false">127.0.0.1</domain>\n    <domain includeSubdomains="false">localhost</domain>\n' +
          (emulatorQa ? '    <domain includeSubdomains="false">10.0.2.2</domain>\n' : '') +
          '  </domain-config>\n'
        : '') +
      '</network-security-config>\n',
  );
  const manifestFile = join(target, 'android/app/src/main/AndroidManifest.xml');
  const manifest = readFileSync(manifestFile, 'utf8');
  if (!manifest.includes('jafora_network_security'))
    writeFileSync(
      manifestFile,
      manifest.replace('<application ', '<application android:networkSecurityConfig="@xml/jafora_network_security" '),
    );
  if (emulatorQa) process.env.EXPO_PUBLIC_API_URL = 'http://10.0.2.2:4000/api/v1';
  else if (demoUsb) process.env.EXPO_PUBLIC_API_URL ??= 'http://127.0.0.1:4000/api/v1';
  else {
    process.env.EXPO_PUBLIC_API_URL ??= productionApi;
    if (!process.env.EXPO_PUBLIC_API_URL.startsWith('https://')) throw new Error('Un release de producción exige una API HTTPS');
  }
  // El bundle embebido debe regenerarse siempre (Gradle no detecta cambios de variables ni de la copia de src).
  for (const stale of ['android/app/build/generated/assets/react/release/index.android.bundle', 'android/app/build/intermediates/assets/release/mergeReleaseAssets/index.android.bundle'])
    rmSync(join(target, stale), { force: true });
  if (!/^(https:\/\/|http:\/\/(127\.0\.0\.1|localhost|10\.0\.2\.2)(:\d+)?\/)/.test(process.env.EXPO_PUBLIC_API_URL))
    throw new Error('EXPO_PUBLIC_API_URL debe usar HTTPS o loopback (127.0.0.1) para el release');
  console.warn('Release: API embebida ' + process.env.EXPO_PUBLIC_API_URL);
}
if (process.argv.includes('--build')) {
  const architectures = process.env.JAFORA_ANDROID_ARCHS ?? 'arm64-v8a';
  if (
    !architectures
      .split(',')
      .every((value) => ['arm64-v8a', 'x86_64', 'armeabi-v7a', 'x86'].includes(value))
  )
    throw new Error('Arquitectura Android no válida');
  const task = release ? ':app:assembleRelease' : ':app:assembleDebug';
  if (process.platform !== 'win32')
    await run(
      './gradlew',
      [task, '--no-daemon', '--max-workers=2', '-PreactNativeArchitectures=' + architectures],
      join(target, 'android'),
    );
  else
    await run(
      process.env.ComSpec ?? 'cmd.exe',
      [
        '/d',
        '/s',
        '/c',
        '.\\gradlew.bat ' + task + ' --no-daemon --max-workers=2 -PreactNativeArchitectures=' + architectures,
      ],
      join(target, 'android'),
    );
  if (release) {
    const built = join(target, 'android/app/build/outputs/apk/release/app-release.apk');
    // Fecha y hora en el nombre: nunca se reutiliza ni se sobrescribe un APK anterior.
    const now = new Date();
    const stamp = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('') + '-' + String(now.getHours()).padStart(2, '0') + String(now.getMinutes()).padStart(2, '0');
    const version = (JSON.parse(appText) as { expo: { version: string } }).expo.version;
    const destination = join(root, '.qa-android/release', 'JAFORA-ERP-v' + version + '-' + stamp + '-' + apkLabel + '.apk');
    // El bundle embebido debe provenir de ESTE proyecto nativo (no de una caché de otro).
    const mapFile = join(target, 'android/app/build/generated/sourcemaps/react/release/index.android.bundle.map');
    if (!existsSync(mapFile)) throw new Error('Falta el sourcemap del bundle; no se puede verificar su origen');
    {
      // Con caché propia, Metro usa rutas relativas al proyecto (/src/...). Se rechaza cualquier ruta de OTRO proyecto nativo.
      const sources = (JSON.parse(readFileSync(mapFile, 'utf8')) as { sources: string[] }).sources.filter((x) => /\/src\/(screens|ui|app)\//.test(x));
      const foreign = sources.filter((x) => /native-[0-9a-f]{10}\//.test(x) && !x.includes('native-' + hash + '/'));
      if (!sources.length || foreign.length) throw new Error('Bundle con código de otro proyecto nativo: ' + foreign.slice(0, 3).join(', '));
      console.warn('Bundle verificado: ' + sources.length + ' módulos de la app desde native-' + hash);
    }
    {
      // La URL efectiva debe estar en el bundle embebido; en producción no puede quedar ninguna dirección local.
      const bundle = readFileSync(join(target, 'android/app/build/generated/assets/react/release/index.android.bundle'));
      if (!bundle.includes(Buffer.from(process.env.EXPO_PUBLIC_API_URL!))) throw new Error('El bundle no contiene la API esperada ' + process.env.EXPO_PUBLIC_API_URL);
      // Se busca una API local (…/api/v1). Expo incluye «http://localhost:8081» como servidor de desarrollo
      // por omisión (getDevServer); no es una API de JAFORA ni se usa en release.
      if (!demoUsb && !emulatorQa && /http:\/\/(127\.0\.0\.1|localhost|10\.0\.2\.2)(:\d+)?\/api\/v1/.test(bundle.toString('latin1')))
        throw new Error('El bundle de producción contiene una API local');
      console.warn('API embebida verificada en el bundle: ' + process.env.EXPO_PUBLIC_API_URL);
    }
    mkdirSync(dirname(destination), { recursive: true });
    if (existsSync(destination)) throw new Error('Ya existe ' + destination + '; no se sobrescribe.');
    cpSync(built, destination, { errorOnExist: true, force: false });
    const digest = createHash('sha256').update(readFileSync(destination)).digest('hex');
    writeFileSync(
      join(root, '.qa-android/release', emulatorQa ? 'latest-emulator-qa.json' : demoUsb ? 'latest-demo-usb.json' : 'latest-produccion.json'),
      JSON.stringify({ apk: destination, sha256: digest, architectures, apiUrl: process.env.EXPO_PUBLIC_API_URL, builtAt: new Date().toISOString() }, null, 2),
    );
    console.warn('APK release: ' + destination + ' sha256=' + digest);
  }
}