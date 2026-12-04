// Олекотява PDF на том за четене на екран: снимките (JPEG) се смаляват до около 170 dpi
// и се записват наново като JPEG. Текстът, шрифтовете, връзките и всичко останало се копират
// байт по байт. Не са нужни външни програми – само Node и sharp (идва с Astro).
//
// Употреба: node scripts/pdf-ekran.mjs <вход.pdf> <изход.pdf> [--max 1600] [--quality 75]
//   --max      най-голяма страна на снимка в пиксели (1600 px ≈ 170 dpi за снимка на цяла страница)
//   --quality  качество на JPEG (1–100)
//
// Пипат се само JPEG снимки в DeviceGray, DeviceRGB и DeviceCMYK без маски и без /Decode.
// CMYK снимките стават RGB с профила, с който PDF.js показва CMYK (public/pdfjs/web/iccs/),
// така че в четеца на сайта изглеждат както преди.
import fs from 'node:fs';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import sharp from 'sharp';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? Number(args.splice(i, 2)[1]) : def;
};
const MAX = opt('max', 1600);
const QUALITY = opt('quality', 75);
const [input, output] = args;
if (!input || !output) {
  console.error('Употреба: node scripts/pdf-ekran.mjs <вход.pdf> <изход.pdf> [--max 1600] [--quality 75]');
  process.exit(1);
}
const CMYK_ICC = fs.readFileSync(new URL('../public/pdfjs/web/iccs/CGATS001Compat-v2-micro.icc', import.meta.url));

const buf = fs.readFileSync(input);
const str = buf.toString('latin1'); // байт = знак; позициите в низа съвпадат с тези във файла

// ---------- Разчитане ----------
const dictValue = (dict, key) => {
  // Името трябва да завършва с разделител: /Length не е /Length1.
  const m = new RegExp(`/${key}(?=[\\s/<>\\[\\]()%])\\s*(\\[[^\\]]*\\]|\\d+\\s+\\d+\\s+R|[^/<>\\[\\]()\\s]+)`).exec(dict);
  return m ? m[1].trim() : undefined;
};

function findDictEnd(start) {
  // Краят на речника „<< … >>“ с вложените речници, като се прескачат низове и коментари.
  let depth = 0;
  for (let i = start; i < str.length; i++) {
    const c = str[i];
    if (c === '(') {
      for (let d = 1; d > 0 && ++i < str.length; ) {
        if (str[i] === '\\') i++;
        else if (str[i] === '(') d++;
        else if (str[i] === ')') d--;
      }
    } else if (c === '<') {
      if (str[i + 1] === '<') { depth++; i++; }
      else i = str.indexOf('>', i); // шестнайсетичен низ <…>
    } else if (c === '>' && str[i + 1] === '>') {
      depth--; i++;
      if (depth === 0) return i + 1;
    } else if (c === '%') {
      while (i < str.length && str[i] !== '\n' && str[i] !== '\r') i++;
    }
  }
  throw new Error(`Незатворен речник при ${start}`);
}

function objectSpan(offset) {
  // Обект „N G obj … endobj“: граници, речник и данни на потока (ако има).
  const head = /^(\s*)(\d+)\s+(\d+)\s+obj\s*/.exec(str.slice(offset, offset + 64));
  if (!head) throw new Error(`Няма обект на позиция ${offset}`);
  const bodyStart = offset + head[0].length;
  let dict = null, dataStart = -1, dataEnd = -1;
  if (str.startsWith('<<', bodyStart)) {
    const de = findDictEnd(bodyStart);
    dict = str.slice(bodyStart, de);
    const sm = /^\s*stream(\r\n|\n|\r)/.exec(str.slice(de, de + 20));
    if (sm) {
      dataStart = de + sm[0].length;
      dataEnd = dataStart + streamLength(dict);
      if (!/^\s*endstream/.test(str.slice(dataEnd, dataEnd + 20))) {
        // Неточен /Length – краят се търси по „endstream“.
        dataEnd = str.indexOf('endstream', dataStart);
        while (dataEnd > dataStart && /[\r\n]/.test(str[dataEnd - 1])) dataEnd--;
      }
    }
  }
  const endobj = str.indexOf('endobj', dataEnd > 0 ? dataEnd : bodyStart);
  return { num: +head[2], gen: +head[3], start: offset + head[1].length, end: endobj + 6, dict, dataStart, dataEnd };
}

