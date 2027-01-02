// Достижения из данных игры → src/core/player/gen/feats.ts. Теги раскрыты сразу, «minecraft:» убрано.
// Запуск: node tools/feats.ts <папка data/minecraft из ветки 26.3-data репозитория misode/mcmeta>
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
const D = process.argv[2].replace(/\/$/, '') + '/', read = (p: string) => JSON.parse(readFileSync(D + p, 'utf8').replaceAll('minecraft:', '').replaceAll('advancements.', '').replaceAll('gui/advancements/', ''));
const KIND: Record<string, string> = { entity_type: 'entity_type', blocks: 'block', items: 'item' };
const tag = (kind: string, n: string): string[] => read(`tags/${kind}/${n}.json`).values.flatMap((v: any) => { const s = typeof v === 'string' ? v : v.id; return s[0] === '#' ? tag(kind, s.slice(1)) : [s]; });
/** «#тег», имя или список → список имён */
const names = (kind: string, v: string | string[]) => [v].flat().flatMap(s => s[0] === '#' ? tag(kind, s.slice(1)) : [s]);
function lay(o: any): any {
  if (Array.isArray(o)) return o.map(lay); if (!o || typeof o !== 'object') return o;
  if (o.type === 'entity_properties') return lay(o.predicate); // всегда про того, о ком речь (entity: this)
  return Object.fromEntries(Object.entries(o).map(([k, v]) => k === 'head' && (v as any).components ? ['captain', true] : [k, KIND[k] && (typeof v === 'string' || Array.isArray(v) && typeof v[0] === 'string') ? names(KIND[k], v as string) : lay(v)])); // знамя отряда — словом: узор длинный, а флаг у нас и так отдельным признаком
}
const TABS = ['story', 'nether', 'end', 'adventure', 'husbandry'], out: string[] = [];
for (const t of TABS) for (const f of readdirSync(D + 'advancement/' + t).sort()) {
  const j = read(`advancement/${t}/${f}`), d = j.display, crit = Object.fromEntries(Object.entries<any>(j.criteria).map(([k, c]) => [k, [c.trigger, ...(c.conditions ? [lay(c.conditions)] : [])]])), keys = Object.keys(crit), need: string[][] = j.requirements ?? keys.map(k => [k]);
  const all = need.length === keys.length, any = need.length === 1 && need[0].length === keys.length; // обычно — все или любое; иначе списком
  out.push(JSON.stringify({ id: `${t}/${f.slice(0, -5)}`, ...(j.parent ? { up: j.parent } : {}), icon: d.icon, ...(d.frame && d.frame !== 'task' ? { frame: d.frame } : {}), ...(d.hidden ? { hidden: true } : {}), ...(d.background ? { bg: d.background.split('/').pop() } : {}), ...(d.show_toast === false ? { quiet: true } : {}), ...(d.announce_to_chat === false ? { mute: true } : {}), ...(j.rewards?.experience ? { xp: j.rewards.experience } : {}), crit, ...(all ? {} : { need: any ? 'any' : need }) }));
}
writeFileSync(new URL('../src/core/player/gen/feats.ts', import.meta.url), `// Сделано tools/feats.ts из данных игры 26.3 — руками не править
import type { Feat } from '../feats.ts';
export const FEATS: Feat[] = [
${out.join(',\n')}
];
`);
console.log(out.length);
