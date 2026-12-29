// Набеги (Raid, Raids): зловещая бутылка → дурной знак → в деревне знак набега → через полминуты волны разбойников; полоска вверху экрана, победа, поражение.
// Что делают разбойники — ai/goal/raid.ts; кто пьёт и у кого эффекты — клиент, он же говорит, когда знак сработал. Порядок случайного — как в игре. Без браузера; сверка — tests/raid.test.ts
import { f32, type Get } from './base.ts';
import { mcos, msin } from '../mth.ts';
import { GameRandom } from '../random.ts';
import { placed } from './natural.ts';
import type { Barred } from './bossBar.ts';
import type { Mob } from './mob.ts';

export const RAIDER = /^(vindicator|pillager|evoker|ravager|witch)$/;
/** может быть главарём: с флагом (canBeLeader) */
export const LEADS = /^(vindicator|pillager|evoker)$/;
const P = (pattern: string, color: string) => ({ pattern: 'minecraft:' + pattern, color });
/** зловещий флаг (Raid.getOminousBannerInstance) — те же свойства, что в творческом инвентаре (assets/tabs.ts; сверяет tests/special.test.ts) */
export const OMINOUS = { id: 'minecraft:white_banner', count: 1, components: { 'minecraft:banner_patterns': [P('rhombus', 'cyan'), P('stripe_bottom', 'light_gray'), P('stripe_center', 'gray'), P('border', 'light_gray'), P('stripe_middle', 'black'), P('half_horizontal', 'light_gray'), P('circle', 'light_gray'), P('border', 'black')], 'minecraft:tooltip_display': { hidden_components: ['minecraft:banner_patterns'] }, 'minecraft:item_name': { translate: 'block.minecraft.ominous_banner' }, 'minecraft:rarity': 'uncommon' } };
/** главарь: зловещий флаг на голове, выпадает всегда */
export const crown = (e: Mob) => { (e.patrol ??= {}).chief = true; e.worn = [null, null, null, OMINOUS]; e.sure = [3]; };
/** кто в каких волнах: номер волны → сколько (RaiderType) */
const BANDS: [string, number[]][] = [['vindicator', [0, 0, 2, 0, 1, 4, 2, 5]], ['evoker', [0, 0, 0, 0, 0, 1, 1, 2]], ['pillager', [0, 4, 3, 3, 4, 4, 4, 2]], ['witch', [0, 0, 0, 0, 3, 0, 0, 1]], ['ravager', [0, 0, 0, 1, 0, 1, 0, 2]]];
/** волн по сложности */
const WAVES = [0, 3, 5, 7], WAIT = 300, NAME = 'event.minecraft.raid', PI = f32(Math.PI);
export const MOST = 5;
/** у разбойника: номер набега и волны; сколько раз замечен без дела вне деревни */
export type Enlisted = { id: number, wave: number, out: number };
type Status = 'on' | 'won' | 'lost' | 'stop';
export type RaidEnv = {
  get: Get, min: () => number, /** верхний блок столбца */ top: (x: number, z: number) => number, /** чанк живой */ live: (cx: number, cz: number) => boolean, diff: () => number, /** правило игры raids; нет — да */ on?: () => boolean, village: (c: number[]) => boolean, /** занятые места деревни не дальше 64 блоков */ taken: (c: number[]) => number[][],
  hero: () => { x: number, y: number, z: number } | null, /** моб ещё в мире; сколько тиков без дела */ here: (e: Mob) => boolean, idle: (e: Mob) => number,
  /** создать; поставить вещи и сделать главарём; посадить верхом */ born: (type: string, at: number[]) => Mob, crown: (e: Mob) => void, arm: (e: Mob, wave: number, odds: number) => void, mount: (e: Mob, v: Mob) => void,
  horn: (x: number, y: number, z: number) => void, /** эффект игроку */ bless: (id: string, ticks: number, amp: number) => void, dice: () => GameRandom };
export type RaidSave = { id: number, at: number[], active: boolean, started: boolean, ticks: number, omen: number, wave: number, cool: number, post: number, total: number, groups: number, status: Status, hero: boolean };
const sq = (a: number[], b: number[]) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2, cell = (e: { x: number, y: number, z: number }) => [Math.floor(e.x), Math.floor(e.y), Math.floor(e.z)], part = (v: number) => f32(Math.max(0, Math.min(1, v)));

