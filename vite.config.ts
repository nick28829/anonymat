import { defineConfig } from 'vitest/config';
import { readFileSync } from 'node:fs';

// Eine einzige Quelle für die Sicherheits-Header: public/_headers (Netlify-/Cloudflare-Format).
const headers = Object.fromEntries(
  readFileSync(new URL('./public/_headers', import.meta.url), 'utf8')
    .split('\n')
    .filter((line) => /^\s+\S+:/.test(line))
    .map((line) => [line.slice(0, line.indexOf(':')).trim(), line.slice(line.indexOf(':') + 1).trim()]),
);

export default defineConfig({
  server: { headers },
  preview: { headers },
  worker: { format: 'es' },
  build: { target: 'es2024', chunkSizeWarningLimit: 1500, license: { fileName: 'third-party-licenses.md' } },
  optimizeDeps: { exclude: ['@huggingface/transformers', 'onnxruntime-web'] },
});
