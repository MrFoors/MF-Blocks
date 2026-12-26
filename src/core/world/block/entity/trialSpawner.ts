// Рассадник испытаний (TrialSpawner, TrialSpawnerState, TrialSpawnerStateData): увидел игрока – выпускает мобов понемногу; все погибли – награда сверху и полчаса отдыха.
// С дурным знаком испытание становится зловещим: мобы в броне, сверху падают стрелы, зелья и заряды, награды лучше.
// Игрок у нас один, поэтому «сколько игроков видел» – да или нет.
// ponytail: отдых хранится остатком (пишется раз в минуту) – время, пока мир закрыт, не считается, как и в игре
import type { BlockEntities } from '../../blockEntities.ts';
import type { Dice } from '../../../entity/spawnRules.ts';
import { info } from '../../game.ts';
import { K, put, type Box, type Item, type Part } from './box.ts';
import { bare, configOf, weighted, type Pick, type Trial } from './trial.ts';

/** висит над кем-то и через after тиков срывается (OminousItemSpawner) */
type Drop = { it: Item, at: number[], age: number, after: number };
type Own = { seen: boolean, mobs: number[], cool: number, next: number, total: number, pick: Pick | null, eject: string | null, goods?: { data: Item, weight: number }[], drops: Drop[], /** (asLong + время) % 20 – когда искать игрока */ phase: number, /** столько тиков делать нечего */ nap: number, /** когда записан остаток отдыха */ saved: number };
type State = 'inactive' | 'waiting_for_players' | 'active' | 'waiting_for_reward_ejection' | 'ejecting_reward' | 'cooldown';
const REST = 36000, OMEN_GAP = 160, FAR = 47 * 47;
/** BlockPos.asLong */
export const asLong = (x: number, y: number, z: number) => BigInt.asIntN(64, (BigInt(x) & 0x3ffffffn) << 38n | (BigInt(z) & 0x3ffffffn) << 12n | BigInt(y) & 0xfffn);
const load = (r: BlockEntities, p: Part): Own => { const d = r.env.data(p.k) as Trial | undefined, now = r.env.time();
  return { seen: !!d?.registered, mobs: [...d?.current_mobs ?? []], cool: d?.cooldown ? now + d.cooldown : 0, next: 0, total: d?.total_mobs_spawned ?? 0, pick: d?.spawn_data ?? null, eject: d?.ejecting_loot_table ?? null, drops: [], nap: 0, saved: now, phase: Number((asLong(p.x, p.y, p.z) % 20n + 20n) % 20n) }; };
/** что успело случиться – в данные клетки */
function save(r: BlockEntities, p: Part, o: Own) {
  const { spawn_data: _, registered: _a, current_mobs: _b, total_mobs_spawned: _c, ejecting_loot_table: _d, cooldown: _e, ...d } = (r.env.data(p.k) ?? {}) as Trial, left = o.cool - r.env.time(), n: Trial = { ...d, ...(o.pick ? { spawn_data: o.pick } : {}), ...(o.seen ? { registered: 1 } : {}), ...(o.mobs.length ? { current_mobs: [...o.mobs] } : {}), ...(o.total ? { total_mobs_spawned: o.total } : {}), ...(o.eject ? { ejecting_loot_table: o.eject } : {}), ...(left > 0 ? { cooldown: left } : {}) };
  r.env.setData(p.k, Object.keys(n).length ? n as any : null);
}
const has = (l: unknown[] | undefined) => !!l?.length;