export class Raid {
  id: number; at: number[]; active = true; started = false; ticks = 0; /** уровень знака */ omen = 0; /** волн уже было */ wave = 0; cool = WAIT; post = 0; /** здоровье волны, когда пришла */ total = 0; groups: number; status: Status = 'on'; /** игрок убивал разбойников — он и герой */ hero = false;
  private party = 0; private spot: number[] | null = null; private env: RaidEnv; readonly rnd: GameRandom; private all: Raids;
  /** полоска: доля, название, сколько осталось (если мало), видна ли, в набеге ли игрок */ left = 0; name = NAME; few = 0; shown = true; seen = false;
  readonly bands = new Map<number, Set<Mob>>(); readonly leaders = new Map<number, Mob>();
  constructor(all: Raids, env: RaidEnv, id: number, at: number[]) { this.all = all; this.env = env; this.id = id; this.at = at; this.groups = WAVES[env.diff()]; this.rnd = env.dice(); }
  get over() { return this.status === 'won' || this.status === 'lost'; }
  get alive() { let n = 0; for (const l of this.bands.values()) n += l.size; return n; }
  /** чем труднее, тем чаще с чарами (getEnchantOdds) */
  get odds() { return [0, 0, f32(.1), .25, .5, .75][this.omen] ?? 0; }
  private get bonus() { return this.omen > 1; }
  private get more() { return this.bonus ? this.wave <= this.groups : this.wave !== this.groups; }
  private get extra() { return this.wave === this.groups && this.alive === 0 && this.bonus; }
  stop() { this.active = false; this.seen = false; this.status = 'stop'; }
  /** absorbRaidOmen */
  soak(amp: number) { this.omen = Math.max(0, Math.min(MOST, this.omen + amp + 1)); }
  private look() { const p = this.env.hero(); this.seen = !!p && this.all.near(cell(p)) === this; }
  gauge() { let hp = 0; for (const l of this.bands.values()) for (const e of l) hp = f32(hp + Math.max(0, e.hp)); this.left = part(f32(hp / this.total) || 0); }
  /** полоска для BossBars; номер — меньше нуля, чтобы не спутать с мобами */
  get bar(): Barred | null { return this.seen && this.shown && this.status !== 'stop' ? { name: this.name, ...(this.few ? { few: this.few } : {}), color: 'red', notches: 10, left: this.left, reach: Infinity, from: this.at } : null; }

