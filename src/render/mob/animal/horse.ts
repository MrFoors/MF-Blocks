// Лошадь, осёл, мул (AbstractEquineModel, BabyHorseModel, DonkeyModel, BabyDonkeyModel): окрас и отметины, седло и броня, ест траву, встаёт на дыбы, машет хвостом
import * as THREE from 'three';
import { lerp, state, type Layer, type MobLook, type Skin, type View } from '../view.ts';

const S = state(() => ({ /** опустила голову, встала на дыбы, открыла рот (0…1); хвост: тиков взмаха */ eat: 0, eatO: 0, stand: 0, standO: 0, mouth: 0, mouthO: 0, tail: 0 }));
const EATS = 16, STANDS = 64, MOUTH = 128, RIDDEN = 256, WET = 512, { PI, sin, cos, min, max } = Math;
/** «окрас:отметины:приручена:седло:броня:сундук» (coat в ядре) */
export const horseCoat = (v: Pick<View, 'coat'>) => { const [skin, marks, tame, saddle, armor, pack] = v.coat.split(':'); return { skin, marks, tame: !!tame, saddle: !!saddle, armor, pack: !!pack }; };
/** насколько на дыбах сейчас (pt — доля тика, как у самой модели: иначе камера всадника отъезжает рывками) — всадник отъезжает назад */
export const rearing = (v: View, pt: number) => lerp(pt, S(v).standO, S(v).stand);

const plate = (a: string, m = 'horse_armor'): Layer[] => [{ m, t: 'equipment/horse_body/' + (a === 'golden' ? 'gold' : a), dye: 'armor', lift: 2 }, ...a === 'leather' ? [{ m, t: 'equipment/horse_body/leather_overlay', veil: true, lift: 3 }] : []];
const girth = (type: string): Layer => ({ m: type + '_saddle', t: `equipment/${type}_saddle/saddle`, lift: 4 });
const layers = (type: string) => (v: View): Layer[] => {
  const { skin, marks, saddle, armor } = horseCoat(v), b = v.baby ? '_baby' : '', horse = type === 'horse', bone = /_horse$/.test(type), l: Layer[] = [{ m: horse || bone ? type + b : v.baby ? 'donkey_baby' : type, t: `horse/${horse ? 'horse_' + skin : bone ? 'horse_' + type.replace('_horse', '') : type}${b}` }];
  if (horse && marks) l.push({ m: 'horse' + b, t: `horse/horse_markings_${marks}${b}`, veil: true, lift: 1 });
  if (armor && (horse || bone)) l.push(...plate(armor, bone ? 'undead_horse_armor' : 'horse_armor'));
  if (saddle && !v.baby) l.push(girth(type));
  return l;
};
/** кожаная броня некрашеная — 0xA06540 (DyedItemColor.LEATHER_COLOR) */
const tan = new Map<Skin, Skin>(), tanned = (s: Skin) => { let w = tan.get(s); if (!w) tan.set(s, w = s.map(m => { const n = (m as THREE.MeshLambertMaterial).clone(); n.color.multiply(new THREE.Color(0xa06540)); return n; }) as unknown as Skin); return w; };
const toward = (v: number, on: boolean, k: number) => max(0, min(1, v + ((on ? 1 : 0) - v) * k + (on ? .05 : -.05)));

