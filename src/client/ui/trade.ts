// ─── ТОРГОВЛЯ С ЖИТЕЛЕМ ──────────────────────────────────────────────────
// Окно как в игре (MerchantScreen, 276×166): слева — список сделок (7 видно, дальше — прокрутка пальцем, колесом или ползунком), справа — опыт жителя, два слота платы, товар
// и свой инвентарь. Правила — core/player/merchant.ts. Живёт в том же слое, что окна контейнеров (#cont)
import { cap } from './scale.ts';
import * as mc from '../../core/assets/mc.ts';
import { setIcon } from '../../render/icons.ts';
import { coreHooks, sendTrade } from '../../editor/edit.ts';
import { RANKS, cost, sold, type Deal } from '../../core/entity/npc/trade.ts';
import { Shop } from '../../core/player/merchant.ts';
import { feat } from '../feats.ts';
import { nameOf, own, pinv, toBar } from '../inv.ts';
import { sound } from '../sound.ts';
import { cbox, cont, guest } from './container.ts';
import { G, countHtml, decor } from './hotbar.ts';
import { hideTip, tipFor } from './inventory.ts';
import { L, bindSlots, drawSlots, slotHtml } from './slots.ts';
import type { It } from '../../core/player/inventory.ts';

type Info = { n: number, deals: Deal[], job: string, rank: number, xp: number };
const W = 276, H = 166, VIEW = 140, spr = (n: string) => G('sprites/container/villager/' + n), px = (n: string, x: number, y: number, w: number, h: number, full = w, from = 0) => `<div class="px vs" style="background-size:${full}px ${h}px;background-position:${-from}px 0;left:${x}px;top:${y}px;width:${w}px;height:${h}px;background-image:url('${spr(n)}')"></div>`; // full, from — картинка шире показанного куска
let again = false, shop: Shop | null = null, id = 0, sent = 0, info: Info, S = 2, list: HTMLElement;

