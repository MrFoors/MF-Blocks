// Здоровье, сытость и воздух игрока в выживании — как в игре (код 26.3):
// LivingEntity.hurtServer (неуязвимость после удара: 20 тиков, за первые 10 проходит только урон сильнее прошлого — разница),
// Player.hurtServer / actuallyHurt (броня — gear.ts; без поглощения), FoodData.tick и ServerPlayer.tickRegeneration на мирной сложности
// (голода нет: сытость сама восполняется, здоровье — +1 в секунду и ещё от насыщения). Воздух: 300 тиков, под водой −1 за тик,
// на −20 — урон 2 и снова 0; над водой +4 за тик.

/** вид урона (damage_type в игре); EXH — истощение от него (поле exhaustion в data/minecraft/damage_type/*.json) */
export type Src = 'fall' | 'inFire' | 'onFire' | 'lava' | 'hotFloor' | 'cactus' | 'drown' | 'inWall' | 'campfire' | 'sweetBerryBush' | 'stalagmite' | 'arrow' | 'trident' | 'explosion';
const EXH: Partial<Record<Src, number>> = { inFire: .1, lava: .1, hotFloor: .1, cactus: .1, campfire: .1, sweetBerryBush: .1, arrow: .1, trident: .1, explosion: .1 };
export const MAX_AIR = 300;

export class Life {
  hp = 20; max = 20; food = 20; sat = 5; exh = 0; private foodTimer = 0; air = MAX_AIR;
  cooldown = 0; lastHurt = 0; hurtTime = 0; hurtDuration = 10; ticks = 0; deathTime = 0;
  last: Src | null = null; // от чего последний урон (надпись на экране смерти)
  get dead() { return this.hp <= 0; }

  hurt(src: Src, dmg: number) {
    if (this.dead || !(dmg > 0)) return false; // Player.hurtServer: урон 0 — не ранит
    if (this.cooldown > 10) { // ещё неуязвим: проходит только сильнее прошлого, и только разница
      if (dmg <= this.lastHurt) return false;
      this.apply(src, dmg - this.lastHurt); this.lastHurt = dmg;
    } else { this.lastHurt = dmg; this.cooldown = 20; this.apply(src, dmg); this.hurtDuration = 10; this.hurtTime = 10; }
    this.last = src; return true;
  }
  /** щит принял удар: урона нет, но неуязвимость началась */
  blocked() { if (this.cooldown <= 10) { this.lastHurt = 0; this.cooldown = 20; } }
  /** броня: сколько урона пройдёт (и её износ) — ставит walk.ts */
  guard: ((src: Src, dmg: number) => number) | null = null;
  private apply(src: Src, dmg: number) { if (this.guard) dmg = this.guard(src, dmg); if (!(dmg > 0)) return; this.addExh(EXH[src] ?? 0); this.hp = Math.max(0, Math.min(this.max, this.hp - dmg)); }
  heal(n: number) { if (this.hp > 0) this.hp = Math.min(this.max, this.hp + n); }
  addExh(a: number) { this.exh = Math.min(this.exh + a, 40); }

  /** ServerPlayer.tick: кулдаун урона — в начале тика */
  tickStart() { if (this.cooldown > 0) this.cooldown--; this.ticks++; if (this.dead) this.deathTime++; }
  /** LivingEntity.baseTick: воздух (глаза в воде, не в пузырьковом столбе; в столбе — восполняется) */
  breathe(eyeInWater: boolean, bubbles: boolean) {
    if (eyeInWater && !bubbles) { this.air--; if (this.air <= -20) { this.air = 0; this.hurt('drown', 2); } }
    else if (this.air < MAX_AIR) this.air = Math.min(this.air + 4, MAX_AIR);
  }
  /** ServerPlayer.tickRegeneration (мирная) — в Player.aiStep, до движения */
  regen() {
    if (this.dead) return;
    if (this.ticks % 20 === 0) { if (this.hp < this.max) this.heal(1); if (this.sat < 20) this.sat += 1; }
    if (this.ticks % 10 === 0 && this.food < 20) this.food++;
  }
  /** FoodData.tick (мирная: сытость не убывает, тратится только насыщение) */
  foodTick() {
    if (this.dead) return;
    if (this.exh > 4) { this.exh -= 4; if (this.sat > 0) this.sat = Math.max(this.sat - 1, 0); }
    const hurt = this.hp > 0 && this.hp < this.max;
    if (this.sat > 0 && hurt && this.food >= 20) {
      if (++this.foodTimer >= 10) { const s = Math.min(this.sat, 6); this.heal(s / 6); this.addExh(s); this.foodTimer = 0; }
    } else if (this.food >= 18 && hurt) {
      if (++this.foodTimer >= 80) { this.heal(1); this.addExh(6); this.foodTimer = 0; }
    } else this.foodTimer = 0;
  }
  /** урон от падения (LivingEntity.calculateFallDamage): безопасно 3 блока, множитель 1 */
  static fallDamage(dist: number, mod: number) { return Math.floor((dist + 1e-6 - 3) * mod); }
}
