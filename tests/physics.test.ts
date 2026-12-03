// Проверка: npm test
import { Walker } from '../src/engine/physics.ts';

const assert = (c: boolean, m: string) => { if (!c) { console.error('FAIL', m); process.exit(1); } };
const solid = new Set(['0,0,3', '0,1,3', '2,0,0']); // стена из двух блоков впереди и один блок сбоку
const half = new Set(['-2,0,0']);                   // нижний полублок
const w = new Walker((x, y, z) => solid.has(`${x},${y},${z}`) ? [[x - .5, y - .5, z - .5, x + .5, y + .5, z + .5]] : half.has(`${x},${y},${z}`) ? [[x - .5, y - .5, z - .5, x + .5, y, z + .5]] : null);
w.place(0, -.5, 0);
for (let i = 0; i < 5; i++) w.tick({ fwd: 0, side: 0, jump: false, sprint: false });
assert(w.onGround && Math.abs(w.y + .5) < 1e-6, 'стоим на полу');
for (let i = 0; i < 60; i++) w.tick({ fwd: 1, side: 0, jump: false, sprint: false });
assert(w.z < 2.5 - .3 + 1e-6 && w.z > 2.1, 'стена остановила: z=' + w.z);
// скорость ходьбы ≈ 4.317 блока/с, бега ≈ 5.612 (как в игре)
const speed = (sprint: boolean) => { const v = new Walker(() => null); v.place(0, -.5, 0); v.tick({ fwd: 0, side: 0, jump: false, sprint }); for (let i = 0; i < 40; i++) v.tick({ fwd: 1, side: 0, jump: false, sprint }); const z0 = v.z; for (let i = 0; i < 20; i++) v.tick({ fwd: 1, side: 0, jump: false, sprint }); return v.z - z0; };
const ws = speed(false), rs = speed(true);
assert(Math.abs(ws - 4.317) < .05, 'ходьба ' + ws.toFixed(3)); assert(Math.abs(rs - 5.612) < .05, 'бег ' + rs.toFixed(3));
// прыжок: высота ≈ 1.2522
const j = new Walker(() => null); j.place(0, -.5, 0); for (let i = 0; i < 3; i++) j.tick({ fwd: 0, side: 0, jump: false, sprint: false });
let top = -1; for (let i = 0; i < 30; i++) { j.tick({ fwd: 0, side: 0, jump: i === 0, sprint: false }); top = Math.max(top, j.y + .5); }
assert(Math.abs(top - 1.2522) < .01, 'прыжок ' + top.toFixed(4));
// на полублок заходим без прыжка, на целый — нет
const s = new Walker((x, y, z) => half.has(`${x},${y},${z}`) ? [[x - .5, y - .5, z - .5, x + .5, y, z + .5]] : null);
s.place(-.5 + .3 + .01 - 1, -.5, 0); s.yaw = 90; // смотрим на -X
let maxY = -1; for (let i = 0; i < 20; i++) { s.tick({ fwd: 1, side: 0, jump: false, sprint: false }); maxY = Math.max(maxY, s.y); }
assert(Math.abs(maxY - 0) < 1e-6, 'зашёл на полублок: y=' + maxY);
// на целый блок без прыжка не зайти
const f = new Walker((x, y, z) => x === -2 && y === 0 && z === 0 ? [[-2.5, -.5, -.5, -1.5, .5, .5]] : null);
f.place(-1.19, -.5, 0); f.yaw = 90; let fy = -1; for (let i = 0; i < 20; i++) { f.tick({ fwd: 1, side: 0, jump: false, sprint: false }); fy = Math.max(fy, f.y); }
assert(fy < -.49 && f.x > -1.21, 'на целый блок не залез: y=' + fy);
console.log(`ok: ходьба ${ws.toFixed(3)} б/с, бег ${rs.toFixed(3)} б/с, прыжок ${top.toFixed(4)}`);
