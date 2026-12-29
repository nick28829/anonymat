import { expect, it } from 'vitest';
import { detect } from '../src/engine/detect';
import { PRIORITY, type Span } from '../src/engine/types';

it('verarbeitet lange Texte mit tausenden Fundstellen flüssig', () => {
  const line = 'Herr Kovalenko wohnt in Kiel und arbeitet bei Siemens. Die Rechnung folgt morgen.\n';
  const text = line.repeat(1500);
  const spans: Span[] = [];
  for (let i = 0; i < 1500; i++) {
    for (const [value, type] of [['Kovalenko', 'PERSON'], ['Kiel', 'ORT'], ['Siemens', 'FIRMA']] as const) {
      const start = i * line.length + line.indexOf(value);
      spans.push({ start, end: start + value.length, type, priority: PRIORITY.model });
    }
  }
  const started = performance.now();
  expect(detect(text, spans)).toHaveLength(4500);
  const ms = performance.now() - started;
  console.log(`detect: ${Math.round(ms)} ms`);
  expect(ms).toBeLessThan(1000);
});
