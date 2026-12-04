import { defineCollection, reference } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { themes } from './site';

const pages = z.object({ from: z.number().int().positive(), to: z.number().int().positive() });

// Автор: собствено име(на) и фамилия поотделно – за подредбата по фамилия и за Google Scholar.
// en – името на латиница, както е отпечатано при английското резюме (по желание).
const person = z.object({ given: z.string(), family: z.string(), en: z.string().optional() });

// Том: src/content/volumes/tom-N.md
const volumes = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/volumes' }),
  schema: ({ image }) =>
    z.object({
      number: z.number().int().positive(),
      title: z.string(),
      subtitle: z.string().optional(),
      titleEn: z.string().optional(),
      year: z.number().int(),
      place: z.string(),
      isbn: z.string().optional(),
      publisher: z.string().optional(),
      editors: z.array(z.object({ role: z.string(), names: z.array(z.string()) })).default([]),
      // Кратко представяне на тома – на рафта в началото и на страницата на тома.
      intro: z.string(),
      // PDF за четене: път от public/, напр. /pdf/tom-1.pdf
      pdf: z.string(),
      // Колко страници е изместена номерацията: страница в PDF = печатна страница + pdfPageOffset.
      pdfPageOffset: z.number().int().default(0),
      // Корица и гръбче (изрязани от файла за печат) – src/assets/covers/
      cover: image().optional(),
      spine: image().optional(),
      spineColor: z.string().default('#7A2318'),
      // Части от съдържанието, които не са статии (уводни думи, списък на авторите).
      extras: z.array(z.object({ title: z.string(), author: z.string().optional(), pages })).default([]),
    }),
});

// Статия: src/content/articles/<адрес-на-латиница>.md
const articles = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/articles' }),
  schema: z.object({
    title: z.string(),
    titleEn: z.string().optional(),
    authors: z.array(person).min(1),
    volume: reference('volumes'),
    // Раздел в тома, ако томът има раздели (напр. „Студентски дебюти“).
    section: z.string().optional(),
    theme: z.enum(themes),
    pages,
    keywords: z.array(z.string()).default([]),
    keywordsEn: z.array(z.string()).default([]),
    abstract: z.string().optional(),
    abstractEn: z.string().optional(),
  }),
});

// Събитие в галерията: папка src/content/events/<адрес>/ с index.md и снимките (jpg, png, webp).
// Снимките се взимат автоматично от папката, подредени по име на файла (01.jpg, 02.jpg …).
const events = defineCollection({
  loader: glob({
    pattern: '*/index.md',
    base: './src/content/events',
    generateId: ({ entry }) => entry.split(/[\\/]/)[0],
  }),
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    place: z.string().optional(),
    // Надписи под снимките: име на файла → текст. Без надпис снимката получава общ алтернативен текст.
    captions: z.record(z.string(), z.string()).default({}),
    // Снимка за списъка на събитията (име на файла); по подразбиране – първата.
    cover: z.string().optional(),
    // YouTube видео: идентификаторът от адреса (watch?v=…). article – адресът на свързана статия.
    videos: z
      .array(z.object({ id: z.string().regex(/^[\w-]{11}$/), title: z.string(), article: reference('articles').optional() }))
      .default([]),
  }),
});

export const collections = { volumes, articles, events };
