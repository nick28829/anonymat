const TEXT_FILE = /\.(txt|md|markdown|csv|tsv|json|xml|html?|eml|log|ya?ml|rtf)$/i;

export const ACCEPT = '.txt,.md,.csv,.tsv,.json,.xml,.html,.eml,.log,.yml,.yaml,.docx,.pdf';

/** Liest eine Datei vollständig im Browser und liefert ihren Text. */
export async function readFileText(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  if (/\.docx$/i.test(file.name)) {
    const mammoth = await import('mammoth');
    return (await mammoth.extractRawText({ arrayBuffer: buffer })).value.replace(/\n{3,}/g, '\n\n').trim();
  }
  if (/\.pdf$/i.test(file.name)) return readPdf(buffer);
  if ((TEXT_FILE.test(file.name) && !/\.rtf$/i.test(file.name)) || file.type.startsWith('text/')) return decode(buffer);
  throw new Error(`„${file.name}“ wird nicht unterstützt. Möglich sind Text-, CSV-, Word- (.docx) und PDF-Dateien.`);
}

/** UTF-8, sonst Windows-1252 – so speichert Excel deutsche CSV-Dateien oft. */
function decode(buffer: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

async function readPdf(data: ArrayBuffer): Promise<string> {
  const [pdfjs, { default: workerUrl }] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const task = pdfjs.getDocument({ data });
  try {
    const pdf = await task.promise;
    const pages: string[] = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const { items } = await (await pdf.getPage(i)).getTextContent();
      pages.push(items.map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : '')).join('').trim());
    }
    const text = pages.join('\n\n').trim();
    if (!text) throw new Error('Diese PDF enthält nur Bilder (vermutlich ein Scan). Texterkennung ist nicht eingebaut.');
    return text;
  } catch (error) {
    if ((error as Error).name === 'PasswordException') throw new Error('Diese PDF ist mit einem Passwort geschützt.');
    throw error;
  } finally {
    await task.destroy();
  }
}
