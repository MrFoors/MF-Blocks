# Порядок вкладок творческого из выгрузки MF-GameDump → src/engine/tabs.ts
# python3 tools/tabs.py mf-gamedump/tabs.json > src/engine/tabs.ts   (или старый mf-tabdump.json — формат тот же)
import json, sys
d = json.load(open(sys.argv[1]))
ids = {'building_blocks': 'buildingBlocks', 'colored_blocks': 'coloredBlocks', 'natural_blocks': 'natural', 'functional_blocks': 'functional', 'redstone_blocks': 'redstone',
       'tools_and_utilities': 'tools', 'combat': 'combat', 'food_and_drinks': 'food', 'ingredients': 'ingredients', 'spawn_eggs': 'spawnEggs', 'op_blocks': 'op'}
print(f"// Порядок вкладок творческого — выгружен из игры {d['minecraft']} модом MF-GameDump (tools/tabs.py). Руками не править.")
print('export const TAB_ORDER: Record<string, string[]> = {')
for t in d['tabs']:
    k = ids.get(t['id'].removeprefix('minecraft:'))
    if k: print(f"  {k}: '{' '.join(x.removeprefix('minecraft:') for x in t['items'])}'.split(' '),")
print('};')
