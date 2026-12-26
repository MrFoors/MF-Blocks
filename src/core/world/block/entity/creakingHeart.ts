// Сердце скрипуна (CreakingHeartBlockEntity): ночью рядом с игроком рождает скрипуна и держит его при себе; ударили скрипуна – брёвна вокруг выпускают смолу; для компаратора – чем ближе он, тем сильнее.
// Данные клетки пустые: чей скрипун – записано у него самого (Mob.heart). ponytail: искр-следов между сердцем и скрипуном нет
import type { BlockEntities } from '../../blockEntities.ts';
import type { GameRandom } from '../../../random.ts';
import { info } from '../../game.ts';
import { D, put, type Box, type Part } from './box.ts';

export type Creak = { id: number, x: number, y: number, z: number, wide?: number, tall?: number };
/** что даёт ядро: ночь ли; случайное (в сверке — от зерна 0 на каждый тик и удар); игрок ближе 32 и не мирная сложность; скрипун по номеру или по сердцу; родить; зажат ли в нём игрок; рассыпать */
export type HeartEnv = {
  awake: () => boolean, dice: () => GameRandom, near: (x: number, y: number, z: number) => boolean, find: (id: number) => Creak | null, own: (at: number[]) => Creak | null, spawn: (at: number[], yaw: number, heart: number[]) => Creak | null,
  stuck: (c: Creak) => boolean, crumble: (c: Creak) => void, twitch: (c: Creak) => void, sound: (x: number, y: number, z: number, ev: string, vol: number) => void,
};
type Own = { /** скрипун; undefined — после загрузки ещё не искали */ who: number | null | undefined, lived: number, wait: number, /** сколько ещё отдаётся удар и откуда */ pulse: number, from: number[], signal: number };
const LOG = /^minecraft:(stripped_)?pale_oak_(log|wood)\[/, SIDES = ['down', 'up', 'north', 'south', 'west', 'east'], AXIS: Record<string, string[]> = { x: ['west', 'east'], y: ['down', 'up'], z: ['north', 'south'] };
export const isHeart = (s: string | null | undefined) => !!s && s.startsWith('minecraft:creaking_heart[');
/** hasRequiredLogs: с обоих концов — бледный дуб вдоль той же оси */
export const rooted = (get: (x: number, y: number, z: number) => string | null | undefined, x: number, y: number, z: number, s: string) => { const a = /axis=(\w)/.exec(s)?.[1] ?? 'y'; return AXIS[a].every(d => { const q = get(x + D[d][0], y + D[d][1], z + D[d][2]); return LOG.test(q ?? '') && q!.includes('axis=' + a); }); };
const ownOf = (r: BlockEntities, k: string) => r.entry(k)?.own as Own | undefined, mid = (c: Creak) => [c.x, c.y + (c.tall ?? 2.7) / 2, c.z];
/** getCreakingProtector: пропал — ждём 30 тиков и забываем */
function guard(r: BlockEntities, p: Part, o: Own): Creak | null {
  const env = r.env.heart!; if (o.who === undefined) o.who = env.own([p.x, p.y, p.z])?.id ?? null; if (o.who === null) return null; const c = env.find(o.who); if (!c && o.lived >= 30) o.who = null; return c;
}
const far = (c: Creak, p: Part) => Math.sqrt((c.x - p.x - .5) ** 2 + (c.y - p.y) ** 2 + (c.z - p.z - .5) ** 2);
/** emitParticles: сами искры не рисуем, но случайное тратят */
const sparks = (c: Creak | null, r: GameRandom, n: number) => { if (c) for (let i = 0; i < n; i++) { for (let k = 0; k < 6; k++) r.double(); r.int(40); } };
/** SpawnUtil.trySpawnMob: tries попыток найти место на полу в side блоках вбок и up вверх-вниз (leafy — можно и на листве); put — поставить: null или false — не встал */
export function seek<T>(r: BlockEntities, p: Part, dice: GameRandom, tries: number, side: number, up: number, leafy: boolean, put: (at: number[], yaw: number) => T | null | false): T | null {
  const { get } = r.env, shape = (x: number, y: number, z: number) => { const s = get(x, y, z); return s ? info(s)?.collision ?? [] : []; };
  for (let i = 0; i < tries; i++) {
    const x = p.x + dice.int(side * 2 + 1) - side, z = p.z + dice.int(side * 2 + 1) - side;
    for (let y = p.y + up - 1, n = 0; n <= up * 2 && y >= (r.env.min?.() ?? 0); y--, n++) {
      if (shape(x, y + 1, z).length || !leafy && /_leaves\b/.test(get(x, y, z) ?? '') || !shape(x, y, z).some(b => b[0] <= -.5 && b[2] <= -.5 && b[3] >= .5 && b[5] >= .5 && b[4] >= .5)) continue;
      const yaw = Math.fround(Math.fround(dice.float() * 360) % 360), c = put([x + .5, y + 1, z + .5], yaw >= 180 ? Math.fround(yaw - 360) : yaw); if (c) return c; break;
    }
  }
  return null;
}
/** скрипун: пять попыток в 16 блоках */
const hatch = (r: BlockEntities, p: Part, dice: GameRandom) => { const c = seek(r, p, dice, 5, 16, 8, false, (at, yaw) => r.env.heart!.spawn(at, yaw, [p.x, p.y, p.z])); if (c) { dice.double(); dice.double(); dice.float(); } return c; };
const mixed = (r: GameRandom) => { const l = [...SIDES]; for (let i = l.length; i > 1; i--) { const j = r.int(i), t = l[i - 1]; l[i - 1] = l[j]; l[j] = t; } return l; }; // Util.shuffledCopy
/** spreadResin: по брёвнам не дальше двух шагов — к первой свободной грани */
function resin(r: BlockEntities, p: Part, dice: GameRandom) {
  const { get } = r.env, q: [number, number, number, number][] = [[p.x, p.y, p.z, 0]], seen = new Set<string>(); let n = 0;
  while (q.length) {
    const [x, y, z, deep] = q.shift()!, k = `${x},${y},${z}`; if (seen.has(k)) continue; seen.add(k);
    if (LOG.test(get(x, y, z) ?? '')) for (const d of mixed(dice)) {
      const [X, Y, Z] = [x + D[d][0], y + D[d][1], z + D[d][2]], s = get(X, Y, Z), face = SIDES[SIDES.indexOf(d) ^ 1], wet = s === 'minecraft:water[level=0]';
      const c = !s || wet ? `minecraft:resin_clump[down=false,east=false,north=false,south=false,up=false,waterlogged=${wet},west=false]` : /^minecraft:resin_clump\[/.test(s) ? s : null; if (!c || c.includes(face + '=true') || Y < 0) continue;
      r.env.place(X, Y, Z, put(c, face, true)); r.env.heart!.sound(X, Y, Z, 'block.resin.place', 1); return;
    }
    if (++n >= 64) return; if (deep < 2) for (const d of mixed(dice)) { const c: [number, number, number, number] = [x + D[d][0], y + D[d][1], z + D[d][2], deep + 1]; if (LOG.test(get(c[0], c[1], c[2]) ?? '')) q.push(c); }
  }
}
/** для скрипуна: держит ли его сердце; ударили (creakingHurt) */
export const holds = (r: BlockEntities, p: Part, id: number) => { const o = ownOf(r, p.k); return !!o && guard(r, p, o)?.id === id; };
export function struck(r: BlockEntities, p: Part) {
  const o = ownOf(r, p.k), c = o && guard(r, p, o); if (!o || !c || o.pulse > 0) return; const dice = r.env.heart!.dice(); sparks(c, dice, 20);
  if (r.env.get(p.x, p.y, p.z)?.includes('state=awake')) for (let i = 2 + dice.int(2); i > 0; i--) resin(r, p, dice); o.pulse = 100; o.from = mid(c);
}
/** removeProtector: сломали рукой или взрывом — скрипун дёргается и умирает, иначе — рассыпается сразу */
export function release(r: BlockEntities, p: Part, hit: boolean, o = ownOf(r, p.k)) { const c = o && r.env.heart && guard(r, p, o); if (!o || !c) return; if (hit) r.env.heart!.twitch(c); else r.env.heart!.crumble(c); o.who = null; }
export const creakingHeart: Box = {
  load: (): Own => ({ who: undefined, lived: 0, wait: 0, pulse: 0, from: [], signal: 0 }), busy: () => true, gone: (r, p, own) => release(r, p, false, own as Own),
  tick: (r, p, s, h) => { // serverTick
    const o = h.own as Own, env = r.env.heart; if (!env) return; const dice = env.dice(); o.lived++;
    { const c = guard(r, p, o), v = c ? 15 - Math.floor(Math.min(32, far(c, p)) / 32 * 15) : 0; if (v !== o.signal) { o.signal = v; r.env.changed(p.x, p.y, p.z); } }
    if (o.pulse > 0) {
      const c = guard(r, p, o); if (o.pulse > 50) { sparks(c, dice, 1); sparks(c, dice, 1); }
      if (o.pulse % 10 === 0) { if (c) o.from = mid(c); const k = .2 + .8 * (100 - o.pulse) / 100, at = [p.x, p.y, p.z].map((v, i) => Math.floor((v + .5 - o.from[i]) * k + o.from[i])); env.sound(at[0], at[1], at[2], 'block.creaking_heart.hurt', o.pulse / 200 + .5); } o.pulse--;
    }
    if (o.wait-- >= 0) return true; o.wait = dice.int(5) + 20; const c0 = guard(r, p, o), now = !rooted(r.env.get, p.x, p.y, p.z, s) && o.who === null ? 'uprooted' : env.awake() ? 'awake' : 'dormant';
    if (!s.includes('state=' + now)) { r.env.place(p.x, p.y, p.z, put(s, 'creaking_heart_state', now)); if (now === 'uprooted') return true; }
    if (o.who === null) { if (now === 'awake' && env.near(p.x, p.y, p.z)) { const c = hatch(r, p, dice); if (c) { o.who = c.id; env.sound(p.x, p.y, p.z, 'block.creaking_heart.spawn', 1); } } }
    else if (c0 && (!env.awake() || far(c0, p) > 34 || env.stuck(c0))) release(r, p, false, o);
    return true;
  },
};
