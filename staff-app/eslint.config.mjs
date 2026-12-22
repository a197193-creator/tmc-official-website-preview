import js from '@eslint/js';
import globals from 'globals';
export default [
  { ignores: ['node_modules/**'] },
  js.configs.recommended,
  { languageOptions: { globals: globals.node } },
  { files: ['editor.js', 'cloud/client/*.js', 'verification/*.mjs'], languageOptions: { globals: globals.browser } },
];
