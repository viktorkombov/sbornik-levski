// Кратък указател за AI асистенти: какво е сайтът и къде са статиите.
import type { APIRoute } from 'astro';
import { site } from '../site';
import { load } from '../lib/data';
import { volLabel, authorsLabel } from '../lib/format';
import { url as withBase } from '../lib/url';

export const GET: APIRoute = async ({ site: url }) => {
  const { volumes, articles } = await load();
  const abs = (p: string) => new URL(withBase(p), url).href;
  const lines = [
    `# ${site.title}`,
    '',
    `> ${site.description}`,
    '',
    `Научна поредица „${site.series}“. Издател: ${site.publisher}, ${site.city}.`,
  ];
  for (const v of volumes) {
    lines.push('', `## ${volLabel(v.data.number)}${v.data.year ? ` (${v.data.year})` : ''}: ${v.data.title}`, '');
    lines.push(`- [За тома и съдържание](${abs(`/tom/${v.data.number}/`)})`);
    if (v.data.pdf) lines.push(`- [Целият том в PDF](${abs(v.data.pdf)})`);
    for (const a of articles.filter((x) => x.vol.id === v.id)) {
      lines.push(`- [${a.data.title}](${abs(`/statii/${a.id}/`)}): ${authorsLabel(a.data.authors)}`);
    }
  }
  return new Response(lines.join('\n') + '\n', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
