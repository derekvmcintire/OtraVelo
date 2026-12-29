import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/** @returns {import('vite').Plugin} */
function offlineShell() {
  return {
    name: 'otravelo-offline-shell',
    apply: 'build',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const worker = readFileSync(new URL('./tools/offline-worker.js', import.meta.url), 'utf8');
        const manifestPath = new URL('./public/manifest.webmanifest', import.meta.url);
        const manifestBytes = readFileSync(manifestPath);
        const manifest = JSON.parse(manifestBytes.toString());
        const publicFiles = ['manifest.webmanifest', ...manifest.icons.map(icon => icon.src)];
        const bundledFiles = Object.keys(bundle).filter(file => !file.endsWith('.map')).sort();
        if (!bundle['index.html']) this.error('The offline shell needs the built index.html.');

        const hash = createHash('sha256').update(worker);
        for (const name of bundledFiles) {
          const file = bundle[name];
          hash.update(name).update(file.type === 'asset' ? file.source : file.code);
        }
        for (const name of publicFiles) hash.update(name).update(readFileSync(new URL(name, manifestPath)));

        const build = { version: hash.digest('hex').slice(0, 16), files: [...bundledFiles, ...publicFiles] };
        this.emitFile({ type: 'asset', fileName: 'service-worker.js', source: 'const build = ' + JSON.stringify(build) + ';\n' + worker });
      },
    },
  };
}

export default defineConfig({ plugins: [react(), offlineShell()] });
