// Падающие блоки как в игре (Э7, шаг 1): FallingBlock и FallingBlockEntity.
// Сыпучий блок (песок, гравий, бетонный порошок, наковальня…) поставили или рядом что-то поменялось — через 2 тика его тик
// (FallingBlock.onPlace / updateShape → scheduleTick 2); если под ним «свободно» (воздух, огонь, жидкость, заменяемое) —
// он становится сущностью: клетка — воздух (или вода, если был затоплен), сущность 0,98 × 0,98 падает с ускорением 0,04 за тик,
// сопротивление 0,98. Коснулась земли — ставит блок в свою клетку, если клетку можно заменить и дальше падать некуда;
// иначе ломается (выпадет предметом — шаг 2: предметы на земле). Сухой бетон в воде — останавливается в ней и застывает.
// Координаты — как в игре: клетка x занимает [x, x + 1), сущность — центр по x и z, низ по y.
import { FLAG, info } from '../world/game.ts';
import { SPIKE, spikeHolds } from '../world/support.ts';
import { DRAG, MOVING, f32, insideCells, move, secTouch, type Ent } from './base.ts';

const NAME = /^minecraft:([^\[]+)/;
const nm = (s: string | null | undefined) => s ? NAME.exec(s)?.[1] ?? '' : '';
type Item = { id: string, count: number };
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
  /** наковальня упала или разбилась (AnvilBlock.onLand, onBrokenAfterFall) */
  sound?: (x: number, y: number, z: number, ev: string, vol: number) => void,
  /** случайное 0…1 (у сущности своё — наковальня бьётся с шансом) */
  random?: () => number,
  /** упал на живых (causeFallDamage) */
  crush?: (e: Falling, dmg: number) => void,
  /** общий список сущностей (порядок тиков) и номер следующей */
  list: Ent[], nextId: () => number,
  /** сломался — выпадает предметом (spawnAtLocation) */
  drop: (x: number, y: number, z: number, item: Item) => void,
};
/** cancel — не встаёт блоком (подозрительный песок и гравий: disableDrop — долетел и рассыпался, без предмета) */
export type Falling = Ent & { kind: 'falling', time: number, state: string, cancel: boolean, fall: number, /** урон тем, на кого упал: за блок высоты (setHurtsEntities; не больше 40) */ hurts?: number };
/** наковальня бьётся при падении (AnvilBlock.damage): целая → со сколом → повреждённая → разбилась */
export const CHIP: Record<string, string | null> = { anvil: 'chipped_anvil', chipped_anvil: 'damaged_anvil', damaged_anvil: null };
/** предмет из блока (что выпадает, когда падающий блок сломался): наковальня — наковальня, порошок — порошок… */
const itemOf = (s: string): Item => ({ id: 'minecraft:' + nm(s), count: 1 });

export class FallingBlocks {
  /** для показа: появились [id, x, y, z, состояние] и пропали (встали блоком или сломались) */
  added: [number, number, number, number, string][] = []; gone: number[] = [];
  env: FallEnv;
  constructor(env: FallEnv) { this.env = env; }
  get list() { return this.env.list.filter(e => e.kind === 'falling') as Falling[]; }
  get busy() { return this.env.list.length > 0; }

  /** тик сыпучего блока (FallingBlock.tick): под ним свободно — сущность */
  blockTick(x: number, y: number, z: number, s: string) {
    if (y - (MOVING.floor ? 1 : 0) < this.env.minY || !isFree(this.env.get(x, y - 1, z))) return; // ниже — пол редактора (как целый блок)
    this.spawn(x, y, z, s);
  }
  /** FallingBlockEntity.fall: клетка — жидкость блока (затопленный — вода), сущность — в центре клетки */
  spawn(x: number, y: number, z: number, s: string, hurts = CHIP[nm(s)] === undefined ? 0 : 2) {
    const st = s.replace(/waterlogged=true/, 'waterlogged=false');
    this.env.set(x, y, z, /waterlogged=true/.test(s) ? 'minecraft:water[level=0]' : null);
    const e: Falling = { id: this.env.nextId(), kind: 'falling', x: x + .5, y, z: z + .5, vx: 0, vy: 0, vz: 0, xo: x + .5, yo: y, zo: z + .5, tickCount: 0, removed: false,
      onGround: false, support: null, path: [], time: 0, state: st, cancel: /^suspicious_/.test(nm(st)), fall: 0, ...(hurts ? { hurts } : {}) };
    this.env.list.push(e); secTouch(e); this.added.push([e.id, e.x, e.y, e.z, st]);
  }

  remove(e: Falling) { e.removed = true; const i = this.env.list.indexOf(e); if (i >= 0) this.env.list.splice(i, 1); this.gone.push(e.id); }
  /** сломался: выпадает предметом (если не подозрительный) */
  private broke(e: Falling) { this.remove(e); if (SPIKE.test(nm(e.state)) && e.onGround) this.env.sound?.(Math.floor(e.x), Math.floor(e.y), Math.floor(e.z), `block.${nm(e.state)}.land`, 2); // onBrokenAfterFall
    if (!e.cancel) this.env.drop(e.x, e.y, e.z, itemOf(e.state)); }

