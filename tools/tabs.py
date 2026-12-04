# Порядок вкладок творческого из выгрузки MF-TabDump → src/engine/tabs.ts
# python3 tools/tabs.py mf-tabdump.json > src/engine/tabs.ts
import json, sys
d = json.load(open(sys.argv[1]))
ids = {'building_blocks': 'buildingBlocks', 'colored_blocks': 'coloredBlocks', 'natural_blocks': 'natural', 'functional_blocks': 'functional', 'redstone_blocks': 'redstone'}
print(f"// Порядок вкладок творческого — выгружен из игры {d['minecraft']} модом MF-TabDump (tools/tabs.py). Руками не править.")
print('export const TAB_ORDER: Record<string, string[]> = {')
for t in d['tabs']:
    k = ids.get(t['id'].removeprefix('minecraft:'))
    if k: print(f"  {k}: '{' '.join(x.removeprefix('minecraft:') for x in t['items'])}'.split(' '),")
print('};')
