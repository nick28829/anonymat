export const TYPES = {
  PERSON: 'Personen',
  FIRMA: 'Firmen und Organisationen',
  ADRESSE: 'Straßen',
  PLZ: 'Postleitzahlen',
  ORT: 'Orte',
  EMAIL: 'E-Mail-Adressen',
  TELEFON: 'Telefonnummern',
  BENUTZER: 'Benutzernamen',
  GEBURTSDATUM: 'Geburtsdaten',
  IBAN: 'IBANs',
  BIC: 'BICs',
  KARTE: 'Kreditkarten',
  KONTO: 'Kontonummern',
  STEUERNUMMER: 'Steuernummern',
  VERSICHERTENNUMMER: 'Versichertennummern',
  AUSWEIS: 'Ausweisnummern',
  KENNZEICHEN: 'Kfz-Kennzeichen',
  NUMMER: 'Kunden- und Aktenzeichen',
  URL: 'Webadressen',
  IP: 'IP- und MAC-Adressen',
  GEHEIM: 'Passwörter und Schlüssel',
  DATUM: 'Datumsangaben',
  SONSTIGES: 'Eigene Markierungen',
} as const;

export type EntityType = keyof typeof TYPES;
export const TYPE_NAMES = Object.keys(TYPES) as EntityType[];

export interface Span {
  start: number;
  end: number;
  type: EntityType;
  /** Höhere Priorität gewinnt bei Überschneidungen. */
  priority: number;
}

export const PRIORITY = {
  manual: 100,
  validated: 90,
  context: 80,
  pattern: 60,
  model: 50,
  propagated: 10,
} as const;

/** Vergleichsschlüssel: ignoriert Groß-/Kleinschreibung und Leerraum-Varianten. */
export function keyOf(type: EntityType, value: string): string {
  const text = value.normalize('NFC').toLowerCase();
  const compact = ['IBAN', 'BIC', 'KARTE', 'STEUERNUMMER', 'VERSICHERTENNUMMER', 'TELEFON', 'KONTO'].includes(type);
  return `${type}:${compact ? text.replace(/[\s()/-]+/g, '') : text.replace(/\s+/g, ' ').trim()}`;
}
