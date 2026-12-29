/**
 * Firmennennungen in typischen deutschen Texten: [Text, zu findende Firmen].
 * Alle Sätze sind frei erfunden und sagen nichts über die genannten Firmen aus.
 */
export const COMPANY_TEXTS: [string, string[]][] = [
  ['Wir haben gestern mit Lumen AI über das neue Projekt gesprochen.', ['Lumen AI']],
  ['Unser Kunde Bosch möchte den Vertrag verlängern.', ['Bosch']],
  ['Die Deutsche Bahn hat das Angebot erhalten, Lufthansa prüft noch.', ['Deutsche Bahn', 'Lufthansa']],
  ['Ich arbeite seit 2019 bei Zalando und wechsle im Mai zu Celonis.', ['Zalando', 'Celonis']],
  ['Das Angebot von Müller & Söhne liegt deutlich über dem von Elektro Krause.', ['Müller & Söhne', 'Elektro Krause']],
  ['Bitte die Rechnung an Brandwerk schicken, nicht an Studio Nordlicht.', ['Brandwerk', 'Studio Nordlicht']],
  ['Die Sparkasse Köln/Bonn hat den Kredit bestätigt.', ['Sparkasse']],
  ['BMW und Volkswagen verhandeln mit SAP über eine Lizenz.', ['BMW', 'Volkswagen', 'SAP']],
  ['Der Liefervertrag zwischen Acme Robotics und Helios Kliniken läuft aus.', ['Acme Robotics', 'Helios']],
  ['Laut Allianz ist der Schaden versichert.', ['Allianz']],
  ['Wir nutzen Personio für HR und DATEV für die Buchhaltung.', ['Personio', 'DATEV']],
  ['Protokoll: Teilnehmer von Kundenseite (Vattenfall): 3 Personen. Nächster Termin bei EnBW.', ['Vattenfall', 'EnBW']],
  ['Die Müller GmbH & Co. KG und die Schneider Bau GmbH haben sich geeinigt.', ['Müller GmbH', 'Schneider Bau']],
  ['Gesellschafter der solarfuchs GmbH ist die Beta Beteiligungs-UG.', ['solarfuchs', 'Beta Beteiligungs']],
  ['Firma: Tischlerei Holzmann\nAnsprechpartner: Frau Krüger', ['Tischlerei Holzmann']],
  ['Die Autohaus Becker Gruppe übernimmt die Werkstatt Lehmann in Kassel.', ['Autohaus Becker', 'Lehmann']],
  ['Unser Wettbewerber Beispielkasse24 wächst. Beispielkasse24 ist beliebt.', ['Beispielkasse24']],
  ['Hallo Tom, hat sich trivago schon gemeldet? Sonst frage ich bei idealo nach.', ['trivago', 'idealo']],
  ['Agentur Blau+Weiß erstellt das Konzept für die Stadtwerke Münster.', ['Blau+Weiß', 'Stadtwerke Münster']],
  ['Der Verein Tierhilfe Nord e.V. erhielt eine Spende von Edeka Schmidt.', ['Tierhilfe Nord', 'Edeka']],
  ['Kanzlei Noerr berät Siltronic beim Vertrag mit EY.', ['Noerr', 'Siltronic', 'EY']],
  ['Kunde;Umsatz\nTechnikhaus Vogel;12000\nLogiPlus;8000', ['Technikhaus Vogel', 'LogiPlus']],
];
/** Sachliche Sätze ohne Firmen */
export const NEUTRAL_TEXTS = [
  'Die Firma hat ihren Sitz verlegt. Das Unternehmen beschäftigt 40 Personen und die Geschäftsführung ist zufrieden.',
  'Bitte prüfen Sie die Allgemeinen Geschäftsbedingungen und die Datenschutz-Grundverordnung.',
  'Der Kunde möchte den Vertrag kündigen, weil die Lieferung zu spät kam. Unser Lieferant ist informiert.',
  'Die Buchhaltung arbeitet mit Excel-Tabellen. Im Home Office gilt die neue Regelung ab Montag.',
  'Bei Fragen wenden Sie sich an den Support. Die Agentur liefert das Konzept im Frühjahr.',
  'Das Finanzamt hat den Bescheid geändert. Das Amtsgericht entscheidet über die Insolvenz.',
  'Der Kaufvertrag wurde zwischen Käufer und Verkäufer geschlossen. Die Bank verlangt eine Bürgschaft.',
  'Im Projekt nutzen wir Python und REST-Schnittstellen. Der Server läuft unter Linux.',
];
/** Kontrollmenge: erst nach der Anpassung geschrieben, Regeln nicht darauf abgestimmt */
export const HOLDOUT_TEXTS: [string, string[]][] = [
  ['Die Übernahme der Kranich Verpackungen durch Rotmilan Capital wurde im Juni vollzogen.', ['Kranich Verpackungen', 'Rotmilan Capital']],
  ['Meine Bewerbung bei Trade Republic war erfolgreich, Klarna hat noch nicht geantwortet.', ['Trade Republic', 'Klarna']],
  ['Laut Auskunft von Creditreform ist die Bonität gut.', ['Creditreform']],
  ['Wir beziehen Papier von Steinbeis und Toner von Kyocera.', ['Steinbeis', 'Kyocera']],
  ['Der Rahmenvertrag mit Nordlicht Energie endet, danach übernimmt GreenPlanet.', ['Nordlicht Energie', 'GreenPlanet']],
  ['Bitte Angebot von Malerbetrieb Yilmaz und Dachdeckerei Stolz einholen.', ['Malerbetrieb Yilmaz', 'Dachdeckerei Stolz']],
  ['Die Wirtschaftsprüfer von Mazars haben den Abschluss der Hansa Reederei geprüft.', ['Mazars', 'Hansa Reederei']],
  ['Unser Partner Quantum Labs entwickelt die App gemeinsam mit Studio Farbklang.', ['Quantum Labs', 'Studio Farbklang']],
  ['Schreiben der Ergo an das Klinikum Dortmund', ['Ergo', 'Klinikum Dortmund']],
  ['Herr Lorenz von Fressnapf ruft morgen an.', ['Fressnapf']],
  ['Der Pitch vor Rocket Internet lief gut, Cherry Ventures ist interessiert.', ['Rocket Internet', 'Cherry Ventures']],
  ['Das Hotel Seeblick bucht über Booking.com, die Pension Alpenrose nicht.', ['Hotel Seeblick', 'Pension Alpenrose']],
];
export const HOLDOUT_NEUTRAL = [
  'Der Vermieter muss die Heizkosten jährlich abrechnen. Bei Fragen hilft der Mieterverein.',
  'Unser Kunde Nummer eins ist zufrieden. Die Kunden Zufriedenheit steigt, sagt der Vertrieb.',
  'Das Unternehmen Zukunft beginnt heute. Der Hersteller Hinweis ist zu beachten.',
  'Die Kollegen besprechen im Meeting die Roadmap. Danach folgt ein Workshop zur Künstlichen Intelligenz.',
  'Gemäß Artikel 6 DSGVO ist die Verarbeitung zulässig. Das Bundesministerium plant ein Gesetz.',
];
