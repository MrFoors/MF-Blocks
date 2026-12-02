# Иконка MF-Blocks: карандашный ч/б скетч (горы, ёлки, озеро, трава) + жирный блок с белым свечением
import random, math
from PIL import Image, ImageDraw, ImageFilter, ImageChops
random.seed(7)
N = 1024
paper = Image.new('L', (N, N), 238)
# зерно бумаги
noise = Image.effect_noise((N, N), 10).convert('L')
paper = ImageChops.blend(paper, noise, .06)
ink = Image.new('L', (N, N), 0)   # сколько «графита» лежит (0 — чисто)
d = ImageDraw.Draw(ink)

def pencil(p, q, w=3, a=150, passes=2, wob=2.0):
    for _ in range(passes):
        n = max(2, int(math.dist(p, q) / 18))
        pts = []
        for i in range(n + 1):
            t = i / n
            x = p[0] + (q[0] - p[0]) * t + random.uniform(-wob, wob)
            y = p[1] + (q[1] - p[1]) * t + random.uniform(-wob, wob)
            pts.append((x, y))
        layer = Image.new('L', (N, N), 0)
        ImageDraw.Draw(layer).line(pts, fill=int(a * random.uniform(.7, 1)), width=w, joint='curve')
        ink.paste(ImageChops.lighter(ink, layer))

def hatch(poly, step=14, ang=-55, a=90, w=2):
    mask = Image.new('L', (N, N), 0); ImageDraw.Draw(mask).polygon(poly, fill=255)
    layer = Image.new('L', (N, N), 0); ld = ImageDraw.Draw(layer)
    r = math.radians(ang); dx, dy = math.cos(r), math.sin(r)
    for k in range(-N * 2, N * 2, step):
        cx, cy = N / 2 + k * -dy, N / 2 + k * dx
        p0 = (cx - dx * N * 1.5, cy - dy * N * 1.5); p1 = (cx + dx * N * 1.5, cy + dy * N * 1.5)
        ld.line([p0, p1], fill=int(a * random.uniform(.6, 1)), width=w)
    layer = ImageChops.multiply(layer, mask)
    ink.paste(ImageChops.lighter(ink, layer))

def outline(poly, **k):
    for i in range(len(poly) - 1): pencil(poly[i], poly[i + 1], **k)

# горы
far = [(0, 560), (150, 380), (260, 470), (400, 300), (560, 450), (700, 330), (860, 470), (1024, 390), (1024, 600), (0, 600)]
hatch(far, step=16, ang=-60, a=55); outline(far[:-2], w=3, a=120)
near = [(0, 640), (120, 520), (230, 590), (330, 500), (470, 620), (0, 700)]
hatch(near, step=11, ang=-35, a=95); outline(near[:-1], w=4, a=170)
near2 = [(560, 640), (720, 500), (840, 590), (930, 520), (1024, 580), (1024, 700), (560, 700)]
hatch(near2, step=11, ang=-35, a=95); outline(near2[:-2], w=4, a=170)
# снег на вершинах — штрихи вокруг
for (x, y) in [(400, 300), (700, 330), (150, 380)]:
    pencil((x - 40, y + 45), (x - 10, y + 30), w=2, a=90); pencil((x + 10, y + 32), (x + 42, y + 48), w=2, a=90)
# озеро
for i in range(26):
    y = 720 + i * 9; x0 = random.uniform(40, 300); x1 = x0 + random.uniform(80, 260)
    pencil((x0, y), (x1, y), w=2, a=random.randint(50, 110), passes=1, wob=1)
    x0 = random.uniform(620, 860); pencil((x0, y), (x0 + random.uniform(60, 200), y), w=2, a=random.randint(50, 110), passes=1, wob=1)
