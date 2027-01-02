// Слои поверх игры из «Настроек графики» (Hud): виньетка, «Сохранение мира», перезарядка удара у хотбара
import { gfx, vignOn } from '../../render/gfx.ts';
import { lightNear } from '../../render/lightGrid.ts';
import * as mc from '../../core/assets/mc.ts';
import { darken } from '../../core/world/day.ts';
import { dayTime } from '../day.ts';
import { skyNow } from '../weather.ts';
import { saveSeen } from '../save.ts';
import { $ } from '../text.ts';
import { G } from './hotbar.ts';
import { N, tell } from './chat.ts';
import { cam, drawHand, hand, renderer, scene } from '../../render/scene.ts';

const ui = $('walkUI'), put = (id: string, hidden = true) => { const e = document.createElement('div'); e.id = id; e.hidden = hidden; return e; };
// ─── виньетка: края темнее, чем темнее вокруг ───
const vign = put('vign'); ui.prepend(vign); let dim = 1, shown = -1, asked = false;
/** картинка игры — светлым по краям, а вычитается она из экрана; у нас — чёрный той же прозрачности: то же самое без особого смешивания */
function paint() { if (asked) return; asked = true; mc.picture('misc/vignette').then(p => { const c = document.createElement('canvas'); c.width = p.width; c.height = p.height; const g = c.getContext('2d')!; g.drawImage(p, 0, 0); const d = g.getImageData(0, 0, c.width, c.height); for (let i = 0; i < d.data.length; i += 4) { d.data[i + 3] = d.data[i]; d.data[i] = d.data[i + 1] = d.data[i + 2] = 0; } g.putImageData(d, 0, 0); vign.style.backgroundImage = `url(${c.toDataURL()})`; }).catch(e => { asked = false; mc.noteErr(e); }); }
/** каждый тик: x, y, z — глаза */
export function vignette(x: number, y: number, z: number) {
  const on = vignOn(); if (vign.hidden === on) vign.hidden = !on; if (!on) return; paint();
  const [sky, block] = lightNear(Math.round(x), Math.round(y), Math.round(z)), f = Math.max(block, sky - darken(dayTime(), skyNow())) / 15; dim += (Math.max(0, Math.min(1, 1 - f / (4 - 3 * f))) - dim) * .01; // Lightmap.getBrightness
  if (Math.abs(dim - shown) > .004) vign.style.opacity = String(shown = dim);
}
// ─── тыква на голове (Equippable.cameraOverlay): на весь экран, только от первого лица ───
let gourd: HTMLElement | null = null;
export function pumpkin(on: boolean) { if (!gourd) { if (!on) return; gourd = put('gourd'); gourd.style.cssText = `position:absolute;inset:0;pointer-events:none;background:url(${mc.texUrl('misc/pumpkinblur')}) 0 0/100% 100%;image-rendering:pixelated`; ui.prepend(gourd); } if (gourd.hidden === on) gourd.hidden = !on; }
// ─── F1 — без интерфейса (Hud.toggle), F2 — снимок (Screenshot) ───
/** спрятано: рука, прицел, панель, чат… На телефоне кнопки прозрачные, но на месте — иначе интерфейс не вернуть */ export const bare = { on: false };
export function hideHud(on = !bare.on) { bare.on = on; document.body.classList.toggle('noHud', on); }
/** ponytail: в снимке только мир и рука — интерфейс у нас из элементов страницы, в картинку он не попадает */
export function shoot() {
  requestAnimationFrame(() => { const gl = renderer, was = gl.autoClear; gl.autoClear = true; gl.render(scene, cam); gl.autoClear = was; if (hand.on) drawHand();
    gl.domElement.toBlob(b => { if (!b) return tell(N('screenshot.failure', "Couldn't save screenshot: %s", '?'), true); const d = new Date(), z = (n: number) => String(n).padStart(2, '0'), a = document.createElement('a'); a.download = `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}.${z(d.getMinutes())}.${z(d.getSeconds())}.png`;
      a.href = URL.createObjectURL(b); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); tell(N('screenshot.success', 'Saved screenshot as %s', a.download)); }); });
}
// ─── «Сохранение мира» — справа внизу, пока мир пишется сам ───
const save = put('saveI', false); ui.append(save); let off: ReturnType<typeof setTimeout>;
saveSeen.f = p => { if (gfx.savei === false) return; save.textContent = (mc.NAMES as Record<string, string>)['menu.savingLevel'] ?? '…'; save.classList.add('on'); clearTimeout(off); p.finally(() => { off = setTimeout(() => save.classList.remove('on'), 600); }); };
// ─── перезарядка удара у хотбара (Hud.extractItemHotbar) ───
/** k — насколько готов удар, 0…1 */
export function charge(k: number) {
  const hud = $('hud'); let e = $('atkB'); const on = gfx.atk === 'bar' && k < 1; if (!on) { if (e) e.hidden = true; return; }
  if (!e || e.parentElement !== hud) { e?.remove(); e = put('atkB'); e.innerHTML = '<i></i>'; e.style.backgroundImage = `url(${G('sprites/hud/hotbar_attack_indicator_background')})`; (e.firstChild as HTMLElement).style.backgroundImage = `url(${G('sprites/hud/hotbar_attack_indicator_progress')})`; hud.append(e); }
  e.hidden = false; const h = Math.floor(k * 19); (e.firstChild as HTMLElement).style.clipPath = `inset(${18 - Math.min(18, h)}px 0 0)`;
}
