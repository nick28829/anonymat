// Lädt das NER-Modell in einer festgeschriebenen Version nach public/models,
// damit die App es vom eigenen Server ausliefert und nie einen Dritten kontaktiert.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = 'Wismut/nym-pii-multilingual-small';
const REVISION = '4348999cd3c2e20c49615e9af7c6bbb45b64cd85';
// Quelle → Ziel (Layout, das Transformers.js erwartet)
const FILES = {
  'config.json': 'config.json',
  'tokenizer.json': 'tokenizer.json',
  'tokenizer_config.json': 'tokenizer_config.json',
  'int8/model_int8.onnx': 'onnx/model.onnx',
};
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const target = join(root, 'public/models/nym');
const lockPath = join(root, 'scripts/model-checksums.json');

const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex');
const lock = JSON.parse(await readFile(lockPath, 'utf8').catch(() => '{}'));

await Promise.all(
  Object.entries(FILES).map(async ([source, name]) => {
    const path = join(target, name);
    const existing = await readFile(path).catch(() => null);
    if (existing && lock[name] === sha256(existing)) return console.log(`✓ ${name} (vorhanden)`);

    const response = await fetch(`https://huggingface.co/${REPO}/resolve/${REVISION}/${source}`);
    if (!response.ok) throw new Error(`${source}: HTTP ${response.status}`);
    const data = Buffer.from(await response.arrayBuffer());
    const hash = sha256(data);
    if (lock[name] && lock[name] !== hash) throw new Error(`${name}: Prüfsumme stimmt nicht überein`);
    lock[name] = hash;
    await mkdir(dirname(path), { recursive: true });
    await writeFile(`${path}.part`, data);
    await rename(`${path}.part`, path);
    console.log(`✓ ${name} (${(data.length / 1e6).toFixed(1)} MB)`);
  }),
);
await writeFile(lockPath, JSON.stringify(lock, null, 2) + '\n');