const look = (type: string): MobLook => ({
  trot: true, layers: layers(type), ahead: [girth(type), ...type === 'horse' || type === 'zombie_horse' ? ['leather', 'copper', 'iron', 'golden', 'diamond', 'netherite'].flatMap(a => plate(a, type === 'horse' ? 'horse_armor' : 'undead_horse_armor')) : []],
  dress: v => {
    const leather = horseCoat(v).armor === 'leather'; for (const [m, s] of v.dyed) m.material = (leather ? tanned(s) : s)[v.red];
    for (const n of ['left_saddle_line', 'right_saddle_line']) if (v.parts[n]) v.parts[n].visible = !!(v.act & RIDDEN); // поводья — только под всадником
    for (const n of ['left_chest', 'right_chest']) if (v.parts[n]) v.parts[n].visible = horseCoat(v).pack;
  },
  tick: v => { // AbstractHorse.tick
    const s = S(v); s.eatO = s.eat; s.standO = s.stand; s.mouthO = s.mouth; s.eat = toward(s.eat, !!(v.act & EATS), .4); s.mouth = toward(s.mouth, !!(v.act & MOUTH), .7);
    if (v.act & STANDS) { s.eat = s.eatO = 0; s.stand = toward(s.stand, true, .4); } else s.stand = max(0, s.stand + (.8 * s.stand ** 3 - s.stand) * .6 - .05);
    if (s.tail && ++s.tail > 8) s.tail = 0; if (!v.dead && Math.random() < .005) s.tail = 1;
  },
  moves: v => { const s = S(v); return !!(s.eat || s.eatO || s.stand || s.standO || s.mouth || s.mouthO || s.tail); },
  pose: (v, { P, pt, pos, spd, age }) => {
    const s = S(v), D = PI / 180, kid = v.baby, foal = kid && /horse$/.test(type), colt = kid && !foal, H = P.head_parts, base = P.head.userData.base, eat = lerp(pt, s.eatO, s.eat), up = lerp(pt, s.standO, s.stand), low = 1 - up, rest = 1 - max(up, eat);
    const turn = max(-20 * D, min(20 * D, P.head.rotation.y)); let nod = P.head.rotation.x + (spd > .2 ? cos(pos * .8) * .15 * spd : 0); P.head.rotation.set(base[3], base[4], base[5]); // голова поворачивается вместе с шеей
    if (colt) nod = -PI / 6; const chew = sin(age) * .05;
    H.rotation.x = up * (PI / 12 + nod) + eat * ((colt ? PI / 2 : 2.1816616) + chew) + rest * (PI / 6 + nod + lerp(pt, s.mouthO, s.mouth) * chew); H.rotation.y = turn * (up + rest);
    if (colt) { H.position.y = lerp(eat, H.position.y, -1.2); H.position.z = lerp(up, H.position.z, -3.6); } else { H.position.y += lerp(eat, lerp(up, 0, foal ? -2 : -8), foal ? 2 : 7); H.position.z = lerp(up, H.position.z, -4); }
    P.body.rotation.x = -PI / 4 * up + low * P.body.rotation.x;
    const lf = P.left_front_leg, rf = P.right_front_leg, lh = P.left_hind_leg, rh = P.right_hind_leg, [dy, dz, bend, lift] = colt ? [1, .5, PI / 3, 0] : foal ? [4, 0, PI / 12, -PI / 3] : [12, 4, PI / 12, -PI / 3];
    lf.position.y -= dy * up; lf.position.z += dz * up; rf.position.y = lf.position.y; rf.position.z = lf.position.z;
    const step = cos((v.act & WET ? .2 : 1) * pos * .6662 + PI) * spd, paw = cos(age * .6 + PI);
    lh.rotation.x = bend * up - step * .5 * low; rh.rotation.x = bend * up + step * .5 * low; lf.rotation.x = (lift + paw) * up + step * .8 * low; rf.rotation.x = (lift - paw) * up - step * .8 * low;
    if (colt) lh.position.y = rh.position.y = lerp(up, lh.position.y, -.3);
    const T = P.tail, q = spd * (kid ? .5 : 1); T.rotation.x = (foal ? -PI / 2 : colt ? -PI / 4 : 0) + PI / 6 + spd * .75; T.position.y += q; T.position.z += q * 2; T.rotation.y = s.tail ? cos(age * .7) : 0;
  },
});
export const horse = look('horse'), donkey = look('donkey'), mule = look('mule'), skeleton_horse = look('skeleton_horse'), zombie_horse = look('zombie_horse');
