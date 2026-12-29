import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AutoModelForTokenClassification, AutoTokenizer, env, type PreTrainedModel, type PreTrainedTokenizer } from '@huggingface/transformers';
import { beforeAll, describe, expect, it } from 'vitest';
import { detect } from '../src/engine/detect';
import { alignTokens } from '../src/engine/ner';
import { findByModel, predict } from '../src/engine/predict';
import { Vault } from '../src/engine/vault';
import { COMPANY_TEXTS, HOLDOUT_NEUTRAL, HOLDOUT_TEXTS, NEUTRAL_TEXTS } from './firmen';

const models = fileURLToPath(new URL('../public/models/', import.meta.url));

// Benötigt `npm run setup`
describe.skipIf(!existsSync(`${models}nym/onnx/model.onnx`))('Echtes Modell mit Regeln', () => {
  let tokenizer: PreTrainedTokenizer;
  let model: PreTrainedModel;
  beforeAll(async () => {
    env.allowRemoteModels = false;
    env.localModelPath = models;
    tokenizer = await AutoTokenizer.from_pretrained('nym');
    model = await AutoModelForTokenClassification.from_pretrained('nym', { dtype: 'fp32' });
  }, 60_000);

  const analyze = (text: string) => findByModel(text, (part) => predict(tokenizer, model, part));

  it.each<[string, string[]]>([
    ['Sehr geehrte Frau Dr. Müller-Lüdenscheidt, hiermit kündige ich, Jürgen Schäfer, die Wohnung in der Goethestraße 12a, 60313 Frankfurt am Main.', ['Müller', 'Lüdenscheidt', 'Jürgen', 'Schäfer', 'Goethe', '12a', '60313', 'Frankfurt']],
    ['Die Weber Maschinenbau GmbH, vertreten durch Geschäftsführer Klaus Weber, beauftragt die Kanzlei Schmidt & Partner in München.', ['Weber', 'Klaus', 'Schmidt', 'München']],
    ['Patientin Erika Mustermann, geb. 12.08.1964, wohnhaft Am Alten Markt 3, 50667 Köln. Behandelnder Arzt: Dr. med. Nguyen Van Minh, Charité Berlin.', ['Erika', 'Mustermann', '1964', 'Alten Markt', '50667', 'Köln', 'Nguyen', 'Minh', 'Charité', 'Berlin']],
    ['Name;Firma;Ort\nPetra Hoffmann;Bäckerei Lange;Bremen\nAyşe Demir;Nordwind Logistik AG;Kiel', ['Petra', 'Hoffmann', 'Lange', 'Bremen', 'Ayşe', 'Demir', 'Nordwind', 'Kiel']],
    ['Gestern hat Lena mit Oleksandr Kovalenko telefoniert. Lena meint, dass Kovalenkos Vertrag bei Siemens ausläuft. 👩‍⚕️ Ihre Kollegin Fatima Al-Sayed weiß Bescheid.', ['Lena', 'Oleksandr', 'Kovalenko', 'Siemens', 'Fatima', 'Sayed']],
    ['{"kunde": {"vorname": "Björn", "nachname": "Østergård", "ort": "Flensburg"}}', ['Björn', 'Østergård', 'Flensburg']],
  ])('%s', async (text, secrets) => {
    const spans = detect(text, (await analyze(text))!);
    const vault = new Vault();
    const out = vault.anonymize(text, spans).map((p) => p.text).join('');
    for (const secret of secrets) expect(out).not.toContain(secret);
    expect(vault.restore(out).parts.map((p) => p.text).join('')).toBe(text);
  });

  it.each([
    ' Hallo', '\n\n\tHallo', '  a <b>x</b> <bos> <pad> [UNK] <mask>', '<bos>', 'a\u0000b \ufeffc\u200bd ▁x', '<table><tr>\t\t  </tr>',
    '한국어 漢字 😀😀\n😀 𝒳 👩‍⚕️', 'q\u0301 \u00a0 … ﬁ', 'a\n b\n  c   \n', '<0x41> e\u0308', '\ud800 x',
  ])('ordnet Sonderzeichen zu: %j', async (text) => {
    const pieces = tokenizer.tokenize(text, { add_special_tokens: true });
    const positions = alignTokens(text, pieces).filter((p) => p !== null);
    expect(positions.map(([start, end]) => text.slice(start, end)).join('')).toBe(text);
  });

  // Früher gingen Firmen in längeren Dokumenten verloren, die einzeln erkannt wurden.
  it.each([
    ['Entwicklungsmenge', COMPANY_TEXTS, NEUTRAL_TEXTS, 0],
    ['Kontrollmenge', HOLDOUT_TEXTS, HOLDOUT_NEUTRAL, 3], // „Hotel“, „Pension“, „Klinikum“ bleiben stehen
  ] as const)('findet Firmen in langen Dokumenten: %s', async (_, texts, neutral, allowed) => {
    const text = texts.map(([sentence], i) => `${sentence} ${neutral[i % neutral.length]}`).join('\n\n');
    const out = new Vault().anonymize(text, detect(text, (await analyze(text))!)).map((p) => p.text).join('');
    const missed = texts.flatMap(([, names]) => names).filter((name) => (name.match(/[\p{L}\p{N}]{2,}/gu) ?? []).some((word) => out.includes(word)));
    expect(missed.length, missed.join(', ')).toBeLessThanOrEqual(allowed);
  });

  it('hält normale Sätze frei von Firmen', async () => {
    for (const text of NEUTRAL_TEXTS) {
      expect(detect(text, (await analyze(text))!).map((s) => text.slice(s.start, s.end)), text).toEqual([]);
    }
  });

  it('lässt sachliche Texte weitgehend unberührt', async () => {
    const text = 'Laut Bundesgesetzbuch beträgt die Kündigungsfrist drei Monate. Die Rechnung ist fällig, die Lieferung erfolgt im Frühjahr. Bitte fassen Sie den Vertrag in fünf Stichpunkten zusammen und erklären Sie die Haftung des Mieters. Der Umsatz stieg um 12 Prozent auf 3,4 Millionen Euro.';
    const spans = detect(text, (await analyze(text))!);
    expect(spans.map((s) => text.slice(s.start, s.end))).toEqual([]);
  });
});
