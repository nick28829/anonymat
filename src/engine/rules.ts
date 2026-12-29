import { KNOWN_COMPANIES } from './companies';
import { isValidCard, isValidHealthId, isValidIban, isValidTaxId } from './checksums';
import { PRIORITY, type EntityType, type Span } from './types';
import { isStopWord, trimStopWords } from './words';

/** Hat ein Muster eine Gruppe 1, ist sie die Fundstelle, sonst der ganze Treffer. */
interface Rule {
  type: EntityType;
  pattern: RegExp;
  priority: number;
  accept?: (value: string, text: string, start: number) => boolean;
}

const L = '\\p{L}\\p{M}';
const START = `(?<![${L}\\p{N}])`;
const END = `(?![${L}\\p{N}])`;
const SP = '[ \\t\\u00a0]';
const re = (source: string, flags = '') => new RegExp(source, `gud${flags}`);
const hasDigit = (value: string) => /\d/.test(value);

const LABEL_SEP = `${SP}*(?:lautet|ist|war)?${SP}*[:#=]?\\s*`;
const NR = `(?:nummern?|[ -]?nr\\.?|[ -]id|kennung|kennzeichen)`;
const DATE = `(?:\\d{1,2}\\.${SP}?\\d{1,2}\\.${SP}?(?:\\d{4}|\\d{2})|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}/\\d{1,2}/\\d{4}|\\d{1,2}\\.${SP}?(?:Januar|Jänner|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember)(?:${SP}\\d{4})?)`;
const CAP = `\\p{Lu}[${L}]*(?:['’-][${L}]+)*`;
const LEGAL = `(?:gGmbH|GmbH(?:${SP}?&${SP}?Co\\.?${SP}?KG(?:aA)?)?|UG(?:${SP}?\\(haftungsbeschränkt\\))?|AG(?:${SP}?&${SP}?Co\\.?${SP}?KG(?:aA)?)?|SE(?:${SP}?&${SP}?Co\\.?${SP}?KG(?:aA)?)?|KGaA|KG|OHG|GbR|PartG(?:${SP}?mbB)?|mbB|e\\.${SP}?V\\.|e\\.${SP}?K\\.|eG|Ltd\\.?|Inc\\.?|LLC|S\\.?A\\.?R\\.?L\\.?|B\\.V\\.)`;

