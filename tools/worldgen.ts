// Порядок украшений из записи игры → src/core/worldgen/gen/order.ts:  node tools/worldgen.ts
import { readFileSync, writeFileSync } from 'node:fs';
const root = new URL('..', import.meta.url).pathname;
export const render = () => { const o = JSON.parse(readFileSync(root + 'data/game/26.3/worldgen/_features.json', 'utf8'));
  return `// Сделано tools/worldgen.ts из записи игры — руками не править.\n/** украшения обычного мира по шагам (FeatureSorter): место в списке — номер, от него случайное */\nexport const ORDER: string[][] = [\n${o.steps.map((l: string[]) => '  ' + JSON.stringify(l.map(n => n.replace('minecraft:', '')))).join(',\n')}\n];\n`; };
if (process.argv[1]?.endsWith('tools/worldgen.ts')) writeFileSync(root + 'src/core/worldgen/gen/order.ts', render());
