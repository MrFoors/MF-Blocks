import { OFFHAND } from '../core/player/inventory.ts';
import { CUBE_OF } from '../core/world/gen/cubes.ts';
import './start.ts'; // сначала выполняется предыдущий раздел — порядок как в одном файле
import * as THREE from 'three';
import * as mc from '../core/assets/mc.ts';
import { Walker, TICK } from '../core/player/physics.ts';
import { collisionOf } from '../core/world/collision.ts';
import { info } from '../core/world/game.ts';
import { $, t } from './text.ts';
import { LAND, DESK, canvas, cam, controls, ghost, gfx } from '../render/scene.ts';
import { rule, saveGfx } from '../render/gfx.ts';
import { Wheel, byPad, turnBy, wheelBy } from './keys.ts';
import { applyPad, padDown, padOff, padUp, stickZone } from './pad.ts';
import { Life, MAX_AIR, type Difficulty, type Src } from '../core/player/life.ts';
import { broken, lefty, nameOf, own, pinv, spend, toBar, toss, wear } from './inv.ts';
import { MOBS } from '../core/entity/kinds.ts';
import { caught } from './item/bucket.ts';
import { drawLine } from './item/fishingRod.ts';
import { cake } from './item/food.ts';
import { held, me, offHeld } from './item/item.ts';
import { chartOf } from '../render/item/chart.ts';
import { cancelAll, inHand, inOff, itemOf, leaveAll, releaseAll, tickAll, using } from './item/items.ts';
import { nameMob } from './item/nameTag.ts';
import { blocked, disarm } from './item/shield.ts';
import { drawScope, scoping } from './item/spyglass.ts';
import { G, swapOff } from './ui/hotbar.ts';
import { GOOD } from '../core/player/effects.ts';
import { attackDamage, attackDelay, attackScale, SHIELD_DELAY } from '../core/player/weapons.ts';
import { armorOf, guard, mend, mineWear } from '../core/player/gear.ts';
import { EFFECT_COLORS, GEAR, HARDNESS, STACK, TOOLS } from '../core/world/gen/items.ts';
import { closeOwn, ownEl } from './ui/ownwin.ts';
import { wornTick } from './item/worn.ts';
import '../render/audit.ts'; // сверка земли
import './ui/trade.ts';
import './ui/stable.ts';
import { sendPause, asks, pique, sendNoise, sendXp, sendThorns, sendSpin, world, sendDrop, noteOver, sendPlayer, sendLand, sendCartHit, sendMobHit, sendSwat, sendMobUse, sendGear, sendKnot, sendRing, sendCartUse, cartAt, coreHooks, sendRide, sendRideInput, sendDismount, cartView, cartGone, ridden } from '../editor/edit.ts';
import { closeTools, menu, toast } from '../editor/tools.ts';
import { icon } from '../render/icons.ts';
import { DIM, SOLO, soloPatch, store } from './state.ts';
import { editImg, imgEdit } from '../editor/images.ts';
import { act, cast, aimHook, hooks, potUse, thruFluid, ray, canvasBox } from './input.ts';
import { signUse } from './ui/sign.ts';
import { ambience } from './ambience.ts';
import { gateTick, goThere, trip } from './gate.ts';
import { inviting, menuFrame, menuKey, menuOn, menuWheel, peek, spy, spyTick, spyView, watch } from './spectate.ts';
import { bedUse, getUp, goHome, homeAt, nap, napEnd, napFrame, napTick, napYaw } from './bed.ts';
import { lying } from '../render/player.ts';
import { sendLeap } from '../editor/edit.ts';
import { setPerch, placePlayer, placeHand, setSkin, playerTick, swingArm, swingBy, resetAnim, showItem } from '../render/player.ts';
import { st } from './state.ts';
import { heldName, inv, openInv, closeInv, invHook } from './ui/inventory.ts';
import { cont, closeContainer, handUse, openCart } from './ui/container.ts';
import { bite, charmsOf, scorch, steady, thorns, warded } from '../core/player/charms.ts';
import { correctTool, destroyProgress } from '../core/player/mining.ts';
import { setCrack } from '../render/crack.ts';
import { FENCE } from '../core/entity/leash.ts';
import { ballAt, takeTo } from '../render/ents.ts';
import { knotAt, leading, leashOf, ropeHand } from '../render/mob/leash.ts';
import { breakParticles, hitParticles, preload, splash, sprintDust, swirl, totemFx } from '../render/particles.ts';
import { ui } from '../editor/tools.ts';
import { blockSound, hushed, play, sound, tri, warmBlock } from './sound.ts';
import { noteSound } from './stateSound.ts';
import './ui/bossBar.ts';
import { openPause, pauseEl, pauseKey } from './ui/pause.ts';
import { died, dug, hurts, item, saveStats, stat, statEnd, statTick, stood, struck } from './stats.ts'; import './ui/stats.ts';
import { burst, feat, featRide, featStep, tapped } from './feats.ts'; import './ui/feats.ts'; import './ui/newRecipes.ts';
import { chatEl, clearChat, closeChat, openChat, tell } from './ui/chat.ts';
import { f3Hook, f3Key, f3Off, f3Up, optEl, optKey } from './ui/debug.ts';
import { gizmos } from '../render/gizmos.ts';
import './darkness.ts';
import { bare as noHud, charge, hideHud, pumpkin, shoot, vignette } from './ui/overlay.ts';
import { ck } from '../core/world/world.ts';
import '../render/lightGrid.ts';
import '../render/glow.ts';
import '../render/rain.ts'; // дождь и снег: рисует сам, спрашивать у него некому — без этой строки его нет в игре
import { seeAll, aimName, anyMobs, mobView, mobAt, mobSpot, mobShove, tameMob, solidMobs } from '../render/mobs.ts';
import { mobRide, mobRideFrame, mobSeat, mounted, stableUse, steedYaw, steedUse } from './rideMob.ts';

