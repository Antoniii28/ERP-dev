import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve, basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';
it('bounds Expo Windows package discovery to the requested native directory', () => {
  const base = resolve('.qa-android');
  mkdirSync(base, { recursive: true });
  const fixture = mkdtempSync(join(base, 'glob-fixture-'));
  try {
    const java = join(fixture, 'android', 'app', 'src', 'main', 'java', 'com', 'synthetic');
    mkdirSync(java, { recursive: true });
    writeFileSync(join(java, 'MainApplication.kt'), 'package com.synthetic');
    const pattern = join(fixture, 'android/app/src/main/java/**/MainApplication.@(java|kt)');
    const missing = join(fixture, 'android/app/src/debug/java/**/*.@(java|kt)');
    const output = execFileSync(
      process.execPath,
      [
        '--import',
        pathToFileURL(resolve('scripts/expo-windows-glob.mjs')).href,
        '-e',
        `const {globSync}=require('tinyglobby'); console.log(JSON.stringify([globSync(process.argv[1]),globSync(process.argv[2])]));`,
        pattern,
        missing,
      ],
      { cwd: process.cwd(), encoding: 'utf8', timeout: 10000, windowsHide: true },
    );
    const [files, absent] = JSON.parse(output) as [string[], string[]];
    expect(files).toHaveLength(1);
    expect(resolve(files[0]!).replaceAll('\\', '/')).toBe(
      join(java, 'MainApplication.kt').replaceAll('\\', '/'),
    );
    expect(absent).toEqual([]);
  } finally {
    const absolute = resolve(fixture);
    if (dirname(absolute) !== base || !basename(absolute).startsWith('glob-fixture-'))
      throw new Error('Unsafe fixture cleanup target');
    rmSync(absolute, { recursive: true });
  }
}, 15000);
