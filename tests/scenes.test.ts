// Проверка: npm test — сцены (Э4, docs/core-plan.md): каждая сцена tests/scenes/<имя>.json записана самой игрой
// (MF-GameDump, ScenesDump.java → data/game/<версия>/scenes/<имя>.json); здесь ядро прогоняет ту же сцену и сравнивает тик в тик.
// Пока ядро не переехало на Level целиком, сцены расходятся — сколько тиков расходится, записано в tests/scenes/baseline.json:
// больше — провал (стало хуже), меньше — тест просит обновить baseline (стало лучше). MF_SCENES=подробно — первые расхождения.
// Обновить baseline: MF_SCENES_BASELINE=1 npm test.
import { skyOf } from '../src/core/world/skies.ts';
import { OMINOUS, RAIDER, Raid, crown } from '../src/core/entity/raid.ts';
import { scrub } from '../src/core/entity/lightning.ts';
import { GameRandom } from '../src/core/random.ts';
import { isConduit, seaKey } from '../src/core/world/block/entity/conduit.ts';
import { fair, isLamp, lampKey } from '../src/core/world/block/entity/beacon.ts';
import { beOf } from '../src/formats/nbt.ts';
import { beside, isAnchor, sideOf, standUp } from '../src/core/world/bed.ts';
import { faceOf, press, signKey } from '../src/core/world/sign.ts';
import { setPhase } from '../src/core/entity/monster/enderDragon.ts';
import { fight, gem, leave, smite } from './dragon-replay.ts';
import { nature } from '../src/core/entity/animal/panda.ts';
import { memOf } from '../src/core/entity/animal/bee.ts';
import { bagLog, tradeAct, tradeClock, tradeLog, tradeWant } from './trade-replay.ts';
import { attackDamage } from '../src/core/player/weapons.ts';
import { test } from 'node:test';
import { DIR, place, stackOnto, yields } from '../src/core/world/blocks.ts';
import { fit } from '../src/core/world/placing.ts';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { box } from '../src/core/entity/base.ts';
import { setSize } from '../src/core/entity/monster/cubemob.ts';
import { Core } from '../src/server/core.ts';
import { World } from '../src/core/world/world.ts';
import { ticks as growTicks } from '../src/core/world/grow.ts';
import { mcos, msin } from '../src/core/mth.ts';
import { surface } from '../src/core/entity/vehicle/boat.ts';
import { chorus } from '../src/core/player/chorus.ts';
import { dip } from '../src/core/player/dip.ts';
import { survives } from '../src/core/world/support.ts';
import { bothHalves, setBlocks, toolUse, use } from '../src/core/world/blocks.ts';
import { makeEnv } from '../src/server/env.ts';
import { load } from '../tools/gamedata.ts';
import { itemsKey, slotsOf, type Container } from '../src/core/world/containers.ts';
import { touch } from '../src/core/world/touch.ts';

