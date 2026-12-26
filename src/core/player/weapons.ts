// Оружие игрока (5в): копья (Item.Properties.spear → KineticWeapon, PiercingWeapon), сила удара по перезарядке (Player.attack), булава (MaceItem).
// Мобов пока нет — бить можно вагонетки; то, что игра делает только с живыми (крит, размах меча, удар булавы о землю, износ), — в теме 5е.
import { GEAR } from '../world/gen/items.ts';

/** копьё: hit — тиков на укол, delay — тиков до боевого положения, mul — урон за блок/с; условия [до какого тика, от какой скорости]:
 *  спешить и оттолкнуть — по скорости бегущего, ранить — по скорости сближения */
export type Spear = { hit: number, delay: number, mul: number, dismount: [number, number], push: [number, number], hurt: [number, number] };
const S = (hit: number, delay: number, mul: number, d: number, dv: number, p: number, pv: number, h: number): Spear => ({ hit, delay, mul: Math.fround(mul), dismount: [d, dv], push: [p, pv], hurt: [h, Math.fround(4.6)] });
const PV = Math.fround(5.1);
export const SPEARS: Record<string, Spear> = {
  wooden_spear: S(13, 15, .7, 100, 14, 200, PV, 300), stone_spear: S(15, 14, .82, 90, 13, 180, PV, 275), copper_spear: S(17, 13, .82, 80, 12, 165, PV, 250),
  iron_spear: S(19, 12, .95, 50, 11, 135, PV, 225), golden_spear: S(19, 14, .7, 70, 13, 170, PV, 275), diamond_spear: S(21, 10, 1.075, 60, 10, 130, PV, 200), netherite_spear: S(23, 8, 1.2, 50, 9, 110, PV, 175),
};
/** что делает копьё наперевес: t — тиков с нажатия, me и it — скорости вдоль взгляда (блоков в секунду); null — ничего (KineticWeapon.damageEntities) */
export function charge(s: Spear, t: number, me: number, it: number): { dmg: number, push: boolean } | null {
  if ((t -= s.delay) < 0) return null; const rel = Math.max(0, me - it), ok = ([n, v]: [number, number], sp: number) => t <= n && sp >= v;
  const hurt = ok(s.hurt, rel), push = ok(s.push, me); return hurt || push || ok(s.dismount, me) ? { dmg: hurt ? 1 + Math.floor(rel * s.mul) : 0, push } : null; // 1 — урон руки (getAttributeBaseValue)
}
/** тиков между полными ударами (getCurrentItemAttackStrengthDelay) */
export const attackDelay = (item: string, /** спешка и усталость (Effects.swift) */ swift = 1) => 20 / ((4 + (GEAR[item]?.sp ?? 0)) * swift);
/** насколько готов удар: t — тиков с прошлого (getAttackStrengthScale) */
export const attackScale = (item: string, t: number, swift = 1) => Math.max(0, Math.min(1, t / attackDelay(item, swift)));
/** щит (BlocksAttacks): закрывает через 5 тиков после нажатия; износ — от удара силой 3 и больше: 1 + урон */
export const SHIELD_DELAY = 5, shieldWear = (dmg: number) => dmg < 3 ? 0 : Math.floor(1 + dmg);
/** добавка булавы за падение (MaceItem.getAttackDamageBonus) */
export const maceBonus = (fall: number) => fall <= 1.5 ? 0 : fall <= 3 ? 4 * fall : fall <= 8 ? 12 + 2 * (fall - 3) : 14 + fall;
/** урон удара: k — готовность удара (Player.attack → baseDamageScaleFactor), потом булава */
export const attackDamage = (item: string, k: number, fall = 0, /** сила и слабость (Effects.might) */ might = 0, /** Плотность булавы: + половина урона за уровень и блок падения */ dense = 0) => Math.max(0, 1 + (GEAR[item]?.dm ?? 0) + might) * (.2 + k * k * .8) + (item === 'mace' && fall > 1.5 ? maceBonus(fall) + .5 * dense * fall : 0);