  tick() {
    const { env } = this; if (this.status === 'stop') return;
    if (this.status !== 'on') { if (++this.party >= 600) return this.stop(); if (this.party % 20 === 0) { this.look(); this.shown = true; this.few = 0; if (this.status === 'won') { this.left = 0; this.name = NAME + '.victory.full'; } else this.name = NAME + '.defeat.full'; } return; }
    this.active = env.live(this.at[0] >> 4, this.at[2] >> 4); if (!env.diff()) return this.stop(); this.shown = this.active; if (!this.active) return;
    if (!env.village(this.at)) this.shift(); if (!env.village(this.at)) { if (this.wave > 0) this.status = 'lost'; else this.stop(); }
    if (++this.ticks >= 48000) return this.stop();
    const alive = this.alive; if (alive === 0 && this.more) {
      if (this.cool <= 0) { if (this.cool === 0 && this.wave > 0) { this.cool = WAIT; this.name = NAME; this.few = 0; return; } }
      else {
        let seek = !this.spot && this.cool % 5 === 0; if (this.spot && !env.live(this.spot[0] >> 4, this.spot[2] >> 4)) seek = true; if (seek) this.spot = this.find(8);
        if (this.cool === WAIT || this.cool % 20 === 0) this.look(); this.cool--; this.left = part((WAIT - this.cool) / WAIT);
      }
    }
    if (this.ticks % 20 === 0) { this.look(); this.roll(); this.name = NAME; this.few = alive > 0 && alive <= 2 ? alive : 0; }
    for (let horn = false, tries = 0; this.cool === 0 && (this.wave < this.groups || this.extra) && this.alive === 0;) {
      const at = this.spot ?? this.find(20); if (at) { this.started = true; this.muster(at); if (!horn) { this.blow(at); horn = true; } } else tries++;
      if (tries > 5) { this.stop(); break; }
    }
    if (this.started && !this.more && alive === 0) { if (this.post < 40) this.post++; else { this.status = 'won'; if (this.hero) env.bless('hero_of_the_village', 48000, Math.max(0, this.omen - 1)); } }
  }
  /** moveRaidCenterToNearbyVillageSection */
  private shift() {
    const s = this.at.map(v => v >> 4); let best = Infinity, to: number[] | null = null; for (let z = -2; z <= 2; z++) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) { const c = [s[0] + x, s[1] + y, s[2] + z].map(v => v * 16 + 8), d = sq(c, this.at); if (d < best && this.env.village(c)) { best = d; to = c; } } if (to) this.at = to;
  }
  /** findRandomSpawnPos: чем ближе волна, тем ближе к деревне */
  private find(tries: number): number[] | null {
    const { env, rnd: r } = this, sec = Math.trunc(this.cool / 20), k = f32(f32(f32(.22) * sec) - f32(.24)), n = Math.floor(k), from = f32(r.float() * f32(Math.PI * 2));
    for (let i = 0; i < tries; i++) {
      const a = f32(from + f32(f32(PI * i) / 8)), x = this.at[0] + Math.floor(f32(f32(mcos(a) * 32) * k)) + r.int(3) * n, z = this.at[2] + Math.floor(f32(f32(msin(a) * 32) * k)) + r.int(3) * n, y = env.top(x, z) + 1;
      if (Math.abs(y - this.at[1]) > 96 || env.village([x, y, z]) && sec > 7 || !this.loaded(x, z)) continue; if (placed('ravager', env.get, x, y, z) || /^minecraft:snow\[/.test(env.get(x, y - 1, z) ?? '') && !env.get(x, y, z)) return [x, y, z];
    } return null;
  }
  private loaded(x: number, z: number) { for (let cx = x - 10 >> 4; cx <= x + 10 >> 4; cx++) for (let cz = z - 10 >> 4; cz <= z + 10 >> 4; cz++) if (!this.env.live(cx, cz)) return false; return true; }
  /** spawnGroup */
  private muster(at: number[]) {
    const { env, rnd: r } = this, n = this.wave + 1, extra = this.extra, d = env.diff(); this.total = 0; let boss = false;
    for (const [type, l] of BANDS) {
      const odd = /^(vindicator|pillager)$/.test(type) ? d === 1 ? r.int(2) : d === 2 ? 1 : 2 : type === 'witch' ? d === 1 || n <= 2 || n === 4 ? 0 : 1 : type === 'ravager' && d !== 1 && extra ? 1 : 0;
      for (let i = 0, all = l[extra ? this.groups : n] + (odd > 0 ? r.int(odd + 1) : 0); i < all; i++) {
        const e = this.recruit(type, n, at, !boss && LEADS.test(type)); if (LEADS.test(type)) boss = true;
        if (type === 'ravager') { const who = n === WAVES[2] ? 'pillager' : n >= WAVES[3] ? i ? 'vindicator' : 'evoker' : ''; if (who) { const o = this.recruit(who, n, at, false); o.x = at[0] + .5; o.y = at[1]; o.z = at[2] + .5; env.mount(o, e); } }
      }
    }
    this.spot = null; this.wave = n; this.gauge();
  }
  private recruit(type: string, wave: number, at: number[], boss: boolean) { const e = this.env.born(type, [at[0] + .5, at[1] + 1, at[2] + .5]); if (boss) { this.env.crown(e); this.leaders.set(wave, e); } this.join(e, wave); this.env.arm(e, wave, this.odds); return e; }
  /** joinRaid; fresh — считать его здоровье (вернулся из спящего куска — нет) */
  join(e: Mob, wave = this.wave, fresh = true) { let l = this.bands.get(wave); if (!l) this.bands.set(wave, l = new Set()); for (const o of l) if (o.id === e.id) l.delete(o); l.add(e); if (fresh) { this.total = f32(this.total + e.hp); e.raid = { id: this.id, wave, out: 0 }; } this.gauge(); }
  /** removeFromRaid */
  drop(e: Mob, gone: boolean) { const l = e.raid && this.bands.get(e.raid.wave); if (!l?.delete(e)) return; if (gone) this.total = f32(this.total - e.hp); e.raid = undefined; this.gauge(); }
  /** updateRaiders: ушёл далеко, пропал или давно без дела вне деревни — больше не считается */
  private roll() {
    const out: Mob[] = []; for (const l of this.bands.values()) for (const e of l) {
      const c = cell(e); if (!this.env.here(e) || sq(c, this.at) >= 12544) out.push(e); else if (e.tickCount > 600) { if (!this.env.village(c) && this.env.idle(e) > 2400) e.raid!.out++; if (e.raid!.out >= 30) out.push(e); } }
    for (const e of out) { const w = e.raid?.wave ?? 0; this.drop(e, true); if (e.patrol?.chief) this.leaders.delete(w); }
  }
  /** рог: слышен с той стороны, откуда идут */
  private blow(at: number[]) { this.rnd.long(); const p = this.env.hero(); if (!p) return; const x = at[0] + .5 - p.x, z = at[2] + .5 - p.z, d = Math.sqrt(x * x + z * z); if (d <= 64 || this.seen) this.env.horn(d ? p.x + 13 / d * x : p.x, p.y, d ? p.z + 13 / d * z : p.z); }
  save(): RaidSave { const { id, at, active, started, ticks, omen, wave, cool, post, total, groups, status, hero } = this; return { id, at, active, started, ticks, omen, wave, cool, post, total, groups, status, hero }; }
}

