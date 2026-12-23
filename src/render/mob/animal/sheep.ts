// Овца: шерсть своего цвета, подшёрсток, опускает голову, когда ест
import { type MobLook } from '../view.ts';
import { quadruped } from '../pose.ts';
import { dye } from '../skins.ts';

export const sheep: MobLook = {
  layers: v => v.baby ? [{ m: 'sheep_baby', t: 'sheep/sheep_baby' }, { m: 'sheep_wool_baby', t: 'sheep/sheep_wool_baby', dye: 'wool' }]
    : [{ m: 'sheep', t: 'sheep/sheep' }, { m: 'sheep_wool_undercoat', t: 'sheep/sheep_wool_undercoat', dye: 'under' }, { m: 'sheep_wool', t: 'sheep/sheep_wool', dye: 'wool' }],
  dress: v => { // «-» — пострижена; подшёрсток у цветной взрослой виден и после стрижки
    const bare = v.coat[0] === '-', color = (bare ? v.coat.slice(1) : v.coat) || 'white';
    for (const [m, s, k] of v.dyed) { m.visible = k === 'under' ? color !== 'white' : !bare; m.material = dye(s, color)[v.red]; }
  },
  pose: (v, p) => {
    if (v.eat > 0) { // getHeadEatPositionScale, getHeadEatAngleScale
      const t = v.eat, H = p.P.head; H.position.y += (v.baby ? 4.5 : 9) * (t >= 4 && t <= 36 ? 1 : t < 4 ? (t - p.pt) / 4 : -(t - 40 - p.pt) / 4);
      H.rotation.x = Math.PI / 5 + (t > 4 && t <= 36 ? .21991149 * Math.sin((t - 4 - p.pt) / 32 * 28.7) : 0);
    }
    quadruped(v, p);
  },
  moves: v => v.eat > 0,
};
