import './start.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';
import { Walker, TICK } from '../core/player/physics.ts';
import { collisionOf } from '../core/world/collision.ts';
import { info } from '../core/world/game.ts';
import { $, t } from './text.ts';
import { LAND, DESK, canvas, cam, controls, ghost, gfx } from '../render/scene.ts';
import { Life, MAX_AIR, type Difficulty, type Src } from '../core/player/life.ts';
import { broken, give, nameOf, own, pinv, spend, toBar, wear } from './inv.ts';
import { G, swapOff } from './ui/hotbar.ts';
import { attackDamage, attackDelay, attackScale, SHIELD_DELAY, shieldWear, SPEARS } from '../core/player/weapons.ts';
import { armorOf, damageOf, guard, maxDamage, mineWear } from '../core/player/gear.ts';
import { OFFHAND, equipSlot } from '../core/player/inventory.ts';
import { FOOD, GEAR, HARDNESS } from '../core/world/gen/items.ts';
import { closeOwn, ownEl } from './ui/ownwin.ts';
import { asks, edit, sendXp, world, sendDrop, sendPlayer, sendThrow, sendCart, sendIgnite, sendBucket, sendCartHit, sendMobHit, sendMobUse, sendCartUse, sendRod, sendStab, cartAt, coreHooks, sendRide, sendRideInput, sendDismount, cartView, cartGone, ridden } from '../editor/edit.ts';
import { closeTools, menu, toast } from '../editor/tools.ts';
import { icon } from '../render/icons.ts';
import { store } from './state.ts';
import { editImg, imgEdit } from '../editor/images.ts';
import { act, cast, aimHook, hooks, potUse, thruFluid, ray } from './input.ts';
import { placePlayer, placeHand, setSkin, playerTick, swingArm, resetAnim, type Use } from '../render/player.ts';
import { st } from './state.ts';
import { inv, openInv, closeInv } from './ui/inventory.ts';
import { cont, closeContainer, handUse, openCart } from './ui/container.ts';
import { destroyProgress } from '../core/player/mining.ts';
import { setCrack } from '../render/crack.ts';
import { fishLine, takeTo } from '../render/ents.ts';
import { breakParticles, eatParticles, hitParticles, preload, splash, sprintDust } from '../render/particles.ts';
import { ui } from '../editor/tools.ts';
import { blockSound, play, sound, tri, warmBlock } from './sound.ts';
import { equipSound, noteSound } from './stateSound.ts';
import { anyMobs, mobAt, tameMob } from '../render/mobs.ts';
import { mobRide, mobRideFrame, mobSeat, mounted, steedUse } from './rideMob.ts';

// ─── ПРОГУЛКА ────────────────────────────────────────────────────────────
// от первого лица по своей постройке: физика как в игре (walk.ts), столкновения — по частям моделей блоков
export let walker: Walker | null = null, walkAcc = 0, walkLast = 0, walkSaved = null, lastW = 0, wLatch = false;
export const wKeys = new Set<string>(), wIn = { fwd: 0, side: 0, jump: false, sprint: false, down: false, sneak: false, using: false, zoom: 1 }, stick = { id: -1, x: 0, y: 0, dx: 0, dy: 0, fwd: false, lastFwd: 0, run: false }, looks = new Map<number, [number, number]>();
// нажатия с прошлого тика: короткий тап (быстрее тика, 50 мс) всё равно засчитывается — иначе двойной прыжок (полёт) терялся.
// Прыжки — очередью: каждый нажатый — свой тик «нажат», между ними тик «отпущен» (два тапа в одном кадре — всё равно двойной прыжок)
export const wPress = new Set<string>(); let jumpQ = 0, jumpGap = false;
export const FULL_BOX = [[-.5, -.5, -.5, .5, .5, .5]];
export function boxesAt(x: number, y: number, z: number) {
  const st = world.at(x, y, z); if (!st) return null;
  const bs = collisionOf(st) ?? (mc.READY.get(st) as any)?.boxes ?? FULL_BOX; // забор, калитка, ограда — столкновение 1.5 (как в игре); модель ещё не готова — как целый блок
  return bs.map(b => [b[0] + x, b[1] + y, b[2] + z, b[3] + x, b[4] + y, b[5] + z]);
}
/** захватить мышь (Pointer Lock), как игра на ПК: курсор спрятан, камеру можно крутить без конца. Сначала — «сырые» движения мыши
 *  (unadjustedMovement: данные прямо с мыши, без курсора системы и ускорения) — обычный захват на части систем (Linux, особенно
 *  после повторного захвата, например после инвентаря) прячет курсор, но тот всё равно упирается в край окна, и камера встаёт.
 *  Не дали «сырые» — обычный захват */
