import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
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
      '") } }\n  defaultConfig { externalNativeBuild { cmake { arguments "-DCMAKE_OBJECT_PATH_MAX=240" } } }\n}\n// JAFORA QA native paths end\n',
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
if (process.argv.includes('--build')) {
  const architectures = process.env.JAFORA_ANDROID_ARCHS ?? 'arm64-v8a';
  if (
    !architectures
      .split(',')
      .every((value) => ['arm64-v8a', 'x86_64', 'armeabi-v7a', 'x86'].includes(value))
  )
    throw new Error('Arquitectura Android no válida');
  if (process.platform !== 'win32')
    await run(
      './gradlew',
      [
        ':app:assembleDebug',
        '--no-daemon',
        '--max-workers=2',
        '-PreactNativeArchitectures=' + architectures,
      ],
      join(target, 'android'),
    );
  else
    await run(
      process.env.ComSpec ?? 'cmd.exe',
      [
        '/d',
        '/s',
        '/c',
        'gradlew.bat :app:assembleDebug --no-daemon --max-workers=2 -PreactNativeArchitectures=' +
          architectures,
      ],
      join(target, 'android'),
    );
}
