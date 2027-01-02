import './save.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';
import { tinker } from '../editor/tinker.ts';
import { entAt, ents, newId, vmap } from '../render/ents.ts';
import { cells, survives, spill, fitPainting, isEntItem, type Ent } from '../core/world/entities.ts';
import { free } from '../core/world/gravity.ts';
import { st } from './state.ts';
import { $, t } from './text.ts';
import { cam, canvas, controls, gfx, ghost, mark, scene } from '../render/scene.ts';
import { K, P, apply, beEdit, choose, edit, editAck, entEdit, redo, undo, world, sendCartHit, sendLeap, sendTouch, sendDrop, sendMobHit, sendMobUse, cartAt } from '../editor/edit.ts';
import { flowerPotUse, potInsert } from '../core/world/pots.ts';
import { bes, isPot } from '../core/world/bes.ts';
import { M4, byHand, undone, queued, rebuild } from '../render/chunks.ts';
import { info } from '../core/world/game.ts';
import { stackOnto } from '../core/world/blocks.ts';
import { disk, path, pick, riverDepth, shapeCells, surface, terrainStamp, type W } from '../editor/brush.ts';
import { stampBlocks } from './ui/settings.ts';
import { openBeacon } from './ui/beacon.ts';
import { openCutter } from './ui/cutter.ts';
import { openSmithing } from './ui/smith.ts';
import '../render/conduit.ts';
import '../render/shades.ts';
import '../render/tomes.ts';
import { charmsOf } from '../core/player/charms.ts';
import { openEnchanting } from './ui/enchanting.ts';
import { openAnvil } from './ui/anvil.ts';
import { openGrindstone } from './ui/grindstone.ts';
import { openLoom } from './ui/loom.ts';
import { openCartography } from './ui/cartography.ts';
import { openSign, signUse } from './ui/sign.ts';
import { isBanner, placedBanner, brokenBanner, type Banner } from '../core/world/banner.ts';
import { isSign } from '../core/world/sign.ts';
import { touch } from '../core/world/touch.ts';
import { dipped } from '../core/player/stats.ts';
import { look, stat } from './stats.ts';
import { menu, setTool, toast, ui } from '../editor/tools.ts';
import { closeInv, inv, openInv } from './ui/inventory.ts';
import { hasWindow, openContainer } from './ui/container.ts';
import { deskUse } from './ui/pages.ts';
import { rulerLine, showRuler } from '../editor/ruler.ts';
import { holo, hooks as selHooks, showSel } from '../editor/selection.ts';
import { editImg, imgEdit, imgMeshes } from '../editor/images.ts';
import { give, own, pinv, spend, toBar, usedNow } from './inv.ts';
import { fluidOf } from '../core/world/fluid.ts';
import { getBe } from '../core/world/bes.ts';
import { me, usedUp } from './item/item.ts';
import { fit } from '../core/world/placing.ts';
import { inHand } from './item/items.ts';
import { unpackItems } from '../core/world/containers.ts';
import { blockSound, sound, tri } from './sound.ts';
import { mobAt } from '../render/mobs.ts';

