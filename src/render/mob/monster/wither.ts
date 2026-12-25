// Иссушитель (WitherBossModel, WitherBossRenderer): боковые головы смотрят сами, рёбра и хвост качаются; собранный растёт и мигает белым; в броне — бегущее сияние. Дым из голов
import { sparks, state, type MobLook, type View } from '../view.ts';
import { swirl } from '../skins.ts';

const { PI, cos, sin } = Math, D = PI / 180;
/** что прислало ядро: сколько ещё неуязвим, повороты боковых голов, наклоны */
const S = state(() => ({ from: '', n: [0, 0, 0, 0, 0] })), at = (v: View) => { const s = S(v); if (s.from !== v.coat) { s.from = v.coat; s.n = v.coat.split(',').map(Number); } return s.n; };
export const wither: MobLook = {
  layers: v => { const n = at(v)[0], t = n > 0 && (n > 80 || Math.floor(n / 5) % 2 !== 1) ? 'wither/wither_invulnerable' : 'wither/wither'; return [{ m: 'wither', t, bright: true }, ...v.act & 512 ? [{ m: 'wither_armor', t: 'wither/wither_armor', swirl: true }] : []]; },
  ahead: [{ m: 'wither', t: 'wither/wither', bright: true }, { m: 'wither_armor', t: 'wither/wither_armor', swirl: true }],
  moves: () => true, frame: v => { swirl(); v.obj.scale.setScalar(2 - at(v)[0] / 220 * .5); },
  tick: v => {
    if (v.dead) return; const g = () => (Math.random() + Math.random() + Math.random() - 1.5) * .6, { x, y, z } = v.to, a = v.yaw * D;
    for (const [h, k] of [[3, 0], [2.2, 1.3], [2.2, -1.3]]) sparks.smoke?.(x + .5 + cos(a) * k + g() * .5, y + .5 + h + g() * .5, z + .5 + sin(a) * k + g() * .5);
  },
  pose: (v, { P, age }) => {
    const n = at(v), c = cos(age * .1), rib = (.065 + .05 * c) * PI, turn = (p: string, i: number) => { P[p].rotation.set(n[3 + i] * D, (n[1 + i] - v.yaw) * D, 0); };
    turn('right_head', 0); turn('left_head', 1); P.center_head.rotation.set(v.pitch * D, (v.head - v.yaw) * D, 0);
    P.ribcage.rotation.x = rib; P.tail.position.set(-2, 6.9 + cos(rib) * 10, -.5 + sin(rib) * 10); P.tail.rotation.x = (.265 + .1 * c) * PI;
  },
};
