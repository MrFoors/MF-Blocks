// Полоски боссов вверху экрана (BossHealthOverlay): 182×5, имя над полоской, вторая — на 19 ниже, и не ниже трети экрана
import * as mc from '../../core/assets/mc.ts';
import type { BarView } from '../../core/entity/bossBar.ts';
import { coreHooks } from '../../editor/edit.ts';
import { esc } from '../../editor/tools.ts';
import { L } from './slots.ts';

const bars = new Map<number, BarView>(), el = document.createElement('div'); el.id = 'bossBars'; el.hidden = true; document.getElementById('walkUI')!.append(el);
const src = (n: string) => `url(${mc.texUrl('gui/sprites/boss_bar/' + n)})`;
/** Mth.lerpDiscrete(доля, 0, 182): пусто — только при нуле */
export const barWidth = (left: number) => Math.floor(left * 181) + (left > 0 ? 1 : 0);
/** боссы, из-за которых мир темнеет или туман ближе (darkness.ts) */
export const mood = () => { let dark = false, fog = false; for (const b of bars.values()) { dark ||= !!b.dark; fog ||= !!b.fog; } return { dark, fog }; };
function fit() {
  if (el.hidden) return; const r = document.getElementById('viewB')!.getBoundingClientRect().right + 6, mid = (innerWidth - 2 * r) / 182, side = mid < 1.5; // у самого верха, рядом с кнопками выхода и вида: посередине, а на узком экране — справа от них
  const S = Math.min(parseFloat(/scale\(([\d.]+)\)/.exec(document.getElementById('hud')!.style.transform)?.[1] ?? '2') || 2, side ? (innerWidth - r - 6) / 182 : mid);
  el.style.transform = `scale(${S})`; el.style.left = (side ? r : (innerWidth - 182 * S) / 2) + 'px';
  const H = innerHeight / S; [...el.children].forEach((c, i) => { (c as HTMLElement).hidden = i > 0 && 12 + 19 * i >= H / 3; });
}
function draw() {
  el.hidden = !bars.size; for (const c of [...el.children] as HTMLElement[]) if (!bars.has(+c.dataset.id!)) c.remove();
  for (const b of bars.values()) {
    let c = el.querySelector<HTMLElement>(`[data-id="${b.id}"]`); const look = [b.name, b.few, b.color, b.notches].join(), pics = (k: string) => [...(b.notches ? [src(`notched_${b.notches}_${k}`)] : []), src(`${b.color}_${k}`)].join();
    if (!c || c.dataset.look !== look) { const n = document.createElement('div'); n.dataset.id = String(b.id); n.dataset.look = look; n.innerHTML = `<b>${esc(L(b.name, b.name) + (b.few ? ' - ' + L('event.minecraft.raid.raiders_remaining', '%s').replace('%s', String(b.few)) : ''))}</b><i style="background-image:${pics('background')}"></i><i style="background-image:${pics('progress')}"></i>`; if (c) c.replaceWith(n); else el.append(n); c = n; }
    (c.lastElementChild as HTMLElement).style.width = barWidth(b.left) + 'px'; // плавно за 0,1 с — transition (LerpingBossEvent)
  }
  fit();
}
coreHooks.boss = (set, gone) => { for (const id of gone) bars.delete(id); for (const b of set) bars.set(b.id, b); draw(); };
addEventListener('resize', () => setTimeout(fit));
