// Крипер: перед взрывом раздувается и мигает белым (CreeperRenderer)
import { lerp, state, type MobLook, type View } from '../view.ts';
import { quadruped } from '../pose.ts';
import { swirl, white } from '../skins.ts';

const S = state(() => ({ /** шипение 0…30 (swell) */ fuse: 0, fuseO: 0, white: false }));
const dress = (v: View) => { if (S(v).white) for (const [m, s] of v.meshes) m.material = white(s); };
export const creeper: MobLook = {
  layers: v => [{ m: 'creeper', t: 'creeper/creeper' }, ...v.act & 512 ? [{ m: 'creeper_armor', t: 'creeper/creeper_armor', swirl: true }] : []], // заряжен — сияние (CreeperPowerLayer)
  pose: quadruped, dress,
  tick: v => { const s = S(v); s.fuseO = s.fuse; s.fuse = Math.max(0, Math.min(30, s.fuse + (v.act & 8 ? 1 : -1))); }, moves: v => S(v).fuse > 0 || !!(v.act & (8 | 512)),
  frame: (v, pt) => {
    if (v.act & 512) swirl(); const s = S(v), g = lerp(pt, s.fuseO, s.fuse) / 28, wob = 1 + Math.sin(g * 100) * g * .01, w = Math.trunc(g * 10) % 2 !== 0, q = Math.min(1, g) ** 4, k = (1 + q * .4) * wob;
    if (w !== s.white) { s.white = w; for (const [m, skin] of v.meshes) m.material = skin[v.red]; dress(v); }
    v.obj.scale.set(k, (1 + q * .1) / wob, k);
  },
};
