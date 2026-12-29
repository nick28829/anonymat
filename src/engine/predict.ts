import type { PreTrainedModel, PreTrainedTokenizer } from '@huggingface/transformers';
import { alignTokens, LABELS, spansFromPredictions, splitSentences, splitText, type TokenPrediction } from './ner';
import type { EntityType, Span } from './types';

/** Führt das Modell auf einem Textabschnitt aus und liefert die Fundstellen. */
export async function predict(tokenizer: PreTrainedTokenizer, model: PreTrainedModel, text: string): Promise<Span[]> {
  const positions = alignTokens(text, tokenizer.tokenize(text, { add_special_tokens: true }));
  const { logits } = await model(tokenizer(text));
  const [, length, classes] = logits.dims as number[];
  if (length !== positions.length) throw new Error('Unerwartete Tokenanzahl');
  const labels = (model.config as unknown as { id2label: Record<number, string> }).id2label;
  const types = Array.from({ length: classes }, (_, k) => LABELS[labels[k].slice(2)]);
  const data = logits.data as Float32Array;

  const tokens: TokenPrediction[] = [];
  positions.forEach((position, i) => {
    if (!position) return;
    const row = data.subarray(i * classes, (i + 1) * classes);
    const max = row.reduce((a, b) => Math.max(a, b), -Infinity);
    const sum = row.reduce((acc, value) => acc + Math.exp(value - max), 0);
    const scores: Partial<Record<EntityType, number>> = {};
    let best = -1;
    row.forEach((value, k) => {
      const type = types[k];
      if (!type) return;
      scores[type] = (scores[type] ?? 0) + Math.exp(value - max) / sum;
      if (best < 0 || value > row[best]) best = k;
    });
    tokens.push({ start: position[0], end: position[1], label: labels[best], scores });
  });
  return spansFromPredictions(text, tokens);
}

/**
 * Prüft den Text zweimal: in Abschnitten (Zusammenhang) und satzweise. In längeren Abschnitten
 * übersieht das Modell viele Firmen, die es im einzelnen Satz sicher erkennt.
 * Bricht mit null ab, sobald onProgress false liefert.
 */
export async function findByModel(
  text: string,
  run: (chunk: string) => Promise<Span[]>,
  onProgress: (done: number, total: number) => boolean | Promise<boolean> = () => true,
): Promise<Span[] | null> {
  const parts = [...splitText(text), ...splitSentences(text)];
  // Gleiche Abschnitte (kurze Texte, wiederholte Zeilen) nur einmal rechnen
  const results = new Map<string, Span[]>();
  const spans: Span[] = [];
  for (const [i, part] of parts.entries()) {
    let found = results.get(part.text);
    if (!found) results.set(part.text, (found = await run(part.text)));
    for (const s of found) spans.push({ ...s, start: s.start + part.offset, end: s.end + part.offset });
    if (!(await onProgress(i + 1, parts.length))) return null;
  }
  return spans;
}
