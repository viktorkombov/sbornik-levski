// Транслитерация по Закона за транслитерацията (обтекаемата система) – за адреси на латиница.
const TR: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm',
  н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sht',
  ъ: 'a', ь: 'y', ю: 'yu', я: 'ya',
};

export const translit = (s: string) =>
  s.toLowerCase().replace(/ия(?![а-я])/g, 'ia').replace(/[а-я]/g, (c) => TR[c] ?? '');

export const slug = (s: string) => translit(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
