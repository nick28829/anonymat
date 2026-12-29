import { detect, type ManualTerm } from './engine/detect';
import { keyOf, TYPE_NAMES, TYPES, type EntityType, type Span } from './engine/types';
import { parseVault, serializeVault, Vault } from './engine/vault';
import { ACCEPT, readFileText } from './files';
import type { WorkerRequest, WorkerResponse } from './ner.worker';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const input = $<HTMLTextAreaElement>('input');
const answer = $<HTMLTextAreaElement>('answer');
const runButton = $<HTMLButtonElement>('run');
const source = $('source');
const output = $('output');

const PREAMBLE =
  'Hinweis: Der folgende Text enthält Platzhalter in eckigen Klammern, z. B. [PERSON_1] oder [FIRMA_2]. Übernimm sie in deiner Antwort unverändert und ersetze oder errate sie nicht.\n\n';
const STORAGE_KEY = 'anonymat-schluessel';
const EXAMPLE = `Sehr geehrte Frau Dr. Müller-Lüdenscheidt,

hiermit kündige ich, Jürgen Schäfer (geb. 12.08.1964), meinen Mietvertrag für die Wohnung in der Goethestraße 12a, 60313 Frankfurt am Main zum 31.03.2027. Die Kaution überweisen Sie bitte auf mein Konto DE89 3704 0044 0532 0130 00.

Die Übergabe übernimmt meine Kollegin Ayşe Demir von der Nordwind Logistik AG. Sie erreichen Ayşe unter 0171 2345678 oder a.demir@nordwind-logistik.example. Schäfers alte Vertragsnummer lautet MV-2019/0457.

Mit freundlichen Grüßen
Jürgen Schäfer`;

// ---------- Zustand ----------

/** Zuordnungen, die schon kopiert oder geladen wurden. Sie ändern sich nicht mehr. */
let committed = new Vault(loadStored());
/** committed plus die Platzhalter der aktuellen Vorschau */
let current = committed.clone();
let text = '';
let modelSpans: Span[] = [];
let manual: ManualTerm[] = [];
let ignored = new Set<string>();
let disabledTypes = new Set<EntityType>(['DATUM']);
let anonymized = '';
let restoredText = '';

function loadStored() {
  try {
    const stored = sessionStorage.getItem(STORAGE_KEY);
    return stored ? parseVault(stored) : [];
  } catch {
    return [];
  }
}

function commit() {
  committed = current.clone();
  try {
    sessionStorage.setItem(STORAGE_KEY, serializeVault(committed));
  } catch {
    // Speicher gesperrt: Der Schlüssel gilt dann nur bis zum Neuladen.
  }
  renderKey();
}

// ---------- Modell ----------

let modelState: 'loading' | 'ready' | 'failed' = 'loading';
let requestId = 0;
let pending: { id: number; resolve: (spans: Span[] | null) => void } | null = null;
const worker = new Worker(new URL('./ner.worker.ts', import.meta.url), { type: 'module' });

function setModelState(state: typeof modelState, message: string) {
  modelState = state;
  const status = $('model-status');
  status.dataset.state = state;
  status.textContent = message;
}

function settle(spans: Span[] | null) {
  pending?.resolve(spans);
  pending = null;
}

worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
  if (data.kind === 'loading') setModelState('loading', `Wird vorbereitet: ${data.percent} %`);
  else if (data.kind === 'ready') setModelState('ready', 'Bereit');
  else if (data.kind === 'failed') {
    console.error(data.message);
    setModelState('failed', 'Erkennung nicht verfügbar');
    settle(null);
  } else if (data.id !== pending?.id) return;
  else if (data.kind === 'progress') {
    $('run-status').textContent = `${Math.floor((100 * data.done) / data.total)} % geprüft`;
  } else if (data.kind === 'result') settle(data.spans);
  else {
    console.error(data.message);
    settle(null);
  }
};
worker.onerror = (event) => {
  console.error(event.message);
  setModelState('failed', 'Erkennung nicht verfügbar');
  settle(null);
};

function runModel(value: string): Promise<Span[] | null> {
  settle(null);
  if (modelState === 'failed') return Promise.resolve(null);
  return new Promise((resolve) => {
    pending = { id: ++requestId, resolve };
    worker.postMessage({ id: requestId, text: value } satisfies WorkerRequest);
  });
}

// ---------- 1. Eingabe ----------

let run = 0;

function invalidate() {
  run++;
  runButton.disabled = !input.value.trim();
  $('run-status').textContent = '';
  $('review').hidden = true;
  hideMenu();
}

