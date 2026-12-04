// Подготвя снимки за галерията: до 2000 px по дългата страна, JPEG, завъртени според EXIF
// и без EXIF данните (дата, модел на апарата, GPS координати).
// Употреба: node scripts/snimki.mjs <папка-със-снимки> <папка-на-събитието>
// Пример:   node scripts/snimki.mjs "D:/Снимки/Конференция 2025" src/content/events/2025-11-konferentsia
// sharp идва заедно с Astro – не е нужно да се инсталира отделно.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const MAX = 2000;
const [src, dest] = process.argv.slice(2);
if (!src || !dest) {
  console.error('Употреба: node scripts/snimki.mjs <папка-със-снимки> <папка-на-събитието>');
  process.exit(1);
}
fs.mkdirSync(dest, { recursive: true });

const files = fs
  .readdirSync(src)
  .filter((f) => /\.(jpe?g|png|webp|tiff?)$/i.test(f))
  .sort((a, b) => a.localeCompare(b, 'bg', { numeric: true }));
if (!files.length) console.error('В папката няма снимки (jpg, png, webp, tif).');

for (const f of files) {
  // Име на латиница, без интервали: „IMG 0012.JPG“ → „img-0012.jpg“.
  const name = path.parse(f).name.toLowerCase().replace(/[^a-z0-9а-я]+/g, '-').replace(/^-|-$/g, '') + '.jpg';
  const out = path.join(dest, name);
  const info = await sharp(path.join(src, f))
    .rotate()
    .resize({ width: MAX, height: MAX, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 82, mozjpeg: true })
    .toFile(out);
  console.log(`${name}  ${info.width}×${info.height}  ${Math.round(info.size / 1024)} KB`);
}
