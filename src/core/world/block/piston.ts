// Поршень (PistonBaseBlock, PistonHeadBlock, PistonMovingBlockEntity). Что сдвинется — pistonStructure.ts; блоки в пути хранит движок (r.moving)
import { str } from '../blocks.ts';
import { pushReaction } from '../push.ts';
import type { Moving, Redstone } from '../redstone.ts';
import { D, DIRS, K, OPP, P, next, type Block, type Dir, type Info } from './block.ts';
import { pushable, resolve } from './pistonStructure.ts';

const out = (i: Info) => i.p.extended === 'true';
/** сигнал поршню (getNeighborSignal): со всех сторон, кроме лицевой, и (квазисвязь) — как будто стоит на блок выше */
function powered(r: Redstone, x: number, y: number, z: number, f: Dir) {
  for (const d of DIRS) if (d !== f && r.hasSignal(...next(x, y, z, d), d)) return true; if (r.hasSignal(x, y, z, 'down')) return true;
  for (const d of DIRS) if (d !== 'down' && r.hasSignal(...next(x, y + 1, z, d), d)) return true; return false;
}
/** checkIfExtend: событие 0 — выдвинуть, 1 — втянуть, 2 — втянуть, бросив блок (короткий импульс) */
function check(r: Redstone, k: string, x: number, y: number, z: number, i: Info) {
  const f = i.p.facing as Dir, sg = powered(r, x, y, z, f); if (sg === out(i)) return;
  if (sg) { if (resolve(r, x, y, z, f, true)) r.event(k, i.n, 0); return; }
  const m = r.moving.get(K(...next(x, y, z, f, 2))); r.event(k, i.n, m && m.dir === f && m.extending && (m.progress < .5 || m.last === r.time || r.inTicks) ? 2 : 1);
}
const moving = (view: string, moved: string, dir: Dir, extending: boolean, source: boolean): Moving => ({ view, moved, dir, extending, source, progress: 0, progressO: 0, last: -1 });
const viewOf = (f: Dir, sticky: boolean) => str('moving_piston', { facing: f, type: sticky ? 'sticky' : 'normal' });
/** клетку занимает движущийся блок или она пустеет (setBlock с флагом 64 «сдвинут поршнем»): у старого блока срабатывает affectNeighborsAfterRemoval */
function covered(r: Redstone, k: string, old: string | undefined) { const i = r.of(old); if (i?.b.pushed) { const [x, y, z] = P(k); i.b.pushed(r, x, y, z, i, k); } }
/** сдвинуть (moveBlocks): ломает, переносит в «движущиеся», голову — тоже движущаяся */
function move(r: Redstone, px: number, py: number, pz: number, f: Dir, extending: boolean, sticky: boolean) {
  const front = next(px, py, pz, f), arm = K(...front), at = (c: number[]) => r.get(c[0], c[1], c[2]), key = (c: number[]) => K(c[0], c[1], c[2]);
  if (!extending && r.of(at(front))?.n === 'piston_head') r.write(arm, null);
  const plan = resolve(r, px, py, pz, f, extending); if (!plan) return false; const { push, destroy, dir } = plan, pd = D[dir], states = push.map(c => at(c)!), left = new Map(push.map((c, i) => [key(c), states[i]])), gone = destroy.map(at);
  for (let i = destroy.length - 1; i >= 0; i--) { const c = destroy[i]; r.onBreak?.(c[0], c[1], c[2], gone[i]!); r.write(key(c), null); } // роняет добычу и ломается (флаг 18 — без обновлений)
  // сдвигаемые блоки — moving_piston обычного типа, рука — по поршню; в игре клетка сразу moving_piston (setBlock 68)
  const place = (k: string, s: string, m: Moving) => { const [x, y, z] = P(k), old = r.get(x, y, z); left.delete(k); r.write(k, s); r.moving.set(k, m); covered(r, k, old); r.shapeSupport(k); }; // setBlock(324): сосед без опоры (веер на слизи) ломается сразу — дюп TNT
  for (let i = push.length - 1; i >= 0; i--) { const c = push[i]; place(K(c[0] + pd[0], c[1] + pd[1], c[2] + pd[2]), states[i], moving(viewOf(f, false), states[i], f, extending, false)); }
  if (extending) { const head = str('piston_head', { facing: f, short: 'false', type: sticky ? 'sticky' : 'normal' }); place(arm, head, moving(viewOf(f, sticky), head, f, true, true)); }
  for (const k of left.keys()) { const old = at(P(k)); r.write(k, null); covered(r, k, old); }
  for (const k of left.keys()) r.shape(k);
  for (let i = destroy.length - 1; i >= 0; i--) { const c = destroy[i]; r.emit(c[0], c[1], c[2], gone[i], false); r.updateAt(key(c)); } // сломанное: affectNeighborsAfterRemoval, потом соседи клетки
  for (let i = push.length - 1; i >= 0; i--) { r.src = r.of(states[i])!.n; r.updateAt(key(push[i])); }
  r.src = 'piston_head'; if (extending) r.updateAt(arm); return true;
}
/** движущийся блок встал на место (tick) или его остановили (finalTick: основание при втягивании — пусто) */
export function land(r: Redstone, k: string, m: Moving, final: boolean) {
  r.moving.delete(k); r.src = 'moving_piston'; const [x, y, z] = P(k); let s = final && m.source ? null : m.moved;
  if (s && !final) { const i = r.of(s)!; if (i.p.waterlogged === 'true') s = str(i.n, { ...i.p, waterlogged: 'false' }); }
  if (s) { const i = r.of(s)!; if (i.b.landed?.(r, x, y, z, i, k)) return; } // updateFromNeighbourShapes: приехавший блок заново смотрит на соседей
  r.setQuiet(k, s); r.updateAt(k); r.queueAt(k);
}
const finish = (r: Redstone, k: string) => { const m = r.moving.get(k); if (m && m.progressO < 1) land(r, k, m, true); };

