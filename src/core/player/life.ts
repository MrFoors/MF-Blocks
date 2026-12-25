// Здоровье, сытость и воздух игрока в выживании — как в игре (код 26.3):
// LivingEntity.hurtServer (неуязвимость после удара: 20 тиков, за первые 10 проходит только урон сильнее прошлого — разница),
// Player.hurtServer / actuallyHurt (броня — gear.ts; без поглощения), FoodData.tick — голод по сложности (на мирной сытость и здоровье
// восполняются сами: ServerPlayer.tickRegeneration), Player.giveExperiencePoints — опыт и уровни. Воздух: 300 тиков, под водой −1 за тик,
// на −20 — урон 2 и снова 0; над водой +4 за тик.

/** вид урона (damage_type в игре); EXH — истощение от него (поле exhaustion в data/minecraft/damage_type/*.json) */
export type Src = 'fall' | 'inFire' | 'onFire' | 'lava' | 'hotFloor' | 'cactus' | 'drown' | 'inWall' | 'campfire' | 'sweetBerryBush' | 'stalagmite' | 'arrow' | 'trident' | 'explosion' | 'starve' | 'mob' | 'magic' | 'fallingAnvil' | 'fallingStalactite';
/** сложность: 0 мирная, 1 лёгкая, 2 нормальная, 3 сложная */
export type Difficulty = 0 | 1 | 2 | 3;
/** что помнится между прогулками */
export type Saved = { hp: number, food: number, sat: number, exh: number, lvl: number, xp: number, /** счёт — все набранные очки опыта */ score: number, /** эффекты: сколько тиков осталось */ eff?: Record<string, number> };
const EXH: Partial<Record<Src, number>> = { inFire: .1, lava: .1, hotFloor: .1, cactus: .1, campfire: .1, sweetBerryBush: .1, arrow: .1, trident: .1, explosion: .1, mob: .1, fallingAnvil: .1, fallingStalactite: .1 };
export const MAX_AIR = 300;

const f = Math.fround;

export class Life {
  hp = 20; max = 20; food = 20; sat = 5; exh = 0; private foodTimer = 0; air = MAX_AIR;
  cooldown = 0; lastHurt = 0; hurtTime = 0; hurtDuration = 10; ticks = 0; deathTime = 0;
  /** сложность мира */ diff: Difficulty = 2; /** уровень и доля до следующего */ lvl = 0; xp = 0; score = 0;
  last: Src | null = null; // от чего последний урон (надпись на экране смерти)
  get dead() { return this.hp <= 0; }
  /** эффекты (MobEffect) 1 уровня: яд, голод, замедление, слабость — сколько тиков осталось; новый такой же — только если дольше */
  eff: Record<string, number> = {}; affect(id: string, ticks: number) { if (!this.dead && ticks > (this.eff[id] ?? 0)) this.eff[id] = ticks; }
  /** замедление — −15 % скорости (атрибут) */
  get pace() { return this.eff.slowness ? .85 : 1; }