// «сырые» движения есть на Windows, macOS, ChromeOS; на Linux Chrome их не даёт (NotSupportedError) — там сразу обычный захват, пока жест
// пользователя ещё действует (повтор после отказа уже без жеста — захвата не было, прогулка мигала и закрывалась). mouseHeld — мышь была захвачена
let rawMouse = !/Linux/.test(navigator.userAgent) || /Android|CrOS/.test(navigator.userAgent), mouseHeld = false;
function lockMouse() {
  const el = $('walkUI') as any; if (!el.requestPointerLock) return;
  const plain = () => (el.requestPointerLock() as any)?.catch?.(() => {});
  if (!rawMouse) { plain(); return; }
  let r: any; try { r = el.requestPointerLock({ unadjustedMovement: true }); } catch { r = null; }
  if (r?.catch) r.catch((e: any) => { if (e?.name === 'NotSupportedError') rawMouse = false; if (walker && !document.pointerLockElement) plain(); });
  else if (!r && !document.pointerLockElement) { rawMouse = false; plain(); }
}
export function enterWalk() {
  if (imgEdit) editImg(null); closeTools(); menu.hidden = true; ghost.visible = false;
  walkSaved = { pos: cam.position.clone(), target: controls.target.clone(), fov: cam.fov };
  const w = new Walker(boxesAt, (x, y, z) => world.at(x, y, z) || null), tx = Math.round(controls.target.x), tz = Math.round(controls.target.z);
  let top = -.5; // встаём на самый верх столбика, на который смотрела камера (цветы и трава не в счёт)
  for (let y = world.top(tx, tz); y >= 0 && top < 0; y--) for (const b of boxesAt(tx, y, tz) || []) top = Math.max(top, b[4]);
  w.place(tx, top, tz);
  const d = controls.target.clone().sub(cam.position); w.yaw = Math.atan2(-d.x, d.z) * 180 / Math.PI; w.pitch = 0;
  walker = w; setMode(gfx.mode === 'survival' ? 'survival' : 'creative', false); setSkin(mySkin()).catch(() => {}); resetAnim();
  spawn = [tx, top, tz, w.yaw]; const mid = new THREE.Vector3(); takeTo.f = () => { const v = w.view(walkAcc / TICK); return mid.set(v.x, v.y - w.eye / 2, v.z); }; // куда летит подобранный предмет
  walker = w; cam.near = .05; cam.updateProjectionMatrix(); walkAcc = 0; walkLast = performance.now(); controls.enabled = false;
  wKeys.clear(); wPress.clear(); stick.run = stick.fwd = false; stick.lastFwd = 0; jumpQ = 0; jumpGap = false; stick.id = -1; looks.clear(); Object.assign(wIn, { fwd: 0, side: 0, jump: false, sprint: false, down: false });
  document.body.classList.add('walking'); $('walkUI').hidden = false; stickHome(); ui(); // вторая рука — у хотбара
  if (DESK.matches) { // ПК — как игра: во весь экран, тогда сайт перехватывает и Ctrl+W, Ctrl+T… (выйти из полного экрана — зажать Esc)
    lockMouse(); // сначала мышь: полный экран забирает «нажатие пользователя», после него захват мыши браузер не даёт
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).then(() => { ourFull = true; if (walker && !document.pointerLockElement) lockMouse(); return (navigator as any).keyboard?.lock?.(); }).catch(() => {});
    else (navigator as any).keyboard?.lock?.().catch(() => {});
  }
}
let spawn = [0, 0, 0, 0]; // где вошёл в прогулку — там и возрождаешься
let ourFull = false; // полный экран включила прогулка — она и выключит
// Ctrl в прогулке — быстрый полёт; Ctrl+W браузер даёт перехватить только во весь экран — иначе (не дал полный экран) он спросит «Покинуть сайт?»
export const leave = { ok: false }; // перезагружаемся сами (start.ts: видеокарта потеряна) — не спрашивать
addEventListener('beforeunload', e => { if (walker && !leave.ok) { e.preventDefault(); e.returnValue = ''; } });
let sneakOn = false, sneakHeld = false; // кнопка «красться» (телефон): включена (на земле) / держишь (в полёте — вниз)
// джойстик на месте (сенсорный экран): слева внизу, центр — --sx / --sy из раскладки (style.css: телефон/планшет, поворот); на ПК с мышью его нет
function stickHome() {
  const s = $('stick'), touch = !matchMedia('(min-width:900px) and (pointer:fine)').matches;
  s.hidden = !touch; s.classList.add('home'); $('knob').style.transform = '';
  s.style.left = 'calc(var(--sx) + env(safe-area-inset-left))'; s.style.top = 'calc(100% - var(--sy) - env(safe-area-inset-bottom))';
}
export function exitWalk() {
  ridden.id = null;
  if (!walker) return; saveLife(); if (hook !== null) rod(true); hook = null; fishLine(null); takeTo.f = null; setView(0); placeHand(null); gmClose(false); riding = null; breakOff(); if (!ownEl.hidden) closeOwn(); if (!cont.hidden) closeContainer(); mobRideFrame(null, null); walker = null; own.survival = false; toBar(); sendPlayer(null); lifeEl.hidden = true; deathEl.hidden = true; sneakOn = sneakHeld = false; $('sneakB').classList.remove('on'); breakOff(); useOff(); document.body.classList.remove('flying');
  cam.position.copy(walkSaved.pos); controls.target.copy(walkSaved.target); cam.fov = walkSaved.fov; cam.near = .15; cam.rotation.z = 0; cam.updateProjectionMatrix();
  controls.enabled = true; controls.update();
  document.body.classList.remove('walking'); $('walkUI').hidden = true; ui();
  if (document.pointerLockElement) document.exitPointerLock();
  (navigator as any).keyboard?.unlock?.();
  if (ourFull && document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); ourFull = false;
}
export function walkInput() {
  const k = (c: string) => wKeys.has(c) ? 1 : 0;
  const shift = k('ShiftLeft') || k('ShiftRight'), fly = walker?.flying; // клавиши как в игре: Shift — красться (в полёте — вниз), бег — Ctrl или двойное W
  let fwd = k('KeyW') - k('KeyS'), side = k('KeyA') - k('KeyD'), sprint = k('ControlLeft') || k('ControlRight') || (wLatch && k('KeyW'));
  if (stick.id >= 0) { fwd = -stick.dy; side = -stick.dx; sprint = stick.run ? 1 : 0; } // бег — двойным толчком вперёд (stickFwd)
  wIn.fwd = fwd; wIn.side = side; wIn.sprint = !!sprint; const held = k('Space') === 1 || $('jumpB').classList.contains('on'), queued = jumpQ > 0 && !jumpGap;
  if (queued) jumpQ--; jumpGap = queued; // после нажатия из очереди — тик «отпущен»
  wIn.jump = queued || (held && !jumpQ && !jumpGap); wIn.down = !!(fly && (shift || sneakHeld)); (wIn as any).sneak = !!shift || sneakOn && !fly;
  $('knob').classList.toggle('run', !!(stick.id >= 0 && sprint));
  const u = using(); wIn.using = !!u && u.kind !== 'loaded' && u.kind !== 'cast' && u.kind !== 'spear'; wIn.zoom = u?.kind === 'bow' ? 1 - Math.min(u.t / 20, 1) ** 2 * .15 : 1; // UseEffects: натягивает, заряжает, замахнулся — шаг ×0.2 и не бежит; копью наперевес бежать не мешает
  return wIn;
}
const walkSound: NonNullable<Walker['onSound']> = (what, s, at, n) => {
  if (what === 'swim') sound('entity.player.swim', n, 1 + tri() * .4); else if (what === 'hurtFall') sound(n > 4 ? 'entity.player.big_fall' : 'entity.player.small_fall'); else blockSound(what, s, at);
};
/** шаг игрока и его частицы: вошёл в воду — брызги, бежит — крошки из-под ног (Entity.baseTick) */
let stepped: Walker | null = null;
function stepFx() {
  walker!.onSound ??= walkSound; const w = walker!, v = [w.vx, w.vy, w.vz], was = w.inWater, P = [w.x + .5, w.y + .5, w.z + .5]; w.tick(walkInput());
  const first = stepped !== w; stepped = w; if (first) { preload('splash', 'bubble', 'crit', 'damage', 'sweep'); return; } // первый шаг — брызг нет (firstTick)
  if (w.inWater && !was) { splash(P[0], P[1], P[2], v); const n = Math.min(1, Math.hypot(v[0] * Math.sqrt(.2), v[1], v[2] * Math.sqrt(.2)) * .2); sound(n < .25 ? 'entity.player.splash' : 'entity.player.splash.high_speed', n, 1 + tri() * .4); } else if (w.sprinting && !w.inWater && !w.inLava && !w.sneaking) sprintDust(P[0], P[1], P[2], v);
}
export function walkFrame() {
  ridden.id = riding;
  mobRideFrame(riding, walker); const now = performance.now(); walkAcc += Math.min(250, now - walkLast); walkLast = now;
  while (walkAcc >= TICK && riding !== null) { const i = walkInput(); wPress.clear(); walkAcc -= TICK; if (mining) mineTick(); animTick(); // в вагонетке: свои шаги не считаются — кнопки уходят ядру
    if ((i as any).sneak) { riding = null; sendDismount(); break; } // присел — слезть (место пришлёт ядро)
    if (!mobRide(riding, walker, i, i.jump || wKeys.has('Space') || $('jumpB').classList.contains('on'))) { const f = sgn(i.fwd), s = sgn(i.side), y = Math.round(walker.yaw * 10) / 10, k = f + ',' + s + ',' + y; if (k !== rideSent) { rideSent = k; sendRideInput(f, s, y); } }
    rideSeat(); sendPlayer([walker.x + .2, walker.y + .5, walker.z + .2, walker.x + .8, walker.y + .5 + walker.height(), walker.z + .8], guarded()); }
  if (riding !== null) { walkAcc = Math.min(walkAcc, TICK); rideSeat(); }
  while (walkAcc >= TICK && riding === null) { stepFx(); wPress.clear(); walkAcc -= TICK; if (mining) mineTick(); animTick(); /* сцена: клетка вокруг целого числа, ядро — от целого (+.5) */ sendPlayer([walker.x + .2, walker.y + .5, walker.z + .2, walker.x + .8, walker.y + .5 + walker.height(), walker.z + .8], guarded()); } // 20 тиков в секунду, как в игре
  if (document.body.classList.contains('flying') !== walker.flying) { document.body.classList.toggle('flying', walker.flying); sneakHeld = false; $('sneakB').classList.toggle('on', sneakOn && !walker.flying); } // взлетел / сел — кнопка «красться» показывает своё
  const v = walker.view(walkAcc / TICK), R = Math.PI / 180;
  cam.position.set(v.x, v.y, v.z); cam.rotation.order = 'YXZ';
  cam.rotation.set(-(walker.pitch + v.bobPitch) * R, (180 - walker.yaw) * R, (v.bobRoll + hurtRoll(walkAcc / TICK)) * R);
  if (view) { thirdPerson(v); placeHand(null); }
  else { placePlayer(null); placeHand(walker.life?.dead ? null : { a: walkAcc / TICK, pitch: walker.pitch, yaw: walker.yaw, bob: { x: v.bobX, y: v.bobY, pitch: v.bobPitch, roll: v.bobRoll + hurtRoll(walkAcc / TICK) }, use: using() }); }
  cam.translateX(v.bobX); cam.translateY(v.bobY);
  // угол по высоте, как в игре; но телефон лёжа на сайте (адресная строка, экран ≈3:1) — по бокам вышло бы ~130° и всё тянется: шире, чем при 20:9, не берём
  const wide = LAND.matches ? Math.min(1, 20 / 9 / cam.aspect) : 1, fov = Math.atan(Math.tan(35 * v.fov * R) * wide) * 2 / R; if (Math.abs(cam.fov - fov) > .01) { cam.fov = fov; cam.updateProjectionMatrix(); }
  if (view || hook !== null) cam.updateMatrixWorld(); fishLine(hook, hook === null ? undefined : rodTip());
  fireOverlay(walker.fire > 0);
  lifeHud();
}
// ─── ЗДОРОВЬЕ (выживание) ────────────────────────────────────────────────
// камера от удара и при смерти (GameRenderer.bobHurt): наклон −14° · sin(t⁴·π) на 10 тиков; умер — заваливается на бок до 40°
function hurtRoll(pt: number) {
  const L = walker?.life; if (!L) return 0;
  let r = 0; if (L.dead) r += 40 - 8000 / (Math.min(L.deathTime + pt, 20) + 200);
  const h = L.hurtTime - pt; if (h >= 0) { const k = h / L.hurtDuration; r += -Math.sin(k * k * k * k * Math.PI) * 14; }
  return r;
}
// сердца, сытость и воздух над хотбаром — как Hud.extractPlayerHealth: мигают после удара, при ≤ 4 здоровья дрожат,
// пузыри — когда глаза в воде или воздуха меньше полного (лопается текущий)
const lifeEl = document.createElement('div'); lifeEl.id = 'life'; lifeEl.hidden = true; document.getElementById('hudW')!.append(lifeEl);
const spr = (p: string) => mc.texUrl('gui/sprites/hud/' + p);
let lastHp = 20, shownHp = 20, blinkT = 0, lastHpT = 0, lifeKey = '';
function rnd(seed: number) { let x = (seed ^ 0x5DEECE66D) >>> 0; return () => { x = (Math.imul(x, 1103515245) + 12345) >>> 0; return x >>> 16; }; }
// эффекты справа вверху (Hud.extractEffects): плашка 24×24 и значок 18×18, последние 10 секунд мигает
const effEl = document.createElement('div'); effEl.id = 'effs'; effEl.hidden = true; $('walkUI').append(effEl); let effKey = '';
function effHud() {
  const E = walker?.life?.eff ?? {}, l = Object.keys(E), a = (t: number) => t > 200 ? 1 : Math.max(0, Math.min(.5, t / 100)) + Math.cos(t * Math.PI / 5) * Math.max(0, Math.min(.25, (10 - Math.floor(t / 20)) / 40)); // Hud: альфа значка
  const key = guiS() + l.map(k => k + (E[k] > 200 ? '' : E[k])).join(); if (key === effKey) return; effKey = key; effEl.hidden = !l.length; effEl.style.transform = `scale(${guiS()})`; // не zoom: он умножал бы и отступ под вырез экрана
  effEl.innerHTML = l.map(k => `<i style="background-image:url(${spr('effect_background')})"><img class="px" src="${mc.texUrl('mob_effect/' + k)}" style="opacity:${a(E[k]).toFixed(2)}" alt=""></i>`).join('');
}
function lifeHud() {
  effHud(); const L = walker?.life; if (!L) { lifeEl.hidden = true; return; }
  lifeEl.hidden = false; lifeEl.style.transform = $('hud').style.transform;
  const hp = Math.ceil(L.hp), now = performance.now(), tc = L.ticks;
  if (hp < lastHp && L.cooldown > 0) { lastHpT = now; blinkT = tc + 20; } else if (hp > lastHp && L.cooldown > 0) { lastHpT = now; blinkT = tc + 10; }
  if (now - lastHpT > 1000) { shownHp = hp; lastHpT = now; }
  lastHp = hp;
  const blink = blinkT > tc && Math.floor((blinkT - tc) / 3) % 2 === 1, eye = walker!.eyeInWater(), air = Math.max(0, Math.min(L.air, MAX_AIR));
  const key = [hp, shownHp, blink, hp <= 4 ? tc : 0, L.food, L.sat <= 0 && tc % (L.food * 3 + 1) === 0 ? tc : 0, L.lvl, Math.floor(L.xp * 183), air, eye, armorOf(pinv.items)[0], L.eff.poison ? 1 : 0, L.eff.hunger ? 1 : 0].join(), sick = L.eff.poison ? 'poisoned_' : '', hun = L.eff.hunger ? '_hunger' : '';
  if (key === lifeKey) return; lifeKey = key;
  const r = rnd(tc * 312871), img = (src: string, x: number, y: number) => `<img class="px" src="${src}" style="left:${x}px;top:${y}px" alt="">`;
  let h = ''; const ar = Math.floor(armorOf(pinv.items)[0]);
  if (ar > 0) for (let i = 0; i < 10; i++) h += img(spr('armor_' + (i * 2 + 1 < ar ? 'full' : i * 2 + 1 === ar ? 'half' : 'empty')), i * 8, -27); // Hud.extractArmor
  for (let i = 9; i >= 0; i--) {
    const x = i * 8; let y = -17; if (hp <= 4) y += r() % 2;
    h += img(spr('heart/container' + (blink ? '_blinking' : '')), x, y);
    if (blink && i * 2 < shownHp) h += img(spr('heart/' + sick + (i * 2 + 1 === shownHp ? 'half' : 'full') + '_blinking'), x, y);
    if (i * 2 < hp) h += img(spr('heart/' + sick + (i * 2 + 1 === hp ? 'half' : 'full')), x, y);
  }
  for (let i = 0; i < 10; i++) { const x = 182 - i * 8 - 9, y = -17 + (L.sat <= 0 && tc % (L.food * 3 + 1) === 0 ? r() % 3 - 1 : 0); h += img(spr('food_empty' + hun), x, y); if (i * 2 + 1 < L.food) h += img(spr('food_full' + hun), x, y); else if (i * 2 + 1 === L.food) h += img(spr('food_half' + hun), x, y); } // насыщение кончилось — окорочка дрожат
  h += `<div class="xpB" style="width:182px;background-image:url(${spr('experience_bar_background')})"></div><div class="xpB" style="width:${Math.floor(L.xp * 183)}px;background-image:url(${spr('experience_bar_progress')})"></div>` + (L.lvl ? `<div class="xpL">${L.lvl}</div>` : ''); // ExperienceBar
  if (eye || air < MAX_AIR) { // Hud.extractAirBubbles
    const b = (o: number) => Math.ceil((air + o) * 10 / MAX_AIR), full = b(-2), pop = b(0), empty = 10 - b(air !== 0 && eye ? 1 : 0);
    for (let i = 1; i <= 10; i++) { const x = 182 - (i - 1) * 8 - 9;
      if (i <= full) h += img(spr('air'), x, -27); else if (full !== pop && i === pop && eye) h += img(spr('air_bursting'), x, -27);
      else if (i > 10 - empty) h += img(spr('air_empty'), x, -27 + (empty === 10 && tc % 2 === 0 ? r() % 2 : 0)); }
  }
  lifeEl.innerHTML = h;
  if (L.dead && deathEl.hidden) showDeath(L.last);
}
// ─── РЕЖИМ ИГРЫ: F3+F4 (GameModeSwitcherScreen) ─────────────────────────
// держишь F3, жмёшь F4 — окно выбора (сначала — прошлый режим), F4 ещё раз — следующий, отпустил F3 — режим меняется.
// В прогулке два режима: творческий (летать, неуязвим) и выживание (здоровье и урон)
type Mode = 'creative' | 'survival';
const GM: [Mode, string, string][] = [['creative', 'gameMode.creative', 'grass_block'], ['survival', 'gameMode.survival', 'iron_sword']];
let prevMode: Mode | null = null, gmSel: Mode | null = null;
const gmEl = document.createElement('div'); gmEl.id = 'gmSw'; gmEl.hidden = true; $('walkUI').append(gmEl);
/** новая жизнь: удары — через броню */
const newLife = () => { const l = new Life(); l.guard = (src, dmg) => { const r = guard(pinv.items, src, dmg); toBar(); if (r.broke) { navigator.vibrate?.(25); broken(); } return r.dmg; }; l.diff = diff(); l.onHurt = src => sound(l.dead ? 'entity.player.death' : HURT[src] ?? 'entity.player.hurt', 1, 1 + tri() * .2); return l; };
/** DamageEffects: чем ранило — свой звук */
const HURT: Partial<Record<Src, string>> = { inFire: 'entity.player.hurt_on_fire', campfire: 'entity.player.hurt_on_fire', onFire: 'entity.player.hurt_on_fire', lava: 'entity.player.hurt_on_fire', hotFloor: 'entity.player.hurt_on_fire', drown: 'entity.player.hurt_drown', sweetBerryBush: 'entity.player.hurt_sweet_berry_bush' };
const diff = () => (gfx.diff ?? 2) as Difficulty;
/** здоровье, сытость и опыт помнятся между прогулками; умер — с начала */
export const saveLife = () => { const L = walker?.life; if (L) store.set('mfb-life', L.dead ? '' : JSON.stringify(L.save())); };
const oldLife = () => { const l = newLife(); try { l.load(JSON.parse(store.get('mfb-life') || 'null')); } catch { } return l; };
addEventListener('pagehide', saveLife); document.addEventListener('visibilitychange', () => document.hidden && saveLife());
function setMode(m: Mode, say = true) {
  const w = walker; if (!w) return; const was: Mode = w.life ? 'survival' : 'creative';
  if (say && m !== was) prevMode = was;
  if (m === 'survival' && !w.life) { w.life = oldLife(); w.mayfly = false; w.flying = false; lastHp = shownHp = Math.ceil(w.life.hp); blinkT = lastHpT = 0; } // в выживании не летают: падаешь; мигание сердец — с нуля (у новой жизни тики с 0, старый срок мигал до его конца)
  if (m === 'creative') { saveLife(); w.life = null; w.mayfly = true; deathEl.hidden = true; }
  if (own.survival !== (m === 'survival')) { if (!ownEl.hidden) closeOwn(); if (!cont.hidden) closeContainer(); if (!inv.hidden) closeInv(); own.survival = m === 'survival'; toBar(); } // в выживании предметы тратятся
  lifeKey = '';
  if (gfx.mode !== m) { gfx.mode = m; store.set('mfb-gfx', JSON.stringify(gfx)); }
  if (say && m !== was) { const n = N(GM.find(g => g[0] === m)![1], m), f = N('commands.gamemode.success.self', ''); toast(f ? f.replace(/%(1\$)?s/, n) : t('gmNow').replace('%', n)); } // строка игры: «режим изменён на …»
}
function gmKey() {
  const cur: Mode = walker!.life ? 'survival' : 'creative';
  if (!gmSel) gmSel = prevMode ?? (cur === 'creative' ? 'survival' : 'creative'); // getDefaultSelected
  else gmSel = GM[(GM.findIndex(g => g[0] === gmSel) + 1) % GM.length][0]; // getNext
  gmDraw();
}
function gmClose(apply: boolean) { const m = gmSel; gmSel = null; gmEl.hidden = true; if (apply && m && walker) setMode(m); }
function gmDraw() {
  const name = GM.find(g => g[0] === gmSel)!;
  if (gmEl.hidden) { // открылось — собрать один раз, дальше меняются только имя и рамка
    const S = guiS(), W = GM.length * 31 - 5; gmEl.hidden = false; gmEl.style.setProperty('--s', String(S)); gmX = innerWidth / 2; gmY = innerHeight / 2;
    gmEl.innerHTML = `<div class="gm"><img class="px bg" src="${G('container/gamemode_switcher')}" alt=""><b></b>` +
      GM.map(([m], i) => `<i data-gm="${m}" style="left:${62 - W / 2 + i * 31}px"><img class="px" src="${G('sprites/gamemode_switcher/slot')}" alt=""><img class="px sel" src="${G('sprites/gamemode_switcher/selection')}" alt=""><img class="it" data-m="${m}" alt=""></i>`).join('') + '</div><svg id="gmCur" viewBox="0 0 12 19" hidden><path d="M.5.5v15l3.6-3.4 2.4 5.9 2.6-1.1-2.4-5.7h4.8z" fill="#fff" stroke="#000"/></svg>'; // без подсказки «[ F4 ] — дальше»
    GM.forEach(([m, , it]) => icon(it).then((u: string) => { const im = gmEl.querySelector<HTMLImageElement>(`[data-m="${m}"]`); if (im) im.src = u; }));
  }
  gmEl.querySelector('b')!.textContent = N(name[1], name[0]); gmEl.querySelectorAll<HTMLElement>('i').forEach(e => e.classList.toggle('on', e.dataset.gm === gmSel));
}
/** мышь над окном выбора: навёл на режим — выбран (отпустишь F3 — сменится). Мышь захвачена прогулкой, поэтому стрелку рисуем сами */
let gmX = 0, gmY = 0;
function gmMouse(e: MouseEvent) {
  const lock = !!document.pointerLockElement, cur = gmEl.querySelector<SVGElement>('#gmCur')!;
  if (lock) { gmX = Math.max(0, Math.min(innerWidth, gmX + e.movementX)); gmY = Math.max(0, Math.min(innerHeight, gmY + e.movementY)); } else { gmX = e.clientX; gmY = e.clientY; }
  cur.toggleAttribute('hidden', !lock); cur.style.transform = `translate(${gmX}px,${gmY}px)`;
  for (const el of gmEl.querySelectorAll<HTMLElement>('i')) { const r = el.getBoundingClientRect(); if (gmX >= r.left && gmX < r.right && gmY >= r.top && gmY < r.bottom && el.dataset.gm !== gmSel) { gmSel = el.dataset.gm as Mode; gmDraw(); } }
}
/** масштаб интерфейса — как у хотбара */
const guiS = () => parseFloat(/scale\(([\d.]+)\)/.exec($('hud').style.transform)?.[1] ?? '2') || 2;
// экран смерти (DeathScreen): красный фон, «Вы умерли!», причина (строки игры), «Возродиться» — через секунду
const deathEl = document.createElement('div'); deathEl.id = 'deathOv'; deathEl.hidden = true; $('walkUI').append(deathEl);
const MSG: Record<Src, string> = { magic: 'death.attack.magic', mob: 'death.attack.mob', fall: 'death.fell.accident.generic', inFire: 'death.attack.inFire', campfire: 'death.attack.inFire', onFire: 'death.attack.onFire', lava: 'death.attack.lava', hotFloor: 'death.attack.hotFloor', cactus: 'death.attack.cactus', drown: 'death.attack.drown', inWall: 'death.attack.inWall', sweetBerryBush: 'death.attack.sweetBerryBush', stalagmite: 'death.attack.stalagmite', arrow: 'death.attack.arrow', trident: 'death.attack.trident', explosion: 'death.attack.explosion', starve: 'death.attack.starve' };
const KILLER: Partial<Record<Src, string>> = { arrow: 'entity.minecraft.arrow', trident: 'entity.minecraft.trident' }; // кто убил, если не известен стрелок, — сам снаряд
const N = (k: string, d: string) => (mc.NAMES as any)[k] || d;
// палец: кнопка под ним светится, как под мышью (можно вести с одной на другую), отпустил — нажата; быстрый тап — вспышка видна 0,12 с
const hot = (e: PointerEvent | null) => { const b = e && (document.elementFromPoint(e.clientX, e.clientY)?.closest('#deathOv button:enabled') as HTMLButtonElement | null); deathEl.querySelectorAll('button').forEach(x => x.classList.toggle('hot', x === b)); return b; };
for (const n of ['pointerdown', 'pointermove'] as const) deathEl.addEventListener(n, e => { if (e.pointerType === 'touch') hot(e); });
deathEl.addEventListener('pointerup', e => { if (e.pointerType !== 'touch') return; const b = hot(e); if (b) sound('ui.button.click', .25); if (b) setTimeout(() => { if (b.isConnected && !deathEl.hidden) b.click(); }, 120); });
deathEl.addEventListener('pointercancel', () => hot(null));
deathEl.addEventListener('click', e => { if ((e as PointerEvent).pointerType === 'touch') e.stopPropagation(); }, true); // нажал уже pointerup
function showDeath(src: Src | null) {
  if (!ownEl.hidden) closeOwn(); if (!cont.hidden) closeContainer();
  for (let i = 0; i < pinv.items.length; i++) { const it = pinv.items[i]; if (it) own.drop(it, true); pinv.items[i] = null; } toBar(); // Inventory.dropAll — всё рассыпается вокруг
  { const w = walker!, L = w.life!, n = Math.min(L.lvl * 7, 100); if (n) sendXp([w.x + .5, w.y + .5, w.z + .5], n); L.lvl = 0; L.xp = 0; } // getBaseExperienceReward: уровень × 7, не больше 100; остальное пропало
  if (document.pointerLockElement) document.exitPointerLock();
  const by = killer && (src === 'mob' || src === 'arrow' || src === 'explosion') ? N('entity.minecraft.' + killer, killer) : '';
  const why = src ? N(by && src === 'explosion' ? 'death.attack.explosion.player' : MSG[src], '').replace(/%2\$s/, by || N(KILLER[src] ?? '', '')).replace(/%(1\$)?s/, t('pName')) : '';
  // места — как в игре, в точках интерфейса: заголовок ×2 на 60, причина 85, счёт 100, кнопки 200×20 на высота/4 + 72 и + 96; экран ниже — всё выше, но не налезая
  const S = Math.min(guiS(), innerHeight / 170, innerWidth / 210), H = innerHeight / S, up = Math.max(0, 60 - H / 4), btn = (id: string, y: number, s: string) => `<button id="${id}" style="top:${y}px" disabled>${s}</button>`, top = Math.min(H / 4 + 72, H - 48);
  deathEl.style.setProperty('--s', String(S)); for (const n of ['', '_highlighted', '_disabled']) deathEl.style.setProperty('--b' + n, `url("${G('sprites/widget/button' + n)}")`);
  deathEl.innerHTML = `<div class="ds"><h1 style="top:${60 - up}px">${N('deathScreen.title', 'You Died!')}</h1><p style="top:${85 - up}px">${why}</p><p style="top:${100 - up}px">${N('deathScreen.score.value', 'Score: %s').replace(/%(1\$)?s/, `<em>${walker!.life!.score}</em>`)}</p>${btn('respawnB', top, N('deathScreen.respawn', 'Respawn'))}${btn('deathX', top + 24, t('deathExit'))}</div>`;
  deathEl.hidden = false;
  setTimeout(() => deathEl.querySelectorAll('button').forEach(b => b.disabled = false), 1000); // как в игре: кнопки — через 20 тиков
  ($('respawnB') as HTMLButtonElement).onclick = respawn; ($('deathX') as HTMLButtonElement).onclick = exitWalk;
}
function respawn() {
  const w = walker; if (!w) return;
  w.place(spawn[0], spawn[1], spawn[2]); w.yaw = spawn[3]; w.pitch = 0; w.life = newLife(); w.fire = -20; w.fallDist = 0; w.flying = false;
  deathEl.hidden = true; lastHp = shownHp = 20; lifeKey = '';
  if (DESK.matches) lockMouse();
}
// горишь — огонь внизу экрана, как в игре (ScreenEffectRenderer.renderFire): текстура fire_1 дважды, слева и справа, чуть наклонена
let fireEl: HTMLElement | null = null;
function fireOverlay(on: boolean) {
  if (!on) { if (fireEl) fireEl.hidden = true; return; }
  if (!fireEl) {
    fireEl = document.createElement('div'); fireEl.id = 'fireOv'; fireEl.innerHTML = '<i></i><i></i>'; wui.prepend(fireEl);
    mc.cfetch(mc.texUrl('block/fire_1')).then(r => r.blob()).then(b => createImageBitmap(b).then(im => { // кадры анимации — столбиком
      const n = Math.max(1, Math.round(im.height / im.width)), url = URL.createObjectURL(b);
      fireEl!.style.setProperty('--fire', `url(${url})`); fireEl!.style.setProperty('--frames', String(n)); fireEl!.style.setProperty('--fdur', n * 50 + 'ms');
    })).catch(() => {});
  }
  fireEl.hidden = false;
}
// ─── СТРОИТЬ ИЗ ПРОГУЛКИ ─────────────────────────────────────────────────
// как в игре: по перекрестию, рука — 5 блоков от глаз (творческий). Телефон: тап — нажать (дверь, рычаг…) или поставить, зажал — сломать.
// ПК: ЛКМ — сломать, ПКМ — нажать/поставить (зажал — ставит дальше, 5 раз в секунду), Shift+ПКМ — поставить даже на сундук/дверь,
// колёсико — блок с полки, СКМ — взять блок, E — инвентарь
/** открыто окно: творческое, контейнер, свой инвентарь */
const anyWin = () => !inv.hidden || !cont.hidden || !ownEl.hidden;
/** LivingEntity.createItemStackToDrop: из рук вперёд по взгляду; random — в стороны (умер) */
own.drop = (it, random) => {
  const w = walker; if (!w) return; const D = Math.PI / 180, r = Math.random, a = r() * Math.PI * 2, p = r() * .5, q = .02 * r(), sx = Math.sin(w.pitch * D), cx = Math.cos(w.pitch * D), sy = Math.sin(w.yaw * D), cy = Math.cos(w.yaw * D);
  sendDrop([w.x + .5, w.y + .5 + w.eye - .3, w.z + .5], random ? [-Math.sin(a) * p, .2, Math.cos(a) * p] : [-sy * cx * .3 + Math.cos(a) * q, -sx * .3 + .1 + (r() - r()) * .1, cy * cx * .3 + Math.sin(a) * q], it);
};
const center = () => { const r = canvas.getBoundingClientRect(); return { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }; };
const REACH = 5; // от глаз, как у творческого игрока
const reach = () => { if (walker?.life?.dead) return null; const h = cast(center(), thruFluid); return h && h.dist <= REACH ? h : null; }; // сквозь воду и лаву, как в игре
// поставить в себя нельзя — как в игре (BlockItem.canPlace → Level.isUnobstructed): мешает только столкновение ставимого блока
// (провод, факел, кнопка, ковёр под ногами — можно; целый блок впритык — тоже: касание не пересечение)
hooks.blocked = list => { const w = walker; if (!w) return false; const h = w.height();
  return list.some(([k, s]) => { const [x, y, z] = k.split(',').map(Number);
    return (collisionOf(s) ?? FULL_BOX).some(b => b[0] + x < w.x + .3 && b[3] + x > w.x - .3 && b[2] + z < w.z + .3 && b[5] + z > w.z - .3 && b[1] + y < w.y + h && b[4] + y > w.y); }); };