// ─── ПРОГУЛКА ────────────────────────────────────────────────────────────
// от первого лица по своей постройке: физика как в игре (walk.ts), столкновения — по частям моделей блоков
export let walker: Walker | null = null, walkAcc = 0, walkLast = 0, walkSaved = null, lastW = 0, wLatch = false;
/** «Переключение» вместо «Удержания» (ToggleKeyMapping) */ const sneakT = () => gfx.sneakT ?? !DESK.matches, sticks = (c: string) => !byPad.on && (c.startsWith('Shift') ? sneakT() : c.startsWith('Control') && !!gfx.sprintT);
/** открылось окно — клавиши отпущены, а переключённые остаются (restoreToggleStatesOnScreenClosed) */ const letGo = () => { for (const c of wKeys) if (!sticks(c)) wKeys.delete(c); };
export const wKeys = new Set<string>(), wIn = { fwd: 0, side: 0, jump: false, sprint: false, auto: false, down: false, sneak: false, using: false, zoom: 1, scope: false }, stick = { id: -1, x: 0, y: 0, dx: 0, dy: 0, fwd: false, lastFwd: 0, run: false }, looks = new Map<number, [number, number]>();
// нажатия с прошлого тика: короткий тап (быстрее тика, 50 мс) всё равно засчитывается — иначе двойной прыжок (полёт) терялся.
// Прыжки — очередью: каждый нажатый — свой тик «нажат», между ними тик «отпущен» (два тапа в одном кадре — всё равно двойной прыжок)
export const wPress = new Set<string>(); let jumpQ = 0, jumpGap = false;
export const FULL_BOX = [[-.5, -.5, -.5, .5, .5, .5]];
export function boxesAt(x: number, y: number, z: number) {
  const st = world.at(x, y, z); if (!st) return world.endless && !walker?.over && y >= world.min && !world.chunks.has(ck(x >> 6, z >> 6)) ? [[x - .5, y - .5, z - .5, x + .5, y + .5, z + .5]] : null; // кусок ещё не создан — стена: в пустоту не упасть (кто летит — тому не стена: Walker.awaits)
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
/** экран смерти: мышь нужна кнопкам. Клавиша, закрывшееся окно или запоздалый ответ браузера забирали её, и до «Главного меню» было не дотянуться (заметил пользователь 2027-01-02) */ const gone = () => !!walker?.life?.dead;
function lockMouse() {
  const el = $('walkUI') as any; if (!el.requestPointerLock || gone()) return;
  // после Esc Chrome секунду с лишним не даёт захват — просим ещё, пока действует нажатие (одиночный мир: Esc → «Играть» — мышь терялась, заметил пользователь 2026-12-25)
  const plain = (n = 0) => (el.requestPointerLock() as any)?.catch?.(() => { if (n < 8) setTimeout(() => { if (walker && !document.pointerLockElement && !anyWin() && !gone()) plain(n + 1); }, 400); });
  if (!rawMouse) { plain(); return; }
  let r: any; try { r = el.requestPointerLock({ unadjustedMovement: true }); } catch { r = null; }
  if (r?.catch) r.catch((e: any) => { if (e?.name === 'NotSupportedError') rawMouse = false; if (walker && !document.pointerLockElement) plain(); });
  else if (!r && !document.pointerLockElement) { rawMouse = false; plain(); }
}
/** захват заново: на Linux (Wayland) мышь держит система, и прежний захват помнит старое окно — курсор упирался в край, камера не поворачивалась на 360° */
let relocking = false;
function relock() {
  if (!walker) return; if (!document.pointerLockElement) return lockMouse(); relocking = true;
  document.addEventListener('pointerlockchange', () => { relocking = false; if (walker && !anyWin()) lockMouse(); }, { once: true }); document.exitPointerLock();
}
/** Когда: окно замерло. Раньше — сразу по ответу requestFullscreen, но окно в этот миг ещё растёт (журнал на GNOME 2026-12-27: перезахват на 5-й мс, полный размер — на 30-й), и новый захват тоже запоминал старое окно.
 *  Поэтому ждём, пока размер не меняется 0,4 с. То же — вернулись в окно. Заметил пользователь трижды */
let calm: ReturnType<typeof setTimeout>;
const settle = () => { clearTimeout(calm); if (walker && DESK.matches) calm = setTimeout(() => { if (walker && !anyWin() && !nap.side && !walker.life?.dead) relock(); }, 400); };
addEventListener('resize', settle); addEventListener('focus', settle); document.addEventListener('fullscreenchange', settle);
export function enterWalk(/** место появления; нет — куда смотрела камера */ home?: number[]) {
  if (imgEdit) editImg(null); closeTools(); menu.hidden = true; ghost.visible = false; sendPause(false);
  walkSaved = { pos: cam.position.clone(), target: controls.target.clone(), fov: cam.fov };
  const w = Object.assign(new Walker(boxesAt, (x, y, z) => world.at(x, y, z) || null), { gap: (x: number, z: number) => world.endless && !world.chunks.has(ck(Math.floor(x) >> 6, Math.floor(z) >> 6)), roof: (x: number, z: number) => world.top(Math.floor(x), Math.floor(z)) + .5 }), tx = home ? home[0] : Math.round(controls.target.x), tz = home ? home[2] : Math.round(controls.target.z);
  w.coolness = () => scorch(suit()); w.min = world.min; w.floor = !SOLO; w.mortal = newLife; let top = world.min - .5; // встаём на самый верх столбика, на который смотрела камера (цветы и трава не в счёт)
  for (let y = world.top(tx, tz); y >= world.min && top < world.min; y--) for (const b of boxesAt(tx, y, tz) || []) top = Math.max(top, b[4]);
  if (home) top = home[1]; w.solids = () => solidMobs(w.y); w.place(tx, top, tz);
  const d = controls.target.clone().sub(cam.position); w.yaw = Math.atan2(-d.x, d.z) * 180 / Math.PI; w.pitch = 0;
  me.w = walker = w; me.seen = seen; me.at = () => walkAcc / TICK; setMode(gfx.mode === 'survival' || gfx.mode === 'spectator' ? gfx.mode : 'creative', false); setSkin(mySkin()).catch(() => {}); resetAnim();
  spawn = [tx, top, tz, w.yaw]; const mid = new THREE.Vector3(); takeTo.f = () => { const v = w.view(walkAcc / TICK); return mid.set(v.x, v.y - w.eye / 2, v.z); }; // куда летит подобранный предмет
  const hand = new THREE.Vector3(), D = Math.PI / 180; ropeHand.f = () => { // getRopeHoldPosition: от первого лица — у правой руки, со стороны — у пояса
    const v = w.view(walkAcc / TICK), a = w.yaw * D, p = w.pitch * D, turn = (x: number, y: number, z: number) => hand.set(v.x + x * Math.cos(a) - z * Math.sin(a), v.y - w.eye + y, v.z + z * Math.cos(a) + x * Math.sin(a));
    return view ? turn(-.22, w.eye + .18 - 1, w.sneaking ? -.2 : .07) : turn(-.39, w.eye - .6 * Math.cos(p) - .3 * Math.sin(p), .3 * Math.cos(p) - .6 * Math.sin(p));
  };
  walker = w; cam.near = .05; cam.updateProjectionMatrix(); walkAcc = 0; walkLast = performance.now(); controls.enabled = false;
  wKeys.clear(); wPress.clear(); stick.run = stick.fwd = false; stick.lastFwd = 0; jumpQ = 0; jumpGap = false; stick.id = -1; looks.clear(); Object.assign(wIn, { fwd: 0, side: 0, jump: false, sprint: false, down: false });
  document.body.classList.add('walking'); $('walkUI').hidden = false; stickHome(); ui(); // вторая рука — у хотбара
  if (DESK.matches) { // ПК — как игра: во весь экран, тогда сайт перехватывает и Ctrl+W, Ctrl+T… (выйти из полного экрана — зажать Esc)
    lockMouse(); // сначала мышь: полный экран забирает «нажатие пользователя», после него захват мыши браузер не даёт
    goFull();
  }
}
/** в полном экране — нам, а не браузеру: Esc и те, что с Ctrl закрывают и открывают вкладки (бежать — Ctrl+W). Остальные не трогаем: иначе не работают Win+Shift+S, Win+Пробел, Alt+Tab (просил пользователь 2026-12-24) */
const lockKeys = () => (navigator as any).keyboard?.lock?.(['Escape', 'KeyW', 'KeyT', 'KeyN', 'KeyQ', ...Object.values(gfx.keys ?? {}).flatMap(k => k.split('+')).filter(k => k && !k.startsWith('Mouse'))])?.catch(() => {});
let spawn = [0, 0, 0, 0]; // где вошёл в прогулку — там и возрождаешься
/** во весь экран. Мир открыли прямо по адресу (или F5) — нажатия ещё не было, и браузер откажет: тогда — с первым щелчком */
let wantFull = false; const goFull = () => { wantFull = false; if (document.fullscreenElement) { ourFull = true; return void lockKeys(); } document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).then(() => { ourFull = true; settle(); return lockKeys(); }).catch(() => { wantFull = true; }); };
let ourFull = false; // полный экран включила прогулка — она и выключит
// Ctrl в прогулке — быстрый полёт; Ctrl+W браузер даёт перехватить только во весь экран — иначе (не дал полный экран) он спросит «Покинуть сайт?»
export const leave = { ok: false }; // перезагружаемся сами (start.ts: видеокарта потеряна) — не спрашивать
addEventListener('beforeunload', e => { if (walker && !leave.ok) { e.preventDefault(); e.returnValue = ''; } });
let sneakOn = false, sneakHeld = false; // кнопка «красться» (телефон): включена (на земле) / держишь (в полёте — вниз)
// джойстик на месте (сенсорный экран): слева внизу или где поставил игрок (pad.ts); на ПК с мышью его нет
function stickHome() {
  const s = $('stick'); s.hidden = matchMedia('(min-width:900px) and (pointer:fine)').matches; s.classList.add('home'); $('knob').style.transform = ''; applyPad();
}
addEventListener('resize', () => { if (walker && stick.id < 0) applyPad(); }); // повернул — своя раскладка
/** прогулка закончилась (одиночный мир показывает своё окно — ui/solo.ts) */
export const walkEnd = { f: (_was: Walker) => { } };
export function exitWalk() {
  ridden.id = null; aimName(); napEnd();
  if (!walker) return; f3Off(); hideHud(false); pumpkin(false); document.body.classList.remove('ghost'); seeAll(false); watch(null); const was = walker; saveLife(); statEnd(); leaveAll(); takeTo.f = ropeHand.f = null; setView(0); placeHand(null); gmClose(false); closeChat(); riding = null; breakOff(); if (!ownEl.hidden) closeOwn(); if (!cont.hidden) closeContainer(); mobRideFrame(null, null); me.w = walker = null; own.survival = false; toBar(); sendPlayer(null); lifeEl.hidden = true; deathEl.hidden = true; sneakOn = sneakHeld = false; $('sneakB').classList.remove('on'); breakOff(); useOff(); document.body.classList.remove('flying');
  cam.position.copy(walkSaved.pos); controls.target.copy(walkSaved.target); cam.fov = walkSaved.fov; cam.near = .15; cam.rotation.z = 0; cam.updateProjectionMatrix();
  controls.enabled = true; controls.update();
  document.body.classList.remove('walking'); $('walkUI').hidden = true; ui();
  if (document.pointerLockElement) document.exitPointerLock();
  (navigator as any).keyboard?.unlock?.();
  if (ourFull && document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); ourFull = false; sendPause(!!SOLO); /* вышел из мира — он стоит, пока не вернулся */ walkEnd.f(was);
}
export function walkInput() {
  const k = (c: string) => wKeys.has(c) ? 1 : 0;
  const shift = k('ShiftLeft') || k('ShiftRight'), fly = walker?.flying; // клавиши как в игре: Shift — красться (в полёте — вниз), бег — Ctrl или двойное W
  let fwd = k('KeyW') - k('KeyS'), side = k('KeyA') - k('KeyD'), sprint = k('ControlLeft') || k('ControlRight') || (wLatch && k('KeyW'));
  if (stick.id >= 0) { fwd = -stick.dy; side = -stick.dx; sprint = stick.run || sprint ? 1 : 0; } // бег — двойным толчком вперёд (stickFwd)
  wIn.auto = !!gfx.autoJump; wIn.fwd = fwd; wIn.side = side; wIn.sprint = !!sprint; const held = k('Space') === 1 || $('jumpB').classList.contains('on'), queued = jumpQ > 0 && !jumpGap;
  if (queued) jumpQ--; jumpGap = queued; // после нажатия из очереди — тик «отпущен»
  wIn.jump = queued || (held && !jumpQ && !jumpGap); wIn.down = !!(fly && (shift || sneakHeld)); (wIn as any).sneak = !!shift || sneakOn && !fly;
  $('knob').classList.toggle('run', !!(stick.id >= 0 && sprint));
  const u = using(); wIn.using = !!u && u.kind !== 'loaded' && u.kind !== 'cast' && u.kind !== 'spear'; wIn.scope = scoping(); wIn.zoom = u?.kind === 'bow' ? 1 - Math.min(u.t / 20, 1) ** 2 * .15 : 1; // UseEffects: натягивает, заряжает, замахнулся — шаг ×0.2 и не бежит; копью наперевес бежать не мешает
  return wIn;
}
/** шаг по аметисту звенит, раз в секунду и всё громче (Entity.playAmethystStepSound) */ let chimeAt = -1e9, chime = 0;
const chimes = (s: string | null | undefined) => { const t = performance.now() / 50; if (!s || !/^minecraft:(amethyst_block|budding_amethyst)\b/.test(s) || t < chimeAt + 20) return; chime = Math.min(1, chime * .997 ** (t - chimeAt) + .07); chimeAt = t; sound('block.amethyst_block.chime', .1 + chime * 1.2, .5 + chime * Math.random() * 1.2); };
const walkSound: NonNullable<Walker['onSound']> = (what, s, at, n) => {
  if (what === 'step') chimes(s);
  if (walker?.ghost) return; if (anyMobs() && (what === 'step' || what === 'swim')) sendNoise(what, s || undefined);
  if (what === 'swim') sound('entity.player.swim', n, 1 + tri() * .4); else if (what === 'hurtFall') sound(n > 4 ? 'entity.player.big_fall' : 'entity.player.small_fall'); else blockSound(what, s, at);
};
/** шаг игрока и его частицы: вошёл в воду — брызги, бежит — крошки из-под ног (Entity.baseTick) */
let stepped: Walker | null = null;
function stepFx() {
  gateTick(walker!); if (trip.on) return; ambience(walker!);
  walker!.onSound ??= walkSound; const w = walker!, v = [w.vx, w.vy, w.vz], was = w.inWater, P = [w.x + .5, w.y + .5, w.z + .5], fell = w.fallDist; wornTick(w); { const b = [w.x + .5, w.y + .5, w.z + .5].map(Math.floor), up = b[1] + .5; if (w.onGround && up - w.y > .0624 && up - w.y < .0626 && world.get(b.join()) === 'minecraft:dirt') w.y = up; } /* грядка под ногами стала землёй — поднялся */ w.onFall ??= d => { if (d >= 2) stat('fall_one_cm', Math.round(d * 100)); }; w.onJump ??= () => stat('jump'); w.tick(walkInput()); statTick(w);
  if (w.ghost) { stepped = w; return; } featStep(); // сквозь всё: ни брызг, ни толчков
  if (w.spin > 0 && (--w.spin === 0 || w.hcol)) { w.spin = 0; sendSpin(0); } // упёрся в стену — перестал крутиться
  if (fell > .5 && w.onGround) { const c = [w.x + .5, w.y + .3, w.z + .5].map(Math.floor); if (world.get(c.join())?.startsWith('minecraft:farmland')) sendLand(c, fell); }
  if (anyMobs()) { if (fell > 0 && w.onGround) sendNoise('hit_ground', world.get([w.x + .5, w.y + .3, w.z + .5].map(Math.floor).join())); if (w.inWater && !was) sendNoise('splash'); }
  if (!w.life?.dead && !w.climbing) { const [px, pz] = mobShove([w.x - .3, w.y, w.z - .3, w.x + .3, w.y + w.height(), w.z + .3], w.x, w.z); w.vx += px; w.vz += pz; }
  const first = stepped !== w; stepped = w; if (first) { preload('splash', 'bubble', 'crit', 'damage', 'sweep', 'heart', 'angry', 'glint', 'wax'); return; } // первый шаг — брызг нет (firstTick)
  if (w.inWater && !was) { splash(P[0], P[1], P[2], v); const n = Math.min(1, Math.hypot(v[0] * Math.sqrt(.2), v[1], v[2] * Math.sqrt(.2)) * .2); sound(n < .25 ? 'entity.player.splash' : 'entity.player.splash.high_speed', n, 1 + tri() * .4); } else if (w.sprinting && !w.inWater && !w.inLava && !w.sneaking) sprintDust(P[0], P[1], P[2], v);
}
export function walkFrame(now: number) {
  ridden.id = riding;
  if (trip.on) { walkAcc = 0; wPress.clear(); } mobRideFrame(riding, walker); if (!st.paused && !trip.on) walkAcc += Math.max(0, Math.min(250, now - walkLast)); walkLast = now;
  while (walkAcc >= TICK && riding !== null) { const i = walkInput(); wPress.clear(); walkAcc -= TICK; if (mining) mineTick(); animTick(); // в вагонетке: свои шаги не считаются — кнопки уходят ядру
    if ((i as any).sneak) { riding = null; sendDismount(); break; } // присел — слезть (место пришлёт ядро)
    if (!mobRide(riding, walker, i, i.jump || wKeys.has('Space') || $('jumpB').classList.contains('on'))) { const f = sgn(i.fwd), s = sgn(i.side), y = Math.round(walker.yaw * 10) / 10, k = f + ',' + s + ',' + y; if (k !== rideSent) { rideSent = k; sendRideInput(f, s, y); } }
    rideSeat(); statTick(walker, riding === null ? undefined : mobView(riding)?.type ?? 'minecart'); walker.ride(i.scope); if (walker.life?.dead) { riding = null; sendDismount(); break; } sendPlayer([walker.x + .2, walker.y + .5, walker.z + .2, walker.x + .8, walker.y + .5 + walker.height(), walker.z + .8], guarded()); }
  if (riding !== null) { walkAcc = Math.min(walkAcc, TICK); rideSeat(); }
  while (walkAcc >= TICK && nap.side) { walkInput(); wPress.clear(); walkAcc -= TICK; animTick(); rest(); }
  if (nap.side) walkAcc = Math.min(walkAcc, TICK);
  while (walkAcc >= TICK && spy.id !== null) { const i = walkInput(); wPress.clear(); walkAcc -= TICK; spyTick(walker, !!(i as any).sneak || !!i.down); sendPlayer([walker.x + .2, walker.y + .5, walker.z + .2, walker.x + .8, walker.y + 2.3, walker.z + .8], null); } // смотрит глазами моба
  while (walkAcc >= TICK && riding === null && !nap.side) { stepFx(); napTick(); wPress.clear(); walkAcc -= TICK; if (mining) mineTick(); animTick(); /* сцена: клетка вокруг целого числа, ядро — от целого (+.5) */ sendPlayer([walker.x + .2, walker.y + .5, walker.z + .2, walker.x + .8, walker.y + .5 + walker.height(), walker.z + .8], guarded()); } // 20 тиков в секунду, как в игре
  if (document.body.classList.contains('flying') !== walker.flying) { document.body.classList.toggle('flying', walker.flying); sneakHeld = false; $('sneakB').classList.toggle('on', sneakOn && !walker.flying); } // взлетел / сел — кнопка «красться» показывает своё
  const v = walker.view(walkAcc / TICK), R = Math.PI / 180, other = spyView(walkAcc / TICK, !view), face = other ?? walker; if (other) Object.assign(v, { x: other.x, y: other.y, z: other.z, fov: 1, bobX: 0, bobY: 0, bobPitch: 0, bobRoll: 0 });
  cam.position.set(v.x, v.y, v.z); cam.rotation.order = 'YXZ';
  cam.rotation.set(-(face.pitch + v.bobPitch) * R, (180 - face.yaw) * R, (v.bobRoll + hurtRoll(walkAcc / TICK)) * R);
  drawScope(); if (walker.ghost) { if (!view) placePlayer(null); else if (other) { placePlayer(null); stepBack(other.yaw, other.pitch, other.far); } else thirdPerson(v); placeHand(null); ghostAim(); } else if (view) { thirdPerson(v); placeHand(null); }
  else { placePlayer(null); placeHand(walker.life?.dead || scoping() || noHud.on ? null : { hidden: walker.fx.has('invisibility'), a: walkAcc / TICK, pitch: walker.pitch, yaw: walker.yaw, bob: { x: v.bobX, y: v.bobY, pitch: v.bobPitch, roll: v.bobRoll + hurtRoll(walkAcc / TICK) }, use: using() }); }
  cam.translateX(v.bobX); cam.translateY(v.bobY);
  lying.side = nap.side; lying.headless = !view; if (nap.side && !view) { cam.rotation.set(0, (180 - napYaw()) * R, 0); cam.position.y += .15; thirdPerson(v); placeHand(null); } // лёжа видно и себя (LevelExtractor)
  // угол по высоте, как в игре; но телефон лёжа на сайте (адресная строка, экран ≈3:1) — по бокам вышло бы ~130° и всё тянется: шире, чем при 20:9, не берём
  const wide = LAND.matches ? Math.min(1, 20 / 9 / cam.aspect) : 1, fov = Math.atan(Math.tan((gfx.fov ?? 70) / 2 * v.fov * R) * wide) * 2 / R; if (Math.abs(cam.fov - fov) > .01) { cam.fov = fov; cam.updateProjectionMatrix(); }
  if (view) cam.updateMatrixWorld(); drawLine();
  pumpkin(!view && !walker.ghost && !wIn.scope && pinv.items[39]?.id === 'minecraft:carved_pumpkin'); fireOverlay(walker.fire > 0 && !walker.ghost); wallOverlay(nap.side || walker.ghost ? undefined : walker.blinds(v.x, v.y, v.z));
  lifeHud(); napFrame(guiS()); menuFrame(walker.ghost);
}
/** наблюдатель: прицел — только на том, что нажимается (Hud.canRenderCrosshairForSpectator) */
let aimT = 0; function ghostAim() { const t = performance.now(); if (t - aimT < 50) return; aimT = t; $('cross').classList.toggle('can', !view && inviting(ghostHit())); }
const ghostHit = () => { const mob = mobAim(), cart = mob ? null : cartAim(); return { mob: mob ?? cart, key: mob || cart ? undefined : reach()?.key }; };
/** тик лёжа: эффекты, голод и урон идут; ранен — просыпается */
function rest() {
  const w = walker!, hp = w.life?.hp ?? 0; w.place(nap.at[0], nap.at[1], nap.at[2]); w.eye = w.oEye = .2; w.ride(); w.eye = w.oEye = .2; napTick(); statTick(w, undefined, true); sendPlayer([w.x + .4, w.y + .5, w.z + .4, w.x + .6, w.y + .7, w.z + .6], guarded());
  if (w.life && (w.life.dead || w.life.hp < hp)) getUp();
}
nap.lie = bed => { feat('slept_in_bed', { name: bed }); me.alight(); breakOff(); useOff(); if (document.pointerLockElement) document.exitPointerLock(); }; nap.up = () => { if (DESK.matches && !walker?.life?.dead) lockMouse(); };
nap.born = (p, yaw) => { if (p) { spawnAt(p, yaw); } else reborn(); };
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
/** здоровье скакуна: сейчас, всего (ядро шлёт, когда сменилось) */ let steedHp = [0, 0]; coreHooks.steed = (hp, max) => { steedHp = [hp, max]; };
const steedEl = document.createElement('div'); steedEl.className = 'hearts'; steedEl.hidden = true; document.getElementById('hudW')!.append(steedEl); let steedKey = '';
const steedHearts = () => riding === null ? 0 : Math.min(30, Math.floor((steedHp[1] + .5) / 2));
/** сердца скакуна — на месте сытости, рядами вверх; видны и в творческом */
function steedHud() {
  const n = steedHearts(), k = n + ',' + steedHp[0]; steedEl.hidden = !n; if (!n) return; steedEl.style.transform = $('hud').style.transform; if (k === steedKey) return; steedKey = k; let h = '';
  for (let i = 0; i < n; i++) { const at = `style="left:${182 - i % 10 * 8 - 9}px;top:${-17 - Math.floor(i / 10) * 10}px" alt=""`, v = i * 2 + 1 - steedHp[0], img = (p: string) => `<img class="px" src="${spr('heart/vehicle_' + p)}" ${at}>`; h += img('container') + (v < 0 ? img('full') : v === 0 ? img('half') : ''); } steedEl.innerHTML = h;
}
/** имя предмета над хотбаром, когда взял другой (Hud.extractSelectedItemName): две секунды, последние полсекунды гаснет */
const heldEl = document.createElement('div'); heldEl.id = 'heldN'; heldEl.hidden = true; document.getElementById('hudW')!.append(heldEl); let heldKey = '', heldT = 0;
function heldHud() {
  const it = pinv.items[st.slot], n = it ? nameOf(it) : '', k = it ? it.id + '|' + heldName(n, it).map(p => p.t).join('') : '', now = performance.now();
  if (k !== heldKey) { heldKey = k; heldT = k ? now + 2000 : 0; if (k) heldEl.replaceChildren(...heldName(n, it!).map(p => { const s = document.createElement('span'); s.textContent = p.t; s.style.color = '#' + (p.c ?? 0xffffff).toString(16).padStart(6, '0'); if (p.i) s.style.fontStyle = 'italic'; return s; })); }
  const left = heldT - now; heldEl.hidden = left <= 0 || walker!.ghost; if (heldEl.hidden) return; heldEl.style.transform = $('hud').style.transform; heldEl.style.opacity = String(Math.min(1, left / 500)); heldEl.style.setProperty('--y', walker!.life ? '-37px' : '-23px');
}
let lastHp = 20, shownHp = 20, blinkT = 0, lastHpT = 0, lifeKey = '';
function rnd(seed: number) { let x = (seed ^ 0x5DEECE66D) >>> 0; return () => { x = (Math.imul(x, 1103515245) + 12345) >>> 0; return x >>> 16; }; }
// эффекты справа вверху (Hud.extractEffects): плашка 24×24 и значок 18×18, последние 10 секунд мигает
const effEl = document.createElement('div'); effEl.id = 'effs'; effEl.hidden = true; $('walkUI').append(effEl); let effKey = '';
function effHud() {
  const l = (walker?.fx.list ?? []).filter(([k]) => k !== 'darkness').sort(([, a], [, b]) => +!!b.soft - +!!a.soft || b.t - a.t), a = (t: number) => Math.max(0, Math.min(1, Math.max(0, Math.min(.5, t / 100)) + Math.cos(t * Math.PI / 5) * Math.max(0, Math.min(.25, (10 - Math.floor(t / 20)) / 40)))); // Hud: альфа значка
  const key = guiS() + l.map(([k, e]) => k + (e.soft ? 's' : e.t > 200 ? '' : e.t)).join(); if (key === effKey) return; effKey = key; effEl.hidden = !l.length; effEl.style.transform = `scale(${guiS()})`; // не zoom: он умножал бы и отступ под вырез экрана
  effEl.innerHTML = [true, false].map(good => `<b>${l.filter(([k]) => GOOD.has(k) === good).map(([k, e]) => `<i style="background-image:url(${spr(e.soft ? 'effect_background_ambient' : 'effect_background')})"><img class="px" src="${mc.texUrl('mob_effect/' + k)}" style="opacity:${e.soft || e.t > 200 ? 1 : a(e.t).toFixed(2)}" alt=""></i>`).join('')}</b>`).join('');
}
function lifeHud() {
  effHud(); steedHud(); heldHud(); const L = walker?.life, steed = steedHearts(); if (!L) { lifeEl.hidden = true; return; }
  lifeEl.hidden = false; lifeEl.style.transform = $('hud').style.transform;
  const hp = Math.ceil(L.hp), now = performance.now(), tc = L.ticks;
  if (hp < lastHp && L.cooldown > 0) { lastHpT = now; blinkT = tc + 20; } else if (hp > lastHp && L.cooldown > 0) { lastHpT = now; blinkT = tc + 10; }
  if (now - lastHpT > 1000) { shownHp = hp; lastHpT = now; }
  lastHp = hp;
  const blink = blinkT > tc && Math.floor((blinkT - tc) / 3) % 2 === 1, eye = walker!.eyeInWater(), air = Math.max(0, Math.min(L.air, MAX_AIR));
  const gold = Math.ceil(L.gold), full = Math.ceil(L.max / 2), rows = Math.ceil((L.max + gold) / 20), rowH = Math.max(12 - rows, 3), wave = L.fx.has('regeneration') ? tc % Math.ceil(L.max + 5) : -1; // золотые сердца — после своих, рядами вверх; при регенерации сердца подпрыгивают волной
  const key = [hp, shownHp, blink, hp + gold <= 4 || wave >= 0 ? tc : 0, gold, L.max, L.food, L.sat <= 0 && tc % (L.food * 3 + 1) === 0 ? tc : 0, L.lvl, Math.floor(L.xp * 183), air, eye, armorOf(pinv.items)[0], L.fx.has('poison') ? 1 : L.fx.has('wither') ? 2 : walker!.frost >= 140 ? 3 : 0, L.fx.has('hunger') ? 1 : 0, steed].join(), sick = L.fx.has('poison') ? 'poisoned_' : L.fx.has('wither') ? 'withered_' : walker!.frost >= 140 ? 'frozen_' : '', hun = L.fx.has('hunger') ? '_hunger' : '';
  if (key === lifeKey) return; lifeKey = key;
  const r = rnd(tc * 312871), img = (src: string, x: number, y: number) => `<img class="px" src="${src}" style="left:${x}px;top:${y}px" alt="">`;
  let h = ''; const hard = SOLO?.hard ? 'hardcore_' : '', ar = Math.floor(armorOf(pinv.items)[0]);
  if (ar > 0) for (let i = 0; i < 10; i++) h += img(spr('armor_' + (i * 2 + 1 < ar ? 'full' : i * 2 + 1 === ar ? 'half' : 'empty')), i * 8, -27 - (rows - 1) * rowH); // Hud.extractArmor
  for (let i = full + Math.ceil(gold / 2) - 1; i >= 0; i--) {
    const x = i % 10 * 8, g = i * 2 - full * 2; let y = -17 - Math.floor(i / 10) * rowH; if (hp + gold <= 4) y += r() % 2; if (i < full && i === wave) y -= 2;
    h += img(spr('heart/container' + (SOLO?.hard ? '_hardcore' : '') + (blink ? '_blinking' : '')), x, y);
    if (g >= 0 && g < gold) h += img(spr('heart/' + (sick === 'withered_' ? sick : 'absorbing_') + hard + (g + 1 === gold ? 'half' : 'full')), x, y);
    if (blink && i * 2 < shownHp) h += img(spr('heart/' + sick + hard + (i * 2 + 1 === shownHp ? 'half' : 'full') + '_blinking'), x, y);
    if (i * 2 < hp) h += img(spr('heart/' + sick + hard + (i * 2 + 1 === hp ? 'half' : 'full')), x, y);
  }
  if (!steed) for (let i = 0; i < 10; i++) { const x = 182 - i * 8 - 9, y = -17 + (L.sat <= 0 && tc % (L.food * 3 + 1) === 0 ? r() % 3 - 1 : 0); h += img(spr('food_empty' + hun), x, y); if (i * 2 + 1 < L.food) h += img(spr('food_full' + hun), x, y); else if (i * 2 + 1 === L.food) h += img(spr('food_half' + hun), x, y); } // насыщение кончилось — окорочка дрожат
  h += `<div class="xpB" style="width:182px;background-image:url(${spr('experience_bar_background')})"></div><div class="xpB" style="width:${Math.floor(L.xp * 183)}px;background-image:url(${spr('experience_bar_progress')})"></div>` + (L.lvl ? `<div class="xpL">${L.lvl}</div>` : ''); // ExperienceBar
  if (eye || air < MAX_AIR) { const up = steed ? -17 - Math.ceil(steed / 10) * 10 : -27; // Hud.extractAirBubbles
    const b = (o: number) => Math.ceil((air + o) * 10 / MAX_AIR), full = b(-2), pop = b(0), empty = 10 - b(air !== 0 && eye ? 1 : 0);
    for (let i = 1; i <= 10; i++) { const x = 182 - (i - 1) * 8 - 9;
      if (i <= full) h += img(spr('air'), x, up); else if (full !== pop && i === pop && eye) h += img(spr('air_bursting'), x, up);
      else if (i > 10 - empty) h += img(spr('air_empty'), x, up + (empty === 10 && tc % 2 === 0 ? r() % 2 : 0)); }
  }
  lifeEl.innerHTML = h;
  if (L.dead && deathEl.hidden) showDeath(L.last);
}
// ─── РЕЖИМ ИГРЫ: F3+F4 (GameModeSwitcherScreen) ─────────────────────────
// держишь F3, жмёшь F4 — окно выбора (сначала — прошлый режим), F4 ещё раз — следующий, отпустил F3 — режим меняется.
// Режимы: творческий (летать, неуязвим), выживание (здоровье и урон), наблюдатель (летит сквозь блоки, ничего не трогает, его не видят). ponytail: приключения нет; наблюдатель — spectate.ts
export type Mode = 'creative' | 'survival' | 'spectator';
export const modeNow = (): Mode => walker?.ghost ? 'spectator' : walker?.life ? 'survival' : 'creative';
const GM: [Mode, string, string][] = [['creative', 'gameMode.creative', 'grass_block'], ['survival', 'gameMode.survival', 'iron_sword'], ['spectator', 'gameMode.spectator', 'ender_eye']];
let prevMode: Mode | null = null, gmSel: Mode | null = null;
const gmEl = document.createElement('div'); gmEl.id = 'gmSw'; gmEl.hidden = true; $('walkUI').append(gmEl);
/** новая жизнь: удары — через броню */
/** надетая броня */ const suit = () => pinv.items.slice(36, 40);
const newLife = () => { const l = new Life(); l.tally = hurts; l.rule = id => !!rule(id); l.guard = (src, dmg) => { const was = suit(), r = guard(pinv.items, src, dmg); was.forEach((it, i) => { if (it && !pinv.items[36 + i]) item('broken', it); }); toBar(); if (r.broke) { navigator.vibrate?.(25); broken(); } return r.dmg; }; l.ward = (src, dmg) => warded(suit(), src, dmg); l.diff = diff(); l.relic = () => { const i = [st.slot, OFFHAND].find(i => pinv.items[i]?.id === 'minecraft:totem_of_undying'); if (i === undefined) return false; feat('used_totem', { item: pinv.items[i] }); pinv.shrink(i, 1); toBar(); showItem('totem_of_undying'); sound('item.totem.use', 1, 1); navigator.vibrate?.(60); totemFx(() => { const w = walker; return w && { x: w.x + .5, y: w.y + .5, z: w.z + .5, w: .6, h: 1.8 }; }); return true; }; l.onHurt = src => { sendNoise(l.dead ? 'entity_die' : 'entity_damage'); sound(l.dead ? 'entity.player.death' : HURT[src] ?? 'entity.player.hurt', 1, 1 + tri() * .2); }; return l; };
/** DamageEffects: чем ранило — свой звук */
const HURT: Partial<Record<Src, string>> = { inFire: 'entity.player.hurt_on_fire', campfire: 'entity.player.hurt_on_fire', onFire: 'entity.player.hurt_on_fire', lava: 'entity.player.hurt_on_fire', hotFloor: 'entity.player.hurt_on_fire', drown: 'entity.player.hurt_drown', sweetBerryBush: 'entity.player.hurt_sweet_berry_bush', freeze: 'entity.player.hurt_freeze' };
const diff = () => (gfx.diff ?? 2) as Difficulty;
/** здоровье, сытость и опыт помнятся между прогулками; умер — с начала */
export const saveLife = () => { const L = walker?.life; if (L) store.set('mfb-life', L.dead ? '' : JSON.stringify(L.save())); };
const oldLife = () => { const l = newLife(); try { l.load(JSON.parse(store.get('mfb-life') || 'null')); } catch { } return l; };
addEventListener('pagehide', () => { saveLife(); statEnd(); }); document.addEventListener('visibilitychange', () => { if (document.hidden) { saveLife(); saveStats(); } });
export function setMode(m: Mode, say = true) {
  const w = walker; if (!w) return; const was = modeNow();
  if (say && m !== was) prevMode = was;
  if (m === 'survival' && !w.life) { w.life = oldLife(); if (SOLO?.over) w.life.hp = 0; /* хардкор: жизнь была одна */ w.mayfly = false; w.flying = false; lastHp = shownHp = Math.ceil(w.life.hp); blinkT = lastHpT = 0; } // в выживании не летают: падаешь; мигание сердец — с нуля (у новой жизни тики с 0, старый срок мигал до его конца)
  if (w.ghost !== (m === 'spectator')) { w.ghost = !w.ghost; if (w.ghost) { me.alight(); breakOff(); useOff(); w.vy = 0; w.flying = true; w.gliding = false; } document.body.classList.toggle('ghost', w.ghost); seeAll(w.ghost); watch(null); }
  if (was === 'spectator' && m === 'creative') { const X = [w.x - .3, w.x + .3], Z = [w.z - .3, w.z + .3], hits = (lo: number, hi: number) => { for (let x = Math.round(X[0]); x <= Math.round(X[1]); x++) for (let z = Math.round(Z[0]); z <= Math.round(Z[1]); z++) for (let y = Math.floor(lo); y <= Math.ceil(hi); y++) if (boxesAt(x, y, z)?.some(b => b[0] < X[1] && b[3] > X[0] && b[2] < Z[1] && b[5] > Z[0] && b[1] < hi && b[4] > lo)) return true; return false; }; if (!hits(w.y + 1e-4, w.y + 1.8) && hits(w.y - 1, w.y + 1e-4)) w.flying = false; } // ServerPlayerGameMode.isInRangeOfGround: до земли меньше блока — встал
  if (m !== 'survival') { saveLife(); w.life = null; w.mayfly = true; deathEl.hidden = true; }
  if (own.survival !== (m === 'survival')) { if (!ownEl.hidden) closeOwn(); if (!cont.hidden) closeContainer(); if (!inv.hidden) closeInv(); own.survival = m === 'survival'; toBar(); } // в выживании предметы тратятся
  lifeKey = '';
  if (gfx.mode !== m) { gfx.mode = m; saveGfx(); }
  if (say && m !== was) { const n = N(GM.find(g => g[0] === m)![1], m), f = N('commands.gamemode.success.self', ''); toast(f ? f.replace(/%(1\$)?s/, n) : t('gmNow').replace('%', n)); } // строка игры: «режим изменён на …»
}
function gmKey() {
  const cur = modeNow();
  if (!gmSel) gmSel = prevMode ?? (cur === 'creative' ? 'survival' : 'creative'); // getDefaultSelected
  else gmSel = GM[(GM.findIndex(g => g[0] === gmSel) + 1) % GM.length][0]; // getNext
  gmDraw();
}
f3Hook.clear = clearChat; f3Hook.watch = () => { if (SOLO?.cmds === false) return toast(N('debug.creative_spectator.error', '')); setMode(modeNow() === 'spectator' ? prevMode && prevMode !== 'spectator' ? prevMode : 'creative' : 'spectator'); };
f3Hook.modes = () => { if (!walker || walker.life?.dead || anyWin()) return; if (SOLO?.cmds === false) toast(N('debug.gamemodes.error', '')); else gmKey(); };
gizmos.self = () => { const w = walker; if (!w || !view || w.ghost) return null; const v = w.view(walkAcc / TICK); return { x: v.x, y: v.y - w.eye, z: v.z, h: w.height(), eye: w.eye, yaw: w.yaw, pitch: w.pitch }; };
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
export const guiS = () => parseFloat(/scale\(([\d.]+)\)/.exec($('hud').style.transform)?.[1] ?? '2') || 2;
// экран смерти (DeathScreen): красный фон, «Вы умерли!», причина (строки игры), «Возродиться» — через секунду
const deathEl = document.createElement('div'); deathEl.id = 'deathOv'; deathEl.hidden = true; $('walkUI').append(deathEl);
const MSG: Record<Src, string> = { outOfWorld: 'death.attack.outOfWorld', kill: 'death.attack.genericKill', thorns: 'death.attack.thorns', lightningBolt: 'death.attack.lightningBolt', flyIntoWall: 'death.attack.flyIntoWall', magic: 'death.attack.magic', mob: 'death.attack.mob', fall: 'death.fell.accident.generic', inFire: 'death.attack.inFire', campfire: 'death.attack.inFire', onFire: 'death.attack.onFire', lava: 'death.attack.lava', hotFloor: 'death.attack.hotFloor', cactus: 'death.attack.cactus', drown: 'death.attack.drown', inWall: 'death.attack.inWall', sweetBerryBush: 'death.attack.sweetBerryBush', freeze: 'death.attack.freeze', stalagmite: 'death.attack.stalagmite', arrow: 'death.attack.arrow', trident: 'death.attack.trident', explosion: 'death.attack.explosion', starve: 'death.attack.starve', fallingAnvil: 'death.attack.anvil', fallingStalactite: 'death.attack.fallingStalactite' };
const KILLER: Partial<Record<Src, string>> = { arrow: 'entity.minecraft.arrow', trident: 'entity.minecraft.trident' }; // кто убил, если не известен стрелок, — сам снаряд
const N = (k: string, d: string) => (mc.NAMES as any)[k] || d;
// палец: кнопка под ним светится, как под мышью (можно вести с одной на другую), отпустил — нажата; быстрый тап — вспышка видна 0,12 с
const hot = (e: PointerEvent | null) => { const b = e && (document.elementFromPoint(e.clientX, e.clientY)?.closest('#deathOv button:enabled') as HTMLButtonElement | null); deathEl.querySelectorAll('button').forEach(x => x.classList.toggle('hot', x === b)); return b; };
for (const n of ['pointerdown', 'pointermove'] as const) deathEl.addEventListener(n, e => { if (e.pointerType === 'touch') hot(e); });
deathEl.addEventListener('pointerup', e => { if (e.pointerType !== 'touch') return; const b = hot(e); if (b) sound('ui.button.click', .25); if (b) setTimeout(() => { if (b.isConnected && !deathEl.hidden) b.click(); }, 120); });
deathEl.addEventListener('pointercancel', () => hot(null));
deathEl.addEventListener('click', e => { if ((e as PointerEvent).pointerType === 'touch') e.stopPropagation(); }, true); // нажал уже pointerup
function showDeath(src: Src | null) {
  died();
  if (!ownEl.hidden) closeOwn(); if (!cont.hidden) closeContainer(); if (!chatEl.hidden) closeChat();
  const keep = !!rule('keep_inventory'); if (SOLO?.hard) soloPatch({ over: true });
  if (!keep) for (let i = 0; i < pinv.items.length; i++) { const it = pinv.items[i]; if (it && !charmsOf(it).vanishing_curse) own.drop(it, true); pinv.items[i] = null; } toBar(); // Inventory.dropAll — всё рассыпается вокруг
  if (!keep) { const w = walker!, L = w.life!, n = Math.min(L.lvl * 7, 100); sendXp([w.x + .5, w.y + .5, w.z + .5], n, true); L.lvl = 0; L.xp = 0; } // getBaseExperienceReward: уровень × 7, не больше 100; остальное пропало
  const by = killer && (src === 'mob' || src === 'arrow' || src === 'explosion') ? N('entity.minecraft.' + killer, killer) : '';
  const why = src && rule('show_death_messages') ? N(killer === 'warden' && src === 'magic' ? 'death.attack.sonic_boom' : by && src === 'explosion' ? 'death.attack.explosion.player' : src === 'explosion' && performance.now() - nap.blast < 1000 ? 'death.attack.badRespawnPoint.message' : MSG[src], '').replace(/%2\$s/, by || (src === 'explosion' && performance.now() - nap.blast < 1000 ? '[' + N('death.attack.badRespawnPoint.link', '') + ']' : N(KILLER[src] ?? '', ''))).replace(/%(1\$)?s/, t('pName')) : '';
  if (why) tell(why);
  if (rule('immediate_respawn')) { const w = walker!; sendPlayer([w.x + .2, w.y + .5, w.z + .2, w.x + .8, w.y + .5 + w.height(), w.z + .8], guarded()); deathEl.innerHTML = ''; deathEl.hidden = false; return void respawn(); } // без экрана
  if (document.pointerLockElement) document.exitPointerLock();
  // места — как в игре, в точках интерфейса: заголовок ×2 на 60, причина 85, счёт 100, кнопки 200×20 на высота/4 + 72 и + 96; экран ниже — всё выше, но не налезая
  const S = Math.min(guiS(), innerHeight / 170, innerWidth / 210), H = innerHeight / S, up = Math.max(0, 60 - H / 4), btn = (id: string, y: number, s: string) => `<button id="${id}" style="top:${y}px" disabled>${s}</button>`, top = Math.min(H / 4 + 72, H - 48);
  deathEl.style.setProperty('--s', String(S)); for (const n of ['', '_highlighted', '_disabled']) deathEl.style.setProperty('--b' + n, `url("${G('sprites/widget/button' + n)}")`);
  deathEl.innerHTML = `<div class="ds"><h1 style="top:${60 - up}px">${SOLO?.hard ? N('deathScreen.title.hardcore', 'Game over!') : N('deathScreen.title', 'You Died!')}</h1><p style="top:${94 - up}px;width:${Math.min(320, innerWidth / S - 8)}px;white-space:normal;transform:translate(-50%,-100%)">${why}</p><p style="top:${100 - up}px">${N('deathScreen.score.value', 'Score: %s').replace(/%(1\$)?s/, `<em>${walker!.life!.score}</em>`)}</p>${btn('respawnB', top, SOLO?.hard ? N('deathScreen.spectate', 'Spectate World') : N('deathScreen.respawn', 'Respawn'))}${btn('deathX', top + 24, SOLO ? N('deathScreen.titleScreen', t('toTitle')) : t('deathExit'))}</div>`;
  deathEl.hidden = false;
  setTimeout(() => deathEl.querySelectorAll('button').forEach(b => b.disabled = false), 1000); // как в игре: кнопки — через 20 тиков
  ($('respawnB') as HTMLButtonElement).onclick = respawn; ($('deathX') as HTMLButtonElement).onclick = exitWalk;
}
export const respawn = async () => { if (SOLO?.hard && gone()) { setMode('spectator', false); if (DESK.matches) lockMouse(); } /* хардкор: дальше — только смотреть (PlayerList.respawn → GameType.SPECTATOR) */ const h = homeAt(); if (SOLO && h.dim !== DIM && walker) await goThere(walker, h.dim, h.at ?? [spawn[0], spawn[1] + .5, spawn[2]]); if (!goHome()) reborn(); }; // у кровати или якоря — место скажет ядро
export const reborn = () => spawnAt(spawn, spawn[3]);
function spawnAt(p: number[], yaw: number) {
  const w = walker; if (!w) return; if (!w.life?.dead) { w.place(p[0], p[1], p[2]); w.yaw = yaw; w.pitch = 0; return; }
  w.place(p[0], p[1], p[2]); w.yaw = yaw; w.pitch = 0; { const old = w.life; w.life = gfx.mode === 'survival' ? newLife() : null; if (w.life && rule('keep_inventory')) { w.life.lvl = old.lvl; w.life.xp = old.xp; w.life.score = old.score; } } w.fire = -20; w.fallDist = 0; w.flying = false;
  deathEl.hidden = true; lastHp = shownHp = 20; lifeKey = '';
  if (DESK.matches) lockMouse();
}
// глаза в блоке (засыпало гравием, лодка под потолком) — весь экран закрыт его картинкой, в десять раз темнее (ScreenEffectRenderer.submitBlockSprite)
let wallEl: HTMLCanvasElement | null = null, wallS = '';
function wallOverlay(s: string | undefined) {
  if (!s) { if (wallEl) wallEl.hidden = true; return; } if (!wallEl) { wallEl = document.createElement('canvas'); wallEl.id = 'wallOv'; wui.prepend(wallEl); } wallEl.hidden = false; if (s === wallS) return; wallS = s;
  const el = wallEl, x = el.getContext('2d')!; x.clearRect(0, 0, el.width, el.height); const p = mc.READY.get(s)?.particle; if (!p) return;
  (mc.texture(p) as Promise<any>).then(t => { if (wallS !== s) return; const { data, width: w } = t.image, im = new ImageData(w, w), h = data.length / 4 / w; for (let i = 0; i < w * w; i++) { const q = ((h - 1 - Math.floor(i / w)) * w + i % w) * 4; for (let k = 0; k < 3; k++) im.data[i * 4 + k] = data[q + k] * .1; im.data[i * 4 + 3] = 255; } el.width = el.height = w; x.putImageData(im, 0, 0); }).catch(() => { });
}
// горишь — огонь внизу экрана, как в игре (ScreenEffectRenderer.renderFire): текстура fire_1 дважды, слева и справа, чуть наклонена
let fireEl: HTMLElement | null = null, fireIm: ImageBitmap | null = null, fireN = -1;
function fireOverlay(on: boolean) {
  if (!on) { if (fireEl) fireEl.hidden = true; return; }
  if (!fireEl) {
    fireEl = document.createElement('div'); fireEl.id = 'fireOv'; fireEl.innerHTML = '<canvas width="16" height="16"></canvas>'.repeat(2); wui.prepend(fireEl);
    mc.cfetch(mc.texUrl('block/fire_1')).then(r => r.blob()).then(createImageBitmap).then(im => { fireIm = im; }).catch(() => { fireEl?.remove(); fireEl = null; });
  }
  fireEl.hidden = false; if (!fireIm) return; const w = fireIm.width, n = Math.floor(performance.now() / 50) % Math.max(1, Math.round(fireIm.height / w)); if (n === fireN) return; fireN = n; // кадры — столбиком, по тику на кадр
  for (const c of fireEl.children as Iterable<HTMLCanvasElement>) { if (c.width !== w) c.width = c.height = w; const x = c.getContext('2d')!; x.clearRect(0, 0, w, w); x.drawImage(fireIm, 0, n * w, w, w, 0, 0, w, w); }
}
// ─── СТРОИТЬ ИЗ ПРОГУЛКИ ─────────────────────────────────────────────────
// как в игре: по перекрестию, рука — 5 блоков от глаз (творческий). Телефон: тап — нажать (дверь, рычаг…) или поставить, зажал — сломать.
// ПК: ЛКМ — сломать, ПКМ — нажать/поставить (зажал — ставит дальше, 5 раз в секунду), Shift+ПКМ — поставить даже на сундук/дверь,
// колёсико — блок с полки, СКМ — взять блок, E — инвентарь
/** открыто окно: творческое, контейнер, свой инвентарь */
const anyWin = () => !inv.hidden || !cont.hidden || !ownEl.hidden || !chatEl.hidden || !pauseEl.hidden || !optEl.hidden || trip.roll;
/** LivingEntity.createItemStackToDrop: из рук вперёд по взгляду; random — в стороны (умер) */
/** попугай: можно ли сесть на плечо; пора ли слететь (LivingEntity.handleShoulderEntities) */
const shoulders = (w: NonNullable<typeof walker>) => ({ perch: w.onGround && !w.inWater && !w.flying && riding === null, shed: w.fallDist > .5 || w.inWater || w.flying || !!w.life && (w.life.dead || w.life.cooldown > 10) });
coreHooks.perch = setPerch;
own.drop = (it, random) => {
  const w = walker; if (!w) return; const D = Math.PI / 180, r = Math.random, a = r() * Math.PI * 2, p = r() * .5, q = .02 * r(), sx = Math.sin(w.pitch * D), cx = Math.cos(w.pitch * D), sy = Math.sin(w.yaw * D), cy = Math.cos(w.yaw * D);
  sendDrop([w.x + .5, w.y + .5 + w.eye - .3, w.z + .5], random ? [-Math.sin(a) * p, .2, Math.cos(a) * p] : [-sy * cx * .3 + Math.cos(a) * q, -sx * .3 + .1 + (r() - r()) * .1, cy * cx * .3 + Math.sin(a) * q], it);
};
/** на ком едет или чьими глазами смотрит: его самого луч не видит */ const self = () => spy.id ?? riding;
const center = () => { const r = canvasBox(); return { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }; };
/** докуда достаёт (block_interaction_range, entity_interaction_range): в творческом — 5 и 5, в выживании — 4.5 и 3 */
const arm = () => walker?.life || walker?.ghost ? { block: 4.5, mob: 3 } : { block: 5, mob: 5 };
const seen = () => { if (walker?.life?.dead) return null; const h = cast(center(), thruFluid); return h && h.dist <= arm().block ? h : null; };
/** блок под прицелом; заслонил моб или вагонетка — блока нет, даже если до них не достать (LocalPlayer.pick) */
const reach = () => { const h = seen(), d = h?.dist ?? 0; return h && !cartAt(ray.ray, d, self()) && !mobAt(ray.ray, d, self()) ? h : null; }; // сквозь воду и лаву, как в игре
// поставить в себя нельзя — как в игре (BlockItem.canPlace → Level.isUnobstructed): мешает только столкновение ставимого блока
// (провод, факел, кнопка, ковёр под ногами — можно; целый блок впритык — тоже: касание не пересечение)
hooks.blocked = list => { const w = walker; if (!w) return false; const h = w.height();
  return list.some(([k, s]) => { const [x, y, z] = k.split(',').map(Number);
    return (collisionOf(s) ?? FULL_BOX).some(b => b[0] + x < w.x + .3 && b[3] + x > w.x - .3 && b[2] + z < w.z + .3 && b[5] + z > w.z - .3 && b[1] + y < w.y + h && b[4] + y > w.y); }); };
