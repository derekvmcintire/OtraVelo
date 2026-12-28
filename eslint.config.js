import js from '@eslint/js';
import importPlugin from 'eslint-plugin-import';
import tseslint from 'typescript-eslint';

const layers = ['domain', 'application', 'adapters', 'ui', 'bootstrap'];

function excludeLayers(target, allowed) {
  return {
    target: './src/' + target,
    from: layers.filter(layer => !allowed.includes(layer)).map(layer => './src/' + layer),
  };
}

export default tseslint.config(
  { ignores: ['dist/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { import: importPlugin },
    settings: { 'import/resolver': { node: { extensions: ['.ts', '.tsx', '.js', '.jsx'] } } },
    rules: {
      'import/no-restricted-paths': ['error', { zones: [
        excludeLayers('domain', ['domain']),
        excludeLayers('application', ['domain', 'application']),
        excludeLayers('adapters', ['domain', 'application', 'adapters']),
        { target: './src/adapters', from: './src/application', except: ['./ports'] },
        excludeLayers('ui', ['domain', 'application', 'ui']),
        { target: layers.map(layer => './src/' + layer), from: './src/main.tsx' },
      ] }],
    },
  },
);
