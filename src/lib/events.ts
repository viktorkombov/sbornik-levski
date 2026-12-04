// Събития от галерията със снимките им (от папката на всяко събитие), най-новите първи.
import { getCollection } from 'astro:content';
import type { ImageMetadata } from 'astro';

const files = import.meta.glob<{ default: ImageMetadata }>('/src/content/events/*/*.{jpg,jpeg,png,webp,JPG,JPEG,PNG,WEBP}', {
  eager: true,
});

export type Photo = { file: string; src: ImageMetadata; caption?: string };

// Зарежда се веднъж за целия build (ползва се от всяка страница на статия).
let cache: ReturnType<typeof readEvents> | undefined;
export const loadEvents = () => (cache ??= readEvents());

async function readEvents() {
  const events = await getCollection('events');
  return events
    .map((e) => {
      const prefix = `/src/content/events/${e.id}/`;
      const photos: Photo[] = Object.entries(files)
        .filter(([p]) => p.startsWith(prefix))
        .map(([p, m]) => {
          const file = p.slice(prefix.length);
          return { file, src: m.default, caption: e.data.captions[file] };
        })
        .sort((a, b) => a.file.localeCompare(b.file, 'bg', { numeric: true }));
      const cover = photos.find((p) => p.file === e.data.cover) ?? photos[0];
      return { ...e, photos, cover };
    })
    .sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}

export const dateLabel = (d: Date) =>
  new Intl.DateTimeFormat('bg', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d);
