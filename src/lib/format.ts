const ROMAN: [number, string][] = [
  [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'],
  [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
];

export function roman(n: number): string {
  let out = '';
  for (const [v, s] of ROMAN) while (n >= v) { out += s; n -= v; }
  return out;
}

export const volLabel = (n: number) => `Том ${roman(n)}`;

type Pages = { from: number; to: number };
export const pagesLabel = (p: Pages) => (p.from === p.to ? `с. ${p.from}` : `с. ${p.from}–${p.to}`);

export type Person = { given: string; family: string; en?: string };
export const fullName = (p: Person) => `${p.given} ${p.family}`;
// „Фамилия, Име“ – за подредба, за цитиране и за Google Scholar.
export const invertedName = (p: Person) => `${p.family}, ${p.given}`;
export const authorsLabel = (list: Person[]) => list.map(fullName).join(', ');

// Точка накрая, освен ако изречението вече завършва с . ? !
const dot = (s: string) => (/[.?!…]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);

// Цитиране: Фамилия, Име, Име Фамилия. Заглавие. – В: Заглавие на тома. Място, година, с. X–Y.
export function citation(
  a: { title: string; authors: Person[]; pages: Pages },
  v: { title: string; place: string; year: number },
): string {
  const names = a.authors.map((p, i) => (i === 0 ? invertedName(p) : fullName(p))).join(', ');
  return `${dot(names)} ${dot(a.title)} – В: ${dot(v.title)} ${v.place}, ${v.year}, ${pagesLabel(a.pages)}.`;
}

export const or = (value: string | undefined, placeholder: string) => value || `[${placeholder}]`;

// Колко статии: 1 статия, 2 статии
export const articlesCount = (n: number) => `${n} ${n === 1 ? 'статия' : 'статии'}`;
