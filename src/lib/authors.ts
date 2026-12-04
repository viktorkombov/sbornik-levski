// Автори, събрани от статиите. Един автор = еднакви име и фамилия във всички томове.
import type { load } from './data';
import { slug } from './translit';

type Article = Awaited<ReturnType<typeof load>>['articles'][number];

export type Author = { id: string; given: string; family: string; articles: Article[] };

const collator = new Intl.Collator('bg', { sensitivity: 'base' });

export function authorsFrom(articles: Article[]): Author[] {
  const map = new Map<string, Author>();
  for (const a of articles) {
    for (const p of a.data.authors) {
      const key = `${p.family}|${p.given}`;
      if (!map.has(key)) map.set(key, { id: slug(`${p.family} ${p.given}`), given: p.given, family: p.family, articles: [] });
      map.get(key)!.articles.push(a);
    }
  }
  return [...map.values()].sort((x, y) => collator.compare(x.family, y.family) || collator.compare(x.given, y.given));
}

// Първата буква на фамилията – за азбучния указател.
export const initial = (a: Author) => a.family[0].toLocaleUpperCase('bg');
