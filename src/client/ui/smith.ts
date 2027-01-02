// ─── КУЗНЕЧНЫЙ СТОЛ ──────────────────────────────────────────────────────
// Окно как в игре (SmithingScreen, 176×166): шаблон, вещь, чем; справа — что вышло, на фигурке. Пустые слоты по очереди показывают, что в них кладут. Правила — core/player/smithing.ts
import { cap } from './scale.ts';
import * as mc from '../../core/assets/mc.ts';
import { cellListeners } from '../../core/world/bes.ts';
import { SMITH } from '../../core/world/gen/items.ts';
import { bare, equipSlot, type It } from '../../core/player/inventory.ts';
import { Smithing } from '../../core/player/smithing.ts';
import { world } from '../../editor/edit.ts';
import { armorReady } from '../../render/armor.ts';
import { ir } from '../../render/icons.ts';
import { drawMobDoll } from '../../render/player.ts';
import { doll as mobDoll } from '../../render/mobs.ts';
import { feat } from '../feats.ts';
import { item } from '../stats.ts';
import { didAt } from '../recipes.ts';
import { nameOf, own, pinv, toBar } from '../inv.ts';
import { sound } from '../sound.ts';
import { cbox, cont, guest } from './container.ts';
import { G } from './hotbar.ts';
import { hideTip, tipFor } from './inventory.ts';
import { L, bindSlots, drawSlots, slotHtml } from './slots.ts';

const W = 176, H = 166, ARMOR = ['helmet', 'chestplate', 'leggings', 'boots'];
/** значки пустых слотов: шаблон; потом — по шаблону: что улучшают и чем */
const HINT = { none: [['smithing_template_armor_trim', 'smithing_template_netherite_upgrade'], [], []], trim: [[], ARMOR, ['ingot', 'redstone_dust', 'lapis_lazuli', 'quartz', 'diamond', 'emerald', 'amethyst_shard']],
  up: [[], ['helmet', 'sword', 'chestplate', 'pickaxe', 'leggings', 'axe', 'boots', 'hoe', 'shovel', 'nautilus_armor', 'spear'], ['ingot']] };
let was: (() => void) | undefined, sm: Smithing | null = null, key = '', S = 2, turn = 0, timer: ReturnType<typeof setInterval> | undefined;
const note = document.createElement('div'); note.id = 'smTip'; note.hidden = true; cont.after(note);
const kind = (): keyof typeof HINT => { const t = sm?.input[0]; return !t ? 'none' : bare(t.id) in SMITH.pattern ? 'trim' : 'up'; };