export const trialSpawner: Box = {
  load, busy: () => true, idle: h => (h.own as Own).nap > 0 && !!(h.own as Own).nap--, data: (r, p) => { const h = r.entry(p.k); if (h) h.own = load(r, p); },
  tick: (r, p, s, h) => {
    const env = r.env.trial, o = h.own as Own; if (!env) return; const now = r.env.time(), d = (r.env.data(p.k) ?? {}) as Trial, sum = () => [o.seen, o.mobs.join('-'), o.total, o.eject].join(), was = sum(), had = o.pick;
    let omen = s.includes('ominous=true'), dice: Dice | undefined; const roll = () => dice ??= env.dice(p.x, p.y, p.z), conf = () => configOf(omen ? d.ominous_config : d.normal_config), { x, y, z } = p, range = d.required_player_range ?? 14, rest = d.target_cooldown_length ?? REST;
    if (o.drops.length) o.drops = o.drops.filter(q => { q.age++; if (q.age === q.after - 36) env.sound(q.at[0], q.at[1], q.at[2], 'about_to_spawn_item'); if (q.age < q.after) return true; env.fall(q.it, q.at); env.event(3021, ...q.at.map(Math.floor) as [number, number, number], 1); return false; });
    const alive = o.mobs.filter(id => { const q = env.where(id); return q && (!q.length || (Math.floor(q[0]) - x) ** 2 + (Math.floor(q[1]) - y) ** 2 + (Math.floor(q[2]) - z) ** 2 <= FAR); });
    if (alive.length < o.mobs.length) { o.mobs = alive; o.next = now + (conf().ticks_between_spawn ?? 40); }
    // ─── что умеет ───
    const next = () => { if (o.pick) return o.pick; const l = conf().spawn_potentials; return o.pick = weighted(l, roll()) ?? { entity: {} }; }; // getOrCreateNextSpawnData
    const able = () => !!next().entity.id || has(conf().spawn_potentials);
    const detect = (state: State) => { // tryDetectPlayers
      if ((o.phase + now) % 20 !== 0 || state === 'cooldown' && omen) return; const sees = env.here(x, y, z, range, true, false); let turned = false;
      if (!omen && sees && env.omen()) { // applyOminous
        turned = omen = true; r.env.place(x, y, z, put(r.env.get(x, y, z)!, 'ominous', true)); env.event(3020, x, y, z, 1);
        for (const id of o.mobs) { const q = env.where(id); if (q?.length) env.event(3012, ...q.map(Math.floor) as [number, number, number], 0); env.banish(id); }
        const c = configOf(d.ominous_config); if (has(c.spawn_potentials)) o.pick = null; o.total = 0; o.mobs = []; o.next = now + (c.ticks_between_spawn ?? 40); o.cool = now + OMEN_GAP;
      }
      if (state === 'cooldown' && !turned) return;
      if (!o.seen && sees) { o.seen = true; o.next = Math.max(now + 40, o.next); if (!turned) env.event(omen ? 3019 : 3013, x, y, z, 1); }
    };
    const spawn = (range: number) => { // spawnMob
      const nest = r.env.nest!, R = roll(), who = next(), type = bare(who.entity.id); if (!type || !nest.known(type)) return false;
      let at = Array.isArray(who.entity.Pos) ? who.entity.Pos as number[] : null; if (!at) { const X = x + (R.double() - R.double()) * range + .5, Y = y + R.int(3) - 1; at = [X, Y, z + (R.double() - R.double()) * range + .5]; }
      if (!nest.room(type, at) || !env.clear(at, [x + .5, y + .5, z + .5]) || !env.fit(type, at, R)) return false; const yaw = Math.fround(R.float() * 360); if (!nest.fits(type, at, true, who.entity.Size !== undefined ? Number(who.entity.Size) + 1 : who.entity.IsBaby ? .5 : undefined)) return false;
      o.mobs.push(env.born(who, at, yaw)); env.event(3011, x, y, z, omen ? 1 : 0); env.event(3012, ...at.map(Math.floor) as [number, number, number], omen ? 1 : 0); return true;
    };
    const rain = () => { // spawnOminousOminousItemSpawner
      if (!o.goods) o.goods = env.loot(configOf(d.ominous_config).items_to_drop_when_ominous ?? 'spawners/trial_chamber/items_to_drop_when_ominous', x, y, z, env.seed() + asLong(Math.floor(Math.fround(x / 30)), Math.floor(Math.fround(y / 20)), Math.floor(Math.fround(z / 30)))).map(q => ({ data: { ...q, count: 1 }, weight: q.count })); // одно и то же на всю камеру
      const it = weighted(o.goods, roll()); if (!it || now < o.cool) return; const who = o.seen ? env.over([x + .5, y + .5, z + .5], range, o.mobs, roll) : null; if (!who) return;
      const [a, b, c] = env.up(who.at, [who.at[0], who.at[1] + Math.fround(Math.fround(who.h + 2) + roll().int(4)), who.at[2]]), under = r.env.get(a, b - 1, c); if (under && info(under)?.collision?.length) return; // calculatePositionAbove
      const q: Drop = { it, at: [a + .5, b - .5, c + .5], age: 0, after: 60 + roll().int(61) }; o.drops.push(q); env.hang(q.at, it, q.after); const pitch = Math.fround(Math.fround(Math.fround(roll().float() - roll().float()) * Math.fround(.2)) + 1); env.sound(q.at[0], q.at[1], q.at[2], 'spawn_item_begin', 1, pitch); o.cool = now + OMEN_GAP;
    };
    // ─── tickAndGetNext ───
    const state = /trial_spawner_state=(\w+)/.exec(s)![1] as State, cfg = conf(); let to: State = state;
    if (state === 'inactive') { if (next().entity.id) to = 'waiting_for_players'; }
    else if (state === 'waiting_for_players' || state === 'active') {
      if (env.calm()) { o.seen = false; o.total = o.next = o.cool = 0; to = 'waiting_for_players'; } // resetStatistics
      else if (!able()) to = 'inactive';
      else if (state === 'waiting_for_players') { detect(state); if (o.seen) to = 'active'; }
      else {
        detect(state); if (omen) rain();
        if (o.total >= Math.floor(cfg.total_mobs ?? 6)) { if (!o.mobs.length) { o.cool = now + rest; o.total = 0; o.next = 0; to = 'waiting_for_reward_ejection'; } }
        else if (now >= o.next && o.mobs.length < Math.floor(cfg.simultaneous_mobs ?? 2) && spawn(cfg.spawn_range ?? 4)) { o.total++; o.next = now + (cfg.ticks_between_spawn ?? 40); env.wait(x, y, z, cfg.ticks_between_spawn ?? 40); o.pick = weighted(cfg.spawn_potentials, roll()) ?? o.pick; }
      }
    } else if (state === 'waiting_for_reward_ejection') { if (now >= o.cool - rest + 40) { env.sound(x + .5, y + .5, z + .5, 'open_shutter'); to = 'ejecting_reward'; } }
    else if (state === 'ejecting_reward') {
      if ((now - o.cool + rest) % 30 === 0) {
        if (!o.seen) { env.sound(x + .5, y + .5, z + .5, 'close_shutter'); o.eject = null; to = 'cooldown'; }
        else { o.eject ??= weighted(cfg.loot_tables_to_eject ?? [{ data: 'spawners/trial_chamber/consumables', weight: 1 }, { data: 'spawners/trial_chamber/key', weight: 1 }], roll()) ?? null; const l = o.eject ? env.loot(o.eject, x, y, z) : []; for (const it of l) r.env.spawnItem(x, y, z, [0, 1, 0], it, 2); if (l.length) env.event(3014, x, y, z, 0); o.seen = false; }
      }
    } else { // отдых
      detect(state); if (o.seen) { o.total = 0; o.next = 0; to = 'active'; }
      else if (now >= o.cool) { r.env.place(x, y, z, put(r.env.get(x, y, z)!, 'ominous', false)); o.mobs = []; o.pick = null; o.seen = false; o.total = o.next = o.cool = 0; to = 'waiting_for_players'; }
    }
    if (to !== state) { const q = r.env.get(x, y, z); if (q) r.env.place(x, y, z, put(q, 'trial_spawner_state', to)); if (to === 'active') env.wait(x, y, z, Math.max(0, o.next - now)); }
    // вид один на всё испытание – он и так ясен из настроек, помнить его незачем: иначе весь кусок пришлось бы хранить как правленый
    const plain = state === 'waiting_for_players' && to === state && !d.spawn_data && (cfg.spawn_potentials?.length ?? 0) < 2;
    if (r.has(K(x, y, z)) && !plain && (was !== sum() || had !== o.pick || to !== state || state === 'cooldown' && now - o.saved >= 1200)) { save(r, p, o); o.saved = now; }
    if (to === state && !o.drops.length && (state === 'waiting_for_players' || state === 'cooldown')) o.nap = Math.min(19 - (o.phase + now) % 20, state === 'cooldown' ? o.cool - now - 1 : 19); // до следующего поиска игрока – ничего
  },
};
