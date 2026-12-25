// Лодки и плоты (AbstractBoatRenderer, BoatModel, RaftModel): гребут вёсла, от удара и на пузырьках качаются; воды внутри лодки не видно
import * as THREE from 'three';
import { sound } from '../../../client/sound.ts';
import { boats } from '../../../core/entity/vehicle/boat.ts';
import { T, lerp, state, type MobLook } from '../view.ts';

const { PI, sin } = Math, S = state(() => ({ row: [0, 0], on: [false, false], hurt: 0, harm: 0, shake: 0, tilt: 0, tiltO: 0 }));
const UP = T(0, .375, 0), MODEL = new THREE.Matrix4().makeScale(-1, -1, 1).multiply(new THREE.Matrix4().makeRotationY(PI / 2)).multiply(new THREE.Matrix4().makeScale(1 / 16, 1 / 16, 1 / 16)), M = new THREE.Matrix4(), DIAG = new THREE.Vector3(1, 0, 1).normalize();
/** заплатка пишет только глубину — после всех непрозрачных блоков, до воды (RenderTypes.waterMask) */
const mask = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }), /** BoatModel.createWaterPatch: пространство между бортами */ HOLD = new THREE.BoxGeometry(28, 16, 3).translate(0, -1, -1.5).rotateX(PI / 2).translate(0, -3, 1);
const look: MobLook = {
  layers: v => { const raft = /raft$/.test(v.type), chest = /_chest_/.test(v.type) ? 'chest_' : ''; return [{ m: chest + (raft ? 'raft' : 'boat'), t: `${chest}boat/${raft ? 'bamboo' : v.type.replace(/(_chest)?_boat$/, '')}` }]; },
  built: v => { if (/raft$/.test(v.type)) return; const m = new THREE.Mesh(HOLD, mask); m.name = 'mask'; m.renderOrder = 3; v.inner.add(m); },
  tick: v => {
    const s = S(v); s.hurt = v.act >> 10 & 15; s.harm = v.act >> 14 & 127; s.tiltO = s.tilt; s.shake = Math.max(0, Math.min(1, s.shake + (v.act & 512 ? .05 : -.1))); s.tilt = 10 * sin(.5 * v.age) * s.shake;
    for (let i = 0; i < 2; i++) { s.on[i] = !!(v.act & (i ? 8 : 4)); if (!s.on[i]) { s.row[i] = 0; continue; }
      if (s.row[i] % (2 * PI) <= PI / 4 && (s.row[i] + PI / 8) % (2 * PI) >= PI / 4) { const a = v.yaw * PI / 180, k = i ? -1 : 1, p = v.obj.position; sound(v.act & 64 ? 'entity.boat.paddle_land' : 'entity.boat.paddle_water', 1, .8 + .4 * Math.random(), [p.x + .5 + Math.cos(a) * k, p.y + .5, p.z + .5 + Math.sin(a) * k]); }
      s.row[i] += PI / 8; }
  },
  frame: (v, pt) => {
    const s = S(v), h = s.hurt - pt, m = M.copy(UP); if (h > 0) m.multiply(new THREE.Matrix4().makeRotationX(sin(h) * h * Math.max(0, s.harm - pt) / 10 * (v.act & 32 ? -1 : 1) * PI / 180)); const t = lerp(pt, s.tiltO, s.tilt); if (t && !(v.act & 128)) m.multiply(new THREE.Matrix4().makeRotationAxis(DIAG, t * PI / 180));
    v.inner.matrix.copy(m).multiply(MODEL); const q = v.inner.getObjectByName('mask'); if (q) q.visible = !(v.act & 128);
  },
  pose: (v, { P, pt }) => { const s = S(v); for (const [i, n] of ['left_paddle', 'right_paddle'].entries()) { const p = P[n]; if (!p) continue; const a = s.on[i] ? lerp(pt, s.row[i] - PI / 8, s.row[i]) : 0, y = lerp((sin(-a + 1) + 1) / 2, -PI / 4, PI / 4); p.rotation.x = lerp((sin(-a) + 1) / 2, -PI / 3, -PI / 12); p.rotation.y = i ? PI - y : y; } },
  moves: v => { const s = S(v); return !!(v.act >> 10 & 2047 || v.act & 12 || v.act & 512 || s.shake); },
};
export const boatLooks: Record<string, MobLook> = Object.fromEntries(Object.keys(boats).map(n => [n, look]));