export class Raids {
  readonly list: Raid[] = []; private next = 1; private env: RaidEnv;
  constructor(env: RaidEnv) { this.env = env; }
  get busy() { return this.list.length > 0; }
  tick() { if (this.env.on?.() === false) for (const r of this.list) r.stop(); for (const r of [...this.list]) if (r.status === 'stop') this.list.splice(this.list.indexOf(r), 1); else r.tick(); }
  get(id?: number) { return id === undefined ? undefined : this.list.find(r => r.id === id); }
  /** набег, в котором он участвует; active — идёт ли сейчас (hasActiveRaid) */
  of(e: Mob) { return e.raid ? this.get(e.raid.id) : undefined; }
  active(e: Mob) { const r = this.of(e); return r?.active ? r : undefined; }
  /** getRaidAt: ближайший не дальше 96 блоков */
  near(c: number[]) { let best = 9216, got: Raid | undefined; for (const r of this.list) { const d = sq(r.at, c); if (r.active && d < best) { best = d; got = r; } } return got; }
  /** Raids.canJoinRaid */
  fit(e: Mob) { return e.hp > 0 && !e.loner && this.env.idle(e) <= 2400; }
  /** createOrExtendRaid: знак набега сработал */
  call(at: number[], amp: number) {
    if (!this.env.diff() || this.env.on?.() === false) return; const l = this.env.taken(at), c = l.length ? [0, 1, 2].map(i => Math.floor(l.reduce((s, p) => s + p[i], 0) * (1 / l.length))) : at; let r = this.near(c); if (!r) this.list.push(r = new Raid(this, this.env, ++this.next, c)); if (!r.started || r.omen < MOST) r.soak(amp); return r;
  }
  /** умер (Raider.die) */
  died(e: Mob, byPlayer: boolean) { const r = this.of(e); if (!r) return; if (e.patrol?.chief) r.leaders.delete(e.raid!.wave); if (byPlayer) r.hero = true; r.drop(e, false); }
  /** вернулся из спящего куска или из сохранения */
  back(e: Mob) { const r = this.of(e); if (!r) { e.raid = undefined; return; } r.join(e, e.raid!.wave, false); if (e.patrol?.chief) r.leaders.set(e.raid!.wave, e); }
  *bars(): Generator<[{ id: number }, Barred | null]> { for (const r of this.list) yield [{ id: -r.id }, r.bar]; }
  save() { return this.list.filter(r => r.status !== 'stop').map(r => r.save()); }
  load(l: RaidSave[] = []) { this.list.length = 0; this.next = 1; for (const s of l) { const r = new Raid(this, this.env, s.id, s.at); Object.assign(r, s); this.next = Math.max(this.next, s.id); this.list.push(r); } }
}
