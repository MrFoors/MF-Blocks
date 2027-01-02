// Достижения (Advancement, PlayerAdvancements, CriteriaTriggers, TreeNodePosition). Без браузера: таблица — gen/feats.ts (tools/feats.ts), окно — client/ui/feats.ts, кто о чём сообщает — client/feats.ts.
// Событие игры — имя и то, что о нём известно (Facts); условие из данных игры проверяется по нему целиком: незнакомое слово в условии — не зачтено (tests/feats.test.ts следит, что таких нет)
import { FEATS } from './gen/feats.ts';
import { charmsOf } from './charms.ts';
import { bare, type It } from './inventory.ts';

type Cond = Record<string, any>;
export type Feat = { id: string, up?: string, icon: { id: string, components?: Cond }, frame?: 'goal' | 'challenge', /** до выполнения не видно */ hidden?: true, bg?: string, /** без всплывающей карточки */ quiet?: true, /** без строки в чате */ mute?: true, xp?: number, crit: Record<string, [string, Cond?]>, /** нет — нужны все; any — любое; иначе из каждой группы хоть одно */ need?: 'any' | string[][] };
/** место: состояние блока рядом с ним, биом, измерение, в каких постройках */
export type Place = { at?: (dx: number, dy: number, dz: number) => string | null | undefined, biome?: string, dim?: string, in?: string[], pos?: number[], /** под ульем дым */ smoke?: boolean, tool?: It | null };
/** о ком речь: игрок, моб, снаряд */
export type Who = { type: string, baby?: boolean, /** порода кошки, волка, лягушки */ variant?: string, gear?: { [slot: string]: It | null | undefined }, /** со знаменем отряда */ captain?: boolean, /** от игрока до него */ away?: number[], place?: Place, /** на чём стоит */ on?: string | null, ride?: { type: string, others: string[] }, /** на кого смотрит */ eyes?: string, /** молния: сколько подожгла */ fires?: number };
export type Facts = { item?: It | null, items?: (It | null)[], player?: Who, entity?: Who, parent?: Who, partner?: Who, place?: Place, /** пройденное по осям */ way?: number[], start?: Place, /** чем убит или ранен */ by?: { type?: string, holds?: It | null, tags: string[] }, dealt?: number, blocked?: boolean, victims?: Who[], /** добил сам игрок, а не падение или огонь после него */ own?: boolean, /** имена: рецепт, таблица добычи, измерение, блок */ name?: string, n?: number, effects?: string[], grid?: (It | null)[] };

const of = (s: string | null | undefined) => bare((s ?? '').split('[')[0]), props = (s: string | null | undefined) => Object.fromEntries((s?.split('[')[1]?.slice(0, -1) ?? '').split(',').map(p => p.split('=')));
const within = (v: number | undefined, r: any) => v !== undefined && (typeof r === 'number' ? v === r : (r.min === undefined || v >= r.min) && (r.max === undefined || v <= r.max));
const every = (c: Cond, rules: Record<string, (v: any) => boolean>) => Object.entries(c).every(([k, v]) => { const f = rules[k]; if (!f) return odd(k); return f(v); });
/** слова условий, которых мы не знаем (для теста) */ export const strange = new Set<string>(); const odd = (k: string) => { strange.add(k); return false; };
const comp = (it: It, k: string) => { const c = it.components as Cond | undefined; return c?.['minecraft:' + k] ?? c?.[k]; };

