/** Wörter, die groß geschrieben vorkommen, aber nie allein ein Name sind. */
const STOP = new Set(
  `der die das den dem des ein eine einer einem einen eines und oder in im am an auf aus bei bis für mit nach von vom zu zum zur
  ich du er sie es wir ihr ihnen ihre ihren ihrem ihrer ihres mein meine dein deine sein seine unser unsere euer eure
  herr herrn frau herren damen dr prof med dipl ing sehr geehrte geehrter geehrten liebe lieber hallo hi hey moin servus guten
  tag morgen abend zusammen alle alles team kollege kollegin kollegen leute freunde nochmal nochmals danke bitte ja nein
  mfg lg vg gruß gruss grüße grüßen freundliche freundlichen viele beste besten herzliche herzlichen
  kunde kundin mandant mandantin patient patientin mieter mieterin vermieter vermieterin arbeitgeber arbeitnehmer arzt ärztin
  professor professorin doktor präsident präsidentin richter richterin direktor direktorin bürgermeister bürgermeisterin
  kanzler kanzlerin minister ministerin anwalt anwältin rechtsanwalt rechtsanwältin notar notarin geschäftsführer geschäftsführerin
  januar februar märz april mai juni juli august september oktober november dezember
  montag dienstag mittwoch donnerstag freitag samstag sonntag heute gestern morgen
  name vorname nachname firma ort straße adresse telefon tel fax mobil email e-mail iban bic datum betreff anlage anlagen
  umsatz betrag summe preis menge anzahl euro eur stück uhr prozent jahre tage wochen monate rechnung vertrag angebot termin nummer nr hiermit bezüglich wegen
  gmbh ag kg ohg gbr ug se ev`.split(/\s+/),
);

export const isStopWord = (word: string): boolean => STOP.has(word.toLowerCase().replace(/\.$/, ''));

/** Entfernt Artikel, Anreden usw. an beiden Rändern. */
export function trimStopWords(text: string, start: number, end: number): [number, number] {
  for (;;) {
    const match = /^[\s.,;:]*(\p{L}[\p{L}\p{M}.-]*)?/u.exec(text.slice(start, end))!;
    const word = match[1];
    if (word && isStopWord(word)) start += match[0].length;
    else {
      start += match[0].length - (word?.length ?? 0);
      break;
    }
  }
  for (;;) {
    const slice = text.slice(start, end).replace(/[\s,;:]+$/, '');
    end = start + slice.length;
    const word = /(?:^|\s)(\p{Ll}[\p{L}\p{M}]*)$/u.exec(slice)?.[1];
    if (!word || !isStopWord(word)) return [start, end];
    end -= word.length;
  }
}