// Таблица на обектите (xref): номер → { type: 1, offset, gen } | { type: 2, stm, idx } | { type: 0 }
const entries = new Map();
let trailer = null; // речникът на най-новия trailer

function unpredict(data, columns) {
  // PNG предиктор (Predictor ≥ 10): всеки ред започва с байт за вида на филтъра.
  const rowLen = columns + 1, rows = data.length / rowLen, out = Buffer.alloc(rows * columns);
  for (let r = 0; r < rows; r++) {
    const f = data[r * rowLen];
    for (let c = 0; c < columns; c++) {
      const x = data[r * rowLen + 1 + c];
      const left = c > 0 ? out[r * columns + c - 1] : 0;
      const up = r > 0 ? out[(r - 1) * columns + c] : 0;
      const ul = r > 0 && c > 0 ? out[(r - 1) * columns + c - 1] : 0;
      let v = x;
      if (f === 1) v = x + left;
      else if (f === 2) v = x + up;
      else if (f === 3) v = x + ((left + up) >> 1);
      else if (f === 4) {
        const p = left + up - ul, pa = Math.abs(p - left), pb = Math.abs(p - up), pc = Math.abs(p - ul);
        v = x + (pa <= pb && pa <= pc ? left : pb <= pc ? up : ul);
      }
      out[r * columns + c] = v & 0xff;
    }
  }
  return out;
}

function readXrefStream(offset) {
  const span = objectSpan(offset);
  const dict = span.dict;
  let data = zlib.inflateSync(buf.subarray(span.dataStart, span.dataEnd));
  if (+(dictValue(dict, 'Predictor') ?? 1) >= 10) data = unpredict(data, +dictValue(dict, 'Columns'));
  const nums = (v) => v.replace(/[[\]]/g, ' ').trim().split(/\s+/).map(Number);
  const W = nums(dictValue(dict, 'W'));
  const index = nums(dictValue(dict, 'Index') ?? `[0 ${dictValue(dict, 'Size')}]`);
  const field = (pos, w, def) => { if (!w) return def; let v = 0; for (let k = 0; k < w; k++) v = v * 256 + data[pos + k]; return v; };
  const list = new Map();
  let pos = 0;
  for (let s = 0; s < index.length; s += 2) {
    for (let n = index[s]; n < index[s] + index[s + 1]; n++, pos += W[0] + W[1] + W[2]) {
      const t = field(pos, W[0], 1), a = field(pos + W[0], W[1], 0), b = field(pos + W[0] + W[1], W[2], 0);
      list.set(n, t === 1 ? { type: 1, offset: a, gen: b } : t === 2 ? { type: 2, stm: a, idx: b } : { type: 0 });
    }
  }
  return { dict, list };
}

function readXrefTable(offset) {
  // Класическа таблица: подраздели „начало брой“, после по един ред на обект.
  const list = new Map();
  const head = /\s*(\d+)\s+(\d+)\s*/y, row = /(\d+)\s+(\d+)\s+([nf])\s*/y;
  let p = offset + 4;
  for (;;) {
    head.lastIndex = p;
    const h = head.exec(str);
    if (!h) break;
    p = head.lastIndex;
    for (let k = 0; k < +h[2]; k++) {
      row.lastIndex = p;
      const r = row.exec(str);
      if (!r) throw new Error(`Повреден ред в xref при ${p}`);
      p = row.lastIndex;
      list.set(+h[1] + k, r[3] === 'n' ? { type: 1, offset: +r[1], gen: +r[2] } : { type: 0 });
    }
  }
  const ds = str.indexOf('<<', str.indexOf('trailer', p));
  const dict = str.slice(ds, findDictEnd(ds));
  const xs = dictValue(dict, 'XRefStm');
  if (xs) {
    // Хибриден файл: обектите в обектни потоци са описани в допълнителен xref поток,
    // а в таблицата са отбелязани като свободни.
    for (const [n, e] of readXrefStream(+xs).list) if (!list.has(n) || list.get(n).type === 0) list.set(n, e);
  }
  return { dict, list };
}

