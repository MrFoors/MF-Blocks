// Порталы Незера и Края у игрока: постоял в нём — переход в другое измерение (Entity.handlePortal, PortalProcessor). Открыт один мир из двух; правила рамки и выхода — core/world/portal.ts
import * as mc from '../core/assets/mc.ts';
import { gateAt, out, within, type Axis, type Gate } from '../core/world/portal.ts';
import type { Walker } from '../core/player/physics.ts';
import type { Live } from '../server/protocol.ts';
import { ckXZ } from '../core/world/world.ts';
import { coreHooks, liveDump, sendArrive, sendDepart, sendRift, sendGate, sendPause, sendSentOff, sendPlayer, world } from '../editor/edit.ts';
import { rule } from '../render/gfx.ts';
import { around } from '../render/chunks.ts';
import { cam, grid, shadowFloor } from '../render/scene.ts';
import { landDrawn, viewReady } from './appear.ts';
import { loadStep, openLoading } from './loading.ts';
import { flushWorld, leaveDim, loadWorld } from './save.ts';
import { sound } from './sound.ts';
import { DIM, SOLO, dimKey, soloKey, store, type Dim } from './state.ts';
import { $, t } from './text.ts';
import { credits } from './credits.ts';
import { lookHome, seekRift, spawnAt } from './tiles.ts';
import { homeAt } from './bed.ts';
import { dimUrl } from './worlds.ts';
import { dGet, dPut } from './ui/projects.ts';
import { feat, featLeave, featTrip } from './feats.ts';
import { me } from './item/item.ts';
import { boxesAt, leave, remount, respawn } from './walk.ts';
import type { Guest } from '../server/passage.ts';

/** идёт переход: игрок стоит, клавиши не действуют */ export const trip = { on: false, /** идут титры */ roll: false, /** сила портала 0…1: пелена и качка (darkness.ts) */ haze: 0 };
/** сколько тиков в портале; пауза после перехода, пока не вышел; клетка, где вошёл */ let time = 0, rest = 10, cell: [number, number, number] = [0, 0, 0];
const veil = document.createElement('div'); veil.id = 'gateOv'; veil.hidden = true; $('walkUI').prepend(veil);

