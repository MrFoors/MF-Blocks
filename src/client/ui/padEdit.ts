// Редактор кнопок телефона (просил пользователь 2027-01-02, по образцу MojoLauncher): кнопки — настоящие, поверх затемнения. Ведёшь — двигаешь, коснулся — настраиваешь; у джойстика видно область касания и её углы
import { gfx, saveGfx } from '../../render/gfx.ts';
import { GROUPS, shortKey } from '../keys.ts';
import { BUILT, EXTRA, applyPad, label, side, stickZone, type Btn, type Pad, type Zone } from '../pad.ts';
import { $, t } from '../text.ts';
import { N, esc, fit, skinVars } from './options.ts';
import { cap, hudBar, most } from './scale.ts';
import { closeKeys, many2, openKeys, uses } from './keyPick.ts';

const el = document.createElement('div'); el.id = 'padE'; el.hidden = true; document.body.append(el);
let all: { l: Pad, p: Pad } = { l: {}, p: {} }, sel = '', list = false, done: (() => void) | null = null, wasHidden = true, drag: { id: string, on: string, x: number, y: number, cx: number, cy: number, z: Zone, moved: boolean } | null = null;
const pad = () => all[side()], at = (id: string) => BUILT.includes(id) ? $(id) : $('walkUI').querySelector<HTMLElement>(`.pb[data-pb="${id}"]`)!, B = (id: string): Btn => pad()[id] ??= {};
const NAME: Record<string, () => string> = { stick: () => t('pdStick'), jumpB: () => N('key.jump', 'Jump'), sneakB: () => N('key.sneak', 'Sneak'), lmbB: () => N('key.attack', 'Attack/Destroy'), rmbB: () => N('key.use', 'Use Item/Place Block') };
const actName = (id: string): string => id[0] === '=' ? `${shortKey(id.slice(1))} (${uses(id.slice(1)).join(', ') || t('kpFree')})` : id === 'pause' ? N('menu.game', 'Game Menu') : id === 'f3' ? N('key.debug.overlay', 'F3') : N('key.' + id, id);
const btn = (a: string, text: string, off = false, on = false) => `<button class="mcB${on ? ' sel' : ''}" ${off ? 'disabled' : `data-e="${a}"`}><span>${esc(text)}</span></button>`;

export function openPad(close: () => void) {
  if (done) return; done = close; all = structuredClone({ l: {}, p: {}, ...gfx.pad }); sel = ''; list = false; const ui = $('walkUI'); wasHidden = ui.hidden; ui.hidden = false; $('stick').hidden = false; $('stick').classList.add('home'); document.body.classList.add('padEdit'); el.hidden = false; draw();
}
/** закрыть без записи: «Отмена», «Назад», Esc */
export function closePad() { if (!done) return; done = null; drag = null; closeKeys(); el.hidden = true; document.body.classList.remove('padEdit'); $('walkUI').hidden = wasHidden; applyPad(); }
const leave = () => { const f = done; closePad(); f?.(); };
/** лишнего не храним: пустая запись — кнопка на обычном месте */
const tidy = (p: Pad) => Object.fromEntries(Object.entries(p).filter(([, b]) => Object.keys(b).length));

