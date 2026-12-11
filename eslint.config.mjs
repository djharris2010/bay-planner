// Lint (cleanup, Dec 11): errors only, real bugs only (unused code, undefined names, unreachable code). No style rules.
// CI installs eslint + globals without saving them (see ci.yml), so the app stays dependency-free.
import globals from 'globals';

const rules = {
  'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }],
  'no-undef': 'error',
  'no-unreachable': 'error',
  'no-dupe-keys': 'error',
  'no-redeclare': 'error',
  'no-self-assign': 'error',
  'no-dupe-else-if': 'error',
  'no-duplicate-case': 'error',
};

export default [
  { ignores: ['site/vendor/**', 'analysis/**', 'node_modules/**', '.cache/**', '.osm-backup/**', 'out/**'] },
  { files: ['site/js/**/*.js'], languageOptions: { ecmaVersion: 2022, sourceType: 'script', globals: { ...globals.browser, L: 'readonly', module: 'writable' } }, rules },
  { files: ['site/sw.js'], languageOptions: { ecmaVersion: 2022, sourceType: 'script', globals: { ...globals.serviceworker } }, rules },
  { files: ['**/*.mjs'], languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: { ...globals.node } }, rules },
  // Playwright checks: code inside page.evaluate() runs in the browser.
  { files: ['test/phone-gate.mjs', 'test/smoke.mjs', 'test/sync-browser.mjs'], languageOptions: { globals: { ...globals.node, ...globals.browser, L: 'readonly' } } },
];