async function anonymize() {
  const value = input.value.replace(/\r\n?/g, '\n');
  if (!value.trim()) return;
  const thisRun = ++run;
  runButton.disabled = true;
  $('run-status').textContent = modelState === 'loading' ? 'Es geht los, sobald Anonymat bereit ist' : 'Ihr Text wird geprüft';
  const spans = await runModel(value);
  if (thisRun !== run) return;

  runButton.disabled = false;
  $('run-status').textContent = '';
  if (value !== text) {
    manual = [];
    ignored = new Set();
  }
  text = value;
  modelSpans = spans ?? [];
  const warning = $('review-warning');
  warning.hidden = spans !== null;
  warning.textContent = 'Die Erkennung von Namen und Firmen hat nicht funktioniert. Bitte prüfen Sie den Text besonders genau oder laden Sie die Seite neu.';
  $('review').hidden = false;
  render();
  $('review').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

async function openFile(file: File | undefined) {
  if (!file) return;
  if (location.hash !== '#text') location.hash = 'text';
  const error = $('input-error');
  error.hidden = true;
  $('run-status').textContent = `„${file.name}“ wird gelesen`;
  try {
    const content = await readFileText(file);
    input.value = content;
    invalidate();
    if (content.trim()) await anonymize();
  } catch (cause) {
    $('run-status').textContent = '';
    error.textContent = cause instanceof Error && /[„.]/.test(cause.message) ? cause.message : 'Die Datei konnte nicht gelesen werden.';
    error.hidden = false;
  }
}

input.addEventListener('input', invalidate);
input.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) void anonymize();
});
runButton.addEventListener('click', () => void anonymize());
$('example').addEventListener('click', () => {
  if (input.value.trim() && !confirm('Den aktuellen Text durch das Beispiel ersetzen?')) return;
  input.value = EXAMPLE;
  invalidate();
});
const fileInput = $<HTMLInputElement>('file');
fileInput.accept = ACCEPT;
$('pick-file').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
  void openFile(fileInput.files?.[0]);
  fileInput.value = '';
});
// Auch neben dem Feld abgelegte Dateien abfangen, sonst verlässt der Browser die Seite.
addEventListener('dragover', (event) => {
  if (!event.dataTransfer?.types.includes('Files')) return;
  event.preventDefault();
  input.classList.add('drop');
});
addEventListener('dragleave', (event) => {
  if (!event.relatedTarget) input.classList.remove('drop');
});
addEventListener('drop', (event) => {
  if (!event.dataTransfer?.files.length) return;
  event.preventDefault();
  input.classList.remove('drop');
  void openFile(event.dataTransfer.files[0]);
});

// Beim Wechsel von der Startseite direkt losschreiben können
addEventListener('hashchange', () => {
  scrollTo({ top: 0, behavior: 'instant' });
  if (location.hash === '#text' && !input.value) input.focus({ preventScroll: true });
});

// ---------- 2. Prüfen ----------

const element = (tag: string, className: string, content: string) => {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = content;
  return node;
};

function render() {
  const known = committed.entries.filter((entry) => !ignored.has(keyOf(entry.type, entry.value)));
  const spans = detect(text, modelSpans, manual, known);
  const valueOf = (span: Span) => text.slice(span.start, span.end);
  const isOff = (span: Span) => disabledTypes.has(span.type) || ignored.has(keyOf(span.type, valueOf(span)));

  current = committed.clone();
  const parts = current.anonymize(text, spans.filter((span) => !isOff(span)));
  const withHint = $<HTMLInputElement>('hint-toggle').checked && parts.some((part) => part.placeholder);
  anonymized = (withHint ? PREAMBLE : '') + parts.map((part) => part.text).join('');
  output.replaceChildren(
    ...(withHint ? [element('span', 'preamble', PREAMBLE)] : []),
    ...parts.map((part) => (part.placeholder ? element('mark', '', part.text) : document.createTextNode(part.text))),
  );

  const nodes: Node[] = [];
  let cursor = 0;
  for (const span of spans) {
    nodes.push(document.createTextNode(text.slice(cursor, span.start)));
    const off = isOff(span);
    if (off && disabledTypes.has(span.type)) nodes.push(document.createTextNode(valueOf(span)));
    else {
      const mark = element('mark', off ? 'off' : '', valueOf(span));
      mark.tabIndex = 0;
      mark.setAttribute('role', 'button');
      mark.setAttribute('aria-pressed', String(!off));
      mark.title = `${TYPES[span.type]}: ${off ? 'wird nicht ersetzt' : 'wird ersetzt'}`;
      mark.dataset.key = keyOf(span.type, valueOf(span));
      nodes.push(mark);
    }
    cursor = span.end;
  }
  nodes.push(document.createTextNode(text.slice(cursor)));
  const scroll = source.scrollTop;
  source.replaceChildren(...nodes);
  source.scrollTop = scroll;

  const counts = new Map<EntityType, number>();
  for (const span of spans) counts.set(span.type, (counts.get(span.type) ?? 0) + 1);
  $('types').replaceChildren(
    ...TYPE_NAMES.filter((type) => counts.has(type)).map((type) => {
      const label = element('label', 'check', '');
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = !disabledTypes.has(type);
      box.addEventListener('change', () => {
        if (box.checked) disabledTypes.delete(type);
        else disabledTypes.add(type);
        render();
        document.querySelector<HTMLInputElement>(`#types input[data-type="${type}"]`)?.focus();
      });
      box.dataset.type = type;
      label.append(box, `${TYPES[type]} (${counts.get(type)})`);
      return label;
    }),
  );
  if (!counts.size) $('types').textContent = 'Nichts gefunden. Bitte prüfen Sie den Text selbst und ergänzen Sie fehlende Wörter.';
  renderRestored();
}