const root = new URL('..', import.meta.url).pathname, dir = root + 'tests/scenes/', rec = root + 'data/game/26.3/scenes/';
// свойства блоков — из данных игры (как в браузере из файлов игры)
const g = load(root), defs: Record<string, Record<string, string>> = {}, B: Record<string, { props: Record<string, string[]>, def: Record<string, string> }> = {};
for (const b of g.blocks) {
  const n = b.name.replace('minecraft:', ''), def: Record<string, string> = {};
  for (const kv of (g.states.props[b.default] || '').split(',').filter(Boolean)) { const [k, v] = kv.split('='); def[k] = v; }
  defs[n] = def; B[n] = { props: b.props || {}, def };
}
setBlocks(B, Object.keys(B), 4790);
/** состояние как его пишет игра: minecraft:имя[свойства по алфавиту], недостающие — по умолчанию; воздух — '' */
function norm(s: string | null | undefined) {
  if (!s) return '';
  const m = /^(?:minecraft:)?([^\[]+)(?:\[(.*)\])?$/.exec(s)!; const n = m[1]; if (n === 'air' || n === 'cave_air' || n === 'void_air') return '';
  const p: Record<string, string> = { ...(defs[n] || {}) };
  for (const kv of (m[2] || '').split(',').filter(Boolean)) { const [k, v] = kv.split('='); p[k] = v; }
  const ks = Object.keys(p).sort(); return 'minecraft:' + n + (ks.length ? '[' + ks.map(k => k + '=' + p[k]).join(',') + ']' : '');
}
type Scene = { ticks: number, area: number[], setup?: (number | string)[][], actions?: (number | string)[][], randomTickSpeed?: number, drops?: boolean };
type Rec = { start: [number, number, number, string][], ticks: [number, number, number, string][][], ticking: boolean,
  startItems?: [number, number, number, string][], items?: [number, number, number, string][][],
  /** сущности: появились за тик и все после тика — [номер, тип, x, y, z, vx, vy, vz, что] */
  spawns?: any[][][], ents?: any[][][] };
/** SNBT команды data (как в сценах: {Items:[{Slot:0b,id:"minecraft:stone",count:64}]}) → объект */
const snbt = (s: string) => JSON.parse(s.replace(/\[[IBL];/g, '[').replace(/"(?:[^"\\]|\\.)*"|(-?\d+(?:\.\d+)?)[bBsSlLfFdD]\b|([A-Za-z_][\w.]*)(?=\s*:)/g, (m, num, key) => num ?? (key ? `"${key}"` : m)));

/** paste — постройка ставится вставкой (как Litematica, без обновлений), а не загрузкой мира: машина из схемы должна вести себя так же */
function runCore(sc: Scene, paste = false, rec?: Rec) {
  let seed = 1; const env = makeEnv(() => undefined, () => [], () => new Map()); // своё случайное (чего нет в записи игры) — одно и то же в каждом прогоне: загрузка и вставка сравнимы
  env.random = () => { let t = seed = seed + 0x6d2b79f5 | 0; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; // mulberry32
  // «жертва» вместо игрока: удары по ней (сообщения hit) сверяются с тем, что игра прислала жителю (hurtServer, knockback, pushFromExplosion); неуязвимость считается как у игрока (life.ts)
  const skies: any[][] = []; let watch = false; const auras: any[] = []; /* маяк */ let vic: { box: number[], yaw: number, shield: number } | null = null, cd = 0, last = 0, now = 0; const hits: string[] = [], n6 = (v: number) => (Math.round(v * 1e6) / 1e6 || 0).toFixed(6);
  const rests: any[] = []; let home: string | undefined; // сон
  const keys: number[][] = []; let sign: number[] | null = null; // ключ хранилища, знак испытаний
  const core = new Core(env, m => { if (m.t === 'sleep') { if (m.what === 'say') rests.push([tickNo, m.key]); else if (m.what === 'home') { home = m.k; rests.push([tickNo, 'block.minecraft.set_spawn']); } else if (m.what === 'lie') rests.push([tickNo, 'lie', ...m.pos]); else if (m.what === 'up' && m.pos) rests.push([tickNo, 'up', ...m.pos, m.yaw]); } if (m.t === 'effect' && m.id === 'trial_omen') sign = [m.ticks, m.amp ?? 0]; if (m.t === 'effect' && m.soft) auras.push([tickNo, 'fx', m.id, m.ticks, m.amp ?? 0]); if (m.t !== 'hit' || !vic) return; const full = cd <= 10, ok = !m.blocked && (full || m.dmg > last);
    if (ok && full && m.dir) hits.push(`${now} knock ${n6(-m.dir[0])} ${n6(-m.dir[1])}`);
    hits.push(`${now} ${m.src} ${n6(m.blocked ? 0 : m.dmg)} ${ok ? 1 : 0}`); if (ok || full) last = m.blocked ? 0 : m.dmg; if (full) cd = 20;
    if (m.push) hits.push(`${now} push ${m.push.map(n6).join(' ')}`); });
  const w = new World(), deep = (sc as any).deep as number | undefined; if (deep !== undefined) { w.min = deep; w.max = deep + 255; } // сцена у дна мира: ниже — бездна
  const bes: [string, unknown][] = []; // данные блок-сущностей в начале (5-й элемент — SNBT, как data merge в записывателе)
  for (const t of sc.setup || []) {
    const put = (k: string, s: string) => { if (s) w.set(k, s); else w.delete(k); }; // воздух в начальном мире — тоже (дырка в полу)
    if (t.length === 4 || t.length === 5) { put(`${t[0]},${t[1]},${t[2]}`, norm(t[3] as string)); if (t.length === 5) bes.push([`${t[0]},${t[1]},${t[2]}`, /spawner$/.test(t[3] as string) ? beOf({ id: 'minecraft:mob_spawner', ...snbt(t[4] as string) }) : snbt(t[4] as string)]); continue; }
    const [x0, y0, z0, x1, y1, z1] = t as number[], s = norm(t[6] as string);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) put(`${x},${y},${z}`, s);
  }
  if (paste) { core.handle({ t: 'load', deep: deep !== undefined, world: Object.assign(new World(), { min: w.min, max: w.max }).dump(), dim: (sc as any).dim } as any); core.stop(); const cells: [string, string | null][] = []; for (const k of w.keys()) cells.push([k, w.get(k)!]);
    for (const [k, v] of bes) cells.push(['b:' + k, JSON.stringify(v)]); core.handle({ t: 'edit', cells, quiet: true }); }
  else core.handle({ t: 'load', deep: deep !== undefined, world: w.dump(), bes, dim: (sc as any).dim } as any);
  (core as any).passage.on = true; // портал Незера уводит, как в одиночном мире
  core.handle({ t: 'rules', rules: { ...core.rules, grow: sc.randomTickSpeed ?? 0, drops: !!sc.drops } }); core.stop();
  { const ord = [...new Set((sc.setup || []).filter(t => t.length === 4 || t.length === 5).map(t => `${t[0]},${t[1]},${t[2]}`))].filter(k => core.hop.has(k)); // блок-сущности тикают в порядке постановки (у игры — как добавлены в мир)
    if (ord.length) core.hop.load(ord.map(k => [k, core.world.get(k)!])); }
  for (const k of w.keys()) if (/frosted_ice/.test(w.get(k)!)) core.red.schedule(k, 1000); // onPlace: тик уже назначен, второй раз не ставится
  let hero = false, hold = '', at: any[] = []; const stand = (a: any[]) => { at = a; const [x, y, z] = [+a[2], +a[3], +a[4]]; core.handle({ t: 'player', box: hero ? [x - .3, y, z - .3, x + .3, y + 1.8, z + .3] : null, guard: { inv: !(sc as any).time, diff: (sc as any).hard ? 3 : 2, eye: 1.62, hold: [hold], look: [+(a[5] ?? 0), +(a[6] ?? 0)] } }); };
  const [ax, ay, az, bx, by, bz] = sc.area, snap = () => { const m = new Map<string, string>(); for (let x = ax; x <= bx; x++) for (let y = ay; y <= by; y++) for (let z = az; z <= bz; z++) { const k = `${x},${y},${z}`; m.set(k, norm(core.red.viewAt(k) ?? core.world.get(k))); } return m; }; // едущий от поршня блок — как его видит логика (moving_piston), картинка уже показывает его на месте
  const items = () => { const m = new Map<string, string>(); for (let x = ax; x <= bx; x++) for (let y = ay; y <= by; y++) for (let z = az; z <= bz; z++) { const k = `${x},${y},${z}`; if (slotsOf(core.world.get(k)) || /campfire\[/.test(core.world.get(k) ?? '')) { const b = core.bes.get(k) as any; m.set(k, itemsKey(b?.item && /decorated_pot/.test(core.world.get(k)!) ? { Items: [{ Slot: 0, ...b.item }] } as any : b)); } else if (isConduit(core.world.get(k))) m.set(k, seaKey(core.hop.entry(k)?.own as any)); else if (isLamp(core.world.get(k))) m.set(k, lampKey(core.hop.entry(k)?.own as any, core.bes.get(k) as any)); } return m; };
  // предметы на земле: скорость при появлении в игре случайная — ядро берёт её (и номер) из записи по порядку
  { const env = core.mobs.env, toss = env.toss; env.toss = (id, ...a) => toss(/^(torchflower_seeds|pitcher_pod)$/.test(String(id)) ? String((core.items.replay as any)?.[0]?.[8] ?? id).split(':')[0] : id, ...a); } // что выкопал нюхач — из записи
  if (rec?.spawns) core.items.replay = rec.spawns.flat().filter(s => s[1] === 'item' && s[8] !== 'air:0') as any;
  core.barter = () => { const [id, n] = String((core.items.replay as any)?.[0]?.[8] ?? 'gravel:1').split(':'); return [{ id: 'minecraft:' + id, count: +n }]; }; // что отдал пиглин — из записи
  if (rec?.spawns) core.tnt.replay = rec.spawns.flat().filter(s => s[1] === 'tnt') as any;
  if (rec?.spawns) { core.xp.replay = rec.spawns.flat().filter(s => s[1] === 'firework_rocket' || s[1] === 'experience_bottle' || s[1] === 'snowball' || s[1] === 'small_fireball' || s[1] === 'fireball' || s[1] === 'dragon_fireball' || s[1] === 'area_effect_cloud' || s[1] === 'wither_skull' || s[1] === 'llama_spit' || s[1] === 'splash_potion' || s[1] === 'lingering_potion' || s[1] === 'evoker_fangs' || s[1] === 'shulker_bullet' || /wind_charge$/.test(s[1] as string) || s[1] === 'egg' || s[1] === 'eye_of_ender' || s[1] === 'ender_pearl' || s[1] === 'arrow' || s[1] === 'spectral_arrow' || s[1] === 'trident' || s[1] === 'fishing_bobber') as any; core.xp.orbs = rec.spawns.map(t => t.filter(s => String(s[1]).startsWith('experience_orb'))) as any; } // опыт: разброс пузырька и шаров — из записи
  if (rec?.spawns && sc.actions?.some(a => a[1] === 'rod')) core.xp.caught = rec.spawns.flat().filter(s => s[1] === 'item').map(s => { const [id, n] = String(s[8]).split(':'); return { id: 'minecraft:' + id, count: +n }; });
  if (rec?.spawns) core.carts.replay = rec.spawns.flat().filter(s => /minecart$/.test(s[1] as string)) as any; // вагонетки — номер из записи // TNT: толчок при поджоге и короткий фитиль — случайные
  { const own = (core as any).hero.bind(core); (core as any).hero = () => { const h = own(), p = h && core.sim.find((q: any) => /^(pig|strider)$/.test(q.type) && q.rider); return p ? { ...h, x: p.x, y: p.y + Math.fround((p as any).type === 'pig' ? .86875 : 1.7) - .6, z: p.z } : h; }; } // верхом игрок там, где свинья или страйдер
  for (const a of (sc.actions ?? []) as any[]) if (a[1] === 'beast' && a[9] && /:(cow|pig|chicken)$/.test(a[2])) a.look = a.splice(9); // вид скота и через сколько яйцо — не размер, как у слизня
  if (rec) core.xp.luck = BigInt((sc as any).egg ?? 0); // цыплёнок из яйца
  if ((sc as any).clock) core.level.time = (rec as any)?.clock ?? 0; // время мира — как в игре: сплетни и голем считают от него
  if ((rec as any)?.world) (core as any).wildSeed = BigInt((rec as any).world); // гейзер считает от числа мира
  { const g = core.hop.env.geyser!, l = g.living; g.living = b => l(b).map(o => ({ ...o, sick: () => { auras.push([tickNo, 'sick', o.who]); o.sick(); } })); }
  { const q = core.hop.env.sculk!, snd = q.sound; q.sound = (x, y, z, ev, ...a) => { const n = ['nearby_close', 'nearby_closer', 'nearby_closest', 'listening_angry'].indexOf(ev.replace('entity.warden.', '')); if (n >= 0) auras.push([tickNo, 'reply', n + 1]); snd(x, y, z, ev, ...a); }; q.dark = () => { auras.push([tickNo, 'dark']); }; } // крикун
  { const lamp = core.hop.env.lamp!, snd = lamp.sound; lamp.sound = (x, y, z, ev) => { auras.push([tickNo, 'snd', 'block.beacon.' + ev]); snd(x, y, z, ev); }; }
  core.day.t = 10; core.mobs.ghost = true; core.mobs.watched = !!(sc as any).watch; if ((sc as any).time) { core.day.t = (sc as any).time; core.day.run = false; core.rules.dragon = true; (core as any).hitsPlayer = () => []; } if ((rec as any)?.tapes) core.mobs.counts = (rec as any).tapes.flat().filter((t: any[]) => t[0] === 'loot' && t[4].length).map((t: any[]) => t[4][0][1]); // стрижка: сколько шерсти
  if (rec?.spawns) core.mobs.replay = rec.spawns.flat().filter(s => String(s[8]).split(':').length === 5) as any; // мобы: номер — из записи, случайное — от зерна сцены
  if (rec?.spawns && (sc as any).time) { const got = rec.spawns.flat().filter(s => s[1] === 'item').map(s => String(s[8]).split(':')), env = core.mobs.env, drop = env.drop; env.drop = (e, dy, id, n) => { const i = got.findIndex(g => g[0] === id); if (i < 0 && (sc as any).loot) return {} as any; return drop(e, dy, id, i < 0 ? n : +got.splice(i, 1)[0][1]); }; } // добыча: сколько выпало — случайное из записи
  if ((rec as any)?.booms) core.tnt.booms = (rec as any).booms.flat();
  if ((rec as any)?.tapes) core.grow.tapes = (rec as any).tapes.flatMap((l: any[], i: number) => sc.actions?.some(a => a[0] === i + 1 && a[1] === 'useon') ? l.filter((t, j) => l.findIndex(q => q.slice(0, 4).join() === t.slice(0, 4).join()) === j) : l); /* нажал предметом — игра потом ещё раз заводит случайное (чары предмета): лишние ленты */ // ленты случайного (костная мука…) — из записи
  if ((rec as any)?.rands) core.items.rands = (rec as any).rands.flat(); // застрявший в блоке предмет выталкивается со случайной скоростью — из записи // взрывы: сила лучей и порядок блоков — из записи
  // запись игры видит сущности только в рамке сцены + 12 (AABB.of(wide).inflate(4), wide — рамка ± 8) — у ядра так же
  const [ax0, ay0, az0, ax1, ay1, az1] = sc.area, inArea = (e: any) => { const b = box(e), f = ((sc as any).far ?? 4) + 8; return b[0] < ax1 + f + 1 && b[3] > ax0 - f && b[1] < ay1 + f + 1 && b[4] > ay0 - f && b[2] < az1 + f + 1 && b[5] > az0 - f; };
  const ents = () => { const m = new Map<string, string>(); for (const e of core.sim) if (!inArea(e)) continue; else if (e.kind === 'item') m.set('предмет ' + e.id, ent(e.x, e.y, e.z, (e as any).item.id.replace('minecraft:', '') + ':' + (e as any).item.count));
    for (const e of core.sim) if (e.kind === 'tnt' && inArea(e)) m.set('TNT ' + e.id, ent(e.x, e.y, e.z, String((e as any).fuse)));
    for (const e of core.sim) if (e.kind === 'minecart' && inArea(e)) m.set('вагонетка ' + e.id, ent(e.x, e.y, e.z, [(e as any).type, ...((e as any).cont?.Items ?? []).filter((i: any) => i.count > 0).map((i: any) => `${i.Slot}=${i.id.replace('minecraft:', '')}:${i.count}`)].join(' ')));
    for (const e of core.sim) if ((e.kind === 'bottle' || e.kind === 'xp' || e.kind === 'arrow' || e.kind === 'hook') && inArea(e)) m.set((e.kind === 'xp' ? 'опыт ' : 'бросок ') + e.id, ent(e.x, e.y, e.z, e.kind === 'xp' ? (e as any).value + ':' + (e as any).count : ''));
    for (const e of core.sim as any[]) if (e.kind === 'mob' && inArea(e)) m.set('моб ' + e.id, ent(e.x, e.y, e.z, e.type + ' ' + turns([/_(boat|raft)$/.test(e.type) ? e.harm ?? 0 : Math.max(0, e.hp), e.rot, e.yaw, e.head, e.pitch])));
    let i = 0; for (const e of [...core.sim].filter(e => e.kind === 'falling' && inArea(e)).sort((p, q) => p.x - q.x || p.z - q.z || p.y - q.y)) m.set('падает ' + i++, ent(e.x, e.y, e.z, (e as any).state.replace('minecraft:', ''))); return m; };
  const out = [snap()], its = [items()], es = [ents()], trades: any[] = [], dealt = new Map<number, string>(), signs: any[] = [], boards: [number, string, string][] = [], bags: any[] = [], bagged = new Map<number, string>();
  // MF_TRACE=номер тика записи: журнал ядра (тики, планирование, события поршней) рядом с журналом игры
  const tr = +(process.env.MF_TRACE || -1), mine: (string | number)[][] = []; if (tr >= 0 && !paste) core.red.trace = core.level.ftrace = e => { if (core.level.time <= tr + 1) mine.push([core.level.time - 1, ...e]); };
  let tickNo = 0; if ((sc as any).loot && rec?.spawns) { const M = core.mobs as any; M.loot = (e: any) => { // добыча — вся из записи: сколько выпало, случайно
    for (const s of (rec.spawns as any[][])[tickNo - 1] ?? []) if (s[1] === 'item' && !/^(pointed_dripstone|anvil):/.test(s[8]) && Math.hypot(s[2] - e.x, s[4] - e.z) < 1.5) { const [id, n] = String(s[8]).split(':'); M.env.drop(e, 0, id, +n); }
    if (e.type === 'sulfur_cube' && e.grip) { M.brain(e).rnd.float(); e.grip = undefined; } // шанс выпасть у блока внутри — dies
    if (!e.eaten && core.level.time - (e.byPlayer ?? -1e9) < 100) M.env.xp(e, M.kind(e).xp === 'animal' ? 1 + M.brain(e).rnd.int(3) : typeof M.kind(e).xp === 'function' ? M.kind(e).xp(e, M.brain(e)) : M.kind(e).xp); }; }
  for (let t = 1; t <= sc.ticks; t++) { tickNo = t;
    for (const a of sc.actions || []) {
      if (a[0] !== t) continue;
      if (a[1] === 'setblock') { const s = norm((a[5] as string).replace(/ destroy$/, '')); /* destroy — сломать, как рукой: /setblock без него крикуну не сообщает */ core.red.handy = false; core.handle({ t: 'edit', cells: [[`${a[2]},${a[3]},${a[4]}`, s || null]] }); core.red.handy = true; }
      else if (a[1] === 'fill') { const [x0, y0, z0, x1, y1, z1] = a.slice(2, 8) as number[], s = norm(a[8] as string), cells: [string, string | null][] = [];
        for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) cells.push([`${x},${y},${z}`, s || null]);
        core.handle({ t: 'edit', cells }); }
      else if (a[1] === 'data') { const k = `${a[2]},${a[3]},${a[4]}`, was = core.bes.get(k), v = { ...(was as object || {}), ...snbt(a[5] as string) }; // data merge block
        if (JSON.stringify(v) === JSON.stringify(was)) continue; // «ничего не изменилось» — игра не трогает блок-сущность (и компараторы не узнают)
        core.handle({ t: 'apply', changes: [['b:' + k, was ? JSON.stringify(was) : null, JSON.stringify(v)]] }); }
      else if (a[1] === 'prime') { if (core.world.get(`${a[2]},${a[3]},${a[4]}`)) core.prime(`${a[2]},${a[3]},${a[4]}`); else core.tnt.prime(+a[2], +a[3], +a[4]); } // поджечь TNT (как огнивом)
      else if (a[1] === 'place') { // игрок поставил предмет (клиент ставит блок предмета): тот же блок в клетке — стопкой (свечи, огурцы, снег…), занято — ничего
        const k = `${a[2]},${a[3]},${a[4]}`, item = String(a[5]).replace(/^minecraft:/, ''), b = ({ string: 'tripwire' } as Record<string, string>)[item] ?? item, cur = core.world.get(k);
        const st = stackOnto(cur, b, false, '') ?? (cur ? null : norm('minecraft:' + b + (b === 'sea_pickle' ? '[waterlogged=false]' : '')));
        if (st) core.handle({ t: 'edit', cells: [[k, st]] }); }
      else if (a[1] === 'put' && a[6] === 'minecraft:honeycomb') { const k = `${a[2]},${a[3]},${a[4]}`, to = toolUse('honeycomb', core.world.get(k), undefined, String(a[5])); if (to) core.handle({ t: 'edit', cells: bothHalves((x, y, z) => core.world.at(x, y, z), +a[2], +a[3], +a[4], to) }); }
      else if (a[1] === 'put' && /_cushion$/.test(String(a[6]))) { const p = (a[9] as any as number[] | null) ?? [.5, 1, .5]; if (a[5] === 'up') core.handle({ t: 'cushion', pos: [+a[2] + .5, +a[3] + p[1], +a[4] + .5], yaw: +a[7], color: String(a[6]).slice(10, -8) }); }
      else if (a[1] === 'put') { // постановка по грани — как в редакторе (client/input.ts): куда, что и держится ли
        const [x, y, z] = [+a[2], +a[3], +a[4]], n = (DIR as any)[a[5] as string] as number[], item = String(a[6]).replace('minecraft:', ''), R = Math.PI / 180, yw = +a[7] * R, pt = +a[8] * R, look = [-Math.sin(yw) * Math.cos(pt), -Math.sin(pt), Math.cos(yw) * Math.cos(pt)], w = core.world;
        const inside = yields(w.get(`${x},${y},${z}`), item), b = inside ? [x, y, z] : [x + n[0], y + n[1], z + n[2]], p = (a[9] as any as number[] | null) ?? n.map(v => .5 + v / 2), near = (dx: number, dy: number, dz: number) => w.get(`${b[0] + dx},${b[1] + dy},${b[2] + dz}`);
        const list = fit(place(item, { normal: n, look, hitY: y + p[1] - b[1] }) as any, { normal: n, look, hit: [x + p[0] - b[0], z + p[2] - b[2]], inside, sneak: !!a[10] }, near, b[1]);
        if (list?.every(([dx, dy, dz]) => yields(near(dx, dy, dz), item))) core.handle({ t: 'edit', cells: list.map(([dx, dy, dz, s]) => [`${b[0] + dx},${b[1] + dy},${b[2] + dz}`, /^minecraft:water\[level=0/.test(near(dx, dy, dz) ?? '') ? s.replace('waterlogged=false', 'waterlogged=true') : s]) }); }
      else if (a[1] === 'ride') { const c = [+a[2], +a[3], +a[4]]; for (const e of core.sim) if (e.kind === 'minecart') (e as any).rider = undefined; // как «Прогулка»: ближайшая вагонетка
        const cart = core.sim.filter(e => e.kind === 'minecart' && !e.removed && Math.abs(e.x - c[0]) <= 2 && Math.abs(e.y - c[1]) <= 2 && Math.abs(e.z - c[2]) <= 2).sort((p, q) => ((p.x - c[0]) ** 2 + (p.z - c[2]) ** 2) - ((q.x - c[0]) ** 2 + (q.z - c[2]) ** 2))[0];
        if (cart) core.handle({ t: 'ride', id: cart.id, yaw: +a[5] }); }
      else if (a[1] === 'input') core.handle({ t: 'rideInput', fwd: +a[2], side: +a[3], yaw: +a[4] });
      else if (a[1] === 'whip') { const p = core.sim.find((q: any) => q.rider) as any; if (p) core.handle({ t: 'rideInput', ...p.rider, jump: 1 }); }
      else if (a[1] === 'dismount') core.handle({ t: 'dismount' });
      else if (a[1] === 'beast') { const e = core.mobs.spawn(String(a[2]).replace('minecraft:', ''), +a[3], +a[4], +a[5], +a[6])!; if (a[8]) core.mobs.setAge(e, +a[8]); if (e.type === 'trader_llama') e.keep = true; /* записыватель делает мобов постоянными */ if (a[9] !== undefined && e.type === 'ender_dragon') setPhase(core.mobs.brain(e), +a[9] as any); else if (Array.isArray(a[9]) && /^(vindicator|pillager|evoker|ravager|witch)$/.test(e.type)) { const to = a[9] as unknown as number[]; e.patrol = { on: true, ...(to.length ? { chief: true, to } : {}) }; } else if (a[9] && e.type === 'warden') e.mem = a[9] === 'emerge' ? { rise: 134 } : { dig: +a[9] }; else if (a[9] && e.type === 'bee') { const [nectar, hive, dry] = a[9] as unknown as [number, number[] | null, number?]; Object.assign(memOf(e), { nectar: !!nectar, hive: hive ?? undefined, dry: dry ?? 0 }); } else if (a[9] && e.type === 'iron_golem') e.made = true; else if (a[9] && e.type === 'goat') { const [jumpCd, ramCd, loud] = a[9] as unknown as number[]; e.mem = { jumpCd, ramCd }; if (loud) e.skin = 'screaming'; } else if (a[9] && e.type === 'panda') { e.skin = String(a[9]); if (nature(e) === 'weak') e.full = e.hp = 10; if (nature(e) === 'lazy') e.speed = Math.fround(.07); } else if (a[9] && (e.type === 'dolphin' || e.type === 'axolotl')) e.air = +a[9]; else if (a[9] && e.type === 'frog') e.mem = { jumpCd: +a[9] }; else if (a[9] && e.type.endsWith('nautilus')) e.mem = { foeCd: +a[9] }; else if (a[9] && e.type === 'tadpole') e.mem = { age: +a[9] }; else if (/^piglin/.test(e.type)) { e.carry = a[9] ? String(a[9]) : e.type === 'piglin' ? 'golden_sword' : 'golden_axe'; } else if (a[9] && e.type === 'drowned') e.carry = 'trident'; else if (a[9]) setSize(e, +a[9], core.mobs.kind(e), core.mobs.brain(e), +a[6]); core.mobs.brain(e).rnd.seed(BigInt(a[7])); tradeClock(e, (sc as any).clock ? 0 : (rec as any)?.clock); }
      else if (a[1] === 'gem') gem(core, a as number[]);
      else if (a[1] === 'fight') fight(core, a as number[], (rec as any)?.seed ?? '0');
      else if (a[1] === 'smite') smite(core, a as number[]);
      else if (tradeAct(core, a as any[])) { }
      else if (a[1] === 'tame' || a[1] === 'mount') { const d = (e: any) => (e.x - +a[2]) ** 2 + (e.y - +a[3]) ** 2 + (e.z - +a[4]) ** 2, e = core.sim.filter(e => e.kind === 'mob' && /^((skeleton_|zombie_)?horse|donkey|mule|strider|pig|(trader_)?llama)$/.test((e as any).type)).sort((p, q) => d(p) - d(q))[0] as any; if (e) { if (a[1] === 'tame') e.tame = true; else if (!core.sim.some((q: any) => q.kind === 'mob' && q.rider)) core.handle({ t: 'ride', id: e.id, yaw: 0 }); } }
      else if (a[1] === 'time') core.day.t = +a[2];
      else if (a[1] === 'untame') core.fading = true;
      else if (a[1] === 'forge') core.handle({ t: 'arrive', at: [+a[2], +a[3], +a[4]], axis: a[5] as 'x' | 'z' });
      else if (a[1] === 'bolt') { (core as any).rules.fire = !!(sc as any).blaze; /* без игрока рядом игра огонь не разводит */ core.bolt(+a[2], +a[3], +a[4], BigInt(a[5])); }
      else if (a[1] === 'scrub') { const r = new GameRandom(BigInt(a[5])); scrub(+a[2], +a[3], +a[4], r, { get: (x, y, z) => core.world.at(x, y, z), set: (x, y, z, s) => { core.level.setBlock(x, y, z, core.level.id(s), 3); } }); }
      else if (a[1] === 'slay') { const e = core.sim.find(e => e.kind === 'mob' && 'minecraft:' + (e as any).type === a[2]) as any, env = core.mobs.env, R = env.random, rolls = [...(a[3] as any ?? [])]; env.random = () => rolls.shift() ?? R(); core.mobs.hurt(e, 1000); env.random = R; }
      else if (a[1] === 'claim') for (const p of core.mobs.places.near(a.slice(2, 5).map(Number), 48, t => t !== 'hive')) while (p.free > 0) core.mobs.places.take(p.at); else if (a[1] === 'unclaim') for (const p of core.mobs.places.near(a.slice(2, 5).map(Number), 48, t => t !== 'hive', 'taken')) while (p.free < (p.type === 'meeting' ? 32 : 1)) core.mobs.places.release(p.at);
      else if (a[1] === 'ring') core.bells.ring(a.slice(2, 5).map(Number));
      else if (a[1] === 'raid') { core.raids.list.length = 0; const r = new Raid(core.raids, (core.raids as any).env, 777, a.slice(2, 5).map(Number)); r.omen = +a[5]; r.rnd.seed(BigInt(a[7])); if (+a[8]) { r.started = true; r.wave = +a[8]; r.cool = 0; } core.raids.list.push(r); }
      else if (a[1] === 'join') { const r = core.raids.list[0]; for (const e of core.sim as any[]) if (e.kind === 'mob' && RAIDER.test(e.type)) { r.join(e); if (e.patrol?.chief) { crown(e); r.leaders.set(r.wave, e); } } }
      else if (a[1] === 'jockey') { const of = (t: any) => core.sim.find(e => e.kind === 'mob' && 'minecraft:' + (e as any).type === t && (e as any).aboard === undefined && !(e as any).crew) as any, on = of(a[3]); if (on.type === 'chicken') on.jockey = true; core.mobs.mount(of(a[2]), on); }
      else if (a[1] === 'wear') { const d = (e: any) => (e.x - +a[2]) ** 2 + (e.y - +a[3]) ** 2 + (e.z - +a[4]) ** 2, e = core.sim.filter(e => e.kind === 'mob').sort((p, q) => d(p) - d(q))[0] as any, S = ['feet', 'legs', 'chest', 'head']; for (const [k, v] of Object.entries(a[5] as any as Record<string, string>)) { const [id, wear] = v.split('@'), it = { id, count: 1, ...(wear ? { components: { 'minecraft:damage': +wear } } : {}) }; if (k === 'mainhand') e.tool = it; else (e.worn ??= [null, null, null, null])[S.indexOf(k)] = it; } if (a[6]) e.picks = true; }
      else if (a[1] === 'brush') core.handle({ t: 'brush', k: `${a[2]},${a[3]},${a[4]}`, side: a[5] as any });
      else if (a[1] === 'eye') core.handle({ t: 'eye', pos: [+a[2], +a[3], +a[4]], to: [+a[5], +a[6], +a[7]] });
      else if (a[1] === 'rocket') core.handle({ t: 'rocket', pos: [+a[2], +a[3], +a[4]], item: (a[5] as any).components });
      else if (a[1] === 'boat') core.mobs.spawn(String(a[2]).replace('minecraft:', ''), +a[3], +a[4], +a[5], +a[6]);
      else if (a[1] === 'row' || a[1] === 'bash') { const d = (e: any) => (e.x - +a[2]) ** 2 + (e.y - +a[3]) ** 2 + (e.z - +a[4]) ** 2, e = core.sim.filter(e => /_(boat|raft)$/.test((e as any).type)).sort((p, q) => d(p) - d(q))[0] as any, c = core as any, was = c.guard; c.guard = { inv: false, eye: 1.62 }; if (e) { if (a[1] === 'bash') core.mobs.hurt(e, +a[5], { player: true }); else core.handle({ t: 'ride', id: e.id, yaw: 0 }); } c.guard = was; }
      else if (a[1] === 'throw' && /_(boat|raft)$/.test(String(a[5]))) { const R = Math.fround(Math.PI / 180), F = Math.fround, yw = F(-a[6] * R), pt = F(+a[7] * R), o = [+a[2], +a[3] + F(1.62), +a[4]], v = [F(msin(yw) * mcos(pt)), -msin(pt), F(mcos(yw) * mcos(pt))], get = (x: number, y: number, z: number) => core.world.at(x, y, z), far = (p: number[] | null) => p ? Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]) : 99;
        const w = surface(get, o, v, 4.5), b = core.mobs.env.clip(o, o.map((q, i) => q + v[i] * 4.5)), p = far(w) < far(b) ? w : b; if (p) core.handle({ t: 'launch', pos: p.slice(0, 3), yaw: +a[6], what: String(a[5]).replace('minecraft:', '') }); }
      else if (a[1] === 'rack') { const e = core.mobs.spawn('armor_stand', +a[2], +a[3], +a[4], +a[5])!; e.worn = (a[6] as any as string[]).map(id => id ? { id, count: 1 } : null); }
      else if (a[1] === 'smack') { const d = (e: any) => (e.x - +a[2]) ** 2 + (e.y - +a[3]) ** 2 + (e.z - +a[4]) ** 2, e = core.sim.filter(e => (e as any).type === 'armor_stand').sort((p, q) => d(p) - d(q))[0] as any, c = core as any, was = c.guard; c.guard = { inv: false, eye: 1.62 }; if (e) core.mobs.hurt(e, 1, { player: true }); c.guard = was; }
      else if (a[1] === 'item') core.items.spawn(+a[2], +a[3], +a[4], typeof a[5] === 'object' ? { count: 1, ...a[5] as any } : { id: String(a[5]), count: +a[6] }, [0, 0, 0], +(a[7] ?? 0));
      else if (a[1] === 'weather') { (core as any).rules.turns = true; Object.assign(core.skies, { clearT: +a[2], rainT: +a[3], stormT: +a[3], rain: !!a[4], storm: !!a[5] }); watch = true; }
      else if (a[1] === 'flame' && core.world.at(+a[2], +a[3], +a[4])?.startsWith('minecraft:frosted_ice')) { const r = core.red as any, was = r.roll, R = new GameRandom(BigInt(a[5])); r.roll = (n: number) => R.int(n); r.tickAt(a.slice(2, 5).join()); r.roll = was; core.tick(0); }
      else if (a[1] === 'flame') { const f = core.fluids as any, was = [f.rint, f.rnd], R = new GameRandom(BigInt(a[5])); f.rint = (n: number) => R.int(n); f.rnd = () => R.float(); f.fireTick(+a[2], +a[3], +a[4]); [f.rint, f.rnd] = was; core.tick(0); }
      else if (a[1] === 'open') core.openBy(a[5] ? `${a[2]},${a[3]},${a[4]}` : null);
      else if (a[1] === 'age') { const [x0, y0, z0, x1, y1, z1] = a.slice(2, 8) as number[], g = core.grow as any; g.dice = new GameRandom(BigInt(a[8])); // случайные тики всей коробки по кругу
        for (let go = +a[9]; go > 0; go--) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const s = core.world.at(x, y, z); if (s && (growTicks(s) || /_nylium/.test(s))) { g.randomTick(x, y, z, s); core.tickGrow(0); } } g.dice = null; }
      else if (a[1] === 'rtick') { const [x, y, z] = [+a[2], +a[3], +a[4]], s = core.world.at(x, y, z); if (s) { (core.grow as any).randomTick(x, y, z, s); core.tickGrow(1); } }
      else if (a[1] === 'drip') { core.grow.drip(+a[2], +a[3], +a[4], 0); core.tickGrow(1); }
      else if (a[1] === 'stalk') { core.grow.stalk(+a[2], +a[3], +a[4], !!a[5]); core.tickGrow(1); }
      else if (a[1] === 'hold') { hold = String(a[2]).replace('minecraft:', ''); if (hero) stand(at); }
      else if (a[1] === 'feed') { const d = (e: any) => (e.x - +a[2]) ** 2 + (e.y - +a[3]) ** 2 + (e.z - +a[4]) ** 2, e = core.sim.filter(e => e.kind === 'mob').sort((p, q) => d(p) - d(q))[0] as any; if (e) core.mobs.use(e, String(a[5]).replace('minecraft:', '')); }
      else if (a[1] === 'chop') core.handle({ t: 'edit', cells: [[`${a[2]},${a[3]},${a[4]}`, null]], ...(a[5] ? {} : { dig: null }) }); // игрок в творческом сломал блок; 1 — пропал сам
      else if (a[1] === 'smash') { const d = (e: any) => (e.x - +a[2]) ** 2 + (e.y - +a[3]) ** 2 + (e.z - +a[4]) ** 2, e = core.sim.filter(e => e.kind === 'mob').sort((p, q) => d(p) - d(q))[0] as any, c = a[6] as any; if (e) core.handle({ t: 'mobHit', id: e.id, dmg: attackDamage('mace', 1, +a[5], 0, c.density) * 1.5, pos: [+a[2], +a[3], +a[4]], yaw: 0, how: 'crit', charge: 1, charms: c, smash: +a[5] }); }
      else if (a[1] === 'wound') { const d = (e: any) => (e.x - +a[2]) ** 2 + (e.y - +a[3]) ** 2 + (e.z - +a[4]) ** 2; const e = core.sim.filter(e => e.kind === 'mob').sort((p, q) => d(p) - d(q))[0] as any; if (e) e.hp = +a[5]; }
      else if (a[1] === 'grit') { const d = (e: any) => (e.x - +a[2]) ** 2 + (e.y - +a[3]) ** 2 + (e.z - +a[4]) ** 2, e = core.sim.filter(e => e.kind === 'mob').sort((p, q) => d(p) - d(q))[0] as any; if (+a[5]) core.mobs.ram(e); e.calls = +a[6]; }
      else if (a[1] === 'beat') { const d = (e: any) => (e.x - +a[2]) ** 2 + (e.y - +a[3]) ** 2 + (e.z - +a[4]) ** 2, e = core.sim.filter(e => e.kind === 'mob').sort((p, q) => d(p) - d(q))[0] as any; const env = core.mobs.env, R = env.random, rolls = [...(a[6] as any as number[] ?? [])]; if (rolls.length) env.random = () => rolls.shift() ?? R(); /* что выпало из таблицы добычи — как в записи */ if (e) core.mobs.hurt(e, +a[5], { dir: [+a[2] - e.x, +a[4] - e.z], player: true, from: [+a[2], +a[3], +a[4], 1.62, 0, 0] }); env.random = R; }
      else if (a[1] === 'tie') { const near = (i: number) => { const d = (e: any) => (e.x - +a[i]) ** 2 + (e.y - +a[i + 1]) ** 2 + (e.z - +a[i + 2]) ** 2; return core.sim.filter(e => e.kind === 'mob').sort((p, q) => d(p) - d(q))[0] as any; }; near(2).leash = { to: near(5).id, spin: 0 }; }
      else if (a[1] === 'knot') core.handle({ t: 'knot', k: `${a[2]},${a[3]},${a[4]}` });
      else if (a[1] === 'maul') { const near = (i: number) => { const d = (e: any) => (e.x - +a[i]) ** 2 + (e.y - +a[i + 1]) ** 2 + (e.z - +a[i + 2]) ** 2; return core.sim.filter(e => e.kind === 'mob').sort((p, q) => d(p) - d(q))[0] as any; }, e = near(2), o = near(5); if (e && o) core.mobs.hurt(e, +a[8], { dir: [o.x - e.x, o.z - e.z], by: o.id }); }
      else if (a[1] === 'interact' || a[1] === 'attack') { const c = [+a[6], +a[7], +a[8]]; // как «Прогулка»: ближайшая вагонетка у точки
        const cart = core.sim.filter(e => e.kind === 'minecart' && !e.removed && Math.abs(e.x - c[0]) <= 1.5 && Math.abs(e.y - c[1]) <= 1.5 && Math.abs(e.z - c[2]) <= 1.5).sort((p, q) => ((p.x - c[0]) ** 2 + (p.y - c[1]) ** 2 + (p.z - c[2]) ** 2) - ((q.x - c[0]) ** 2 + (q.y - c[1]) ** 2 + (q.z - c[2]) ** 2))[0];
        if (cart) core.handle(a[1] === 'interact' ? { t: 'cartUse', id: cart.id, item: String(a[5]), pos: [+a[2], +a[3], +a[4]] } : { t: 'cartHit', id: cart.id, dmg: +a[5], creative: false }); }
      else if (a[1] === 'beacon') { const k = `${a[2]},${a[3]},${a[4]}`, id = (v: any) => String(v).replace('minecraft:', '') || undefined, ok = fair(id(a[5]), id(a[6]), (core.hop.entry(k)?.own as any)?.levels ?? 0); core.handle({ t: 'beacon', k, first: id(a[5]), second: id(a[6]) }); auras.push([+a[0], 'set', ok]); }
      else if (a[1] === 'bed') { const [x, y, z] = [+a[5], +a[6], +a[7]]; if (core.nap.bed) core.handle({ t: 'sleep', do: 'up', yaw: 0 }); // болванчика мобы не видят (dead)
        core.handle({ t: 'player', box: [x - .3, y, z - .3, x + .3, y + 1.8, z + .3], guard: { inv: false, dead: true, eye: 1.62, look: [+a[8], 0] } }); core.handle({ t: 'sleep', do: 'bed', k: `${a[2]},${a[3]},${a[4]}`, yaw: +a[8], home }); }
      else if (a[1] === 'rise') core.handle({ t: 'sleep', do: 'up', yaw: +a[2] });
      else if (a[1] === 'stand') { const c = [+a[2], +a[3], +a[4]], g = (x: number, y: number, z: number) => core.world.at(x, y, z), s = g(c[0], c[1], c[2])!, z = { wide: Math.fround(.6) / 2, tall: Math.fround(1.8) }; rests.push([+a[0], 'stand', ...(isAnchor(s) ? beside(g, core.world.min, c, z) : standUp(g, core.world.min, c, String(a[6] ?? sideOf(s)), +a[5], z)) ?? []]); }
      else if (a[1] === 'sign') { const k = `${a[2]},${a[3]},${a[4]}`, s = core.world.get(k)!, item = String(a[8]).replace('minecraft:', ''), from: [number, number] = [+a[5], +a[7]], p = press(s, core.bes.get(k) as any, item, faceOf(s, +a[2], +a[4], ...from)); // как client/ui/sign.ts
        core.handle({ t: 'sign', k, item, from }); if (p?.open && a[9]) core.handle({ t: 'sign', k, item: '', from, lines: a[9] as any }); boards.push([+a[0], k, signKey(core.bes.get(k) as any)]); signs.push([+a[0], !!p?.open, item === 'air' ? 0 : 3 - (p?.spend ?? 0)]); }
      else if (a[1] === 'omen') (core as any).guard.omen = [+a[2] + 1, 0, 0];
      else if (a[1] === 'key') { const k = `${a[2]},${a[3]},${a[4]}`, id = String(a[5]).replace('minecraft:', ''), d = touch(core.world.get(k), id, undefined, false, core.bes.get(k)); keys.push([a[0], 1 - (d?.spend ?? 0)]); if (d) core.handle({ t: 'touch', k, item: id }); }
      else if (a[1] === 'lectern') { const k = `${a[2]},${a[3]},${a[4]}`, d = core.bes.get(k) as any, b = +a[5]; if (b === 3) core.handle({ t: 'apply', changes: [['b:' + k, JSON.stringify(d), null]] }); else core.handle({ t: 'page', k, page: b >= 100 ? b - 100 : (d.Page ?? 0) + (b === 1 ? -1 : 1) }); } // как client/ui/pages.ts
      else if (a[1] === 'useon' && /_book$/.test(String(a[6]))) { const k = `${a[2]},${a[3]},${a[4]}`; if (/has_book=false/.test(core.world.get(k) ?? '')) core.handle({ t: 'apply', changes: [['b:' + k, null, JSON.stringify({ Book: { id: a[6], count: 1, components: a[7] }, Page: 0 })]] }); }
      else if (a[1] === 'useon' && /golem_statue/.test(core.world.get(`${a[2]},${a[3]},${a[4]}`) ?? '') && !/_axe$/.test(String(a[6]))) { const k = `${a[2]},${a[3]},${a[4]}`; core.handle({ t: 'edit', cells: [[k, use(core.world.get(k), true)]], raw: true, use: true }); }
      else if (a[1] === 'useon' && a[6] === 'minecraft:air' && /trapdoor/.test(core.world.get(`${a[2]},${a[3]},${a[4]}`) ?? '')) { const k = `${a[2]},${a[3]},${a[4]}`; core.handle({ t: 'edit', cells: [[k, use(core.world.get(k), true)]] }); }
      else if (a[1] === 'useon') { const D: Record<string, number[]> = { up: [0, 1, 0], down: [0, -1, 0], north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0] }; // как «Прогулка»: огниво, огненный шар
        if (/shears|glass_bottle/.test(String(a[6]))) { if (hero) stand([0, 0, +a[2] + .5, +a[3] + 2, +a[4] + .5, 0, 90]); core.handle({ t: 'honey', k: `${a[2]},${a[3]},${a[4]}`, item: String(a[6]).replace('minecraft:', '') }); } // улей; болванчик встал на него
        if (isAnchor(core.world.get(`${a[2]},${a[3]},${a[4]}`))) { core.handle({ t: 'player', box: [+a[2] + .2, +a[3] + 40, +a[4] + .2, +a[2] + .8, +a[3] + 41.8, +a[4] + .8], guard: { inv: false, dead: true, eye: 1.62 } }); core.handle({ t: 'sleep', do: 'anchor', k: `${a[2]},${a[3]},${a[4]}`, item: String(a[6]).replace('minecraft:', ''), home }); }
        core.handle({ t: 'touch', k: `${a[2]},${a[3]},${a[4]}`, item: String(a[6]).replace('minecraft:', ''), comps: a[7] as any }); // компостер, ягоды, котёл
        if (a[6] === 'minecraft:bone_meal' && /pitcher_crop|_vines|kelp|:(firefly_)?bush\b|dry_grass/.test(core.world.get(`${a[2]},${a[3]},${a[4]}`) ?? '')) core.handle({ t: 'bonemeal', k: `${a[2]},${a[3]},${a[4]}` });
        if (/_spawn_egg$/.test(String(a[6]))) core.handle({ t: 'egg', type: String(a[6]).replace(/^minecraft:|_spawn_egg$/g, ''), k: `${a[2]},${a[3]},${a[4]}`, d: D[a[5] as string] });
        if (/flint_and_steel|fire_charge/.test(String(a[6]))) core.handle({ t: 'ignite', k: `${a[2]},${a[3]},${a[4]}`, face: D[a[5] as string], tnt: true });
        if (a[6] === 'minecraft:shears') { const k = `${a[2]},${a[3]},${a[4]}`, f = D[a[5] as string], to = toolUse('shears', core.world.get(k), undefined, String(a[5])); core.handle({ t: 'carve', k, face: f[1] ? [0, 0, -1] : f }); if (to) core.handle({ t: 'edit', cells: [[k, to]] }); } // болванчик смотрит на юг
      }
      else if (a[1] === 'throw' && /lily_pad|frogspawn|glass_bottle/.test(String(a[5]))) { // как client/item/waterPlant.ts; бутылка мир не меняет
        const R = Math.PI / 180, yw = +a[6] * R, pt = +a[7] * R, w = core.world, s = String(a[5]), c = (a[8] as any as number[]) ?? dip((x, y, z) => w.at(x, y, z), [+a[2], +a[3] + 1.62, +a[4]], [-Math.sin(yw) * Math.cos(pt), -Math.sin(pt), Math.cos(yw) * Math.cos(pt)], 5); // девятое — твёрдый блок под взглядом
        if (c && !/bottle/.test(s) && yields(w.at(c[0], c[1] + 1, c[2]), s.slice(10)) && survives(s, (i, j, k) => w.at(c[0] + i, c[1] + 1 + j, c[2] + k) ?? undefined, c[1] + 1)) core.handle({ t: 'edit', cells: [[`${c[0]},${c[1] + 1},${c[2]}`, s]] }); }
      else if (a[1] === 'cure') { const d = (e: any) => (e.x - +a[2]) ** 2 + (e.y - +a[3]) ** 2 + (e.z - +a[4]) ** 2, e = core.sim.filter(e => (e as any).cure > 0).sort((p, q) => d(p) - d(q))[0] as any; if (e) e.cure = +a[5]; }
      else if (a[1] === 'dose') { const d = (e: any) => (e.x - +a[2]) ** 2 + (e.y - +a[3]) ** 2 + (e.z - +a[4]) ** 2, e = core.sim.filter(e => e.kind === 'mob').sort((p, q) => d(p) - d(q))[0] as any; for (const q of a[5] as any) core.mobs.afflict(e, q[0], q[1], q[2]); }
      else if (a[1] === 'fruit') { const d = (e: any) => (e.x - +a[2]) ** 2 + (e.y - +a[3]) ** 2 + (e.z - +a[4]) ** 2, e = core.sim.filter(e => e.kind === 'mob').sort((p, q) => d(p) - d(q))[0] as any, b = core.mobs.brain(e);
        const to = chorus([e.x, e.y, e.z], () => b.rnd.double(), 319, -64, (x, y, z) => core.mobs.warpSpot(x, y, z, e.wide, e.tall, true)); if (to) { [e.x, e.y, e.z] = [e.xo, e.yo, e.zo] = to; e.path = []; e.fall = 0; b.path = null; } }
      else if (a[1] === 'throw' && /bucket$/.test(String(a[5]))) { // ведро — как «Прогулка»: луч из глаз (шагами), источник жидкости или блок
        const R = Math.PI / 180, yw = +a[6] * R, pt = +a[7] * R, d = [-Math.sin(yw) * Math.cos(pt), -Math.sin(pt), Math.cos(yw) * Math.cos(pt)], o = [+a[2], +a[3] + 1.62, +a[4]], fill = a[5] === 'minecraft:water_bucket';
        for (let t = 0; t <= 5; t += .05) { const k = [0, 1, 2].map(i => Math.floor(o[i] + d[i] * t)).join(','), st = core.world.get(k);
          if (!st || /^minecraft:(water|lava)\[/.test(st) && !(!fill && /level=0\]/.test(st))) continue;
          if (fill ? /waterlogged=false/.test(st) : /^minecraft:(water|lava)\[level=0\]$|waterlogged=true|^minecraft:powder_snow$/.test(st)) core.handle({ t: 'bucket', k, fill }); break; } }
      else if (a[1] === 'throw' || a[1] === 'bow' || a[1] === 'crossbow') core.handle({ t: 'throw', what: a[1] !== 'throw' ? a[1] : String(a[5]).replace('minecraft:', '').split('#')[0], ...(String(a[5]).includes('#') ? { item: { id: 'x', count: 1, components: { 'minecraft:potion_contents': { potion: String(a[5]).split('#')[1] } } } } : {}), pos: [+a[2], +a[3], +a[4]], eye: 1.62, yaw: +a[6], pitch: +a[7], move: [0, 0, 0], onGround: false, ...(a[1] !== 'throw' && a[8] ? { item: a[8] as any } : {}), held: a[1] === 'bow' ? +a[5] : undefined } as any), String(a[5]).includes('#') && delete (core.sim.at(-1) as any).mine, hero && stand(a); // болванчик в записи один: бросает — значит, стоит там // игрок бросает / стреляет из лука
      else if (a[1] === 'trident') { if (+a[5] >= 10) core.handle({ t: 'throw', what: 'trident', pos: [+a[2], +a[3], +a[4]], eye: 1.62, yaw: +a[6], pitch: +a[7], move: [0, 0, 0], onGround: false }); } // слабее 10 тиков — не бросок (walk.ts)
      else if (a[1] === 'rod') core.handle({ t: 'rod', pos: [+a[2], +a[3], +a[4]], eye: 1.62, yaw: +a[6], pitch: +a[7] });
      else if (a[1] === 'stab') { const item = String(a[5]).replace('minecraft:', ''); core.handle({ t: 'stab', item, pos: [+a[2], +a[3], +a[4]], eye: 1.62, yaw: +a[6], pitch: +a[7], ticks: +a[8], move: [+a[9], +a[10], +a[11]], dmg: attackDamage(item, 1), creative: false }); }
      else if (a[1] === 'hit') { const item = String(a[5]).replace('minecraft:', ''), d = (e: any) => (e.x - +a[2]) ** 2 + (e.y - +a[3]) ** 2 + (e.z - +a[4]) ** 2, cart = core.sim.filter(e => e.kind === 'minecart' && !e.removed && d(e) < 25).sort((p, q) => d(p) - d(q))[0];
        if (cart) core.handle({ t: 'cartHit', id: cart.id, dmg: attackDamage(item, 1, +a[9]), creative: false, yaw: a[8] ? +a[6] : undefined }); }
      else if (a[1] === 'victim') { const [x, y, z] = [+a[2], +a[3], +a[4]]; cd = last = 0; vic = y < -999 ? null : { box: [x - Math.fround(.6) / 2, y, z - Math.fround(.6) / 2, x + Math.fround(.6) / 2, y + Math.fround(1.95), z + Math.fround(.6) / 2], yaw: +a[5], shield: a[6] ? t : 1e9 }; if (!vic) core.handle({ t: 'player', box: null }); }
      else if (a[1] === 'hero') { (core as any).playerPickup = () => {}; hero = +a[3] > -999; stand(a); } // шарики летят к нему, но он не подбирает (в записи не тикает)
      else if (a[1] === 'mob') core.handle({ t: 'player', box: +a[3] < -999 ? null : [+a[2] - .3, +a[3], +a[4] - .3, +a[2] + .3, +a[3] + 1.95, +a[4] + .3] } as any); // живая сущность как игрок (житель 0.6×1.95)
      else if (a[1] === 'use') { const k = `${a[2]},${a[3]},${a[4]}`, ns = use(core.world.get(k)); if (ns) core.handle({ t: 'edit', cells: [[k, ns]], raw: true, use: true }); } // как инструмент «Нажать»
      if ((a as any).look) { const e = core.sim.at(-1) as any, [skin, egg] = (a as any).look; e.skin = skin; if (egg) e.egg = +egg; }
      core.stop();
    }
    now = t - 1; if (vic) { if (cd > 0) cd--; core.handle({ t: 'player', box: vic.box, pick: true, guard: { inv: false, hot: cd > 10 ? last : undefined, eye: 1.62, shield: t - vic.shield >= 5 ? vic.yaw : undefined } }); core.stop(); }
    if (core.raids.busy) for (const e of core.sim as any[]) if (e.kind === 'item' && /white_banner$/.test(e.item.id)) e.item.components ??= OMINOUS.components; // в записи у предмета — только название
    if (core.ends.fights.size) leave(core); core.tick(1); core.stop(); if (watch) { const s = skyOf(core.skies), { wet, gloom } = core.skies; skies.push([t, !!s, s === 'storm', wet, Math.fround(gloom * wet)]); } tradeLog(core, t, dealt, trades); bagLog(core, t, bagged, bags); out.push(snap()); its.push(items()); es.push(ents());
  }
  if (tr >= 0 && !paste) { const g = ((rec as any)?.log || []).slice(0, tr + 1).flatMap((l: any[][], t: number) => l.map(e => [t, ...e.slice(0, 6)].join(' '))), m = mine.map(e => e.slice(0, 7).join(' '));
    writeFileSync('/tmp/trace-game.txt', g.join('\n')); writeFileSync('/tmp/trace-core.txt', m.join('\n')); }
  const want = ((rec as any)?.hurts ?? []).map((h: any[]) => h[1] === 'knock' ? `${h[0]} knock ${n6(h[3])} ${n6(h[4])}` : h[1] === 'push' ? `${h[0]} push ${h.slice(2).map(n6).join(' ')}` : `${h[0]} ${h[1]} ${n6(h[2])} ${h[3]}`);
  const looks = core.sim.filter(e => e.kind === 'mob' && /^(cow|pig|chicken)$/.test((e as any).type)).map(e => [e.id, (e as any).skin ?? 'temperate']);
  for (const [t, k, v] of boards) for (let i = t; i < its.length; i++) its[i].set(k, v); // текст меняют только нажатия
  return { out, its, es, hits, want, trades, looks, signs, bags, auras, rests, skies, keys, sign };
}
function game(sc: Scene, r: Rec) {
  const [ax, ay, az, bx, by, bz] = sc.area, m = new Map<string, string>();
  for (let x = ax; x <= bx; x++) for (let y = ay; y <= by; y++) for (let z = az; z <= bz; z++) m.set(`${x},${y},${z}`, '');
  for (const [x, y, z, s] of r.start) m.set(`${x},${y},${z}`, norm(s));
  const out = [new Map(m)];
  for (const ch of r.ticks) { for (const [x, y, z, s] of ch) m.set(`${x},${y},${z}`, norm(s)); out.push(new Map(m)); }
  // предметы: в начале и изменения каждого тика (у контейнеров, которых нет в записи, — пусто)
  const it = new Map<string, string>(); for (const [x, y, z, v] of r.startItems || []) it.set(`${x},${y},${z}`, v);
  const its = [new Map(it)]; for (const ch of r.items || []) { for (const [x, y, z, v] of ch) it.set(`${x},${y},${z}`, v); its.push(new Map(it)); }
  // сущности после каждого тика: предметы — по номеру, падающие блоки — по месту
  const es = [new Map<string, string>()]; for (const list of r.ents || []) { const m = new Map<string, string>(); let i = 0;
    for (const e of list) if (String(e[8]).split(':').length === 5) m.set('моб ' + e[0], ent(e[2], e[3], e[4], e[1] + ' ' + turns(e[8].split(':').map((v: string) => Math.fround(+v))))); else if (e[8] === 'air:0') continue; /* пиглин «бросил» пустоту */ else if (e[1] === 'item') m.set('предмет ' + e[0], ent(e[2], e[3], e[4], e[8])); else if (e[1] === 'tnt') m.set('TNT ' + e[0], ent(e[2], e[3], e[4], e[8])); else if (e[1] === 'experience_orb_merge') {} else if (e[1] === 'experience_orb') m.set('опыт ' + e[0], ent(e[2], e[3], e[4], e[8])); else if (e[1] === 'firework_rocket' || e[1] === 'experience_bottle' || e[1] === 'snowball' || e[1] === 'small_fireball' || e[1] === 'fireball' || e[1] === 'dragon_fireball' || e[1] === 'area_effect_cloud' || e[1] === 'wither_skull' || e[1] === 'llama_spit' || e[1] === 'splash_potion' || e[1] === 'lingering_potion' || e[1] === 'evoker_fangs' || e[1] === 'shulker_bullet' || /wind_charge$/.test(e[1] as string) || e[1] === 'egg' || e[1] === 'eye_of_ender' || e[1] === 'ender_pearl' || e[1] === 'arrow' || e[1] === 'spectral_arrow' || e[1] === 'trident' || e[1] === 'fishing_bobber') m.set('бросок ' + e[0], ent(e[2], e[3], e[4], '')); else if (/minecart$/.test(e[1])) m.set('вагонетка ' + e[0], ent(e[2], e[3], e[4], e[8] ? e[1] + ' ' + e[8] : e[1]));
    for (const e of list.filter(e => e[1] === 'falling_block').sort((p, q) => p[2] - q[2] || p[4] - q[4] || p[3] - q[3])) m.set('падает ' + i++, ent(e[2], e[3], e[4], norm(e[8]).replace('minecraft:', '')));
    es.push(m); }
  return { out, its, es };
}

