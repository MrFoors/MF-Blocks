// «Выбор мира», «Создать новый мир», «Настройка мира» и вопрос перед удалением — экраны главного меню, как в Minecraft (SelectWorldScreen, CreateWorldScreen, EditWorldScreen, 26.3). Чего у нас нет — серым.
// Миры открываются перезагрузкой на свой адрес (worlds.ts), здесь — только список
import { cap, most } from './scale.ts';
import * as mc from '../../core/assets/mc.ts';
import { soloKey, soloList, st } from '../state.ts';
import { T, t } from '../text.ts';
import { gfx } from '../../render/gfx.ts';
import { CAN, TYPES, type Flat, type WorldOpts } from '../../core/world/opts.ts';
import { CLASSIC, PRESETS, flatOf, flatText } from '../../core/world/flat.ts';
import { climateTable } from '../../core/worldgen/climateTable.ts';
import { HELL } from '../../core/worldgen/dims.ts';
import { END } from '../../core/worldgen/end.ts';
import { GAME_RULES, LIVE, changed, parseRule, ruleOf, type RuleSet } from '../../core/world/rules.ts';
import { dropWorld, makeWorld, renameWorld } from '../worlds.ts';
import { RULE_NAMES } from '../ruleNames.ts';
import { G } from './dark.ts';
import { frame } from './grid.ts';
import { N, esc, fit, skinVars } from './options.ts';

export type Saves = { /** ['worlds'], ['worlds','create'], ['create'], ['worlds','edit'], ['worlds','delete'], ['create','rules'] */ path(): string[], go(p: string): void, back(): void, open(id: string): void };
export const savesEl = document.createElement('div'); savesEl.id = 'sv'; savesEl.hidden = true; const el = savesEl;
let H: Saves, sel = '', find = '', tab = 0, fresh = true, two = true;
/** следующее «Создать» — с чистого листа */ export const blank = () => { fresh = true; };
/** что набрано на экране создания (WorldCreationUiState): режим hardcore — выживание на сложной, без команд; команды не трогали (null) — разрешены только в творческом */
type Form = { name: string, mode: string, diff: number, seed: string, cmds: boolean | null, rules: RuleSet, opts: WorldOpts };
const empty = (name = ''): Form => ({ name, mode: 'survival', diff: 2, seed: '', cmds: null, rules: {}, opts: {} });
let form = empty(), draft: RuleSet = {}, rq = '';
/** «Настроить»: суперплоский — что правим, какой слой выбран, какая заготовка и строка; один биом — какой и что ищут */ let flat: Flat = CLASSIC, lay = -1, base: Flat = CLASSIC, chosen = -1, share = '', bio = 'plains', bq = '';
const hard = () => form.mode === 'hardcore', cheats = () => !hard() && (form.cmds ?? form.mode === 'creative');
const now = () => soloList().find(w => w.id === sel);

const btn = (at: string, text: string, w = '', off = false) => `<button class="mcB" ${off ? 'disabled' : at}${w ? ` style="grid-column:span ${w}"` : ''}><span>${esc(text)}</span></button>`;
const field = (id: string, v: string, hint = '', label = '') => `<input class="mcIn" type="search" id="${id}" value="${esc(v)}" placeholder="${esc(hint)}" aria-label="${esc(label || hint)}" maxlength="${id === 'svName' ? 64 : id === 'svShare' ? 1230 : 128}" autocomplete="off" autocapitalize="sentences" spellcheck="false" enterkeyhint="${id === 'svFind' ? 'search' : 'done'}">`; // search — без полоски «пароли, карты» над клавиатурой (style.css)
const modeName = (m?: string) => N('selectWorld.gameMode.' + (m || gfx.mode), T[st.lang][(m || gfx.mode) === 'survival' ? 'gmS' : (m || gfx.mode) === 'hardcore' ? 'hardcore' : 'gmC'] ?? 'Hardcore');
const diffName = (d: number) => N('options.difficulty.' + ['peaceful', 'easy', 'normal', 'hard'][d], t('dif' + d));
const icon = (id: string) => { try { return localStorage.getItem(soloKey('mfb-icon', id)); } catch { return null; } };

