// Порядок украшений из записи игры → src/core/worldgen/gen/order.ts:  node tools/worldgen.ts
import { readFileSync, writeFileSync } from 'node:fs';
const root = new URL('..', import.meta.url).pathname;
const list = (file: string) => JSON.parse(readFileSync(root + 'data/game/26.3/worldgen/' + file, 'utf8')).steps.map((l: string[]) => '  ' + JSON.stringify(l.map(n => n.replace('minecraft:', '')))).join(',\n');
export const render = () => {
  return `// Сделано tools/worldgen.ts из записи игры — руками не править.\n/** украшения обычного мира по шагам (FeatureSorter): место в списке — номер, от него случайное */\nexport const ORDER: string[][] = [\n${list('_features.json')}\n];\n/** то же для Незера */\nexport const ORDER_NETHER: string[][] = [\n${list('_features.nether.json')}\n];\n/** и для Края */\nexport const ORDER_END: string[][] = [\n${list('_features.end.json')}\n];\n`; };
if (process.argv[1]?.endsWith('tools/worldgen.ts')) writeFileSync(root + 'src/core/worldgen/gen/order.ts', render());