export const piston: Block = {
  changed: (r, x, y, z, i, k) => {
    if (out(i)) { // голову сломали — основание ломается тоже (PistonHeadBlock.affectNeighborsAfterRemoval)
      const f = i.p.facing as Dir, c = next(x, y, z, f), h = r.of(r.get(...c));
      if (r.retracting !== k && !r.moving.has(K(...c)) && !(h?.n === 'piston_head' && h.p.facing === f && (h.p.type === 'sticky') === (i.n === 'sticky_piston'))) { r.setQuiet(k, null); r.updateAt(k); return; }
    }
    check(r, k, x, y, z, i);
  },
  event: (r, k, i, type) => { // triggerEvent
    r.src = i.n; const [x, y, z] = P(k), f = i.p.facing as Dir, sticky = i.n === 'sticky_piston', sg = powered(r, x, y, z, f), opened = () => str(i.n, { ...i.p, extended: 'true' });
    if (sg && type !== 0) { r.setQuiet(k, opened()); return; } if (!sg && type === 0) return;
    if (type === 0) { // соседи узнают о сдвиге ещё внутри move, пока поршень не выдвинут (EXTENDED ставится после): сам поршень, потерявший сигнал вместе с увезённым блоком, втянется только по следующему обновлению (детектор обновлений)
      if (move(r, x, y, z, f, true, sticky)) { r.setQuiet(k, opened()); r.updateAt(k); } return;
    }
    const front = next(x, y, z, f), arm = K(...front);
    r.retracting = k; finish(r, arm); r.retracting = ''; // голова доезжает (finalTick: воздух, флаг 3): основание ещё выдвинуто и ставит себе событие — но не ломается (ломает только снятая голова-блок)
    const base = str(i.n, { ...i.p, extended: 'false' }); r.write(k, base); r.moving.set(k, moving(viewOf(f, sticky), base, f, false, true)); r.updateAt(k); r.shape(k); // основание само становится движущимся (втягивается 2 тика)
    const removeArm = () => { if (!r.get(...front)) return; r.write(arm, null); r.shapeSupport(arm); r.updateAt(arm); }; // removeBlock: формы соседей — с опорой
    if (!sticky) return removeArm();
    const two = next(x, y, z, f, 2), tk = K(...two), tm = r.moving.get(tk); if (tm && tm.dir === f && tm.extending) return finish(r, tk);
    const s = r.get(...two), n = r.of(s)?.n; if (type !== 1 || !s || !pushable(r, s, two[1], OPP[f], false, f) || pushReaction(n!) !== 'normal' && n !== 'piston' && n !== 'sticky_piston') removeArm(); else move(r, x, y, z, f, false, true);
  },
};
/** голова: без основания ломается; с основанием — передаёт ему обновление */
export const pistonHead: Block = {
  changed: (r, x, y, z, i, k) => {
    const f = i.p.facing as Dir, c = next(x, y, z, OPP[f]), bk = K(...c), b = r.of(r.get(...c)); if (r.moving.has(bk)) return;
    if (b && b.n === (i.p.type === 'sticky' ? 'sticky_piston' : 'piston') && b.p.facing === f && out(b)) r.neighborChanged(bk); else { r.setQuiet(k, null); r.updateAt(k); }
  },
};