/** клетка портала, которой касается игрок: вся клетка, а не тонкое полотно — как у всех сущностей (сцена nether-go) */
function touched(w: Walker, end: false | 'pit' | 'rift' = false): [number, number, number] | null {
  const X = w.x + .5, Y = w.y + .5, Z = w.z + .5; for (let y = Math.floor(Y); y <= Math.floor(Y + w.height()); y++) for (let x = Math.floor(X - .3); x <= Math.floor(X + .3); x++) for (let z = Math.floor(Z - .3); z <= Math.floor(Z + .3); z++) {
    if (end === 'rift' ? world.at(x, y, z) === 'minecraft:end_gateway' : end ? world.at(x, y, z) === 'minecraft:end_portal' && Y < y + .75 && Y + w.height() > y + .375 : world.at(x, y, z)?.startsWith('minecraft:nether_portal')) return [x, y, z]; } return null;
}
/** тик игрока: true — пора идти */
export function gateTick(w: Walker) {
  if (trip.on) return; if (w.ghost) { time = 0; rest = Math.min(rest, 1); trip.haze = 0; veil.hidden = true; return; } /* сквозь блоки — порталы не действуют (Entity.isAffectedByBlocks), только по нажатию */ const at = touched(w), pit = touched(w, 'pit'), was = trip.haze; trip.haze = Math.max(0, Math.min(1, trip.haze + (at && !rest ? .0125 : -.05))); if (trip.haze && !was) { paint(); sound('block.portal.trigger', .25, Math.random() * .4 + .8); } if (trip.haze || was) { veil.hidden = !trip.haze; veil.style.opacity = String(trip.haze < 1 ? trip.haze ** 4 * .8 + .2 : 1); }
  if (rest) { if (at || pit) rest = 10; else rest--; return; } // getDimensionChangingDelay: у игрока 10 тиков, и они не идут, пока он в портале
  if (hush1) hush1--; else if (SOLO && DIM === 'the_end' && !me.riding() && !w.life?.dead) { const at = touched(w, 'rift'); if (at) { feat('enter_block', { name: 'end_gateway' }); hush1 = 10; sendRift(at); } }
  if (pit && SOLO && world.endless && !me.riding() && !w.life?.dead) return void fall(w);
  if (!at) { time = Math.max(0, time - 4); return; } if (!time) cell = at;
  if (!SOLO || !world.endless || me.riding() || w.life?.dead || DIM === 'overworld' && !rule('allow_entering_nether_using_portals')) return;
  if (time++ >= +rule(w.life ? 'players_nether_portal_default_delay' : 'players_nether_portal_creative_delay')) { time = 0; void cross(w, cell); }
}
/** тиков до следующего вопроса ядру о вратах: закрыты ли они, знает оно */ let hush1 = 0;
/** врата Края: далеко, земли там ещё нет — под экраном загрузки */ let landed: ((e: { p: number[], dmg?: number }) => void) | null = null;
coreHooks.rift = async e => {
  if (e.ask) return sendRift(e.ask, await seekRift(e.ask).catch(err => { mc.noteErr(err); return null; })); const w = me.w; if (!w) return; if (e.pos) { if (landed) landed({ p: e.pos, dmg: e.dmg }); else coreHooks.teleport?.(e.pos, e.dmg); return; }
  if (!e.to || trip.on) return; trip.on = true; openLoading(); const put = (p: number[]) => { w.place(p[0] - .5, p[1] - .5, p[2] - .5); w.vx = w.vy = w.vz = 0; w.fallDist = 0; cam.position.set(w.x, w.y + w.eye, w.z); }; put(e.to);
  const pos = await new Promise<{ p: number[], dmg?: number }>(ok => { landed = ok; }); landed = null; put(pos.p); rest = 10;
  for (let i = 0; i < 300 && around(w.x, w.z) < 9; i++) { loadStep('draw', around(w.x, w.z) / 9); await new Promise(f => setTimeout(f, 50)); } await viewReady(); $('load').hidden = true; trip.on = false; if (pos.dmg) { sound('entity.player.teleport'); w.life?.hurt('fall', pos.dmg); }
};
/** наблюдатель нажал на портал (ServerPlayerGameMode.useItemOn): сразу, без ожидания. false — вести некуда */
export function clickGate(w: Walker, at: [number, number, number], s: string): boolean {
  if (trip.on || !SOLO || !world.endless) return false; if (s === 'minecraft:end_gateway') { if (DIM !== 'the_end') return false; sendRift(at); return true; } if (s.startsWith('minecraft:end_portal')) { void fall(w); return true; }
  if (DIM === 'the_end' || DIM === 'overworld' && !rule('allow_entering_nether_using_portals')) return false; void cross(w, at); return true;
}
/** портал на весь экран (Hud.extractPortalOverlay): картинка блока, кадры — как у него */
function paint() { if (!veil.style.backgroundImage) veil.style.backgroundImage = `url("${mc.texUrl('block/nether_portal')}")`; }

/** сохранённый портал другого измерения ближе всего к точке: его клетка. Сам он там не появляется — значит, он в записях правок; читаем только куски в пределах поиска */
async function known(to: Dim, at: number[], r: number): Promise<number[] | null> {
  let list: number[] = []; try { list = JSON.parse(localStorage.getItem(soloKey(dimKey('mfb-edits', to), SOLO!.id)) || '[]'); } catch { }
  let best: number[] | null = null, least = Infinity; for (const k of list) { const [cx, cz] = ckXZ(k); if (cx * 64 > at[0] + r || cx * 64 + 63 < at[0] - r || cz * 64 > at[2] + r || cz * 64 + 63 < at[2] - r) continue;
    const s = await dGet(dimUrl(SOLO!.id, to) + '/d/' + k); if (!s?.includes('nether_portal')) continue; const { p, c } = JSON.parse(s) as { p: string[], c: number[] }, mine = new Set(p.flatMap((s, i) => s.startsWith('minecraft:nether_portal') ? [i] : []));
    for (let i = 0; i < c.length; i += 2) if (mine.has(c[i + 1])) { const n = c[i] % 4096, q = [cx * 64 + (n & 63), Math.floor(c[i] / 4096) - 2048, cz * 64 + (n >> 6)], d = (q[0] - at[0]) ** 2 + (q[1] - at[1]) ** 2 + (q[2] - at[2]) ** 2; if (Math.abs(q[0] - at[0]) <= r && Math.abs(q[2] - at[2]) <= r && (d < least || d === least && q[1] < best![1])) { least = d; best = q; } } }
  return best;
}
/** что осталось сделать после выхода; лежит в записи: вкладку закрыли посреди перехода — доделаем при входе в мир */
type Due = { at: [number, number, number], gate?: [number, number, number], axis: Axis, rel: [number, number, number], /** через портал Края */ end?: boolean, /** верхом или за жемчугом */ kin?: boolean, carry?: Partial<Live> };
const due = (): Due | null => { try { return JSON.parse(store.get('mfb-gate') || 'null'); } catch { return null; } };