// ─── СПИСОК ──────────────────────────────────────────────────────────────
function rows() {
  const q = find.trim().toLowerCase(), l = soloList().sort((a, b) => b.t - a.t), hit = l.filter(w => !q || w.name.toLowerCase().includes(q) || w.seed.includes(q)); if (!hit.some(w => w.id === sel)) sel = '';
  return hit.map(w => `<div class="wr${w.id === sel ? ' sel' : ''}" role="button" tabindex="0" data-w="${esc(w.id)}"><div class="wi" style="background-image:url(${icon(w.id) || mc.texUrl('misc/unknown_server')})"><i></i></div>
    <div><p>${esc(w.name)}</p><p>${new Date(w.t).toLocaleString(st.lang, { dateStyle: 'short', timeStyle: 'short' })}${w.size ? ` · ${w.size}×${w.size}` : ''}</p><p>${w.hard ? `<span style="color:#f55">${esc(N('gameMode.hardcore', 'Hardcore'))}</span>` : esc(modeName(w.mode))}, ${esc(t('svSeed'))}: ${esc(w.seed)}</p></div></div>`).join('') || `<p style="text-align:center;margin:12px 0">${esc(t(l.length ? 'svSearch' : 'svNone'))}</p>`;
}
const foot = () => btn('data-a="play"', N('selectWorld.select', t('soloGo')), two ? '2' : '4', !sel) + btn('data-a="create"', N('selectWorld.create', t('soloGo')), two ? '2' : '4') + (['edit', 'delete', 'recreate'] as const).map((k, i) => btn(`data-a="${k}"`, N('selectWorld.' + k, ['✎', '✕', '↻'][i]), two ? '' : '2', !sel)).join('') + btn('data-a="back"', N('gui.back', t('back')), two ? '' : '2');
function pick(id: string) { sel = id; for (const r of el.querySelectorAll<HTMLElement>('.wr')) r.classList.toggle('sel', r.dataset.w === id); el.querySelector('.ft')!.innerHTML = foot(); fit(el); }