const RULES: Rule[] = [
  // Kontakt und Technik
  { type: 'EMAIL', priority: PRIORITY.validated, pattern: re(`(?<![${L}\\p{N}._%+-])[${L}\\p{N}._%+-]+@[${L}\\p{N}-]+(?:\\.[${L}\\p{N}-]+)*\\.\\p{L}{2,}`) },
  { type: 'URL', priority: PRIORITY.context, pattern: re(`(?:https?://|www\\.)[^\\s<>"'„“)\\]]*[^\\s<>"'„“)\\].,;:!?]`, 'i') },
  { type: 'IP', priority: PRIORITY.validated, pattern: re(`(?<![\\d.])(?:(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)\\.){3}(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)(?![\\d]|\\.\\d)`) },
  { type: 'IP', priority: PRIORITY.validated, pattern: re(`${START}(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}${END}`, 'i') },
  { type: 'IP', priority: PRIORITY.validated, pattern: re(`(?<![\\w:])(?:[0-9a-f]{1,4}:){2,7}(?::?[0-9a-f]{1,4}){1,6}(?![\\w:])`, 'i'), accept: (v) => v.includes('::') || v.split(':').length === 8 },
  { type: 'GEHEIM', priority: PRIORITY.context, pattern: re(`${START}(?:Passwort|Kennwort|Password|PIN|TAN|CVV|CVC|API[ -]?Key|Token|Secret)${SP}*(?:lautet|ist)?${SP}*[:=]${SP}*(\\S{3,})`, 'i') },
  { type: 'GEHEIM', priority: PRIORITY.validated, pattern: re(`${START}(?:sk|pk|rk|ghp|gho|xox[abp]|AKIA|eyJ)[-_A-Za-z0-9.]{16,}`) },

  // Finanzen
  { type: 'IBAN', priority: PRIORITY.validated, pattern: re(`${START}DE${SP}?\\d{2}(?:${SP}?\\d){18}(?!\\d)`, 'i') },
  { type: 'IBAN', priority: PRIORITY.validated, pattern: re(`${START}[A-Z]{2}\\d{2}(?:${SP}?[A-Z0-9]{4}){2,7}(?:${SP}?[A-Z0-9]{1,3})?${END}`), accept: isValidIban },
  { type: 'IBAN', priority: PRIORITY.context, pattern: re(`${START}IBAN${LABEL_SEP}([A-Z]{2}\\d{2}(?:${SP}?[A-Z0-9]{2,4}){3,8})${END}`) },
  { type: 'BIC', priority: PRIORITY.context, pattern: re(`${START}(?:BIC|SWIFT)(?:[ /-]?(?:SWIFT|BIC|Code))*${LABEL_SEP}([A-Z]{6}[A-Z0-9]{2}(?:[A-Z0-9]{3})?)${END}`) },
  { type: 'KARTE', priority: PRIORITY.validated, pattern: re(`(?<![\\p{L}\\d])\\d(?:[ -]?\\d){12,18}(?![\\p{L}\\d])`), accept: isValidCard },
  { type: 'KONTO', priority: PRIORITY.context, pattern: re(`${START}(?:Konto|Depot|Bankleitzahl|BLZ|Kto)(?:nummer|[ -]?Nr\\.?|\\.)?${LABEL_SEP}(\\d(?:[ ]?\\d){4,12})(?!\\d)`, 'i') },

  // Behörden
  { type: 'STEUERNUMMER', priority: PRIORITY.validated, pattern: re(`(?<![\\p{L}\\d/])\\d{2}${SP}?\\d{3}${SP}?\\d{3}${SP}?\\d{3}(?![\\d/])`), accept: isValidTaxId },
  { type: 'STEUERNUMMER', priority: PRIORITY.context, pattern: re(`(?<![\\d/])\\d{2,3}/\\d{3}/\\d{4,5}(?![\\d/])`) },
  { type: 'STEUERNUMMER', priority: PRIORITY.context, pattern: re(`${START}(?:Steuer(?:liche)?[ -]?(?:ID|IdNr\\.?|Identifikationsnummer|nummer|nr\\.?)|IdNr\\.?|St\\.?-?Nr\\.?)${LABEL_SEP}(\\d[\\d /]{8,14}\\d)`, 'i') },
  { type: 'STEUERNUMMER', priority: PRIORITY.context, pattern: re(`${START}(?:DE${SP}?\\d{3}${SP}?\\d{3}${SP}?\\d{3}|ATU\\d{8})(?!${SP}?\\d)`) },
  { type: 'VERSICHERTENNUMMER', priority: PRIORITY.validated, pattern: re(`${START}\\d{2}${SP}?(?:0[1-9]|[12]\\d|3[01])(?:0[1-9]|1[0-2])\\d{2}${SP}?[A-Z]${SP}?\\d{3}${END}`) },
  { type: 'VERSICHERTENNUMMER', priority: PRIORITY.validated, pattern: re(`${START}[A-Z]\\d{9}${END}`), accept: isValidHealthId },
  { type: 'VERSICHERTENNUMMER', priority: PRIORITY.context, pattern: re(`${START}(?:(?:Kranken|Sozial|Renten)?versicherten?${NR}|(?:Sozial|Renten|Kranken)versicherungs${NR}|KVNR|SVNR|SV-Nr\\.?)${LABEL_SEP}([A-Z0-9][A-Z0-9 ]{6,14}[A-Z0-9])${END}`, 'i'), accept: hasDigit },
  { type: 'AUSWEIS', priority: PRIORITY.context, pattern: re(`${START}(?:Personalausweis|Reisepass|Ausweis|Pass|Führerschein)(?:${NR})?${LABEL_SEP}([A-Z0-9]{8,11})${END}`, 'i'), accept: hasDigit },
  { type: 'KENNZEICHEN', priority: PRIORITY.context, pattern: re(`${START}(?!DIN|ISO|EN-)[A-ZÄÖÜ]{1,3}-[A-Z]{1,2}${SP}?[1-9]\\d{0,3}[EH]?${END}(?!-)`) },
  { type: 'NUMMER', priority: PRIORITY.context, pattern: re(`${START}(?:Az\\.?|Aktenzeichen|Geschäftszeichen|Gz\\.?)${LABEL_SEP}(\\d+${SP}[A-Z][A-Za-z]{0,3}${SP}\\d+/\\d{2}|[${L}\\d][${L}\\d./-]*[${L}\\d])`, 'i'), accept: hasDigit },
  { type: 'NUMMER', priority: PRIORITY.context, pattern: re(`${START}(?:Kunden|Vertrags|Rechnungs|Personal|Mitarbeiter|Mitglieds|Versicherungs(?:schein)?|Policen|Patienten|Auftrags|Bestell|Matrikel|Vorgangs|Akten|Schaden(?:s)?|Ticket|Fall|Mandats|Mandanten|Zähler|Serien|Beleg|Buchungs)${NR}${LABEL_SEP}([A-Z0-9][A-Z0-9./-]*[A-Z0-9])`, 'i'), accept: hasDigit },
  { type: 'NUMMER', priority: PRIORITY.context, pattern: re(`${START}HR[AB]${SP}?(?:Nr\\.${SP}?)?\\d{2,7}(?:${SP}[A-Z]{1,2})?${END}`) },

  // Telefon
  { type: 'TELEFON', priority: PRIORITY.pattern + 5, pattern: re(`(?<![\\p{L}\\d.,/+-])(?:\\+\\d{1,3}|0)(?:${SP}?[-–/()]?${SP}?\\d){6,14}(?![\\d/]|[.,]\\d)`), accept: (v) => !/^\d{1,2}[/-]\d{1,2}[/-]\d|^\d{1,2}[/-]\d{4}$/.test(v) },
  { type: 'TELEFON', priority: PRIORITY.context, pattern: re(`${START}(?:Tel(?:efon)?|Fax|Mobil|Handy|Durchwahl)(?:nummer|[ -]?nr)?\\.?${LABEL_SEP}([+(]?\\d(?:[ ./()–-]{0,3}\\d){3,16})(?!\\d)`, 'i') },

  // Datum
  { type: 'GEBURTSDATUM', priority: PRIORITY.context, pattern: re(`(?:\\*|${START}(?:geb(?:oren(?:e[rn]?)?)?\\.?|Geburtsdatum|Geburtstag|Geb\\.?-?${SP}?Datum|GebDat))${SP}*(?:ist|am)?${SP}*[:]?\\s*(?:der|den|am)?${SP}*(${DATE})`, 'i') },
  { type: 'DATUM', priority: PRIORITY.pattern, pattern: re(`(?<![\\d.])${DATE}(?![\\d])`) },

  // Adressen
  { type: 'ADRESSE', priority: PRIORITY.pattern, pattern: re(`${START}(?:(?:(?:An?|In|Auf|Zu[mr]?|Unter|Am|Im)${SP}(?:der|den|dem)?${SP}?)?(?:${CAP}${SP}){0,2}(?:${CAP}[ -])?|[${L}]+)(?:[Ss]tr(?:aße|asse|\\.)|[Ww]eg|[Pp]latz|[Aa]llee|[Gg]asse|[Rr]ing|[Dd]amm|[Uu]fer|[Cc]haussee|[Pp]romenade|[Ss]tieg|[Mm]arkt|[Hh]of)${SP}?\\d{1,4}(?:${SP}?[a-z](?![${L}]))?(?:${SP}?[-–/]${SP}?\\d{1,4}${SP}?[a-z]?)?${END}`) },
  { type: 'PLZ', priority: PRIORITY.pattern, pattern: re(`(?<![\\p{L}\\d.,/-])(?:D-)?(\\d{5})(?=${SP}+\\p{Lu}\\p{Ll})`), accept: (_, text, start) => !isStopWord(/^\d{5}\s+([\p{L}]+)/u.exec(text.slice(start))?.[1] ?? '') },
  { type: 'ORT', priority: PRIORITY.pattern, pattern: re(`(?<![\\p{L}\\d.,/-])(?:D-)?\\d{5}${SP}+(\\p{Lu}[${L}]+(?:-[${L}]+)*(?:${SP}(?:am|an der|im|in der|ob der|bei|vor der)${SP}\\p{Lu}[${L}]+)?)`), accept: (v) => !isStopWord(v) },

  // Firmen mit Rechtsform
  { type: 'FIRMA', priority: PRIORITY.pattern, pattern: re(`${START}(?:[\\p{Lu}\\d][${L}\\p{N}.'’-]*${SP}(?:(?:&|\\+|und|für|der|des|von)${SP})?){1,5}${LEGAL}(?![${L}\\p{N}])`) },
  { type: 'FIRMA', priority: PRIORITY.model, pattern: re(`${START}(?:${KNOWN_COMPANIES.map((name) => name.replace(/[.+]/g, '\\$&')).join('|')})(?=s?(?![${L}\\p{N}]))`, 'i') },
  // Markenartige Schreibweise: „LogiPlus“, „Beispielkasse24“
  { type: 'FIRMA', priority: PRIORITY.model, pattern: re(`${START}\\p{Lu}\\p{Ll}{2,}(?:\\p{Lu}\\p{Ll}{2,})+${END}`), accept: (v) => !/Innen$|^(?:PowerPoint|JavaScript|TypeScript|OneDrive|YouTube|WhatsApp|LaTeX)$/.test(v) },
  { type: 'FIRMA', priority: PRIORITY.model, pattern: re(`${START}\\p{L}{3,}(?:24|360|365)${END}`) },
  // „Firma X“, „unser Kunde X“
  { type: 'FIRMA', priority: PRIORITY.model - 5, pattern: re(`${START}(?:Firma|Kunden?|Lieferant(?:en)?|Wettbewerbern?|Konkurrent(?:en)?|Anbietern?|Dienstleistern?|Auftraggebern?|Auftragnehmern?|Arbeitgebern?|Agentur|Kanzlei|Startup|Start-up|Hersteller|Unternehmen|Konzern)(?::${SP}*|${SP}+)["„»]?(${CAP}(?:${SP}(?:&${SP})?${CAP})?)`), accept: (v) => !isStopWord(v.split(/\s/)[0]) },
];

