import { companyCore, companyShortName } from './detect';
import { keyOf, TYPE_NAMES, type EntityType, type Span } from './types';

export interface VaultEntry {
  placeholder: string;
  type: EntityType;
  value: string;
}

const TOKEN = `(${TYPE_NAMES.join('|')})\\\\?_(\\d+)(?:\\\\?_(VORNAME|NACHNAME|KURZ))?`;
/** Toleriert, was Sprachmodelle gern verändern: Kleinschreibung, fehlende Klammern, Markdown-Escapes. */
const placeholderPattern = () =>
  new RegExp(`\\\\?\\[\\s*${TOKEN}\\s*\\\\?\\]|(?<![\\p{L}\\p{N}_])${TOKEN}(?![\\p{N}_])`, 'giu');

const nameOf = (match: RegExpMatchArray): string => {
  const [type, number, part] = match[1] ? match.slice(1, 4) : match.slice(4, 7);
  return `[${[type, String(Number(number)), part].filter(Boolean).join('_').toUpperCase()}]`;
};

/** Hält die Zuordnung Platzhalter ↔ Originalwert. */
export class Vault {
  private byKey = new Map<string, VaultEntry>();
  private byPlaceholder = new Map<string, VaultEntry>();
  private counters = new Map<EntityType, number>();
  private reserved = new Set<string>();

  constructor(entries: VaultEntry[] = []) {
    for (const entry of entries) this.insert(entry);
  }

  get entries(): VaultEntry[] {
    return [...this.byPlaceholder.values()];
  }

  get size(): number {
    return this.byPlaceholder.size;
  }

  clone(): Vault {
    return new Vault(this.entries);
  }

  private insert(entry: VaultEntry): VaultEntry {
    this.byKey.set(keyOf(entry.type, entry.value), entry);
    this.byPlaceholder.set(entry.placeholder, entry);
    const number = Number(/_(\d+)/.exec(entry.placeholder)?.[1] ?? 0);
    this.counters.set(entry.type, Math.max(this.counters.get(entry.type) ?? 0, number));
    return entry;
  }

  /** Verkürzte Nennungen („Schäfer“ statt „Jürgen Schäfer“) an die volle Form koppeln. */
  private related(type: EntityType, value: string): string | null {
    const needle = value.toLowerCase();
    const matches = new Set<string>();
    for (const entry of this.byPlaceholder.values()) {
      if (entry.type !== type || !/_\d+\]$/.test(entry.placeholder)) continue;
      const base = entry.placeholder.slice(0, -1);
      if (type === 'PERSON') {
        const words = entry.value.toLowerCase().split(/\s+/);
        if (words.length < 2) continue;
        if (words.at(-1) === needle) matches.add(`${base}_NACHNAME]`);
        else if (words[0] === needle) matches.add(`${base}_VORNAME]`);
      } else if (type === 'FIRMA') {
        const core = companyCore(entry.value).toLowerCase();
        const isCore = core !== entry.value.toLowerCase() && core === needle;
        if (isCore || companyShortName(entry.value)?.toLowerCase() === needle) matches.add(`${base}_KURZ]`);
      }
    }
    const [only] = matches;
    return matches.size === 1 && !this.byPlaceholder.has(only) && !this.reserved.has(only) ? only : null;
  }

  private placeholderFor(type: EntityType, raw: string): string {
    const value = raw.replace(/\s+/g, ' ').trim();
    const existing = this.byKey.get(keyOf(type, value));
    if (existing) return existing.placeholder;
    let placeholder = this.related(type, value);
    if (!placeholder) {
      let number = this.counters.get(type) ?? 0;
      do placeholder = `[${type}_${++number}]`;
      while (this.reserved.has(placeholder));
    }
    return this.insert({ placeholder, type, value }).placeholder;
  }

  /** Vergibt Platzhalter für alle Fundstellen. Rückgabe: Abschnitte in Textreihenfolge. */
  anonymize(text: string, spans: Span[]): { text: string; placeholder?: string; original: string }[] {
    // Steht im Original schon „[PERSON_1]“, darf diese Nummer nicht vergeben werden.
    for (const match of text.matchAll(placeholderPattern())) this.reserved.add(nameOf(match));
    const words = (span: Span) => text.slice(span.start, span.end).trim().split(/\s+/).length;
    const longFirst = [...spans].sort((a, b) => Number(words(b) > 1) - Number(words(a) > 1) || a.start - b.start);
    const names = new Map(longFirst.map((span) => [span, this.placeholderFor(span.type, text.slice(span.start, span.end))]));

    const parts: { text: string; placeholder?: string; original: string }[] = [];
    const plain = (from: number, to: number) => {
      if (to > from) parts.push({ text: text.slice(from, to), original: text.slice(from, to) });
    };
    let cursor = 0;
    for (const span of spans) {
      plain(cursor, span.start);
      const placeholder = names.get(span)!;
      parts.push({ text: placeholder, placeholder, original: text.slice(span.start, span.end) });
      cursor = span.end;
    }
    plain(cursor, text.length);
    return parts;
  }

  /** Setzt Originalwerte ein. Unbekannte Platzhalter bleiben stehen und werden gemeldet. */
  restore(text: string): { parts: { text: string; placeholder?: string }[]; unknown: string[]; count: number } {
    const parts: { text: string; placeholder?: string }[] = [];
    const unknown = new Set<string>();
    let cursor = 0;
    let count = 0;
    for (const match of text.matchAll(placeholderPattern())) {
      const placeholder = nameOf(match);
      const entry = this.byPlaceholder.get(placeholder) ?? this.derive(placeholder);
      if (!entry) {
        unknown.add(placeholder);
        continue;
      }
      if (match.index > cursor) parts.push({ text: text.slice(cursor, match.index) });
      parts.push({ text: entry.value, placeholder });
      cursor = match.index + match[0].length;
      count++;
    }
    if (cursor < text.length) parts.push({ text: text.slice(cursor) });
    return { parts, unknown: [...unknown], count };
  }

  /** Modelle bilden gern selbst „[PERSON_1_NACHNAME]“, auch wenn nur der volle Name vorkam. */
  private derive(placeholder: string): VaultEntry | undefined {
    const match = /^(\[.+_\d+)_(VORNAME|NACHNAME|KURZ)\]$/.exec(placeholder);
    const base = match && this.byPlaceholder.get(`${match[1]}]`);
    if (!base) return undefined;
    const words = base.value.split(' ');
    if (base.type === 'PERSON' && words.length > 1 && match[2] !== 'KURZ') {
      return { ...base, value: match[2] === 'VORNAME' ? words[0] : words.at(-1)! };
    }
    if (base.type === 'FIRMA' && match[2] === 'KURZ') return { ...base, value: companyCore(base.value) };
    return undefined;
  }
}

export function parseVault(json: string): VaultEntry[] {
  const data: unknown = JSON.parse(json);
  const entries = (data as { eintraege?: unknown })?.eintraege;
  if (!Array.isArray(entries)) throw new Error('Keine gültige Schlüsseldatei');
  return entries.map((entry) => {
    const { placeholder, type, value } = entry as VaultEntry;
    if (!TYPE_NAMES.includes(type) || typeof value !== 'string' || !new RegExp(`^\\[${TOKEN}\\]$`).test(placeholder)) {
      throw new Error('Keine gültige Schlüsseldatei');
    }
    return { placeholder, type, value };
  });
}

export const serializeVault = (vault: Vault): string => JSON.stringify({ version: 1, eintraege: vault.entries }, null, 2);