coreHooks.askGate = async (at, r) => sendGate((SOLO && await known(DIM, at, r) || undefined) as [number, number, number] | undefined);
/** вошёл верхом: конь или вагонетка уже уходят, игрок — с ними; или его жемчуг улетел в портал и ждёт хозяина */
coreHooks.carried = async e => { const w = me.w; if (!w || trip.on || w.life?.dead) return; if (e.pearl) me.alight(); if (e.to === 'the_end') return void fall(w); if (DIM === 'the_end') return void fall(w, e.at); await goThere(w, e.to, e.at, async () => ({ at: e.at, gate: (await known(e.to, e.at, e.to === 'the_nether' ? 16 : 128) ?? undefined) as Due['gate'], axis: e.axis, rel: e.rel })); sound('block.portal.travel', .25, Math.random() * .4 + .8); };
/** кто ушёл через портал, пока игрок был здесь, — в запись того мира; там подождут */
async function sendOff(to: Dim, l: Guest[]) {
  if (!l.length) return; const k = dimUrl(SOLO!.id, to) + '/q', was = JSON.parse(await dGet(k) || '[]') as Guest[], n = new Set(was.map(g => g.n)); if (await dPut(k, JSON.stringify([...was, ...l.filter(g => !n.has(g.n))]))) sendSentOff(l.map(g => g.n));
}

