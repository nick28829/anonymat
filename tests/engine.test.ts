import { describe, expect, it } from 'vitest';
import { isValidCard, isValidHealthId, isValidIban, isValidTaxId } from '../src/engine/checksums';
import { detect } from '../src/engine/detect';
import { alignTokens, splitText } from '../src/engine/ner';
import { PRIORITY, type EntityType, type Span } from '../src/engine/types';
import { parseVault, serializeVault, Vault } from '../src/engine/vault';

const found = (text: string, model: Span[] = []) => detect(text, model).map((s) => [s.type, text.slice(s.start, s.end)]);
const model = (text: string, value: string, type: EntityType): Span => {
  const start = text.indexOf(value);
  return { start, end: start + value.length, type, priority: PRIORITY.model };
};
const anonymize = (text: string, spans = detect(text), vault = new Vault()) => ({
  vault,
  out: vault.anonymize(text, spans).map((p) => p.text).join(''),
});
const restored = (vault: Vault, text: string) => vault.restore(text).parts.map((p) => p.text).join('');

describe('Prüfziffern', () => {
  it('erkennt gültige und ungültige Werte', () => {
    expect(isValidIban('DE89 3704 0044 0532 0130 00')).toBe(true);
    expect(isValidIban('DE88 3704 0044 0532 0130 00')).toBe(false);
    expect(isValidCard('4111 1111 1111 1111')).toBe(true);
    expect(isValidCard('4111 1111 1111 1112')).toBe(false);
    expect(isValidTaxId('86095742719')).toBe(true);
    expect(isValidTaxId('86095742718')).toBe(false);
    expect(isValidHealthId('A123456780')).toBe(true);
    expect(isValidHealthId('A123456781')).toBe(false);
  });
});

describe('Regeln', () => {
  it.each<[string, EntityType, string]>([
    ['Bitte an DE89 3704 0044 0532 0130 00 zahlen', 'IBAN', 'DE89 3704 0044 0532 0130 00'],
    ['IBAN mit Tippfehler: DE88370400440532013000.', 'IBAN', 'DE88370400440532013000'],
    ['Konto AT61 1904 3002 3457 3201 in Wien', 'IBAN', 'AT61 1904 3002 3457 3201'],
    ['BIC: COBADEFFXXX', 'BIC', 'COBADEFFXXX'],
    ['Karte 4111 1111 1111 1111 belastet', 'KARTE', '4111 1111 1111 1111'],
    ['Steuer-ID 86 095 742 719', 'STEUERNUMMER', '86 095 742 719'],
    ['Steuernummer 21/815/08150', 'STEUERNUMMER', '21/815/08150'],
    ['USt-IdNr. DE123456789', 'STEUERNUMMER', 'DE123456789'],
    ['SV-Nummer 65 170839 J 003', 'VERSICHERTENNUMMER', '65 170839 J 003'],
    ['Mail an jürgen.schäfer@müller-bau.example.', 'EMAIL', 'jürgen.schäfer@müller-bau.example'],
    ['Ruf +49 (0)30 / 1234-567 an', 'TELEFON', '+49 (0)30 / 1234-567'],
    ['mobil 0171 2345678', 'TELEFON', '0171 2345678'],
    ['Kennzeichen M-AB 1234', 'KENNZEICHEN', 'M-AB 1234'],
    ['Kundennummer: KD-2024/881', 'NUMMER', 'KD-2024/881'],
    ['Az. 12 O 345/23', 'NUMMER', '12 O 345/23'],
    ['geboren am 12.08.1964 in', 'GEBURTSDATUM', '12.08.1964'],
    ['wohnt Goethestraße 12a, dort', 'ADRESSE', 'Goethestraße 12a'],
    ['in 60313 Frankfurt am Main.', 'ORT', 'Frankfurt am Main'],
    ['Server 192.168.178.20 down', 'IP', '192.168.178.20'],
    ['Passwort: Geheim!23', 'GEHEIM', 'Geheim!23'],
    ['Die Nordwind Logistik AG liefert', 'FIRMA', 'Nordwind Logistik AG'],
    ['Sehr geehrte Frau Dr. Müller-Lüdenscheidt,', 'PERSON', 'Müller-Lüdenscheidt'],
    ['hi yusuf,\nalles klar?', 'PERSON', 'yusuf'],
    ['Viele Grüße\nJürgen Schäfer', 'PERSON', 'Jürgen Schäfer'],
  ])('%s', (text, type, value) => {
    expect(found(text)).toContainEqual([type, value]);
  });

  it('lässt unverfängliche Texte in Ruhe', () => {
    for (const text of [
      'Viele Grüße aus dem Büro', 'Hallo zusammen,\nanbei die Unterlagen.', 'Sehr geehrte Damen und Herren,',
      'Laut § 573 BGB beträgt die Frist 3 Monate.', 'Der Betrag von 12500 Euro ist fällig.', 'Format DIN-A 4, Version 2.0.1',
    ]) expect(found(text), text).toEqual([]);
  });

  it('hält Datum und Telefonnummer auseinander', () => {
    expect(found('Termin am 01.02.2024 um 10 Uhr')).toEqual([['DATUM', '01.02.2024']]);
  });
});

