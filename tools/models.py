# Модели из выгрузки MF-GameDump (models.json) → public/models/<имя>.json для MF-Blocks.
# python3 tools/models.py data/game/26.3/models.json.gz player=minecraft:player#main [имя=слой …] (или mf-gamedump/models.json)
# Часть: x,y,z, xRot,yRot,zRot (поза), scale (если не 1), polys — многоугольники [x,y,z,u,v]×4 + нормаль (точки — в пикселях модели, u/v — доли текстуры), children
import gzip, json, sys
d = json.load((gzip.open if sys.argv[1].endswith('.gz') else open)(sys.argv[1]))
def part(p, name=None):
    o = {'name': name} if name else {}
    o |= {k: round(p[k], 5) for k in ('x', 'y', 'z', 'xRot', 'yRot', 'zRot') if p.get(k)}
    if any(p.get(k, 1) != 1 for k in ('xScale', 'yScale', 'zScale')): o['scale'] = [round(p[k], 5) for k in ('xScale', 'yScale', 'zScale')] # пещерный паук — 0.7 обычного, кадавр — 1.0625 зомби
    polys = [sum(([v['x'], v['y'], v['z'], round(v['u'], 6), round(v['v'], 6)] for v in q['vertices']), []) + list(q['normal']) for c in p.get('cubes', []) for q in c['polygons']]
    if polys: o['polys'] = polys
    ch = [part(c, k) for k, c in p.get('children', {}).items()] # имя части — для анимаций (head, right_arm…)
    if ch: o['children'] = ch
    return o
# мобы: python3 tools/models.py data/game/26.3/models.json.gz cow=minecraft:cow#main … → public/models/mob/<вид>.json — mob/ в имени
for arg in sys.argv[2:]:
    name, layer = arg.split('=', 1)
    json.dump(part(d['layers'][layer]), open(f'public/models/{name}.json', 'w'), separators=(',', ':'))
    print(name, layer)