async function cross(w: Walker, at: [number, number, number]) {
  const to: Dim = DIM === 'the_nether' ? 'overworld' : 'the_nether', k = to === 'the_nether' ? 1 / 8 : 8, g = gateAt((x, y, z) => world.at(x, y, z), at), goal = [w.x + .5, w.y + .5, w.z + .5].map((v, i) => Math.floor(i === 1 ? v : v * k)) as [number, number, number];
  featLeave(to); await goThere(w, to, goal, async () => ({ at: goal, gate: (await known(to, goal, to === 'the_nether' ? 16 : 128) ?? undefined) as Due['gate'], axis: g?.axis ?? 'x', rel: g ? within(g, [w.x + .5, w.y + .5, w.z + .5], .6, w.height()) : [.5, 0, 0] }));
  sound('block.portal.travel', .25, Math.random() * .4 + .8);
}
/** портал Края (EndPortalBlock): без ожидания — на площадку; из Края — к своей кровати или к началу мира. Первый выход — титры (showEndCredits); kin — верхом или за жемчугом: не к себе, а туда, куда выйдут они */
async function fall(w: Walker, kin?: [number, number, number]) {
  const out = DIM === 'the_end', h = homeAt(), to: Dim = kin ? 'overworld' : out ? h.dim : 'the_end', s = spawnAt(), at = (kin ?? (out ? h.at ?? [s[0], (s[2] ?? 100) + .5, s[1]] : [100, 49, 0])) as [number, number, number]; if (to === DIM) { rest = 10; return void respawn(); }
  if (out && !kin && !store.get('mfb-credits')) { store.set('mfb-credits', '1'); trip.on = trip.roll = true; sendPause(true); try { await credits(); } finally { trip.on = trip.roll = false; } }
  await goThere(w, to, at, async () => ({ at, axis: 'x', rel: [.5, 0, 0], end: true, kin: !!kin })); sound('block.portal.travel', .25, Math.random() * .4 + .8);
}
/** открыть другое измерение у точки (координаты игры); due — ещё и найти там портал. Возродиться дома — без портала */
export async function goThere(w: Walker, to: Dim, at: number[], plan?: () => Promise<Due>) {
  if (trip.on) return; trip.on = true; time = 0; veil.hidden = true; // качка проходит уже на той стороне, как в игре
  try {
    const left = DIM; openLoading(); if (plan) sendDepart(to, at.map(Math.floor) as [number, number, number]); sendPlayer(null); sendPause(true); const { day, skies, hunt, rest: awake, trader, gone } = await liveDump(); await sendOff(to, (gone ?? []).filter(g => g.to === to)); const carry = { day, skies, hunt, rest: awake, trader }, task = (await flushWorld(), plan ? { ...await plan(), carry } : null), p = task?.gate ?? at;
    leaveDim(to); store.set('mfb-gate', task ? JSON.stringify(task) : ''); w.place(p[0], p[1] - .5, p[2]); w.vx = w.vy = w.vz = 0; w.fallDist = 0; store.set('mfb-pos', JSON.stringify([w.x, w.y, w.z, w.yaw, w.pitch, w.flying])); // одним махом: закрыли вкладку — откроется уже здесь
    sendPause(false); await loadWorld(done => loadStep('land', done), carry); w.min = world.min; shadowFloor.position.y = world.min - .5; grid.position.y = world.min - .499; lookHome();
    await arrive(w); await landDrawn(k => loadStep('draw', k)); await viewReady(); $('load').hidden = true; featTrip(left);
  } catch (e) { mc.noteErr(e); console.error(e); $('loadT').textContent = t('fail') + ' [' + ((e as Error)?.message || e) + ']'; const b = $('retry'); b.hidden = false; b.onclick = () => { leave.ok = true; location.reload(); }; return; } // мир записан, место — тоже: после перезагрузки продолжится отсюда
  trip.on = false;
}
/** задевает блок */ const stuck = (w: Walker) => { for (let x = Math.round(w.x - .3); x <= Math.round(w.x + .3); x++) for (let z = Math.round(w.z - .3); z <= Math.round(w.z + .3); z++) for (let y = Math.round(w.y); y <= Math.round(w.y + w.height()); y++) if (boxesAt(x, y, z)?.some(b => b[0] < w.x + .3 && b[3] > w.x - .3 && b[1] < w.y + w.height() && b[4] > w.y && b[2] < w.z + .3 && b[5] > w.z - .3)) return true; return false; };
/** встать в портал, куда вёл переход; зовут и при входе в мир */
export async function arrive(w: Walker) {
  const d = due(); if (!d) return; rest = 10; const [g, steed] = await new Promise<[Gate | null, number | undefined]>(ok => { coreHooks.arrived = (g, s) => ok([g, s]); sendArrive(d.at, d.axis, d.gate, d.end); });
  const ride = async () => { if (steed !== undefined) for (let i = 0; i < 60 && !remount(steed); i++) await new Promise(f => setTimeout(f, 50)); }; // появится на экране со следующим тиком ядра
  if (!g) { if (DIM === 'the_end') { w.place(100, 48.5, 0); w.yaw = 90; w.pitch = 0; await ride(); } else if (d.kin) { w.place(d.at[0], world.top(d.at[0], d.at[2]) + .5, d.at[2]); await ride(); } else await respawn(); return put(w); }
  const to = out(g, d.axis, d.rel, .6, w.height());
  w.place(to.at[0] - .5, to.at[1] - .5, to.at[2] - .5); if (stuck(w)) w.place(...(out(g, d.axis, [d.rel[0], d.rel[1], 0], .6, w.height()).at.map(v => v - .5) as [number, number, number])); // ponytail: упёрся в соседний блок — на середину портала, а не поиск свободного места (findFreePosition)
  w.yaw += to.turn; await ride(); put(w);
}
/** переход закончен: место — в запись */
function put(w: Walker) {
  store.set('mfb-gate', ''); store.set('mfb-pos', JSON.stringify([w.x, w.y, w.z, w.yaw, w.pitch, w.flying]));
}
