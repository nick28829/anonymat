import { PRIORITY, type EntityType, type Span } from './types';
import { trimStopWords } from './words';

/** Modell-Label → Kategorie. Nicht aufgeführte Label (Alter, Land, Uhrzeit …) bleiben stehen. */
export const LABELS: Record<string, EntityType> = {
  GIVEN_NAME: 'PERSON', SURNAME: 'PERSON', COMPANY_NAME: 'FIRMA',
  STREET_NAME: 'ADRESSE', STREET_ADDRESS: 'ADRESSE', BUILDING_NUMBER: 'ADRESSE', SECONDARY_ADDRESS: 'ADRESSE',
  ZIP_CODE: 'PLZ', CITY: 'ORT', EMAIL: 'EMAIL', PHONE: 'TELEFON', FAX_NUMBER: 'TELEFON', USERNAME: 'BENUTZER',
  DATE_OF_BIRTH: 'GEBURTSDATUM', DATE: 'DATUM', IBAN: 'IBAN', SWIFT_BIC: 'BIC', CREDIT_DEBIT_CARD: 'KARTE',
  ACCOUNT_NUMBER: 'KONTO', ROUTING_NUMBER: 'KONTO', TAX_ID: 'STEUERNUMMER', SSN: 'VERSICHERTENNUMMER',
  PASSPORT: 'AUSWEIS', DRIVERS_LICENSE: 'AUSWEIS', GOVERNMENT_ID: 'AUSWEIS', LICENSE_PLATE: 'KENNZEICHEN',
  CUSTOMER_ID: 'NUMMER', EMPLOYEE_ID: 'NUMMER', MEDICAL_RECORD_NUMBER: 'NUMMER', URL: 'URL', MAC_ADDRESS: 'IP',
  PASSWORD: 'GEHEIM', API_KEY: 'GEHEIM', PIN: 'GEHEIM', CVV: 'GEHEIM',
};

const NAME_TYPES = new Set<EntityType>(['PERSON', 'FIRMA', 'ORT', 'ADRESSE']);
/** Bei Namen lieber zu viel als zu wenig markieren. */
const NAME_THRESHOLD = 0.25;
const OTHER_THRESHOLD = 0.6;

export interface TokenPrediction {
  start: number;
  end: number;
  label: string;
  scores: Partial<Record<EntityType, number>>;
}

/**
 * Ordnet Tokenizer-Stücke ihren Zeichenpositionen im Text zu. Das erste und letzte Stück sind <bos> und <eos>.
 * „▁“ steht für ein Leerzeichen. Am Textanfang und nach Steuer-Tokens wie Zeilenumbrüchen fügt der
 * Tokenizer es auch dann ein, wenn im Text keines steht.
 */
export function alignTokens(text: string, pieces: string[]): ([number, number] | null)[] {
  const encoder = new TextEncoder();
  const matches = (piece: string, at: number) =>
    text.slice(at, at + piece.length).replaceAll('▁', ' ') === piece.replaceAll('▁', ' ');
  const gapAt = (at: number) => /^\s*/.exec(text.slice(at, at + 100))![0].length;
  let position = 0;
  let pendingBytes = 0;
  const positions = pieces.map((piece, index): [number, number] | null => {
    if (index === 0 || index === pieces.length - 1) return null;
    const start = position;
    if (matches(piece, position)) position += piece.length;
    else if (/^<0x[0-9A-F]{2}>$/.test(piece)) {
      // Unbekannte Zeichen kommen als einzelne UTF-8-Bytes.
      if (pendingBytes === 0) {
        const char = String.fromCodePoint(text.codePointAt(position) ?? 32);
        pendingBytes = encoder.encode(char).length;
        position += char.length;
      }
      pendingBytes--;
    } else if (piece.startsWith('▁') && matches(piece.slice(1), position)) position += piece.length - 1;
    else if (matches(piece, position + gapAt(position))) position += gapAt(position) + piece.length; // <mask> schluckt Leerraum davor
    else throw new Error('Tokenizer und Text sind nicht deckungsgleich');
    return [start, position];
  });
  if (position !== text.length) throw new Error('Tokenizer und Text sind nicht deckungsgleich');
  return positions;
}