describe('Zusammenführung', () => {
  it('überträgt erkannte Namen auf spätere Nennungen samt Genitiv', () => {
    const text = 'Jürgen Schäfer kam. Schäfers Auto. Dann ging Schäfer.';
    const { out, vault } = anonymize(text, detect(text, [model(text, 'Jürgen Schäfer', 'PERSON')]));
    expect(out).toBe('[PERSON_1] kam. [PERSON_1_NACHNAME]s Auto. Dann ging [PERSON_1_NACHNAME].');
    expect(restored(vault, out)).toBe(text);
  });
  it('koppelt gleiche Nachnamen nicht an die falsche Person', () => {
    const text = 'Klaus Weber und Petra Weber. Weber zahlt.';
    const { out, vault } = anonymize(text, detect(text, [model(text, 'Klaus Weber', 'PERSON'), model(text, 'Petra Weber', 'PERSON')]));
    expect(out).toBe('[PERSON_1] und [PERSON_2]. [PERSON_3] zahlt.');
    expect(restored(vault, out)).toBe(text);
  });
  it('nutzt dieselben Platzhalter in Folgetexten', () => {
    const text = 'Sehr geehrte Frau Schmitz,';
    const { vault, out } = anonymize(text);
    const next = 'Schmitz hat geantwortet.';
    const known = vault.entries;
    expect(anonymize(next, detect(next, [], [], known), vault.clone()).out).toBe('[PERSON_1] hat geantwortet.');
    expect(out).toBe('Sehr geehrte Frau [PERSON_1],');
  });
  it('findet Firmen auch ohne Rechtsform wieder', () => {
    const text = 'Die Weber Maschinenbau GmbH liefert. Weber Maschinenbau haftet.';
    const { out, vault } = anonymize(text);
    expect(out).toBe('Die [FIRMA_1] liefert. [FIRMA_1_KURZ] haftet.');
    expect(restored(vault, out)).toBe(text);
  });
  it('erzeugt nie überlappende Fundstellen', () => {
    const text = 'Frau Weber, Weber Bau GmbH, weber@weber-bau.example, Weberstraße 3, 50667 Köln';
    const spans = detect(text, [model(text, 'Weber, Weber Bau', 'PERSON'), model(text, 'Weberstraße 3, 50667', 'ORT')]);
    spans.slice(1).forEach((s, i) => expect(s.start).toBeGreaterThanOrEqual(spans[i].end));
    const { out, vault } = anonymize(text, spans);
    expect(out).not.toMatch(/weber|köln/i);
    expect(restored(vault, out)).toBe(text);
  });
});