/** здоровье и повороты моба (ход, тело, голова, наклон) — до тысячных */
const turns = (l: number[]) => l.map(v => (Math.round(v * 1e3) / 1e3 || 0).toFixed(3)).join(' ');
/** сущность для сравнения: место с точностью 1e-6 и что это */
function ent(x: number, y: number, z: number, what: string) { const f = (v: number) => (Math.round(v * 1e6) / 1e6).toFixed(6); return `${f(x)} ${f(y)} ${f(z)} ${what}`; }
const names = readdirSync(dir).filter(f => f.endsWith('.json') && f !== 'baseline.json' && f !== 'turf.json' && f !== 'glide.json' && f !== 'map-draw.json' && f !== 'nether-map.json' && !/^raid-/.test(f)).map(f => f.replace(/\.json$/, '')).sort();
const basePath = dir + 'baseline.json', base: Record<string, number> = existsSync(basePath) ? JSON.parse(readFileSync(basePath, 'utf8')) : {};
/** запись игры случайна и меняется при каждой перезаписи в Actions (опыт, мох) — число расхождений не проверяем, только вставку */
const NOISY = new Set(['moss-farm-4core-off', 'tnt-duper-user-floor']);
const now: Record<string, number> = {}, verbose = !!process.env.MF_SCENES;
for (const name of names) {
  const has = existsSync(rec + name + '.json');
  test(`сцена ${name}: ядро как в игре`, { skip: !has && 'нет записи из игры — выгрузит MF-GameDump в Actions' }, () => {
    const sc: Scene = JSON.parse(readFileSync(dir + name + '.json', 'utf8')), r: Rec = JSON.parse(readFileSync(rec + name + '.json', 'utf8'));
    assert.ok(r.ticking, 'в игре участок сцены тикал');
    const { out: a, its: ai, es: ae, hits, want, trades, looks, signs, bags, auras, rests, skies, keys, sign } = runCore(sc, false, r), { out: b, its: bi, es: be } = game(sc, r); let bad = 0; const notes: string[] = [];
    for (let t = 0; t < b.length; t++) {
      const diff: string[] = []; for (const [k, v] of b[t]) if (a[t].get(k) !== v) diff.push(`${k}: игра ${v.replace('minecraft:', '') || 'воздух'}, ядро ${a[t].get(k)?.replace('minecraft:', '') || 'воздух'}`);
      if (r.items) for (const k of new Set([...ai[t].keys(), ...bi[t].keys()])) if ((ai[t].get(k) || '') !== (bi[t].get(k) || '')) diff.push(`${k} предметы: игра «${bi[t].get(k) || ''}», ядро «${ai[t].get(k) || ''}»`);
      if (r.ents && be[t]) for (const k of new Set([...ae[t].keys(), ...be[t].keys()])) if ((ae[t].get(k) || '') !== (be[t].get(k) || '')) diff.push(`${k}: игра ${be[t].get(k) || 'нет'}, ядро ${ae[t].get(k) || 'нет'}`);
      if (diff.length) { bad++; if (notes.length < +(process.env.MF_N ?? 6)) notes.push(`тик ${t}: ${diff.slice(0, +(process.env.MF_SCENES_DIFF || 3)).join('; ')}${diff.length > +(process.env.MF_SCENES_DIFF || 3) ? ` (+${diff.length - +(process.env.MF_SCENES_DIFF || 3)})` : ''}`); }
    }
    if (!process.env.MF_SCENES_BASELINE) assert.deepEqual(hits, want, 'удары по игроку — как в игре');
    if ((r as any).trades) assert.deepEqual(trades, tradeWant(r), 'сделки жителя — как в игре');
    if ((r as any).skies) assert.deepEqual(skies.map(q => q.map(v => typeof v === 'number' ? +v.toFixed(5) : v)), (r as any).skies.map((q: any[]) => q.map(v => typeof v === 'number' ? +v.toFixed(5) : v)), 'погода: дождь, гроза и их сила — как в игре');
    if ((r as any).auras) assert.deepEqual(auras, (r as any).auras, 'маяк: звуки, эффекты, выбор — как в игре');
    if ((r as any).bags) { const sort = (l: any[]) => [...l].sort((p, q) => p[0] - q[0] || p[1] - q[1]); assert.deepEqual(sort(bags), sort((r as any).bags), 'мешки жителей — как в игре'); } // порядок жителей в тике у записи — любой
    const yaws = (l: any[]) => l.map(q => q[1] === 'up' ? [...q.slice(0, 5), Math.round(q[5] * 1e4) / 1e4 + 0] : q);
    if ((r as any).rests) assert.deepEqual(yaws(rests), yaws((r as any).rests), 'сон — сообщения, где лежит и куда встаёт — как в игре');
    if ((r as any).keys) assert.deepEqual(keys, (r as any).keys, 'ключ — потрачен или нет — как в игре'); if ((r as any).omen) assert.deepEqual(sign, (r as any).omen.slice(0, 2), 'знак испытаний — как в игре');
    if ((r as any).signs) assert.deepEqual(signs, (r as any).signs, 'таблички — открылась правка, осталось в руке — как в игре');
    if ((r as any).looks) assert.deepEqual(looks.sort(), (r as any).looks.sort(), 'скот — того же вида, что в игре');
    now[name] = bad;
    // вставка постройки (как Litematica, без обновлений) — то же, что загрузка: машина из схемы не срабатывает сама
    const pa = runCore(sc, true, r).out; let pbad = -1; for (let t = 0; t < a.length && pbad < 0; t++) for (const [k, v] of a[t]) if (pa[t].get(k) !== v) { pbad = t; notes.push(`вставкой — тик ${t}: ${k} ${pa[t].get(k) || 'воздух'} вместо ${v || 'воздух'}`); break; }
    if (verbose && bad) console.log(`— ${name}: расходится ${bad} из ${b.length} тиков\n  ` + notes.join('\n  '));
    assert.equal(pbad, -1, `вставка постройки расходится с загрузкой: ` + notes.at(-1));
    if (!process.env.MF_SCENES_BASELINE && !NOISY.has(name)) {
      assert.ok(name in base, `нет в baseline.json (расходится ${bad} тиков): MF_SCENES_BASELINE=1 npm test`);
      assert.ok(bad <= base[name], `стало хуже: ${bad} тиков расходится, было ${base[name]}\n  ` + notes.join('\n  '));
      assert.ok(bad === base[name], `стало лучше: ${bad} вместо ${base[name]} — обнови baseline (MF_SCENES_BASELINE=1 npm test)`);
    }
  });
}
test('сцены: baseline', { skip: !process.env.MF_SCENES_BASELINE && 'обновить — MF_SCENES_BASELINE=1' }, () => {
  writeFileSync(basePath, JSON.stringify({ ...base, ...now }, Object.keys({ ...base, ...now }).sort(), 1) + '\n');
});