const thing = (c: Cond, it: It | null | undefined): boolean => !!it && every(c, {
  items: l => l.includes(bare(it.id)), components: o => every(o, { damage: v => (comp(it, 'damage') ?? 0) === v }),
  predicates: o => every(o, { jukebox_playable: () => /^music_disc_/.test(bare(it.id)), enchantments: l => l.every((e: Cond) => every(e, { enchantments: n => !!charmsOf(it)[n as keyof ReturnType<typeof charmsOf>], levels: r => within(charmsOf(it)[e.enchantments as keyof ReturnType<typeof charmsOf>] ?? 0, r) })) }),
});
const block = (c: Cond, s: string | null | undefined): boolean => every(c, { blocks: l => l.includes(of(s)), state: o => { const p = props(s); return Object.entries(o).every(([k, v]) => p[k] === String(v)); } });
const place = (c: Cond, p: Place, dx = 0, dy = 0, dz = 0): boolean => every(c, {
  biomes: v => [v].flat().includes(p.biome), dimension: v => v === p.dim, structures: v => !!p.in?.includes(v), smokey: v => v === !!p.smoke, block: o => block(o, p.at?.(dx, dy, dz)),
  position: o => every(o, { x: r => within(p.pos?.[0], r), y: r => within(p.pos?.[1], r), z: r => within(p.pos?.[2], r) }),
});
const length = (o: Cond, v: number[] | undefined): boolean => !!v && every(o, { x: r => within(Math.abs(v[0]), r), y: r => within(Math.abs(v[1]), r), z: r => within(Math.abs(v[2]), r), horizontal: r => within(Math.hypot(v[0], v[2]), r), absolute: r => within(Math.hypot(...v), r) });
/** условие с «и», «или», «не»; у места — ещё и блок рядом с предметом в руке */
function rule(c: Cond, w: Who | undefined, p: Place | undefined): boolean {
  switch (c.type) {
    case 'all_of': return c.terms.every((t: Cond) => rule(t, w, p)); case 'any_of': return c.terms.some((t: Cond) => rule(t, w, p)); case 'inverted': return !rule(c.term, w, p);
    case 'match_tool': return thing(c.predicate, p?.tool); case 'match_block': { const { type: _, ...b } = c; return block(b, p?.at?.(0, 0, 0)); }
    case 'location_check': return !!p && place(c.predicate, p, c.offsetX, c.offsetY, c.offsetZ); case undefined: return !!w && who(c, w); default: return odd('type:' + c.type);
  }
}
const who = (c: Cond, w: Who): boolean => every(c, {
  entity_type: l => l.includes(w.type), flags: o => every(o, { is_baby: v => v === !!w.baby }), distance: o => length(o, w.away), location: o => !!w.place && place(o, w.place), stepping_on: o => every(o, { block: b => block(b, w.on) }),
  components: o => every(o, { 'cat/variant': v => w.variant === v, 'wolf/variant': v => w.variant === v, 'frog/variant': v => w.variant === v }),
  equipment: o => Object.entries(o).every(([k, v]) => k === 'captain' ? !!w.captain : thing(v as Cond, w.gear?.[k])),
  vehicle: o => !!w.ride && every(o, { entity_type: l => l.includes(w.ride!.type), passenger: q => w.ride!.others.some(t => q.entity_type.includes(t)) }),
  'type_specific/player': o => every(o, { looking_at: q => !!w.eyes && q.entity_type.includes(w.eyes) }), 'type_specific/lightning': o => every(o, { blocks_set_on_fire: r => within(w.fires, r) }),
});
const blow = (c: Cond, b: Facts['by']): boolean => !!b && every(c, { tags: l => l.every((t: Cond) => b.tags.includes(t.id.slice(1)) === t.expected), direct_entity: o => every(o, { entity_type: l => l.includes(b.type), equipment: e => every(e, { mainhand: q => thing(q, b.holds) }) }) });
/** victims, items: каждому условию — свой, без повторов */
const spread = <T>(l: Cond[], from: T[], ok: (c: Cond, v: T) => boolean) => { const left = [...from]; return l.every(c => { const i = left.findIndex(v => ok(c, v)); if (i < 0) return false; left.splice(i, 1); return true; }); };

/** сходится ли событие с условием */
export const fits = (c: Cond | undefined, f: Facts): boolean => !c || every(c, {
  items: l => l.every((q: Cond) => (f.items ?? []).some(it => thing(q, it))), item: q => thing(q, f.item), fired_from_weapon: q => thing(q, f.item),
  player: q => rule(q, f.player, f.player?.place), entity: q => rule(q, f.entity, undefined), child: q => rule(q, f.entity, undefined), parent: q => rule(q, f.parent, undefined), partner: q => rule(q, f.partner, undefined), source: q => rule(q, f.entity, undefined), cause: q => rule(q, f.entity, undefined), projectile: q => rule(q, f.entity, undefined), lightning: q => rule(q, f.entity, undefined),
  bystander: q => (f.victims ?? []).some(v => rule(q, v, undefined)), victims: l => spread(l, f.victims ?? [], (q, v) => rule(q, v, undefined)), unique_entity_types: r => within(new Set(f.victims?.map(v => v.type)).size, r),
  location: q => rule(q, undefined, f.place), start_position: q => !!f.start && place(q, f.start), distance: q => length(q, f.way),
  damage: q => every(q, { type: t => blow(t, f.by), dealt: r => within(f.dealt, r), blocked: v => v === !!f.blocked }), killing_blow: q => blow(q, f.by),
  to: v => v === f.name, recipes: v => [v].flat().includes(f.name), loot_tables: v => [v].flat().includes(f.name), blocks: l => l.includes(f.name), ingredients: l => spread(l, f.grid ?? [], thing),
  level: r => within(f.n, r), count: r => within(f.n, typeof r === 'number' ? { min: r } : r), signal_strength: r => within(f.n, r), num_bees_inside: r => within(f.n, r), effects: o => Object.keys(o).every(e => f.effects?.includes(e)),
});

export const byId = new Map(FEATS.map(f => [f.id, f])), kids = new Map<string, Feat[]>(FEATS.map(f => [f.id, FEATS.filter(k => k.up === f.id)])), roots = FEATS.filter(f => !f.up);
const waits = new Map<string, [Feat, string, Cond?][]>(); for (const f of FEATS) for (const [k, [t, c]] of Object.entries(f.crit)) { const l = waits.get(t); if (l) l.push([f, k, c]); else waits.set(t, [[f, k, c]]); }
/** группы условий: из каждой нужно хоть одно */ export const groups = (f: Feat): string[][] => f.need === 'any' ? [Object.keys(f.crit)] : f.need ?? Object.keys(f.crit).map(k => [k]);

