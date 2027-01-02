// Ходьба от первого лица — физика как в Minecraft Java (её же повторяет Horizon один в один):
// 20 тиков в секунду, картинка между тиками сглаживается. Хитбокс 0.6×1.8, глаза на 1.62, шаг вверх до 0.6 — как в игре
// (режим от первого лица потом пойдёт на настоящие серверы — всё как у игрока Java). Красться (Shift): 0.6×1.5, глаза 1.27, скорость ×0.3, с края не падает.
// Лестницы, лианы, строительные леса — лазить; вода и лава — плавать; лёд (три вида), слизь, песок душ, мёд, паутина — как в игре.
// Чары снаряжения: проворство (быстрее крадёшься), скорость души, подводная ходьба.
// Полёт как в творческом: двойной прыжок — вкл/выкл, прыжок — вверх, «вниз» (Shift) — вниз, коснулся земли — полёт выключается.
// Блок с центром (x,y,z) занимает [x-.5, x+.5]; пол (сетка) — на y = -.5.

import { ABYSS } from '../entity/base.ts';
import { GEYSER, jet, thrown } from '../world/geyser.ts';
import { fluidOf, flowVec, lava, solid } from '../world/fluid.ts';
import { Effects } from './effects.ts';
import { slide } from '../world/honey.ts';
import { fallDamage } from '../world/landing.ts';
import { Life, type Src } from './life.ts';

export const TICK = 50;           // мс
export const HW = .3, H = 1.8, EYE = 1.62, H_SNEAK = 1.5, EYE_SNEAK = 1.27, STEP = .6;
const GRAVITY = .08, AIR_DRAG = .98, BLOCK_FRICTION = .6, SNEAK = .3;
// скольжение и скорость блока под ногами, прыжок с мёда — как в игре
const FRICTION: Record<string, number> = { ice: .98, packed_ice: .98, frosted_ice: .98, blue_ice: .989, slime_block: .8 };
const SPEED: Record<string, number> = { soul_sand: .4, honey_block: .4 };
// Blocks: isSuffocating — never (стекло, листва, медные решётки, корни мангров) и always (неполные, но душат)
const NOT_SUFFOCATING = /^(glass|tinted_glass|[a-z_]+_stained_glass|[a-z_]+_leaves|mangrove_roots|([a-z]+_)*copper_grate|moving_piston)$/, SUFFOCATING = /^(farmland|soul_sand|dirt_path|mud)$/;
const CLIMB = /^(ladder|vine|scaffolding|twisting_vines(_plant)?|weeping_vines(_plant)?|cave_vines(_plant)?)$/;
const WALK = .1, SPRINT = 1.3, JUMP = .42, SPRINT_JUMP = .2;
const FLOOR = -.5;
// синус как в игре (Mth.sin): таблица на 65536 значений во float — иначе за десятки тиков набегает разница в тысячные блока
const SIN = new Float32Array(65536); for (let i = 0; i < 65536; i++) SIN[i] = Math.sin(i * Math.PI * 2 / 65536);
const RAD = Math.fround(Math.PI / 180), msin = (deg: number) => SIN[Math.trunc(Math.fround(deg * RAD) * 10430.378350470453) & 65535], mcos = (deg: number) => SIN[Math.trunc(Math.fround(deg * RAD) * 10430.378350470453 + 16384) & 65535];
const FLY = .05, FLY_V = .15, DOUBLE = 7; // скорость полёта (бег — ×2), толчок вверх/вниз за тик, окно двойного прыжка (тики) — как в игре

export type Box = number[]; // [x0,y0,z0,x1,y1,z1] в мире
export type Input = { fwd: number, side: number, jump: boolean, sprint: boolean, /** автопрыжок включён */ auto?: boolean, down?: boolean, sneak?: boolean, using?: boolean, /** натянутый лук сужает обзор (getFieldOfViewModifier) */ zoom?: number, /** смотрит в подзорную трубу */ scope?: boolean }; // using — ест, натягивает лук, держит щит: шаг ×0.2 // fwd/side: -1…1, side>0 — влево (как в игре); down — вниз в полёте; sneak — красться