const startxref = +/startxref\s+(\d+)/.exec(str.slice(str.lastIndexOf('startxref')))[1];
for (let at = startxref, seen = new Set(); at != null && !seen.has(at); ) {
  seen.add(at);
  while (/\s/.test(str[at])) at++;
  const { dict, list } = str.startsWith('xref', at) ? readXrefTable(at) : readXrefStream(at);
  trailer ??= dict;
  for (const [n, e] of list) if (!entries.has(n)) entries.set(n, e); // по-новият раздел печели
  const prev = dictValue(dict, 'Prev');
  at = prev ? +prev : null;
}
if (/\/Encrypt(?=[\s/<])/.test(trailer)) throw new Error('Файлът е шифриран – не може да се обработи.');

function streamLength(dict) {
  const v = dictValue(dict, 'Length');
  const ref = /^(\d+)\s+\d+\s+R$/.exec(v);
  return ref ? +objectValue(+ref[1]) : +v;
}

const objStmCache = new Map();
function objectValue(num) {
  // Стойността на прост обект (напр. дължина на поток), включително от обектен поток.
  const e = entries.get(num);
  if (e?.type === 1) return /^\s*\d+\s+\d+\s+obj\s*([\s\S]*?)\s*endobj/.exec(str.slice(e.offset, e.offset + 200))[1];
  if (e?.type === 2) {
    if (!objStmCache.has(e.stm)) {
      const s = objectSpan(entries.get(e.stm).offset);
      const data = zlib.inflateSync(buf.subarray(s.dataStart, s.dataEnd)).toString('latin1');
      const first = +dictValue(s.dict, 'First');
      objStmCache.set(e.stm, { data, first, nums: data.slice(0, first).trim().split(/\s+/).map(Number) });
    }
    const { data, first, nums } = objStmCache.get(e.stm);
    const to = e.idx * 2 + 3 < nums.length ? first + nums[e.idx * 2 + 3] : data.length;
    return data.slice(first + nums[e.idx * 2 + 1], to).trim();
  }
  throw new Error(`Обект ${num} липсва`);
}

