// Счастливый гаст (HappyGhastModel): щупальца качаются; в упряжи чуть поджат, очки на лбу, под всадником – на глазах
import type { MobLook } from '../view.ts';

const RIDDEN = 64, COLORS = ['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray', 'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'];
const kit = (c: string) => ({ m: 'happy_ghast_harness', t: `equipment/happy_ghast_body/${c}_harness` });
export const happy_ghast: MobLook = {
  layers: v => v.baby ? [{ m: 'happy_ghast_baby', t: 'ghast/happy_ghast_baby' }] : [{ m: 'happy_ghast', t: 'ghast/happy_ghast' }, ...v.coat ? [kit(v.coat)] : []], ahead: COLORS.map(kit), moves: () => true,
  pose: (v, { P, age }) => {
    for (let i = 0; i < 9; i++) if (P['tentacle' + i]) P['tentacle' + i].rotation.x = .2 * Math.sin(age * .3 + i) + .4; const on = v.coat && !v.baby; if (P.body) P.body.scale.setScalar(on ? .9375 : 1);
    if (P.goggles) { const down = v.act & RIDDEN; P.goggles.rotation.x = down ? 0 : -.7854; P.goggles.position.y = down ? 14 : 9; }
  },
};