  /** FallingBlockEntity.tick */
  tick(e: Falling) {
    e.time++; e.xo = e.x; e.yo = e.y; e.zo = e.z;
    e.vy -= .04; // applyGravity
    e.path = []; const y0 = e.y; move(e, this.env.get, this.env.minY, .04);
    if (e.y < y0) e.fall -= f32(e.y - y0); if (e.onGround) { this.landed(e); if (e.removed) return; } // Entity.checkFallDamage: высота падения
    this.inside(e);
    const bx = Math.floor(e.x), bz = Math.floor(e.z); let by = Math.floor(e.y);
    const isPowder = powder(e.state); let stuck = isPowder && isWater(this.env.get(bx, by, bz));
    if (isPowder && !stuck && e.vx * e.vx + e.vy * e.vy + e.vz * e.vz > 1) { // быстрый порошок: прошёл сквозь воду за тик — встаёт в первой воде (луч от прошлой позиции)
      for (let y = Math.floor(e.yo); y >= by; y--) if (waterSource(this.env.get(bx, y, bz))) { by = y; stuck = true; break; }
    }
    if (!e.onGround && !stuck) {
      if (e.time > 600 || e.time > 100 && by < this.env.minY) this.broke(e); // упал в пустоту или летит слишком долго — предметом
    } else {
      const cur = this.env.get(bx, by, bz);
      e.vx *= .7; e.vy *= -.5; e.vz *= .7;
      if (nm(cur) !== 'moving_piston' && e.cancel) { if (/anvil$/.test(nm(e.state))) this.env.sound?.(bx, by, bz, 'block.anvil.destroy', 1); this.remove(e); } // BrushableBlock: рассыпался
      else if (nm(cur) !== 'moving_piston') {
        const goOn = isFree(this.env.get(bx, by - 1, bz)) && by - (MOVING.floor ? 1 : 0) >= this.env.minY && !(isPowder && stuck);
        const tip = /vertical_direction=(\w+)/.exec(e.state)?.[1], holds = !tip || spikeHolds(nm(e.state), tip, (a, b, c) => this.env.get(bx + a, by + b, bz + c) ?? undefined, by - this.env.minY); // canSurvive: сосульке нужен потолок — разбивается
        if (replaceable(cur) && !goOn && holds) {
          let st = e.state; if (/waterlogged=false/.test(st) && isWater(cur) && nm(cur) === 'water') st = st.replace('waterlogged=false', 'waterlogged=true');
          this.remove(e); this.env.set(bx, by, bz, st); if (/anvil$/.test(nm(st))) this.env.sound?.(bx, by, bz, 'block.anvil.land', .3);
          if (isPowder && (isWater(cur) || this.touchesWater(bx, by, bz))) this.env.set(bx, by, bz, hardened(st)); // ConcretePowderBlock.onLand
        } else { if (/anvil$/.test(nm(e.state))) this.env.sound?.(bx, by, bz, 'block.anvil.destroy', 1); this.broke(e); } // некуда встать (факел, полублок…) — ломается, выпадает предметом
      }
    }
    e.vx *= DRAG; e.vy *= DRAG; e.vz *= DRAG; // getAirDrag (0.98F)
  }
  /** FallingBlockEntity.causeFallDamage: ранит тех, на кого упал; наковальня с высоты ≥ 2 — с шансом 5 % + 5 % за блок бьётся (сильнее — разбивается) */
  private landed(e: Falling) {
    const n = Math.ceil(e.fall - 1), dmg = Math.min(Math.floor(n * (e.hurts ?? 0)), 40), c = CHIP[nm(e.state)]; e.fall = 0;
    if (n >= 0 && e.hurts) this.env.crush?.(e, dmg);
    if (c === undefined || n < 1) return;
    if (f32((this.env.random ?? Math.random)()) < f32(.05 + n * .05)) { if (c === null) e.cancel = true; else e.state = e.state.replace(/minecraft:[a-z_]*anvil/, 'minecraft:' + c); }
  }
  /** applyEffectsFromBlocks: паутина (0,25; 0,05; 0,25) и рыхлый снег (0,9; 1,5; 0,9) держат */
  private inside(e: Falling) {
    if (!e.path.length) e.path = [[e.xo, e.yo, e.zo, e.x, e.y, e.z]];
    for (const [x, y, z] of insideCells(e)) { const n = nm(this.env.get(x, y, z)); if (n === 'cobweb') e.stuck = [.25, .05, .25]; else if (n === 'powder_snow') e.stuck = [f32(.9), 1.5, f32(.9)]; }
    e.path = [];
  }
  /** вода сбоку или сверху (ConcretePowderBlock.touchesLiquid: все стороны, кроме низа) */
  touchesWater(x: number, y: number, z: number) {
    for (const [a, b, c] of [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]]) if (isWater(this.env.get(x + a, y + b, z + c))) return true; return false;
  }

}