const TITLE = `(?:(?:Dr|Prof|Dipl|Ing|med|jur|rer|nat|phil|h\\.c)\\.?(?:-\\p{L}+\\.?)?${SP}*)*`;
const PARTICLE = `(?:(?:von|van|de|der|den|zu|zur|vom|di|da|del|el|al|ten|bin|ibn)${SP})*`;
const SALUTATION = re(`${START}(?:(?:Herrn?|Frau|Hr\\.|Fr\\.)${SP}+${TITLE}|(?:Dr|Prof)\\.${SP}*${TITLE})(${PARTICLE}${CAP}(?:${SP}${PARTICLE}(?:${CAP}|\\p{Lu}\\.)){0,2})`);
const GREETING = re(`(?:^|\\n)[ \\t>]*(?:Hallo|Hi|Hey|Liebe[rs]?|Moin|Servus|Guten${SP}(?:Tag|Morgen|Abend))${SP}+([${L}][${L}'’-]+(?:${SP}\\p{Lu}[${L}'’-]+)?)(?=${SP}*[,!.\\n]|${SP}*$)`, 'i');
const SIGN_OFF = re(`${START}(?:Grüße[n]?|Grüsse[n]?|Gruß|Gruss|LG|VG|MfG|Hochachtungsvoll)[,!.]?\\s+(${TITLE}[${L}][${L}.'’-]*(?:${SP}[${L}][${L}.'’-]*){0,3})${SP}*(?=\\n|$)`);

