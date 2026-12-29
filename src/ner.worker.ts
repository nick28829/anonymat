import { AutoModelForTokenClassification, AutoTokenizer, env, type PreTrainedModel, type PreTrainedTokenizer } from '@huggingface/transformers';
import ortFactory from '../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs?url';
import ortWasm from '../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url';
import { findByModel, predict } from './engine/predict';
import type { Span } from './engine/types';

export type WorkerRequest = { id: number; text: string };
export type WorkerResponse =
  | { kind: 'loading'; percent: number }
  | { kind: 'ready' }
  | { kind: 'failed'; message: string }
  | { kind: 'progress'; id: number; done: number; total: number }
  | { kind: 'result'; id: number; spans: Span[] }
  | { kind: 'error'; id: number; message: string };

const send = (message: WorkerResponse) => postMessage(message);

// Alles kommt vom eigenen Server, nichts von Hugging Face oder einem CDN.
env.allowRemoteModels = false;
env.allowLocalModels = true;
// Muss ein Pfad sein: Absolute URLs behandelt Transformers.js als entfernte Dateien.
env.localModelPath = `${import.meta.env.BASE_URL}models/`;
env.useWasmCache = false;
const wasm = env.backends.onnx.wasm!;
wasm.wasmPaths = { mjs: new URL(ortFactory, self.location.href).href, wasm: new URL(ortWasm, self.location.href).href };
wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;

let tokenizer: PreTrainedTokenizer;
let model: PreTrainedModel;

const ready = (async () => {
  let shown = -1;
  const progress_callback = (info: { status: string; file?: string; loaded?: number; total?: number }) => {
    if (info.status !== 'progress' || !info.file?.endsWith('.onnx') || !info.total) return;
    const percent = Math.floor((100 * (info.loaded ?? 0)) / info.total);
    if (percent !== shown) send({ kind: 'loading', percent: (shown = percent) });
  };
  [tokenizer, model] = await Promise.all([
    AutoTokenizer.from_pretrained('nym'),
    AutoModelForTokenClassification.from_pretrained('nym', { device: 'wasm', dtype: 'fp32', progress_callback }),
  ]);
  await predict(tokenizer, model, 'Aufwärmen.');
  send({ kind: 'ready' });
})();
ready.catch((error) => send({ kind: 'failed', message: String(error?.message ?? error) }));

let queue: Promise<unknown> = ready;
let latest = 0;

onmessage = ({ data: { id, text } }: MessageEvent<WorkerRequest>) => {
  latest = id;
  queue = queue
    .catch(() => {})
    .then(async () => {
      await ready;
      let lastYield = performance.now();
      const spans = await findByModel(text, (part) => predict(tokenizer, model, part), async (done, total) => {
        if (performance.now() - lastYield > 150) {
          send({ kind: 'progress', id, done, total });
          // Neuere Anfragen zwischendurch zustellen lassen
          await new Promise((resolve) => setTimeout(resolve));
          lastYield = performance.now();
        }
        return id === latest;
      });
      if (!spans) return;
      send({ kind: 'result', id, spans });
    })
    .catch((error) => send({ kind: 'error', id, message: String(error?.message ?? error) }));
};