function draw() {
  applyPad(pad(), true); skinVars(el); const D = devicePixelRatio || 1, S = Math.max(1, Math.floor(Math.min(cap(most()), innerWidth / 216, innerHeight / 170) * D)) / D; el.style.setProperty('--s', String(S));
  const b = sel ? pad()[sel] ?? {} : null, step = (k: string, name: string, v: number) => `<div class="st">${btn(k + '-', '−')}<span>${esc(name)}: ${Math.round(v * 100)}%</span>${btn(k + '+', '+')}</div>`, was = el.querySelector('.ls')?.scrollTop ?? 0;
  let body: string; if (!b) body = `<p>${esc(t('pdHint'))}</p>`;
  else if (list) body = `<div class="ls">` + [...GROUPS.map(([g, l]) => [N('key.category.minecraft.' + g, g), l.filter(a => a[1]).map(a => a[0])] as [string, string[]]), ['', Object.keys(EXTRA)] as [string, string[]]].filter(([, l]) => l.length).map(([g, l]) => `<h2>${esc(g)}</h2>` + l.map(id => btn('k:' + id, actName(id), false, !!b.keys?.includes(id))).join('')).join('') + '</div>' + btn('back', N('gui.done', 'Done'));
  else body = `<h1>${esc(NAME[sel]?.() ?? (many2((b.keys ?? []).filter(k => k[0] === '=').map(k => k.slice(1))) || b.keys?.map(actName).join(' + ') || t('pdBtn')))}</h1>` + step('k', t('pdSize'), b.k ?? 1) + step('o', t('pdSee'), b.o ?? 1)
    + (b.keys ? `<div class="two">${btn('list', t('pdDo'))}${btn('key', t('pdKey'))}</div>` + `<input class="mcIn" type="search" maxlength="12" value="${esc(b.name ?? '')}" placeholder="${esc(t('pdName'))}" aria-label="${esc(t('pdName'))}">` + btn('stick', `${t('pdHold')}: ${b.stick ? N('options.key.toggle', 'Toggle') : N('options.key.hold', 'Hold')}`) + btn('del', t('pdDel')) : btn('hide', t(b.hide ? 'pdShow' : 'pdHide'), false));
  const g = hudBar(), where = !sel ? '' : (b!.x ?? (r => (r.left + r.width / 2) / innerWidth)(at(sel).getBoundingClientRect())) < .5 && innerWidth > innerHeight ? ' rt' : innerWidth > innerHeight ? ' lt' : ''; // панель — напротив выбранного, чтобы его не закрыть
  el.innerHTML = `<div class="hb" style="width:${182 * g}px;height:${22 * g}px">${esc(t('pdBar'))}</div><div class="zn" hidden>${['00', '10', '01', '11'].map(c => `<i data-c="${c}"></i>`).join('')}<b>${esc(t('pdZone'))}</b></div><div class="so" hidden></div><div class="gx" hidden></div><div class="gy" hidden></div>
    <div class="bar">${btn('add', t('pdAdd'))}${btn('reset', N('controls.reset', 'Reset'), !Object.keys(tidy(pad())).length)}${btn('no', N('gui.cancel', 'Cancel'))}${btn('ok', N('gui.done', 'Done'))}</div><div class="pn${list ? ' li' : ''}${where}">${body}</div>`;
  marks(); fit(el); const l = el.querySelector('.ls'); if (l) l.scrollTop = was;
}
/** рамка выбранного и область джойстика */
function marks() {
  const so = el.querySelector<HTMLElement>('.so')!, zn = el.querySelector<HTMLElement>('.zn')!; so.hidden = !sel; zn.hidden = sel !== 'stick'; if (!sel) return;
  const r = at(sel).getBoundingClientRect(); so.style.cssText = `left:${r.left - 4}px;top:${r.top - 4}px;width:${r.width + 8}px;height:${r.height + 8}px`;
  const z = sel === 'stick' ? stickZone({ stick: { ...pad().stick, hide: false } }) : null; if (z) zn.style.cssText = `left:${z.x0}px;top:${z.y0}px;width:${z.x1 - z.x0}px;height:${z.y1 - z.y0}px`;
}
/** кто под пальцем: угол области, кнопка (ближняя серединой), сама область */
function hit(x: number, y: number): [string, string] | null {
  if (sel === 'stick') for (const i of el.querySelectorAll<HTMLElement>('.zn i')) { const r = i.getBoundingClientRect(); if (Math.hypot(x - r.left - r.width / 2, y - r.top - r.height / 2) < 26) return ['stick', i.dataset.c!]; }
  let best = '', far = 1e9; for (const id of [...Object.keys(pad()).filter(id => pad()[id].keys), ...BUILT]) { const r = at(id).getBoundingClientRect(), d = Math.hypot(x - r.left - r.width / 2, y - r.top - r.height / 2); if (x >= r.left - 6 && x <= r.right + 6 && y >= r.top - 6 && y <= r.bottom + 6 && d < far) { best = id; far = d; } }
  if (best) return [best, 'b']; if (sel === 'stick') { const r = el.querySelector('.zn')!.getBoundingClientRect(); if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return ['stick', 'z']; } return null;
}
const cut = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b), r4 = (v: number) => Math.round(v * 1e4) / 1e4;
/** середины других кнопок и экрана рядом — прилипает, видна линия */
function snap(v: number, ax: 'x' | 'y', id: string) {
  const g = el.querySelector<HTMLElement>('.g' + ax)!, of = (r: DOMRect) => ax === 'x' ? r.left + r.width / 2 : r.top + r.height / 2; let to = v, d = 7;
  for (const c of [ax === 'x' ? innerWidth / 2 : innerHeight / 2, ...[...BUILT, ...Object.keys(pad()).filter(k => pad()[k].keys)].filter(k => k !== id).map(k => of(at(k).getBoundingClientRect()))]) if (Math.abs(c - v) < d) { to = c; d = Math.abs(c - v); }
  g.hidden = to === v && d === 7; g.style[ax === 'x' ? 'left' : 'top'] = to + 'px'; return to;
}
el.addEventListener('pointerdown', e => {
  if (drag || (e.target as HTMLElement).closest('.bar,.pn')) return; e.preventDefault(); (document.activeElement as HTMLElement)?.blur?.(); const h = hit(e.clientX, e.clientY); if (!h) { if (sel) { sel = ''; list = false; draw(); } return; }
  const [id, on] = h; if (sel !== id) { sel = id; list = false; draw(); } const r = at(id).getBoundingClientRect(), z = stickZone({ stick: { ...pad().stick, hide: false } })!; el.setPointerCapture(e.pointerId);
  drag = { id, on, x: e.clientX, y: e.clientY, cx: r.left + r.width / 2, cy: r.top + r.height / 2, z: [z.x0, z.y0, z.x1, z.y1], moved: false };
});
el.addEventListener('pointermove', e => {
  if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y, W = innerWidth, H = innerHeight; if (!drag.moved && Math.hypot(dx, dy) < 6) return; drag.moved = true; el.classList.add('mv'); const b = B(drag.id);
  if (drag.on === 'b') { const r = at(drag.id).getBoundingClientRect(), x = cut(snap(drag.cx + dx, 'x', drag.id), r.width / 2, W - r.width / 2), y = cut(snap(drag.cy + dy, 'y', drag.id), r.height / 2, H - r.height / 2); b.x = r4(x / W); b.y = r4(y / H); applyPad(pad(), true); }
  else { let [x0, y0, x1, y1] = drag.z; const m = 70; if (drag.on === 'z') { const mx = cut(dx, -x0, W - x1), my = cut(dy, -y0, H - y1); x0 += mx; x1 += mx; y0 += my; y1 += my; } else { if (drag.on[0] === '0') x0 = cut(x0 + dx, 0, x1 - m); else x1 = cut(x1 + dx, x0 + m, W); if (drag.on[1] === '0') y0 = cut(y0 + dy, 0, y1 - m); else y1 = cut(y1 + dy, y0 + m, H); } b.zone = [x0 / W, y0 / H, x1 / W, y1 / H].map(r4) as Zone; }
  marks();
});
for (const n of ['pointerup', 'pointercancel'] as const) el.addEventListener(n, () => { if (!drag) return; const m = drag.moved; drag = null; el.classList.remove('mv'); if (m) draw(); });
/** добавить или снять; до четырёх, как в MojoLauncher */ const flip = (b: Btn, id: string) => { const k = b.keys!; b.keys = k.includes(id) ? k.filter(x => x !== id) : [...k, id].slice(-4); };
/** клавиши кнопки: что они делают — решает «Назначение клавиш» */ const keys = () => { const b = B(sel); openKeys(t('pdKeyT'), () => b.keys!.filter(k => k[0] === '=').map(k => k.slice(1)), c => flip(b, '=' + c), true, () => { if (done) draw(); }); };
el.addEventListener('click', e => {
  const a = (e.target as HTMLElement).closest<HTMLElement>('[data-e]')?.dataset.e; if (!a) return; const b = sel ? B(sel) : null;
  if (a === 'no') return leave(); if (a === 'ok') { gfx.pad = { l: tidy(all.l), p: tidy(all.p) }; saveGfx(); return leave(); }
  if (a === 'add') { let n = 1; while (pad()['b' + n]) n++; sel = 'b' + n; pad()[sel] = { x: .5, y: .72, keys: [] }; draw(); return keys(); }
  else if (a === 'reset') { if (!confirm(t('pdReset'))) return; all[side()] = {}; sel = ''; list = false; }
  else if (a === 'list') list = true; else if (a === 'key') return keys(); else if (a === 'back') list = false; else if (!b) return;
  else if (a === 'del') { delete pad()[sel]; sel = ''; } else if (a === 'hide') { if (b.hide) delete b.hide; else b.hide = true; } else if (a === 'stick') { if (b.stick) delete b.stick; else b.stick = true; }
  else if (a.startsWith('k:')) { flip(b, a.slice(2)); }
  else if (a[0] === 'k') { const v = r4(cut((b.k ?? 1) + (a[1] === '+' ? .1 : -.1), .5, 2.5)); if (v === 1) delete b.k; else b.k = v; } else if (a[0] === 'o') { const v = r4(cut((b.o ?? 1) + (a[1] === '+' ? .1 : -.1), .1, 1)); if (v === 1) delete b.o; else b.o = v; }
  draw();
});
el.addEventListener('input', e => { const b = pad()[sel], v = (e.target as HTMLInputElement).value.trim(); if (!b) return; if (v) b.name = v; else delete b.name; applyPad(pad(), true); });
addEventListener('keydown', e => { if (!done || !$('keyW').hidden) return; e.stopImmediatePropagation(); if (e.key === 'Escape') leave(); else if (e.key === 'Enter') (document.activeElement as HTMLElement)?.blur?.(); }, true);
el.addEventListener('contextmenu', e => e.preventDefault()); let was = side(); addEventListener('resize', () => { if (!done) return; if (was !== side()) { sel = ''; list = false; } was = side(); if (document.activeElement?.tagName !== 'INPUT') draw(); }); // клавиатура телефона тоже меняет высоту — её не слушаем
