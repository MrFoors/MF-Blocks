// Блоки в одну-две строки
import { str } from '../blocks.ts';
import { FLAG, info } from '../game.ts';
import { AXIS, type At, type Block, type Info } from './block.ts';
import { NOTES } from '../gen/notes.ts';
import { container } from './container.ts';

export const redstoneBlock: Block = { side: true, signal: () => 15 };
const TONE = new Map(Object.entries(NOTES).flatMap(([i, l]) => l.split(' ').map(n => [n, i] as [string, string]))), HEADS = /^(zombie|skeleton|creeper|dragon|wither_skeleton|piglin|custom_head)$/;
/** NoteBlock.setInstrument: голова сверху главнее, иначе — блок снизу */
const tune: At = (r, x, y, z, i, k) => { const at = (y: number) => TONE.get(r.of(r.get(x, y, z))?.n ?? '') ?? 'harp', up = at(y + 1), low = at(y - 1), t = HEADS.test(up) ? up : HEADS.test(low) ? 'harp' : low; if (t !== i.p.instrument) r.setQuiet(k, str('note_block', { ...i.p, instrument: t })); };
/** NoteBlock.neighborChanged: сигнал пришёл или ушёл — powered, соседи узнают; наблюдатель видит */
export const noteBlock: Block = { numb: true, arrive: tune, shaped: (r, x, y, z, i, k, d) => { if (AXIS[d] === 'y') tune(r, x, y, z, i, k); }, changed: (r, x, y, z, i) => { const sg = r.hasNeighborSignal(x, y, z); if (sg !== (i.p.powered === 'true')) { if (sg) r.onNote?.(x, y, z); r.setState(x, y, z, i, { powered: String(sg) }); } } };
/** TntBlock.neighborChanged, onPlace: сигнал — поджечь (сущность), блок — в воздух */
export const tnt: Block = { changed: (r, x, y, z) => { if (r.hasNeighborSignal(x, y, z)) r.onPrime?.(x, y, z); } };
/** LiquidBlock.neighborChanged — сразу, по порядку оповещений (../fluid.ts) */
export const liquid: Block = { changed: (r, x, y, z) => { r.onLiquid?.(x, y, z); } };
/** песок, гравий… (FallingBlock): через 2 тика проверить падение (entity/falling.ts) */
export const falling: Block = { shaped: (r, _x, _y, _z, _i, k) => r.schedule(k, 2), tick: (r, x, y, z) => { r.onFall?.(x, y, z, r.get(x, y, z)!); } };
/** FarmBlock.canSurvive: сверху не твёрдое, или калитка, или движущийся блок; иначе через тик — земля (ponytail: без подброса сущностей сверху — добавить со сценой) */
const farmOk = (s: string | undefined) => !s || !((info(s)?.flags ?? 0) & FLAG.solid) || /^minecraft:(\w+_fence_gate|moving_piston)\[/.test(s);
export const farmland: Block = { shaped: (r, x, y, z, _i, k, d) => { if (d === 'up' && !farmOk(r.get(x, y + 1, z))) r.schedule(k, 1); }, tick: (r, x, y, z) => { if (!farmOk(r.get(x, y + 1, z))) r.onTrod?.(x, y, z); } };
/** PathBlock: то же, но движущийся блок — не исключение */
const pathOk = (s: string | undefined) => !s || !((info(s)?.flags ?? 0) & FLAG.solid) || /_fence_gate\[/.test(s);
export const path: Block = { shaped: (r, x, y, z, _i, k, d) => { if (d === 'up' && !pathOk(r.get(x, y + 1, z))) r.schedule(k, 1); }, tick: (r, x, y, z) => r.onTrod?.(x, y, z) };
/** SnowyBlock: сверху снег — бок дёрна, подзола, мицелия белый */
export const snowy: Block = { shaped: (r, x, y, z, i, k, d) => { const on = String(/^minecraft:(snow|snow_block|powder_snow)\b/.test(r.get(x, y + 1, z) ?? '')); if (d === 'up' && i.p.snowy !== on) r.setQuiet(k, str(i.n, { ...i.p, snowy: on })); } };
/** ComposterBlock: на 7 — через 20 тиков костная мука (8) */
export const composter: Block = {
  analog: (_r, _x, _y, _z, i) => +i.p.level || 0, arrive: (r, _x, _y, _z, i, k) => { if (i.p.level === '7') r.schedule(k, 20); }, tick: (r, x, y, z, i) => { if (i.p.level === '7') r.setBlockAndUpdate(x, y, z, str(i.n, { ...i.p, level: '8' })); },
};
/** стена, забор, панель, решётка, ступени (updateShape): связь с соседом — сразу, и дальше по цепочке (флаг 2). Меняется только сторона d (FenceBlock, IronBarsBlock);
 *  у стены — ещё и up (WallBlock.sideUpdate, topUpdate), у ступеней — форма целиком. Саму связь считает ядро (blocks.ts, connect) */
export const connected: Block = {
  shaped: (r, _x, _y, _z, i, k, d, s) => {
    if (!r.onConnect) return; const full = r.of(r.onConnect(k, s))!, wall = i.n.endsWith('_wall'), keep = i.n.endsWith('_stairs') ? (AXIS[d] === 'y' ? [] : ['shape']) : d === 'down' ? [] : d === 'up' ? (wall ? ['up'] : []) : wall ? [d, 'up'] : [d];
    const ns = keep.length ? str(i.n, { ...i.p, ...Object.fromEntries(keep.map(q => [q, full.p[q]])) }) : s; if (ns !== s) r.setQuiet(k, ns);
  },
};
/** число для компаратора — в самом состоянии */
const counts = (f: (p: Info['p']) => number): Block => ({ analog: (_r, _x, _y, _z, i) => f(i.p) });
export const cake = counts(p => (7 - (+p.bites || 0)) * 2), candleCake = counts(() => 14), lavaCauldron = counts(() => 3), beehive = counts(p => +p.honey_level || 0),
  respawnAnchor = counts(p => Math.floor((+p.charges || 0) / 4 * 15)), portalFrame = counts(p => p.eye === 'true' ? 15 : 0), golemStatue = counts(p => ['standing', 'sitting', 'running', 'star'].indexOf(p.copper_golem_pose) + 1 || 1);
/** «счёт» есть, но пока всегда 0: командный блок */
export const silent = counts(() => 0), silentBox: Block = { ...container, ...silent };
