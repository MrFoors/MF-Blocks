// Взрыв ракеты (FireworkParticles.Starter): звёзды лопаются по одной раз в 2 тика — шар, большой шар, звезда, крипер, брызги; у мерцающих в конце треск
import { cam } from './scene.ts';
import { particle, spark } from './particles.ts';
import { sound } from '../client/sound.ts';
import type { Star } from '../core/entity/projectile/fireworkRocket.ts';

const CREEPER = [[0, .2], [.2, .2], [.2, .6], [.6, .6], [.6, .2], [.2, .2], [.2, 0], [.4, 0], [.4, -.6], [.2, -.6], [.2, -.4], [0, -.4]], STAR = [[0, 1], [.3455, .309], [.9511, .309], [.3795918367346939, -.12653061224489795], [.6122448979591837, -.8040816326530612], [0, -.35918367346938773]];
const r = Math.random, gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()), pick = <T>(l: T[]) => l[Math.floor(r() * l.length)], BLACK = 0x1e1b1b;
type Show = { at: number[], v: number[], stars: Star[], t: number };
const shows: Show[] = [];
export const burst = (at: number[], v: number[], stars: Star[]) => { if (stars.length) shows.push({ at, v, stars, t: 0 }); else for (let i = 2 + Math.floor(r() * 3); i > 0; i--) particle('poof', at[0], at[1], at[2], gauss() * .05, .005, gauss() * .05); };
const say = ({ at }: Show, ev: string, pitch: number) => { const c = cam.position, far = (c.x + .5 - at[0]) ** 2 + (c.y + .5 - at[1]) ** 2 + (c.z + .5 - at[2]) ** 2 >= 256; sound(`entity.firework_rocket.${ev}${far ? '_far' : ''}`, 20, pitch, at); };
function bloom({ at: [x, y, z], v }: Show, s: Star) {
  const one = (a: number, b: number, c: number) => spark(x, y, z, a, b, c, pick(s.colors?.length ? s.colors : [BLACK]), s.fade_colors?.length ? pick(s.fade_colors) : undefined, !!s.has_trail, !!s.has_twinkle);
  const ball = (sp: number, n: number) => { for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) for (let k = -n; k <= n; k++) { // только поверхность куба
    const a = i + (r() - r()) * .5, b = j + (r() - r()) * .5, c = k + (r() - r()) * .5, l = Math.hypot(a, b, c) / sp + gauss() * .05; one(a / l, b / l, c / l); if (Math.abs(j) !== n && Math.abs(i) !== n) k += n * 2 - 1; } };
  const shape = (pts: number[][], flat: number) => { one(pts[0][0] * .5, pts[0][1] * .5, 0); const base = r() * Math.PI;
    for (let q = 0; q < 3; q++) { const an = base + q * Math.PI * flat; for (let c = 1; c < pts.length; c++) for (let t = .25; t <= 1; t += .25) { const a = (pts[c - 1][0] + (pts[c][0] - pts[c - 1][0]) * t) * .5, b = (pts[c - 1][1] + (pts[c][1] - pts[c - 1][1]) * t) * .5; for (const f of [-1, 1]) one(a * Math.cos(an) * f, b, a * Math.sin(an) * f); } } };
  if (s.shape === 'large_ball') ball(.5, 4); else if (s.shape === 'star') shape(STAR, .34); else if (s.shape === 'creeper') shape(CREEPER, .034);
  else if (s.shape === 'burst') { const ox = gauss() * .05, oz = gauss() * .05; for (let i = 0; i < 70; i++) one(v[0] * .5 + gauss() * .15 + ox, v[1] * .5 + r() * .5, v[2] * .5 + gauss() * .15 + oz); } else ball(.25, 2);
  particle('flash', x, y, z, 0, 0, 0, rgb((s.colors?.[0]) ?? BLACK));
}
export const rgb = (c: number) => [c >> 16 & 255, c >> 8 & 255, c & 255].map(v => (v / 255) ** 2.2);
/** раз в 50 мс; true — ещё не всё */
export function tickShows() {
  for (let i = shows.length - 1; i >= 0; i--) {
    const s = shows[i], tw = s.stars.some(q => q.has_twinkle), life = s.stars.length * 2 - 1 + (tw ? 15 : 0);
    if (!s.t) say(s, s.stars.length >= 3 || s.stars.some(q => q.shape === 'large_ball') ? 'large_blast' : 'blast', .95 + r() * .1);
    if (s.t % 2 === 0 && s.t / 2 < s.stars.length) bloom(s, s.stars[s.t / 2]);
    if (++s.t > life) { if (tw) say(s, 'twinkle', .9 + r() * .15); shows.splice(i, 1); }
  }
}
export const showing = () => shows.length > 0;
