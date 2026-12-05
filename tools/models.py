# Модели из выгрузки MF-GameDump (models.json) → public/models/<имя>.json для MF-Blocks.
# python3 tools/models.py mf-gamedump/models.json shield=minecraft:shield#main [имя=слой …]
# Часть: x,y,z, xRot,yRot,zRot (поза), polys — многоугольники [x,y,z,u,v]×4 + нормаль (точки — в пикселях модели, u/v — доли текстуры), children
import json, sys
d = json.load(open(sys.argv[1]))
def part(p):
    o = {k: round(p[k], 5) for k in ('x', 'y', 'z', 'xRot', 'yRot', 'zRot') if p.get(k)}
    polys = [sum(([v['x'], v['y'], v['z'], round(v['u'], 6), round(v['v'], 6)] for v in q['vertices']), []) + list(q['normal']) for c in p.get('cubes', []) for q in c['polygons']]
    if polys: o['polys'] = polys
    ch = [part(c) for c in p.get('children', {}).values()]
    if ch: o['children'] = ch
    return o
for arg in sys.argv[2:]:
    name, layer = arg.split('=', 1)
    json.dump(part(d['layers'][layer]), open(f'public/models/{name}.json', 'w'), separators=(',', ':'))
    print(name, layer)
