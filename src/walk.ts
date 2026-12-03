// Ходьба от первого лица — физика как в Minecraft Java (её же повторяет Horizon один в один):
// 20 тиков в секунду, картинка между тиками сглаживается. Хитбокс 0.6×1.8, глаза на 1.62, шаг вверх до 0.6.
// Блок с центром (x,y,z) занимает [x-.5, x+.5]; пол (сетка) — на y = -.5.

export const TICK = 50;           // мс
const HW = .3, H = 1.8, EYE = 1.62, STEP = .6;
const GRAVITY = .08, AIR_DRAG = .98, BLOCK_FRICTION = .6;
const WALK = .1, SPRINT = 1.3, JUMP = .42, SPRINT_JUMP = .2;
const FLOOR = -.5;

export type Box = number[]; // [x0,y0,z0,x1,y1,z1] в мире
export type Input = { fwd: number, side: number, jump: boolean, sprint: boolean }; // fwd/side: -1…1, side>0 — влево (как в игре)

export class Walker {
  x = 0; y = 0; z = 0; px = 0; py = 0; pz = 0;   // ноги (центр низа хитбокса); p* — прошлый тик
  vx = 0; vy = 0; vz = 0;
  yaw = 0; pitch = 0;                            // градусы, как в игре: yaw 0 — смотрим на +Z, pitch > 0 — вниз
  onGround = false; sprinting = false; noJumpDelay = 0;
  walkDist = 0; oWalkDist = 0; bob = 0; oBob = 0; fov = 1; oFov = 1;
  boxesAt: (x: number, y: number, z: number) => Box[] | null;
  constructor(boxesAt: (x: number, y: number, z: number) => Box[] | null) { this.boxesAt = boxesAt; }

  place(x: number, y: number, z: number) { this.x = this.px = x; this.y = this.py = y; this.z = this.pz = z; this.vx = this.vy = this.vz = 0; }

  private gather(a: Box): Box[] {
    const out: Box[] = [[a[0] - 2, FLOOR - 100, a[2] - 2, a[3] + 2, FLOOR, a[5] + 2]]; // бесконечный пол
    for (let x = Math.round(a[0]) - 1; x <= Math.round(a[3]) + 1; x++)
      for (let y = Math.round(a[1]) - 1; y <= Math.round(a[4]) + 1; y++)
        for (let z = Math.round(a[2]) - 1; z <= Math.round(a[5]) + 1; z++) {
          const bs = this.boxesAt(x, y, z); if (bs) for (const b of bs) out.push(b);
        }
    return out;
  }

  // как Shapes.collide в игре: по одной оси, коробки, которые пересекаются по двум другим
  private static clip(boxes: Box[], a: Box, ax: number, d: number) {
    if (Math.abs(d) < 1e-7) return 0;
    const o1 = (ax + 1) % 3, o2 = (ax + 2) % 3;
    for (const b of boxes) {
      if (b[o1 + 3] <= a[o1] + 1e-7 || b[o1] >= a[o1 + 3] - 1e-7 || b[o2 + 3] <= a[o2] + 1e-7 || b[o2] >= a[o2 + 3] - 1e-7) continue;
      if (d > 0 && b[ax] >= a[ax + 3] - 1e-7) d = Math.min(d, b[ax] - a[ax + 3]);
      else if (d < 0 && b[ax + 3] <= a[ax] + 1e-7) d = Math.max(d, b[ax + 3] - a[ax]);
    }
    return d;
  }
  private static collide(boxes: Box[], a: Box, m: number[]) {
    const r = [0, 0, 0], c = a.slice();
    const go = (ax: number) => { r[ax] = Walker.clip(boxes, c, ax, m[ax]); c[ax] += r[ax]; c[ax + 3] += r[ax]; };
    go(1); if (Math.abs(m[0]) < Math.abs(m[2])) { go(2); go(0); } else { go(0); go(2); } // как в игре: Y, потом бо́льшая из X/Z
    return r;
  }
  private aabb(): Box { return [this.x - HW, this.y, this.z - HW, this.x + HW, this.y + H, this.z + HW]; }