function toggle(mark: HTMLElement) {
  const key = mark.dataset.key!;
  const index = [...source.querySelectorAll('mark')].indexOf(mark);
  if (!ignored.delete(key)) ignored.add(key);
  render();
  source.querySelectorAll('mark')[index]?.focus();
}

source.addEventListener('click', (event) => {
  const mark = (event.target as HTMLElement).closest('mark');
  if (mark && getSelection()?.isCollapsed !== false) toggle(mark);
});
source.addEventListener('keydown', (event) => {
  const mark = (event.target as HTMLElement).closest('mark');
  if (!mark || (event.key !== 'Enter' && event.key !== ' ')) return;
  event.preventDefault();
  toggle(mark);
});

function addTerm(value: string, type: EntityType) {
  const term = value.replace(/\s+/g, ' ').trim();
  if (!term) return false;
  manual = [...manual.filter((entry) => entry.value !== term), { value: term, type }];
  ignored.delete(keyOf(type, term));
  disabledTypes.delete(type);
  render();
  return [...source.querySelectorAll('mark:not(.off)')].some((mark) => mark.textContent!.replace(/\s+/g, ' ') === term);
}

for (const id of ['add-type', 'selection-type']) {
  $<HTMLSelectElement>(id).append(...TYPE_NAMES.map((type) => new Option(TYPES[type], type)));
}
$('add-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const field = $<HTMLInputElement>('add-value');
  const added = addTerm(field.value, $<HTMLSelectElement>('add-type').value as EntityType);
  field.setCustomValidity(added ? '' : 'Dieses Wort kommt so nicht im Text vor.');
  field.reportValidity();
  if (added) field.value = '';
});
$('add-value').addEventListener('input', () => $<HTMLInputElement>('add-value').setCustomValidity(''));

const menu = $('selection-menu');
let selected = '';
function hideMenu() {
  menu.hidden = true;
}
/** Erweitert die Auswahl auf ganze Wörter, damit halb markierte Namen vollständig ersetzt werden. */
function selectedTerm(range: Range): string {
  const before = document.createRange();
  before.selectNodeContents(source);
  before.setEnd(range.startContainer, range.startOffset);
  let start = before.toString().length;
  let end = start + range.toString().length;
  while (start < end && /\s/.test(text[start])) start++;
  while (end > start && /\s/.test(text[end - 1])) end--;
  const letter = /[\p{L}\p{M}\p{N}]/u;
  if (start === end) return '';
  while (start > 0 && letter.test(text[start]) && letter.test(text[start - 1])) start--;
  while (end < text.length && letter.test(text[end - 1]) && letter.test(text[end])) end++;
  return text.slice(start, end);
}
document.addEventListener('selectionchange', () => {
  const selection = getSelection();
  if (menu.contains(document.activeElement)) return;
  if (!selection?.rangeCount || selection.isCollapsed || !source.contains(selection.getRangeAt(0).commonAncestorContainer)) return hideMenu();
  const range = selection.getRangeAt(0);
  selected = selectedTerm(range);
  if (!selected) return hideMenu();
  const box = range.getBoundingClientRect();
  menu.hidden = false;
  menu.style.left = `${Math.max(8, Math.min(box.left, document.documentElement.clientWidth - menu.offsetWidth - 8)) + scrollX}px`;
  menu.style.top = `${box.bottom + scrollY + 8}px`;
});
$('selection-add').addEventListener('mousedown', (event) => event.preventDefault());
$('selection-add').addEventListener('click', () => {
  addTerm(selected, $<HTMLSelectElement>('selection-type').value as EntityType);
  getSelection()?.removeAllRanges();
  hideMenu();
});
document.addEventListener('pointerdown', (event) => {
  if (!menu.contains(event.target as Node)) hideMenu();
});
addEventListener('keydown', (event) => {
  if (event.key === 'Escape') hideMenu();
});
$('hint-toggle').addEventListener('change', render);