// у этих блоков в игре по ПКМ открывается окно (сундук, верстак, печь…) — блок на них ставится только с Shift
const GUI = /(^|_)(chest|barrel|shulker_box|crafting_table|furnace|smoker|anvil|enchanting_table|brewing_stand|hopper|dispenser|dropper|loom|stonecutter|grindstone|cartography_table|smithing_table|beacon|lectern|bed|crafter|command_block|structure_block|jigsaw|bell|cake|jukebox|vault|trial_spawner|decorated_pot|chiseled_bookshelf|shelf|dragon_egg)$/;
// жемчуг упал (ThrownEnderpearl.onHit): ноги — в место жемчуга в начале его последнего тика, скорость 0, падение сброшено, урон 5 (как от падения; в творческом — нет)
let asking = false; me.ask = q => { wKeys.clear(); useOff(); asking = true; const r = prompt(q)?.trim(); setTimeout(() => { asking = false; }, 500); return r; };
me.spawn = () => [spawn[0], spawn[2]]; me.setSpawn = p => { spawn = p; };
/** снова верхом после портала */ export function remount(id: number) { const w = walker; if (!w || !mobSeat(id) && !cartView(id)) return false; riding = id; rideSent = ''; if (mobSeat(id)) mounted(id, w); rideSeat(); return true; }
me.riding = () => riding !== null; me.alight = () => { if (riding !== null) { riding = null; sendDismount(); } };
coreHooks.teleport = (p, dmg, fruit) => { const w = walker; if (!w) return; watch(null); if (riding !== null && mobSeat(riding)) riding = null; /* лошадь сбросила */ w.place(p[0] - .5, p[1] - .5, p[2] - .5); w.fallDist = 0; if (fruit) sound('item.chorus_fruit.teleport'); if (dmg) { sound('entity.player.teleport'); w.life?.hurt('fall', dmg); } }; // жемчуг (урон 5) или слез с вагонетки
let lvlAt = 0; // Player.giveExperienceLevels: каждый 5-й уровень — звон, не чаще раза в 5 с
coreHooks.xp = n => { const L = walker?.life; if (!L) return; const all = n; n = mend(pinv.items, [st.slot, OFFHAND, 36, 37, 38, 39], n); if (n !== all) toBar(); if (!n) return; // сначала «Починка»
  const was = L.lvl; L.giveXp(n); if (L.lvl > was && L.lvl % 5 === 0 && performance.now() - lvlAt > 5000) { lvlAt = performance.now(); sound('entity.player.levelup', Math.min(1, L.lvl / 30) * .75); } };
