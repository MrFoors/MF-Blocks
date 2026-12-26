// ─── СТОЛ ЗАЧАРОВАНИЯ ────────────────────────────────────────────────────
// Окно как в игре (EnchantmentScreen, 176×166): вещь, лазурит, книга и три предложения рунами. Правила — core/player/enchanting.ts, книга — render/tomes.ts
import * as THREE from 'three';
import * as mc from '../../core/assets/mc.ts';
import { cellListeners } from '../../core/world/bes.ts';
import { Enchanting } from '../../core/player/enchanting.ts';
import { shelves } from '../../core/world/shelves.ts';
import { GameRandom } from '../../core/random.ts';
import type { Glyph } from '../../core/assets/ttf.ts';
import { P, world } from '../../editor/edit.ts';
import { ir } from '../../render/icons.ts';
import { drawMobDoll } from '../../render/player.ts';
import { gfx } from '../../render/scene.ts';
import { bookGeo, bookStuff, leaf, leafTick, poseBook, turnPage, type Leaf } from '../../render/tomes.ts';
import { nameOf, own, pinv, toBar } from '../inv.ts';
import { sound } from '../sound.ts';
import { store } from '../state.ts';
import { walker } from '../walk.ts';
import { cbox, cont, guest } from './container.ts';
import { loadRunes, widthOf } from './font.ts';
import { G } from './hotbar.ts';
import { hideTip, tipFor } from './inventory.ts';
import { L, bindSlots, drawSlots, slotHtml } from './slots.ts';

const W = 176, H = 166, SP = 'sprites/container/enchanting_table/', spr = (n: string) => `url('${G(SP + n)}')`, D = Math.PI / 180;
/** слова для рун: наугад по зерну, прочесть их всё равно нельзя. ponytail: слова свои — буквы не те, что в игре при том же зерне */
const WORDS = 'ash bark bone brass cave cloud coal copper crow dawn deep drift dusk dust ember feather flint fog forge frost gate glass gold grove hollow iron ivy lake leaf moon moss night oak pine rain river root rune salt sand shade silver sky snow spark star stone storm thorn tide tower wind wolf'.split(' ');
let en: Enchanting | null = null, key = '', S = 2, runes: Map<number, Glyph> | null = null, book: { l: Leaf, was: string, mesh: THREE.Mesh, parts: Parameters<typeof bookGeo>[0], root: THREE.Group } | null = null, raf = 0, acc = 0, last = 0;
/** зерно игрока (XpSeed): новое — после каждого зачарования. Одно на все миры устройства */
const seed = () => { let v = +(store.get('mfb-seed') || 0) | 0; if (!v) store.set('mfb-seed', String(v = Math.random() * 2 ** 32 | 0)); return v; };
const level = () => walker?.life?.lvl ?? 0;
function made(n: number) { const l = walker?.life; if (l) { l.lvl -= n; if (l.lvl < 0) { l.lvl = 0; l.xp = 0; } } store.set('mfb-seed', String(Math.random() * 2 ** 32 | 0)); sound('block.enchantment_table.use', 1, Math.random() * .1 + .9, P(key)); } // onEnchantmentPerformed
export function openEnchanting(k: string) {
  if (!cont.hidden) return; key = k; const [x, y, z] = P(k); mc.loadTips(); document.exitPointerLock?.();
  en = new Enchanting(pinv, it => own.drop(it), { free: () => !own.survival, level, shelves: () => shelves((a, b, c) => world.at(a, b, c), x, y, z), seed }, made);
  cbox.innerHTML = `<div class="cbg win" style="width:${W}px;height:${H}px;background-image:url('${G('container/enchanting_table')}')"></div><div class="ct" style="left:8px;top:6px">${L('container.enchant', 'Enchant')}</div><div class="ct" style="left:8px;top:72px">${L('container.inventory', 'Inventory')}</div><canvas id="enBook"></canvas>`
    + [0, 1, 2].map(i => `<button class="enRow" data-act="${i}" style="top:${14 + 19 * i}px"><img alt=""><i></i><b></b></button>`).join('')
    + slotHtml(0, 15, 47) + slotHtml(1, 35, 47, `<img class="px bgi" alt="" src="${G('sprites/container/slot/lapis_lazuli')}">`) + Array.from({ length: 36 }, (_, i) => slotHtml(2 + i, 8 + i % 9 * 18, i < 27 ? 84 + Math.floor(i / 9) * 18 : 142)).join('');
  for (const [v, n] of [['b', ''], ['h', '_highlighted'], ['d', '_disabled']]) cbox.style.setProperty('--' + v, spr('enchantment_slot' + n));
  cont.hidden = false; layout(); draw(); const me = en; loadRunes().then(r => { runes = r; if (en === me) draw(); }).catch(mc.noteErr);
  bookStuff().then(({ parts, map }) => { if (en !== me) return; const mesh = new THREE.Mesh(bookGeo(parts), new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide })), root = new THREE.Group(); mesh.scale.setScalar(1 / 16); root.add(mesh); book = { l: leaf(), was: '', mesh, parts, root }; last = performance.now(); raf = requestAnimationFrame(live); }).catch(mc.noteErr);
}
function close() {
  if (!en) return; en.close(); en = null; cancelAnimationFrame(raf); if (book) { book.root.removeFromParent(); book.mesh.geometry.dispose(); (book.mesh.material as THREE.Material).dispose(); book = null; } tip.hidden = true; clearTimeout(timer); hideTip(); drawSlots(cbox, null, S); cont.hidden = true; cbox.innerHTML = ''; toBar(); }
