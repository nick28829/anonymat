import { findByRules } from './rules';
import { PRIORITY, type EntityType, type Span } from './types';
import { isStopWord } from './words';

export interface ManualTerm {
  value: string;
  type: EntityType;
}

const LEGAL_SUFFIX = /[\s,]+(?:gGmbH|GmbH|UG|AG|SE|KGaA|KG|OHG|GbR|PartG|mbB|e\.\s?V\.|e\.\s?K\.|eG|Ltd|Inc|LLC)(?![\p{L}\p{N}]).*$/u;
export const companyCore = (value: string): string => value.replace(LEGAL_SUFFIX, '').trim();

const GENERIC_WORD =
  /^(?:deutsche[rsn]?|erste[rs]?|neue[rs]?|allgemeine|bank|bahn|post|studio|agentur|kanzlei|hotel|pension|gasthaus|klinik(?:um|en)?|praxis|verein|stiftung|gruppe|group|werkstatt|stadtwerke|sparkasse|volksbank|elektro|auto|bau|haus|firma|team|business|digital|media|global|international|euro(?:pean)?|german|united|general|the|\p{L}+(?:betrieb|handel|haus|erei|service|technik|versicherung|gesellschaft|kasse))$/iu;

/** Kennzeichnendes Wort einer Firma: „Kranich Verpackungen“ → „Kranich“, „Studio Nordlicht“ → „Nordlicht“ */
export function companyShortName(value: string): string | null {
  const words = companyCore(value).split(/\s+/);
  if (words.length < 2) return null;
  const word = words.slice(0, 2).find((w) => !GENERIC_WORD.test(w));
  return word && word.length >= 4 && /^\p{Lu}[\p{L}\p{N}-]+$/u.test(word) && !isStopWord(word) ? word : null;
}

const MAIL_PROVIDERS = /^(?:gmail|googlemail|gmx|web|outlook|hotmail|live|yahoo|icloud|me|mac|aol|proton|protonmail|posteo|mailbox|freenet|online|arcor|t-online|example|beispiel|mail|email|info|kontakt|shop|service|support)$/i;

