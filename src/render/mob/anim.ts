// Анимации по кадрам (KeyframeAnimation): числа — из игры (tools/anims.py → public/models/anim). Прибавляются к обычному положению частей
import * as mc from '../../core/assets/mc.ts';
import type { Pose } from './view.ts';

type Anim = { len: number, loop: number, /** часть, что меняет (p — место, r — поворот, s — размер), кадры: время, x, y, z, плавно ли */ ch: [string, 'p' | 'r' | 's', number[][]][] };
const all = new Map<string, Anim | null>();
const get = (n: string) => { if (!all.has(n)) { all.set(n, null); fetch(`models/anim/${n}.json`).then(r => { if (!r.ok) throw Error('anim ' + n); return r.json(); }).then(a => all.set(n, a)).catch(e => { all.delete(n); mc.noteErr(e); }); } return all.get(n); };
const smooth = (t: number, a: number, b: number, c: number, d: number) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t); // Mth.catmullrom

/** sec — сколько секунд идёт; amp — размах 0…1 (applyWalk) */
export function play({ P }: Pose, name: string, sec: number, amp = 1) {
  const A = get(name); if (!A) return; if (A.loop) sec %= A.len;
  for (const [bone, what, f] of A.ch) {
    const p = P[bone]; if (!p) continue; let i = f.findIndex(k => sec <= k[0]); i = Math.max(0, (i < 0 ? f.length : i) - 1); const j = Math.min(f.length - 1, i + 1), a = i === j ? 0 : Math.min(1, Math.max(0, (sec - f[i][0]) / (f[j][0] - f[i][0])));
    const v = [1, 2, 3].map(q => f[j][4] ? smooth(a, f[Math.max(0, i - 1)][q], f[i][q], f[j][q], f[Math.min(f.length - 1, j + 1)][q]) : f[i][q] + a * (f[j][q] - f[i][q])).map(n => n * amp);
    if (what === 'p') { p.position.x += v[0]; p.position.y += v[1]; p.position.z += v[2]; } else if (what === 'r') { p.rotation.x += v[0]; p.rotation.y += v[1]; p.rotation.z += v[2]; } else p.scale.set(1 + v[0], 1 + v[1], 1 + v[2]);
  }
}