const more = guest.close; guest.close = () => { more(); close(); };
cellListeners.add(() => { if (!en) return; if (!world.get(key)?.startsWith('minecraft:enchanting_table')) close(); else draw(); }); // сломали; полки поставили или убрали
/** книга в окне (tickBook, GuiBookModelRenderer): рисуем, только пока она движется */
function live(now: number) {
  raf = requestAnimationFrame(live); if (!en || !book) return; const b = book, l = b.l, k = JSON.stringify(en.input[0]), open = en.now.some(o => o.cost); acc = Math.min(acc + now - last, 250); last = now;
  while (acc >= 50) { acc -= 50; if (k !== b.was) { b.was = k; turnPage(l, true); } leafTick(l, open ? .2 : -.2); }
  const cv = cbox.querySelector<HTMLCanvasElement>('#enBook')!, w = 38 * S * devicePixelRatio, h = 31 * S * devicePixelRatio, still = l.open === l.openO && Math.abs(l.flip - l.flipO) < 1e-4; if (still && cv.width === Math.round(w) && cv.dataset.done) return; cv.dataset.done = still ? '1' : '';
  const a = acc / 50, o = l.openO + (l.open - l.openO) * a; poseBook(b.mesh.geometry, b.parts, 0, l.flipO + (l.flip - l.flipO) * a, o); b.mesh.geometry.computeBoundingSphere();
  const R = (x: number, y: number) => new THREE.Matrix4().makeRotationX(x * D).multiply(new THREE.Matrix4().makeRotationY(y * D)), m = R(180, 180).multiply(R(25, 0)).multiply(new THREE.Matrix4().makeTranslation((1 - o) * .2, (1 - o) * .1, (1 - o) * .25)).multiply(R(0, -(1 - o) * 90 - 90)).multiply(R(180, 0));
  b.root.matrixAutoUpdate = false; b.root.matrix.copy(m); drawMobDoll(ir, cv, w, h, 0, 40, 31, -.425, b.root); // середина книги — на 17-м пикселе из 31
}
function layout() {
  S = Math.min((innerWidth - 12) / W, (innerHeight - 24) / H); if (gfx.gui) S = Math.min(gfx.gui, Math.max(1, Math.floor(S)));
  const dp = (v: number) => Math.round(v * devicePixelRatio) / devicePixelRatio + 'px'; Object.assign(cbox.style, { transform: `scale(${S})`, width: W + 'px', height: H + 'px', left: dp((innerWidth - W * S) / 2), top: dp((innerHeight - H * S) / 2) });
}
function draw() {
  if (!en) return; const r = new GameRandom(BigInt(seed())), l = en.now;
  cbox.querySelectorAll<HTMLButtonElement>('.enRow').forEach((b, i) => { const { cost } = l[i], ok = en!.may(i), [img, name, num] = b.children as unknown as [HTMLImageElement, HTMLElement, HTMLElement]; b.classList.toggle('no', !ok); img.hidden = !cost; name.textContent = num.textContent = ''; b.setAttribute('aria-label', cost ? words(i)[0]?.[0] ?? '' : ''); if (!cost) return;
    const src = G(`${SP}level_${i + 1}${ok ? '' : '_disabled'}`); if (img.src !== src) img.src = src; num.textContent = String(cost); if (!runes) return;
    let s = Array.from({ length: r.int(2) + 3 }, () => WORDS[r.int(WORDS.length)]).join(' '), w = 0, n = 0; for (const c of s) { w += runes.get(c.codePointAt(0)!)?.adv ?? 6; if (w > 86 - widthOf(String(cost))) break; n++; } s = s.slice(0, n); name.textContent = s; }); // getRandomName, headByWidth
  drawSlots(cbox, en.menu, S);
}
/** подсказка предложения: [строка, цвет] */
function words(i: number): [string, string][] {
  const { cost, clue } = en!.now[i], n = i + 1, put = (s: string, v: string | number) => s.replace(/%(1\$)?s/, String(v)); if (!clue) return [];
  const full = L('enchantment.minecraft.' + clue[0], clue[0]) + (clue[1] === 1 && mc.ONE.has(clue[0]) ? '' : ' ' + L('enchantment.level.' + clue[1], String(clue[1]))), out: [string, string][] = [[put(L('container.enchant.clue', '%s . . . ?'), full), '#fff']]; if (!own.survival) return out; out.push(['', '']);
  if (level() < cost) out.push([put(L('container.enchant.level.requirement', 'Level Requirement: %s'), cost), '#f55']);
  else out.push([put(n === 1 ? L('container.enchant.lapis.one', '1 Lapis Lazuli') : L('container.enchant.lapis.many', '%s Lapis Lazuli'), n), en!.lapis >= n ? '#aaa' : '#f55'], [put(n === 1 ? L('container.enchant.level.one', '1 Enchantment Level') : L('container.enchant.level.many', '%s Enchantment Levels'), n), '#aaa']);
  return out;
}
const tip = document.createElement('div'); tip.id = 'enTip'; tip.hidden = true; cont.after(tip);
function tell(b: HTMLElement) {
  const l = words(+b.dataset.act!); if (!l.length) { tip.hidden = true; return; } tip.replaceChildren(...l.map(([s, c]) => { const d = document.createElement('div'); d.textContent = s || '\u00a0'; d.style.color = c; return d; }));
  const r = b.getBoundingClientRect(); tip.hidden = false; tip.style.fontSize = 8 * S + 'px'; const w = tip.offsetWidth / 2, h = tip.offsetHeight; Object.assign(tip.style, { left: Math.max(w + 4, Math.min(innerWidth - w - 4, r.left + r.width / 2)) + 'px', top: (r.top - 4 < h ? r.bottom + 4 + h : r.top - 4) + 'px' });
}
const row = (e: Event) => en && (e.target as HTMLElement).closest?.<HTMLElement>('.enRow') || null; let timer: ReturnType<typeof setTimeout> | undefined, told = false;
cont.addEventListener('pointerdown', e => { const b = row(e); clearTimeout(timer); told = false; if (b && e.pointerType !== 'mouse') timer = setTimeout(() => { told = true; tell(b); }, 350); }, { capture: true });
for (const n of ['pointerup', 'pointercancel'] as const) cont.addEventListener(n, e => { clearTimeout(timer); if (en && e.pointerType !== 'mouse') tip.hidden = true; }, { capture: true });
cont.addEventListener('pointermove', e => { if (!en || e.pointerType !== 'mouse') return; const b = row(e); if (b) tell(b); else tip.hidden = true; });
cont.addEventListener('contextmenu', e => { if (row(e)) e.preventDefault(); });
cont.addEventListener('click', e => { const b = row(e); if (!b || told) { told = false; return; } if (en!.click(+b.dataset.act!)) { tip.hidden = true; toBar(); draw(); } }); // подержал — только посмотрел подсказку
bindSlots(cont, { menu: () => en?.menu ?? null, S: () => S, changed: () => { toBar(); draw(); }, close, tip: (it, el, x, y) => tipFor(it && nameOf(it), el, x, y, S, it) });
addEventListener('keydown', e => { if (en && (e.code === 'Escape' || e.code === 'KeyE')) { e.preventDefault(); e.stopImmediatePropagation(); close(); } }, { capture: true });
addEventListener('resize', () => { if (en) { layout(); draw(); } });
