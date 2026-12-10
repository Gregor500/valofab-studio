import globals from 'globals';
import react from 'eslint-plugin-react';

export default [
  { ignores: ['src/**/vendor/**', 'dist/**', 'node_modules/**', 'tests/**', 'validation/**'] },
  {
    files: ['src/**/*.js', 'src/**/*.jsx'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser, ...globals.worker, ...globals.node },
    },
    plugins: { react },
    rules: {
      'no-undef': 'error',
      'no-dupe-args': 'error',
      'no-dupe-keys': 'error',
      'no-unreachable': 'error',
      'react/jsx-no-undef': 'error',
    },
  },
];
