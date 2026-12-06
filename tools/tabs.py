# Порядок вкладок творческого из выгрузки MF-GameDump → src/core/assets/tabs.ts
# python3 tools/tabs.py mf-gamedump/tabs.json > src/core/assets/tabs.ts   (или старый mf-tabdump.json — формат тот же)
# Новая выгрузка (stacks) — с содержимым предметов: каждое зелье, стрела с эффектом, зачарованная книга, свет 0…15 — отдельно,
# имя предмета-варианта «potion#swiftness», «enchanted_book#sharpness.5», «light#15»; названия (на языке игры), цвета зелий
# и компоненты (для рамок и экспорта схем) — VNAME, VCOLOR, VCOMP; точки особых моделей в слоте — public/gui.json
import json, sys
d = json.load(open(sys.argv[1]))
ids = {'building_blocks': 'buildingBlocks', 'colored_blocks': 'coloredBlocks', 'natural_blocks': 'natural', 'functional_blocks': 'functional', 'redstone_blocks': 'redstone',
       'tools_and_utilities': 'tools', 'combat': 'combat', 'food_and_drinks': 'food', 'ingredients': 'ingredients', 'spawn_eggs': 'spawnEggs', 'op_blocks': 'op'}
rid = lambda s: str(s).removeprefix('minecraft:')
vname, vcolor, vcomp, gui, tips = {}, {}, {}, {}, {}
def variant(st):
    c = st.get('components') or {}
    if not c: return None
    c = {rid(k): v for k, v in c.items()}
    if 'potion_contents' in c:
        p = c['potion_contents']; p = p if isinstance(p, str) else p.get('potion')
        if p: return rid(p)
    for k in ('stored_enchantments', 'enchantments'):
        if k in c:
            e = c[k]; e = e.get('levels', e) if isinstance(e, dict) else e
            return '.'.join(f'{rid(n)}.{l}' for n, l in e.items())
    if 'block_state' in c: return '.'.join(str(v) for v in c['block_state'].values())
    if 'painting/variant' in c: return rid(c['painting/variant'])
    if 'instrument' in c: return rid(c['instrument'])
    if 'fireworks' in c: return str(c['fireworks'].get('flight_duration', 1))
    if 'ominous_bottle_amplifier' in c: return str(c['ominous_bottle_amplifier'])
    if 'suspicious_stew_effects' in c: return '.'.join(rid(e['id']) for e in c['suspicious_stew_effects'])
    if 'banner_patterns' in c: return 'ominous' if st.get('name', '').lower() != '' and len(c['banner_patterns']) == 8 else str(abs(hash(json.dumps(c))) % 10**6)
    return None
# текстура там, где игра берёт её из своего набора (Sheets), а не из вида отрисовки: выгрузка её не знает
def tex_of(i):
    import re
    if i.endswith('shulker_box'): return 'entity/shulker/shulker' + ('_' + i[:-12] if i != 'shulker_box' else '')
    if i.endswith('_banner'): return 'entity/banner/banner_base'
    if i == 'ender_chest': return 'entity/chest/ender'
    if i == 'trapped_chest': return 'entity/chest/trapped'
    if i.endswith('copper_chest'): m = re.match(r'(?:waxed_)?(exposed|weathered|oxidized)?_?copper_chest', i); return 'entity/chest/copper' + ('_' + m.group(1) if m and m.group(1) else '')
    if i.endswith('chest'): return 'entity/chest/normal'
    if i.endswith('copper_golem_statue'): m = re.match(r'(?:waxed_)?(exposed|weathered|oxidized)?_?copper_golem_statue', i); return 'entity/copper_golem/copper_golem' + ('_' + m.group(1) if m and m.group(1) else '')
    if i == 'shield': return 'entity/shield/shield_base_nopattern'
    return None
print(f"// Порядок вкладок творческого — выгружен из игры {d['minecraft']} модом MF-GameDump (tools/tabs.py). Руками не править.")
print('export const TAB_ORDER: Record<string, string[]> = {')
for t in d['tabs']:
    k = ids.get(rid(t['id']))
    if not k: continue
    out = []
    for i, x in enumerate(t['items']):
        st = (t.get('stacks') or [None] * len(t['items']))[i] or {}
        v = variant(st); n = rid(x) + ('#' + v if v else '')
        if v:
            base_name = next((x.get('name') for x in (t.get('stacks') or []) if x.get('id') == st.get('id') and not x.get('components')), None)
            if st.get('name') and st['name'] != base_name and len({x.get('name') for x in t['stacks'] if x.get('id') == st.get('id')}) > 1: vname[n] = st['name']
            vcomp[n] = st['components']
            if 'color' in st: vcolor[v] = st['color'] & 0xffffff
        tp = st.get('tip') or []
        if len(tp) > 1 or (tp and tp[0] and tp[0][0].get('c', 0xffffff) != 0xffffff): tips[n] = tp # подсказка целиком: название (цветом редкости, «Незеритовое улучшение») и строки под ним
        if st.get('gui'): gui[n] = [{**{k: d[k] for k in ('tex', 'tint', 'v') if k in d}, 'tex': d.get('tex') or tex_of(rid(x))} for d in st['gui'] if d.get('v')]
        out.append(n)
    print(f"  {k}: '{' '.join(out)}'.split(' '),")
print('};')
print('// названия вариантов (как в игре, на языке выгрузки), цвета зелий по зелью, компоненты предмета')
print('export const VNAME: Record<string, string> = ' + json.dumps(vname, ensure_ascii=False) + ';')
print('export const VCOLOR: Record<string, number> = ' + json.dumps(vcolor) + ';')
print('export const VCOMP: Record<string, any> = ' + json.dumps(vcomp, ensure_ascii=False) + ';')
# подсказки предметов, как в игре (строки после названия: отделка шаблона, эффекты, чары…) → public/tips.json
if tips:
    import os
    json.dump(tips, open(os.path.join(os.path.dirname(__file__), '..', 'public', 'tips.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
# особые модели (флаги, головы, статуи, сундуки, щит) — как их рисует игра в слоте → public/gui.json
if gui:
    import os
    json.dump(gui, open(os.path.join(os.path.dirname(__file__), '..', 'public', 'gui.json'), 'w'), separators=(',', ':'))
