/**
 * Bekannte Firmen, die das Modell oft übersieht. Namen, die auch normale Wörter sind
 * (Allianz, Post, Metro, Otto, Meta …), fehlen absichtlich: Die beurteilt das Modell nach Kontext.
 */
export const KNOWN_COMPANIES = `
Adidas|Airbus|Aldi|Amazon|Apple|Audi|AXA|BASF|Bayer AG|Beiersdorf|BMW|Bosch|Brenntag|Celonis|Check24|Commerzbank|Covestro|Daimler|Datev|DeepL|
Delivery Hero|Deutsche Bahn|Deutsche Bank|Deutsche Post|Deutsche Telekom|DHL|Douglas|E.ON|Edeka|EnBW|Evonik|Facebook|Flixbus|Fraport|Fresenius|
Google|Hapag-Lloyd|HelloFresh|Henkel|Hermes|Hornbach|HubSpot|HUK-Coburg|HypoVereinsbank|IBM|idealo|Ikea|Infineon|ING-DiBa|Kaufland|KPMG|Lanxess|
Lexware|Lidl|Lufthansa|MediaMarkt|Mercedes-Benz|Microsoft|MTU Aero Engines|N26|Netflix|Nvidia|OpenAI|Oracle|Osram|PayPal|Personio|Porsche|
ProSiebenSat.1|PwC|Qiagen|Rewe|Rheinmetall|Rossmann|RWE|Salesforce|Samsung|SAP|Sartorius|Schaeffler|Siemens|Sixt|Sparkasse|Spotify|Stripe|
Symrise|TeamViewer|Telefónica|Tesla|Thyssenkrupp|Tchibo|Trivago|TUI|Vattenfall|Vodafone|Volkswagen|Volksbank|Vonovia|Zalando|Zeiss|Deloitte|
Accenture|McKinsey|Capgemini|Techniker Krankenkasse|Barmer|DAK-Gesundheit|Postbank|Comdirect|Targobank|Commerz Real|Jungheinrich|Miele|Würth|Trumpf|
Liebherr|Claas|Continental AG|Heidelberg Materials|Deutsche Börse|Merck|Boehringer Ingelheim|BioNTech|Sennheiser|Haribo|Dr. Oetker|Ströer|Ionos|Strato|Hetzner
`.replace(/\n/g, '').split('|');
