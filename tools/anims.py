# Анимации по кадрам (client/animation/definitions/*.java) → public/models/anim/<имя>.json: {len, loop, ch: [[часть, 'p'|'r'|'s', [[t, x, y, z, плавно ли], …]], …]}
# запуск: python3 tools/anims.py <папка definitions> RABBIT_HOP=rabbit_hop …   (числа — как в игре: сдвиг y с минусом, повороты в радианах)
import json, math, os, re, sys
src = ''.join(open(os.path.join(sys.argv[1], f)).read() for f in sorted(os.listdir(sys.argv[1])))
n = lambda s: float(s.strip().rstrip('FD'))
for pair in sys.argv[2:]:
    key, name = pair.split('='); cls, field = key.split('.'); text = open(os.path.join(sys.argv[1], cls + '.java')).read()
    body = re.search(r'AnimationDefinition ' + field + r' = (.*?);\n', text, re.S).group(1); ch = []
    for bone, what, frames in re.findall(r'addAnimation\(\s*"(\w+)",\s*new AnimationChannel\(\s*AnimationChannel\.Targets\.(\w+),(.*?)\n\s*\)\s*\)', body, re.S):
        out = []
        for t, kind, x, y, z, how in re.findall(r'new Keyframe\(\s*([\d.F]+),\s*KeyframeAnimations\.(\w+)\(([^,]+),([^,]+),([^)]+)\),\s*AnimationChannel\.Interpolations\.(\w+)', frames):
            v = [n(x), n(y), n(z)]; v = [v[0], -v[1], v[2]] if kind == 'posVec' else [a * math.pi / 180 for a in v] if kind == 'degreeVec' else [a - 1 for a in v]
            out.append([n(t), *[round(a, 5) + 0.0 for a in v], int(how == 'CATMULLROM')])
        assert len(out) == frames.count('new Keyframe('), (name, bone)
        if any(any(f[1:4]) for f in out): ch.append([bone, what[0].lower(), out])
    assert body.count('addAnimation(') >= len(ch) > 0, name
    json.dump({'len': n(re.search(r'withLength\(([\d.F]+)\)', body).group(1)), 'loop': int('.looping()' in body), 'ch': ch}, open(f'public/models/anim/{name}.json', 'w'), separators=(',', ':')); print(name, len(ch), body.count('addAnimation('))