describe('Kurzformen von Firmen', () => {
  const run = (text: string, value: string, type: EntityType = 'FIRMA') => anonymize(text, detect(text, [model(text, value, type)])).out;
  it.each([
    ['Heute liefert Kranich. Danke an Kranich Verpackungen.', 'Kranich Verpackungen', 'Heute liefert [FIRMA_1_KURZ]. Danke an [FIRMA_1].'],
    ['Nordlicht ruft an. Studio Nordlicht wartet.', 'Studio Nordlicht', '[FIRMA_1_KURZ] ruft an. [FIRMA_1] wartet.'],
    ['Eine Bank hilft. Die Deutsche Bank nicht, das Deutsche Recht auch nicht.', 'Deutsche Bank', 'Eine Bank hilft. Die [FIRMA_1] nicht, das Deutsche Recht auch nicht.'],
  ])('%s', (text, value, expected) => expect(run(text, value)).toBe(expected));

  it('erkennt Firmen an der E-Mail-Domain', () => {
    expect(anonymize('Ab Mai versendet Blauwal digital. Blauwals Team: hilfe@blauwal.example').out).toBe('Ab Mai versendet [FIRMA_1] digital. [FIRMA_1]s Team: [EMAIL_1]');
    expect(anonymize('Nordwind Logistik liefert: a@mail.nordwind-logistik.example').out).toBe('[FIRMA_1] liefert: [EMAIL_1]');
    expect(anonymize('Das Web ist groß, Posteo auch. x@web.de').out).toBe('Das Web ist groß, Posteo auch. [EMAIL_1]');
  });
  it('trennt Person und Firma bei „von“, aber nicht bei Adelsnamen', () => {
    expect(anonymize('Herr Lorenz von Siemens ruft an.').out).toBe('Herr [PERSON_1] von [FIRMA_1] ruft an.');
    expect(anonymize('Herr Lorenz von Hohenfels ruft an.').out).toBe('Herr [PERSON_1] ruft an.');
  });
  it('ordnet einen Nachnamen weiter der Person zu', () => {
    const text = 'Klaus Weber leitet Weber Maschinenbau. Weber ist zufrieden.';
    expect(anonymize(text, detect(text, [model(text, 'Klaus Weber', 'PERSON'), model(text, 'Weber Maschinenbau', 'FIRMA')])).out).toBe('[PERSON_1] leitet [FIRMA_1]. [PERSON_1_NACHNAME] ist zufrieden.');
  });
});

describe('Rückübersetzung', () => {
  const vault = new Vault([
    ...Array.from({ length: 11 }, (_, i) => ({ placeholder: `[PERSON_${i + 1}]`, type: 'PERSON' as const, value: `Vor${i + 1} Nach${i + 1}` })),
    { placeholder: '[IBAN_1]', type: 'IBAN', value: 'DE89 $& $1' },
  ]);
  it.each([
    ['**[PERSON_1]**', '**Vor1 Nach1**'],
    ['[PERSON_11] und [person_1]', 'Vor11 Nach11 und Vor1 Nach1'],
    ['\\[PERSON\\_2\\]', 'Vor2 Nach2'],
    ['PERSON_3s Brief', 'Vor3 Nach3s Brief'],
    ['[PERSON_4_NACHNAME]', 'Nach4'],
    ['[IBAN_1]', 'DE89 $& $1'],
  ])('%s', (input, expected) => expect(restored(vault, input)).toBe(expected));

  it('meldet unbekannte Platzhalter', () => {
    const result = vault.restore('[PERSON_99] fehlt');
    expect(result.unknown).toEqual(['[PERSON_99]']);
    expect(result.parts[0].text).toBe('[PERSON_99] fehlt');
  });
  it('vergibt keine Platzhalter, die schon im Original stehen', () => {
    const text = '[PERSON_1] schreibt.\nHallo Anna,';
    expect(anonymize(text).out).toBe('[PERSON_1] schreibt.\nHallo [PERSON_2],');
  });
  it('übersteht Export und Import, lehnt Fremddateien ab', () => {
    expect(new Vault(parseVault(serializeVault(vault))).entries).toEqual(vault.entries);
    expect(() => parseVault('{"a":1}')).toThrow();
  });
});

describe('Tokenizer', () => {
  it('ordnet Byte-Tokens und Leerzeichen richtig zu', () => {
    const text = 'Hi  👩x';
    const pieces = ['<bos>', '▁Hi', '▁▁', '<0xF0>', '<0x9F>', '<0x91>', '<0xA9>', 'x', '<eos>'];
    expect(alignTokens(text, pieces)).toEqual([null, [0, 2], [2, 4], [4, 6], [6, 6], [6, 6], [6, 6], [6, 7], null]);
  });
  it('teilt lange Texte lückenlos', () => {
    const text = 'Ein Satz mit Inhalt. '.repeat(400);
    const chunks = splitText(text);
    expect(chunks.map((c) => c.text).join('').trim()).toBe(text.trim());
    chunks.forEach((c) => expect(text.startsWith(c.text, c.offset)).toBe(true));
  });
});
