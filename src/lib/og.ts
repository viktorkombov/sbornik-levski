// Картинка за споделяне (og:image) от корицата на тома – JPEG, абсолютен адрес.
import { getImage } from 'astro:assets';
import type { ImageMetadata } from 'astro';

export async function ogImage(img: ImageMetadata | undefined, site: URL | undefined) {
  if (!img || !site) return undefined;
  const r = await getImage({ src: img, width: 800, format: 'jpeg', quality: 80 });
  return new URL(r.src, site).href;
}
