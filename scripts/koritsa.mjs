// Изрязва лицевата корица и ивица с гръбчето от изображение на целия лист на корицата
// (задна корица + гръбче + лицева корица, заедно с обрезите) – както е подготвен за печат.
// Употреба: node scripts/koritsa.mjs <изображение> <номер на тома> [--format 165x235] [--bleed 5]
// Пример:   node scripts/koritsa.mjs "D:/Печат/korica-tom-6.tif" 6
// Резултат: src/assets/covers/tom-6-front.jpg (корицата, без обрезите)
//           src/assets/covers/tom-6-spine.jpg (гръбчето ± 8 мм – за рафта на началната страница)
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args.splice(i, 2)[1] : def;
};
const [W, H] = opt('format', '165x235').split('x').map(Number); // формат на книгата в мм
const BLEED = Number(opt('bleed', 5)); // обрез от всяка страна в мм
const MARGIN = 8; // ивицата хваща по 8 мм от кориците от двете страни на гръбчето
const [src, n] = args;
if (!src || !n) {
  console.error('Употреба: node scripts/koritsa.mjs <изображение> <номер на тома> [--format 165x235] [--bleed 5]');
  process.exit(1);
}

const { width, height } = await sharp(src).metadata();
const pxPerMm = height / (H + 2 * BLEED); // мащабът идва от височината на листа
const spine = width / pxPerMm - 2 * BLEED - 2 * W; // остатъкът по ширина е гръбчето
if (!(spine > 0 && spine < 80)) {
  console.error(`Гръбчето излиза ${spine.toFixed(1)} мм – проверете --format и --bleed.`);
  process.exit(1);
}
const px = (mm) => Math.round(mm * pxPerMm);
const out = path.join(import.meta.dirname, '..', 'src', 'assets', 'covers');
fs.mkdirSync(out, { recursive: true });
const top = px(BLEED);
const h = Math.min(px(H), height - top);

const fx = px(BLEED + W + spine);
await sharp(src)
  .extract({ left: fx, top, width: Math.min(px(W), width - fx), height: h })
  .resize({ width: 1000, withoutEnlargement: true })
  .jpeg({ quality: 86, mozjpeg: true })
  .toFile(path.join(out, `tom-${n}-front.jpg`));

const sx = px(BLEED + W - MARGIN);
await sharp(src)
  .extract({ left: sx, top, width: px(spine + 2 * MARGIN), height: h })
  .resize({ height: 1000, withoutEnlargement: true })
  .jpeg({ quality: 88, mozjpeg: true })
  .toFile(path.join(out, `tom-${n}-spine.jpg`));

console.log(`гръбче ${spine.toFixed(1)} мм → src/assets/covers/tom-${n}-front.jpg и tom-${n}-spine.jpg`);
