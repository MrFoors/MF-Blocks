// Падающие блоки как в игре (Э7, шаг 1): FallingBlock и FallingBlockEntity.
// Сыпучий блок (песок, гравий, бетонный порошок, наковальня…) поставили или рядом что-то поменялось — через 2 тика его тик
// (FallingBlock.onPlace / updateShape → scheduleTick 2); если под ним «свободно» (воздух, огонь, жидкость, заменяемое) —
// он становится сущностью: клетка — воздух (или вода, если был затоплен), сущность 0,98 × 0,98 падает с ускорением 0,04 за тик,
// сопротивление 0,98. Коснулась земли — ставит блок в свою клетку, если клетку можно заменить и дальше падать некуда;
// иначе ломается (выпадет предметом — шаг 2: предметы на земле). Сухой бетон в воде — останавливается в ней и застывает.
// Координаты — как в игре: клетка x занимает [x, x + 1), сущность — центр по x и z, низ по y.
import { FLAG, info } from '../world/game.ts';

const NAME = /^minecraft:([^\[]+)/;
const nm = (s: string | null | undefined) => s ? NAME.exec(s)?.[1] ?? '' : '';
/** сыпучие блоки (FallingBlock и наследники) */
export const FALLS = /^(sand|red_sand|gravel|suspicious_sand|suspicious_gravel|[a-z_]+_concrete_powder|anvil|chipped_anvil|damaged_anvil|dragon_egg)$/;
export const falls = (s: string | null | undefined) => FALLS.test(nm(s));
/** задержка тика после постановки (getDelayAfterPlace): яйцо дракона — 5, остальные — 2 */
export const fallDelay = (s: string | null | undefined) => nm(s) === 'dragon_egg' ? 5 : 2;
const powder = (s: string) => /_concrete_powder$/.test(nm(s));
const isWater = (s: string | null | undefined) => nm(s) === 'water' || nm(s) === 'bubble_column' || /waterlogged=true/.test(s || '');
const waterSource = (s: string | null | undefined) => nm(s) === 'water' && /level=0\b/.test(s!) || nm(s) === 'bubble_column' || /waterlogged=true/.test(s || '');
/** FallingBlock.isFree: воздух, огонь, жидкость (вода и лава — блоки), заменяемое */
export function isFree(s: string | null | undefined) {
  if (!s) return true; const n = nm(s); if (n === 'fire' || n === 'soul_fire' || n === 'water' || n === 'lava' || n === 'bubble_column') return true;
  const f = info(s)?.flags ?? 0; return (f & (FLAG.air | FLAG.replaceable)) !== 0;
}
/** заменяемое (BlockState.canBeReplaced при постановке сверху): воздух, вода, трава… */
const replaceable = (s: string | null | undefined) => !s || ((info(s)?.flags ?? 0) & (FLAG.air | FLAG.replaceable)) !== 0;
/** бетонный порошок застывает (ConcretePowderBlock.touchesLiquid): вода сбоку или сверху (кроме снизу) */
export const hardened = (s: string) => s.replace(/_concrete_powder\b/, '_concrete');

export type FallEnv = {
  get: (x: number, y: number, z: number) => string | null | undefined,
  /** setBlockAndUpdate (соседи узнают, формы, onPlace) */
  set: (x: number, y: number, z: number, s: string | null) => void,
  /** нижняя граница мира (ниже — пол редактора, как целый блок) */
  minY: number,
};
/** cancel — не встаёт блоком (подозрительный песок и гравий: disableDrop — долетел и рассыпался) */
/** stuck — застрял (паутина, рыхлый снег): следующий шаг умножается на это, скорость — 0 (Entity.makeStuckInBlock) */
export type Falling = { id: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, yo: number, time: number, state: string, onGround: boolean, cancel: boolean, stuck?: number[] };

export class FallingBlocks {
  list: Falling[] = [];
  private next = 1;
  /** для показа: появились [id, x, y, z, состояние] и пропали (встали блоком или сломались) */
  added: [number, number, number, number, string][] = []; gone: number[] = [];
  env: FallEnv;
  constructor(env: FallEnv) { this.env = env; }
  get busy() { return this.list.length > 0; }

  /** тик сыпучего блока (FallingBlock.tick): под ним свободно — сущность */
  blockTick(x: number, y: number, z: number, s: string) {
    if (y - 1 < this.env.minY || !isFree(this.env.get(x, y - 1, z))) return; // ниже — пол редактора (как целый блок)
    this.spawn(x, y, z, s);
  }
  /** FallingBlockEntity.fall: клетка — жидкость блока (затопленный — вода), сущность — в центре клетки */
  spawn(x: number, y: number, z: number, s: string) {
    const st = s.replace(/waterlogged=true/, 'waterlogged=false');
    this.env.set(x, y, z, /waterlogged=true/.test(s) ? 'minecraft:water[level=0]' : null);
    const e: Falling = { id: this.next++, x: x + .5, y, z: z + .5, vx: 0, vy: 0, vz: 0, yo: y, time: 0, state: st, onGround: false, cancel: /^suspicious_/.test(nm(st)) };
    this.list.push(e); this.added.push([e.id, e.x, e.y, e.z, st]);
  }

  /** тик всех падающих (порядок — как появились, ServerLevel: сущности после блоков) */
  tick() {
    for (const e of [...this.list]) if (this.list.includes(e)) this.tickOne(e);
  }
  private remove(e: Falling) { const i = this.list.indexOf(e); if (i >= 0) this.list.splice(i, 1); this.gone.push(e.id); }

  private tickOne(e: Falling) {
    e.time++; e.yo = e.y;
    e.vy -= .04; // applyGravity
    this.move(e); this.inside(e);
    const bx = Math.floor(e.x), bz = Math.floor(e.z); let by = Math.floor(e.y);
    const isPowder = powder(e.state); let stuck = isPowder && isWater(this.env.get(bx, by, bz));
    if (isPowder && !stuck && e.vx * e.vx + e.vy * e.vy + e.vz * e.vz > 1) { // быстрый порошок: прошёл сквозь воду за тик — встаёт в первой воде (луч от прошлой позиции)
      for (let y = Math.floor(e.yo); y >= by; y--) if (waterSource(this.env.get(bx, y, bz))) { by = y; stuck = true; break; }
    }
    if (!e.onGround && !stuck) {
      if (e.time > 600 || e.time > 100 && by < this.env.minY) this.remove(e); // упал в пустоту или летит слишком долго — пропадает (предмет — шаг 2)
    } else {
      const cur = this.env.get(bx, by, bz);
      e.vx *= .7; e.vy *= -.5; e.vz *= .7;
      if (nm(cur) !== 'moving_piston' && e.cancel) this.remove(e); // BrushableBlock: рассыпался
      else if (nm(cur) !== 'moving_piston') {
        const goOn = isFree(this.env.get(bx, by - 1, bz)) && by - 1 >= this.env.minY && !(isPowder && stuck);
        if (replaceable(cur) && !goOn) {
          let st = e.state; if (/waterlogged=false/.test(st) && isWater(cur) && nm(cur) === 'water') st = st.replace('waterlogged=false', 'waterlogged=true');
          this.remove(e); this.env.set(bx, by, bz, st);
          if (isPowder && (isWater(cur) || this.touchesWater(bx, by, bz))) this.env.set(bx, by, bz, hardened(st)); // ConcretePowderBlock.onLand
        } else this.remove(e); // некуда встать (факел, полублок…) — ломается (предмет — шаг 2)
      }
    }
    e.vx *= .98; e.vy *= .98; e.vz *= .98; // getAirDrag
  }
  /** applyEffectsFromBlocks: блоки, через которые прошла сущность за шаг — паутина (0,25; 0,05; 0,25) и рыхлый снег (0,9; 1,5; 0,9) держат */
  private inside(e: Falling) {
    const h = .49 - 1e-5, x0 = Math.floor(e.x - h), x1 = Math.floor(e.x + h), z0 = Math.floor(e.z - h), z1 = Math.floor(e.z + h);
    const y0 = Math.floor(Math.min(e.yo, e.y) + 1e-5), y1 = Math.floor(Math.max(e.yo, e.y) + .98 - 1e-5);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
      const n = nm(this.env.get(x, y, z)); if (n === 'cobweb') e.stuck = [.25, .05, .25]; else if (n === 'powder_snow') e.stuck = [.9, 1.5, .9];
    }
  }
  /** вода сбоку или сверху (ConcretePowderBlock.touchesLiquid: все стороны, кроме низа) */
  touchesWater(x: number, y: number, z: number) {
    for (const [a, b, c] of [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]]) if (isWater(this.env.get(x + a, y + b, z + c))) return true; return false;
  }

  /** Entity.move с коробками блоков: сначала Y, потом бо́льшая из X/Z (как Shapes.collide); удар снизу — стоит, скорость по Y — 0 */
  private move(e: Falling) {
    const h = .49, a = [e.x - h, e.y, e.z - h, e.x + h, e.y + .98, e.z + h], m = [e.vx, e.vy, e.vz];
    if (e.stuck) { m[0] *= e.stuck[0]; m[1] *= e.stuck[1]; m[2] *= e.stuck[2]; e.stuck = undefined; e.vx = e.vy = e.vz = 0; } // застрял: шаг меньше, скорость — с нуля
    const boxes: number[][] = [], x0 = Math.floor(Math.min(a[0], a[0] + m[0])) - 1, x1 = Math.floor(Math.max(a[3], a[3] + m[0])) + 1;
    const y0 = Math.floor(Math.min(a[1], a[1] + m[1])) - 1, y1 = Math.floor(Math.max(a[4], a[4] + m[1])) + 1;
    const z0 = Math.floor(Math.min(a[2], a[2] + m[2])) - 1, z1 = Math.floor(Math.max(a[5], a[5] + m[2])) + 1;
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
      if (y < this.env.minY) { boxes.push([x, y, z, x + 1, y + 1, z + 1]); continue; } // пол редактора
      const s = this.env.get(x, y, z); if (!s) continue; const c = info(s)?.collision; if (!c) continue;
      for (const b of c) boxes.push([x + .5 + b[0], y + .5 + b[1], z + .5 + b[2], x + .5 + b[3], y + .5 + b[4], z + .5 + b[5]]);
    }
    const r = [0, 0, 0], go = (ax: number) => { r[ax] = clip(boxes, a, ax, m[ax]); a[ax] += r[ax]; a[ax + 3] += r[ax]; };
    go(1); if (Math.abs(m[0]) < Math.abs(m[2])) { go(2); go(0); } else { go(0); go(2); }
    e.x += r[0]; e.y += r[1]; e.z += r[2];
    const vert = r[1] !== m[1]; e.onGround = vert && m[1] < 0;
    if (r[0] !== m[0]) e.vx = 0; if (r[2] !== m[2]) e.vz = 0;
    if (vert) e.vy = 0; // Block.updateEntityMovementAfterFallOn
  }
}
/** Shapes.collide по одной оси: коробки, что пересекаются по двум другим */
function clip(boxes: number[][], a: number[], ax: number, d: number) {
  if (Math.abs(d) < 1e-7) return 0;
  const o1 = (ax + 1) % 3, o2 = (ax + 2) % 3;
  for (const b of boxes) {
    if (b[o1 + 3] <= a[o1] + 1e-7 || b[o1] >= a[o1 + 3] - 1e-7 || b[o2 + 3] <= a[o2] + 1e-7 || b[o2] >= a[o2 + 3] - 1e-7) continue;
    if (d > 0 && b[ax] >= a[ax + 3] - 1e-7) d = Math.min(d, b[ax] - a[ax + 3]);
    else if (d < 0 && b[ax + 3] <= a[ax] + 1e-7) d = Math.max(d, b[ax + 3] - a[ax]);
  }
  return d;
}