/** Älterer Weg für Browser, die den Zugriff auf die Zwischenablage sperren. */
function copyFallback(value: string): boolean {
  const focused = document.activeElement as HTMLElement | null;
  const area = document.createElement('textarea');
  area.value = value;
  area.style.cssText = 'position:fixed;top:0;opacity:0';
  document.body.append(area);
  area.select();
  const copied = document.execCommand('copy');
  area.remove();
  focused?.focus({ preventScroll: true });
  return copied;
}

async function copy(button: HTMLElement, value: string) {
  const label = (button.dataset.label ??= button.textContent!);
  const copied = await (navigator.clipboard?.writeText(value) ?? Promise.reject()).then(
    () => true,
    () => copyFallback(value),
  );
  button.textContent = copied ? 'Kopiert' : 'Kopieren blockiert, bitte Text von Hand markieren';
  setTimeout(() => (button.textContent = label), 2000);
}

$('copy').addEventListener('click', () => {
  commit();
  void copy($('copy'), anonymized);
});
// Auch von Hand kopierte Ausschnitte müssen später zurückübersetzbar sein.
output.addEventListener('copy', commit);

// ---------- 3. Zurückübersetzen ----------

function renderRestored() {
  const { parts, unknown, count } = current.restore(answer.value);
  restoredText = parts.map((part) => part.text).join('');
  $('restored').replaceChildren(
    ...parts.map((part) => {
      if (!part.placeholder) return document.createTextNode(part.text);
      const mark = element('mark', '', part.text);
      mark.title = part.placeholder;
      return mark;
    }),
  );
  $<HTMLButtonElement>('copy-restored').disabled = !answer.value.trim();
  const status = $('restore-status');
  status.hidden = !answer.value.trim() || (count > 0 && !unknown.length);
  status.textContent = unknown.length
    ? `Unbekannte Platzhalter: ${unknown.join(', ')}. ${current.size ? 'Diese Platzhalter bleiben stehen.' : 'Öffnen Sie unten zuerst die passende Zuordnung.'}`
    : 'In dieser Antwort kommen keine Platzhalter vor. Sie bleibt unverändert.';
}
answer.addEventListener('input', renderRestored);
$('copy-restored').addEventListener('click', () => void copy($('copy-restored'), restoredText));

// ---------- Schlüssel ----------

function renderKey() {
  const n = committed.size;
  $('key-status').textContent = n ? `Zurzeit ${n === 1 ? 'ist 1 Platzhalter' : `sind ${n} Platzhalter`} gemerkt.` : 'Noch nichts gemerkt. Das geschieht, sobald Sie einen anonymisierten Text kopieren.';
  $<HTMLButtonElement>('export').disabled = !n;
}

$('export').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([serializeVault(committed)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `anonymat-zuordnung-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

const importInput = $<HTMLInputElement>('import-file');
$('import').addEventListener('click', () => importInput.click());
importInput.addEventListener('change', async () => {
  const file = importInput.files?.[0];
  importInput.value = '';
  if (!file) return;
  try {
    const loaded = new Vault(parseVault(await file.text()));
    if (committed.size && !confirm('Die geöffnete Zuordnung ersetzt die aktuelle. Fortfahren?')) return;
    current = loaded;
    commit();
    if ($('review').hidden) renderRestored();
    else render();
  } catch {
    $('key-status').textContent = 'Diese Datei enthält keine Zuordnung von Anonymat.';
  }
});

$('reset').addEventListener('click', () => {
  if (!confirm('Text, Antwort und Zuordnung löschen? Die echten Angaben lassen sich danach nur mit einer gespeicherten Zuordnung wieder einsetzen.')) return;
  sessionStorage.removeItem(STORAGE_KEY);
  committed = new Vault();
  current = new Vault();
  text = anonymized = input.value = answer.value = '';
  $<HTMLInputElement>('add-value').value = '';
  modelSpans = [];
  manual = [];
  ignored = new Set();
  disabledTypes = new Set(['DATUM']);
  source.replaceChildren();
  output.replaceChildren();
  $('types').replaceChildren();
  invalidate();
  renderRestored();
  renderKey();
});

setModelState('loading', 'Wird vorbereitet');
invalidate();
renderRestored();
renderKey();