  /** ранило (не в неуязвимости) или умер — звук */ onHurt: ((src: Src) => void) | null = null;
  hurt(src: Src, dmg: number) {
    if (this.dead || !(dmg > 0)) return false; // Player.hurtServer: урон 0 — не ранит
    if (this.cooldown > 10) { // ещё неуязвим: проходит только сильнее прошлого, и только разница
      if (dmg <= this.lastHurt) return false;
      this.apply(src, dmg - this.lastHurt); this.lastHurt = dmg;
    } else { this.lastHurt = dmg; this.cooldown = 20; this.apply(src, dmg); this.hurtDuration = 10; this.hurtTime = 10; if (!this.dead) this.onHurt?.(src); }
    if (this.dead) this.onHurt?.(src);
    this.last = src; return true;
  }
  /** щит принял удар: урона нет, но неуязвимость началась */
  blocked() { if (this.cooldown <= 10) { this.lastHurt = 0; this.cooldown = 20; } }
  /** броня: сколько урона пройдёт (и её износ) — ставит walk.ts */
  guard: ((src: Src, dmg: number) => number) | null = null;
  private apply(src: Src, dmg: number) { if (this.guard) dmg = this.guard(src, dmg); if (!(dmg > 0)) return; this.addExh(EXH[src] ?? 0); this.hp = Math.max(0, Math.min(this.max, this.hp - dmg)); }
  heal(n: number) { if (this.hp > 0) this.hp = Math.min(this.max, this.hp + n); }
  addExh(a: number) { this.exh = Math.min(f(this.exh + f(a)), 40); }
  save(): Saved { return { hp: this.hp, food: this.food, sat: this.sat, exh: this.exh, lvl: this.lvl, xp: this.xp, score: this.score, eff: { ...this.eff } }; }
  load(s: Partial<Saved> | null) { const n = (v: unknown, a: number, b: number, d: number) => typeof v === 'number' && Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d; if (!s || !(n(s.hp, 0, 20, 0) > 0)) return;
    this.hp = n(s.hp, 0, 20, 20); this.food = Math.round(n(s.food, 0, 20, 20)); this.sat = n(s.sat, 0, this.food, 5); this.exh = n(s.exh, 0, 40, 0); this.lvl = Math.floor(n(s.lvl, 0, 1e6, 0)); this.xp = n(s.xp, 0, .9999, 0); this.score = n(s.score, 0, 2 ** 31, 0); for (const k of ['poison', 'hunger', 'slowness', 'weakness', 'wither', /** иссушение II */ 'wither2', 'regeneration']) { const t = Math.floor(n(s.eff?.[k], 0, 1e5, 0)); if (t) this.eff[k] = t; } }
  /** FoodData.eat */
  eat(food: number, sat: number) { this.food = Math.min(20, this.food + food); this.sat = Math.max(0, Math.min(this.food, f(this.sat + sat))); }
  /** хватает ли сил бежать (hasEnoughFood) */
  get canRun() { return this.food > 6; }
  /** очков до следующего уровня (getXpNeededForNextLevel) */
  get need() { const l = this.lvl; return l >= 30 ? 112 + (l - 30) * 9 : l >= 15 ? 37 + (l - 15) * 5 : 7 + l * 2; }
  giveXp(n: number) { this.score += n; this.xp = f(this.xp + f(n / this.need)); while (this.xp >= 1) { this.xp = f(f(this.xp - 1) * this.need); this.lvl++; this.xp = f(this.xp / this.need); } }

  /** ServerPlayer.tick: кулдаун урона — в начале тика */
  tickStart() { if (this.cooldown > 0) this.cooldown--; this.ticks++;
    if (!this.dead) for (const k in this.eff) { const n = this.eff[k]; if (k === 'poison' && n % 25 === 0 && this.hp > 1) this.hurt('magic', 1); else if (k === 'wither' && n % 40 === 0) this.hurt('magic', 1); else if (k === 'wither2') { if (n % 20 === 0) this.hurt('magic', 1); } else if (k === 'regeneration') { if (n % 50 === 0) this.heal(1); } else if (k === 'hunger') this.addExh(.005); if (n <= 1) delete this.eff[k]; else this.eff[k] = n - 1; } // яд не убивает
    if (this.dead) this.deathTime++; }
  /** LivingEntity.baseTick: воздух (глаза в воде, не в пузырьковом столбе; в столбе — восполняется) */
  breathe(eyeInWater: boolean, bubbles: boolean) {
    if (eyeInWater && !bubbles) { if (this.eff.breath_of_the_nautilus) return; /* верхом на наутилусе воздух не тратится (и не копится) */ this.air--; if (this.air <= -20) { this.air = 0; this.hurt('drown', 2); } }
    else if (this.air < MAX_AIR) this.air = Math.min(this.air + 4, MAX_AIR);
  }
  /** ServerPlayer.tickRegeneration (мирная) — в Player.aiStep, до движения */
  regen() {
    if (this.dead || this.diff) return;
    if (this.ticks % 20 === 0) { if (this.hp < this.max) this.heal(1); if (this.sat < 20) this.sat += 1; }
    if (this.ticks % 10 === 0 && this.food < 20) this.food++;
  }
  /** FoodData.tick (на мирной сытость не убывает, тратится только насыщение) */
  foodTick() {
    if (this.dead) return;
    if (this.exh > 4) { this.exh = f(this.exh - 4); if (this.sat > 0) this.sat = Math.max(f(this.sat - 1), 0); else if (this.diff) this.food = Math.max(this.food - 1, 0); }
    const hurt = this.hp > 0 && this.hp < this.max;
    if (this.sat > 0 && hurt && this.food >= 20) {
      if (++this.foodTimer >= 10) { const s = Math.min(this.sat, 6); this.heal(f(s / 6)); this.addExh(s); this.foodTimer = 0; }
    } else if (this.food >= 18 && hurt) {
      if (++this.foodTimer >= 80) { this.heal(1); this.addExh(6); this.foodTimer = 0; }
    } else if (this.food <= 0) { // голодает: на лёгкой — до 10 здоровья, на нормальной — до 1, на сложной — до смерти
      if (++this.foodTimer >= 80) { if (this.hp > 10 || this.diff === 3 || this.hp > 1 && this.diff === 2) this.hurt('starve', 1); this.foodTimer = 0; }
    } else this.foodTimer = 0;
  }
}
