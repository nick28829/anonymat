# Anonymat

Anonymizes German text in your browser before you give it to an AI model, then puts the real names back into the model's answer.

> **Deutsch:** Anonymat ersetzt persönliche Daten in Texten durch Platzhalter, bevor sie an ein KI-Modell gehen, und setzt die echten Werte danach in die Antwort ein. Die Verarbeitung läuft vollständig im Browser. Die Oberfläche ist auf Deutsch.

```text
Original      Jürgen Schäfer kündigt zum 31.03. Schäfers IBAN: DE89 3704 0044 0532 0130 00
To the AI     [PERSON_1] kündigt zum 31.03. [PERSON_1_NACHNAME]s IBAN: [IBAN_1]
```

1. Paste text, or open a text, CSV, Word (`.docx`) or PDF file.
2. Review what was found. Click a highlight to keep the original, or select text to replace something that was missed. Then copy the anonymized version into the AI model of your choice.
3. Paste the answer back to get the real names restored.

## Limits

**Detection is not perfect, so always read the anonymized text before you share it.** Even without names, the context can identify a person. Anonymat is an aid and does not guarantee GDPR compliance.

- Lowercase names in running text and unusual company names are missed most often.
- Dates are detected but not replaced by default. Dates of birth are.
- Scanned PDFs and Excel files are not supported. Only the text of Word and PDF files is used, not the layout.
- Detection is built for German text.

## Getting started

Requires Node.js 22.12 or newer.

```bash
npm install
npm run setup
npm run dev
```

`npm run setup` downloads the detection model (151 MB) from Hugging Face into `public/models`. The version is pinned and verified by checksum.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm test` | Run all tests; those using the real model are skipped until you run `npm run setup` |
| `npm run build` | Type-check and build the static site into `dist` |
| `npm run preview` | Serve the production build locally |

## Privacy

- Text is processed in the browser and never sent to a server. The model and all code come from the server that hosts the site.
- A Content Security Policy limits the page's connections to that server.
- The key that links placeholders to real values is stored in the tab's `sessionStorage` once you copy a text. Closing the tab removes it. You can save it as a file, which contains the real values **in plain text**.

## Hosting

`dist` is a static site and works on any web server that meets two conditions:

- **Headers:** send the headers from [`public/_headers`](public/_headers). They enforce the connection limit above and enable multithreading. Netlify and Cloudflare read this file directly; other servers need them configured.
- **File size:** the model is a single 139 MB file. Cloudflare Pages does not allow files that large.

The site must be served over HTTPS and from the root of a domain.

## How it works

| Part | Files in `src` | Task |
| --- | --- | --- |
| Rules | `engine/rules.ts`, `engine/checksums.ts`, `engine/companies.ts` | Find IBANs, card numbers and tax IDs (with checksums), contact data, addresses, reference numbers, salutations and known companies |
| Model | `engine/ner.ts`, `engine/predict.ts`, `ner.worker.ts` | Find names, companies and places using WebAssembly in a web worker, both in sections and sentence by sentence |
| Merging | `engine/detect.ts` | Resolve overlaps and replace every further mention, including short forms |
| Key | `engine/vault.ts` | Assign placeholders and restore the original values |

## Contributing

Issues and pull requests are welcome. If something isn't detected, please include an example sentence, but **replace all real personal data with invented data first**. Company examples belong in `tests/firmen.ts`, everything else in `tests/engine.test.ts`. Please run `npm test` and `npm run build` before opening a pull request.

## License

[Apache License 2.0](LICENSE)

The model is not part of this repository: [nym-pii-multilingual-small](https://huggingface.co/Wismut/nym-pii-multilingual-small) by Wismut, MIT. The built site also contains [Transformers.js](https://github.com/huggingface/transformers.js) (Apache 2.0), [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (MIT), [PDF.js](https://github.com/mozilla/pdf.js) (Apache 2.0), [Mammoth](https://github.com/mwilliamson/mammoth.js) (BSD 2-Clause) and the font [Source Sans 3](https://github.com/adobe-fonts/source-sans) (SIL Open Font License 1.1). The build lists the licenses of the libraries for reading files in `dist/third-party-licenses.md`.
