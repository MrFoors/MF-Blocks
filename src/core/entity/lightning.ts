// Молния (LightningBolt): 1–3 вспышки, огонь вокруг, сигнал громоотводу, чистая медь; всех ближе 3 блоков бьёт. И куда ударит в грозу (ServerLevel.tickThunder). Без браузера
import { GameRandom } from '../random.ts';
import { parse, str } from '../world/blocks.ts';

export type Bolt = { x: number, y: number, z: number, life: number, flashes: number, rnd: GameRandom, /** кого уже ударила */ hit: Set<number>, /** сколько огней зажгла */ fires: number };
export type BoltEnv = {
  get: (x: number, y: number, z: number) => string | null | undefined, set: (x: number, y: number, z: number, s: string) => void, random: () => number, /** можно ли разводить огонь; огонь на клетку, если держится */ burns: () => boolean, fire: (x: number, y: number, z: number) => boolean | void, /** отгремела */ over?: (b: Bolt) => void,
  /** сколько ещё искр вокруг: 4 — на обычной и сложной, 0 — на лёгкой */ sparks: () => number, rod: (x: number, y: number, z: number) => void, /** ударить всех в коробке; первый ли раз этой молнией — по hit */ strike: (box: number[], hit: Set<number>) => void,
  /** вспышка: место, вид (зерно), первая ли */ show: (x: number, y: number, z: number, seed: string, first: boolean) => void,
};
export const newBolt = (x: number, y: number, z: number, seed: bigint, env: BoltEnv): Bolt => { const rnd = new GameRandom(seed), look = rnd.long(), flashes = rnd.int(3) + 1; env.show(x, y, z, String(look), true); return { x, y, z, life: 2, flashes, rnd, hit: new Set(), fires: 0 }; };

/** один тик; false — погасла */
export function tickBolt(b: Bolt, env: BoltEnv): boolean {
  const { x, y, z, rnd: r } = b, X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), low = Math.floor(y - 1e-6);
  const blaze = (more: number) => { if (!env.burns()) return; const fire = (x: number, y: number, z: number) => { if (env.fire(x, y, z)) b.fires++; }; fire(X, Y, Z); for (let i = 0; i < more; i++) { const a = r.int(3) - 1, c = r.int(3) - 1, d = r.int(3) - 1; fire(X + a, Y + c, Z + d); } };
  if (b.life === 2) { blaze(env.sparks()); env.rod(X, low, Z); const R = env.random; scrub(X, low, Z, { int: n => Math.floor(R() * n) }, env); }
  if (--b.life < 0) { if (!b.flashes) { env.over?.(b); return false; } if (b.life < -r.int(10)) { b.flashes--; b.life = 1; env.show(x, y, z, String(r.long()), false); blaze(0); } }
  if (b.life >= 0) env.strike([x - 3, y - 3, z - 3, x + 3, y + 9, z + 3], b.hit);
  return true;
}
const RUST = /^(exposed|weathered|oxidized)_/, bare = (n: string) => n === 'copper' ? 'copper_block' : n, LESS: Record<string, string> = { exposed: '', weathered: 'exposed_', oxidized: 'weathered_' };
/** медь на ступень чище (WeatheringCopper.getPrevious); null — чище некуда или не та медь */
export const cleaner = (s: string) => { const { name, props } = parse(s), m = RUST.exec(name); return m && str(bare(LESS[m[1]] + name.slice(m[0].length)), props); };
/** бывает ли зелёной (не вощёная) */
export const COPPER = /^(exposed_|weathered_|oxidized_)?(copper_(block|door|trapdoor|grate|bulb|chest|bars|chain|lantern|golem_statue)|chiseled_copper|cut_copper(_stairs|_slab)?|lightning_rod)$|^(exposed|weathered|oxidized)_copper$/;
/** clearCopperOnLightningStrike: блок под молнией — до новой меди, вокруг — 3–5 случайных дорожек, каждый шаг на ступень */
export function scrub(x: number, y: number, z: number, r: { int: (n: number) => number }, env: Pick<BoltEnv, 'get' | 'set'>) {
  const s = env.get(x, y, z); if (!s) return; const n = parse(s).name, own = COPPER.test(n); if (!own && !/^waxed_/.test(n)) return;
  if (own) { let q = s; for (let c = cleaner(q); c; c = cleaner(q)) q = c; if (q !== s) env.set(x, y, z, q); }
  for (let walks = r.int(3) + 3; walks > 0; walks--) {
    let at = [x, y, z]; for (let steps = r.int(8) + 1; steps > 0; steps--) {
      let to: number[] | null = null; for (let i = 0; i < 10 && !to; i++) { const c = [at[0] - 1 + r.int(3), at[1] - 1 + r.int(3), at[2] - 1 + r.int(3)], q = env.get(c[0], c[1], c[2]); if (q && COPPER.test(parse(q).name)) { const l = cleaner(q); if (l) env.set(c[0], c[1], c[2], l); to = c; } }
      if (!to) break; at = to;
    }
  }
}