/** Kürzt eine Wortfolge am ersten Wort, das kein Name sein kann. */
function nameEnd(value: string): number {
  let end = 0;
  for (const match of value.matchAll(/\S+/g)) {
    const particle = /^(?:von|van|de|der|den|zu|zur|vom|di|da|del|el|al|ten|bin|ibn)$/.test(match[0]);
    if (particle) continue;
    if (isStopWord(match[0])) break;
    end = match.index + match[0].length;
  }
  return end;
}

export function findByRules(text: string): Span[] {
  const spans: Span[] = [];
  for (const rule of RULES) {
    for (const match of text.matchAll(rule.pattern)) {
      let [start, end] = match.indices![1] ?? match.indices![0]!;
      if (rule.type === 'FIRMA') [start, end] = trimStopWords(text, start, end);
      if (rule.accept && !rule.accept(text.slice(start, end), text, start)) continue;
      spans.push({ start, end, type: rule.type, priority: rule.priority });
    }
  }
  for (const pattern of [SALUTATION, GREETING, SIGN_OFF]) {
    for (const match of text.matchAll(pattern)) {
      let [start] = match.indices![1]!;
      let value = match[1];
      if (pattern === SIGN_OFF) {
        const title = new RegExp(`^${TITLE}`, 'u').exec(value)![0];
        start += title.length;
        value = value.slice(title.length);
        // „Grüße aus Berlin“, „Ihr Team“ sind keine Namen
        if (value.split(/\s+/).some(isStopWord)) continue;
      }
      const length = nameEnd(value);
      if (length > 1) spans.push({ start, end: start + length, type: 'PERSON', priority: PRIORITY.pattern });
    }
  }
  return spans;
}