// ─── ВВОД ────────────────────────────────────────────────────────────────
export const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
// вид от третьего лица: луч не от камеры, а из глаз игрока (как в игре — камера отъехала, а прицел тот же)
export const aimHook: { f: null | (() => boolean) } = { f: null };
let frameBox: DOMRect | null = null, boxAt = 0; addEventListener('resize', () => { frameBox = null; });
/** где картинка на экране. Спросить — значит заставить браузер заново разложить страницу, а прицел «Прогулки» спрашивает по нескольку раз за кадр; меняется это почти никогда, поэтому помним полсекунды */
export function canvasBox() { const at = performance.now(); if (!frameBox || at - boxAt > 500) { frameBox = canvas.getBoundingClientRect(); boxAt = at; } return frameBox; }
export function aim(e) { if (aimHook.f?.()) return; const r = canvasBox(); ndc.set((e.clientX - r.left)/r.width*2 - 1, -(e.clientY - r.top)/r.height*2 + 1); ray.setFromCamera(ndc, cam); }
// луч по сетке блоков (шагами от клетки к клетке) — быстро на любом размере мира; у неполных блоков — точно по модели
export const probe = new THREE.Mesh();
// skip — клетки, которые луч пропускает (кисть не видит блоки, поставленные этим же штрихом)
export function cast(e, skip?: (x: number, y: number, z: number) => boolean) { aim(e); return castRay(skip); }
/** то же по уже заданному лучу (ray.ray); far — дальше не искать */
export function castRay(skip?: (x: number, y: number, z: number) => boolean, far = 1500) {
  const o = ray.ray.origin, d = ray.ray.direction, tg = d.y < 0 && o.y > world.min - .5 ? (world.min - .5 - o.y) / d.y : Infinity, maxT = Math.min(tg, far);
  let x = Math.round(o.x), y = Math.round(o.y), z = Math.round(o.z), t = 0, f = null;
  const s = [Math.sign(d.x), Math.sign(d.y), Math.sign(d.z)], dt = [Math.abs(1 / d.x), Math.abs(1 / d.y), Math.abs(1 / d.z)];
  const tm = [d.x ? (x + s[0] * .5 - o.x) / d.x : Infinity, d.y ? (y + s[1] * .5 - o.y) / d.y : Infinity, d.z ? (z + s[2] * .5 - o.z) / d.z : Infinity];
  // «Прогулка»: глаза внутри блока — под прицелом он сам, грань — навстречу взгляду (VoxelShape.clip). Засыпало гравием — его можно выломать (заметил пользователь 2026-12-28). В редакторе камера внутри целого блока смотрит сквозь него
  const walk = walking(), into = () => { const q = d.toArray(), i = [0, 1, 2].reduce((a, b) => Math.abs(q[b]) > Math.abs(q[a]) ? b : a), n = [0, 0, 0]; n[i] = -Math.sign(q[i]); const point = o.clone().addScaledVector(d, .001); return { key: K(x, y, z), pos: new THREE.Vector3(x, y, z), normal: mc.DIR[mc.dirOf(n)], point, dist: .001, hp: point, hf: mc.dirOf(n) }; };
  while (t <= maxT) {
    // клетка, где стоит камера (глаз в проёме двери, у люка): как в игре, луч задевает и её — по форме блока
    const id0 = y >= world.min && y <= st.cutY && !skip?.(x, y, z) ? world.idAt(x, y, z) : 0, tp0 = id0 ? mc.READY.get(world.pal[id0]) : null;
    if (!f && walk && tp0) { if (tp0.cube) return into(); const e = o.clone().addScaledVector(d, .001); if (info(world.pal[id0])?.outline.some(b => e.x > x + b[0] && e.x < x + b[3] && e.y > y + b[1] && e.y < y + b[4] && e.z > z + b[2] && e.z < z + b[5])) return into(); }
    const id = f || (tp0 && !tp0.cube) ? id0 : 0;
    if (id) {
      const tp = tp0;
      if (!tp || tp.cube) { const point = o.clone().addScaledVector(d, t); return { key: K(x, y, z), pos: new THREE.Vector3(x, y, z), normal: f, point, dist: t, hp: point, hf: mc.dirOf(f) }; }
      const g = info(world.pal[id]);
      if (g) { // контур игры (getShape), как в игре: молодая пшеница — 2 пикселя, луч над ней уходит дальше; пусто — сквозь блок
        let hit = null as null | { t: number, p: THREE.Vector3, n: number[] };
        for (const b of g.outline) {
          const box = new THREE.Box3(new THREE.Vector3(x + b[0], y + b[1], z + b[2]), new THREE.Vector3(x + b[3], y + b[4], z + b[5])), q = ray.ray.intersectBox(box, new THREE.Vector3());
          if (!q) continue; const tq = q.distanceTo(o); if (hit && tq >= hit.t) continue;
          const lo = box.min.toArray(), hi = box.max.toArray(), qa = q.toArray(); let m = Infinity, n = [0, 1, 0];
          for (let i = 0; i < 3; i++) for (const [v, sg] of [[lo[i], -1], [hi[i], 1]]) { const dd = Math.abs(qa[i] - v); if (dd < m) { m = dd; n = [0, 0, 0]; n[i] = sg; } }
          hit = { t: tq, p: q, n };
        }
        if (hit) return { key: K(x, y, z), pos: new THREE.Vector3(x, y, z), normal: mc.DIR[mc.dirOf(hit.n)], point: hit.p, dist: hit.t, hp: hit.p, hf: mc.dirOf(hit.n) };
      } else {
      let best = null; probe.position.set(x, y, z); probe.updateMatrixWorld();
      for (const p of tp.parts) { probe.geometry = p.geo; probe.material = p.mat; const h = ray.intersectObject(probe, false)[0]; if (h && (!best || h.distance < best.distance)) best = h; }
      if (best) { // сторона — по рамке модели, как в игре: у цепи и крестиков грани наискосок, по ним сторона выходила вбок
        const bb = tp.bb ||= tp.parts.reduce((b: THREE.Box3, p) => { p.geo.boundingBox || p.geo.computeBoundingBox(); return b.union(p.geo.boundingBox); }, new THREE.Box3());
        const box = bb.clone().translate(probe.position), q = ray.ray.intersectBox(box, new THREE.Vector3());
        let n = best.face.normal.toArray();
        if (q) { const lo = box.min.toArray(), hi = box.max.toArray(), qa = q.toArray(); let m = Infinity;
          for (let i = 0; i < 3; i++) for (const [v, s] of [[lo[i], -1], [hi[i], 1]]) { const dd = Math.abs(qa[i] - v); if (dd < m) { m = dd; n = [0, 0, 0]; n[i] = s; } } }
        return { key: K(x, y, z), pos: new THREE.Vector3(x, y, z), normal: mc.DIR[mc.dirOf(n)], point: q || best.point, dist: best.distance, hp: best.point, hf: mc.dirOf(best.face.normal.toArray()) }; }
      } // чужой блок (нет в данных игры) — по модели, как раньше // hp/hf — куда именно попал палец (по самой модели, а не по рамке): для «Подгонки»
    }
    const a = tm[0] < tm[1] ? (tm[0] < tm[2] ? 0 : 2) : (tm[1] < tm[2] ? 1 : 2);
    t = tm[a]; tm[a] += dt[a]; if (a === 0) x += s[0]; else if (a === 1) y += s[1]; else z += s[2];
    f = [0, 0, 0]; f[a] = -s[a];
  }
  if (tg === Infinity) return null;
  const p = o.clone().addScaledVector(d, tg);
  return { pos: new THREE.Vector3(Math.round(p.x), 0, Math.round(p.z)), normal: [0, 1, 0], point: p, dist: tg };
}
export const walking = () => document.body.classList.contains('walking');
export const thruFluid = (x: number, y: number, z: number) => /^minecraft:(water|lava)\[/.test(world.at(x, y, z) || ''); // клетка жидкости — луч мимо
const flowing = (x: number, y: number, z: number) => thruFluid(x, y, z) && !/\[level=0\]/.test(world.at(x, y, z) || '');
// в клетку можно ставить: пусто или заменяемое (вода, лава, трава, огонь… — как тег replaceable)
/** «Прогулка»: блок не ставится, если его столкновение задевает игрока (BlockItem.canPlace → isUnobstructed) */
export const hooks: { blocked: ((list: [string, string][]) => boolean) | null } = { blocked: null }; const blocked = (l: any) => hooks.blocked?.(l);
const room = (k: string) => !world.has(k) || mc.yields(world.get(k), '');
// поставили в воду-источник блок, который можно залить, — он залит (как getStateForPlacement в игре)
const soak = (k: string, s: string) => world.get(k) === 'minecraft:water[level=0]' && /waterlogged=false/.test(s) ? s.replace('waterlogged=false', 'waterlogged=true') : s;
export const target = h => h.key ? h.pos.clone().add(new THREE.Vector3(...h.normal)) : h.pos;
/** куда встанет блок (BlockPlaceContext): нажатая клетка сама уступает место (трава, снежок…) — в неё, иначе — рядом с гранью */
export const spot = (h: any, block: string) => h.key && mc.yields(world.get(h.key), block) ? h.pos.clone() : target(h);
export const ctx = h => ({ normal:h.normal, look:cam.getWorldDirection(new THREE.Vector3()).toArray(), hitY:h.point.y - h.pos.y + .5 });
export function partner(k) { // вторая половина двери / кровати / высокого цветка
  const { props } = mc.parse(world.get(k)), p = P(k);
  if (props.half === 'lower' || props.half === 'upper') return K(p[0], p[1] + (props.half === 'lower' ? 1 : -1), p[2]);
  if (props.part) { const d = mc.DIR[props.facing], s = props.part === 'foot' ? 1 : -1; return K(p[0]+d[0]*s, p[1], p[2]+d[2]*s); }
}
export function pickBlock(k) { // как средняя кнопка мыши: блок с постройки — в текущий слот
  let n = mc.itemOf(mc.parse(world.get(k)).name); if (!mc.PALETTE.includes(n)) n = n.replace('wall_', ''); // провод → пыль редстоуна
  const own = isBanner(world.get(k)) && brokenBanner(bes.get(k) as Banner | undefined); if (own) n = mc.fromComp(n, own); choose(n);
}
export function imgAt(e) { // картинка-образец под пальцем, если она ближе блока
  aim(e); const hi = ray.intersectObjects(imgMeshes(), false)[0], hb = cast(e); aim(e);
  return hi && (!hb || hi.distance < hb.dist) ? hi.object as THREE.Mesh : null;
}
export function act(e, tl) {
  if (holo) return; // пока висит голограмма — тапы не ставят блоки
  if (tl === 'exp') tl = 'select'; else if (tl === 'exp2') tl = 'sel2'; // экспорт выделяет так же, как «Выделить»
  if (tl === 'select' || imgEdit) { // картинки выбираются только «Выделить» (или пока одну правим) — строить сквозь них не мешают
    const im = imgAt(e); if (im) return editImg(im);
    if (imgEdit) return;
  }
  { aim(e); const eh = entAt(ray); if (eh) { const hb = cast(e); if ((!hb || eh.dist <= hb.dist + .02) && entAct(eh.e, tl)) return; } } // рамка или картина ближе блока
  if (tl === 'place' && !walking() && st.cur.endsWith('_spawn_egg')) { // в редакторе яйцо по такому же мобу — детёныш (в прогулке — walk.ts, use)
    const hb = cast(e, thruFluid), m = mobAt(ray.ray, hb ? hb.dist + .02 : 1e4); if (m && st.cur.endsWith(m.type + '_spawn_egg')) { sendMobUse(m.id, m.type + '_spawn_egg'); return; }
  }
  if (tl === 'place' && !walking()) { const h = cast(e, thruFluid), s = h?.key && world.get(h.key); if (s && /cauldron\b/.test(s) && pat(h!.key, s)) return; } // ведро, бутылка — в котёл, а не рядом
  if (tl === 'place') { const it = inHand(); if (it.place) { const h = cast(e, it.wet === true ? undefined : it.wet && !walking() ? flowing : thruFluid); if (h) it.place(h); return; } } // мотыга, ведро, яйцо призыва… — client/item
  if (tl === 'break' && !walking()) { aim(e); const c = cartAt(ray.ray, 1e4), hb = cast(e), m = mobAt(ray.ray, Math.min(c?.dist ?? 1e4, hb ? hb.dist + .02 : 1e4)); if (m) { sendMobHit(m.id, 0); return; } if (c && (!hb || c.dist <= hb.dist + .02)) { sendCartHit(c.id, 1, true); return; } } // вагонетка ближе блока — убрать (как удар в творческом)
  const cb = mc.blockOf(st.cur); // что ставит предмет в руке: редстоун — провод, семена — росток; меч, яблоко — ничего (только в рамку)
  if (!cb && !(tl === 'place' && isEntItem(mc.baseOf(st.cur))) && /place|line|box|paint/.test(tl)) return;
  // как в игре, луч проходит сквозь воду и лаву (ClipContext.Fluid.NONE): ставишь в воду, а не на неё. В редакторе «Сломать» воду задевает (убрать руками)
  const h = cast(e, tl === 'break' && !walking() || tl === 'ruler' ? undefined : thruFluid); if (!h) return;
  if (tl === 'place' && isEntItem(mc.baseOf(st.cur))) return placeEnt(h);
  if (tl === 'struct') return selHooks.at?.(h.pos.x, h.pos.z);
  if (tl === 'ruler') { // линейка: два блока → длины по осям (с обоими крайними блоками) и расстояние
    const b = h.key ? h.pos : target(h);
    if (!st.ruler || st.ruler.b) { st.ruler = { a: b.clone(), b: null }; mark.position.copy(b); mark.visible = true; rulerLine.visible = false; $('rulerL').hidden = true; toast(t('second')); }
    else { st.ruler.b = b.clone(); mark.visible = false; showRuler(); }
    return;
  }
  if (tl === 'select' || tl === 'sel2') { // два угла области
    const b = h.key ? h.pos : target(h);
    if (e.pointerType === 'mouse') { // как в Axiom: ЛКМ — первая точка, ПКМ — вторая
      if (tl === 'sel2') st.sel = { a: st.sel?.a ?? b.clone(), b: b.clone() };
      else st.sel = { a: b.clone(), b: st.sel?.b ?? null };
      mark.position.copy(st.sel.a); mark.visible = !st.sel.b;
      toast(t(st.sel.b ? 'grow' : 'rmb'));
    } else if (!st.sel || st.sel.b) { st.sel = { a: b.clone(), b: null }; mark.position.copy(b); mark.visible = true; toast(t('second')); }
    else { st.sel.b = b.clone(); mark.visible = false; }
    showSel(); return ui();
  }
  if (tl === 'place' && st.rep) tl = 'paint'; // режим «Заменить»
  if (tl === 'place') {
    if (h.key && mc.parse(world.get(h.key)).name === 'flower_pot') { const f = flowerPotUse(world.get(h.key), st.cur); if (f) return edit([[h.key, f]]); } // растение в пустой горшок — посадить
    if (h.key && mc.parse(world.get(h.key)).name === 'redstone_wire') { const ns = mc.use(world.get(h.key)); if (ns) return edit([[h.key, ns]], true); } // как в игре: нажал на провод с чем угодно в руке — точка ↔ крест
    { // свеча на свечу, огурец на огурец, снег на снег… — в ту же клетку на один больше (сначала — нажатая клетка, потом — куда ставишь)
      const sc = h.key ? stackOnto(world.get(h.key), cb, true, mc.dirOf(h.normal)) : null; if (sc) { edit([[h.key, sc]]); placed(h.key, sc); return; }
      const b0 = spot(h, cb!), k0 = K(b0.x, b0.y, b0.z), sn = stackOnto(world.get(k0), cb, false, ''); if (sn) { edit([[k0, sn]]); placed(k0, sn); return; }
    }
    if (h.key) { // плита на плиту — двойная
      const { name, props } = mc.parse(world.get(h.key)), up = h.normal[1];
      if (name === cb && mc.BLOCKS[name]?.props.type?.includes('double') && ((props.type === 'bottom' && up > 0) || (props.type === 'top' && up < 0)))
        { const s2 = mc.str(name, { ...props, type:'double' }); edit([[h.key, s2]]); placed(h.key, s2); return; }
    }
    const b = spot(h, cb!); if (b.y < world.min) return;
    const list = mc.place(cb, ctx(h)).map(([dx,dy,dz,s]) => [K(b.x+dx, b.y+dy, b.z+dz), mc.vary(st.cur, s)]); // свет 15, режим тестового блока
    { // по соседям: петля двери, стороны лианы и лишайника, остриё капельника, листва
      const done = fit(list.map(([k, s]) => { const [x, y, z] = P(k); return [x - b.x, y - b.y, z - b.z, s]; }), { ...ctx(h), hit: [h.point.x - b.x + .5, h.point.z - b.z + .5], inside: !!h.key && h.pos.equals(b), sneak: !!me.w?.sneaking }, (dx, dy, dz) => world.get(K(b.x + dx, b.y + dy, b.z + dz)), b.y - world.min);
      if (!done) return; done.forEach((q, i) => { list[i][1] = q[3]; });
    }
    if (list.some(([k]) => !room(k) || P(k)[1] < world.min) || blocked?.(list)) return;
    for (const it of list) it[1] = soak(it[0], it[1]);
    if (mc.needsFloor(cb) && b.y > world.min && !mc.sturdyTop(world.get(K(b.x, b.y - 1, b.z)))) return; // как в игре: дверь — только на блок (или на пол), молча
    if (mc.isLantern(cb)) { // как LanternBlock.getStateForPlacement: смотришь вверх — сначала висеть, иначе — сначала стоять; не держится никак — не ставится
      const below = world.get(K(b.x, b.y - 1, b.z)), above = world.get(K(b.x, b.y + 1, b.z)), { name, props } = mc.parse(list[0][1]);
      const hg = (ctx(h).look[1] > 0 ? ['true', 'false'] : ['false', 'true']).find(v => mc.lanternHolds(mc.str(name, { ...props, hanging: v }), below, above, b.y - world.min));
      if (!hg) return; list[0][1] = mc.str(name, { ...props, hanging: hg });
    }
    { // не держится (факел, кнопка, табличка, рельсы, растение…) — настенный пробуем стоячим; никак — не ставим (как canSurvive в игре)
      const over = new Map<string, string>(list.map(([k, s]) => [k, s] as [string, string])), nbOf = (k: string) => { const [x, y, z] = P(k); return (dx: number, dy: number, dz: number) => { const q = K(x + dx, y + dy, z + dz); return over.get(q) ?? world.get(q); }; };
      const top = world.maxY() + 1 - world.min, ok = () => list.every(([k, s]) => mc.survives(s, nbOf(k), P(k)[1] - world.min, top));
      if (!ok()) {
        const up = mc.place(cb, { ...ctx(h), normal: [0, 1, 0] });
        if (up.length !== list.length || mc.parse(up[0][3]).name === mc.parse(list[0][1]).name) return;
        for (let i = 0; i < list.length; i++) { list[i][1] = soak(list[i][0], mc.vary(st.cur, up[i][3])); over.set(list[i][0], list[i][1]); }
        if (!ok()) return;
      }
    }
    const hive = /^(beehive|bee_nest)$/.test(cb) ? pinv.items[st.slot]?.components as Record<string, any> | undefined : undefined, honey = hive?.['minecraft:block_state']?.honey_level; if (honey) list[0][1] = list[0][1].replace(/honey_level=\d/, 'honey_level=' + honey); // улей, взятый «Шёлковым касанием», — с мёдом и пчёлами
    const inHand = hive?.['minecraft:bees'] ? { bees: hive['minecraft:bees'] } as unknown as Banner : /shulker_box$/.test(cb) ? unpackItems(pinv.items[st.slot]?.components) : isBanner(list[0][1]) ? placedBanner(pinv.items[st.slot]?.components ?? mc.compOf(st.cur ?? '')) : null; // шалкер ставится с содержимым (BlockItem: applyComponentsFromItemStack)
    edit(list, undefined, undefined, undefined, undefined, inHand ? [list[0][0], inHand] : undefined); placed(list[0][0], list[0][1]); if (walking() && isSign(list[0][1])) openSign(list[0][0], list[0][1], 'front_text'); return; // SignBlock.setPlacedBy
  }
  if (tl === 'line' || tl === 'box') {
    const b = st.rep ? (h.key ? h.pos : null) : spot(h, cb!); if (!b || b.y < world.min) return; // с заменой — точки на самих блоках
    if (!mark.visible) { mark.position.copy(b); mark.visible = true; toast(t('second')); return; }
    mark.visible = false;
    const a = mark.position, s = mc.vary(st.cur, mc.place(cb, ctx(h))[0][3]);
    if (tl === 'box' && (Math.abs(a.x-b.x)+1) * (Math.abs(a.y-b.y)+1) * (Math.abs(a.z-b.z)+1) > 200000) return toast(t('big'));
    const list = (tl === 'line' ? line(a, b) : cube(a, b)).filter(([x,y,z]) => y >= world.min && (st.rep ? world.has(K(x,y,z)) : room(K(x,y,z)))).map(([x,y,z]) => [K(x,y,z), soak(K(x,y,z), s)]);
    if (list.length) { edit(list); usedUp(); }
    return;
  }
  if (!h.key) return;
  if (tl === 'use') { // как правая кнопка: дверь — обе половины
    if (signUse(h.key, h.normal) || potUse(h.key)) return;
    const ns = mc.use(world.get(h.key)); if (!ns) return;
    const list = [[h.key, ns]], o = partner(h.key);
    if (o && world.has(o) && 'open' in mc.parse(ns).props) { const os = mc.use(world.get(o)); if (os) list.push([o, os]); }
    return edit(list, true, false, true);
  }
  if (tl === 'tinker') { // «Подгонка» (как Tinker в Axiom): меняет блок по тому, куда нажал (editor/tinker.ts)
    const s0 = world.get(h.key), ns = tinker(mc.BLOCKS, s0, { face: h.hf, p: h.hp.clone().sub(h.pos).toArray() });
    if (!ns || ns === s0) return toast(t('tinkerNo'));
    const list = [[h.key, ns]], o = partner(h.key), a = mc.parse(s0).props, b = mc.parse(ns).props; // дверь: вторая половина — так же
    if (o && world.has(o)) { const op = mc.parse(world.get(o)); for (const k in b) if (a[k] !== b[k] && k !== 'half' && k in op.props) op.props[k] = b[k]; list.push([o, mc.str(op.name, op.props)]); }
    return edit(list, !/chest$/.test(mc.parse(ns).name)); // без пересчёта соседей — иначе забор тут же соединился бы обратно; сундук — пару соберёт заново
  }
  if (tl === 'break') { const o = partner(h.key), ks = [h.key, ...(o && world.has(o) ? [o] : [])], s0 = world.get(h.key); if (s0) blockSound('break', s0, soundAt(h.key)); if (s0 && /^minecraft:(soul_)?fire\b/.test(s0)) sound('block.fire.extinguish', .5, 2.6 + tri() * .8, soundAt(h.key)); /* BaseFireBlock.playerWillDestroy: огонь шипит — потушен */
    // игра убирает блок сразу, не дожидаясь сервера (MultiPlayerGameMode.destroyBlock); мы ждали ядро — 2 кадра он стоял целый, уже без трещин, и предмет вылезал из него
    if (edit(ks.map(k => [k, null]), undefined, undefined, undefined, own.survival ? mc.baseOf(st.cur || '') : walking() ? null : undefined, undefined, undefined, own.survival ? charmsOf(pinv.items[st.slot]) : undefined) && walking()) {
      for (const k of ks) if (!/waterlogged=true|^minecraft:(kelp|kelp_plant|seagrass|tall_seagrass)\b/.test(world.get(k) ?? '')) world.delete(k); byHand(ks); rebuild(); } } // останется вода — её пришлёт ядро
  if (tl === 'paint') edit([[h.key, mc.vary(st.cur, mc.place(cb, ctx(h))[0][3])]]);
  if (tl === 'pick') { pickBlock(h.key); if (st.tool === 'pick') setTool('brush'); }
}
/** где звук: в «Прогулке» — у блока, в редакторе камера далеко — без затухания */
const soundAt = (k: string) => walking() ? P(k) : undefined;
const FILLS = /^(water|lava|powder_snow)_bucket$/;
/** поставил блок: звук и предмет из руки */
const placed = (k: string, s: string) => { const b = FILLS.exec(mc.baseOf(st.cur))?.[1]; if (b) sound('item.bucket.empty' + (b === 'water' ? '' : '_' + b), 1, 1, soundAt(k)); else blockSound('place', s, soundAt(k)); byHand([k]); usedUp(); }; // BucketItem.playEmptySound
// ─── ГОРШКИ (core/world/pots.ts) ─────────────────────────────────────────────
// ПКМ / «Нажать» по горшку предметом из руки: цветочный — посадить или вынуть растение; расписной — положить один предмет
// (в игре горшок качается; у нас — подсказка, что внутри). true — это горшок, нажатие съедено (блок на него не ставится)
/** нажал рукой или предметом на блок без окна (core/world/touch.ts); true — нажатие съедено */
function pat(k: string, s: string) {
  const id = mc.baseOf(st.cur ?? ''), it = pinv.items[st.slot], [x, y, z] = P(k), comps = (it?.components ?? mc.compOf(st.cur ?? '')) as Record<string, any> | undefined, d = touch(s, id, comps, fluidOf(world.get(K(x, y + 1, z)))?.t === 'water', getBe(k)); if (!d) return false;
  sendTouch(k, id, comps); const g = d.give, dip = /cauldron\b/.test(s) && (d.spend || d.wash) ? dipped(id) : null, fire = !dip && /campfire\[/.test(s); if (dip) stat(dip[0]); if (fire && d.spend) stat('interact_with_campfire');
  if (d.wash) { if (it) { pinv.items[st.slot] = { id: it.id, count: it.count, ...(Object.keys(d.wash).length ? { components: d.wash } : {}) }; toBar(); } } // краска смылась
  else if (g && !own.survival) { if (dip?.[1]) usedNow(); if (/_banner$|shulker_box$/.test(g.id)) give(g); } // творческий: в руке — как было, чистый — в инвентарь
  else if (d.spend) spend(g?.id.replace('minecraft:', ''), 1, g?.components, fire || !!dip && !dip[1]);
  return true;
}
export function potUse(k: string) {
  const s = world.get(k); if (!s) return false; if (!hasWindow(k) && !/^minecraft:lectern/.test(s)) look(s);
  if (mc.parse(s).name === 'beacon') { openBeacon(k); return true; }
  if (mc.parse(s).name === 'lectern') return deskUse(k);
  if (mc.parse(s).name === 'dragon_egg') { sendLeap(k); return true; } // DragonEggBlock.useWithoutItem
  if (mc.parse(s).name === 'crafting_table') { own.table(k); return true; } // верстак (CraftingMenu)
  if (mc.parse(s).name === 'stonecutter') { openCutter(k); return true; }
  if (mc.parse(s).name === 'cartography_table') { openCartography(k); return true; }
  if (/^(chipped_|damaged_)?anvil$/.test(mc.parse(s).name)) { openAnvil(k); return true; }
  if (mc.parse(s).name === 'enchanting_table') { openEnchanting(k); return true; }
  if (mc.parse(s).name === 'grindstone') { openGrindstone(k); return true; }
  if (mc.parse(s).name === 'loom') { openLoom(k); return true; }
  if (mc.parse(s).name === 'smithing_table') { openSmithing(k); return true; }
  if (pat(k, s)) return true; // компостер, ягоды, котёл
  if (openContainer(k)) return true; // сундук, бочка, шалкер, воронка, раздатчик, выбрасыватель — окно с предметами
  const f = flowerPotUse(s, st.cur); if (f !== undefined) { if (f) { edit([[k, f]]); const was = mc.parse(s).name; if (was === 'flower_pot') { stat('pot_flower'); spend(undefined, 1, undefined, true); } else if (own.survival) give({ id: 'minecraft:' + was.replace(/^potted_/, '').replace(/^(azalea|flowering_azalea)_bush$/, '$1'), count: 1 }); } return true; }
  if (mc.parse(s).name !== 'decorated_pot') return false;
  const cur = st.cur;
  mc.maxStack(cur || 'air').then(max => {
    if (world.get(k) !== s) return; // пока грузилось — горшок убрали
    const d = bes.get(k), be = isPot(d) ? d : null, nb = potInsert(be, cur, max); if (nb) { beEdit(k, be, nb); spend(); } sound('block.decorated_pot.insert' + (nb ? '' : '_fail'), 1, nb ? .7 + .5 * nb.count / max : 1, soundAt(k));
    const now = nb ?? be; toast(now ? t('potIn').replace('%', mc.nameOf(now.item) + ' × ' + now.count) : t('potEmpty'));
  });
  return true;
}
// ─── РАМКИ И КАРТИНЫ ─────────────────────────────────────────────────────
// как в игре: с предметом в руке тап по пустой рамке — положить, по рамке с предметом — повернуть на 45°;
// сломать — сначала предмет, потом рамку; средняя кнопка / пипетка — предмет из рамки (или саму рамку). true — тап обработан
function entAct(e: Ent, tl: string) {
  const frame = e.type !== 'painting';
  const snd = (w: string) => sound(`entity.${e.type}.${w}`, 1, 1, walking() ? e.pos : undefined);
  if (tl === 'break') snd(frame && e.item ? 'remove_item' : 'break');
  if (tl === 'break') { const out = frame && e.item, { at, items } = spill(e, !out); if (own.survival) for (const it of items) sendDrop(at, undefined, it); return entEdit(e.id, e, out ? { ...e, item: undefined, comps: undefined, rot: 0 } : null), true; }
  if (tl === 'pick') return choose(e.item || e.type), true;
  if (tl === 'place' || tl === 'use') {
    if (!frame) return tl === 'use';
    if (e.item) snd('rotate_item'); else if (st.cur && !isEntItem(mc.baseOf(st.cur))) snd('add_item');
    if (e.item) return entEdit(e.id, e, { ...e, rot: ((e.rot || 0) + 1) % 8 }), true;
    if (st.cur && !isEntItem(mc.baseOf(st.cur))) { entEdit(e.id, e, { ...e, item: st.cur, comps: pinv.items[st.slot]?.components as Ent['comps'], rot: 0 }); spend(undefined, 1, undefined, true); return true; }
    return true;
  }
  return false;
}
const taken = () => { const s = new Set<string>(), vs = vmap(); for (const e of ents.values()) for (const c of cells(e, vs)) s.add(c.join(',')); return s; };
const solidAt = (c: number[]) => { const s = world.get(c.join(',')); return !!s && !free(s); };
const emptyAt = (c: number[]) => { const s = world.get(c.join(',')); return !s || free(s); };
async function placeEnt(h) {
  if (!h.key) return; // только на блок
  const facing = mc.dirOf(h.normal), c = target(h), busy = taken(), vs = vmap();
  const ok = (e: Ent) => survives(e, solidAt, emptyAt, vs, world.min) && cells(e, vs).every(q => !busy.has(q.join(',')));
  let e: Ent | null;
  const type = mc.baseOf(st.cur), v = mc.varOf(st.cur);
  // картина: выбранная — именно она; просто «картина» — как в игре, самая большая из тех, что ставятся случайно (не «операторские»)
  if (type === 'painting') { await mc.loadPaintings(); e = fitPainting([c.x, c.y, c.z], facing, mc.PAINTINGS!.filter(p => v ? p.id === v : p.placeable !== false), ok); }
  else { e = { id: 0, type, pos: [c.x, c.y, c.z], facing }; if (!ok(e)) e = null; }
  if (!e) return;
  sound(`entity.${e.type}.place`, 1, 1, walking() ? e.pos : undefined); e.id = newId(); entEdit(e.id, null, e); usedUp();
}
export function line(a, b) {
  const n = Math.max(Math.abs(b.x-a.x), Math.abs(b.y-a.y), Math.abs(b.z-a.z)), out = [];
  for (let i = 0; i <= n; i++) { const f = n ? i/n : 0; out.push([Math.round(a.x+(b.x-a.x)*f), Math.round(a.y+(b.y-a.y)*f), Math.round(a.z+(b.z-a.z)*f)]); }
  return out;
}
export function cube(a, b) {
  const out = [], [x0,x1] = [a.x,b.x].sort((p,q)=>p-q), [y0,y1] = [a.y,b.y].sort((p,q)=>p-q), [z0,z1] = [a.z,b.z].sort((p,q)=>p-q);
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) out.push([x,y,z]);
  return out;
}
// кисть как в Axiom / WorldPainter: ложится по поверхности под пальцем; режимы и формы — editor/brush.ts, настройки — client/ui/settings.ts
export let stroke = null;
export const plane = new THREE.Plane(), hitP = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
// пока ведёшь — правки копятся в stroke.over и видны голограммой (как в Axiom); отпустил — встают в мир одним шагом
const put = (k, v) => { stroke.over.set(k, v); stroke.fresh.push(k); }; // fresh — новые клетки для голограммы (дорисовываем только их)
const at = (x: number, y: number, z: number) => { if (y < world.min) return world.at(x, y, z); const k = K(x, y, z); return stroke.over.has(k) ? stroke.over.get(k) : world.at(x, y, z); };
export const sHolo = new THREE.Group(); scene.add(sHolo);
const rmMat = new THREE.MeshBasicMaterial({ color: 0xff5050, transparent: true, opacity: .5, depthWrite: false }), rmGeo = new THREE.BoxGeometry(1.02, 1.02, 1.02);
// сначала вся голограмма пишет только глубину, потом цвет — виден один внешний слой, а не стопка граней каждого блока (иначе мутнеет)
const holoMats = new Map(); // голограмма кисти плотнее вставки — на светлом фоне не теряется
const holoMat = m => { if (!holoMats.has(m)) { const g = m.clone(); g.transparent = true; g.opacity = .8; g.depthWrite = false; holoMats.set(m, g); } return holoMats.get(m); };
const depthMats = new Map();
const depthMat = m => { if (!depthMats.has(m)) { const d = m.clone(); d.colorWrite = false; d.depthWrite = true; d.transparent = true; depthMats.set(m, d); } return depthMats.get(m); };
const clearHolo = () => { for (const o of [...sHolo.children]) { sHolo.remove(o); (o as THREE.InstancedMesh).dispose(); } bGhost.visible = false; };
let holoQ = 0;
// голограмма штриха: каждый кадр дорисовываем только новые клетки (а не всю кисть заново — на телефоне это рывки).
// Клетка поменялась (покраска смесью, рельеф) или кусочков набралось много — разок собираем целиком.
async function holoMeshes(groups: Map<string, number[][]>) {
  const tpls = new Map();
  for (const v of groups.keys()) if (v) tpls.set(v, mc.READY.get(v) || await mc.template(v));
  const out: THREE.InstancedMesh[] = [];
  for (const [v, l] of groups) for (const part of v ? tpls.get(v).parts : [{ geo: rmGeo, mat: null }]) {
    const mat = v ? holoMat(part.mat) : rmMat;
    for (const [mt, ro] of [[depthMat(mat), 1], [mat, 2]]) {
      const m = new THREE.InstancedMesh(part.geo, mt, l.length); m.renderOrder = ro; m.userData.solid = v ? part.mat : null; // отпустил — станет непрозрачной
      l.forEach((p, i) => m.setMatrixAt(i, M4.makeTranslation(p[0], p[1], p[2]))); m.computeBoundingSphere(); out.push(m);
    }
  }
  return out;
}
function drawHolo() { // раз в кадр: блоки штриха — полупрозрачные, сломанные — красной дымкой
  if (holoQ) return;
  holoQ = requestAnimationFrame(async () => {
    const s = stroke; if (!s) { holoQ = 0; return; }
    s.drawn ||= new Map(); s.parts ||= 0;
    const fresh = s.fresh.splice(0), groups = new Map<string, number[][]>(); let full = s.parts > 40;
    for (const k of fresh) {
      if (full) break;
      const v = s.over.get(k) ?? null, was = world.get(k) ?? null, prev = s.drawn.get(k);
      if (prev !== undefined) { if (prev !== v) full = true; continue; } // уже нарисована по-другому — собрать заново
      if (v === was) continue;
      s.drawn.set(k, v); const key = v || ''; let l = groups.get(key); if (!l) groups.set(key, l = []); l.push(P(k));
    }
    if (full) { // целиком: все клетки штриха, которые отличаются от мира
      groups.clear(); s.drawn.clear(); s.fresh.length = 0;
      for (const [k, v] of s.over) { const was = world.get(k) ?? null; if (v === was || (!v && !was)) continue;
        s.drawn.set(k, v); const key = v || ''; let l = groups.get(key); if (!l) groups.set(key, l = []); l.push(P(k)); }
    }
    const ms = groups.size ? await holoMeshes(groups) : [];
    holoQ = 0; if (stroke !== s) { for (const m of ms) m.dispose(); return; }
    if (full) { clearHolo(); s.parts = 0; }
    for (const m of ms) sHolo.add(m); if (ms.length) s.parts++;
    if (s.fresh.length) drawHolo(); // пока грузились модели, штрих вырос
  });
}
const solid = (s: string) => !!mc.READY.get(s)?.full;
const W_: W = { get: at, solid, set: (x, y, z, v) => { if (y >= world.min) put(K(x, y, z), v); } };
let rnd = 1; const rand = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647; // свой генератор — штрих повторяемый
// блок из смеси (или в руке); состояние — по умолчанию (бревно стоя и т.п.)
const block = () => { const n = stroke.b.mix.length ? pick(stroke.b.mix, rand()) : st.cur, b = n && (n.includes(':') ? n : mc.blockOf(n)); return b ? (b.includes(':') ? b : mc.vary(n, mc.defaultState(b))).replace('persistent=false', 'persistent=true') : null; }; // рамки кистью не рисуем
const TERRAIN = /raise|lower|smooth|flatten/;
// блок из нескольких частей (дверь, кровать, высокий цветок) кистью — целиком, как при установке рукой, и только если все части
// встают на пустое (дверь — ещё и на целый верх или пол); иначе пропускаем — половинок не бывает. true — блок уже обработан
const parts = new Map<string, boolean>();
function whole(v: string, x: number, y: number, z: number, cur: string | undefined) {
  const n = mc.parse(v).name; let multi = parts.get(n);
  if (multi === undefined) parts.set(n, multi = mc.place(n, { normal: [0, 1, 0], look: [0, 0, 1], hitY: 0 }).length > 1);
  if (!multi) return false;
  const list = mc.place(n, { normal: [0, 1, 0], look: cam.getWorldDirection(new THREE.Vector3()).toArray(), hitY: 0 });
  if (cur || list.some(([dx, dy, dz]) => y + dy < world.min || at(x + dx, y + dy, z + dz))) return true;
  if (mc.needsFloor(n) && y > world.min && !mc.sturdyTop(at(x, y - 1, z))) return true;
  for (const [dx, dy, dz, s] of list) W_.set(x + dx, y + dy, z + dz, s);
  return true;
}
function stamp(cx: number, cy: number, cz: number) {
  const b = stroke.b, mode = stroke.mode;
  if (mode === 'biome') { for (const [x, y, z] of shapeCells(b, cx, cy, cz, stroke.seed)) if (y >= world.min) stroke.bio.add((x >> 2) + ',' + (y >> 2) + ',' + (z >> 2)); return; } // биом — клетками 4×4×4
  if (TERRAIN.test(mode)) return terrainStamp(b, W_, cx, cy, cz, stroke.acc, stroke.flatY);
  if (mode === 'stamp') { // штамп из .schem: на поверхность, со случайным поворотом
    const list = stroke.stamp; if (!list) return;
    const y0 = surface(W_, cx, cz, cy + 8, Math.max(world.min, cy - 16)) + 1, k = b.rot ? Math.floor(rand() * 4) : 0;
    for (const [x, y, z, s] of list) {
      let rx = x, rz = z; for (let i = 0; i < k; i++) [rx, rz] = [rz, -rx];
      const a = at(cx + rx, y0 + y, cz + rz); if (!a || !solid(a)) W_.set(cx + rx, y0 + y, cz + rz, mc.rotate(s, k));
    }
    return;
  }
  for (const [x, y, z] of shapeCells(b, cx, cy, cz, stroke.seed)) {
    if (y < world.min) continue;
    const cur = at(x, y, z);
    if (mode === 'add') { if (!cur || free(cur)) { const v = block(); if (v && !whole(v, x, y, z, cur)) W_.set(x, y, z, v); } } // как в игре: только в пустое (и траву, воду…) — плиты, люки, стекло под кистью не заменяет
    else if (mode === 'erase') { if (cur) W_.set(x, y, z, null); }
    else if (cur && solid(cur)) { // покрасить: только блоки, которые видно (рядом пусто или не сплошное)
      for (const [dx, dy, dz] of [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) { const n = at(x + dx, y + dy, z + dz); if (!n || !solid(n)) { const v = block(); if (v && v !== cur) W_.set(x, y, z, v); break; } }
    }
  }
}
function pathStamp(px: number, pz: number) { // путь: отпечатки вдоль линии пальца, по поверхности
  const b = stroke.b, cy = stroke.y;
  for (const [x, z, d] of disk(px, pz, b.size)) {
    // поверхность столбика — одна на весь штрих: отпечатки внахлёст не копают русло глубже и не ставят второй слой
    const ck = x + ',' + z; if (!stroke.tops.has(ck)) stroke.tops.set(ck, surface(W_, x, z, cy + 8, Math.max(world.min, cy - 16)));
    const top = stroke.tops.get(ck);
    if (b.style === 'river') { // русло: верх — пусто (берег-ступенька), ниже — вода; к берегу мельче; трава над руслом — долой
      if (top < 0) continue;
      for (let y = top + 1; y <= top + 2; y++) { const a = at(x, y, z); if (a && !solid(a)) W_.set(x, y, z, null); }
      const dep = riverDepth(b, d);
      for (let i = 0; i < dep && top - i >= 0; i++) { if (i === 0) { if (at(x, top, z)) W_.set(x, top, z, null); } else if (at(x, top - i, z) !== stroke.water) W_.set(x, top - i, z, stroke.water); }
      continue;
    }
    for (let y = top + 1; y <= top + b.height; y++) { const a = at(x, y, z); if (!a || !solid(a)) { const v = block(); if (v) W_.set(x, y, z, v); } }
  }
}
// контур кисти убран (просьба пользователя: белая обводка мешает); объект остаётся скрытым — на него ссылаются старые места
export const bGhost = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: .9, depthTest: false }));
bGhost.renderOrder = 9; bGhost.visible = false; scene.add(bGhost);
export function brushAt(e) {
  // луч проходит сквозь то, что поставил этот же штрих: кисть идёт по исходной земле, а не лезет по своим блокам в камеру (как в Axiom)
  const b = stroke.b, h = cast(e, (x, y, z) => { const k = K(x, y, z); return stroke.over.has(k) && (stroke.over.get(k) === null || stroke.mode === 'add'); }); if (!h) return;
  stroke.lastE = e;
  const c = h.pos;
  if (b.mode === 'path') { // путь: высоту берём под пальцем, а линия — плавная, через каждые полблока
    stroke.y = c.y; stroke.path ||= path(b);
    for (const [x, z] of stroke.path(h.point.x, h.point.z)) pathStamp(x, z);
    return drawHolo();
  }
  if (stroke.mode === 'add' && h.key) c.add(new THREE.Vector3(...h.normal)); // ставить — от грани, куда попал: кисть растёт поверх блока, а не из него (размер 1 — блок сверху, как в игре)
  if (stroke.flatY == null) stroke.flatY = c.y; // «выровнять» — к высоте, где начал вести
  const gap = b.mode === 'stamp' ? b.gap : Math.max(1, b.size * .25); // отпечатки внахлёст, без дыр
  const d = stroke.last ? stroke.last.distanceTo(c) : 0;
  if (stroke.last && d < gap && !stroke.hold) return;
  // быстро повёл — между событиями пальца/мыши большой шаг: отпечатки и по пути, через gap, чтобы линия шла без обрывов
  if (stroke.last && !stroke.hold && d > gap * 1.5) { const n = Math.min(64, Math.floor(d / gap)), p = new THREE.Vector3();
    for (let i = 1; i < n; i++) { p.lerpVectors(stroke.last, c, i / n).round(); stamp(p.x, p.y, p.z); } }
  stroke.hold = false; stroke.last = c.clone();
  stamp(c.x, c.y, c.z); if (!stroke.quiet) drawHolo();
}
export function endStroke() { // одним шагом в историю
  clearInterval(stroke.timer); clearTimeout(stroke.loud);
  const list = [...stroke.over].filter(([k, v]) => v !== (world.get(k) ?? null));
  const bio = stroke.mode === 'biome' ? [...stroke.bio].map(q => ['v:' + q, world.bio.get(q) ?? null, stroke.b.biome === world.bioDef ? null : stroke.b.biome]).filter(c => c[1] !== c[2]) : [];
  stroke = null; controls.enabled = true; bGhost.visible = false;
  if (bio.length) apply(bio as any); // мазок биома — одним шагом истории
  if (list.length) { const id = edit(list); usedUp(); keepHolo(id); } else clearHolo();
}
// отпустил — голограмма остаётся, пока ядро не вернуло блоки и куски не пересобраны: без «пропало — через миг появилось»
// Каждый отпущенный мазок держит свою голограмму (отдельной группой), пока ядро его не посчитало (ack) и куски не пересобраны:
// рисуешь мазок за мазком быстрее, чем ядро отвечает, — прошлые не пропадают. Пока ждёт — выглядит как настоящие блоки
function keepHolo(id: number) {
  const g = new THREE.Group(); g.userData.held = id; scene.add(g);
  for (const o of [...sHolo.children] as THREE.InstancedMesh[]) {
    sHolo.remove(o); if (o.renderOrder === 1 || !o.userData.solid) { o.dispose(); continue; } // сломанное — сразу не видно
    o.material = o.userData.solid; o.renderOrder = 0; g.add(o);
  }
  bGhost.visible = false; const t0 = performance.now();
  const check = () => {
    const done = !id || (editAck >= id && !queued && !undone() && !world.touched.size);
    if (done || performance.now() - t0 > 60000) { scene.remove(g); for (const o of g.children as THREE.InstancedMesh[]) o.dispose(); } else requestAnimationFrame(check);
  };
  requestAnimationFrame(check);
}
// на телефоне кисть начинает рисовать, если палец подержать ~0,2 с: сразу повёл — крутится камера
export let brushT = null;
export function cancelBrush() { clearTimeout(brushT); brushT = null; } // зажатие картинки — мазок не начинать
const startStroke = async e => {
  brushT = null; const b = st.brush, mode = (st.tool === 'break' || e.pointerType === 'mouse' && e.button === 0) && /add|paint/.test(b.mode) ? 'erase' : st.rep && b.mode === 'add' ? 'paint' : b.mode; // «Ломать» + кисть = стереть, остальные режимы (сгладить, рельеф…) — как есть // режим «Заменить» + кисть = покрасить
  if (/add|paint/.test(mode) && !b.mix.length && !st.cur) return;
  if (mode === 'path' && b.style !== 'river' && !b.mix.length && !st.cur) return;
  stroke = { b, mode, over: new Map(), fresh: [] as string[], acc: new Map(), tops: new Map(), seed: Math.floor(Math.random() * 1e6), water: mc.defaultState('water'), stamp: null, bio: new Set<string>() };
  clearHolo();
  rnd = 1 + stroke.seed; controls.enabled = false; ghost.visible = false; // рисуешь — вместо кубика сфера кисти
  if (mode === 'stamp') { const s = stroke; s.stamp = await stampBlocks(b.stamp); if (!s.stamp) { toast(t('bNoStamp')); stroke = null; controls.enabled = true; return; } if (stroke !== s) return; }
  // рельеф растёт, пока держишь палец (как в WorldPainter): повтор на месте
  if (TERRAIN.test(mode)) stroke.timer = setInterval(() => { if (stroke?.lastE) { stroke.hold = true; brushAt(stroke.lastE); } }, 120);
  // мышь: первые 0,25 с мазок рисуется молча — короткий клик (один блок) не мигает сферой и голограммой
  if (e.pointerType === 'mouse') { const s = stroke; s.quiet = true; s.loud = setTimeout(() => loud(s), 250); }
  brushAt(e);
};
const loud = (s: any) => { if (stroke !== s || !s.quiet) return; s.quiet = false; clearTimeout(s.loud); drawHolo(); };