// Линеаризацията (бързо отваряне в мрежата) отпада: речникът ѝ и потокът с подсказки сочат стари позиции.
const skip = new Set();
for (const [num, e] of entries) {
  if (e.type !== 1) continue;
  const head = str.slice(e.offset, e.offset + 300);
  if (!/\/Linearized(?=[\s/<>])/.test(head)) continue;
  skip.add(num);
  const h = /\/H\s*\[\s*(\d+)/.exec(head);
  if (h) for (const [n2, e2] of entries) if (e2.type === 1 && e2.offset === +h[1]) skip.add(n2);
}

// ---------- Снимките ----------
// Снимки, ползвани като маска на друга снимка, не се пипат.
const masks = new Set([...str.matchAll(/\/(?:SMask|Mask)\s+(\d+)\s+\d+\s+R/g)].map((m) => +m[1]));
const isPlainJpeg = (num, d) =>
  !masks.has(num) && /\/Subtype\s*\/Image(?![\w])/.test(d) && /\/Filter\s*\/DCTDecode(?![\w])/.test(d) &&
  /\/BitsPerComponent\s*8(?!\d)/.test(d) && /\/ColorSpace\s*\/Device(CMYK|Gray|RGB)(?![\w])/.test(d) &&
  !/\/(Decode|SMask|Mask|ImageMask)(?![\w])/.test(d);

function hasAdobeMarker(jpeg) {
  // Маркер APP14 „Adobe“ – по него libvips решава, че CMYK стойностите са обърнати (като при Photoshop).
  for (let p = 2; p + 4 < jpeg.length && jpeg[p] === 0xff; p += 2 + jpeg.readUInt16BE(p + 2)) {
    if (jpeg[p + 1] === 0xee && jpeg.toString('latin1', p + 4, p + 9) === 'Adobe') return true;
    if (jpeg[p + 1] === 0xda) break; // начало на данните
  }
  return false;
}

function cmykTiff(raw, width, height) {
  // Некомпресиран CMYK TIFF с ICC профила на PDF.js – за да го преобразува sharp в sRGB.
  const tags = [
    [256, 4, 1, width], [257, 4, 1, height], [258, 3, 4, 'bps'], [259, 3, 1, 1], [262, 3, 1, 5],
    [273, 4, 1, 'data'], [277, 3, 1, 4], [278, 4, 1, height], [279, 4, 1, raw.length],
    [284, 3, 1, 1], [332, 3, 1, 1], [34675, 7, CMYK_ICC.length, 'icc'],
  ];
  const bpsOff = 8 + 2 + tags.length * 12 + 4;
  const iccOff = bpsOff + 8;
  const dataOff = iccOff + CMYK_ICC.length + (CMYK_ICC.length & 1);
  const head = Buffer.alloc(dataOff);
  head.write('II*\0', 0, 'latin1');
  head.writeUInt32LE(8, 4);
  head.writeUInt16LE(tags.length, 8);
  tags.forEach(([tag, type, count, v], i) => {
    const o = 10 + i * 12;
    const val = { bps: bpsOff, icc: iccOff, data: dataOff }[v] ?? v;
    head.writeUInt16LE(tag, o);
    head.writeUInt16LE(type, o + 2);
    head.writeUInt32LE(count, o + 4);
    if (type === 3 && count === 1) head.writeUInt16LE(val, o + 8);
    else head.writeUInt32LE(val, o + 8);
  });
  for (let k = 0; k < 4; k++) head.writeUInt16LE(8, bpsOff + k * 2);
  CMYK_ICC.copy(head, iccOff);
  return Buffer.concat([head, raw]);
}

async function recompress(span) {
  const jpeg = buf.subarray(span.dataStart, span.dataEnd);
  const size = { width: MAX, height: MAX, fit: 'inside', withoutEnlargement: true };
  const cmyk = /\/DeviceCMYK/.test(span.dict);
  let img;
  if (cmyk) {
    // В PDF стойностите на CMYK JPEG се четат както са, а libvips ги обръща при маркер Adobe.
    // Затова: суров CMYK → обратно обръщане при нужда → sRGB с профила на PDF.js.
    const { data, info } = await sharp(jpeg).pipelineColourspace('cmyk').resize(size).toColourspace('cmyk')
      .raw().toBuffer({ resolveWithObject: true });
    if (info.channels !== 4) return null;
    if (hasAdobeMarker(jpeg)) for (let i = 0; i < data.length; i++) data[i] = 255 - data[i];
    img = sharp(cmykTiff(data, info.width, info.height)).toColourspace('srgb');
  } else {
    // В PDF вграденият в JPEG профил не важи – цветовото пространство е това от речника.
    img = sharp(jpeg, { ignoreIcc: true }).resize(size).toColourspace(/\/DeviceGray/.test(span.dict) ? 'b-w' : 'srgb');
  }
  const { data: out, info } = await img.jpeg({ quality: QUALITY, mozjpeg: true }).toBuffer({ resolveWithObject: true });
  if (out.length > jpeg.length * 0.9) return null; // не си струва
  let dict = span.dict
    .replace(/\/Width(?![\w])\s*\d+/, `/Width ${info.width}`)
    .replace(/\/Height(?![\w])\s*\d+/, `/Height ${info.height}`)
    .replace(/\/Length(?![\w])\s*\d+(\s+\d+\s+R)?/, `/Length ${out.length}`)
    .replace(/\/DecodeParms\s*<<[^>]*>>/, '');
  if (cmyk) dict = dict.replace(/\/ColorSpace\s*\/DeviceCMYK/, '/ColorSpace/DeviceRGB');
  return { dict, data: out };
}

// ---------- Запис ----------
const parts = [];
const md5 = crypto.createHash('md5');
let pos = 0;
const write = (b) => {
  const x = typeof b === 'string' ? Buffer.from(b, 'latin1') : b;
  parts.push(x);
  md5.update(x);
  pos += x.length;
};
const version = Math.max(1.5, Number(/^%PDF-(\d\.\d)/.exec(str)[1])); // xref поток иска поне 1.5
write(`%PDF-${version.toFixed(1)}\n%\xe2\xe3\xcf\xd3\n`);

const newOffsets = new Map();
let images = 0, before = 0, after = 0, kept = 0;
const ordered = [...entries].filter(([n, e]) => e.type === 1 && !skip.has(n)).sort((a, b) => a[1].offset - b[1].offset);
for (const [num, e] of ordered) {
  const span = objectSpan(e.offset);
  if (span.num !== num) throw new Error(`Позицията на обект ${num} сочи към обект ${span.num}`);
  if (span.dict && /\/Type\s*\/XRef(?![\w])/.test(span.dict)) continue; // старата таблица на обектите
  newOffsets.set(num, { offset: pos, gen: e.gen });
  let re = null;
  if (span.dataStart > 0 && isPlainJpeg(num, span.dict)) {
    try {
      re = await recompress(span);
    } catch (err) {
      console.warn(`обект ${num}: снимката остава както е (${err.message})`);
    }
    if (!re) kept++;
  }
  if (re) {
    images++;
    before += span.dataEnd - span.dataStart;
    after += re.data.length;
    write(`${num} ${e.gen} obj\n${re.dict}\nstream\n`);
    write(re.data);
    write('\nendstream\nendobj\n');
  } else {
    write(buf.subarray(span.start, span.end));
    write('\n');
  }
}

// Нова таблица на обектите като поток (/Type /XRef), W = [1 4 2].
const xrefNum = Math.max(...entries.keys()) + 1;
const size = xrefNum + 1;
const xrefOffset = pos;
newOffsets.set(xrefNum, { offset: xrefOffset, gen: 0 });
const rows = Buffer.alloc(size * 7);
for (let n = 0; n < size; n++) {
  const r = n * 7, w = newOffsets.get(n), e = entries.get(n);
  if (w) { rows[r] = 1; rows.writeUInt32BE(w.offset, r + 1); rows.writeUInt16BE(w.gen, r + 5); }
  else if (e?.type === 2 && newOffsets.has(e.stm)) { rows[r] = 2; rows.writeUInt32BE(e.stm, r + 1); rows.writeUInt16BE(e.idx, r + 5); }
  else if (n === 0) rows.writeUInt16BE(65535, r + 5);
}
const packed = zlib.deflateSync(rows);
// /ID: първата част остава, втората е нова – файлът е променен.
const oldId = /<([0-9A-Fa-f]*)>/.exec(dictValue(trailer, 'ID') ?? '')?.[1];
const digest = md5.copy().digest('hex');
const id = `/ID [<${oldId ?? digest}><${digest}>]`;
const keep = ['Root', 'Info'].map((k) => (dictValue(trailer, k) ? `/${k} ${dictValue(trailer, k)}` : '')).join(' ');
write(`${xrefNum} 0 obj\n<< /Type /XRef /Size ${size} /W [1 4 2] ${keep} ${id} /Filter /FlateDecode /Length ${packed.length} >>\nstream\n`);
write(packed);
write(`\nendstream\nendobj\nstartxref\n${xrefOffset}\n%%EOF\n`);

// Проверка: всеки запис в новата таблица сочи точно към своя обект.
const result = Buffer.concat(parts);
for (const [num, { offset, gen }] of newOffsets) {
  if (!result.toString('latin1', offset, offset + 24).startsWith(`${num} ${gen} obj`)) throw new Error(`Грешна позиция за обект ${num}`);
}
fs.writeFileSync(output, result);
const mb = (b) => (b / 1048576).toFixed(1).replace('.', ',') + ' MB';
console.log(`${input}: ${mb(buf.length)} → ${output}: ${mb(result.length)}`);
console.log(`снимки: ${images} подменени (${mb(before)} → ${mb(after)}), ${kept} оставени; до ${MAX} px, JPEG ${QUALITY}`);