/** ядру: чем игрок защищён */
const guarded = () => { const w = walker!; if (w.ghost) return null; const L = w.life, u = using(); return { bare: [36, 37, 38, 39, 40].reduce((n, i, b) => n | (pinv.items[i] ? 0 : 1 << b), 0), frost: w.onGround && riding === null ? charmsOf(pinv.items[36]).frost_walker : undefined, loot: charmsOf(pinv.items[st.slot]).looting, ...shoulders(w), veil: w.fx.has('invisibility') ? .7 * Math.max(.1, [36, 37, 38, 39].filter(i => pinv.items[i]).length / 4) : undefined, run: w.sprinting || riding !== null, inv: !L || L.dead, dead: L?.dead, hot: L && L.cooldown > 10 ? L.lastHurt : undefined, eye: w.eye, hp: L?.hp, fx: L ? L.fx.list.map(e => e[0]) : [], omen: w.fx.has('bad_omen') || w.fx.has('raid_omen') ? [w.fx.level('bad_omen'), w.fx.level('raid_omen'), w.fx.left('raid_omen')] : undefined, hero: w.fx.level('hero_of_the_village') || undefined, look: /^minecraft:carved_pumpkin$/.test(pinv.items[39]?.id ?? '') ? undefined : [w.yaw, w.pitch], diff: diff(), hold: [held(), offHeld() ?? ''], gold: [36, 37, 38, 39].some(i => /^minecraft:golden_/.test(pinv.items[i]?.id ?? '')), shield: u?.kind === 'shield' && u.t >= SHIELD_DELAY ? w.yaw : undefined }; };
// по игроку ударило: стрела, трезубец, взрыв (LivingEntity.hurtServer, knockback)
coreHooks.rained = on => { if (walker) walker.rained = on; }; coreHooks.spun = () => { const w = walker; if (w) { w.spin = 0; w.vx *= -.2; w.vy *= -.2; w.vz *= -.2; atk = 0; } };
let killer = ''; // какой моб ударил последним
coreHooks.hit = e => {
  const w = walker; if (!w) return; if (e.push && (e.src === 'wind' || e.src === 'explosion')) { const k = steady(suit()); e = { ...e, push: e.push.map(v => v * k) }; } if (e.src === 'wind') { if (riding === null && !(w.flying && !w.life)) { w.vx += e.push![0]; w.vy += e.push![1]; w.vz += e.push![2]; if (e.gust !== undefined) { w.gust = e.gust - .5; burst.y = e.gust; } } return; }
  const L = w.life, fresh = !L || L.cooldown <= 10; if (e.by) { killer = e.by; struck(e.by); } else if (!e.blocked) killer = ''; if ((e.src === 'explosion' || e.by) && L) e = { ...e, dmg: L.diff === 0 ? 0 : L.diff === 1 ? Math.min(e.dmg / 2 + 1, e.dmg) : L.diff === 3 ? e.dmg * 1.5 : e.dmg }; // взрывы и мобы — по сложности (scalesWithDifficulty)
  const by = { type: e.src, tags: /^(arrow|trident)$/.test(e.src) || e.src === 'mob' && e.dir ? ['is_projectile'] : [] }; if (e.blocked) { feat('entity_hurt_player', { by, blocked: true }); blocked(e.dmg); if (L) hurts.blocked(e.dmg); if (/^(vindicator|warden)$/.test(e.by ?? '') && e.src === 'mob') disarm(); L?.blocked(); }
  else if (L?.hurt(e.src as Exclude<typeof e.src, 'wind'>, e.dmg)) {
    if (e.by) { const l = thorns(suit()); if (l.length && e.src !== 'explosion' && e.src !== 'magic' && e.src !== 'thorns') { sendThorns(l.map(q => q.dmg)); for (const q of l) wear(2, 36 + q.i); } }
    if (L.dead && e.by) feat('entity_killed_player', { entity: { type: e.by } }); if (e.fire) w.ignite(e.fire); if (e.bane) L.affect(...e.bane);
    if (e.dir && fresh && riding === null) { const l = Math.hypot(...e.dir); if (l > .003) { w.vx = w.vx / 2 + e.dir[0] / l * .4; w.vz = w.vz / 2 + e.dir[1] / l * .4; if (w.onGround) w.vy = Math.min(.4, w.vy / 2 + .4); } } // отбросило по полёту снаряда
  }
  if (e.ram && riding === null) { const [x, z, k] = e.ram; w.vx = w.vx / 2 - x * k; w.vz = w.vz / 2 - z * k; if (w.onGround) w.vy = Math.min(.4, w.vy / 2 + k); }
  if (e.push && riding === null && !(w.flying && !L)) { w.vx += e.push[0]; w.vy += e.push[1]; w.vz += e.push[2]; }
};
let atk = 100, swapT = 100, atkItem = ''; // тиков с прошлого удара (attackStrengthTicker) и с промаха или смены предмета (itemSwapTicker — рука поднимается)
/** каждый тик прогулки: перезарядка удара, предмет в руке */
function weaponTick() {
  atk++; swapT++; if (walker && pinv.items[39]?.id === 'minecraft:turtle_helmet' && !eyeWet()) walker.affect('water_breathing', 200); if (atkItem !== held()) { atkItem = held(); atk = swapT = 0; } if (walker?.life) walker.life.diff = diff(); tickAll(using()); if (walker) { const l = walker.fx.list, [id] = l.length ? l[Math.floor(Math.random() * l.length)] : ['']; if (id && !l.every(e => e[1].soft && Math.random() > .2) && Math.random() < (walker.fx.has('invisibility') ? 1 / 15 : 1 / 4)) swirl(EFFECT_COLORS[id] ?? 0, walker.x + .5, walker.y + .5, walker.z + .5, .6, view ? 1.8 : 1); /* ponytail: от первого лица — ниже глаз, иначе завиток закрывает экран телефона */ } if (anyMobs()) aimName(mobAim()?.id ?? null);
  const k = attackScale(atkItem, atk, swift()), el = $('atkI'), full = k >= 1 && attackDelay(atkItem, swift()) > 5 && anyMobs() && !!mobAim(), show = (gfx.atk ?? 'cross') === 'cross' && (k < 1 || full); charge(k); if (walker) vignette(walker.x, walker.y + 1.62, walker.z); if (el.hidden === show) { el.hidden = !show; if (!el.childElementCount) el.innerHTML = ['full', 'background', 'progress'].map(n => `<div style="background-image:url(${spr('crosshair_attack_indicator_' + n)})"></div>`).join(''); } // полоска перезарядки под перекрестием (Hud.extractCrosshair)
  if (show) { el.classList.toggle('full', full); (el.lastElementChild as HTMLElement).style.width = Math.floor(k * 17) / 16 * 100 + '%'; }
}
/** крадёшься: Shift или кнопка «красться» на телефоне — тогда ПКМ/тап по сундуку, верстаку, рычагу ставит блок, а не открывает (как в игре) */
const crouched = () => !!(wIn as any).sneak;
/** нажать ПКМ: сначала блок, потом предмет в руке; сработало — взмах (InteractionResult.Success) */
export function wUse() {
  if (walker?.ghost) { const h = ghostHit(); if (left0(h)) return true; peek(h); return false; }
  if (nap.side) return false; const n = asks, r = riding, it = pinv.items[st.slot], c = it?.count, worked = (v: unknown) => v === true || asks !== n || riding !== r || anyWin(); left = false;
  if (worked(use()) || pinv.items[st.slot] !== it) { swingArm(); return true; }
  const off = inOff(), h = reach(); if (!pinv.items[OFFHAND] || off.hold || c && h && mc.blockOf(st.cur) && !inHand().use || h?.key && /^minecraft:decorated_pot\b/.test(world.get(h.key) ?? '')) return false; // то, что держат (щит, еда), — в useOn; блок в правой не встал — левая не пробует (InteractionResult.Fail). ponytail: лук, трезубец, рог, кисть, мешок и расписной горшок — только правой
  left = true; const did = lefty(() => worked(use())); if (did) swingArm(true); return did;
}
/** последнее нажатие — левой рукой: ответ ядра о мобе тратит вещь из неё */ let left = false;
/** на что моб откликается (Mob.interact); подошло ли — решит ядро */
const MOB_USE = /^(wheat|carrot|potato|beetroot|(wheat|melon|pumpkin|beetroot|torchflower)_seeds|pitcher_pod|shears|brush|bucket|flint_and_steel|fire_charge|bowl|iron_ingot|\w+_dye|\w+_spawn_egg)$/, WOLF_USE = /^(bone|(cooked_)?(beef|chicken|mutton|porkchop|rabbit|cod|salmon)|rotten_flesh|tropical_fish|pufferfish|rabbit_stew)$/;
{ const plain = invHook.own; invHook.own = () => { if (riding === null || !mobSeat(riding) || mobView(riding)?.type === 'cushion') return !!plain?.(); if (MOBS[mobView(riding)!.type].boat) return /_chest_/.test(mobView(riding)!.type) ? openCart(riding, mobView(riding)!.type) || true : !!plain?.(); stableUse(riding); return true; }; } // верхом инвентарь — окно лошади (HasCustomInventoryScreen); не приручена — ничего, как в игре
coreHooks.effect = (id, ticks, amp, soft) => { const w = walker; if (!w) return; if (id === 'bad_omen' && !ticks) { w.fx.clear(id); return; } if (id === 'raid_omen') sound('event.mob_effect.raid_omen'); if (id === 'mining_fatigue') { if (w.fx.left(id) >= 1200 && w.fx.level(id) > (amp ?? 0)) return; sound('entity.elder_guardian.curse'); } if (id === 'darkness' && w.fx.left(id) >= 200) return; if (id === 'douse') { w.fire = Math.min(0, w.fire); return; } if (id === 'instant_health') { w.life?.heal(ticks); return; } if (id === 'axolotl') { id = 'regeneration'; ticks = Math.min(2400, ticks + w.fx.left(id)); w.fx.clear('mining_fatigue'); } /* applySupportingEffects: за каждую добычу аксолотля — ещё 5 секунд */ w.affect(id, ticks, amp, soft); }; // addEffectToPlayersAround: заново — когда осталось меньше минуты
/** скорость удара от спешки и усталости */ const swift = () => walker?.fx.swift ?? 1;
coreHooks.rideFell = n => { walker?.life?.hurt('fall', n); };
coreHooks.wear = (slot, it) => { if (!pinv.items[slot]) pinv.items[slot] = it; else pinv.add(it); toBar(); };
const mobUsed: typeof coreHooks.mobUsed = (what, id, fish, hand) => { if (what === 'gear') { pinv.items[st.slot] = hand ?? null; return toBar(); } if (fish) return caught(...fish); if (what === 'ride' && walker) { riding = id; mounted(id, walker); rideSeat(); } if (what === 'sit' || what === 'ride') return; if (what === 'swept') return wear(); if (what === 'shear' || what === 'lit' && held() === 'flint_and_steel') wear(held() === 'brush' ? 16 : 1); else spend(what === 'milk' ? 'milk_bucket' : what === 'stew' ? 'mushroom_stew' : /^(tropical_fish|cod|salmon|pufferfish)_bucket$/.test(held()) ? 'water_bucket' : undefined, 1, undefined, what !== 'egg' || /_spawn_egg$/.test(held())); };
coreHooks.mobUsed = (...a) => left ? lefty(() => mobUsed(...a)) : mobUsed(...a);
let gearAt = 0;
function use(): unknown {
  const mob = mobAim(); if (mob && MOBS[mob.type].boat) { const full = !!(mobView(mob.id)!.act & 16); if (/_chest_/.test(mob.type) && (crouched() || full)) return openCart(mob.id, mob.type) || true; if (!crouched() && !full && riding === null) { sendMobUse(mob.id, ''); return true; } }
  else if (mob && crouched() && stableUse(mob.id)) return true;
  if (mob?.type === 'armor_stand' && held() !== 'name_tag') { const now = performance.now(), again = now - gearAt < 350; gearAt = now; if (again) return true; /* кнопка зажата — не вешаем туда-сюда */ const it = pinv.items[st.slot]; sendGear(mob.id, it ?? undefined, ray.ray.origin.y + ray.ray.direction.y * mob.dist - mobSpot(mob.id)!.y + .5); return true; }
  if (mob && held() === 'name_tag' && !MOBS[mob.type].thing) { nameMob(mob.id); return true; }
  if (mob && !MOBS[mob.type].thing && (held() === 'lead' || leashOf(mob.id) !== undefined || crouched() && leading())) { sendMobUse(mob.id, held()); return true; } // поводок
  if (mob?.type === 'allay') { sendMobUse(mob.id, held(), walker?.life ? pinv.items[st.slot] ?? undefined : undefined); return true; }
  if (mob && (MOB_USE.test(held()) || mob.type === 'wolf' && WOLF_USE.test(held()) || MOBS[mob.type]?.food?.test(held()) || held() === 'water_bucket' && /^(cod|salmon|tropical_fish|pufferfish|axolotl|tadpole)$/.test(mob.type) || held() === 'cookie' && mob.type === 'parrot' || held() === 'golden_apple' && mob.type === 'zombie_villager' || tameMob(mob.id) || steedUse(mob.id) && !MOBS[mob.type].boat && !(mob.type === 'cushion' && (crouched() || riding !== null)) || /^(villager|wandering_trader)$/.test(mob.type) || mob.type === 'sulfur_cube' && (held() in CUBE_OF || held() === 'slime_ball') || mob.type === 'copper_golem' && (!held() || /_axe$/.test(held())))) { sendMobUse(mob.id, held()); return true; }
  const c = cartAim(); if (c) { const w = walker; if (c.type === 'chest_minecart' || c.type === 'hopper_minecart') { openCart(c.id, c.type); return; }
    if (c.type === 'minecart' && w && !crouched() && riding === null && !c.full) { riding = c.id; rideSent = ''; sendRide(c.id, w.yaw); rideSeat(); return; } if (w && c.type === 'furnace_minecart') sendCartUse(c.id, held(), [w.x + .5, w.y + .5, w.z + .5]); return; } // вагонетка ближе блока: печке — топливо (сесть — дальше)
  const h = reach(); if (h?.key) tapped(h.key);
  const sneak = crouched(), s = h?.key ? world.get(h.key) : null;
  if (h && s && FENCE.test(s) && (leading() || !sneak && knotAt(h.key))) { sendKnot(h.key); return true; }
  if (h && s && !sneak) { // как в игре: сначала — нажать на блок; крадёшься — ставишь
    if (inHand().block?.(h, s)) return;
    if (handUse(h as any, false)) return; // пластинка, книга, полки — рукой, без окна
    if (/^minecraft:bell\[/.test(s)) { sound('block.bell.use', 2, 1, h.key.split(',').map(Number)); stat('bell_ring'); sendRing(h.key); return true; } // BellBlock.attemptToRing. ponytail: сам колокол не качается
    if (cake(h.key, s)) return true;
    if (bedUse(h.key, s)) return true;
    if (signUse(h.key, h.normal) || potUse(h.key)) return; // горшки: посадить растение, положить предмет
    if (/redstone_ore\[/.test(s)) sendRing(h.key); // светится, а блок из руки всё равно ставится
    if (mc.use(s, true) && !(/copper_golem_statue/.test(s) && /_axe$/.test(held()))) { if (/^minecraft:note_block\[/.test(s)) stat('tune_noteblock'); return act(center(), 'use'); } // статую топором — чистить
    if (GUI.test(mc.parse(s).name) || /iron_(door|trapdoor)/.test(s)) return; // окно игры / железная дверь — блок не ставится
  }
  const it = inHand(); if (it.use) { const r = it.use(h, s); if (r !== false) return r; } // предмет в руке
  if (h) act(center(), 'place');
}
let useT: ReturnType<typeof setInterval> | null = null; // зажал ПКМ — ставит каждые 4 тика, как в игре
/** касание: по мобу — его глазами; на ПК для этого левая кнопка (Minecraft.startAttack) */ const left0 = (h: ReturnType<typeof ghostHit>) => { if (DESK.matches || !h.mob || inviting(h)) return false; watch(h.mob.id); return true; };
const useOn = () => { if (walker?.ghost) return void wUse();
  useOff(); const it = inHand(), off = inOff(); if (it.aims) { if (!reachUses()) it.hold!(false); return; }
  if (!wUse() && (it.hold?.(false) || off.off && off.hold!(true))) return; if (anyWin() || (left ? inOff() : itemOf(held())).once) return; useT = setInterval(() => { if (anyWin()) useOff(); else wUse(); }, 200);
}, useOff = () => { stuck.use = false; if (!$('rmbB').dataset.id) $('rmbB').classList.remove('on'); if (useT) clearInterval(useT); useT = null; releaseAll(); };
/** под взглядом блок, который нажимается рукой (тогда лук не натягивается) */
const reachUses = () => { const h = reach(), s = h?.key ? world.get(h.key) : null; if (!s || crouched()) return false; if (mc.use(s, true) || GUI.test(mc.parse(s).name) || /respawn_anchor\[charges=[1-4]/.test(s)) { wUse(); return true; } return false; };
/** моб под прицелом — ближе блока и вагонетки */
const mobAim = () => { const h = seen(), m = arm().mob, d = Math.min(h?.dist ?? m, m), c = cartAt(ray.ray, d, self()); return mobAt(ray.ray, c?.dist ?? d, self()); };
/** вагонетка под прицелом ближе блока, докуда достаёт игрок */
const cartAim = () => { const h = seen(), m = arm().mob; return cartAt(ray.ray, Math.min(h?.dist ?? m, m), self()); }; // свою вагонетку не видно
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
const progress = (s: string) => destroyProgress(held(), s, walker!.onGround, eyeWet() && !charmsOf(pinv.items[39]).aqua_affinity /* 0,2 × 5 */, Math.max(walker!.fx.level('haste'), walker!.fx.level('conduit_power')), walker!.fx.level('mining_fatigue'), charmsOf(pinv.items[st.slot]).efficiency);
/** сломал блок — инструмент износился (Item.mineBlock) */
const dugWith = (s: string) => { const it = pinv.items[st.slot], n = mc.parse(s).name.replace('minecraft:', ''); dug(n, it, correctTool(held(), s), !!TOOLS[held()]); if (it) wear(mineWear(it, HARDNESS[n] ?? 0, n)); };
function mineStart() { // startDestroyBlock
  const it = held(), life = walker!.life; // Minecraft.startAttack
  const { thrust } = inHand(); if (thrust) { if (hitDone || atk < attackDelay(it, swift())) return; hitDone = true; swingArm(); thrust(attackDamage(it, 1, 0, walker!.fx.might)); atk = 0; return; } // копьё блоки не ломает; пока не готово (MINIMUM_ATTACK_CHARGE 1) — не бьёт
  if (!hitDone || reach()) swingArm(); // взмах при любом ударе, даже мимо — но мимо только один раз за нажатие
  const ball = ballAt(ray.ray, Math.min(seen()?.dist ?? 9, arm().mob)); if (ball !== null) { if (!hitDone) { hitDone = true; atk = 0; const d = ray.ray.direction; sendSwat(ball, [d.x, d.y, d.z]); sound('entity.player.attack.nodamage'); } return; } // шар гаста — отбить
  const mob = mobAim(); if (mob) { if (!hitDone) { // Player.attack
      hitDone = true; const w = walker!, k = attackScale(it, atk + .5, swift()), strong = k > .9, run = w.sprinting && strong, crit = strong && w.fallDist > 0 && !w.onGround && !w.inWater && !w.sprinting && !w.fx.has('blindness') && riding === null,
        how = crit ? 'crit' : strong && !run && w.onGround && /_sword$/.test(it) && Math.hypot(w.vx, w.vz) < .25 ? 'sweep' : strong ? 'strong' : 'weak'; // isSweepAttack: стоит или идёт, не бежит
      const c = charmsOf(pinv.items[st.slot]), smash = it === 'mace' && w.fallDist > 1.5 && !w.gliding ? w.fallDist : 0;
      sendMobHit(mob.id, attackDamage(it, k, w.gliding ? 0 : w.fallDist, w.fx.might, c.density) * (crit ? 1.5 : 1), { smash, pos: [w.x + .5, w.y + .5, w.z + .5], yaw: w.yaw, how, run, charge: k, limb: mob.limb, charms: c });
      if (smash) { if (w.gust === null || w.gust > w.y) w.gust = w.y; w.vy = .01; w.fallDist = 0; } // MaceItem: падение гаснет, дальше считается только ниже этой высоты. ponytail: и по мобу, который ещё неуязвим, — ответа ядра не ждём, можно упасть раньше
      if (run) sound('entity.player.attack.knockback'); atk = 0; // остальное озвучит ядро: попал — crit, sweep…, мимо защиты — nodamage
       life?.addExh(.1); if (GEAR[it]?.dm) wear(/_(axe|pickaxe|shovel|hoe)$/.test(it) ? 2 : 1); if (run || charmsOf(pinv.items[st.slot]).knockback) { w.vx *= .6; w.vz *= .6; w.sprinting = false; } } return; }
  const c = cartAim(); if (c) { if (!hitDone) { hitDone = true; const w = walker!, k = attackScale(it, atk + .5, swift()), run = w.sprinting && k > .9, kb = charmsOf(pinv.items[st.slot]).knockback ?? 0; sendCartHit(c.id, attackDamage(it, k, w.fallDist, w.fx.might) + k * bite(charmsOf(pinv.items[st.slot]), ''), !life, run || kb ? w.yaw : undefined, kb / 2 + (run ? .5 : 0)); if (run) sound('entity.player.attack.knockback'); sound(k > .9 ? 'entity.player.attack.strong' : 'entity.player.attack.weak'); atk = 0; life?.addExh(.1);
      if (run) { w.vx *= .6; w.vz *= .6; w.sprinting = false; } } return; } // Player.attack: сила по перезарядке, с разбега — толчок
  const h = reach(), s = h?.key ? world.get(h.key) : undefined; if (!h?.key || !s) { mk = ''; crackOff(); if (!hitDone) atk = swapT = 0; hitDone = true; return; } // мимо — удар заряжается заново
  if (!life && GEAR[it]?.nc) return; // меч, трезубец, булава в творческом блоки не ломают (Tool.canDestroyBlocksInCreative)
  const kxyz = h.key.split(',').map(Number) as [number, number, number], crumble = () => breakParticles(s, ...kxyz); // крошки (LevelEvent 2001)
  if (!walker!.life) { crumble(); dig(); mDelay = 5; mk = ''; return; } // творческий — сразу
  if (progress(s) >= 1) { walker!.life.addExh(.005); crumble(); /* Block.playerDestroy */ dig(); dugWith(s); mk = ''; crackOff(); return; } // ломается с одного касания (трава, факел…)
  if (/^minecraft:note_block\[/.test(s)) { const n = noteSound(s, world.get(`${kxyz[0]},${kxyz[1] + 1},${kxyz[2]}`) || undefined); stat('play_noteblock'); play(n, kxyz); if (n) noteOver(s, ...kxyz); sendRing(h.key); } // NoteBlock.attack
  if (/redstone_ore\[/.test(s)) sendRing(h.key); // RedStoneOreBlock.attack
  if (/^minecraft:dragon_egg\b/.test(s)) { sendLeap(h.key); return; } // DragonEggBlock.attack
  mk = h.key; mProg = 0; mTicks = 0; warmBlock(s); blockSound('hit', s, kxyz); if (h.normal) hitParticles(s, ...kxyz, h.normal); // начал ломать — крошка с грани (addBreakingBlockEffects)
}
const dig = () => { const s = world.get(reach()?.key ?? ''); if (s) pique(s, false); act(center(), 'break'); };
function mineTick() { // continueDestroyBlock — каждый тик, пока зажато
  if (inHand().thrust) return; if (reach()) swingArm(); // continueAttack: ломаешь — взмах (новый — не раньше середины старого), и в паузе между блоками тоже
  if (mDelay > 0) { mDelay--; return; }
  const h = reach(); if (cartAim() || mobAim() || !h?.key) { mineStart(); return; }
  if (!walker!.life && GEAR[held()]?.nc) return;
  if (!walker!.life) { const s0 = world.get(h.key); if (s0) breakParticles(s0, ...(h.key.split(',').map(Number) as [number, number, number])); dig(); mDelay = 5; return; }
  if (h.key !== mk) { mineStart(); return; }
  const s = world.get(h.key); if (!s) { mk = ''; crackOff(); return; }
  mProg = Math.fround(mProg + progress(s));
  const [x, y, z] = h.key.split(',').map(Number);
  if (mProg >= 1) { walker!.life.addExh(.005); breakParticles(s, x, y, z); dig(); dugWith(s); mk = ''; mProg = 0; mDelay = 5; crackOff(); return; }
  if (++mTicks % 4 === 0) blockSound('hit', s, [x, y, z]); // ServerPlayerGameMode.tick: раз в 4 тика
  setCrack(x, y, z, s, Math.floor(mProg * 10)); if (h.normal) hitParticles(s, x, y, z, h.normal); // ломаешь — каждый тик крошка с грани (удар, ServerboundPunch → 2019)
}
/** нажато «Переключением»: само не отпустится */ const stuck = { hit: false, use: false };
/** кнопка удара и кнопка использования: мышь или экран. «Переключение» — второе нажатие отпускает */ const hitKey = () => { if (stuck.hit && mining) return breakOff(); breakOn(); stuck.hit = !byPad.on && !!gfx.attackT && mining; }, useKey = () => { if (stuck.use) return useOff(); useOn(); stuck.use = !byPad.on && !!gfx.useT && !anyWin(); };
const breakOn = () => { if (walker?.ghost) { const m = ghostHit().mob; if (m) watch(m.id); return; } { const u = using(); if (u && u.kind !== 'loaded' && u.kind !== 'cast') return; } mining = true; hitDone = false; mineStart(); }, breakOff = () => { stuck.hit = mining = false; if (!$('lmbB').dataset.id) $('lmbB').classList.remove('on'); mk = ''; mProg = 0; crackOff(); };
const slot = (i: number) => { if (walker?.ghost) return menuKey(i); st.slot = (i + 9) % 9; st.cur = st.hotbar[st.slot]; ui(); };
export const look = (dx: number, dy: number, k: number) => { k *= turnBy(gfx.sens ?? 100); if (gfx.invX) dx = -dx; if (gfx.invY) dy = -dy; if (scoping()) k /= 8; /* MouseHandler.turnPlayer */ walker.yaw += dx * k; walker.pitch = Math.max(-90, Math.min(90, walker.pitch + dy * k)); };
$('walkB').onclick = () => enterWalk();
$('viewB').onclick = () => setView((view + 1) % 3);
// ─── ВИД ОТ ТРЕТЬЕГО ЛИЦА (F5, CameraType) ──────────────────────────────
// 0 — от первого лица, 1 — сзади, 2 — спереди (камера развёрнута: поворот +180°, наклон −наклон). Камера отъезжает на 4 блока
// (атрибут camera_distance), но не дальше блоков: Camera.getMaxZoom — 8 лучей из точек ±0.1 вокруг глаз, ближайшее попадание.
// Прицел остаётся из глаз (aimHook), перекрестие в игре в этом виде не рисуется. Модель игрока — render/player.ts
let view = 0;
/** что видно в правой руке: у карты важен номер */ const inMain = () => chartOf(st.cur) !== null || st.cur?.includes('#*') /* узоры на флаге и щите */ ? st.cur : held() || null;
const animTick = () => { const w = walker!; weaponTick(); swingBy(w.fx.level('haste') || w.fx.level('conduit_power') ? -Math.max(w.fx.level('haste'), w.fx.level('conduit_power')) : w.fx.level('mining_fatigue') * 2); playerTick({ swap: attackScale(held(), swapT + 1, swift()), x: w.x, z: w.z, yaw: w.yaw, pitch: w.pitch, item: inMain(), off: offHeld(), swimming: w.swimming || w.crawling, passenger: riding !== null, glide: w.gliding ? [w.vx, w.vy, w.vz] : null, crouch: w.sneaking && !w.flying }); }; // анимации тела (render/player.ts)
export const mySkin = () => ({ name: gfx.skin || 'steve', slim: gfx.arms === 'slim', d3: gfx.skin3d !== false, own: gfx.skin === 'own' || gfx.skin === 'nick' ? store.get('mfb-skin-own') || undefined : undefined }); // nick — скачанный по нику, хранится так же
function setView(n: number) {
  me.view = view = n; $('cross').hidden = !!n; $('viewB').classList.toggle('on', !!n);
  aimHook.f = n ? () => { const w = walker; if (!w) return false; const v = w.view(walkAcc / TICK), R = Math.PI / 180;
    const q = spy.id === null ? null : spyView(walkAcc / TICK, false), f = q ?? w; ray.ray.origin.set(q?.x ?? v.x, q?.y ?? v.y, q?.z ?? v.z); ray.ray.direction.set(0, 0, -1).applyEuler(new THREE.Euler(-f.pitch * R, (180 - f.yaw) * R, 0, 'YXZ')); return true; } : null;
  if (!n) placePlayer(null);
}
const back = new THREE.Vector3(), eyeP = new THREE.Vector3(), jit = new THREE.Vector3();
const FLOOR = new THREE.Box3(new THREE.Vector3(-1e6, 0, -1e6), new THREE.Vector3(1e6, 0, 1e6)); // пол сцены: у дна мира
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
  placePlayer({ ghost: w.ghost, hidden: w.fx.has('invisibility') && !w.ghost, x: v.x, y: v.y - (w.oEye + (w.eye - w.oEye) * a), z: v.z, yaw: w.yaw, pitch: w.pitch, a, crouch: w.sneaking && !w.flying && !swimming, item: w.ghost ? null : inMain(), off: w.ghost ? null : offHeld(), armor: w.ghost ? [] : pinv.items.slice(36, 40), use: using(), glide: w.gliding ? { t: w.glideT + a, v: [w.vx, w.vy, w.vz] } : null,
    inWater: w.inWater, swimming, spin: w.spin > 0 ? 20 - w.spin + a : undefined, passenger: riding !== null, steed: riding === null ? undefined : steedYaw(riding), red: !!w.life && (w.life.hurtTime > 0 || w.life.deathTime > 0) });
  if (view) stepBack(w.yaw, w.pitch);
}
/** камера отходит назад, пока не упрётся (Camera.getMaxZoom); far — camera_distance того, кем смотрим */
function stepBack(yaw: number, pitch: number, d0 = 4) {
  const R = Math.PI / 180; if (view === 2) cam.rotation.set(pitch * R, -yaw * R, cam.rotation.z); // isMirrored: yRot + 180, −xRot
  eyeP.copy(cam.position); back.set(0, 0, 1).applyQuaternion(cam.quaternion);
  FLOOR.min.y = world.min - 20; FLOOR.max.y = world.min - .5; const bs: THREE.Box3[] = SOLO ? [] : [FLOOR], lo = eyeP.clone().addScaledVector(back, d0).min(eyeP).subScalar(.7).round(), hi = eyeP.clone().addScaledVector(back, d0).max(eyeP).addScalar(.7).round();
  for (let x = lo.x; x <= hi.x; x++) for (let y = lo.y; y <= hi.y; y++) for (let z = lo.z; z <= hi.z; z++) for (const b of visualAt(x, y, z)) bs.push(new THREE.Box3(new THREE.Vector3(b[0] + x, b[1] + y, b[2] + z), new THREE.Vector3(b[3] + x, b[4] + y, b[5] + z)));
  let d = d0; const hit = new THREE.Vector3(), line = new THREE.Ray(jit, back);
  for (let i = 0; i < 8; i++) {
    jit.set(((i & 1) * 2 - 1) * .1, ((i >> 1 & 1) * 2 - 1) * .1, ((i >> 2 & 1) * 2 - 1) * .1).add(eyeP); const far = d;
    for (const b of bs) { const p = b.containsPoint(jit) ? jit : line.intersectBox(b, hit); if (p && p.distanceTo(jit) <= far) d = Math.min(d, p.distanceTo(eyeP)); }
  }
  cam.translateZ(d);
}
$('walkX').onclick = openPause;
/** пауза (ui/pause.ts): ядро, кадры, звуки и всё, что зажато */
export function hold(on: boolean) {
  if (on) { gmClose(false); padOff(); breakOff(); useOff(); letGo(); wPress.clear(); wLatch = false; jumpQ = 0; for (const tp of taps.values()) clearTimeout(tp.t); taps.clear(); looks.clear(); stick.id = -1; stick.dx = stick.dy = 0; stick.run = stick.fwd = false; stickHome(); saveStats(); for (const id of ['jumpB', 'lmbB', 'rmbB']) { $(id).classList.remove('on'); delete $(id).dataset.id; } saveLife(); st.paused = performance.now(); }
  else { const now = performance.now(); if (st.paused) { st.stood += now - st.paused; stood(now - st.paused); } st.paused = 0; walkLast = now; }
  hushed(on); sendPause(on);
}
addEventListener('keydown', e => { // в прогулке клавиши редактора не работают
  if (!walker || trip.roll) return; // титры — credits.ts
  if (f3Key(e)) return void e.stopImmediatePropagation(); if (!optEl.hidden) return optKey(e); // F3 и всё, что с ней, — ui/debug.ts
  if (!inv.hidden) { if (e.code === 'Escape' || e.code === 'KeyE' && (e.target as HTMLElement).id !== 'q') { e.stopImmediatePropagation(); closeInv(); } return; } // в инвентаре — свои клавиши (поиск)
  if ((!ownEl.hidden || !cont.hidden) && /^(Digit\d|KeyQ|KeyF)$/.test(e.code) && !/INPUT|TEXTAREA/.test((e.target as HTMLElement).tagName)) return e.stopImmediatePropagation(); // над пустым местом окна цифра доставалась редактору
  if (!ownEl.hidden) return; // свой инвентарь, верстак — ownwin.ts
  if (!pauseEl.hidden) return pauseKey(e);
  if (!cont.hidden || !chatEl.hidden) return; // сундук, печь — container.ts, чат — ui/chat.ts
  if (nap.side) { e.stopImmediatePropagation(); if (e.code === 'Escape' && !e.repeat) getUp(); if (e.code === 'F5') { e.preventDefault(); if (!e.repeat) setView((view + 1) % 3); } return; }
  e.stopImmediatePropagation(); if (e.ctrlKey || e.metaKey || e.altKey) e.preventDefault(); // Ctrl+S, Ctrl+D, Ctrl+F… браузера в прогулке не срабатывают
  if (e.code === 'F5') { e.preventDefault(); if (!e.repeat) setView((view + 1) % 3); return; } // F5 в браузере — перезагрузка
  if (e.code === 'F1' || e.code === 'F2') { e.preventDefault(); if (!e.repeat) e.code === 'F1' ? hideHud() : shoot(); return; }
  if (e.code === 'Escape') { if (gmSel) return gmClose(false); return walker.life?.dead ? exitWalk() : openPause(); }
  if (gone()) return; // экран смерти клавиш не слушает: E открывала инвентарь поверх «Возродиться»
  if (walker.ghost) { if (/^Key[QF]$/.test(e.code)) return; if (e.code === 'KeyE') return void (e.repeat || own.table(null)); } // наблюдатель: вещи не трогает, а свой инвентарь открыть может
  if (e.code === 'KeyQ' && !e.metaKey && !e.altKey) { const it = pinv.items[st.slot]; if (!it || walker.life?.dead || e.repeat && e.ctrlKey) return; const n = !e.ctrlKey ? 1 : own.survival ? it.count : STACK[it.id.replace('minecraft:', '')] ?? 64; if (own.survival) { pinv.shrink(st.slot, n); toBar(); } toss({ ...it, count: n }); swingArm(); return; } // выбросить: держишь — по одному, Ctrl — всю стопку; в творческом предмет остаётся в руке
  if (e.code === 'KeyF' && !e.repeat && !walker.life?.dead) return swapOff(); // в другую руку
  if ((e.code === 'KeyT' || e.code === 'Slash') && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); letGo(); return openChat(e.code === 'Slash' ? '/' : ''); }
  if (e.code === 'KeyE') { openInv(); if (anyWin()) document.exitPointerLock?.(); return; } // окно лошади откроется позже (ждёт ядро) и отпустит мышь само: отпустить раньше — прогулка решит, что вышли
  if (/^Digit[1-9]$/.test(e.code)) return slot(+e.code[5] - 1);
  if (e.code === 'KeyW' && !e.repeat) { const n = performance.now(); wLatch = n - lastW < (gfx.sprintWin ?? 7) * 50; lastW = n; } // двойное W — бег
  if (!e.repeat && DESK.matches && !document.pointerLockElement) lockMouse(); // захвата нет (браузер отказал сразу после Esc) — клавиша ходьбы вернёт, не только щелчок
  if (!e.repeat && sticks(e.code) && wKeys.has(e.code)) return void wKeys.delete(e.code); // нажал ещё раз — отпустил
  if (!e.repeat) { wPress.add(e.code); if (e.code === 'Space') jumpQ++; } wKeys.add(e.code); if (/Space|Arrow/.test(e.code)) e.preventDefault();
}, { capture: true });
addEventListener('keyup', e => { if (!walker) return; if (!sticks(e.code)) wKeys.delete(e.code); if (e.code === 'KeyW') wLatch = false; if (e.code === 'F3') { if (gmSel) gmClose(true); f3Up(); } }, { capture: true });
document.addEventListener('pointerlockchange', () => { // Esc снял захват — пауза; но только если мышь и правда была захвачена (неудачная попытка
  if (document.pointerLockElement && gone()) return document.exitPointerLock(); const held = mouseHeld; mouseHeld = !!document.pointerLockElement; // захвата тоже шлёт pointerlockchange — от неё прогулка мигала и закрывалась)
  if (held && walker && DESK.matches && !document.pointerLockElement && !anyWin() && !asking && !relocking && !nap.side && !walker.life?.dead) openPause(); }); // на экране смерти мышь отпущена — кнопки // для инвентаря мышь отпускаем сами
// закрыл инвентарь — мышь снова в игре
{ const mo = new MutationObserver(() => { if (!walker) return; if (anyWin()) { padOff(); if (stuck.hit) breakOff(); if (stuck.use) useOff(); } else if (DESK.matches) lockMouse(); }); mo.observe(inv, { attributes: true, attributeFilter: ['hidden'] }); mo.observe(cont, { attributes: true, attributeFilter: ['hidden'] }); mo.observe(ownEl, { attributes: true, attributeFilter: ['hidden'] }); mo.observe(chatEl, { attributes: true, attributeFilter: ['hidden'] }); mo.observe(optEl, { attributes: true, attributeFilter: ['hidden'] }); mo.observe(pauseEl, { attributes: true, attributeFilter: ['hidden'] }); } // Esc снял захват мыши — выходим
document.addEventListener('mousemove', e => { if (walker && gmSel) return gmMouse(e); if (walker && document.pointerLockElement) look(e.movementX, e.movementY, .15); });
// бег с джойстика — как двойное W (и как в Minecraft на телефоне): толкнул вперёд — идёшь (хоть до края);
// отпустил (или вернул к центру) и быстро толкнул вперёд снова — бежишь, пока ведёшь вперёд
function stickFwd() {
  const f = stick.id >= 0 && -stick.dy > .7, n = performance.now(); // джойстик вперёд
  if (f && !stick.fwd && n - stick.lastFwd < (gfx.sprintWin ?? 7) * 50) stick.run = true;
  if (!f && stick.fwd) stick.lastFwd = n; // только что был вперёд — отсчёт до второго толчка
  stick.fwd = f;
  if (!(stick.id >= 0 && -stick.dy > .45)) stick.run = false; // перестал вести вперёд — бег кончился
}
export const wui = $('walkUI'), taps = new Map<number, any>();
wui.addEventListener('contextmenu', e => e.preventDefault());
const wheel = new Wheel();
wui.addEventListener('wheel', e => { if (!walker || gmSel) return; const q = e as any, d = (q.wheelDeltaY || q.wheelDeltaX || -(e.deltaY || e.deltaX) * 1.2) / 120, n = wheel.roll((gfx.wheelStep ? Math.sign(d) : d) * wheelBy(gfx.wheel ?? 0)); if (!n) return; // MouseHandler.onScroll
  if (walker.ghost && menuOn()) menuWheel(-Math.sign(n)); else if (walker.ghost) walker.flyK = Math.max(0, Math.min(4, walker.flyK + n * .1)); else slot(st.slot - Math.sign(n)); }, { passive: true });
wui.addEventListener('pointerdown', e => { if (gmSel) { if (e.pointerType === 'touch') { const on = [...gmEl.querySelectorAll<HTMLElement>('i')].find(i => { const r = i.getBoundingClientRect(); return e.clientX >= r.left && e.clientX < r.right && e.clientY >= r.top && e.clientY < r.bottom; }); if (on) gmSel = on.dataset.gm as Mode; gmClose(!!on); } return; } // на телефоне режим выбирают касанием
  const tg = e.target as HTMLElement;
  if (tg.closest('#topB') || tg.closest('#deathOv')) return; // кнопки выхода и вида — не тап по миру
  e.preventDefault();
  if (tg.closest('#sneakB')) { // красться — переключателем; в полёте — держишь — вниз
    if (walker?.flying) { sneakHeld = true; $('sneakB').classList.add('on'); $('sneakB').dataset.id = String(e.pointerId); return; }
    sneakOn = !sneakOn; $('sneakB').classList.toggle('on', sneakOn); navigator.vibrate?.(10); if (!sneakT()) $('sneakB').dataset.hold = String(e.pointerId); return; }
  const mb = tg.closest<HTMLElement>('.mb'); if (mb) { // кнопка мыши: нажал — щелчок, держишь — зажата; ведёшь — поворот камеры
    if (mb.dataset.id) return; mb.dataset.id = String(e.pointerId); mb.classList.add('on'); navigator.vibrate?.(10); looks.set(e.pointerId, [e.clientX, e.clientY]); wui.setPointerCapture(e.pointerId); if (mb.id === 'lmbB') hitKey(); else useKey(); return; }
  const pb = tg.closest<HTMLElement>('.pb'); if (pb) { navigator.vibrate?.(10); looks.set(e.pointerId, [e.clientX, e.clientY]); wui.setPointerCapture(e.pointerId); return padDown(pb, e.pointerId); } // своя кнопка; ведёшь палец — поворот камеры
  if (tg.closest('#jumpB')) { $('jumpB').classList.add('on'); wPress.add('jumpB'); jumpQ++; $('jumpB').dataset.id = String(e.pointerId); return; } // прыжок (дважды — полёт)
  if (e.pointerType === 'mouse') { if (!document.pointerLockElement && !byPad.on) { lockMouse(); if (wantFull) goFull(); } else if (e.button === 0) hitKey(); else if (e.button === 2) useKey(); else if (e.button === 1) { if (walker?.ghost) return menuKey(-1); const h = reach(); if (h?.key) act(center(), 'pick'); } return; }
  const z = stick.id < 0 && stickZone(); if (z && e.clientX >= z.x0 && e.clientX <= z.x1 && e.clientY >= z.y0 && e.clientY <= z.y1) {
    const s = $('stick'), hb = document.querySelector('footer')!.getBoundingClientRect(), r = z.r, fit = (v: number, a: number, b: number) => Math.min(Math.max(v, a + r), b - r), x = fit(e.clientX, z.x0, z.x1), y = fit(e.clientY, z.y0, x + r < hb.left ? z.y1 : Math.min(z.y1, hb.top)); // круг целиком внутри зоны и не залезает на хотбар
    Object.assign(stick, { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 }); // ведём от места касания, а не от середины круга: у края зоны персонаж не срывается с места сам
    s.style.left = x + 'px'; s.style.top = y + 'px'; s.hidden = false; s.classList.remove('home'); $('knob').style.transform = '';
  } else { looks.set(e.pointerId, [e.clientX, e.clientY]);              // остальное — смотреть; тап — нажать/поставить, зажал — сломать
    const id = e.pointerId, it = inHand(); // лук, трезубец…: подержал палец на месте 0.25 с — натягивается (дальше можно целиться), сразу повёл — просто поворот; короткий тап — нажать блок, заряженный арбалет — выстрел
    if (it.touch) taps.set(id, { x: e.clientX, y: e.clientY, it, t: it.ready?.() ? 0 : setTimeout(() => { const tp = taps.get(id); if (tp) { tp.charging = true; it.hold!(false); navigator.vibrate?.(10); } }, 250) });
    else taps.set(id, { x: e.clientX, y: e.clientY, t: setTimeout(() => { const tp = taps.get(id); if (tp) { tp.done = true; breakOn(); navigator.vibrate?.(10); } }, 400) }); }
  wui.setPointerCapture(e.pointerId);
});
wui.addEventListener('pointermove', e => {
  if (e.pointerId === stick.id) {
    const s = $('stick'), R = s.offsetWidth * .43 || 52, k = s.getBoundingClientRect().width / s.offsetWidth || 1; /* крупнее или мельче — вести столько же */ let dx = (e.clientX - stick.x) / R / k, dy = (e.clientY - stick.y) / R / k; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
    stick.dx = dx; stick.dy = dy; $('knob').style.transform = `translate(${dx * R}px,${dy * R}px)`; stickFwd();
  } else if (looks.has(e.pointerId)) { const tp = taps.get(e.pointerId); if (tp && !tp.done && !tp.charging && Math.hypot(e.clientX - tp.x, e.clientY - tp.y) > 10) { clearTimeout(tp.t); taps.delete(e.pointerId); } const [x, y] = looks.get(e.pointerId); look(e.clientX - x, e.clientY - y, .32); looks.set(e.pointerId, [e.clientX, e.clientY]); }
});
export const wEnd = (e: PointerEvent) => {
  if (e.pointerId === stick.id) { stick.id = -1; stick.dx = stick.dy = 0; stickHome(); stickFwd(); } // отпустил — джойстик обратно на место
  looks.delete(e.pointerId); padUp(e.pointerId, e.type === 'pointerup');
  for (const mb of [$('lmbB'), $('rmbB')]) if (mb.dataset.id === String(e.pointerId)) { delete mb.dataset.id; if (mb.id === 'lmbB' ? stuck.hit : stuck.use) continue; /* «Переключение» */ mb.classList.remove('on'); if (mb.id === 'lmbB') breakOff(); else { if (e.type !== 'pointerup') cancelAll(); useOff(); } }
  const tp = taps.get(e.pointerId); if (tp) { clearTimeout(tp.t); taps.delete(e.pointerId); if (tp.it) { const up = e.type === 'pointerup'; if (tp.charging) up ? releaseAll() : cancelAll(); else if (up && !reachUses()) tp.it.tap?.(); } else if (tp.done) breakOff(); else if (e.type === 'pointerup') wUse(); }
  if ($('jumpB').dataset.id === String(e.pointerId)) $('jumpB').classList.remove('on');
  if ($('sneakB').dataset.hold === String(e.pointerId)) { delete $('sneakB').dataset.hold; sneakOn = false; $('sneakB').classList.remove('on'); } // «Удержание»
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
wui.addEventListener('pointerup', e => { if (e.pointerType === 'mouse' && e.button === 0 && (byPad.on || !stuck.hit)) breakOff(); if (e.pointerType === 'mouse' && e.button === 2 && (byPad.on || !stuck.use)) useOff(); wEnd(e); }); wui.addEventListener('pointercancel', wEnd);
if ((import.meta as any).env?.DEV) (globalThis as any).mfbWalk = () => walker; // для проверки в браузере (только npm run dev)
if ((import.meta as any).env?.DEV) (globalThis as any).mfbWalk = { use: wUse, breakOn, breakOff, walker: () => walker, mode: (m: Mode) => setMode(m, false), mine: () => [mining, mk, mProg, mDelay] }; // для проверки в браузере