export function openSmithing(k: string) {
  if (!cont.hidden) return; key = k; turn = 0; mc.loadTips(); document.exitPointerLock?.();
  sm = new Smithing(pinv, it => own.drop(it), (by, it) => { item('crafted', it); didAt('smithing_table', by, bare(it.id)); feat('recipe_crafted', { name: by + '_smithing_trim' }); sound('block.smithing_table.use', 1, .9 + Math.random() * .1, k.split(',').map(Number)); });
  cbox.innerHTML = `<div class="cbg win" style="width:${W}px;height:${H}px;background-image:url('${G('container/smithing')}')"></div><div class="ct" style="left:44px;top:15px">${L('container.upgrade', 'Upgrade Gear')}</div><div class="ct" style="left:8px;top:72px">${L('container.inventory', 'Inventory')}</div>`
    + `<div id="smErr" style="position:absolute;left:65px;top:46px;width:28px;height:21px;image-rendering:pixelated;background:url('${G('sprites/container/smithing/error')}') 0 0/28px 21px"></div><canvas class="doll" style="left:121px;top:20px;width:40px;height:60px"></canvas>`
    + [8, 26, 44].map((x, i) => slotHtml(i, x, 48, '<img class="px bgi" alt="">')).join('') + slotHtml(3, 98, 48) + Array.from({ length: 36 }, (_, i) => slotHtml(4 + i, 8 + i % 9 * 18, i < 27 ? 84 + Math.floor(i / 9) * 18 : 142)).join('');
  was = armorReady.f; armorReady.f = () => { was?.(); doll(); }; // картинка брони пришла — перерисовать фигурку
  cont.hidden = false; layout(); draw(); timer = setInterval(() => { turn++; hints(); }, 1500); // 30 тиков
}
function close() { if (!sm) return; clearInterval(timer); armorReady.f = was; sm.close(); sm = null; hideTip(); note.hidden = true; drawSlots(cbox, null, S); cont.hidden = true; cbox.innerHTML = ''; toBar(); }
const more = guest.close; guest.close = () => { more(); close(); };
cellListeners.add(() => { if (sm && !world.get(key)?.startsWith('minecraft:smithing_table')) close(); }); // сломали
function layout() {
  S = Math.min((innerWidth - 12) / W, (innerHeight - 24) / H); S = cap(S);
  const dp = (v: number) => Math.round(v * devicePixelRatio) / devicePixelRatio + 'px'; Object.assign(cbox.style, { transform: `scale(${S})`, width: W + 'px', height: H + 'px', left: dp((innerWidth - W * S) / 2), top: dp((innerHeight - H * S) / 2) });
}
let shown = '';
/** значки пустых слотов: сменился шаблон — сначала */
function hints() {
  if (!sm) return; const k = kind(); if (k !== shown) { shown = k; turn = 0; }
  HINT[k].forEach((l, i) => { const im = cbox.querySelector<HTMLImageElement>(`[data-m="${i}"] .bgi`); if (!im) return; im.hidden = !l.length; if (l.length) { const u = mc.texUrl('gui/sprites/container/slot/' + l[turn % l.length]); if (im.getAttribute('src') !== u) im.src = u; } });
}
function draw() { if (!sm) return; drawSlots(cbox, sm.menu, S); hints(); (cbox.querySelector('#smErr') as HTMLElement).hidden = !sm.wrong; doll(); }
/** что вышло — на стойке для брони (SmithingScreen.updateArmorStandPreview): броня — надета, остальное — в левой руке; руки видны, доски нет */
let stood = '', stand: ReturnType<typeof mobDoll> | null = null;
function doll() {
  const c = cbox.querySelector<HTMLCanvasElement>('.doll'); if (!c || !sm) return; const r = c.getBoundingClientRect(), it = sm.result, to = it ? equipSlot(it.id) - 36 : -1, l: (It | number | null)[] = [null, null, null, null, null, 1]; if (it) l[to >= 0 && to < 4 ? to : 4] = it;
  const k = JSON.stringify(l); if (k !== stood || !stand) { stood = k; stand = mobDoll('armor_stand', k, () => doll()); stand.rotation.y = 150 * Math.PI / 180; } // модель и вещи грузятся — перерисует, когда придут
  if (r.width) drawMobDoll(ir, c, r.width * devicePixelRatio, r.height * devicePixelRatio, 25, 25, 60, 1.425, stand); stand.removeFromParent();
}
/** подсказка пустого слота (extractOnboardingTooltips) */
function hint(i: number): string {
  if (!sm || i < 0 || i > 2 || sm.input[i]) return ''; const k = kind(); if (k === 'none') return i ? '' : L('container.upgrade.missing_template_tooltip', 'Add Smithing Template');
  return i ? L(`item.minecraft.smithing_template.${k === 'trim' ? 'armor_trim' : 'netherite_upgrade'}.${i === 1 ? 'base' : 'additions'}_slot_description`, '') : '';
}
function say(text: string, el: HTMLElement | null) { note.hidden = !text || !el; if (note.hidden) return; note.textContent = text; const r = el!.getBoundingClientRect(); Object.assign(note.style, { fontSize: 8 * S + 'px', lineHeight: 9 * S + 'px', maxWidth: 115 * S + 'px', top: r.top - 4 * S + 'px' }); const w = note.offsetWidth / 2; note.style.left = Math.min(innerWidth - w - 4, Math.max(w + 4, r.left + r.width / 2)) + 'px'; }
bindSlots(cont, { menu: () => sm?.menu ?? null, S: () => S, changed: () => { note.hidden = true; toBar(); draw(); }, close, tip: (it, el, x, y) => { tipFor(it && nameOf(it), el, x, y, S, it); say(it || sm?.menu.carried ? '' : hint(+(el?.dataset.m ?? -1)), el); } });
cont.addEventListener('pointerover', e => { const el = e.target as HTMLElement; if (sm && el.id === 'smErr') say(L('container.upgrade.error_tooltip', 'Item can\'t be upgraded this way'), el); });
cont.addEventListener('pointerdown', e => { if (!sm) return; const el = e.target as HTMLElement; if (el.id === 'smErr') { e.stopPropagation(); say(L('container.upgrade.error_tooltip', 'Item can\'t be upgraded this way'), el); } else note.hidden = true; }, { capture: true });
cont.addEventListener('pointerout', e => { if ((e.target as HTMLElement).id === 'smErr') note.hidden = true; });
addEventListener('keydown', e => { if (sm && (e.code === 'Escape' || e.code === 'KeyE')) { e.preventDefault(); e.stopImmediatePropagation(); close(); } }, { capture: true });
addEventListener('resize', () => { if (sm) { layout(); draw(); } });