  private move(m: number[]) {
    const a = this.aabb(), boxes = this.gather([a[0] + Math.min(0, m[0]), a[1] + Math.min(0, m[1]) - STEP, a[2] + Math.min(0, m[2]), a[3] + Math.max(0, m[0]), a[4] + Math.max(0, m[1]) + STEP, a[5] + Math.max(0, m[2])]);
    let r = Walker.collide(boxes, a, m);
    const hitX = r[0] !== m[0], hitZ = r[2] !== m[2], hitY = r[1] !== m[1];
    if ((this.onGround || (hitY && m[1] < 0)) && (hitX || hitZ)) { // шаг на полублок/ступеньку (до 0.6), как в игре
      const up = Walker.collide(boxes, a, [0, STEP, 0])[1];
      const a1 = [a[0], a[1] + up, a[2], a[3], a[4] + up, a[5]];
      const h = Walker.collide(boxes, a1, [m[0], 0, m[2]]);
      const a2 = [a1[0] + h[0], a1[1], a1[2] + h[2], a1[3] + h[0], a1[4], a1[5] + h[2]];
      const down = Walker.collide(boxes, a2, [0, -up + Math.min(0, m[1]), 0])[1];
      if (h[0] * h[0] + h[2] * h[2] > r[0] * r[0] + r[2] * r[2] + 1e-9) r = [h[0], up + down, h[2]];
    }
    this.x += r[0]; this.y += r[1]; this.z += r[2];
    this.onGround = r[1] !== m[1] && m[1] < 0; // как в игре: упёрлись вниз
    if (r[0] !== m[0]) this.vx = 0;
    if (r[2] !== m[2]) this.vz = 0;
    if (r[1] !== m[1]) this.vy = 0;
    const hd = Math.hypot(r[0], r[2]); this.walkDist += hd * .6;
    return r[0] !== m[0] || r[2] !== m[2];
  }

  tick(i: Input) {
    this.px = this.x; this.py = this.y; this.pz = this.z;
    this.oWalkDist = this.walkDist; this.oBob = this.bob; this.oFov = this.fov;
    if (this.noJumpDelay > 0) this.noJumpDelay--;
    if (this.vx * this.vx + this.vz * this.vz < 9e-6) this.vx = this.vz = 0; // как в игре: мелочь гасится
    if (Math.abs(this.vy) < .003) this.vy = 0;
    const fwd = i.fwd * .98, side = i.side * .98;
    this.sprinting = i.sprint && i.fwd >= .8; // бег только вперёд
    if (i.jump) {
      if (this.onGround && this.noJumpDelay === 0) {
        this.vy = JUMP; this.noJumpDelay = 10;
        if (this.sprinting) { const r = this.yaw * Math.PI / 180; this.vx += -Math.sin(r) * SPRINT_JUMP; this.vz += Math.cos(r) * SPRINT_JUMP; } // рывок с бега
      }
    } else this.noJumpDelay = 0;
    // travel: ускорение по земле зависит от скольжения блока, в воздухе — фиксированное
    const fr = this.onGround ? BLOCK_FRICTION * .91 : .91;
    const speed = this.onGround ? WALK * (this.sprinting ? SPRINT : 1) * (.21600002 / BLOCK_FRICTION ** 3) : (this.sprinting ? .025999999 : .02);
    let ix = side, iz = fwd; const l2 = ix * ix + iz * iz;
    if (l2 > 1e-7) {
      if (l2 > 1) { const l = Math.sqrt(l2); ix /= l; iz /= l; }
      ix *= speed; iz *= speed;
      const r = this.yaw * Math.PI / 180, s = Math.sin(r), c = Math.cos(r);
      this.vx += ix * c - iz * s; this.vz += iz * c + ix * s;
    }
    const wall = this.move([this.vx, this.vy, this.vz]);
    if (wall) this.sprinting = false; // упёрся в стену — бег прекращается
    this.vy = (this.vy - GRAVITY) * AIR_DRAG;
    this.vx *= fr; this.vz *= fr;
    // покачивание камеры и поле зрения при беге — как в игре
    const hs = Math.hypot(this.x - this.px, this.z - this.pz);
    this.bob += ((this.onGround ? Math.min(.1, hs) : 0) - this.bob) * .4;
    this.fov += ((this.sprinting ? 1.15 : 1) - this.fov) * .5;
  }

  // положение камеры между тиками (t: 0…1) + покачивание
  view(t: number) {
    const lerp = (a: number, b: number) => a + (b - a) * t;
    const g = -(this.walkDist + (this.walkDist - this.oWalkDist) * (t - 1)), h = lerp(this.oBob, this.bob);
    return {
      x: lerp(this.px, this.x), y: lerp(this.py, this.y) + EYE, z: lerp(this.pz, this.z),
      bobX: Math.sin(g * Math.PI) * h * .5, bobY: -Math.abs(Math.cos(g * Math.PI) * h),
      bobRoll: Math.sin(g * Math.PI) * h * 3, bobPitch: Math.abs(Math.cos(g * Math.PI - .2) * h) * 5,
      fov: lerp(this.oFov, this.fov),
    };
  }
}

// самопроверка физики: node src/walk.ts
if (typeof process !== 'undefined' && process.argv[1]?.endsWith('walk.ts')) {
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
}
