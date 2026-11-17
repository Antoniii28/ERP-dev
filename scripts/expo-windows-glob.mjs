// Build-only compatibility for Expo config plugins passing Windows paths as glob patterns.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
if (process.platform === 'win32') {
  const tinyglobby = require('tinyglobby');
  const normalize = (value) => {
    if (typeof value === 'string')
      return /^[A-Za-z]:\\/.test(value) ? value.replaceAll('\\', '/') : value;
    if (Array.isArray(value)) return value.map(normalize);
    if (value && typeof value === 'object' && 'patterns' in value)
      return { ...value, patterns: normalize(value.patterns) };
    return value;
  };
  for (const method of ['glob', 'globSync']) {
    const original = tinyglobby[method];
    tinyglobby[method] = (input, options) => original(normalize(input), options);
  }
}
