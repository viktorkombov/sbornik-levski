// Търсене в каталога, което не зависи от клавиатурната подредба.
// Едно и също натискане на клавишите дава различни букви според включената подредба. Затова освен
// буквалното търсене пробваме и как би изглеждал текстът на другите подредби:
//   „levski“  – латиница вместо фонетична;  „.eliur“ – латиница вместо БДС;
//   „веэянс“  – включена БДС, а се пише по фонетична (и обратното).

const KEYS = "`qwertyuiop[]\\asdfghjkl;'zxcvbnm,./";
// Знакът на всяка позиция отговаря на клавиша от KEYS.
const BDS = "`,уеишщксдзц;\\ьяаожгтнвмчюйъэфхпрлб";
const PHONETIC = "чявертъуиопшщюасдфгхйкл;'зьцжбнм,./"; // традиционна фонетична
const PHONETIC_NEW = "ючшертъуиопящьасдфгхйкл;'зжцвбнм,./"; // фонетична по БДС 5237:2006

const zip = (from: string, to: string) => new Map([...from].map((c, i) => [c, to[i]]));
const apply = (s: string, m: Map<string, string>) => [...s].map((c) => m.get(c) ?? c).join('');

const toBds = zip(KEYS, BDS);
const phonetics = [PHONETIC, PHONETIC_NEW];
const SHIFTED = zip('~{}|:"<>?', "`[]\\;',./"); // с натиснат Shift

// Латиница по звучене (Закон за транслитерацията и разпространени изписвания).
const SOUNDS: [RegExp, string][] = [
  [/sht/g, 'щ'], [/sh/g, 'ш'], [/ch/g, 'ч'], [/zh/g, 'ж'], [/ts|tz/g, 'ц'], [/yu/g, 'ю'], [/ya/g, 'я'],
  [/ia(?![a-z])/g, 'ия'], [/yo/g, 'йо'],
];
const LETTERS = zip('abcdefghijklmnopqrstuvwxyz', 'абцдефгхижклмнопярстувшьйз');
const bySound = (s: string) => apply(SOUNDS.reduce((r, [from, to]) => r.replace(from, to), s), LETTERS);

export const normalize = (s: string) => s.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();

const other = (q: string, list: string[]) => [...new Set(list.map(normalize))].filter((r) => r.length > 1 && r !== q);

// Латиница, прочетена като кирилица: фонетични подредби и изписване по звучене.
function phoneticReadings(q: string) {
  if (q.length < 3 || !/[a-z]/.test(q)) return [];
  return other(q, [bySound(q), ...phonetics.map((p) => apply(apply(q, SHIFTED), zip(KEYS, p)))]);
}

// Текст, писан при погрешно включена подредба.
function wrongLayoutReadings(q: string) {
  if (q.length < 3) return [];
  const keys = apply(q, SHIFTED);
  return other(q, [
    apply(keys, toBds),
    ...phonetics.flatMap((p) => [
      apply(apply(keys, zip(p, KEYS)), toBds), // писано по БДС, включена фонетична
      apply(apply(keys, zip(BDS, KEYS)), zip(KEYS, p)), // писано по фонетична, включена БДС
    ]),
  ]);
}

// Кои изписвания да се търсят и – ако буквалното не дава нищо – как е разчетено написаното.
// Погрешната подредба се пробва само когато иначе няма резултат, за да не излизат случайни съвпадения.
export function readQuery(raw: string, texts: string[]): { terms: string[]; read?: string } {
  const q = normalize(raw);
  if (!q) return { terms: [] };
  const hits = (term: string) => texts.some((t) => t.includes(term));
  const phonetic = phoneticReadings(q).filter(hits);
  if (hits(q)) return { terms: [q, ...phonetic] };
  const terms = phonetic.length ? phonetic : wrongLayoutReadings(q).filter(hits);
  return terms.length ? { terms, read: terms[0] } : { terms: [q] };
}