const GAPS: Partial<Record<EntityType, RegExp>> = {
  PERSON: /^(?: |[-'’]|\. ?)$/,
  FIRMA: /^(?: |[-'’.]| ?[&+] ?|\. )$/,
  ADRESSE: /^(?: |[-./]|\. | [-–] )$/,
  ORT: /^(?: |-|\/)$/,
};
const DEFAULT_GAP = /^[ ./:@_+()-]{1,2}$/;

/** Fasst Token-Vorhersagen zu ganzen Wörtern und Wortgruppen zusammen. */
export function spansFromPredictions(text: string, tokens: TokenPrediction[]): Span[] {
  const spans: (Span & { lastLabel: string })[] = [];
  let first = 0;
  for (const word of text.matchAll(/[\p{L}\p{M}\p{N}]+/gu)) {
    const start = word.index;
    const end = start + word[0].length;
    while (first < tokens.length && tokens[first].end <= start) first++;
    const totals = new Map<EntityType, number>();
    let strongest = 0;
    let label = '';
    for (let i = first; i < tokens.length && tokens[i].start < end; i++) {
      let mass = 0;
      for (const [type, score] of Object.entries(tokens[i].scores) as [EntityType, number][]) {
        totals.set(type, (totals.get(type) ?? 0) + score);
        mass += score;
      }
      strongest = Math.max(strongest, mass);
      label ||= tokens[i].label;
    }
    const type = [...totals].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (!type || strongest < (NAME_TYPES.has(type) ? NAME_THRESHOLD : OTHER_THRESHOLD)) continue;

    const previous = spans.at(-1);
    const newPerson = label === 'B-GIVEN_NAME' && previous?.lastLabel.endsWith('SURNAME');
    if (previous?.type === type && !newPerson && (GAPS[type] ?? DEFAULT_GAP).test(text.slice(previous.end, start))) {
      previous.end = end;
      previous.lastLabel = label;
    } else {
      spans.push({ start, end, type, priority: PRIORITY.model, lastLabel: label });
    }
  }
  return spans.flatMap(({ lastLabel: _, ...span }) => {
    if (NAME_TYPES.has(span.type)) [span.start, span.end] = trimStopWords(text, span.start, span.end);
    // „Blauwal Business-Team“ → „Blauwal“
    if (span.type === 'FIRMA') span.end -= /(?<=\p{Lu}.*)\s+(?:[\p{L}]+-)?(?:Team|Kundenservice|Kundendienst|Support|Newsletter)$/u.exec(text.slice(span.start, span.end))?.[0].length ?? 0;
    // „Zalando und wechsle“ → „Zalando“
    if (span.type === 'FIRMA') span.end -= /(?<=\p{Lu}.*)(?:\s+\p{Ll}[\p{L}\p{M}]*)+$/u.exec(text.slice(span.start, span.end))?.[0].length ?? 0;
    const value = text.slice(span.start, span.end);
    if (value.length < 2) return [];
    // Reine Zahlen sind meist Beträge. Echte PINs findet die Regel über „PIN:“.
    if (span.type === 'GEHEIM' && /^\d+$/.test(value)) return [];
    if (span.type === 'ADRESSE' ? !/\p{L}/u.test(value) : !NAME_TYPES.has(span.type) && !['GEHEIM', 'URL', 'BENUTZER', 'EMAIL'].includes(span.type) && !/\d/.test(value)) return [];
    return [span];
  });
}

/** Teilt lange Texte an Absatz- oder Satzgrenzen. */
export function splitText(text: string, limit = 1500): { offset: number; text: string }[] {
  const chunks: { offset: number; text: string }[] = [];
  let offset = 0;
  while (offset < text.length) {
    let end = Math.min(offset + limit, text.length);
    if (end < text.length) {
      const window = text.slice(offset, end);
      const cut = [/\n\s*\n/g, /\n/g, /[.!?]\s/g, /\s/g]
        .map((pattern) => [...window.matchAll(pattern)].at(-1))
        .find((match) => match && match.index > limit / 3);
      if (cut) end = offset + cut.index + cut[0].length;
      else if (/[\uD800-\uDBFF]/.test(text[end - 1])) end--;
    }
    if (text.slice(offset, end).trim()) chunks.push({ offset, text: text.slice(offset, end) });
    offset = end;
  }
  return chunks;
}

const ABBREVIATION = /(?:^|[\s(.])(?:\p{L}|\d{1,2}|Dr|Prof|Dipl|Ing|med|jur|Hr|Fr|St|Nr|Str|Tel|Abs|Art|geb|ca|bzw|vgl|ggf|inkl|zzgl|evtl|Co|Mio|Mrd)\.$/u;

/** Teilt in Zeilen und Sätze, ohne nach Abkürzungen wie „Dr.“ zu trennen. */
export function splitSentences(text: string): { offset: number; text: string }[] {
  const sentences: { offset: number; text: string }[] = [];
  let offset = 0;
  const push = (end: number) => {
    // Leerzeichen am Rand verändern die Vorhersagen des Modells spürbar
    const sentence = text.slice(offset, end);
    if (sentence.trim()) sentences.push({ offset: offset + sentence.length - sentence.trimStart().length, text: sentence.trim() });
    offset = end;
  };
  for (const match of text.matchAll(/\n+|[.!?]["“»)]*[ \t]+/g)) {
    const isLineBreak = match[0][0] === '\n';
    if (isLineBreak || !ABBREVIATION.test(text.slice(Math.max(offset, match.index - 12), match.index + 1))) push(match.index + match[0].length);
  }
  push(text.length);
  return sentences.flatMap((s) => splitText(s.text).map((part) => ({ offset: s.offset + part.offset, text: part.text })));
}
