# Модели мобов из игры → public/models/mob: python3 tools/dev/mob-models.py evoker#main=evoker vex#main=vex (из корня репозитория)
import sys
import json,gzip,os
d=json.load(gzip.open('data/game/26.3/models.json.gz'))['layers']
def conv(p,name=None):
    o={}
    if name: o['name']=name
    for k in('x','y','z','xRot','yRot','zRot'):
        if p[k]: o[k]=p[k]
    s=[p['xScale'],p['yScale'],p['zScale']]
    if s!=[1,1,1]: o['scale']=s
    polys=[[c for v in q['vertices'] for c in(v['x'],v['y'],v['z'],v['u'],v['v'])]+q['normal'] for cu in p['cubes'] for q in cu['polygons']]
    if polys: o['polys']=polys
    ch=[conv(c,n) for n,c in p['children'].items()]
    if ch: o['children']=ch
    return o
def w(o,i): print(' '*i,o.get('name'),[o.get(q,0) for q in('x','y','z','xRot')],len(o.get('polys',[]))); [w(c,i+1) for c in o.get('children',[])]
for q in sys.argv[1:]:
    a,b=q.split('='); o=conv(d['minecraft:'+a]); json.dump(o,open(f'public/models/mob/{b}.json','w'),separators=(',',':')); print(b); w(o,0)