pencil((0, 712), (1024, 708), w=3, a=140)
# ёлки
def fir(x, y, h):
    pencil((x, y), (x, y - h * .15), w=4, a=190)
    for k in range(3):
        top = y - h * (.25 + k * .25) - h * .25; bw = h * (.42 - k * .1); base = y - h * (.15 + k * .25)
        tri = [(x, top), (x + bw, base), (x - bw, base)]
        hatch(tri + [tri[0]], step=7, ang=-70, a=150, w=2); outline(tri + [tri[0]], w=3, a=200)
for (x, y, h) in [(70, 760, 260), (175, 790, 200), (895, 770, 250), (985, 800, 190), (40, 880, 220), (990, 900, 210)]:
    fir(x, y, h)
# трава
for _ in range(260):
    x = random.uniform(0, N); y = random.uniform(930, 1024)
    for s in (-1, 0, 1):
        pencil((x, y), (x + s * random.uniform(4, 12), y - random.uniform(14, 34)), w=2, a=random.randint(80, 160), passes=1, wob=.8)

img = ImageChops.subtract(paper, ink)
img = img.filter(ImageFilter.GaussianBlur(.6)).convert('RGBA')

# эмблема: изометрический блок с белым свечением
cx, cy, s = N / 2, N / 2 + 10, 215
top = [(cx, cy - s), (cx + s * .87, cy - s / 2), (cx, cy), (cx - s * .87, cy - s / 2)]
left = [(cx - s * .87, cy - s / 2), (cx, cy), (cx, cy + s), (cx - s * .87, cy + s / 2)]
right = [(cx, cy), (cx + s * .87, cy - s / 2), (cx + s * .87, cy + s / 2), (cx, cy + s)]
glow = Image.new('L', (N, N), 0); gd = ImageDraw.Draw(glow)
for poly in (top, left, right): gd.polygon(poly, fill=255)
glow = glow.filter(ImageFilter.MaxFilter(51)).filter(ImageFilter.GaussianBlur(26))
smudge = Image.new('L', (N, N), 0); sd = ImageDraw.Draw(smudge)
for poly in (top, left, right): sd.polygon(poly, fill=255)
smudge = smudge.filter(ImageFilter.MaxFilter(141)).filter(ImageFilter.GaussianBlur(70))
img = Image.composite(Image.new('RGBA', (N, N), (60, 60, 60, 255)), img, smudge.point(lambda v: int(v * .75)))  # растушёвка графитом
white = Image.new('RGBA', (N, N), (255, 255, 255, 255))
img = Image.composite(white, img, glow.point(lambda v: min(255, int(v * 1.35))))
em = ImageDraw.Draw(img)
em.polygon(top, fill=(70, 70, 70)); em.polygon(left, fill=(28, 28, 28)); em.polygon(right, fill=(10, 10, 10))
# пиксельная текстура блока: сетка 4×4 на гранях
def grid(face, shade):
    a, b, c, d4 = face
    for i in range(1, 4):
        t = i / 4
        p = (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t); q = (d4[0] + (c[0] - d4[0]) * t, d4[1] + (c[1] - d4[1]) * t); em.line([p, q], fill=shade, width=5)
        p = (a[0] + (d4[0] - a[0]) * t, a[1] + (d4[1] - a[1]) * t); q = (b[0] + (c[0] - b[0]) * t, b[1] + (c[1] - b[1]) * t); em.line([p, q], fill=shade, width=5)
grid(top, (95, 95, 95)); grid(left, (48, 48, 48)); grid(right, (32, 32, 32))
for poly in (top, left, right): em.line(poly + [poly[0]], fill=(0, 0, 0), width=16, joint='curve')
# «MF» на правой грани не пишем — эмблема должна читаться и в 48 px
img = img.convert('RGB')
img.save('/tmp/icon-1024.png')
for sz in (512, 192): img.resize((sz, sz), Image.LANCZOS).save(f'public/icons/icon-{sz}.png')
img.resize((180, 180), Image.LANCZOS).save('public/icons/apple-touch-icon.png')
img.resize((48, 48), Image.LANCZOS).save('public/icons/favicon-48.png')
print('ok')
