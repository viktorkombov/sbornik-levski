// Връзки към PDF файла на тома и към четеца в сайта. Работи само при build (чете размера от public/).
import fs from 'node:fs';
import path from 'node:path';
import { url } from './url';

type Vol = { number: number; pdf: string; pdfPageOffset: number };

// Страница в PDF файла за дадена печатна страница.
export const pdfPage = (v: Vol, printed: number) => printed + v.pdfPageOffset;

// Четецът в сайта (PDF.js), отворен на дадена печатна страница.
export const readerHref = (v: Vol, printed?: number) =>
  url(`/tom/${v.number}/chetene/`) + (printed ? `#page=${pdfPage(v, printed)}` : '');

// Самият PDF файл; браузърите отварят страницата от #page=.
export const pdfHref = (v: Vol, printed?: number) => url(v.pdf) + (printed ? `#page=${pdfPage(v, printed)}` : '');

// Размер на файла за бутона „Изтегли“, напр. „21 MB“.
export function pdfSize(v: Vol): string | undefined {
  try {
    const mb = fs.statSync(path.join(process.cwd(), 'public', v.pdf)).size / 1048576;
    return `${mb < 10 ? mb.toFixed(1).replace('.', ',') : Math.round(mb)} MB`;
  } catch {
    return undefined;
  }
}