// ─── ЭКРАНЫ ──────────────────────────────────────────────────────────────
const TABS = [['createWorld.tab.game.title', 'Game'], ['createWorld.tab.world.title', 'World'], ['createWorld.tab.more.title', 'More']];
/** «Создать новый мир» — точь-в-точь CreateWorldScreen: те же ряды, ширины и подсказки. Чего наша генерация не умеет (CAN) — серым */
function create() {
  const on = N('options.on', t('on')), off = N('options.off', t('off')), onoff = (v: boolean) => v ? on : off, tip = (s: string) => s ? ` data-tip="${esc(s)}"` : '';
  const { type = 'normal', structures = true, bonus = false } = form.opts, flip = (k: 'structures' | 'bonus', name: string, d: string, v: boolean, info = '') => `<div class="sw"><span>${esc(N(name, d))}</span>${btn(`data-a="${k}"${tip(info)}`, onoff(v), '', !CAN.has(`${k}:${!v}`) || k === 'bonus' && hard())}</div>`;
  const label = (s: string, f: string) => `<label>${esc(s)}${f}</label>`, name = N('selectWorld.enterName', 'World Name'), seed = N('selectWorld.enterSeed', t('svSeed'));
  return tab === 0 ? `<div class="nm">${label(name, field('svName', form.name, '', name))}</div>` + btn('data-a="mode"' + tip(N(`selectWorld.gameMode.${form.mode}.info`, '')), `${N('selectWorld.gameMode', t('sMode'))}: ${modeName(form.mode)}`)
      + btn('data-a="diff"' + tip(N('options.difficulty.' + ['peaceful', 'easy', 'normal', 'hard'][form.diff] + '.info', '')), `${N('options.difficulty', t('sDiff'))}: ${diffName(hard() ? 3 : form.diff)}`, '', hard()) + btn('data-a="cmds"' + tip(N('selectWorld.allowCommands.info', '')), `${N('selectWorld.allowCommands', 'Allow Commands')}: ${onoff(cheats())}`, '', hard())
    : tab === 1 ? `<div class="ty">${btn('data-a="type"', `${N('selectWorld.mapType', t('svType'))}: ${N(`generator.minecraft.${type === 'single_biome' ? type + '_surface' : type}`, type)}`, '', kinds().length < 2)}${btn('data-a="customize"', N('selectWorld.customizeType', 'Customize'), '', type !== 'flat' && type !== 'single_biome')}</div>`
      + `<div class="nm">${label(seed, field('svSeed', form.seed, N('selectWorld.seedInfo', ''), seed))}</div><div class="sws">${flip('structures', 'selectWorld.mapFeatures', 'Generate Structures', structures, N('selectWorld.mapFeatures.info', ''))}${flip('bonus', 'selectWorld.bonusItems', 'Bonus Chest', bonus)}</div>`
    : btn('data-a="rules"', N('selectWorld.gameRules', 'Game Rules')) + ['experiments', 'dataPacks'].map(k => btn('', N('selectWorld.' + k, k), '', true)).join('');
}
/** типы мира, которые умеем */ const kinds = () => TYPES.filter(k => CAN.has('type:' + k));
/** подсказка у кнопки — у мыши, под кнопкой или над ней (MenuTooltipPositioner); на телефоне — после нажатия, у самой кнопки */
let tipT = 0;
function tipAt(b: HTMLElement | null, mx = 0, my = 0) {
  const e = el.querySelector<HTMLElement>('.tip'); if (!e) return; clearTimeout(tipT); e.hidden = !b; if (!b) return; e.textContent = b.dataset.tip!;
  const op = e.parentElement!, S = parseFloat(el.style.getPropertyValue('--s')), o = op.getBoundingClientRect(), r = b.getBoundingClientRect(), top = (r.top - o.top) / S, h = r.height / S, w = e.offsetWidth - 8, H = e.offsetHeight - 8, x = (mx - o.left) / S, y = (my - o.top) / S + 3;
  const off = (at: number, edge: number) => { const d = Math.min(Math.abs(at - edge), h) / h; return Math.round(h - 3 + (8 - h) * d); }, left = x + 12 + w > op.clientWidth - 5 ? Math.max(x - 12 - w, 9) : x + 12;
  const down = top + h + 3 + off(0, 0) + H + 6 <= op.clientHeight - 5; e.style.left = left - 4 + 'px'; e.style.top = (down ? y + off(y, top) : Math.max(5, y - (H + 6 + off(y, top + h)))) - 4 + 'px';
}
/** правила игры по разделам (WorldCreationGameRulesScreen): да/нет — кнопка, число — поле; чего ядро не умеет — серым */
function rulesHTML() {
  const q = rq.trim().toLowerCase(), name = (id: string) => N('gamerule.minecraft.' + id, RULE_NAMES[st.lang]?.[id] ?? (s => s[0].toUpperCase() + s.slice(1))(id.replace(/_/g, ' '))), cats = [...new Set(GAME_RULES.map(r => r[1]))].map(c => [N('gamerule.category.' + c, c), c]).sort((a, b) => a[0].localeCompare(b[0]));
  return cats.map(([title, c]) => { const l = GAME_RULES.filter(r => r[1] === c && (!q || name(r[0]).toLowerCase().includes(q) || r[0].includes(q))).sort((a, b) => +LIVE.has(b[0]) - +LIVE.has(a[0])); /* живые — выше */ if (!l.length) return '';
    return `<h2>${esc(title)}</h2>` + l.map(([id, , def]) => { const v = ruleOf(draft, id), live = LIVE.has(id); return `<div class="rr${live ? '' : ' off'}" title="${esc(`/gamerule ${id}. ` + N(`gamerule.minecraft.${id}.description`, ''))}"><span>${esc(name(id))}</span>${typeof def === 'boolean' ? btn(`data-rule="${id}"`, v ? N('options.on', t('on')) : N('options.off', t('off')), '', !live)
      : `<input class="mcIn" type="search" inputmode="numeric" data-num="${id}" value="${v}" aria-label="${esc(name(id))}" autocomplete="off" enterkeyhint="done"${live ? '' : ' disabled'}>`}</div>`; }).join(''); }).join('') || `<p>${esc(t('svSearch'))}</p>`;
}
// ─── «НАСТРОИТЬ» ───
const pics = new Map<string, string>();
/** значок предмета в рамке слота; рисуется после списка */
const slot = (n: string) => `<div class="fi"><img data-pic="${n}" ${pics.has(n) ? `src="${pics.get(n)}"` : 'hidden'} alt=""></div>`;
const showPics = () => { for (const i of el.querySelectorAll<HTMLImageElement>('[data-pic][hidden]')) void import('../../render/iconDraw.ts').then(m => m.icon(i.dataset.pic)).then((u: string) => { if (u) { pics.set(i.dataset.pic!, u); i.src = u; i.hidden = false; } }, () => { }); };
const named = (n: string) => n === 'air' ? N('block.minecraft.air', 'Air') : N('block.minecraft.' + n, N('item.minecraft.' + n, n)), itemOf = (n: string) => /^(water|lava)$/.test(n) ? n + '_bucket' : n;
/** слои суперплоского (CreateFlatWorldScreen) — сверху вниз */
function flatHTML() {
  const l = flat.layers, label = (i: number, k: number) => N('createWorld.customize.flat.layer' + (i === l.length - 1 ? '.top' : i === 0 ? '.bottom' : ''), '%s').replace('%s', String(k));
  return `<div class="fr fh"><u>${esc(N('createWorld.customize.flat.tile', 'Layer Material'))}</u><u>${esc(N('createWorld.customize.flat.height', 'Height'))}</u></div>` + l.map(([n, k], i) => `<div class="fr${i === lay ? ' sel' : ''}" role="button" tabindex="0" data-lay="${i}">${n === 'air' ? '<div class="fi"></div>' : slot(itemOf(n))}<span>${esc(named(n))}</span><span>${esc(label(i, k))}</span></div>`).reverse().join('');
}
const presetsHTML = () => PRESETS.map(([n, pic], i) => `<div class="fr${i === chosen ? ' sel' : ''}" role="button" tabindex="0" data-preset="${i}">${slot(pic)}<span>${esc(N('flat_world_preset.minecraft.' + n, n.replace(/_/g, ' ')))}</span></div>`).join('');
/** все биомы игры: «один биом» бывает и из Незера */ const biomes = () => [...new Set([...climateTable().biomes, ...HELL, ...END, 'the_void'])], biomeName = (b: string) => N('biome.minecraft.' + b, 'minecraft:' + b);
function biomesHTML() { const q = bq.trim().toLowerCase(); return biomes().map(b => [biomeName(b), b]).sort((a, b) => a[0].localeCompare(b[0], st.lang)).filter(([n]) => !q || n.toLowerCase().includes(q)).map(([n, b]) => `<div class="fr bi${b === bio ? ' sel' : ''}" role="button" tabindex="0" data-bio="${b}"><span>${esc(n)}</span></div>`).join(''); }
const pageOf = () => H.path().at(-1) ?? 'worlds';
export function drawSaves(host: Saves) {
  H = host; el.hidden = false; let p = pageOf(); if ((p === 'edit' || p === 'delete') && !now()) p = 'worlds'; // страницу обновили — кого меняли, уже не знаем
  if (p === 'create') { if (fresh) { const n = N('selectWorld.newWorld', 'New World'), used = new Set(soloList().map(w => w.name)); let i = 1; while (used.has(i > 1 ? `${n} (${i})` : n)) i++; form = empty(i > 1 ? `${n} (${i})` : n); tab = 0; } fresh = false; } else if (p === 'worlds') fresh = true;
  two = innerWidth > innerHeight; const w = two ? 308 : 200, W = `width:${w}px`, top = el.querySelector('.ls')?.scrollTop ?? 0, same = el.dataset.p === p + tab; el.dataset.p = p + tab;
  const cols = (n: number) => `grid-template-columns:repeat(${n},${(w - 8 * (n - 1)) / n}px)`, name = now()?.name ?? '', pack = (hd: string, body: string, ft: string, n: number) => `<div class="hd">${hd}</div><div class="ls">${body}</div><div class="ft" style="${cols(n)}">${ft}</div>`, h = (k: string, d: string) => `<h1>${esc(N(k, d))}</h1>`;
  skinVars(el); el.style.setProperty('--slot', `url("${G('sprites/container/slot')}")`); for (const [v, n] of [['jo', 'join'], ['jo_h', 'join_highlighted']]) el.style.setProperty('--' + v, `url("${G('sprites/world_list/' + n)}")`); for (const [v, n] of [['tb', 'tab'], ['tb_s', 'tab_selected'], ['tb_h', 'tab_highlighted'], ['tb_sh', 'tab_selected_highlighted']]) el.style.setProperty('--' + v, `url("${G('sprites/widget/' + n)}")`);
  el.innerHTML = '<div class="op">' + (p === 'worlds' ? pack(h('selectWorld.title', t('tiOne')) + field('svFind', find, N('gui.selectWorld.search', '…')), `<div class="wl" style="width:${two ? 270 : 204}px">${rows()}</div>`, foot(), 4)
    : p === 'create' ? pack(`<div class="tabs">${TABS.map(([k, d], i) => `<button class="tab${i === tab ? ' sel' : ''}" data-tab="${i}"><span>${esc(N(k, d))}</span></button>`).join('')}</div>`, `<div class="mk${two ? ' two' : ''}">${create()}</div>`, btn('data-a="make"', N('selectWorld.create', t('soloGo'))) + btn('data-a="back"', N('gui.cancel', t('back'))), two ? 2 : 1)
    : p === 'rules' ? pack(h('editGamerule.title', 'Game Rules') + field('svRule', rq, N('gui.selectWorld.search', '…')), `<div class="rules" style="width:${two ? 260 : 204}px">${rulesHTML()}</div>`, btn('data-a="keep"', N('gui.done', 'OK')) + btn('data-a="back"', N('gui.cancel', t('back'))), 2)
    : p === 'flat' ? pack(h('createWorld.customize.flat.title', 'Superflat Customization'), `<div class="fl" style="width:${two ? 220 : 204}px">${flatHTML()}</div>`, btn('data-a="unlay"', N('createWorld.customize.flat.removeLayer', 'Remove Layer'), '', lay < 0) + btn('data-a="presets"', N('createWorld.customize.presets', 'Presets')) + btn('data-a="flatOk"', N('gui.done', 'OK')) + btn('data-a="back"', N('gui.cancel', t('back'))), 2)
    : p === 'presets' ? pack(h('createWorld.customize.presets.title', 'Select a Preset') + `<label class="sh">${esc(N('createWorld.customize.presets.share', 'Want to share your preset with someone? Use the box below!'))}${field('svShare', share)}</label>`, `<div class="fl" style="width:${two ? 220 : 204}px"><p class="sh">${esc(N('createWorld.customize.presets.list', "Alternatively, here's some we made earlier!"))}</p>${presetsHTML()}</div>`, btn('data-a="usePreset"', N('createWorld.customize.presets.select', 'Use Preset'), '', share.length < 2) + btn('data-a="back"', N('gui.cancel', t('back'))), 2)
    : p === 'buffet' ? pack(h('createWorld.customize.buffet.title', 'Buffet World Customization') + field('svBio', bq, N('createWorld.customize.buffet.search', N('gui.selectWorld.search', '…'))), `<div class="fl" style="width:${two ? 220 : 204}px">${biomesHTML()}</div>`, btn('data-a="bioOk"', N('gui.done', 'OK')) + btn('data-a="back"', N('gui.cancel', t('back'))), 2)
    : p === 'edit' ? pack(h('selectWorld.edit.title', 'Edit World'), `<div class="form" style="width:200px"><label>${esc(N('selectWorld.enterName', 'Name'))}${field('svName', form.name, '', N('selectWorld.enterName', 'Name'))}</label>${btn('data-a="icon"', N('selectWorld.edit.resetIcon', 'Reset Icon'), '', !icon(sel))}${['openFolder', 'backup', 'backupFolder', 'optimize'].map(k => btn('', N('selectWorld.edit.' + k, k), '', true)).join('')}</div>`, btn('data-a="save"', N('selectWorld.edit.save', 'Save')) + btn('data-a="back"', N('gui.cancel', t('back'))), 2)
    : pack('', `<div class="form mid" style="${W}"><p>${esc(N('selectWorld.deleteQuestion', '?'))}</p><p>${esc(N('selectWorld.deleteWarning', '%s').replace('%s', name))}</p></div>`, btn('data-a="drop"', N('selectWorld.deleteButton', '✕')) + btn('data-a="back"', N('gui.cancel', t('back'))), 2)) + '<div class="tip" hidden></div></div>'; el.classList.toggle('make', p === 'create');
  size(); if (same) el.querySelector('.ls')!.scrollTop = top; else { const r = el.querySelector<HTMLElement>('.fr.sel'), b = el.querySelector<HTMLElement>('.ls')!; if (r) b.scrollTop = r.offsetTop - b.clientHeight / 2; } fit(el); showPics();
}
/** масштаб и размер — отдельно от рисования: клавиатура телефона меняет размер окна, а поле, в котором печатают, трогать нельзя */
function size() {
  const op = el.querySelector<HTMLElement>('.op')!, D = devicePixelRatio || 1, typing = (document.activeElement as HTMLElement)?.matches?.('#sv input'), S = typing && el.style.getPropertyValue('--s') ? +el.style.getPropertyValue('--s') : Math.max(1, Math.floor(Math.min(cap(most()), innerWidth / (two ? 330 : 212), innerHeight / 180) * D)) / D;
  el.style.setProperty('--s', String(S)); const F = frame(S); op.style.left = F.x + 'px'; op.style.width = F.W + 'px'; op.style.height = F.H + 'px'; op.style.paddingTop = `calc(env(safe-area-inset-top) / ${S})`; op.style.paddingBottom = `calc(env(safe-area-inset-bottom) / ${S})`; op.style.boxSizing = 'border-box';
  const all = Math.min(400, F.W) - 28, even = (v: number) => Math.ceil(v / 2) * 2; op.style.setProperty('--tw', even(Math.floor(all / 3)) + 'px'); op.style.setProperty('--tx', even(Math.floor((F.W - all) / 2)) + 'px'); // ширина вкладок — MenuTabBar.arrangeElements
}
addEventListener('resize', () => { if (el.hidden || !H) return; if ((document.activeElement as HTMLElement)?.matches?.('#sv input') || innerWidth > innerHeight === two) size(); else drawSaves(H); });

