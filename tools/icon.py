# Иконка MF-Blocks: ч/б карандашный скетч от руки (горы, ёлки, озеро, трава) + жирный блок с белым свечением.
# Всё неровное нарочно: кривые линии, разный нажим, заход за углы, штриховка с пропусками и вылезанием за контур.
import random, math, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

random.seed(int(sys.argv[2]) if len(sys.argv) > 2 else 11)
N = 1024
OUT = sys.argv[1] if len(sys.argv) > 1 else '.'
R = random.uniform

def layer(): return Image.new('L', (N, N), 0)
def arr(im): return np.asarray(im, dtype=np.float32)

def stroke(dr, p, q, w=3.0, a=160, wob=1.6, over=7, bend=.05):
    """Карандашная линия: заход за концы, лёгкий изгиб, нажим сильнее в середине, дрожь."""
    L = math.dist(p, q) or 1; ux, uy = (q[0] - p[0]) / L, (q[1] - p[1]) / L
    o1, o2 = R(-2, over), R(-2, over)
    p = (p[0] - ux * o1, p[1] - uy * o1); q = (q[0] + ux * o2, q[1] + uy * o2)
    c = ((p[0] + q[0]) / 2 - uy * L * R(-bend, bend), (p[1] + q[1]) / 2 + ux * L * R(-bend, bend))
    n = max(3, int(L / 9)); pts = []
    for i in range(n + 1):
        t = i / n
        x = (1 - t) ** 2 * p[0] + 2 * (1 - t) * t * c[0] + t * t * q[0] + R(-wob, wob)
        y = (1 - t) ** 2 * p[1] + 2 * (1 - t) * t * c[1] + t * t * q[1] + R(-wob, wob)
        pts.append((x, y))
    k0 = R(.75, 1.1)
    for i in range(n):
        t = (i + .5) / n; pr = (.5 + .5 * math.sin(math.pi * t)) * k0 * R(.85, 1.1)
        dr.line([pts[i], pts[i + 1]], fill=int(min(255, a * pr)), width=max(1, round(w * (.65 + .5 * pr))))

def jitter(poly, j):
    return [(x + R(-j, j), y + R(-j, j)) for x, y in poly]