/** что уже сделано: достижение → условие → когда */
export class Feats {
  done: Record<string, Record<string, number>>; /** выполнено целиком */ earned: (f: Feat) => void = () => { }; constructor(done: Feats['done'] = {}) { this.done = done; }
  /** сколько групп закрыто */ count(f: Feat) { const d = this.done[f.id]; return d ? groups(f).filter(g => g.some(k => k in d)).length : 0; }
  has(f: Feat) { return this.count(f) === groups(f).length; }
  /** ждёт ли кто-то такого события: нет — и собирать сведения незачем */
  wants(trigger: string) { return !!waits.get(trigger)?.some(([f, k]) => this.done[f.id]?.[k] === undefined && !this.has(f)); }
  /** случилось: true — что-то зачлось */
  hit(trigger: string, facts: Facts = {}, now = Date.now()) {
    let any = false; for (const [f, k, c] of waits.get(trigger) ?? []) if (this.done[f.id]?.[k] === undefined && !this.has(f) && fits(c, facts)) { (this.done[f.id] ??= {})[k] = now; any = true; if (this.has(f)) this.earned(f); } return any;
  }
  /** что видно в окне (AdvancementVisibilityEvaluator): сделанное и его предки, и не дальше двух шагов за сделанным; скрытое — только сделанное */
  shown(root: Feat): Set<string> {
    const out = new Set<string>(), rule = (f: Feat) => this.has(f) ? 1 : f.hidden ? -1 : 0;
    const walk = (f: Feat, up: number[]): boolean => { const own = this.has(f), line = [rule(f), ...up]; let any = own; for (const k of kids.get(f.id)!) any = walk(k, line) || any; if (any || line.slice(0, 3).find(v => v) === 1) out.add(f.id); return any; };
    walk(root, []); return out;
  }
}

/** место в дереве (TreeNodePosition — раскладка Бухгейма): x — глубина, y — ряд, в клетках 28 × 27 */
export function layout(root: Feat): Map<string, [number, number]> {
  type T = { f: Feat, up: T | null, prev: T | null, i: number, kids: T[], anc: T, thread: T | null, x: number, y: number, mod: number, change: number, shift: number };
  const make = (f: Feat, up: T | null, prev: T | null, i: number, x: number): T => { const t = { f, up, prev, i, kids: [], thread: null, x, y: -1, mod: 0, change: 0, shift: 0 } as unknown as T; t.anc = t; let p: T | null = null; for (const k of kids.get(f.id)!) t.kids.push(p = make(k, t, p, t.kids.length + 1, x + 1)); return t; };
  const left = (t: T) => t.thread ?? t.kids[0] ?? null, right = (t: T) => t.thread ?? t.kids.at(-1) ?? null;
  const apart = (t: T, was: T): T => { if (!t.prev) return was; let ir = t, or = t, il = t.prev, ol = t.up!.kids[0], sir = t.mod, sor = t.mod, sil = il.mod, sol = ol.mod;
    while (right(il) && left(ir)) { il = right(il)!; ir = left(ir)!; ol = left(ol)!; or = right(or)!; or.anc = t; const d = il.y + sil - (ir.y + sir) + 1;
      if (d > 0) { const a = t.up!.kids.includes(il.anc) ? il.anc : was, n = t.i - a.i; if (n) { t.change -= d / n; a.change += d / n; } t.shift += d; t.y += d; t.mod += d; sir += d; sor += d; } sil += il.mod; sir += ir.mod; sol += ol.mod; sor += or.mod; }
    if (right(il) && !right(or)) { or.thread = right(il); or.mod += sil - sor; } else { if (left(ir) && !left(ol)) { ol.thread = left(ir); ol.mod += sir - sol; } was = t; } return was; };
  const first = (t: T) => { if (!t.kids.length) { t.y = t.prev ? t.prev.y + 1 : 0; return; } let a: T | null = null; for (const k of t.kids) { first(k); a = apart(k, a ?? k); } let s = 0, c = 0; for (const k of [...t.kids].reverse()) { k.y += s; k.mod += s; c += k.change; s += k.shift + c; }
    const mid = (t.kids[0].y + t.kids.at(-1)!.y) / 2; if (t.prev) { t.y = t.prev.y + 1; t.mod = t.y - mid; } else t.y = mid; };
  const top = make(root, null, null, 1, 0), out = new Map<string, [number, number]>(); let min = 0; first(top); const second = (t: T, m: number) => { t.y += m; min = Math.min(min, t.y); out.set(t.f.id, [t.x, t.y]); for (const k of t.kids) second(k, m + t.mod); }; second(top, 0);
  for (const p of out.values()) p[1] -= min; return out;
}