/** Aus „info@nordwind-logistik.example“ folgt, dass „Nordwind Logistik“ im Text eine Firma ist. */
function companiesFromDomains(text: string): Span[] {
  const names = new Set<string>();
  for (const [, host] of text.matchAll(/(?:@|https?:\/\/|www\.)((?:[\p{L}\p{N}-]+\.)+\p{L}{2,})/giu)) {
    const labels = host.toLowerCase().split('.');
    const name = labels.at(-2)!;
    if (name.length >= 4 && !MAIL_PROVIDERS.test(name) && !GENERIC_WORD.test(name) && !isStopWord(name)) names.add(name);
  }
  return [...names].flatMap((name) => {
    const pattern = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}@./-])${name.split('-').map(escape).join('[ -]?')}(?=['’]?s?(?![\\p{L}\\p{M}\\p{N}@]|[.-][\\p{L}\\p{N}]))`, 'giu');
    return [...text.matchAll(pattern)]
      .filter((m) => /^\p{Lu}/u.test(m[0]))
      .map((m) => ({ start: m.index, end: m.index + m[0].length, type: 'FIRMA' as const, priority: PRIORITY.model - 5 }));
  });
}

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function occurrences(text: string, value: string, type: EntityType, priority: number): Span[] {
  const source = value.trim().split(/\s+/).map(escape).join('\\s+');
  if (!source) return [];
  // Genitiv-s bleibt außerhalb der Fundstelle: „Schäfers“ → „[…]s“
  const genitive = ['PERSON', 'FIRMA', 'ORT'].includes(type) ? "(?=['’]?s?(?![\\p{L}\\p{M}\\p{N}]))" : '(?![\\p{L}\\p{M}\\p{N}])';
  const pattern = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${source}${genitive}`, 'gu');
  return [...text.matchAll(pattern)].map((m) => ({ start: m.index, end: m.index + m[0].length, type, priority }));
}

/** Löst Überschneidungen auf. Reste schwächerer Treffer bleiben erhalten, damit nichts durchrutscht. */
export function resolve(text: string, candidates: Span[]): Span[] {
  // Immer nach Position sortiert und überschneidungsfrei
  const accepted: Span[] = [];
  const firstEndingAfter = (position: number) => {
    let low = 0;
    let high = accepted.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (accepted[middle].end <= position) low = middle + 1;
      else high = middle;
    }
    return low;
  };
  const sorted = [...candidates].sort(
    (a, b) => b.priority - a.priority || b.end - b.start - (a.end - a.start) || a.start - b.start,
  );
  for (const candidate of sorted) {
    const overlapping: Span[] = [];
    for (let i = firstEndingAfter(candidate.start); i < accepted.length && accepted[i].start < candidate.end; i++) overlapping.push(accepted[i]);
    const twin = overlapping.find(
      (s) => s.type === candidate.type && s.priority < PRIORITY.context && candidate.priority > PRIORITY.propagated,
    );
    const others = overlapping.filter((s) => s !== twin);
    const merged = twin
      ? { ...twin, start: Math.min(twin.start, candidate.start), end: Math.max(twin.end, candidate.end) }
      : candidate;

    const pieces: Span[] = [];
    let cursor = merged.start;
    for (const other of others) {
      if (other.end <= cursor || other.start >= merged.end) continue;
      if (other.start > cursor) pieces.push({ ...merged, start: cursor, end: other.start });
      cursor = Math.max(cursor, other.end);
    }
    if (cursor < merged.end) pieces.push({ ...merged, start: cursor });

    if (twin) accepted.splice(accepted.indexOf(twin), 1);
    for (const piece of pieces) {
      const value = text.slice(piece.start, piece.end);
      const lead = /^[\s,;:./()-]*/.exec(value)![0].length;
      const tail = /[\s,;:/(-]*$/.exec(value)![0].length;
      const start = pieces.length > 1 || piece.start !== merged.start ? piece.start + lead : piece.start;
      const end = pieces.length > 1 || piece.end !== merged.end ? piece.end - tail : piece.end;
      if (end - start < 2 && end - start < merged.end - merged.start) continue;
      if (end > start) accepted.splice(firstEndingAfter(start), 0, { ...piece, start, end });
    }
  }
  return accepted;
}

export function detect(text: string, modelSpans: Span[] = [], manual: ManualTerm[] = [], known: ManualTerm[] = []): Span[] {
  const manualSpans = manual.flatMap(({ value, type }) => occurrences(text, value, type, PRIORITY.manual));
  const candidates = [...findByRules(text), ...modelSpans, ...companiesFromDomains(text)];
  const companies = candidates.filter((s) => s.type === 'FIRMA');
  // „Herr Lorenz von Siemens“: Ist das Wort nach „von“ eine Firma, gehört es nicht zum Namen.
  const separated = candidates.map((span) => {
    const match = span.type === 'PERSON' && /^(.+?)\s+(?:von|vom)(?:\s+der)?\s+/su.exec(text.slice(span.start, span.end));
    if (!match) return span;
    const next = span.start + match[0].length;
    return companies.some((c) => c.start === next) ? { ...span, end: span.start + match[1].length } : span;
  });
  let spans = resolve(text, [...manualSpans, ...separated]);

  const nameWords = new Set<string>();
  const people = [...spans.filter((s) => s.type === 'PERSON').map((s) => text.slice(s.start, s.end)), ...known.filter((k) => k.type === 'PERSON').map((k) => k.value)];
  for (const name of people) {
    for (const word of name.split(/\s+/)) {
      if (word.length >= 3 && /^\p{Lu}/u.test(word) && !word.endsWith('.') && !isStopWord(word)) nameWords.add(word);
    }
  }
  spans = spans.map((span) => {
    const value = text.slice(span.start, span.end);
    const last = value.split(/\s+/).at(-1)!;
    return span.type === 'PERSON' && last.endsWith('s') && nameWords.has(last.slice(0, -1)) ? { ...span, end: span.end - 1 } : span;
  });

  // Einmal erkannte Werte überall im Text ersetzen – auch dort, wo das Modell sie übersehen hat.
  const terms = new Map<string, EntityType>();
  const add = (value: string, type: EntityType) => {
    if (value.length < 3) return;
    terms.set(value, type);
    if (type === 'FIRMA' && companyCore(value).length >= 3 && !isStopWord(companyCore(value))) terms.set(companyCore(value), type);
  };
  for (const { value, type } of known) add(value, type);
  for (const span of spans) add(text.slice(span.start, span.end), span.type);
  for (const word of nameWords) if (!terms.has(word)) terms.set(word, 'PERSON');
  for (const [value, type] of [...terms]) {
    const short = type === 'FIRMA' && companyShortName(value);
    if (short && !terms.has(short)) terms.set(short, 'FIRMA');
  }

  const repeated = [...terms].flatMap(([value, type]) => occurrences(text, value, type, PRIORITY.propagated));
  return resolve(text, [...spans, ...repeated]);
}