function open(e: number, i: Info) {
  if (!cont.hidden) return; again = false; id = e; sent = 0; info = i; mc.loadTips(); document.exitPointerLock?.();
  shop = new Shop(pinv, i.deals, { buy: k => { feat('villager_trade', { item: shop!.deals[k].out as It }); info.xp += shop!.deals[k].xp; sendTrade(id, { buy: k, n: ++sent }); }, say: ok => sendTrade(id, { say: ok }), drop: it => own.drop(it) });
  cbox.innerHTML = `<div class="cbg win" style="width:${W}px;height:${H}px;background-image:url('${G('container/villager')}');background-size:512px 256px"></div><div class="ct vt" style="left:53px;top:6px">${L('merchant.trades', 'Trades')}</div><div class="ct vt" id="vTitle" style="left:187px;top:6px"></div>`
    + `<div class="ct" style="left:107px;top:72px">${L('container.inventory', 'Inventory')}</div><div id="vXp"></div><div id="vOut" hidden>${px('out_of_stock', 182, 35, 28, 21)}</div><div id="vList"></div><div id="vBar"></div>`
    + slotHtml(0, 136, 37) + slotHtml(1, 162, 37) + slotHtml(2, 220, 37) + Array.from({ length: 36 }, (_, k) => slotHtml(3 + k, 108 + k % 9 * 18, k < 27 ? 84 + Math.floor(k / 9) * 18 : 142)).join('');
  list = cbox.querySelector('#vList')!; list.addEventListener('scroll', thumb); for (const n of ['pointerdown', 'pointerup'] as const) list.addEventListener(n, e => e.stopPropagation()); // не щелчок по окну
  cont.hidden = false; layout(); draw();
}
function close(tell = true) { if (!shop) return; if (tell) sendTrade(id, { close: true }); shop.close(); shop = null; hideTip(); drawSlots(cbox, null, S); cont.hidden = true; cbox.innerHTML = ''; toBar(); }
guest.close = () => close();
/** сделки от ядра: первая — открыть; свежее своих покупок — показать; нет — закрыть */
coreHooks.shop = (e, i) => {
  if (!i) { if (shop && e === id) close(false); return; } i = JSON.parse(JSON.stringify(i)) as Info; // в одном потоке ядро отдаёт свой объект
  if (!shop) { if (i.n === 0) open(e, i); } else if (e === id && i.n === sent) { info = i; shop.deals = i.deals; shop.update(); draw(); }
};
function layout() {
  S = Math.min((innerWidth - 12) / W, (innerHeight - 24) / H); S = cap(S);
  const dp = (v: number) => Math.round(v * devicePixelRatio) / devicePixelRatio + 'px'; Object.assign(cbox.style, { transform: `scale(${S})`, width: W + 'px', height: H + 'px', left: dp((innerWidth - W * S) / 2), top: dp((innerHeight - H * S) / 2) });
}
const good = (it: It, x: number, what: string, n = decor(it)) => `<div class="sl" data-g="${what}" style="left:${x}px;top:2px"><img class="ic" alt=""><b class="cnt">${n}</b></div>`;
function row(d: Deal, i: number) {
  const c = cost(d), up = c !== d.a.count;
  return `<button data-d="${i}" class="${i === shop!.pick ? 'on' : ''}">` + good(d.a, 5, 'a', countHtml(d.a.count, up)) + (up ? `<b class="cnt" style="left:19px;top:2px">${countHtml(c, true)}</b>${px('discount_strikethrough', 12, 14, 9, 2)}` : '') + (d.b ? good(d.b, 35, 'b') : '')
    + px(sold(d) ? 'trade_arrow_out_of_stock' : 'trade_arrow', 55, 5, 10, 9) + good(d.out, 68, 'out') + '</button>';
}
function draw() {
  if (!shop) return; const { deals, pick, now } = shop, { rank, xp, job } = info, top = list.scrollTop;
  cbox.style.setProperty('--vb', `url("${G('sprites/widget/button')}")`); cbox.style.setProperty('--vh', `url("${G('sprites/widget/button_highlighted')}")`);
  list.innerHTML = deals.map(row).join(''); list.scrollTop = top; deals.forEach((d, i) => { for (const el of list.children[i].querySelectorAll<HTMLElement>('[data-g]')) setIcon(el.firstChild, nameOf(d[el.dataset.g as 'a' | 'b' | 'out']!)); });
  const lone = job === 'wandering_trader'; // showProgressBar: у него ни уровня, ни опыта
  cbox.querySelector('#vTitle')!.textContent = lone ? L('entity.minecraft.wandering_trader', 'Wandering Trader') : L('merchant.title', '%s - %s').replace('%s', L('entity.minecraft.villager.' + job, job)).replace('%s', L('merchant.level.' + rank, String(rank)));
  const k = rank < 5 ? 102 / (RANKS[rank] - RANKS[rank - 1]) : 0, w = Math.min(Math.floor(k * (xp - RANKS[rank - 1])), 102), f = now ? Math.min(Math.floor(now.xp * k), 102 - w) : 0; // extractProgressBar: есть, прибавится
  cbox.querySelector('#vXp')!.innerHTML = rank < 5 && !lone ? px('experience_bar_background', 136, 16, 102, 5) + px('experience_bar_current', 136, 16, w, 5, 102) + (f > 0 ? px('experience_bar_result', 136 + w, 16, f, 5, 102, w) : '') : '';
  cbox.querySelector<HTMLElement>('#vOut')!.hidden = !deals[pick] || !sold(deals[pick]); thumb(); drawSlots(cbox, shop.menu, S);
}
/** ползунок списка: ход 113 */
function thumb() { const el = cbox.querySelector<HTMLElement>('#vBar'); if (!el) return; const max = list.scrollHeight - VIEW; el.innerHTML = px(max > 0 ? 'scroller' : 'scroller_disabled', 94, 18 + (max > 0 ? Math.round(list.scrollTop / max * 113) : 0), 6, 27); }
const drag = (e: PointerEvent) => { const r = cbox.getBoundingClientRect(), y = (e.clientY - r.top) / S - 18 - 13.5; list.scrollTop = y / 113 * (list.scrollHeight - VIEW); };
cont.addEventListener('pointerdown', e => { if (!shop) return; const r = cbox.getBoundingClientRect(), x = (e.clientX - r.left) / S, y = (e.clientY - r.top) / S; if (x < 93 || x > 103 || y < 18 || y > 158) return; // полоса ползунка — чуть шире, под палец
  e.stopPropagation(); e.stopImmediatePropagation(); cont.setPointerCapture(e.pointerId); drag(e); const up = () => { cont.removeEventListener('pointermove', drag); cont.removeEventListener('pointerup', up); cont.removeEventListener('pointercancel', up); }; cont.addEventListener('pointermove', drag); cont.addEventListener('pointerup', up); cont.addEventListener('pointercancel', up); }, { capture: true });