def rough_mask(poly, j=6, grow=5):
    """Маска фигуры с неровным краем — штриховка где-то не доходит, где-то вылезает."""
    m = layer(); ImageDraw.Draw(m).polygon(jitter(poly, j), fill=255)
    m = m.filter(ImageFilter.MaxFilter(2 * (grow // 2) + 1)).filter(ImageFilter.GaussianBlur(5))
    noise = np.random.default_rng(random.randint(0, 9999)).normal(0, 55, (N // 8, N // 8)).astype(np.float32)
    noise = np.asarray(Image.fromarray(noise).resize((N, N), Image.BILINEAR))
    near = arr(m.filter(ImageFilter.MaxFilter(15))) > 0 # неровность только у края, без брызг по всей картинке
    return np.clip((arr(m) - 128 + noise) * 3 + 128, 0, 255) / 255 * near

def hatch(poly, step=13, ang=-55, a=95, w=2.2, j=6):
    """Штриховка отдельными штрихами: шаг, угол и длина гуляют, есть пропуски."""
    im = layer(); dr = ImageDraw.Draw(im)
    xs = [x for x, _ in poly]; ys = [y for _, y in poly]
    cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    span = math.dist((min(xs), min(ys)), (max(xs), max(ys))) / 2 + 30
    k = -span
    while k < span:
        r = math.radians(ang + R(-4, 4)); dx, dy = math.cos(r), math.sin(r)
        bx, by = cx - dy * k, cy + dx * k
        t = -span
        while t < span: # линия кусками: иногда рука отрывается
            seg = R(span * .4, span * 1.6)
            if random.random() > .12:
                stroke(dr, (bx + dx * t, by + dy * t), (bx + dx * (t + seg), by + dy * (t + seg)), w=w, a=a * R(.6, 1.1), wob=1.1, over=0, bend=.02)
            t += seg + R(0, 18)
        k += step * R(.7, 1.35)
    return arr(im) * rough_mask(poly, j)

def outline(poly, closed=False, **kw):
    pts = poly + ([poly[0]] if closed else [])
    im = layer(); dr = ImageDraw.Draw(im)
    for i in range(len(pts) - 1): stroke(dr, pts[i], pts[i + 1], **kw)
    return arr(im)

ink = np.zeros((N, N), np.float32)
def add(a, k=1.0):
    global ink; ink = ink + a * k

# ─── пейзаж ─────────────────────────────────────────────────────────────
far = jitter([(0, 560), (140, 385), (255, 468), (395, 296), (548, 452), (705, 328), (850, 465), (1024, 392)], 12)
add(hatch(far + [(1024, 610), (0, 610)], step=17, ang=-62, a=48), .9)
add(outline(far, w=2.6, a=125, wob=2.2))
for (x, y) in [(395, 296), (705, 328), (140, 385)]: # снег — пара штрихов
    im = layer(); dr = ImageDraw.Draw(im)
    stroke(dr, (x - R(30, 50), y + R(40, 55)), (x - R(5, 15), y + R(25, 35)), w=2, a=90)
    stroke(dr, (x + R(5, 15), y + R(28, 38)), (x + R(35, 50), y + R(45, 58)), w=2, a=90); add(arr(im))
near = jitter([(0, 640), (115, 518), (232, 596), (338, 498), (480, 628)], 10)
add(hatch(near + [(0, 705)], step=10, ang=-33, a=92)); add(outline(near, w=3.6, a=175, wob=2))
near2 = jitter([(552, 642), (716, 498), (845, 592), (928, 520), (1024, 586)], 10)
add(hatch(near2 + [(1024, 705), (552, 705)], step=10, ang=-38, a=92)); add(outline(near2, w=3.6, a=175, wob=2))

im = layer(); dr = ImageDraw.Draw(im) # озеро — горизонтальные штрихи, гуще у берега
stroke(dr, (0, 712), (1024, 706), w=3, a=140, bend=.004, wob=2.4)
for i in range(30):
    y = 722 + i * R(7, 10)
    for x0 in (R(30, 300), R(600, 880)):
        if random.random() < .85: stroke(dr, (x0, y), (x0 + R(50, 240), y + R(-2, 2)), w=2, a=R(45, 115), wob=1, over=0, bend=.01)
add(arr(im))

def fir(x, y, h):
    x += R(-6, 6); h *= R(.9, 1.1); lean = R(-.06, .06)
    im = layer(); dr = ImageDraw.Draw(im)
    stroke(dr, (x, y), (x + lean * h * .2, y - h * .18), w=4, a=190)
    add(arr(im))
    for k in range(3):
        base = y - h * (.15 + k * .24) + R(-5, 5); top = y - h * (.5 + k * .24)
        bw = h * (.42 - k * .1); tx = x + lean * h * (k + 1) * .3
        tri = [(tx + R(-4, 4), top + R(-6, 6)), (x + bw * R(.85, 1.15), base + R(-5, 8)), (x - bw * R(.85, 1.15), base + R(-5, 8))]
        add(hatch(tri, step=7.5, ang=-72 + R(-8, 8), a=150, w=2, j=3))
        add(outline(tri, closed=True, w=2.8, a=205, wob=1.6, over=6))
for (x, y, h) in [(70, 762, 260), (178, 792, 200), (893, 772, 250), (984, 803, 188), (38, 884, 222), (992, 902, 208)]:
    fir(x, y, h)

im = layer(); dr = ImageDraw.Draw(im) # трава — пучки, разные
for _ in range(230):
    x = R(0, N); y = R(935, 1030)
    for s in range(random.randint(2, 4)):
        stroke(dr, (x, y), (x + R(-14, 14), y - R(12, 36)), w=2, a=R(70, 165), wob=.7, over=0, bend=.15)
add(arr(im))

paper = 241 + np.random.default_rng(3).normal(0, 3.2, (N, N)).astype(np.float32) # зерно бумаги
img = np.clip(paper - ink, 0, 255)

# ─── эмблема: блок, растушёвка графитом и неровное белое свечение ─────────
cx, cy, s = N / 2 + R(-6, 6), N / 2 + 10, 215
A, B, C, D = (cx, cy - s), (cx + s * .87, cy - s / 2), (cx, cy), (cx - s * .87, cy - s / 2)
E, F, G = (cx, cy + s), (cx - s * .87, cy + s / 2), (cx + s * .87, cy + s / 2)
A, B, C, D, E, F, G = jitter([A, B, C, D, E, F, G], 5)
top, left, right = [A, B, C, D], [D, C, E, F], [C, B, G, E]
blob = layer(); bd = ImageDraw.Draw(blob)
for poly in (top, left, right): bd.polygon(poly, fill=255)
smudge = arr(blob.filter(ImageFilter.MaxFilter(121)))
for _ in range(5): # растушёвка пальцем: несколько пятен со сдвигом
    sh = Image.fromarray(smudge.astype(np.uint8)).transform((N, N), Image.AFFINE, (1, 0, R(-30, 30), 0, 1, R(-30, 30)))
    smudge = np.maximum(smudge, arr(sh) * R(.6, .9))
smudge = arr(Image.fromarray(smudge.astype(np.uint8)).filter(ImageFilter.GaussianBlur(60))) / 255
img = img * (1 - smudge * .72) + 60 * smudge * .72
glow = layer(); gd = ImageDraw.Draw(glow)
for poly in (top, left, right): gd.polygon(poly, fill=255)
g = arr(glow.filter(ImageFilter.MaxFilter(45)))
for _ in range(4):
    sh = Image.fromarray(g.astype(np.uint8)).transform((N, N), Image.AFFINE, (1, 0, R(-14, 14), 0, 1, R(-14, 14)))
    g = np.maximum(g, arr(sh) * R(.5, .85))
g = np.clip(arr(Image.fromarray(g.astype(np.uint8)).filter(ImageFilter.GaussianBlur(24))) / 255 * 1.4, 0, 1)
img = img * (1 - g) + 255 * g

# блок: тон графитом с зерном + штриховка (верх светлее, правая грань темнее всего)
ink = np.zeros((N, N), np.float32)
grain = np.random.default_rng(5).normal(0, 1, (N, N)).astype(np.float32)
for poly, base, hs in ((top, 140, [(-28, 11, 95)]), (left, 175, [(62, 9, 120), (-28, 11, 90)]), (right, 200, [(-62, 8, 140), (28, 9, 120), (90, 12, 90)])):
    m = rough_mask(poly, j=2, grow=1)
    add(m * (base + grain * 18 + R(-8, 8)))
    for ang, st, a in hs: add(hatch(poly, step=st, ang=ang, a=a, w=2.4, j=3))
def grid(face, a):
    p0, p1, p2, p3 = face; im = layer(); dr = ImageDraw.Draw(im)
    for i in (1, 2, 3):
        t = i / 4 + R(-.03, .03)
        stroke(dr, (p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t), (p3[0] + (p2[0] - p3[0]) * t, p3[1] + (p2[1] - p3[1]) * t), w=4, a=a, wob=1.4, over=2)
        t = i / 4 + R(-.03, .03)
        stroke(dr, (p0[0] + (p3[0] - p0[0]) * t, p0[1] + (p3[1] - p0[1]) * t), (p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t), w=4, a=a, wob=1.4, over=2)
    return arr(im)
add(grid(top, 90)); add(grid(left, 70)); add(grid(right, 55))
for k in range(3): # жирный контур в несколько проходов, с заходом за углы
    for poly in (top, left, right): add(outline(poly, closed=True, w=R(7, 10), a=235, wob=2.2, over=10, bend=.03))
img = np.clip(img - ink, 0, 255)
img = Image.fromarray(img.astype(np.uint8)).filter(ImageFilter.GaussianBlur(.55)).convert('RGB')
for sz in (512, 192): img.resize((sz, sz), Image.LANCZOS).save(f'{OUT}/icon-{sz}.png')
img.resize((180, 180), Image.LANCZOS).save(f'{OUT}/apple-touch-icon.png')
img.resize((48, 48), Image.LANCZOS).save(f'{OUT}/favicon-48.png')
print('ok')