/** теги combination_step_sound_blocks и inside_step_sound_blocks */
const STEP_BOTH = /_carpet$|^(snow|nether_sprouts|warped_roots|crimson_roots|resin_clump)$/, STEP_IN = /^(powder_snow|sculk_vein|glow_lichen|lily_pad|small_amethyst_bud|pink_petals|wildflowers|leaf_litter)$/;
export class Walker {
  x = 0; y = 0; z = 0; px = 0; py = 0; pz = 0;   // ноги (центр низа хитбокса); p* — прошлый тик
  vx = 0; vy = 0; vz = 0;
  yaw = 0; pitch = 0;                            // градусы, как в игре: yaw 0 — смотрим на +Z, pitch > 0 — вниз
  // снаряжение (потом — с сервера): уровни чар как в игре
  ench = { swiftSneak: 0, soulSpeed: 0, depthStrider: 0 }; // проворство (поножи), скорость души и подводная ходьба (ботинки)
  speedAttr = WALK; // скорость игрока (атрибут movement_speed, без эффектов)
  sneakAttr = SNEAK; // скорость крадучись (атрибут sneaking_speed: 0.3, проворство +0.15 за уровень)
  floor = true; /** низ мира: ниже — пол */ min = 0; // бесконечный пол редактора
  /** вязнет (паутина, куст, рыхлый снег): во сколько раз меньше следующий шаг */ stuck: number[] | null = null; /** кожаные ботинки — по рыхлому снегу пешком; хоть что-то кожаное — не мёрзнешь */ snowshoes = false; furred = false;
  /** замёрз: 0…140 тиков; в рыхлом снегу сейчас, тик назад */ frost = 0; private snowed = false; private wasSnowed = false; /** сполз по мёду; снег растаял от горящего */ onSlide: (() => void) | null = null; onMelt: ((x: number, y: number, z: number) => void) | null = null;
  lastMove = [0, 0, 0]; hcol = false; minor = false; // столкновение вбок на прошлом шаге и «вскользь» ли оно (< 8°)
  onGround = false; sprinting = false; noJumpDelay = 0; sneaking = false; eye = EYE; oEye = EYE; inWater = false; inLava = false; climbing = false;
  /** на чём стоит */ get ground() { return this.below(); }
  /** под дождём (говорит ядро) */ rained = false; /** летит за трезубцем с «Тягуном» — сколько тиков ещё (autoSpinAttackTicks) */ spin = 0;
  /** TridentItem.releaseUsing: рывок по взгляду; с земли — сразу на 1.2 вверх */
  surge(k: number) { const f = Math.fround, cp = mcos(this.pitch), l = [f(-msin(this.yaw) * cp), -msin(this.pitch), f(mcos(this.yaw) * cp)], n = f(Math.sqrt(f(f(f(l[0] * l[0]) + f(l[1] * l[1])) + f(l[2] * l[2])))); const q = f(k / n); this.vx += f(l[0] * q); this.vy += f(l[1] * q); this.vz += f(l[2] * q); this.spin = 20; if (this.onGround) this.move([0, 1.1999999284744263, 0]); }
  /** наблюдатель (Player.noPhysics): всегда летит, сквозь блоки */ ghost = false; /** скорость полёта, доля обычной: колесо мыши у наблюдателя, 0…4 */ flyK = 1;
  flying = false; mayfly = true; private jumpTrigger = 0; private lastJump = false; // полёт; окно двойного прыжка
  /** звук игрока — играет клиент: шаг, приглушённый шаг, упал на блок (состояние, где), плывёт (громкость), ушибся (урон) */
  onSound: ((what: 'step' | 'muffled' | 'fall' | 'swim' | 'hurtFall', state: string, at: number[], n: number) => void) | null = null;
  moveDist = 0; private nextStep = 1;
  walkDist = 0; oWalkDist = 0; bob = 0; oBob = 0; fov = 1; oFov = 1;
  boxesAt: (x: number, y: number, z: number) => Box[] | null;
  blockAt: (x: number, y: number, z: number) => string | null; // состояние блока (minecraft:имя[свойства]) — лестницы, вода, лёд…
  constructor(boxesAt: (x: number, y: number, z: number) => Box[] | null, blockAt: (x: number, y: number, z: number) => string | null = () => null) { this.boxesAt = boxesAt; this.blockAt = blockAt; }
  swimming = false;
  /** ползёт (поза SWIMMING не в воде): стоя и пригнувшись не помещается — Player.updatePlayerPose */
  crawling = false;
  life: Life | null = null; // выживание: здоровье и урон (в творческом — null: неуязвим, как в игре)
  fallDist = 0; // Entity.fallDistance: сколько пролетел вниз с последней опоры
  /** эффекты: в творческом жизни нет, а эффекты есть */ private free = new Effects(); get fx() { return this.life?.fx ?? this.free; }
  affect(id: string, ticks: number, amp = 0, soft = false) { if (this.life) this.life.affect(id, ticks, amp, soft); else this.free.add(id, ticks, amp, soft); }
  // ─── элитры (LivingEntity.travelFallFlying) ───
  /** летит на элитрах; сколько тиков */ gliding = false; glideT = 0;
  /** надеты ли целые элитры; прошло 20 тиков полёта — износ на 1 */ wings: () => boolean = () => false; onWear: () => void = () => { };
  /** ракеты в руке: сколько тиков им осталось; тик ракеты — искра (first — звук пуска); кончилась */ boosts: { left: number, first: boolean, end: () => void }[] = []; onBoost: (first: boolean) => void = () => { };
  private get canGlide() { return !this.onGround && !this.flying && !this.fx.has('levitation') && this.wings(); }
  /** куда смотрит (calculateViewVector) */
  private look() { const p = Math.fround(Math.fround(this.pitch) * RAD), y = Math.fround(-Math.fround(this.yaw) * RAD), s = (r: number) => SIN[Math.trunc(r * 10430.378350470453) & 65535], c = (r: number) => SIN[Math.trunc(r * 10430.378350470453 + 16384) & 65535], cp = c(p); return [Math.fround(s(y) * cp), -s(p), Math.fround(c(y) * cp)]; }
  /** не создана ли там земля (x, z — в блоках мира) */ gap: ((x: number, z: number) => boolean) | null = null; /** верх земли в столбце, как y игрока; не создана — глубоко внизу */ roof: (x: number, z: number) => number = () => Infinity;
  /** летит над ещё не созданной землёй; где и на какой высоте она кончилась — сюда же вернётся, если выйти из мира */ over: { x: number, y: number, z: number } | null = null; /** сколько тиков её ждём */ private held = 0;
  /** Впереди ещё не созданная земля. В игре она не стена: клиент летит насквозь, а сервер догружает. Так и здесь: кто летит под открытым небом, летит дальше; кусок пришёл, а игрок ниже его верха — поднимаем над ним.
   *  Замираем (без удара и урона, скорость цела), только если летел в пещере, спустился к земле или улетел от созданного дальше трёх кусков */
  private awaits() {
    if (!this.gap) return false; const P = [this.x + .5, this.z + .5], V = [this.vx, this.vz], e = (i: number, v: number) => [P[i] + Math.min(0, v) - .6, P[i] + Math.max(0, v) + .6], any = (vx: number, vz: number) => e(0, vx).some(x => e(1, vz).some(z => this.gap!(x, z)));
    const top = () => Math.max(...e(0, 0).flatMap(x => e(1, 0).map(z => this.roof(x, z)))), ahead = any(V[0], V[1]);
    if (!any(0, 0)) { this.held = this.over ? 0 : this.held; const t = top(); if (this.over && this.y < t) { this.y = this.py = t; this.vy = Math.max(0, this.vy); } this.over = null; if (ahead && this.y > t && (this.flying || this.gliding)) this.over = { x: this.x, y: this.y, z: this.z }; }
    if (this.over) return !this.flying && (!this.gliding || this.y < this.over.y - 40 || Math.hypot(this.x - this.over.x, this.z - this.over.z) > 192);
    if (!ahead || !this.gliding) { this.held = 0; return false; } if (++this.held <= 40) return true; this.held = 0; this.vx = this.vz = 0; return false; // не пришла за две секунды — скорость гаснет, и можно повернуть
  }
  private glide(i: Input) {
    const l = this.look(), lean = Math.fround(Math.fround(this.pitch) * RAD), hor = Math.sqrt(l[0] * l[0] + l[2] * l[2]), was = Math.sqrt(this.vx * this.vx + this.vz * this.vz), lift = Math.cos(lean) ** 2; // updateFallFlyingMovement
    this.vy += this.gravity * (-1 + lift * .75);
    if (this.vy < 0 && hor > 0) { const k = this.vy * -.1 * lift; this.vx += l[0] * k / hor; this.vy += k; this.vz += l[2] * k / hor; } // падение — в скорость вперёд
    if (lean < 0 && hor > 0) { const k = was * -SIN[Math.trunc(lean * 10430.378350470453) & 65535] * .04; this.vx -= l[0] * k / hor; this.vy += k * 3.2; this.vz -= l[2] * k / hor; } // нос вверх — скорость в высоту
    if (hor > 0) { this.vx += (l[0] / hor * was - this.vx) * .1; this.vz += (l[2] / hor * was - this.vz) * .1; }
    this.vx *= Math.fround(.99); this.vy *= Math.fround(.98); this.vz *= Math.fround(.99); this.move([this.vx, this.vy, this.vz]);
    const dmg = Math.fround((was - Math.sqrt(this.vx * this.vx + this.vz * this.vz)) * 10 - 3); if (this.hcol && dmg > 0) { this.onSound?.('hurtFall', '', [this.x, this.y, this.z], dmg); this.life?.hurt('flyIntoWall', dmg); } // handleFallFlyingCollisions
    this.bob += (0 - this.bob) * .4; this.widen(this.sprinting, i);
  }
  /** ракеты тянут туда, куда смотришь (FireworkRocketEntity.tick, прицеплена к игроку) — после его шага */
  private boosted() {
    for (const b of [...this.boosts]) {
      if (this.gliding) { const l = this.look(); this.vx += l[0] * .1 + (l[0] * 1.5 - this.vx) * .5; this.vy += l[1] * .1 + (l[1] * 1.5 - this.vy) * .5; this.vz += l[2] * .1 + (l[2] * 1.5 - this.vz) * .5; }
      this.onBoost(b.first); b.first = false; if (--b.left < 0) { this.boosts.splice(this.boosts.indexOf(b), 1); b.end(); }
    }
  }
  height() { return this.swimming || this.crawling || this.gliding || this.spin > 0 ? .6 : this.sneaking && !this.flying ? H_SNEAK : H; }
  private nameAt(x: number, y: number, z: number) { const s = this.blockAt(x, y, z); return s ? s.replace(/^minecraft:/, '').replace(/\[.*$/, '') : ''; }
  // блок под ногами (центр блока — целые координаты). Как в игре: если стоишь на краю, это блок, на который реально опираешься (mainSupportingBlockPos), —
  // по нему скольжение льда и т.п., даже если под центром игрока пусто
  support: [number, number] | null = null;
  private below() { const [x, z] = this.support ?? [Math.round(this.x), Math.round(this.z)]; return this.nameAt(x, Math.floor(this.y - 1e-6), z); }
  // Entity.checkSupportingBlock: блоки, чьи формы задевает тонкий слой под ногами; из них — ближайший центром к игроку; не нашёлся — то же на прошлом месте
  private findSupport(dx: number, dz: number): [number, number] | null {
    const find = (ox: number, oz: number) => {
      const a = this.aabb(), b: Box = [a[0] - ox, a[1] - 1e-6, a[2] - oz, a[3] - ox, a[1], a[5] - oz]; let best: [number, number] | null = null, bd = Infinity;
      for (let x = Math.round(b[0]) ; x <= Math.round(b[3]); x++) for (let y = Math.round(b[1]) - 1; y <= Math.round(b[4]); y++) for (let z = Math.round(b[2]); z <= Math.round(b[5]); z++) {
        const bs = this.shape(x, y, z); if (!bs?.some(c => c[0] < b[3] && c[3] > b[0] && c[1] < b[4] && c[4] > b[1] && c[2] < b[5] && c[5] > b[2])) continue;
        const d = (x - this.x) ** 2 + (y - this.y) ** 2 + (z - this.z) ** 2; if (d < bd) { bd = d; best = [x, z]; }
      }
      return best;
    };
    return find(0, 0) ?? find(dx, dz);
  }
  // клетки, которые задевает хитбокс: есть ли среди них такой блок (вода — и залитые водой)
  /** люк, открытый над лестницей и повёрнутый так же, продолжает её (trapdoorUsableAsLadder) */
  private hatch(s: string) { if (!/_trapdoor\b.*open=true/.test(s)) return false; const [x, y, z] = [this.x + .5, this.y + .5, this.z + .5].map(Math.floor), low = this.blockAt(x, y - 1, z) ?? '', f = (s: string) => /facing=(\w+)/.exec(s)?.[1]; return /^(minecraft:)?ladder\b/.test(low) && f(low) === f(s); }
  private touches(test: (n: string, s: string) => boolean, a = this.aabb()) {
    for (let x = Math.round(a[0]); x <= Math.round(a[3]); x++) for (let y = Math.round(a[1]); y <= Math.round(a[4] - 1e-4); y++) for (let z = Math.round(a[2]); z <= Math.round(a[5]); z++) {
      const s = this.blockAt(x, y, z); if (s && test(s.replace(/^minecraft:/, '').replace(/\[.*$/, ''), s)) return true; }
    return false;
  }

  place(x: number, y: number, z: number) { this.x = this.px = x; this.y = this.py = y; this.z = this.pz = z; this.vx = this.vy = this.vz = 0; this.over = null; }

  /** твёрдые мобы рядом (шалкеры) */ solids: (() => number[][]) | null = null;
  /** ноги в рыхлом снегу (getInBlockState) */ private inSnow() { return this.nameAt(Math.round(this.x), Math.round(this.y + 1e-6), Math.round(this.z)) === 'powder_snow'; }
  /** форма блока; рыхлый снег (PowderSnowBlock.getCollisionShape): летел больше 2,5 блока — пласт 0,9; в кожаных ботинках сверху и не крадучись — целый; иначе проваливаешься */
  private shape(x: number, y: number, z: number, n = this.nameAt(x, y, z)): Box[] | null {
    if (n !== 'powder_snow') return this.boxesAt(x, y, z);
    const h = this.fallDist > 2.5 ? Math.fround(.9) : this.snowshoes && !this.sneaking && this.y > y + .5 - Math.fround(1e-5) ? 1 : 0; return h ? [[x - .5, y - .5, z - .5, x + .5, y - .5 + h, z + .5]] : null;
  }
  /** автопрыжок: прыгнуть сам на следующем тике; этот прыжок — сам */ private hop = false; private auto = false;
  /** скорость по земле (getSpeed): с бегом, эффектами и «Скоростью души» — по песку и почве душ быстрее и без замедления */
  private pace() { const soul = this.ench.soulSpeed > 0 && /^soul_(sand|soil)$/.test(this.below()); return (this.speedAttr - this.chill + (soul ? .03 * (1 + this.ench.soulSpeed * .35) : 0)) * this.fx.pace * (this.sprinting ? SPRINT : 1); }
  /** LocalPlayer.updateAutoJump: после шага смотрит вперёд на семь шагов; впереди то, на что хватит прыжка, а над ним и над головой свободно — прыгнет сам */
  private lookAhead(fwd: number, side: number) {
    if (!this.onGround || this.sneaking || !fwd && !side || this.below() === 'honey_block') return;
    const speed = this.pace(), full = (x: number, y: number, z: number) => this.shape(x, y, z) ?? [], s = msin(this.yaw), c = mcos(this.yaw), [mx, , mz] = this.lastMove;
    let dx = mx, dz = mz, l = Math.hypot(dx, dz);
    if (l * l <= .001) { dx = speed * (side * c - fwd * s); dz = speed * (fwd * c + side * s); l = Math.hypot(dx, dz); if (l * l <= .001) return; } // упёрся — куда идти хотел
    const nx = dx / l, nz = dz / l; if ((c * nz - s * nx) * mcos(this.pitch) < -.15) return; // пятится
    const X = Math.round(this.x), Z = Math.round(this.z), head = Math.round(this.y + this.height()); if (full(X, head, Z).length || full(X, head + 1, Z).length) return;
    const high = 1.2 + .75 * this.fx.level('jump_boost'), far = Math.max(speed * 7, l), y = this.y + Math.fround(.51);
    const rays = [-HW, HW].map(k => { const x0 = this.x - nz * k, z0 = this.z + nx * k, x1 = x0 + mx + nx * far, z1 = z0 + mz + nz * far; return [Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)]; }); // по краям тела; в игре это коробки, а не лучи
    const near = this.gather([Math.min(rays[0][0], rays[1][0]), y, Math.min(rays[0][1], rays[1][1]), Math.max(rays[0][2], rays[1][2]), y, Math.max(rays[0][3], rays[1][3])]);
    const wall = near.filter(b => b[1] < y && b[4] > y && rays.some(a => b[0] < a[2] && b[3] > a[0] && b[2] < a[3] && b[5] > a[1])).sort((a, b) => a[2] - b[2] || a[1] - b[1] || a[0] - b[0])[0]; if (!wall) return; // первый — в порядке обхода игры: z, y, x
    const bx = Math.round((wall[0] + wall[3]) / 2), by = Math.round((wall[1] + wall[4]) / 2), bz = Math.round((wall[2] + wall[5]) / 2); let top = wall[4];
    for (let n = 1; n < high; n++) {
      const over = full(bx, by + n, bz); if (over.length && (top = Math.max(...over.map(b => b[4]))) - this.y > high) return;
      if (n > 1 && full(X, head + n, Z).length) return;
    }
    this.hop = top - this.y > .5 && top - this.y <= high;
  }
  private gather(a: Box): Box[] {
    const out: Box[] = this.floor ? [[a[0] - 2, this.min + FLOOR - 100, a[2] - 2, a[3] + 2, this.min + FLOOR, a[5] + 2]] : []; // бесконечный пол (в сверке с записью игры — без него)
    for (let x = Math.round(a[0]) - 1; x <= Math.round(a[3]) + 1; x++)
      for (let y = Math.round(a[1]) - 1; y <= Math.round(a[4]) + 1; y++)
        for (let z = Math.round(a[2]) - 1; z <= Math.round(a[5]) + 1; z++) {
          const n = this.nameAt(x, y, z); if (n === 'scaffolding') { // леса как в игре: сквозь них проходишь; встать можно только сверху (не крадучись — тогда спускаешься)
            if (!this.sneaking && this.y >= y + .5 - 1e-5) out.push([x - .5, y + .375, z - .5, x + .5, y + .5, z + .5]); continue; }
          const bs = this.shape(x, y, z, n); if (bs) for (const b of bs) out.push(b);
        }
    for (const b of this.solids?.() ?? []) out.push(b as Box); return out;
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
  private aabb(): Box { return [this.x - HW, this.y, this.z - HW, this.x + HW, this.y + this.height(), this.z + HW]; }
  // крадёшься по краю — не падаешь (maybeBackOffFromEdge в игре): шаг укорачивается, пока под хитбоксом есть опора
  private backOff(m: number[]) { // Player.maybeBackOffFromEdge / canFallAtLeast — как в игре
    const a = this.aabb(), E = 1e-7, free = (dx: number, dz: number) => { const b: Box = [a[0] + E + dx, a[1] - STEP - E, a[2] + E + dz, a[3] - E + dx, a[1], a[5] - E + dz]; // слой высотой в шаг под ногами
      return !this.gather(b).some(c => c[0] < b[3] && c[3] > b[0] && c[1] < b[4] && c[4] > b[1] && c[2] < b[5] && c[5] > b[2]); };
    let dx = m[0], dz = m[2]; const sx = Math.sign(dx) * .05, sz = Math.sign(dz) * .05;
    while (dx !== 0 && free(dx, 0)) { if (Math.abs(dx) <= .05) { dx = 0; break; } dx -= sx; }
    while (dz !== 0 && free(0, dz)) { if (Math.abs(dz) <= .05) { dz = 0; break; } dz -= sz; }
    while (dx !== 0 && dz !== 0 && free(dx, dz)) { if (Math.abs(dx) <= .05) dx = 0; else dx -= sx; if (Math.abs(dz) <= .05) dz = 0; else dz -= sz; }
    return [dx, m[1], dz];
  }

  private move(m: number[]) {
    if (this.ghost) { this.x += m[0]; this.y += m[1]; this.z += m[2]; this.onGround = this.hcol = false; this.support = this.stuck = null; this.lastMove = m; return false; }
    if (this.sneaking && this.onGround && !this.flying && m[1] <= 0) m = this.backOff(m);
    if (this.stuck) { m = m.map((v, i) => v * this.stuck![i]); this.vx = this.vy = this.vz = 0; this.stuck = null; } // паутина, куст, снег (задеты прошлым шагом): вязнешь, скорость гаснет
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
    if (this.fallDist !== 0 && r[0] * r[0] + r[1] * r[1] + r[2] * r[2] >= 1 && this.softAlong(r)) this.fallDist = 0; // летел больше блока за тик — по пути вода, лестница, паутина: падение не в счёт
    this.x += r[0]; this.y += r[1]; this.z += r[2];
    this.onGround = r[1] !== m[1] && m[1] < 0; // как в игре: упёрлись вниз
    this.support = this.onGround ? this.findSupport(r[0], r[2]) : null;
    if (this.wet < 0 && r[1] < 0) this.fallDist -= r[1]; // Entity.checkFallDamage: в воде не копится
    if (this.onGround) { if (this.fallDist > 0) this.fallOn(); this.fallDist = 0; }
    const bounce = this.onGround && !this.sneaking && this.below() === 'slime_block' && m[1] < -.1; // слизь: отскок (крадёшься — нет)
    if (r[0] !== m[0]) this.vx = 0;
    if (r[2] !== m[2]) this.vz = 0;
    if (r[1] !== m[1]) this.vy = bounce ? -m[1] : 0;
    // слизь под ногами (не крадучись): шаг вязнет — SlimeBlock.stepOn
    if (this.onGround && !this.sneaking && this.below() === 'slime_block' && Math.abs(this.vy) < .1) { const d = .4 + Math.abs(this.vy) * .2; this.vx *= d; this.vz *= d; }
    this.stuck = null; if (!this.flying) this.touches(n => { if (n === 'cobweb') this.stuck = [.25, .05, .25]; else if (n === 'sweet_berry_bush') this.stuck = [Math.fround(.8), .75, Math.fround(.8)]; else if (n === 'powder_snow' && this.inSnow()) this.stuck = [Math.fround(.9), 1.5, Math.fround(.9)]; return false; }); // действует со следующего шага
    if (this.stuck) this.fallDist = 0; // makeStuckInBlock
    // песок душ, мёд — скорость гаснет уже после шага (Entity.move → getBlockSpeedFactor); в полёте — нет; скорость души — без замедления
    if (!this.flying) { const fe = this.nameAt(Math.round(this.x), Math.round(this.y + .01), Math.round(this.z)), soul = this.ench.soulSpeed > 0 && /^soul_(sand|soil)$/.test(this.below());
      const f = soul ? 1 : fe === 'water' || fe === 'bubble_column' ? 1 : SPEED[fe] ?? SPEED[this.below()] ?? 1; this.vx *= f; this.vz *= f; }
    const hd = Math.hypot(r[0], r[2]); this.walkDist += hd * .6; this.stepSound(r); this.lastMove = r; this.hcol = r[0] !== m[0] || r[2] !== m[2];
    return r[0] !== m[0] || r[2] !== m[2];
  }

  tick(i: Input) {
    const L = this.life; this.auto = this.hop; this.hop = false; if (this.auto) i = { ...i, jump: true };
    if (!L) this.free.tick();
    this.sink(); if (L) { L.tickStart(); if (L.dead) i = { fwd: 0, side: 0, jump: false, sprint: false }; } // умер — не управляешь
    this.step(i); this.boosted(); this.bubbles(); this.effects(i); this.geysers(); L?.foodTick();
  }
  /** здоровье творческого: в бездне умирает и он (out_of_world бьёт и неуязвимых) */ mortal: (() => Life) | null = null; private frail: Life | null = null;
  /** бездна (checkBelowWorld): ниже дна на 64 — по 4 урона каждые полсекунды */
  private sink() {
    if (this.floor || this.y + .5 >= this.min - ABYSS) { this.frail = null; return; }
    if (this.life) { this.life.hurt('outOfWorld', 4); return; } const L = this.frail ??= this.mortal?.() ?? new Life(); L.tickStart(); L.hurt('outOfWorld', 4); if (L.dead) { this.life = L; this.frail = null; this.flying = false; }
  }
  /** тик верхом (Entity.rideTick): ног нет — везут, а голод, эффекты, воздух, огонь и лава идут как обычно */
  /** угол обзора за тик — на полпути к нужному (getFieldOfViewModifier, tickFov); подзорная труба — 0.1 от обычного */
  private widen(run: boolean, i: Input, k = 1) { this.fov += ((i.scope ? .1 : ((run ? SPRINT : 1) * this.fx.pace + 1) / 2 * k * (i.zoom ?? 1)) - this.fov) * .5; }
  ride(scope = false) {
    this.oFov = this.fov; this.widen(false, { fwd: 0, side: 0, jump: false, sprint: false, scope });
    const L = this.life; if (!L) this.free.tick(); this.sink(); L?.tickStart(); this.swimming = this.crawling = this.sneaking = this.sprinting = this.onGround = false; this.lastMove = [0, 0, 0];
    this.wet = this.fluidPush('water', 0); this.hot = this.fluidPush('lava', 0) > 0; this.base(); this.effects({ fwd: 0, side: 0, jump: false, sprint: false }); L?.foodTick(); this.vx = this.vy = this.vz = 0;
  }
  // горишь (Entity.remainingFireTicks): лава — 15 с, огонь — +1–2 тика и не меньше 8 с; вода гасит; каждый тик −1.
  // Не горишь — счётчик −20 (Player.getFireImmuneTicks): в огне сначала 20 тиков «разгорается», урон от самого огня идёт сразу
  fire = -20; /** во сколько раз короче горит (чары брони — атрибут BURNING_TIME) */ coolness: (() => number) | null = null;
  /** igniteForTicks */ ignite(t: number) { this.fire = Math.max(this.fire, Math.ceil(t * (this.coolness?.() ?? 1))); }
  private eyeH() { return this.swimming || this.crawling || this.gliding || this.spin > 0 ? .4 : this.sneaking && !this.flying ? EYE_SNEAK : EYE; }
  // Entity.baseTick / LivingEntity.baseTick — после расчёта жидкостей, до движения: горение (урон раз в секунду, в лаве — нет),
  // в лаве падение вдвое меньше, в воде — сброс; удушье в блоке, воздух под водой; Player.aiStep — восстановление здоровья
  private base() {
    const L = this.life;
    if (this.wet >= 0) this.fallDist = 0;
    if (this.fire > 0) { if (L && this.fire % 20 === 0 && !this.hot) L.hurt('onFire', 1); this.fire--; }
    if (this.hot) this.fallDist *= .5;
    if (!L) return;
    if (!L.dead) {
      if (this.inWall()) L.hurt('inWall', 1);
      const ey = this.y + this.eyeH(); L.breathe(this.eyeInWater(), /^minecraft:bubble_column\b/.test(this.blockAt(Math.round(this.x), Math.round(ey), Math.round(this.z)) ?? ''));
    }
    if (L.hurtTime > 0) L.hurtTime--;
    L.regen();
  }
  // глаза под водой (Entity.updateFluidOnEyes): на 0.11 ниже глаз, ниже поверхности воды
  eyeInWater() {
    const ey = this.y + this.eyeH() - .11111111, cy = Math.round(ey), x = Math.round(this.x), z = Math.round(this.z), f = fluidOf(this.blockAt(x, cy, z) ?? undefined);
    return f?.t === 'water' && cy - .5 + (fluidOf(this.blockAt(x, cy + 1, z) ?? undefined)?.t === 'water' ? 1 : f.a / 9) > ey;
  }
  // Entity.isInWall: глаза (квадрат 0.48) внутри «душащего» блока — целого твёрдого (стекло, листва, решётки — нет; песок душ, грязь, пашня, тропа — да)
  private inWall() { const ey = this.y + this.eyeH(), w = .24; return !!this.chokes([this.x - w, ey - 5e-7, this.z - w, this.x + w, ey + 5e-7, this.z + w]); }
  /** какой «душащий» блок задевает коробка */
  private chokes(e: Box): string | undefined {
    for (let x = Math.round(e[0]); x <= Math.round(e[3]); x++) for (let y = Math.round(e[1]); y <= Math.round(e[4]); y++) for (let z = Math.round(e[2]); z <= Math.round(e[5]); z++) {
      const n = this.nameAt(x, y, z); if (!n || NOT_SUFFOCATING.test(n)) continue;
      const bs = this.boxesAt(x, y, z); if (!bs?.length) continue;
      const full = bs.length === 1 && bs[0][0] <= x - .5 + 1e-7 && bs[0][1] <= y - .5 + 1e-7 && bs[0][2] <= z - .5 + 1e-7 && bs[0][3] >= x + .5 - 1e-7 && bs[0][4] >= y + .5 - 1e-7 && bs[0][5] >= z + .5 - 1e-7;
      if (!full && !SUFFOCATING.test(n)) continue;
      if (bs.some(c => c[0] < e[3] && c[3] > e[0] && c[1] < e[4] && c[4] > e[1] && c[2] < e[5] && c[5] > e[2])) return this.blockAt(x, y, z)!;
    }
  }
  /** какой блок закрывает обзор глазам в x, y, z (LevelExtractor.getViewBlockingState, isViewBlocking): целый «душащий», снег в восемь слоёв; ступеньки и плиты — когда глаза в них самих. Без этого сквозь блок у лица были видны все пещеры — X-ray (нашёл пользователь 2026-12-27) */
  blinds(x: number, y: number, z: number): string | undefined {
    const s = this.chokes([x - .24, y - .05, z - .24, x + .24, y + .05, z + .24]); if (s) return s;
    for (let i = 0; i < 8; i++) { const a = Math.round(x + (i & 1 ? .24 : -.24)), b = Math.round(y + (i & 2 ? .05 : -.05)), c = Math.round(z + (i & 4 ? .24 : -.24)), n = this.nameAt(a, b, c); if (!/_(stairs|slab)$|^snow$/.test(n)) continue; const t = this.blockAt(a, b, c)!;
      if (n === 'snow' ? /layers=8/.test(t) : this.boxesAt(a, b, c)?.some(q => q[0] < x + .08 && q[3] > x - .08 && q[1] < y + .05 && q[4] > y - .05 && q[2] < z + .08 && q[5] > z - .08)) return t; }
  }
  // блок, на который приземлился (Entity.getOnPosLegacy: на 0.2 ниже ног, по опоре)
  private onPos(): [number, number, number] { const [x, z] = this.support ?? [Math.round(this.x), Math.round(this.z)]; return [x, Math.floor(this.y + .3), z]; }
  /** Entity.applyMovementEmissionAndPlaySound: каждые ~1,67 блока пути — шаг; крадёшься или летишь — тихо (Player.getMovementEmission) */
  private stepSound(r: number[]) {
    if (!this.onSound || this.flying || this.onGround && this.sneaking) return;
    const [x, y, z] = this.onPos(), s = this.blockAt(x, y, z) ?? (this.floor && y < this.min ? 'minecraft:stone' : ''), n = this.nameAt(x, y, z), climb = CLIMB.test(n) || n === 'powder_snow'; // ponytail: пол редактора звучит камнем — своего блока у него нет
    this.moveDist += (climb ? Math.hypot(r[0], r[1], r[2]) : Math.hypot(r[0], r[2])) * .6; if (this.moveDist <= this.nextStep || !s) return;
    const swim = () => this.onSound!('swim', '', [this.x, this.y, this.z], Math.min(1, Math.hypot(this.vx * Math.sqrt(.2), this.vy, this.vz * Math.sqrt(.2)) * .35));
    if ((this.onGround || climb) && !this.swimming) {
      this.nextStep = Math.floor(this.moveDist) + 1; const at = [this.x, this.y, this.z];
      if (this.inWater) { swim(); this.onSound('muffled', s, at, 0); return; } // Player.playStepSound
      const up = this.blockAt(x, y + 1, z) ?? '', un = this.nameAt(x, y + 1, z);
      if (STEP_BOTH.test(un)) { this.onSound('step', up, at, 0); this.onSound('muffled', s, at, 0); } else this.onSound('step', STEP_IN.test(un) ? up : s, at, 0); // ковёр, снег — оба звука; лепестки, кувшинка — только верхний
    } else if (this.inWater) { this.nextStep = Math.floor(this.moveDist) + 1; swim(); }
  }
  // Block.fallOn → causeFallDamage; крадёшься — слизь не спасает
  /** подбросил свой заряд ветра: где он лопнул (causeFallDamage) — падение считается только ниже */ gust: number | null = null;
  /** приземлился в выживании: сколько падал; прыгнул (статистика) */ onFall: ((d: number) => void) | null = null; onJump: (() => void) | null = null;
  private fallOn() {
    if (this.gust !== null) { this.fallDist = Math.min(this.fallDist, this.gust - this.y); this.gust = null; if (this.fallDist <= 0) return; }
    const L = this.life; if (!L) return; this.onFall?.(this.fallDist); // творческий (mayfly) — урона нет (Player.causeFallDamage)
    const [x, y, z] = this.onPos(), s = this.blockAt(x, y, z) ?? '', n = s.replace(/^minecraft:/, '').replace(/\[.*$/, '');
    const soft = this.sneaking && n === 'slime_block' ? null : s, { dmg, tip } = fallDamage(this.fallDist, soft, 3 + this.fx.level('jump_boost')), src: Src = tip ? 'stalagmite' : 'fall';
    if (!(dmg > 0)) return; this.onSound?.('hurtFall', '', [this.x, this.y, this.z], dmg); this.onSound?.('fall', s || (this.floor && y < this.min ? 'minecraft:stone' : ''), [this.x, this.y, this.z], 0); L.hurt(src, dmg);
  }
  // ClipContext(FALLDAMAGE_RESETTING, WATER) по пути движения (не дальше 8 блоков от ног): вода, лестницы и лианы, паутина, ягодный куст
  private softAlong(r: number[]) {
    const l = Math.hypot(r[0], r[1], r[2]), k = Math.min(l, 8) / l;
    for (let t = 0; t <= 1; t += .05) {
      const x = Math.round(this.x + r[0] * k * t), y = Math.round(this.y + r[1] * k * t), z = Math.round(this.z + r[2] * k * t), s = this.blockAt(x, y, z);
      if (s && (fluidOf(s)?.t === 'water' || CLIMB.test(this.nameAt(x, y, z)) || /^minecraft:(cobweb|sweet_berry_bush)\b/.test(s))) return true;
    }
    return false;
  }
  // Entity.applyEffectsFromBlocks — после движения: магма под ногами (не крадучись), клетки, которые задевает хитбокс (сжатый на 1e-5):
  // кактус 1, костёр 1 (душ — 2), ягодный куст 1 (если двигался), огонь — поджигает и 1 (душ — 2), лава — 15 с горения и 4, вода — гасит
  private chill = 0;
  /** LivingEntity.aiStep, «freezing»: вне снега оттаиваешь вдвое быстрее; замёрз — идёшь медленнее (не в воздухе), совсем — раз в две секунды урон 1 */
  private freeze() {
    const L = this.life; if (!this.snowed || this.furred || !L) this.frost = Math.max(0, this.frost - 2);
    this.chill = this.frost > 0 && this.nameAt(...this.onPos()) ? .05 * this.frost / 140 : 0;
    if (L && L.ticks % 40 === 0 && this.frost >= 140 && !this.furred) L.hurt('freeze', 1); this.wasSnowed = this.snowed;
  }
  private effects(i: Input) { this.snowed = false; this.touch(i); this.freeze(); }
  private touch(i: Input) {
    const L = this.life, was = this.fire;
    if (L && this.onGround) { const [x, y, z] = this.onPos(); if (this.nameAt(x, y, z) === 'magma_block' && !i.sneak) L.hurt('hotFloor', 1); }
    const a = this.aabb(), E = 1e-5; let fire = 0, lava = false, water = false;
    for (let x = Math.round(a[0] + E); x <= Math.round(a[3] - E); x++) for (let y = Math.round(a[1] + E); y <= Math.round(a[4] - E); y++) for (let z = Math.round(a[2] + E); z <= Math.round(a[5] - E); z++) {
      const s = this.blockAt(x, y, z); if (!s) continue;
      const n = s.replace(/^minecraft:/, '').replace(/\[.*$/, ''), f = fluidOf(s);
      if (f?.t === 'water') water = true; else if (f?.t === 'lava') lava = true;
      if (n === 'honey_block') { const e = { x: this.x, y: this.y, z: this.z, vx: this.vx, vy: this.vy, vz: this.vz, onGround: this.onGround, fall: this.fallDist }; if (slide(e, HW, x - .5, y - .5, z - .5)) { this.vx = e.vx; this.vy = e.vy; this.vz = e.vz; this.fallDist = 0; this.onSlide?.(); } continue; }
      if (n === 'fire' || n === 'soul_fire') fire = Math.max(fire, n === 'soul_fire' ? 2 : 1);
      else if (!L) continue;
      else if (n === 'cactus') L.hurt('cactus', 1);
      else if ((n === 'campfire' || n === 'soul_campfire') && /lit=true/.test(s)) L.hurt('campfire', n === 'soul_campfire' ? 2 : 1);
      else if (n === 'sweet_berry_bush') { if (!this.flying) this.fallDist = 0; const m = this.lastMove; if (!/age=0/.test(s) && (Math.abs(m[0]) >= .003 || Math.abs(m[2]) >= .003)) L.hurt('sweetBerryBush', 1); }
      else if (n === 'wither_rose') { if (L.diff) L.affect('wither', 40); }
      else if (n === 'powder_snow') { this.snowed = true; if (this.fire > 0) this.onMelt?.(x, y, z); this.fire = Math.min(0, this.fire); if (!this.furred) this.frost = Math.min(140, this.frost + 1); }
    }
    if (fire) { // BaseFireBlock.fireIgnite, потом урон от огня
      if (this.fire < 0) this.fire++; else this.fire += 1 + Math.floor(Math.random() * 2);
      if (this.fire >= 0) this.ignite(160);
      L?.hurt('inFire', fire);
    }
    if (lava) { this.ignite(300); L?.hurt('lava', 4); } // Entity.lavaIgnite + lavaHurt
    if (water || this.wet >= 0) this.fire = Math.min(0, this.fire); // вода гасит (extinguishFire)
    if (!(this.fire > 0) && !(this.fire > was)) this.fire = -20;
    if (L) { // ServerPlayer.checkMovementStatistics: истощение (тратит насыщение — медленнее лечишься)
      const dx = this.x - this.px, dy = this.y - this.py, dz = this.z - this.pz, cm = (v: number) => Math.round(v * 100) * .01;
      if (this.swimming || this.eyeInWater()) L.addExh(.01 * cm(Math.hypot(dx, dy, dz)));
      else if (this.wet >= 0) L.addExh(.01 * cm(Math.hypot(dx, dz)));
      else if (!this.climbing && this.onGround && this.sprinting) L.addExh(.1 * cm(Math.hypot(dx, dz)));
    }
  }
  // пузырьковый столб (BubbleColumnBlock.entityInside, после движения): внутри — вверх до 0.7 (+0.06 за тик) или вниз до −0.3 (−0.03);
  // у поверхности (над клеткой ни воды, ни твёрдого) — подбрасывает до 1.8 (+0.1) или тянет до −0.9 (−0.03). Для каждой задетой клетки столба
  private bubbles() {
    const a = this.aabb();
    for (let x = Math.round(a[0] + 1e-5); x <= Math.round(a[3] - 1e-5); x++) for (let y = Math.round(a[1] + 1e-5); y <= Math.round(a[4] - 1e-5); y++) for (let z = Math.round(a[2] + 1e-5); z <= Math.round(a[5] - 1e-5); z++) {
      const s = this.blockAt(x, y, z); if (!s || !/^minecraft:bubble_column\b/.test(s)) continue;
      const down = /drag=true/.test(s), up = this.blockAt(x, y + 1, z), open = !fluidOf(up ?? undefined) && !this.boxesAt(x, y + 1, z)?.length;
      this.vy = open ? (down ? Math.max(-.9, this.vy - .03) : Math.min(1.8, this.vy + .1)) : (down ? Math.max(-.3, this.vy - .03) : Math.min(.7, this.vy + .06));
    }
  }
  /** гейзер под ногами подбрасывает (PotentSulfurBlockEntity.LAUNCH_ENTITY_TICKER, после тика игрока): струя — до 24 блоков вверх */
  private geysers() {
    if (this.flying) return; const a = this.aabb(), get = (x: number, y: number, z: number) => this.blockAt(x, y, z);
    for (let x = Math.round(a[0] + 1e-5); x <= Math.round(a[3] - 1e-5); x++) for (let z = Math.round(a[2] + 1e-5); z <= Math.round(a[5] - 1e-5); z++) for (let y = Math.round(a[1]), n = 0; n < 26; n++, y--) {
      const s = this.blockAt(x, y, z); if (!s || !GEYSER.test(s) || !/=(erupting|continuous)/.test(s)) continue; const j = jet(get, x, y, z); if (!j || a[1] + .5 >= j.box[4] || a[4] + .5 <= j.box[1]) continue;
      const v = thrown(this.vy, j.max); if (v !== this.vy) { if (this.vy > -.5 && this.fallDist > 1) this.fallDist = 1; this.vy = v; }
    }
  }
  private step(i: Input) {
    this.px = this.x; this.py = this.y; this.pz = this.z;
    this.oWalkDist = this.walkDist; this.oBob = this.bob; this.oFov = this.fov;
    this.wet = this.fluidPush('water', .014); this.hot = this.fluidPush('lava', lava.push) > 0; // Entity.baseTick — до движения
    this.base();
    if (this.noJumpDelay > 0) this.noJumpDelay--;
    if (this.vx * this.vx + this.vz * this.vz < 9e-6) this.vx = this.vz = 0; // как в игре: мелочь гасится
    if (Math.abs(this.vy) < .003) this.vy = 0;
    // красться: ниже (если есть куда выпрямиться — в проёме 1.5 остаёшься пригнувшимся), медленнее, бежать нельзя
    const want = !!i.sneak && !this.flying, hw = this.sneaking;
    if (!want && hw) { this.sneaking = false; if (this.gather(this.aabb()).some(c => this.overlaps(c))) this.sneaking = true; } else this.sneaking = want;
    // ползание (Player.updatePlayerPose, в конце прошлого тика — то же место): лёжа (0.6) помещается, а желаемая поза и пригнувшись (1.5) — нет — ложится;
    // лёжа не помещается — поза не меняется. Встаёт сам, как только есть место. Не в воде (там своё плавание)
    if (!this.swimming && !this.flying && !this.gliding && !this.spin) {
      const fit = (h: number) => { const b: Box = [this.x - HW, this.y, this.z - HW, this.x + HW, this.y + h, this.z + HW]; return !this.gather(b).some(c => this.overlaps(c, b)); };
      if (fit(.6)) this.crawling = !fit(want ? H_SNEAK : H) && !fit(H_SNEAK);
    } else this.crawling = false;
    if (this.crawling) this.sneaking = false;
    this.oEye = this.eye; this.eye += (this.eyeH() - this.eye) * .5; // плывёшь или ползёшь — глаза низко
    const k = (this.sneaking || this.crawling ? Math.min(1, Math.max(this.sneakAttr, SNEAK + .15 * this.ench.swiftSneak)) : 1) * (i.using ? .2 : 1), fwd = i.fwd * .98 * k, side = i.side * .98 * k; // проворство: +0.15 за уровень
    // бег только вперёд, не крадучись, не с предметом в деле; упёрся в стену не вскользь — бега нет (LocalPlayer.aiStep: начать и сразу остановить)
    this.sprinting = i.sprint && (this.sprinting || !this.fx.has('blindness')) && (!this.life || this.life.canRun) && i.fwd >= .8 && !this.sneaking && !this.crawling && !i.using && !(this.hcol && !this.minor);
    // двойной прыжок — полёт вкл/выкл (как в творческом)
    if (this.jumpTrigger > 0) this.jumpTrigger--; const press = i.jump && !this.lastJump, flew = this.flying;
    if (this.ghost) this.flying = !this.life?.dead; else if (press && !this.auto && this.mayfly) { if (this.jumpTrigger > 0) { this.flying = !this.flying; this.jumpTrigger = 0; } else this.jumpTrigger = DOUBLE; } // летать можно — творческий (в выживании двойной прыжок ничего не делает)
    this.lastJump = i.jump;
    if (this.flying) this.fallDist = 0; // Player.aiStep
    if (!this.floor && this.y < this.min) this.over = null; else if (this.gap && !this.ghost && this.awaits()) return; // под дном земли нет — ждать нечего
    if (this.flying) { this.gliding = false; return this.fly(i, fwd, side); }
    this.inWater = this.wet >= 0; this.inLava = !this.inWater && this.hot;
    const onClimb = () => this.touches((n, s) => CLIMB.test(n) || this.hatch(s), [this.x - .01, this.y, this.z - .01, this.x + .01, this.y + .01, this.z + .01]); // лестница там, где ноги
    if (press && !flew && !this.gliding && !this.inWater && !this.inLava && !(this.life?.dead) && this.canGlide && !onClimb()) { this.gliding = true; this.glideT = 0; } // tryToStartFallFlying
    if (this.gliding) { // updateFallFlying: упал ниже — урон не копится, пока не пикируешь
      if (this.vy > -.5 && this.fallDist > 1) this.fallDist = 1; if (!this.canGlide || this.life?.dead) this.gliding = false; else if (++this.glideT % 20 === 0) this.onWear();
    }
    if (this.fx.has('slow_falling') || this.fx.has('levitation')) this.fallDist = 0;
    if (this.inWater || this.inLava) return this.swim(i, fwd, side);
    this.swimming = false;
    this.climbing = onClimb(); if (this.climbing) this.gliding = false;
    if (this.climbing) this.fallDist = 0; // LivingEntity.handleOnClimbable
    if (this.gliding) { this.noJumpDelay = i.jump ? this.noJumpDelay : 0; return this.glide(i); }
    if (i.jump) {
      if (this.onGround && this.noJumpDelay === 0) {
        this.vy = JUMP * (this.below() === 'honey_block' ? .5 : 1) + this.fx.spring; this.noJumpDelay = 10; this.onJump?.(); this.life?.addExh(this.sprinting ? .2 : .05); // ServerPlayer.jumpFromGround
        if (this.sprinting) { this.vx += -msin(this.yaw) * SPRINT_JUMP; this.vz += mcos(this.yaw) * SPRINT_JUMP; } // рывок с бега
      }
    } else this.noJumpDelay = 0;
    // travel: ускорение по земле зависит от скольжения блока, в воздухе — фиксированное
    const bf = FRICTION[this.below()] ?? BLOCK_FRICTION, fr = this.onGround ? bf * .91 : .91;
    const speed = this.onGround ? this.pace() * (.21600002 / bf ** 3) : (this.sprinting ? .025999999 : .02);
    let ix = side, iz = fwd; const l2 = ix * ix + iz * iz;
    if (l2 > 1e-7) {
      if (l2 > 1) { const l = Math.sqrt(l2); ix /= l; iz /= l; }
      ix *= speed; iz *= speed;
      const s = msin(this.yaw), c = mcos(this.yaw);
      this.vx += ix * c - iz * s; this.vz += iz * c + ix * s;
    }
    if (this.climbing) { // лестница: вбок и вниз не быстрее 0.15; крадёшься — висишь
      this.vx = Math.max(-.15, Math.min(.15, this.vx)); this.vz = Math.max(-.15, Math.min(.15, this.vz));
      this.vy = Math.max(this.vy, -.15); if (this.vy < 0 && this.sneaking && this.nameAt(Math.round(this.x), Math.round(this.y + .01), Math.round(this.z)) !== 'scaffolding') this.vy = 0; // в лесах Shift — спуск
    }
    const wall = this.move([this.vx, this.vy, this.vz]); if (i.auto) this.lookAhead(fwd, side);
    { // столкновение «вскользь» (isHorizontalCollisionMinor): угол между вводом и тем, куда реально сдвинулся, меньше 8°
      const s = msin(this.yaw), c = mcos(this.yaw), d0 = side * c - fwd * s, d1 = fwd * c + side * s, d2 = d0 * d0 + d1 * d1, mv = this.lastMove, d3 = mv[0] * mv[0] + mv[2] * mv[2];
      this.minor = this.hcol && d2 >= 1e-5 && d3 >= 1e-5 && Math.acos(Math.max(-1, Math.min(1, (d0 * mv[0] + d1 * mv[2]) / Math.sqrt(d2 * d3)))) < .13962634; }
    if (wall && !this.minor) this.sprinting = false; // упёрся в стену — бег прекращается
    if ((wall || i.jump) && (onClimb() || this.wasSnowed && this.snowshoes)) this.vy = .2; // упёрся в лестницу (или прыжок) — лезешь вверх; как в игре, лестница проверяется уже после шага (вылез наверх — не толкает)
    const up = this.fx.level('levitation'); this.vy = (up ? this.vy + (.05 * up - this.vy) * .2 : this.vy - this.gravity) * AIR_DRAG;
    this.vx *= fr; this.vz *= fr;
    // покачивание камеры и поле зрения при беге — как в игре
    const hs = Math.hypot(this.x - this.px, this.z - this.pz);
    this.bob += ((this.onGround ? Math.min(.1, hs) : 0) - this.bob) * .4;
    this.widen(this.sprinting, i);
  }

  // Entity.updateFluidHeightAndDoFluidPushing: в жидкости — если её поверхность (с учётом уровня) выше ног; течение сносит
  // (среднее по задетым клеткам, у самой поверхности слабее); ответ — глубина у ног (−1 — не в ней)
  wet = -1; hot = false;
  private fluidPush(t: 'water' | 'lava', scale: number) {
    const a = this.aabb().map((v, i) => v + (i < 3 ? .001 : -.001)), fl = (x: number, y: number, z: number) => fluidOf(this.blockAt(x, y, z) ?? undefined);
    const own = (x: number, y: number, z: number) => { const f = fl(x, y, z); return f ? f.t === t ? f.a / 9 : -1 : 0; };
    const blocks = (x: number, y: number, z: number) => fl(x, y, z)?.t !== t && solid(this.blockAt(x, y, z) ?? undefined); // тег blocks_fluid_flow
    let depth = 0, inF = false, vx = 0, vy = 0, vz = 0, k = 0;
    for (let x = Math.floor(a[0] + .5); x < Math.ceil(a[3] + .5); x++) for (let y = Math.floor(a[1] + .5); y < Math.ceil(a[4] + .5); y++) for (let z = Math.floor(a[2] + .5); z < Math.ceil(a[5] + .5); z++) {
      const f = fl(x, y, z); if (!f || f.t !== t) continue;
      const top = y - .5 + (fl(x, y + 1, z)?.t === t ? 1 : f.a / 9); if (top < a[1]) continue;
      inF = true; depth = Math.max(top - a[1], depth);
      if (this.flying) continue; // в полёте не сносит
      let v = flowVec(own, blocks, x, y, z, f.fall); if (depth < .4) v = v.map(c => c * depth);
      vx += v[0]; vy += v[1]; vz += v[2]; k++;
    }
    if (k && (vx || vy || vz)) {
      vx = vx / k * scale; vy = vy / k * scale; vz = vz / k * scale;
      const l = Math.hypot(vx, vy, vz);
      if (Math.abs(this.vx) < .003 && Math.abs(this.vz) < .003 && l < .0045000000000000005) { vx *= .0045000000000000005 / l; vy *= .0045000000000000005 / l; vz *= .0045000000000000005 / l; }
      this.vx += vx; this.vy += vy; this.vz += vz;
    }
    return inF ? depth : -1;
  }
  private overlaps(c: Box, a: Box = this.aabb()) { return c[0] < a[3] - 1e-7 && c[3] > a[0] + 1e-7 && c[1] < a[4] - 1e-7 && c[4] > a[1] + 1e-7 && c[2] < a[5] - 1e-7 && c[5] > a[2] + 1e-7; }
  // вода и лава (Player.travel → в жидкости): ускорение 0.02, затухание 0.8 (лава 0.5), тонешь медленно; прыжок — всплывать
  // вода и лава (Player.travel → travelInWater/Lava, как в игре): ускорение 0.02, затухание 0.8 (с бегом 0.9, лава 0.5), тонешь медленно (с бегом — нет);
  // прыжок — всплывать, Shift — вниз; бег под водой — плывёшь (рост 0.6, вверх-вниз — куда смотришь)
  private swim(i: Input, fwd: number, side: number) {
    const isWater = (s: string | null) => !!s && (/^minecraft:(water|bubble_column|kelp|kelp_plant|seagrass|tall_seagrass)\b/.test(s) || /waterlogged=true/.test(s));
    const ey = this.y + (this.swimming ? .4 : EYE) - .11111111, cy = Math.round(ey), ef = fluidOf(this.blockAt(Math.round(this.x), cy, Math.round(this.z)) ?? undefined);
    const eyesIn = ef?.t === 'water' && cy - .5 + (fluidOf(this.blockAt(Math.round(this.x), cy + 1, Math.round(this.z)) ?? undefined)?.t === 'water' ? 1 : ef.a / 9) > ey; // глаза под поверхностью (Entity.updateFluidOnEyes)
    if (this.swimming ? !this.inWater : (this.inLava || !eyesIn)) this.sprinting = false; // в воде бег начинается только под водой; уже плывёшь — до выхода из воды
    this.swimming = this.inWater && this.sprinting && (this.swimming || eyesIn);
    if (i.jump) this.vy += .04; else if (i.sneak) this.vy -= .04;
    if (this.swimming) { // плывёшь — вверх-вниз туда, куда смотришь
      const ly = -Math.sin(this.pitch * Math.PI / 180), headWet = isWater(this.blockAt(Math.round(this.x), Math.round(this.y + .9), Math.round(this.z)));
      if (ly <= 0 || i.jump || headWet) this.vy += (ly - this.vy) * (ly < -.2 ? .085 : .06);
    }
    const falling = this.vy <= 0, G = this.gravity;
    let ix = side, iz = fwd; const l2 = ix * ix + iz * iz;
    // подводная ходьба: сопротивление воды меньше, разгон — ближе к суше (на дне — полностью, в толще — наполовину)
    const eff = this.inWater ? Math.min(1, this.ench.depthStrider / 3) * (this.onGround ? 1 : .5) : 0;
    let f = this.inLava ? .5 : this.sprinting ? .9 : .8, acc = .02; if (eff > 0) { f += (.54600006 - f) * eff; acc += (this.speedAttr * this.fx.pace - acc) * eff; } if (this.inWater && this.fx.has('dolphins_grace')) f = .96;
    if (l2 > 1e-7) { if (l2 > 1) { const l = Math.sqrt(l2); ix /= l; iz /= l; } ix *= acc; iz *= acc;
      const s = msin(this.yaw), c = mcos(this.yaw); this.vx += ix * c - iz * s; this.vz += iz * c + ix * s; }
    const y0 = this.y, wall = this.move([this.vx, this.vy, this.vz]); if (i.auto) this.lookAhead(fwd, side);
    if (this.inLava) { this.vx *= .5; this.vz *= .5; this.vy = this.vy * .5 - G / 4; }
    else {
      this.vx *= f; this.vz *= f; this.vy *= .8;
      if (!this.sprinting) this.vy = falling && Math.abs(this.vy - .005) >= .003 && Math.abs(this.vy - G / 16) < .003 ? -.003 : this.vy - G / 16;
    }
    if (wall) { const b = this.aabb(), dy = this.vy + .6 - this.y + y0, t: Box = [b[0] + this.vx, b[1] + dy, b[2] + this.vz, b[3] + this.vx, b[4] + dy, b[5] + this.vz];
      if (!this.gather(t).some(c => c[0] < t[3] && c[3] > t[0] && c[1] < t[4] && c[4] > t[1] && c[2] < t[5] && c[5] > t[2])) this.vy = .3; } // у берега — выбираешься
    this.bob += (0 - this.bob) * .4; this.widen(false, i);
  }

  /** медленное падение: вниз тянет в 8 раз слабее (getEffectiveGravity) */ private get gravity() { return this.vy <= 0 && this.fx.has('slow_falling') ? .01 : GRAVITY; }
  // полёт (LocalPlayer.aiStep + Player.travel в игре): вверх/вниз — толчок 0.15 за тик, по вертикали затухание 0.6;
  // по горизонтали — как в воздухе, ускорение 0.05 (бег — 0.1): ~10.9 блока/с, с бегом ~21.8
  private fly(i: Input, fwd: number, side: number) {
    this.vy += ((i.jump ? 1 : 0) - (i.down ? 1 : 0)) * FLY_V * this.flyK;
    let ix = side, iz = fwd; const l2 = ix * ix + iz * iz, speed = FLY * this.flyK * (this.sprinting ? 2 : 1);
    if (l2 > 1e-7) {
      if (l2 > 1) { const l = Math.sqrt(l2); ix /= l; iz /= l; }
      ix *= speed; iz *= speed;
      const s = msin(this.yaw), c = mcos(this.yaw);
      this.vx += ix * c - iz * s; this.vz += iz * c + ix * s;
    }
    const vy = this.vy;
    if (this.move([this.vx, this.vy, this.vz])) this.sprinting = false;
    if (this.onGround) this.flying = false; // приземлился — полёт выключается, как в игре
    this.vy = vy * .6; this.vx *= .91; this.vz *= .91;
    this.bob += (0 - this.bob) * .4;
    this.widen(this.sprinting, i, 1.1); // в полёте обзор чуть шире, как в игре
  }

  // положение камеры между тиками (t: 0…1) + покачивание
  view(t: number) {
    const lerp = (a: number, b: number) => a + (b - a) * t;
    const g = -(this.walkDist + (this.walkDist - this.oWalkDist) * (t - 1)), h = lerp(this.oBob, this.bob);
    return {
      x: lerp(this.px, this.x), y: lerp(this.py, this.y) + lerp(this.oEye, this.eye), z: lerp(this.pz, this.z),
      bobX: Math.sin(g * Math.PI) * h * .5, bobY: -Math.abs(Math.cos(g * Math.PI) * h),
      bobRoll: Math.sin(g * Math.PI) * h * 3, bobPitch: Math.abs(Math.cos(g * Math.PI - .2) * h) * 5,
      fov: lerp(this.oFov, this.fov),
    };
  }
}