canvas.addEventListener('pointerdown', e => {
  if (e.isPrimary) st.down = { x:e.clientX, y:e.clientY, t:performance.now(), n:1, b:e.button }; else if (st.down) st.down.n++;
  clearTimeout(brushT); if (!e.isPrimary) brushT = null;
  if (stroke && !e.isPrimary) endStroke();
  // кисть (она же «Ставить»/«Ломать»): короткий тап — один блок, подержал ~0,2 с (мышь — повёл) — кисть своим размером
  // мышь — кисть сразу (камера на колёсике и других кнопках); короткий клик на месте потом отменяет мазок и ставит один блок
  // мышью как в игре: ЛКМ — ломать (кисть стирает, клик — один блок), ПКМ — ставить; пальцем — ставит
  // на картинке-образце мазок ждёт дольше зажатия (0,55 с): зажал — правишь картинку, а не рисуешь кистью
  else if (e.isPrimary && /brush|break/.test(st.tool) && (e.button === 0 || e.button === 2 && e.pointerType === 'mouse')) {
    if (!imgEdit && imgMeshes().length && imgAt(e)) brushT = setTimeout(startStroke, 700, e);
    else if (e.pointerType === 'mouse') startStroke(e); else brushT = setTimeout(startStroke, 180, e); }
});
canvas.addEventListener('pointercancel', e => { clearTimeout(brushT); brushT = null; if (stroke && e.isPrimary) endStroke(); });
canvas.addEventListener('pointerup', e => {
  if (brushT && e.isPrimary) { clearTimeout(brushT); brushT = null; // короткий тап — один блок, как в игре (с поворотом ступенек, дверей…)
    if (st.down?.n === 1 && Math.hypot(e.clientX - st.down.x, e.clientY - st.down.y) <= 8) {
      if (st.tool === 'brush' && /stamp|biome/.test(st.brush.mode)) startStroke(e).then(() => { if (stroke) endStroke(); }); // штамп и биом — тапом тоже
      else act(e, st.tool === 'break' || st.brush.mode === 'erase' || e.pointerType === 'mouse' && st.down.b === 0 ? 'break' : 'place'); // мышь: ЛКМ — сломать
    }
    st.down = null; return; } // короткий тап кистью — один отпечаток
  if (stroke && e.isPrimary) {
    const d = st.down; st.down = null;
    if (e.pointerType === 'mouse' && d && stroke.mode !== 'stamp' && performance.now() - d.t < 250 && Math.hypot(e.clientX - d.x, e.clientY - d.y) <= 4) { // это был клик
      clearInterval(stroke.timer); clearTimeout(stroke.loud); stroke = null; controls.enabled = true; bGhost.visible = false; clearHolo(); // мазок — не в мир
      return act(e, d.b === 0 || st.tool === 'break' || st.brush.mode === 'erase' ? 'break' : 'place'); // ЛКМ — сломать, ПКМ — поставить
    }
    endStroke(); return;
  }
  if (!e.isPrimary || !st.down) return;
  const d = st.down; st.down = null;
  if (d.n > 1 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8 || performance.now() - d.t > 500) return;
  act(e, d.b === 2 ? (st.tool === 'select' || st.tool === 'exp' ? 'sel2' : 'break') : d.b === 1 ? 'pick' : st.tool);
});
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('pointermove', e => {
  if (brushT && e.isPrimary && st.down && Math.hypot(e.clientX - st.down.x, e.clientY - st.down.y) > 8) { clearTimeout(brushT); brushT = null; } // палец повёл сразу — это камера
  if (stroke && e.isPrimary) { if (stroke.quiet && st.down && Math.hypot(e.clientX - st.down.x, e.clientY - st.down.y) > 4) loud(stroke); return brushAt(e); } // повёл — рисуешь
  if (e.pointerType !== 'mouse' || e.buttons) { ghost.visible = bGhost.visible = false; return; }
  const h = cast(e);
  // кисть: просто наведение — кубик одного блока (клик ставит один); сфера кисти — только пока зажата кнопка и рисуешь
  if (st.tool === 'brush' && st.brush.mode === 'stamp') { ghost.visible = false; return; }
  bGhost.visible = false; ghost.visible = !!h;
  if (h) ghost.position.copy(/place|brush|line|box/.test(st.tool) && !st.rep && !(st.tool === 'brush' && st.brush.mode === 'erase') ? spot(h, mc.blockOf(st.cur) ?? '') : h.pos);
});
// зум к точке под пальцами / курсором (как в картах): камера летит к тому, что под ними, без «центра», к которому всё сжимается.
// Ось вращения встаёт на глубину этой точки посреди экрана — крутиться вокруг того, куда смотришь, взгляд не дёргается
controls.enableZoom = false;
const zp = new THREE.Vector3(), zv = new THREE.Vector3(), zd = new THREE.Vector3();
export function zoomAt(x: number, y: number, s: number) { // s < 1 — ближе, > 1 — дальше
  if (!controls.enabled || s === 1) return;
  // камера внутри блоков: изнутри их грани не видны — для зума их нет, луч проходит сплошную толщу до воздуха
  // и цепляется за первую видимую грань дальше. Внутри летаешь так же, как снаружи
  const full = (x: number, y: number, z: number) => { const b = world.at(x, y, z); return !!b && solid(b); };
  let inside = full(Math.round(cam.position.x), Math.round(cam.position.y), Math.round(cam.position.z));
  const e = { clientX: x, clientY: y }, h = cast(e, inside ? (x, y, z) => inside && (inside = full(x, y, z)) : undefined);
  // точка зума слишком далеко (пол у горизонта — сотни блоков) — как небо: на прежнюю глубину. Иначе один щипок уносил камеру
  // на десятки блоков, а ось вращения уезжала вдаль — дальше любое движение пальцем крутило и двигало камеру рывками
  // В пустоте (небо, далёкий пол) — точка не ближе AIR блоков: иначе после нескольких приближений она оказывалась вплотную
  // к камере, упор «у поверхности» срабатывал в воздухе — камера застревала, и приблизиться было нельзя
  const AIR = 6, far = Math.max(48, cam.position.distanceTo(controls.target) * 3), surf = !!h && h.dist <= far;
  if (surf) zp.copy(h.point); else { aim(e); zp.copy(ray.ray.origin).addScaledVector(ray.ray.direction, Math.min(far, Math.max(AIR, cam.position.distanceTo(controls.target)))); } // небо — на прежнюю глубину
  zv.subVectors(zp, cam.position); const d = zv.length();
  if (surf && s < 1 && d * s < .8) s = Math.min(1, .8 / d); // у самой поверхности — стоп, сквозь блоки не пролетаем (в воздухе упора нет)
  cam.position.addScaledVector(zv, 1 - s);
  cam.getWorldDirection(zd); let depth = Math.max(surf ? 1 : AIR, zv.dot(zd) * s); // в воздухе ось — не вплотную
  if (zd.y < -1e-3) depth = Math.min(depth, Math.max(1, (cam.position.y + .5) / -zd.y)); // ось не под полом
  controls.target.copy(cam.position).addScaledVector(zd, depth); // ось — на глубине точки, по центру экрана
  controls.update();
}
canvas.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(Math.max(-1, Math.min(1, e.deltaY * (e.deltaMode ? .05 : .0015))))); }, { passive: false });
// щипок двумя пальцами: зум к точке между пальцами (сдвиг двумя пальцами — как был)
const tp = new Map<number, number[]>(); let pinch = 0;
// первый палец — значит, других на экране нет: забываем «застрявшие» (палец ушёл с экрана над кнопкой, и отпускание не дошло) —
// иначе один палец считался щипком со старой точкой, и камера дёргалась на ровном месте
canvas.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') { if (e.isPrimary) tp.clear(); tp.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; } });
const tpEnd = e => { tp.delete(e.pointerId); pinch = 0; };
addEventListener('pointerup', tpEnd, true); addEventListener('pointercancel', tpEnd, true); // где бы палец ни отпустили
canvas.addEventListener('pointermove', e => {
  if (!tp.has(e.pointerId)) return; tp.set(e.pointerId, [e.clientX, e.clientY]); if (tp.size !== 2) return;
  const [a, b] = [...tp.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
  if (pinch && d > 0) zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.min(1.25, Math.max(.8, pinch / d))); // за одно движение — не больше ±25%, без рывков
  pinch = d;
});
// виды с цифрового блока как в Blender
export let mouseAt = null;
canvas.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') mouseAt = e; });
export function viewFrom(dir) { const d = cam.position.distanceTo(controls.target); cam.position.copy(controls.target).addScaledVector(dir.normalize(), d); controls.update(); }
export function orbit(yaw, pitch) {
  const o = cam.position.clone().sub(controls.target), s = new THREE.Spherical().setFromVector3(o);
  s.theta += yaw; s.phi = Math.min(Math.PI - .01, Math.max(.01, s.phi + pitch));
  cam.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(s)); controls.update();
}
export function frameAll() {
  const b = world.bounds(); if (!b) return;
  const mn = new THREE.Vector3(b[0], b[1], b[2]), mx = new THREE.Vector3(b[3], b[4], b[5]);
  const c = mn.clone().add(mx).multiplyScalar(.5), R = mn.distanceTo(mx) / 2 + 2, dir = cam.position.clone().sub(controls.target).normalize();
  controls.target.copy(c); cam.position.copy(c).addScaledVector(dir, Math.min(R / Math.tan(cam.fov * Math.PI / 360), gfx.dist ? gfx.dist * .6 : Infinity)); controls.update(); // с ограниченной дальностью — не дальше её
}
export const typing = (e: Event) => { const el = e.target as HTMLElement; return el?.tagName === 'INPUT' || el?.isContentEditable; }; // печатают в поле — горячие клавиши молчат
addEventListener('keydown', e => {
  if (typing(e)) return;
  if (e.code.startsWith('Numpad') || e.code === 'Home') {
    const back = e.ctrlKey ? -1 : 1, st = Math.PI / 12;
    ({ Numpad1: () => viewFrom(new THREE.Vector3(0, 0, back)), Numpad3: () => viewFrom(new THREE.Vector3(back, 0, 0)), Numpad7: () => viewFrom(new THREE.Vector3(0, back, back * .0001)),
       Numpad4: () => orbit(-st, 0), Numpad6: () => orbit(st, 0), Numpad8: () => orbit(0, -st), Numpad2: () => orbit(0, st),
       NumpadDecimal: () => { const h = mouseAt && cast(mouseAt); if (h) { controls.target.copy(h.key ? h.pos : h.point); controls.update(); } },
       Home: frameAll })[e.code]?.(); // по code: при выключенном NumLock Numpad7 приходит как key=Home
    e.preventDefault(); return;
  }
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyY') { e.preventDefault(); redo(); }
  else if (/^[0-9]$/.test(e.key) && $('tools').children[(+e.key + 9) % 10]) ($('tools').children[(+e.key + 9) % 10] as HTMLElement).click();
  else if (e.key === 'Escape') { menu.hidden = true; $('proj').hidden = true; if (!inv.hidden) closeInv(); }
  else if (e.key === 'e' || e.key === 'у') inv.hidden ? openInv() : closeInv();
});