// у этих блоков в игре по ПКМ открывается окно (сундук, верстак, печь…) — блок на них ставится только с Shift
const GUI = /(^|_)(chest|barrel|shulker_box|crafting_table|furnace|smoker|anvil|enchanting_table|brewing_stand|hopper|dispenser|dropper|loom|stonecutter|grindstone|cartography_table|smithing_table|beacon|lectern|bed|crafter|command_block|structure_block|jigsaw|bell|cake|jukebox|respawn_anchor|composter|vault|trial_spawner|decorated_pot|chiseled_bookshelf|shelf)$/;
// бросок и лук (как в игре: блок под взглядом нажимается первым, потом — предмет в руке). Предметы в прогулке не кончаются — ponytail
const THROW = /^(snowball|egg|blue_egg|brown_egg|experience_bottle|ender_pearl)$/, held = () => mc.baseOf(st.cur ?? ''), isBow = () => held() === 'bow', isXbow = () => held() === 'crossbow';
let pearlAt = 0; // жемчуг: перезарядка 1 с (use_cooldown)
function shoot(what: string, ticks?: number, item?: unknown) {
  const w = walker; if (!w) return;
  if (what === 'ender_pearl') { if (performance.now() - pearlAt < 1000) return; pearlAt = performance.now(); }
  if (what === 'bow') { const f = Math.min(1, (ticks ?? 0) / 20), pw = Math.min(1, (f * f + f * 2) / 3); sound('entity.arrow.shoot', 1, 1 / (Math.random() * .4 + 1.2) + pw * .5); } // BowItem.releaseUsing
  else if (what === 'crossbow') sound('item.crossbow.shoot'); else if (what === 'trident') sound('item.trident.throw'); else sound(`entity.${/egg$/.test(what) ? 'egg' : what}.throw`, .5, .4 / (Math.random() * .4 + .8));
  sendThrow({ what: /egg$/.test(what) ? 'egg' : what, pos: [w.x + .5, w.y + .5, w.z + .5], eye: w.eye, yaw: w.yaw, pitch: w.pitch, /* поворот — в градусах, как в игре (камера: cam.rotation = −pitch·R, 180 − yaw) */ move: [w.x - w.px, w.y - w.py, w.z - w.pz], onGround: w.onGround, held: ticks, item });
}
// лук: зажал — натягивает, отпустил — выстрел (сила по времени натяжения, как BowItem.getPowerForTime)
// жемчуг упал (ThrownEnderpearl.onHit): ноги — в место жемчуга в начале его последнего тика, скорость 0, падение сброшено, урон 5 (как от падения; в творческом — нет)
coreHooks.teleport = (p, dmg) => { const w = walker; if (!w) return; if (riding !== null && mobSeat(riding)) riding = null; /* лошадь сбросила */ w.place(p[0] - .5, p[1] - .5, p[2] - .5); w.fallDist = 0; if (dmg) { sound('entity.player.teleport'); w.life?.hurt('fall', dmg); } }; // жемчуг (урон 5) или слез с вагонетки
// арбалет (CrossbowItem): зажал — заряжается 1.25 с (заряд держится), следующее нажатие — выстрел; отпустил раньше — не зарядился
let xbowLoaded = false, xbowTimer: any = 0, xbowT = 0, xbowSaid = 0;
/** чем занята рука: лук или арбалет натягивают, арбалет заряжен */
const using = (): Use => { const t = (from: number) => (performance.now() - from) / 50; if (shieldAt && (shieldOff ? offHeld() : held()) === 'shield') return { kind: 'shield', t: t(shieldAt), off: shieldOff }; if (eatAt && (eatOff ? offHeld() : held()) === eatItem) return { kind: 'eat', t: t(eatAt), n: FOOD[eatItem][3], off: eatOff }; if (useAt && useItem === held()) return isTrident() ? { kind: 'trident', t: t(useAt) } : { kind: 'spear', t: t(useAt), hit: t(stabAt) }; if (hook !== null && held() === 'fishing_rod') return { kind: 'cast' }; return isBow() && bowT ? { kind: 'bow', t: t(bowT) } : isXbow() ? xbowLoaded ? { kind: 'loaded' } : xbowTimer ? { kind: 'crossbow', t: t(xbowT) } : null : null; };
const xbowStart = () => { clearTimeout(xbowTimer); if (!arrow(false)) { xbowTimer = 0; return; } xbowT = performance.now(); xbowSaid = 0; xbowTimer = setTimeout(() => { xbowTimer = 0; if (!isXbow() || !arrow(true)) return; xbowLoaded = true; sound('item.crossbow.loading_end', 1, 1 / (Math.random() * .5 + 1) + .2); navigator.vibrate?.(30); toast('Арбалет заряжен'); }, 1250); };
const xbowStop = () => { clearTimeout(xbowTimer); xbowTimer = 0; };
// трезубец (TridentItem): замахнулся на 10 тиков и отпустил — бросок; копьё (KineticWeapon): держишь наперевес — урон по скорости сближения, считает ядро
let useAt = 0, useItem = '', stabAt = 0;
// удочка (FishingRodItem): ПКМ — забросить, ещё раз — подмотать; убрал из рук — поплавок пропал
let hook: number | null = null, rodSent = false; // rodSent — ждём ответ ядра
const rod = (off = false) => { const w = walker; if (rodSent && !off || !w) return; rodSent = true; if (!off) sound('entity.fishing_bobber.' + (hook !== null ? 'retrieve' : 'throw'), hook !== null ? 1 : .5, .4 / (Math.random() * .4 + .8)); sendRod({ pos: [w.x + .5, w.y + .5, w.z + .5], eye: w.eye, yaw: w.yaw, pitch: w.pitch, off }); };
coreHooks.hook = (id, n) => { hook = id; rodSent = false; if (n && held() === 'fishing_rod') wear(n); };
/** откуда тянется леска (getPlayerHandPos): от первого лица — кончик удочки (точка экрана при 16:9, ниже — в осях камеры), со стороны — у правой руки */
function rodTip() {
  if (!view) return cam.localToWorld(new THREE.Vector3(.448, -.048, -.686)); const w = walker!, v = w.view(walkAcc / TICK), b = w.yaw * Math.PI / 180, s = Math.sin(b), c = Math.cos(b); // ponytail: по взгляду, а не по телу
  return new THREE.Vector3(v.x - c * .35 - s * .8, v.y - .45 - (w.sneaking ? .1875 : 0), v.z - s * .35 + c * .8);
}
// щит (ShieldItem, BlocksAttacks): держишь ПКМ — закрыт; в левой руке — если правой нажимать нечего
let shieldAt = 0, shieldOff = false;
const shieldUp = (off: boolean) => { shieldAt = performance.now(); shieldOff = off; };
// еда (Consumable, FoodProperties): держишь ПКМ — ест, если не сыт (или еда такая, что можно всегда); в творческом — всегда и не тратится
let eatAt = 0, eatOff = false, eatItem = '', eatTick = 0;
FOOD.milk_bucket ??= [0, 0, 1, 32, 1, 'bucket']; // молоко — не еда (в данных игры его тут нет): пьётся всегда, снимает эффекты
const canEat = (n: string | null) => { const f = n && FOOD[n], L = walker?.life; return !!f && (!L || !!f[2] || L.food < 20); };
const eatOn = (off: boolean) => { eatItem = (off ? offHeld() : held())!; eatOff = off; eatTick = 0; eatAt = performance.now(); };
const crumbs = (n: number) => { const w = walker!, dr = FOOD[eatItem][4]; sound(eatItem === 'honey_bottle' ? 'item.honey_bottle.drink' : dr ? 'entity.generic.drink' : 'entity.generic.eat', dr ? .5 : Math.random() < .5 ? .5 : 1, dr ? .9 + Math.random() * .1 : 1 + tri() * .2); if (!FOOD[eatItem][4]) eatParticles(eatItem, w.x + .5, w.y + .5 + w.eye, w.z + .5, w.yaw, w.pitch, n); };
function eatStep(t: number, n: number) {
  for (const to = Math.min(n, Math.floor(t)); eatTick < to;) { eatTick++; if (eatTick > Math.floor(n * .21875) && (n - eatTick) % 4 === 0) crumbs(5); }
  if (t < n) return; crumbs(16); const f = FOOD[eatItem], slot = eatOff ? OFFHAND : st.slot; { const L = walker!.life; if (L) { L.eat(f[0], f[1]); if (eatItem === 'milk_bucket') L.eff = {}; else if (eatItem === 'honey_bottle') delete L.eff.poison; } if (eatItem !== 'milk_bucket') sound('entity.player.burp', .5, Math.random() * .1 + .9); }
  if (own.survival) { const it = pinv.items[slot]; pinv.shrink(slot, 1); if (f[5]) { const rest = { id: 'minecraft:' + f[5], count: 1 }; if ((it?.count ?? 0) <= 1) pinv.items[slot] = rest; else give(rest); } toBar(); } // UseRemainder: миска, бутылочка
  if (canEat(eatOff ? offHeld() : held())) eatOn(eatOff); else eatAt = 0; // держит дальше — ест следующее
}
/** торт (CakeBlock.eat): кусок — 2 сытости; со свечой — свеча падает */
function cake(k: string, s: string) {
  const m = /^minecraft:(?:(\w*candle)_)?cake\[/.exec(s); if (!m) return false; const L = walker?.life; if (L && L.food >= 20) return false;
  const b = m[1] ? 0 : +(/bites=(\d)/.exec(s)?.[1] ?? 0); edit([[k, b < 6 ? `minecraft:cake[bites=${b + 1}]` : null]]); if (m[1]) own.drop({ id: 'minecraft:' + m[1], count: 1 }); L?.eat(2, .4); return true;
}
let lvlAt = 0; // Player.giveExperienceLevels: каждый 5-й уровень — звон, не чаще раза в 5 с
coreHooks.xp = n => { const L = walker?.life; if (!L) return; const was = L.lvl; L.giveXp(n); if (L.lvl > was && L.lvl % 5 === 0 && performance.now() - lvlAt > 5000) { lvlAt = performance.now(); sound('entity.player.levelup', Math.min(1, L.lvl / 30) * .75); } };
/** ядру: чем игрок защищён */
const guarded = () => { const w = walker!, L = w.life, u = using(); return { inv: !L || L.dead, dead: L?.dead, hot: L && L.cooldown > 10 ? L.lastHurt : undefined, eye: w.eye, look: /^minecraft:carved_pumpkin$/.test(pinv.items[39]?.id ?? '') ? undefined : [w.yaw, w.pitch], diff: diff(), hold: [held(), offHeld() ?? ''], shield: u?.kind === 'shield' && u.t >= SHIELD_DELAY ? w.yaw : undefined }; };
// по игроку ударило: стрела, трезубец, взрыв (LivingEntity.hurtServer, knockback)
let killer = ''; // какой моб ударил последним
coreHooks.hit = e => {
  const w = walker; if (!w) return; const L = w.life, fresh = !L || L.cooldown <= 10; if (e.by) killer = e.by; else if (!e.blocked) killer = ''; if ((e.src === 'explosion' || e.by) && L) e = { ...e, dmg: L.diff === 0 ? 0 : L.diff === 1 ? Math.min(e.dmg / 2 + 1, e.dmg) : L.diff === 3 ? e.dmg * 1.5 : e.dmg }; // взрывы и мобы — по сложности (scalesWithDifficulty)
  if (e.blocked) { sound('item.shield.block', 1, .8 + Math.random() * .4); wear(shieldWear(e.dmg), shieldOff ? OFFHAND : st.slot); if (!using()) shieldAt = 0; L?.blocked(); }
  else if (L?.hurt(e.src, e.dmg)) {
    if (e.fire) w.fire = Math.max(w.fire, e.fire); if (e.bane) L.affect(...e.bane);
    if (e.dir && fresh && riding === null) { const l = Math.hypot(...e.dir); if (l > .003) { w.vx = w.vx / 2 + e.dir[0] / l * .4; w.vz = w.vz / 2 + e.dir[1] / l * .4; if (w.onGround) w.vy = Math.min(.4, w.vy / 2 + .4); } } // отбросило по полёту снаряда
  }
  if (e.push && riding === null && !(w.flying && !L)) { w.vx += e.push[0]; w.vy += e.push[1]; w.vz += e.push[2]; }
};
const isTrident = () => held() === 'trident', isSpear = () => held() in SPEARS;
const holdOn = () => { const it = pinv.items[st.slot]; if (isTrident() && own.survival && it && damageOf(it) >= maxDamage(it) - 1) return; useAt = performance.now(); useItem = held(); stabAt = 0; if (isSpear()) sound(`item.spear${woodSpear()}.use`); }; // nextDamageWillBreak — не бросается
function holdOff() {
  const t = useAt && useItem === held() ? (performance.now() - useAt) / 50 : 0; useAt = 0; if (!isTrident() || t < 10) return;
  wear(); const it = pinv.items[st.slot]; shoot('trident', undefined, it ? { ...it, count: 1 } : undefined); spend();
}
/** копьё: наперевес — каждый тик (ticks — с нажатия), укол — ticks −1 с уроном */
function stab(ticks: number, dmg?: number) { const w = walker!; if (ticks < 0) sound(`item.spear${woodSpear()}.attack`); sendStab({ item: held(), pos: [w.x + .5, w.y + .5, w.z + .5], eye: w.eye, yaw: w.yaw, pitch: w.pitch, move: [w.x - w.px, w.y - w.py, w.z - w.pz], ticks, dmg, creative: !w.life }); }
const woodSpear = () => held() === 'wooden_spear' ? '_wood' : '';
coreHooks.stabbed = () => { if (performance.now() - stabAt > 500) stabAt = performance.now(); sound(`item.spear${woodSpear()}.hit`); }; // onKineticHit: отдача 10 тиков
let atk = 100, swapT = 100, atkItem = ''; // тиков с прошлого удара (attackStrengthTicker) и с промаха или смены предмета (itemSwapTicker — рука поднимается)
const dressed: string[] = [];
/** каждый тик прогулки: перезарядка удара, копьё наперевес */
function weaponTick() {
  atk++; swapT++; if (atkItem !== held()) { atkItem = held(); atk = swapT = 0; } if (hook !== null && held() !== 'fishing_rod') { rod(true); hook = null; } const u = using(); if (walker?.life) walker.life.diff = diff();
  if (u?.kind === 'eat') eatStep(u.t, u.n);
  if (xbowTimer) { const k = (performance.now() - xbowT) / 1250; if (k >= .2 && !xbowSaid) { xbowSaid = 1; sound('item.crossbow.loading_start', .5); } if (k >= .5 && xbowSaid < 2) { xbowSaid = 2; sound('item.crossbow.loading_middle', .5); } } // CrossbowItem.onUseTick
  for (let i = 36; i < 40; i++) { const id = pinv.items[i]?.id ?? ''; if (id !== dressed[i]) { if (id && dressed[i] !== undefined) sound(equipSound(id)); dressed[i] = id; } } // LivingEntity.onEquipItem — из руки и из окна
  const k = attackScale(atkItem, atk), el = $('atkI'), full = k >= 1 && attackDelay(atkItem) > 5 && anyMobs() && !!mobAim(), show = k < 1 || full; if (el.hidden === show) { el.hidden = !show; if (!el.childElementCount) el.innerHTML = ['full', 'background', 'progress'].map(n => `<div style="background-image:url(${spr('crosshair_attack_indicator_' + n)})"></div>`).join(''); } // полоска перезарядки под перекрестием (Hud.extractCrosshair)
  if (show) { el.classList.toggle('full', full); (el.lastElementChild as HTMLElement).style.width = Math.floor(k * 17) / 16 * 100 + '%'; }
  if (u?.kind === 'spear' && u.t >= SPEARS[held()].delay && u.t <= SPEARS[held()].delay + SPEARS[held()].hurt[0]) stab(Math.floor(u.t));
}
const xbowFire = () => { if (!xbowLoaded) return false; xbowLoaded = false; shoot('crossbow'); wear(); return true; };
const FIRE = /^(flint_and_steel|fire_charge)$/;
/** огниво изнашивается, огненный шар тратится. ponytail: и когда зажечь не вышло — решает ядро, ответа не ждём */
const lit = () => (held() === 'fire_charge' ? sound('item.firecharge.use', 1, 1 + tri() * .2) : sound('item.flintandsteel.use', 1, Math.random() * .4 + .8), held() === 'fire_charge' ? spend() : wear());
/** пустое ведро (BucketItem.use, ClipContext.Fluid.SOURCE_ONLY): по лучу — первый источник воды/лавы или блок; блок — если в нём вода (залит) или это снег.
 *  Текущая вода луч не останавливает */
function bucketAt(h: ReturnType<typeof reach>) {
  const o = ray.ray.origin, d = ray.ray.direction, end = Math.min(h?.dist ?? REACH, REACH);
  for (let t = 0; t <= end; t += .05) { const k = `${Math.round(o.x + d.x * t)},${Math.round(o.y + d.y * t)},${Math.round(o.z + d.z * t)}`, s = world.get(k);
    if (s && /^minecraft:(water|lava)\[level=0\]$/.test(s)) return k; }
  const s = h?.key ? world.get(h.key) : null;
  return s && (/waterlogged=true/.test(s) || s === 'minecraft:powder_snow') ? h!.key : null;
}
/** крадёшься: Shift или кнопка «красться» на телефоне — тогда ПКМ/тап по сундуку, верстаку, рычагу ставит блок, а не открывает (как в игре) */
const crouched = () => !!(wIn as any).sneak;
let bowT = 0;
/** в выживании нужна стрела: есть ли, take — потратить (BowItem, CrossbowItem.draw) */
const arrow = (take: boolean) => { if (!own.survival) return true; const i = pinv.find(n => /(^|_)arrow$/.test(n)); if (i < 0) return false; if (take) { pinv.shrink(i); toBar(); } return true; };
const bowStart = () => { if (arrow(false)) bowT = performance.now(); }, bowRelease = () => { if (!bowT) return; const t = Math.round((performance.now() - bowT) / 50); bowT = 0; if (isBow() && arrow(t >= 3)) { shoot('bow', t); if (t >= 3) wear(); } }; // слабее 0.1 (3 тика) — не выстрел, стрела остаётся
/** нажать ПКМ: сначала блок, потом предмет в руке; сработало — взмах (InteractionResult.Success) */
export function wUse() { const n = asks, r = riding; const did = use() === true || asks !== n || riding !== r || anyWin(); if (did) swingArm(); return did; }
/** на что моб откликается (Mob.interact); подошло ли — решит ядро */
const MOB_USE = /^(wheat|carrot|potato|beetroot|(wheat|melon|pumpkin|beetroot|torchflower)_seeds|pitcher_pod|shears|bucket|flint_and_steel|fire_charge|bowl|\w+_dye|\w+_spawn_egg)$/, WOLF_USE = /^(bone|(cooked_)?(beef|chicken|mutton|porkchop|rabbit|cod|salmon)|rotten_flesh|tropical_fish|pufferfish|rabbit_stew)$/;
coreHooks.rideFell = n => { walker?.life?.hurt('fall', n); };
coreHooks.mobUsed = (what, id) => { if (what === 'ride' && walker) { riding = id; mounted(id, walker); rideSeat(); } if (what === 'sit' || what === 'ride') return; if (what === 'shear' || what === 'lit' && held() === 'flint_and_steel') wear(); else spend(what === 'milk' ? 'milk_bucket' : what === 'stew' ? 'mushroom_stew' : undefined); };
function use(): unknown {
  const mob = mobAim(); if (mob && (MOB_USE.test(held()) || mob.type === 'wolf' && WOLF_USE.test(held()) || mob.type === 'cat' && /^(cod|salmon)$/.test(held()) || tameMob(mob.id) || steedUse(mob.id, mob.type, crouched()))) { sendMobUse(mob.id, held()); return true; }
  const c = cartAim(); if (c) { const w = walker; if (c.type === 'chest_minecart' || c.type === 'hopper_minecart') { openCart(c.id, c.type); return; }
    if (c.type === 'minecart' && w && !crouched() && riding === null) { riding = c.id; rideSent = ''; sendRide(c.id, w.yaw); rideSeat(); return; } if (w && c.type === 'furnace_minecart') sendCartUse(c.id, held(), [w.x + .5, w.y + .5, w.z + .5]); return; } // вагонетка ближе блока: печке — топливо (сесть — дальше)
  const h = reach();
  const sneak = crouched(), s = h?.key ? world.get(h.key) : null;
  if (h && s && !sneak) { // как в игре: сначала — нажать на блок; крадёшься — ставишь
    if (FIRE.test(held()) && /^minecraft:tnt\[/.test(s)) { sendIgnite(h.key, h.normal, true); return lit(); } // TntBlock.useItemOn: огниво — поджечь
    if (handUse(h as any, false)) return; // пластинка, книга, полки — рукой, без окна
    if (/^minecraft:bell\[/.test(s)) { sound('block.bell.use', 2, 1, h.key.split(',').map(Number)); return true; } // BellBlock.attemptToRing. ponytail: сам колокол не качается
    if (cake(h.key, s)) return true;
    if (potUse(h.key)) return; // горшки: посадить растение, положить предмет
    if (mc.use(s, true)) return act(center(), 'use');
    if (GUI.test(mc.parse(s).name) || /iron_(door|trapdoor)/.test(s)) return; // окно игры / железная дверь — блок не ставится
  }
  if (FIRE.test(held())) { if (h?.key) { sendIgnite(h.key, h.normal, false); lit(); } return; } // огниво, огненный шар: зажечь костёр, свечу — или огонь на блок
  if (held() === 'bucket') { const k = bucketAt(h), b = k ? world.get(k) ?? '' : ''; if (k) { sendBucket(k, false); sound('item.bucket.fill' + (b.startsWith('minecraft:lava') ? '_lava' : b === 'minecraft:powder_snow' ? '_powder_snow' : '')); spend(b.startsWith('minecraft:lava') ? 'lava_bucket' : b === 'minecraft:powder_snow' ? 'powder_snow_bucket' : 'water_bucket'); } return; } // пустое ведро — набрать (сквозь текущую воду — до источника)
  if (held() === 'water_bucket' && h?.key && s && /waterlogged=false/.test(s)) { sendBucket(h.key, true); sound('item.bucket.empty'); return spend('bucket'); } // ведро воды в плиту, ступеньку… — залить сам блок
  if (/minecart$/.test(held())) { if (h?.key && s && /^minecraft:[a-z_]*rail\[/.test(s)) { sendCart(h.key, held()); spend(); } return; } // вагонетка — только на рельс (MinecartItem.useOn), как блок не ставится
  if (THROW.test(held())) { const cd = held() === 'ender_pearl' && performance.now() - pearlAt < 1000; shoot(held()); if (!cd) spend(); return; } // снежок, яйцо, пузырёк — бросить (и в воздух)
  if (held() === 'fishing_rod') return rod();
  if (isBow() || isXbow() || isTrident() || isSpear()) return;
  if (equip()) return true; if (!h) return;
  act(center(), 'place');
}
/** надеть из руки (Equippable.swapWithEquipmentSlot): снятое — в руку; голова и тыква — только через инвентарь */
let worn = 0;
function equip() {
  const it = pinv.items[st.slot], to = it ? equipSlot(it.id) : -1; if (!it || to < 36 || !GEAR[held()]?.w) return false;
  if (performance.now() - worn < 350) { worn = performance.now(); return true; } worn = performance.now(); // кнопка зажата — не меняем туда-сюда
  const was = pinv.items[to]; pinv.items[to] = { ...it, count: 1 }; if (own.survival) pinv.items[st.slot] = was; toBar(); return true;
}
let useT: ReturnType<typeof setInterval> | null = null; // зажал ПКМ — ставит каждые 4 тика, как в игре
const useOn = () => { useOff(); if (isBow()) { if (!reachUses()) bowStart(); return; } if (isXbow()) { if (!reachUses() && !xbowFire()) xbowStart(); return; } if (isTrident() || isSpear()) { if (!reachUses()) holdOn(); return; } if (held() === 'shield') { if (!reachUses()) shieldUp(false); return; }
  if (!wUse()) { if (canEat(held())) return eatOn(false); if (offHeld() === 'shield') return shieldUp(true); if (canEat(offHeld())) return eatOn(true); } if (anyWin() || held() === 'fishing_rod') return; useT = setInterval(() => { if (anyWin()) useOff(); else wUse(); }, 200); }, useOff = () => { if (useT) clearInterval(useT); useT = null; bowRelease(); xbowStop(); holdOff(); shieldAt = eatAt = 0; };
/** под взглядом блок, который нажимается рукой (тогда лук не натягивается) */
const reachUses = () => { const h = reach(), s = h?.key ? world.get(h.key) : null; if (!s || crouched()) return false; if (mc.use(s, true) || GUI.test(mc.parse(s).name)) { wUse(); return true; } return false; };
/** моб под прицелом — ближе блока и вагонетки */
const mobAim = () => { const h = reach(), d = Math.min(h?.dist ?? 3, 3), c = cartAt(ray.ray, d, riding); return mobAt(ray.ray, c?.dist ?? d, riding); };
/** вагонетка под прицелом ближе блока, в досягаемости игрока до сущностей (3 блока — entity_interaction_range) */
const cartAim = () => { const h = reach(); const c = cartAt(ray.ray, Math.min(h?.dist ?? 3, 3), riding); return c; }; // свою вагонетку не видно
// ─── ЕЗДА В ВАГОНЕТКЕ ───────────────────────────────────────────────────
// Minecart.interact: нажал по обычной вагонетке (не присев) — сел. Седок — на 0.1875 выше её низа минус 0.6 (точка посадки игрока), камера едет с моделью
// вагонетки. Кнопки вперёд/назад/вбок уходят ядру: почти стоящую вагонетку они подталкивают по взгляду (OldMinecartBehavior). Присел — слез: место
// слезания считает ядро (сбоку, сзади, спереди; нет места — на крышу). Вагонетку сломали — слез на месте
let riding: number | null = null, rideSent = '';
const sgn = (v: number) => v > .3 ? 1 : v < -.3 ? -1 : 0;
function rideSeat() { const m = riding === null ? null : mobSeat(riding); if (m && walker) { walker.place(m.x, m.y, m.z); walker.fallDist = 0; walker.bob = walker.oBob = 0; return; } const v = riding === null ? null : cartView(riding), w = walker; if (!w) return; if (!v) { riding = null; return; } w.place(v.x, v.y + .1875 - .6, v.z); w.fallDist = 0; w.bob = w.oBob = 0; w.vx = w.vy = w.vz = 0; }
cartGone.add(id => { if (riding === id) riding = null; });
let hitDone = false; // удар по сущности — раз за нажатие (зажатая кнопка ломает только блоки)
// ─── ЛОМАНИЕ (MultiPlayerGameMode) ──────────────────────────────────────
// зажал — ломает то, что под перекрестием, пока держишь. Творческий: сразу и дальше раз в 6 тиков (пауза 5). Выживание: прогресс за тик
// (core/player/mining.ts — скорость предмета, твёрдость, годен ли инструмент, на земле ли, глаза в воде) копится, пока смотришь на тот же блок;
// дошёл до 1 — сломан, пауза 5; трещины — ⌊прогресс × 10⌋. Отвёл взгляд с блоков — прогресс сброшен
addEventListener('click', e => { if ((e as PointerEvent).pointerType === 'mouse' && (e.target as HTMLElement)?.closest?.('#deathOv button')) sound('ui.button.click', .25); }, true);
let mining = false, mDelay = 0, mk = '', mProg = 0, mTicks = 0;
const crackOff = () => setCrack(0, 0, 0, undefined, -1);
const eyeWet = () => { const w = walker!, s = world.get(`${Math.floor(w.x + .5)},${Math.floor(w.y + w.eye + .5)},${Math.floor(w.z + .5)}`) ?? ''; return /^minecraft:(water|bubble_column|kelp|kelp_plant|seagrass|tall_seagrass)\b/.test(s) || /waterlogged=true/.test(s); };
const progress = (s: string) => destroyProgress(held(), s, walker!.onGround, eyeWet());
/** сломал блок — инструмент износился (Item.mineBlock) */
const dugWith = (s: string) => { const it = pinv.items[st.slot], n = mc.parse(s).name.replace('minecraft:', ''); if (it) wear(mineWear(it, HARDNESS[n] ?? 0, n)); };
function mineStart() { // startDestroyBlock
  const it = held(), life = walker!.life; // Minecraft.startAttack
  if (isSpear()) { if (hitDone || atk < attackDelay(it)) return; hitDone = true; swingArm(); stab(-1, attackDamage(it, 1)); atk = 0; return; } // копьё блоки не ломает; пока не готово (MINIMUM_ATTACK_CHARGE 1) — не бьёт
  if (!hitDone || reach()) swingArm(); // взмах при любом ударе, даже мимо — но мимо только один раз за нажатие
  const mob = mobAim(); if (mob) { if (!hitDone) { // Player.attack
      hitDone = true; const w = walker!, k = attackScale(it, atk + .5), strong = k > .9, run = w.sprinting && strong, crit = strong && w.fallDist > 0 && !w.onGround && !w.inWater && !w.sprinting && riding === null,
        how = crit ? 'crit' : strong && !run && w.onGround && /_sword$/.test(it) && Math.hypot(w.vx, w.vz) < .25 ? 'sweep' : strong ? 'strong' : 'weak'; // isSweepAttack: стоит или идёт, не бежит
      sendMobHit(mob.id, Math.max(0, attackDamage(it, k, w.fallDist) - (w.life?.eff.weakness ? 4 * (.2 + k * k * .8) : 0)) * (crit ? 1.5 : 1), { pos: [w.x + .5, w.y + .5, w.z + .5], yaw: w.yaw, how, run, charge: k });
      if (run) sound('entity.player.attack.knockback'); atk = 0; // остальное озвучит ядро: попал — crit, sweep…, мимо защиты — nodamage
       life?.addExh(.1); if (GEAR[it]?.dm) wear(/_(axe|pickaxe|shovel|hoe)$/.test(it) ? 2 : 1); if (run) { w.vx *= .6; w.vz *= .6; w.sprinting = false; } } return; }
  const c = cartAim(); if (c) { if (!hitDone) { hitDone = true; const w = walker!, k = attackScale(it, atk + .5), run = w.sprinting && k > .9; sendCartHit(c.id, attackDamage(it, k, w.fallDist), !life, run ? w.yaw : undefined); if (run) sound('entity.player.attack.knockback'); sound(k > .9 ? 'entity.player.attack.strong' : 'entity.player.attack.weak'); atk = 0; life?.addExh(.1);
      if (run) { w.vx *= .6; w.vz *= .6; w.sprinting = false; } } return; } // Player.attack: сила по перезарядке, с разбега — толчок
  const h = reach(), s = h?.key ? world.get(h.key) : undefined; if (!h?.key || !s) { mk = ''; crackOff(); if (!hitDone) atk = swapT = 0; hitDone = true; return; } // мимо — удар заряжается заново
  if (!life && GEAR[it]?.nc) return; // меч, трезубец, булава в творческом блоки не ломают (Tool.canDestroyBlocksInCreative)
  const kxyz = h.key.split(',').map(Number) as [number, number, number], crumble = () => breakParticles(s, ...kxyz); // крошки (LevelEvent 2001)
  if (!walker!.life) { crumble(); act(center(), 'break'); mDelay = 5; mk = ''; return; } // творческий — сразу
  if (progress(s) >= 1) { walker!.life.addExh(.005); crumble(); /* Block.playerDestroy */ act(center(), 'break'); dugWith(s); mk = ''; crackOff(); return; } // ломается с одного касания (трава, факел…)
  if (/^minecraft:note_block\[/.test(s)) play(noteSound(s, world.get(`${kxyz[0]},${kxyz[1] + 1},${kxyz[2]}`) || undefined), kxyz); // NoteBlock.attack
  mk = h.key; mProg = 0; mTicks = 0; warmBlock(s); blockSound('hit', s, kxyz); if (h.normal) hitParticles(s, ...kxyz, h.normal); // начал ломать — крошка с грани (addBreakingBlockEffects)
}
function mineTick() { // continueDestroyBlock — каждый тик, пока зажато
  if (isSpear()) return; if (reach()) swingArm(); // continueAttack: ломаешь — взмах (новый — не раньше середины старого), и в паузе между блоками тоже
  if (mDelay > 0) { mDelay--; return; }
  const h = reach(); if (cartAim() || mobAim() || !h?.key) { mineStart(); return; }
  if (!walker!.life && GEAR[held()]?.nc) return;
  if (!walker!.life) { const s0 = world.get(h.key); if (s0) breakParticles(s0, ...(h.key.split(',').map(Number) as [number, number, number])); act(center(), 'break'); mDelay = 5; return; }
  if (h.key !== mk) { mineStart(); return; }
  const s = world.get(h.key); if (!s) { mk = ''; crackOff(); return; }
  mProg = Math.fround(mProg + progress(s));
  const [x, y, z] = h.key.split(',').map(Number);
  if (mProg >= 1) { walker!.life.addExh(.005); breakParticles(s, x, y, z); act(center(), 'break'); dugWith(s); mk = ''; mProg = 0; mDelay = 5; crackOff(); return; }
  if (++mTicks % 4 === 0) blockSound('hit', s, [x, y, z]); // ServerPlayerGameMode.tick: раз в 4 тика
  setCrack(x, y, z, s, Math.floor(mProg * 10)); if (h.normal) hitParticles(s, x, y, z, h.normal); // ломаешь — каждый тик крошка с грани (удар, ServerboundPunch → 2019)
}
const breakOn = () => { { const u = using(); if (u && u.kind !== 'loaded' && u.kind !== 'cast') return; } mining = true; hitDone = false; mineStart(); }, breakOff = () => { mining = false; mk = ''; mProg = 0; crackOff(); };
const slot = (i: number) => { st.slot = (i + 9) % 9; st.cur = st.hotbar[st.slot]; ui(); };
export const look = (dx: number, dy: number, k: number) => { walker.yaw += dx * k; walker.pitch = Math.max(-90, Math.min(90, walker.pitch + dy * k)); };
$('walkB').onclick = enterWalk;
$('viewB').onclick = () => setView((view + 1) % 3);
// ─── ВИД ОТ ТРЕТЬЕГО ЛИЦА (F5, CameraType) ──────────────────────────────
// 0 — от первого лица, 1 — сзади, 2 — спереди (камера развёрнута: поворот +180°, наклон −наклон). Камера отъезжает на 4 блока
// (атрибут camera_distance), но не дальше блоков: Camera.getMaxZoom — 8 лучей из точек ±0.1 вокруг глаз, ближайшее попадание.
// Прицел остаётся из глаз (aimHook), перекрестие в игре в этом виде не рисуется. Модель игрока — render/player.ts
let view = 0;
const offHeld = () => { const it = pinv.items[OFFHAND]; return it ? nameOf(it) : null; };
const animTick = () => { const w = walker!; weaponTick(); playerTick({ swap: attackScale(held(), swapT + 1), x: w.x, z: w.z, yaw: w.yaw, pitch: w.pitch, item: held() || null, off: offHeld(), swimming: w.swimming || w.crawling, passenger: riding !== null }); }; // анимации тела (render/player.ts)
export const mySkin = () => ({ name: gfx.skin || 'steve', slim: gfx.arms === 'slim', d3: gfx.skin3d !== false, own: gfx.skin === 'own' || gfx.skin === 'nick' ? store.get('mfb-skin-own') || undefined : undefined }); // nick — скачанный по нику, хранится так же
function setView(n: number) {
  view = n; $('cross').hidden = !!n; $('viewB').classList.toggle('on', !!n);
  aimHook.f = n ? () => { const w = walker; if (!w) return false; const v = w.view(walkAcc / TICK), R = Math.PI / 180;
    ray.ray.origin.set(v.x, v.y, v.z); ray.ray.direction.set(0, 0, -1).applyEuler(new THREE.Euler(-w.pitch * R, (180 - w.yaw) * R, 0, 'YXZ')); return true; } : null;
  if (!n) placePlayer(null);
}
const back = new THREE.Vector3(), eyeP = new THREE.Vector3(), jit = new THREE.Vector3();
const FLOOR = new THREE.Box3(new THREE.Vector3(-1e6, -20, -1e6), new THREE.Vector3(1e6, -.5, 1e6)); // пол сцены
/** обо что упирается камера от третьего лица (Camera.getMaxZoom: Block.VISUAL, Fluid.NONE): форма столкновения; вода, трава, стекло, решётки, панели
 *  и рыхлый снег не мешают (getVisualShape — пусто), у забора, снега, песка душ и грязи — контур */
function visualAt(x: number, y: number, z: number): number[][] {
  const s = world.at(x, y, z); if (!s) return []; const n = mc.parse(s).name.replace('minecraft:', '');
  if (/glass$|_pane$|_bars$|copper_grate$|^powder_snow$/.test(n)) return [];
  return (/_fence$|^(snow|soul_sand|mud)$/.test(n) ? info(s)?.outline : collisionOf(s) ?? (mc.READY.get(s) as any)?.boxes) ?? [];
}
function thirdPerson(v: { x: number, y: number, z: number }) {
  const w = walker!, a = walkAcc / TICK, R = Math.PI / 180;
  const swimming = w.swimming || w.crawling;
  placePlayer({ x: v.x, y: v.y - (w.oEye + (w.eye - w.oEye) * a), z: v.z, yaw: w.yaw, pitch: w.pitch, a, crouch: w.sneaking && !w.flying && !swimming, item: held() || null, off: offHeld(), armor: pinv.items.slice(36, 40), use: using(),
    inWater: w.inWater, swimming, passenger: riding !== null, red: !!w.life && (w.life.hurtTime > 0 || w.life.deathTime > 0) });
  if (view === 2) cam.rotation.set(w.pitch * R, -w.yaw * R, cam.rotation.z); // isMirrored: yRot + 180, −xRot
  eyeP.copy(cam.position); back.set(0, 0, 1).applyQuaternion(cam.quaternion);
  const d0 = 4, bs: THREE.Box3[] = [FLOOR], lo = eyeP.clone().addScaledVector(back, d0).min(eyeP).subScalar(.7).round(), hi = eyeP.clone().addScaledVector(back, d0).max(eyeP).addScalar(.7).round(); // ponytail: camera_distance — всегда 4 (атрибут игрока по умолчанию)
  for (let x = lo.x; x <= hi.x; x++) for (let y = lo.y; y <= hi.y; y++) for (let z = lo.z; z <= hi.z; z++) for (const b of visualAt(x, y, z)) bs.push(new THREE.Box3(new THREE.Vector3(b[0] + x, b[1] + y, b[2] + z), new THREE.Vector3(b[3] + x, b[4] + y, b[5] + z)));
  let d = d0; const hit = new THREE.Vector3(), line = new THREE.Ray(jit, back);
  for (let i = 0; i < 8; i++) {
    jit.set(((i & 1) * 2 - 1) * .1, ((i >> 1 & 1) * 2 - 1) * .1, ((i >> 2 & 1) * 2 - 1) * .1).add(eyeP); const far = d;
    for (const b of bs) { const p = b.containsPoint(jit) ? jit : line.intersectBox(b, hit); if (p && p.distanceTo(jit) <= far) d = Math.min(d, p.distanceTo(eyeP)); }
  }
  cam.translateZ(d);
}
$('walkX').onclick = exitWalk;
addEventListener('keydown', e => { // в прогулке клавиши редактора не работают
  if (!walker) return;
  if (!inv.hidden) { if (e.code === 'Escape' || e.code === 'KeyE' && (e.target as HTMLElement).id !== 'q') { e.stopImmediatePropagation(); closeInv(); } return; } // в инвентаре — свои клавиши (поиск)
  if (!ownEl.hidden) return; // свой инвентарь, верстак — ownwin.ts
  if (!cont.hidden) return; // сундук, печь — container.ts
  e.stopImmediatePropagation(); if (e.ctrlKey || e.metaKey || e.altKey) e.preventDefault(); // Ctrl+S, Ctrl+D, Ctrl+F… браузера в прогулке не срабатывают
  if (e.code === 'F3' || e.code === 'F4') e.preventDefault(); // F3 в браузере — поиск
  if (e.code === 'F5') { e.preventDefault(); if (!e.repeat) setView((view + 1) % 3); return; } // F5 в браузере — перезагрузка
  if (e.code === 'F4' && wKeys.has('F3') && !walker.life?.dead) { if (!e.repeat) gmKey(); return; }
  if (e.code === 'Escape') { if (gmSel) return gmClose(false); return exitWalk(); }
  if (e.code === 'KeyQ' && own.survival && !e.repeat) { const it = pinv.items[st.slot]; if (it) { const n = e.ctrlKey ? it.count : 1; pinv.shrink(st.slot, n); toBar(); own.drop({ ...it, count: n }); } return; } // выбросить (Ctrl — всю стопку)
  if (e.code === 'KeyF' && !e.repeat && !walker.life?.dead) return swapOff(); // в другую руку
  if (e.code === 'KeyE') { document.exitPointerLock?.(); return openInv(); }
  if (/^Digit[1-9]$/.test(e.code)) return slot(+e.code[5] - 1);
  if (e.code === 'KeyW' && !e.repeat) { const n = performance.now(); wLatch = n - lastW < 300; lastW = n; } // двойное W — бег
  if (!e.repeat) { wPress.add(e.code); if (e.code === 'Space') jumpQ++; } wKeys.add(e.code); if (/Space|Arrow/.test(e.code)) e.preventDefault();
}, { capture: true });
addEventListener('keyup', e => { if (!walker) return; wKeys.delete(e.code); if (e.code === 'KeyW') wLatch = false; if (e.code === 'F3' && gmSel) gmClose(true); }, { capture: true });
document.addEventListener('pointerlockchange', () => { // Esc снял захват — выходим; но только если мышь и правда была захвачена (неудачная попытка
  const held = mouseHeld; mouseHeld = !!document.pointerLockElement; // захвата тоже шлёт pointerlockchange — от неё прогулка мигала и закрывалась)
  if (held && walker && DESK.matches && !document.pointerLockElement && !anyWin() && !walker.life?.dead) exitWalk(); }); // на экране смерти мышь отпущена — кнопки // для инвентаря мышь отпускаем сами
// закрыл инвентарь — мышь снова в игре
{ const mo = new MutationObserver(() => { if (walker && DESK.matches && !anyWin()) lockMouse(); }); mo.observe(inv, { attributes: true, attributeFilter: ['hidden'] }); mo.observe(cont, { attributes: true, attributeFilter: ['hidden'] }); mo.observe(ownEl, { attributes: true, attributeFilter: ['hidden'] }); } // Esc снял захват мыши — выходим
document.addEventListener('mousemove', e => { if (walker && gmSel) return gmMouse(e); if (walker && document.pointerLockElement) look(e.movementX, e.movementY, .15); });
// бег с джойстика — как двойное W (и как в Minecraft на телефоне): толкнул вперёд — идёшь (хоть до края);
// отпустил (или вернул к центру) и быстро толкнул вперёд снова — бежишь, пока ведёшь вперёд
const RUN_GAP = 350; // мс от «отпустил» до второго толчка
function stickFwd() {
  const f = stick.id >= 0 && -stick.dy > .7, n = performance.now(); // джойстик вперёд
  if (f && !stick.fwd && n - stick.lastFwd < RUN_GAP) stick.run = true;
  if (!f && stick.fwd) stick.lastFwd = n; // только что был вперёд — отсчёт до второго толчка
  stick.fwd = f;
  if (!(stick.id >= 0 && -stick.dy > .45)) stick.run = false; // перестал вести вперёд — бег кончился
}
export const wui = $('walkUI'), taps = new Map<number, any>();
wui.addEventListener('contextmenu', e => e.preventDefault());
wui.addEventListener('wheel', e => { if (walker && !gmSel) slot(st.slot + Math.sign(e.deltaY)); }, { passive: true });
wui.addEventListener('pointerdown', e => { if (gmSel) return;
  const tg = e.target as HTMLElement;
  if (tg.closest('#walkX') || tg.closest('#viewB') || tg.closest('#deathOv')) return; // кнопки выхода и вида — не тап по миру
  e.preventDefault();
  if (tg.closest('#sneakB')) { // красться — переключателем; в полёте — держишь — вниз
    if (walker?.flying) { sneakHeld = true; $('sneakB').classList.add('on'); $('sneakB').dataset.id = String(e.pointerId); return; }
    sneakOn = !sneakOn; $('sneakB').classList.toggle('on', sneakOn); navigator.vibrate?.(10); return; }
  const mb = tg.closest<HTMLElement>('.mb'); if (mb) { // кнопка мыши: нажал — щелчок, держишь — зажата; ведёшь — поворот камеры
    if (mb.dataset.id) return; mb.dataset.id = String(e.pointerId); mb.classList.add('on'); navigator.vibrate?.(10); looks.set(e.pointerId, [e.clientX, e.clientY]); wui.setPointerCapture(e.pointerId); if (mb.id === 'lmbB') breakOn(); else useOn(); return; }
  if (tg.closest('#jumpB')) { $('jumpB').classList.add('on'); wPress.add('jumpB'); jumpQ++; $('jumpB').dataset.id = String(e.pointerId); return; } // прыжок (дважды — полёт)
  if (e.pointerType === 'mouse') { if (!document.pointerLockElement) lockMouse(); else if (e.button === 0) breakOn(); else if (e.button === 2) useOn(); else if (e.button === 1) { const h = reach(); if (h?.key) act(center(), 'pick'); } return; }
  const foot = innerHeight - document.querySelector('footer')!.getBoundingClientRect().top; // высота хотбара
  if (stick.id < 0 && e.clientX < innerWidth * .6 && e.clientY > innerHeight - foot - 170) { // полоса над хотбаром слева — джойстик там, где коснулся
    const hb = document.querySelector('footer')!.getBoundingClientRect(), r = $('stick').offsetWidth / 2 + 4, y = e.clientX + r < hb.left ? Math.min(e.clientY, innerHeight - r) : Math.min(e.clientY, innerHeight - foot - r); // круг не залезает на хотбар (левее него — можно ниже)
    Object.assign(stick, { id: e.pointerId, x: e.clientX, y, dx: 0, dy: 0 });
    const s = $('stick'); s.style.left = e.clientX + 'px'; s.style.top = y + 'px'; s.hidden = false; s.classList.remove('home'); $('knob').style.transform = '';
  } else { looks.set(e.pointerId, [e.clientX, e.clientY]);              // остальное — смотреть; тап — нажать/поставить, зажал — сломать
    const id = e.pointerId; if (isXbow()) { // арбалет: заряжен — короткий тап стреляет; нет — подержал палец на месте 0.25 с и ещё 1.25 с — заряжен; повёл сразу — поворот
      taps.set(id, { x: e.clientX, y: e.clientY, xbow: true, t: xbowLoaded ? 0 : setTimeout(() => { const tp = taps.get(id); if (tp) { tp.charging = true; xbowStart(); navigator.vibrate?.(10); } }, 250) }); }
    else if ((isBow() || isTrident() || isSpear())) { // лук: подержал палец на месте 0.25 с — натягивается (дальше можно целиться), сразу повёл — просто поворот, без выстрела
      taps.set(id, { x: e.clientX, y: e.clientY, bow: true, t: setTimeout(() => { const tp = taps.get(id); if (tp) { tp.charging = true; if (isBow()) bowStart(); else holdOn(); navigator.vibrate?.(10); } }, 250) }); }
    else taps.set(id, { x: e.clientX, y: e.clientY, t: setTimeout(() => { const tp = taps.get(id); if (tp) { tp.done = true; breakOn(); navigator.vibrate?.(10); } }, 400) }); }
  wui.setPointerCapture(e.pointerId);
});
wui.addEventListener('pointermove', e => {
  if (e.pointerId === stick.id) {
    const R = $('stick').offsetWidth * .43 || 52; let dx = (e.clientX - stick.x) / R, dy = (e.clientY - stick.y) / R; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
    stick.dx = dx; stick.dy = dy; $('knob').style.transform = `translate(${dx * R}px,${dy * R}px)`; stickFwd();
  } else if (looks.has(e.pointerId)) { const tp = taps.get(e.pointerId); if (tp && !tp.done && !tp.charging && Math.hypot(e.clientX - tp.x, e.clientY - tp.y) > 10) { clearTimeout(tp.t); taps.delete(e.pointerId); } const [x, y] = looks.get(e.pointerId); look(e.clientX - x, e.clientY - y, .32); looks.set(e.pointerId, [e.clientX, e.clientY]); }
});
export const wEnd = (e: PointerEvent) => {
  if (e.pointerId === stick.id) { stick.id = -1; stick.dx = stick.dy = 0; stickHome(); stickFwd(); } // отпустил — джойстик обратно на место
  looks.delete(e.pointerId);
  for (const mb of [$('lmbB'), $('rmbB')]) if (mb.dataset.id === String(e.pointerId)) { delete mb.dataset.id; mb.classList.remove('on'); if (mb.id === 'lmbB') breakOff(); else { if (e.type !== 'pointerup') bowT = 0; useOff(); } }
  const tp = taps.get(e.pointerId); if (tp) { clearTimeout(tp.t); taps.delete(e.pointerId); if (tp.xbow) { if (tp.charging) xbowStop(); else if (e.type === 'pointerup' && !reachUses()) xbowFire(); } else if (tp.bow) { if (tp.charging) { if (e.type === 'pointerup') { bowRelease(); holdOff(); } else bowT = useAt = 0; } else if (e.type === 'pointerup') reachUses(); } /* короткий тап с луком — нажать блок под прицелом (рычаг, дверь) */ else if (tp.done) breakOff(); else if (e.type === 'pointerup') wUse(); }
  if ($('jumpB').dataset.id === String(e.pointerId)) $('jumpB').classList.remove('on');
  if (sneakHeld && $('sneakB').dataset.id === String(e.pointerId)) { sneakHeld = false; $('sneakB').classList.remove('on'); } // в полёте отпустил — не спускаешься
};
// второй палец: пока на экране держат первый (джойстик), браузер не шлёт click — крестик, глаз, «…» не нажимались. Отпустил на той же кнопке — нажимаем сами
{ const down = new Map<number, HTMLElement>(), btn = (el: Element | null) => el?.closest<HTMLElement>('button:enabled:not(#deathOv button)') ?? null; let made = -1; // экран смерти нажимает кнопки сам
  addEventListener('pointerdown', e => { const b = e.pointerType === 'touch' && !e.isPrimary && btn(e.target as Element); if (b) down.set(e.pointerId, b); }, true);
  addEventListener('pointerup', e => { const b = down.get(e.pointerId); down.delete(e.pointerId); if (b && b.contains(e.target as Node) && btn(document.elementFromPoint(e.clientX, e.clientY)) === b) { made = e.pointerId; b.click(); } }); // после обработчиков самой кнопки
  addEventListener('pointercancel', e => down.delete(e.pointerId), true);
  addEventListener('click', e => { if (e.isTrusted && (e as PointerEvent).pointerId === made) { e.stopImmediatePropagation(); e.preventDefault(); } }, true); } // браузер всё-таки прислал свой — второй раз не нажимаем
// отпустил кнопку мыши над окном (сундук, печь) — тоже отпустил: иначе зажатая ПКМ снова открывала окно после закрытия
addEventListener('pointerup', e => { if (e.pointerType === 'mouse' && e.target instanceof Node && !wui.contains(e.target)) { if (e.button === 0) breakOff(); if (e.button === 2) useOff(); } }, true);
wui.addEventListener('pointerup', e => { if (e.pointerType === 'mouse' && e.button === 0) breakOff(); if (e.pointerType === 'mouse' && e.button === 2) useOff(); wEnd(e); }); wui.addEventListener('pointercancel', wEnd);
if ((import.meta as any).env?.DEV) (globalThis as any).mfbWalk = () => walker; // для проверки в браузере (только npm run dev)
if ((import.meta as any).env?.DEV) (globalThis as any).mfbWalk = { breakOn, breakOff, walker: () => walker, mode: (m: Mode) => setMode(m, false), mine: () => [mining, mk, mProg, mDelay] }; // для проверки в браузере