// ─── НАЖАТИЯ ─────────────────────────────────────────────────────────────
const DO: Record<string, () => void> = {
  back: () => H.back(), play: () => sel && H.open(sel), create: () => { fresh = true; H.go('create'); }, delete: () => H.go('delete'),
  edit: () => { form.name = now()!.name; H.go('edit'); }, recreate: () => { const w = now()!; form = { name: w.name, mode: w.hard ? 'hardcore' : w.mode || gfx.mode, diff: w.diff ?? gfx.diff, seed: w.seed, cmds: w.cmds !== false, rules: { ...w.rules }, opts: { ...w.opts } }; tab = 0; fresh = false; H.go('create'); },
  mode: () => { const l = ['survival', 'hardcore', 'creative']; form.mode = l[(l.indexOf(form.mode) + 1) % 3]; drawSaves(H); }, diff: () => { form.diff = (form.diff + 1) % 4; drawSaves(H); }, cmds: () => { form.cmds = !cheats(); drawSaves(H); },
  type: () => { const l = kinds(); form.opts.type = l[(l.indexOf(form.opts.type ?? 'normal') + 1) % l.length]; drawSaves(H); },
  structures: () => { form.opts.structures = form.opts.structures === false; drawSaves(H); }, bonus: () => { form.opts.bonus = !form.opts.bonus; drawSaves(H); },
  customize: () => { if (form.opts.type === 'flat') { flat = structuredClone(form.opts.flat ?? CLASSIC); lay = -1; H.go('flat'); } else { bio = form.opts.biome ?? 'plains'; bq = ''; H.go('buffet'); } },
  unlay: () => { flat.layers.splice(lay, 1); lay = Math.max(lay - 1, flat.layers.length ? 0 : -1); drawSaves(H); }, flatOk: () => { form.opts.flat = flat; H.back(); }, presets: () => { base = flat; chosen = -1; share = flatText(flat); H.go('presets'); },
  usePreset: () => { flat = structuredClone(flatOf(share, base, biomes())); lay = -1; H.back(); }, bioOk: () => { form.opts.biome = bio; H.back(); },
  rules: () => { draft = { ...form.rules }; rq = ''; H.go('rules'); }, keep: () => { form.rules = changed(draft); H.back(); },
  make: () => H.open(makeWorld(form.name.trim() || N('selectWorld.newWorld', 'New World'), form.seed, { mode: hard() ? 'survival' : form.mode, diff: hard() ? 3 : form.diff, ...(hard() ? { hard: true } : {}), cmds: cheats(), rules: changed(form.rules), ...(Object.keys(form.opts).length ? { opts: { ...form.opts, ...(hard() ? { bonus: false } : {}) } } : {}) }).id),
  save: () => { const n = form.name.trim(); if (n) renameWorld(sel, n); H.back(); }, icon: () => { try { localStorage.removeItem(soloKey('mfb-icon', sel)); } catch { } drawSaves(H); },
  drop: () => { const w = now(); sel = ''; if (w) dropWorld(w); H.back(); },
};
el.addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a],[data-tab],[data-w],[data-rule],.fr[tabindex]'); if (!b) return; const { a, tab: n, w, rule, lay: ly, preset, bio: bm } = b.dataset;
  if (ly || preset || bm) { if (ly) lay = +ly; else if (bm) bio = bm; else { chosen = +preset!; base = PRESETS[chosen][2]; share = flatText(base); } drawSaves(H); return; }
  if (rule) { draft[rule] = !ruleOf(draft, rule); b.firstElementChild!.textContent = draft[rule] ? N('options.on', t('on')) : N('options.off', t('off')); }
  else if (n) { tab = +n; drawSaves(H); } else if (w) { if (w === sel) H.open(w); else pick(w); } else if (a) { DO[a](); const n = b.dataset.tip && el.querySelector<HTMLElement>(`[data-a="${a}"][data-tip]`); if (n && pageOf() === 'create') { tipAt(n, e.clientX, e.clientY); if (!matchMedia('(hover:hover)').matches) tipT = setTimeout(() => tipAt(null), 5000) as unknown as number; } } // второе нажатие на выбранный мир — играть (в игре — двойной щелчок)
});
el.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') tipAt((e.target as HTMLElement).closest<HTMLElement>('[data-tip]'), e.clientX, e.clientY); });
el.addEventListener('scroll', () => tipAt(null), true);
el.addEventListener('input', e => { const i = e.target as HTMLInputElement; if (i.id === 'svShare') { share = i.value; el.querySelector<HTMLButtonElement>('[data-a=usePreset]')!.disabled = share.length < 2; } else if (i.id === 'svBio') { bq = i.value; el.querySelector('.fl')!.innerHTML = biomesHTML(); } else if (i.id === 'svFind') { find = i.value; el.querySelector('.wl')!.innerHTML = rows(); el.querySelector('.ft')!.innerHTML = foot(); fit(el); } else if (i.id === 'svRule') { rq = i.value; el.querySelector('.rules')!.innerHTML = rulesHTML(); } else if (i.dataset.num) { const v = parseRule(i.dataset.num, i.value.trim()); i.classList.toggle('bad', v === null); if (v !== null) draft[i.dataset.num] = v; el.querySelector<HTMLButtonElement>('[data-a=keep]')!.disabled = !!el.querySelector('.mcIn.bad'); }
  else if (i.id === 'svName') form.name = i.value; else form.seed = i.value; });
el.addEventListener('keydown', e => {
  const i = e.target as HTMLElement; if (e.key === 'Enter') { if (i.matches('.fr')) i.click(); else if (/^sv(Find|Rule|Share|Bio)$/.test(i.id) || i.dataset.num) i.blur(); else if (i.matches('input')) DO[pageOf() === 'edit' ? 'save' : 'make'](); else if (i.dataset.w) { sel = i.dataset.w; DO.play(); } else return; e.preventDefault(); }
  else if (/^Arrow(Up|Down)$/.test(e.key) && pageOf() === 'worlds') { const l = [...el.querySelectorAll<HTMLElement>('.wr')]; if (!l.length) return; const k = l.findIndex(r => r.dataset.w === sel), r = l[Math.max(0, Math.min(l.length - 1, k + (e.key === 'ArrowDown' ? 1 : -1)))]; e.preventDefault(); pick(r.dataset.w!); r.focus(); }
});