// ─── список: нажал — выбрал; навёл мышь или держишь палец — подсказка о предмете ───
let timer: ReturnType<typeof setTimeout> | undefined, told = false;
/** предмет под мышью; под пальцем — ближайший в строке: картинка мелкая */
const goodAt = (e: PointerEvent) => { const t = e.target as HTMLElement, el = t.closest<HTMLElement>('[data-g]'); if (el || e.pointerType === 'mouse') return el; const far = (q: HTMLElement) => { const r = q.getBoundingClientRect(); return Math.abs(r.left + r.width / 2 - e.clientX); }; return [...t.closest('[data-d]')?.querySelectorAll<HTMLElement>('[data-g]') ?? []].sort((a, b) => far(a) - far(b))[0] ?? null; };
const tip = (e: PointerEvent, x?: number, y?: number) => { const el = goodAt(e), b = el?.closest<HTMLElement>('[data-d]'), it = b && shop?.deals[+b.dataset.d!]?.[el!.dataset.g as 'a' | 'b' | 'out']; tipFor(it ? nameOf(it) : null, el, x, y, S, it as It); return !!it; };
const inList = (e: Event) => !!shop && !!(e.target as HTMLElement).closest?.('#vList');
cont.addEventListener('pointerdown', e => { if (!inList(e)) return; told = false; clearTimeout(timer); if (e.pointerType !== 'mouse') timer = setTimeout(() => { told = tip(e); if (told) navigator.vibrate?.(10); }, 350); }, { capture: true });
cont.addEventListener('touchmove', e => { if (told && inList(e) && e.cancelable) e.preventDefault(); }, { passive: false }); // подсказка открыта, палец дрогнул — список не листать
for (const n of ['pointerup', 'pointercancel'] as const) cont.addEventListener(n, () => { clearTimeout(timer); if (told) hideTip(); }, { capture: true });
const choose = (i: number) => { sound('ui.button.click', .25); shop!.choose(i); toBar(); draw(); };
cont.addEventListener('click', e => { const b = inList(e) && (e.target as HTMLElement).closest<HTMLElement>('[data-d]'); if (!b || told) return; again = true; choose(+b.dataset.d!); });
bindSlots(cont, { menu: () => shop?.menu ?? null, S: () => S, changed: () => { toBar(); draw(); }, close: () => close(), tip: (it, el, x, y) => tipFor(it && nameOf(it), el, x, y, S, it) });
cont.addEventListener('pointermove', e => { if (inList(e) && e.pointerType === 'mouse' && !shop!.menu.carried) tip(e, e.clientX, e.clientY - 8); }); // после bindSlots: он вне слотов подсказку прячет
addEventListener('keydown', e => { if (shop && again && /^(Space|Enter|NumpadEnter)$/.test(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); choose(shop.pick); } }, { capture: true }); // нажатая сделка в фокусе: пробел — ещё раз
addEventListener('keydown', e => { if (shop && (e.code === 'Escape' || e.code === 'KeyE')) { e.preventDefault(); e.stopImmediatePropagation(); close(); } }, { capture: true });
addEventListener('resize', () => { if (shop) { layout(); draw(); } });
