// Настройки, как в Minecraft (OptionsScreen, OptionsSubScreen, OptionsList, 26.3): кнопки «Название: значение» и ползунки, по две в ряд (на телефоне стоя — по одной). Одни и те же в главном меню и в игре;
// что именно меняется — решает хозяин экрана (Host): меню — title.ts, мир и редактор — settings.ts. Чего у нас нет — серым
import { gpuName, kindOf, system } from './gpu.ts';
import { cap as small, choices, most } from './scale.ts';
import '../options.css';
import * as mc from '../../core/assets/mc.ts';
import { conflicts, shifted, toggled, type PackInfo } from '../../core/assets/packs.ts';
import { gfx } from '../../render/gfx.ts';
import { st } from '../state.ts';
import { $, T, t, version } from '../text.ts';
import * as off from '../offline.ts';
import { G } from './dark.ts';
import { frame } from './grid.ts';
import { HINT, ROWS } from './rows.ts';
import { closePad, openPad } from './padEdit.ts';
import { KINDRED, KINDS, VOICED, kindOf as soundOf, volKey } from '../soundKind.ts';
import { openKeys } from './keyPick.ts';
import { GROUPS, KEYS, boundTo, chord, clash, keyName, shortKey, wheelBy } from '../keys.ts';

export type Host = {
  /** открытые страницы: [] — главная; ['packs', 'conf'] — конфликты поверх паков */ path(): string[], go(page: string): void, back(): void,
  cur(key: string): unknown, apply(key: string, v: any): unknown, say(text: string): void, /** подпись к пояснению: %h, %d */ fill?(hint: string): string,
  /** замер скорости — только в игре */ bench?(): void, /** главное меню: мира нет */ menu?: boolean, /** открыт одиночный мир: режим и правила — его, командами */ solo?: boolean,
};
export const esc = (s: string) => s.replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';');
/** слова игры; не скачались — свои */
export const N = (k: string, d: string) => (mc.NAMES as Record<string, string>)[k] || d;
export const BUILD: string = (import.meta as any).env?.VITE_BUILD || 'разработка'; // сборка сайта: дата и коммит (задаёт сборка на GitHub)
/** картинки, которые нужны экрану (главное меню готовит их само) */
export const PICS = ['button', 'button_highlighted', 'button_disabled'].map(n => 'sprites/widget/' + n);
export function skinVars(el: HTMLElement) {
  for (const n of ['', '_highlighted', '_disabled']) el.style.setProperty('--b' + n, `url("${G('sprites/widget/button' + n)}")`);
  for (const [v, n] of [['sl', 'slider'], ['sl_h', 'slider_highlighted'], ['sh', 'slider_handle'], ['sh_h', 'slider_handle_highlighted']]) el.style.setProperty('--' + v, `url("${G('sprites/widget/' + n)}")`);
}

// ─── ЧТО НА СТРАНИЦАХ ────────────────────────────────────────────────────
const el = $('set'), cap = (s: string) => s && s[0].toUpperCase() + s.slice(1), dots = (s: string) => s.replace(/(\.\.\.|…)$/, '');
/** названия строк — словами игры, где у игры есть такая же */
const GAME: Record<string, string> = { gui: 'options.guiScale', diff: 'options.difficulty', mode: 'selectWorld.gameMode' };
/** строки экрана «Настройки графики» и поле зрения: ключ игры и запасное название, пока слова игры не скачаны */
const VIDEO: Record<string, [string, string]> = { sens: ['options.sensitivity', 'Sensitivity'], wheel: ['options.mouseWheelSensitivity', 'Scroll Sensitivity'], wheelStep: ['options.discrete_mouse_scroll', 'Discrete Scrolling'], invX: ['options.invertMouseX', 'Invert Mouse X'], invY: ['options.invertMouseY', 'Invert Mouse Y'], sneakT: ['key.sneak', 'Sneak'], sprintT: ['key.sprint', 'Sprint'], attackT: ['key.attack', 'Attack/Destroy'], useT: ['key.use', 'Use Item/Place Block'], sprintWin: ['options.sprintWindow', 'Sprint Window'], fov: ['options.fov', 'FOV'], vol: ['soundCategory.master', 'Volume'], music: ['soundCategory.music', 'Music'], often: ['options.music_frequency', 'Music Frequency'], pre: ['options.graphics.preset', 'Graphics'], limit: ['options.framerateLimit', 'Max Framerate'], idle: ['options.inactivityFpsLimit', 'Reduce FPS when'], full: ['options.fullscreen', 'Fullscreen'], gamma: ['options.gamma', 'Brightness'], blend: ['options.biomeBlendRadius', 'Biome Blend'], dist: ['options.renderDistance', 'Render Distance'], sim: ['options.simulationDistance', 'Simulation Distance'], ao: ['options.ao', 'Smooth Lighting'], shades: ['options.entityShadows', 'Entity Shadows'], clouds: ['options.renderClouds', 'Clouds'], parts: ['options.particles', 'Particles'], mips: ['options.mipmapLevels', 'Mipmap Levels'], beasts: ['options.entityDistanceScaling', 'Entity Distance'], blur: ['options.accessibility.menu_background_blurriness', 'Menu Background Blur'], cloudFar: ['options.renderCloudsDistance', 'Cloud Distance'], cutout: ['options.cutoutLeaves', 'See-Through Leaves'], filter: ['options.textureFiltering', 'Texture Filtering'], anis: ['options.maxAnisotropy', 'Anisotropic Filtering'], rain: ['options.weatherRadius', 'Weather Radius'], savei: ['options.autosaveIndicator', 'Autosave Indicator'], vign: ['options.vignette', 'Vignette'], atk: ['options.attackIndicator', 'Attack Indicator'], fadeIn: ['options.chunkFade', 'Chunk Fade Time'], autoJump: ['options.autoJump', 'Auto-Jump'] };
const mobName = (m: string) => N('entity.minecraft.' + m, cap(m.replace(/_/g, ' ')));
const row = (key: string) => ROWS.find(r => r[1] === key)!, nameOf = (key: string) => key.startsWith('m_') ? [key.slice(2), KINDRED[key.slice(2)]].filter(Boolean).map(mobName).join(', ') : touch && /^inv[XY]$/.test(key) ? `${t('pdInv')} ${key[3]}` : VIDEO[key] ? N(...VIDEO[key]) : GAME[key] ? N(GAME[key], t(row(key)[0])) : t(row(key)[0]);
const fill = (k: string, d: string, v: string | number) => N(k, d).replace(/%(1\$)?s/, String(v)), chunks = (v: number) => fill('options.chunks', '%s', v), off0 = () => N('options.off', t('off')), on0 = () => N('options.on', t('on'));
/** выбор по кругу: слова игры */
const onOff = (): [any, string][] => [[true, on0()], [false, off0()]], hold = (): [any, string][] => [[false, N('options.key.hold', 'Hold')], [true, N('options.key.toggle', 'Toggle')]], LISTS: Record<string, () => [any, string][]> = {
  wheelStep: onOff, invX: onOff, invY: onOff, sneakT: hold, sprintT: hold, attackT: hold, useT: hold,
  pre: () => [['fast', N('options.graphics.fast', 'Fast')], ['fancy', N('options.graphics.fancy', 'Fancy')], ['fabulous', N('options.graphics.fabulous', 'Fabulous!')], ['custom', N('options.graphics.custom', 'Custom')]],
  idle: () => [['min', N('options.inactivityFpsLimit.minimized', 'Minimized')], ['afk', N('options.inactivityFpsLimit.afk', 'AFK')]], full: onOff, autoJump: onOff, ao: onOff, shades: onOff, cutout: onOff, savei: onOff, vign: onOff,
  clouds: () => [[false, off0()], ['fast', N('options.clouds.fast', 'Fast')], [true, N('options.clouds.fancy', 'Fancy')]], parts: () => [['all', N('options.particles.all', 'All')], ['less', N('options.particles.decreased', 'Decreased')], ['min', N('options.particles.minimal', 'Minimal')]],
  filter: () => [[false, N('options.textureFiltering.none', 'None')], [true, N('options.textureFiltering.anisotropic', 'Anisotropic')]], anis: () => [[2, '2x'], [4, '4x'], [8, '8x']],
  often: () => [['default', N('options.music_frequency.default', 'Default')], ['frequent', N('options.music_frequency.frequent', 'Frequent')], ['constant', N('options.music_frequency.constant', 'Constant')]],
  atk: () => [['off', off0()], ['cross', N('options.attack.crosshair', 'Crosshair')], ['bar', N('options.attack.hotbar', 'Hotbar')]] };
for (const k of KINDS) VIDEO[volKey(k)] = ['soundCategory.' + k, cap(k)];
/** громкость — доля, подпись в процентах */ const loudness: [number, number, number, (v: number) => string] = [0, 1, .01, v => v ? Math.round(v * 100) + '%' : N('options.off', t('off'))];
/** ползунок по списку значений */ const STEPS = new Set(['res', 'gui', 'pre', 'anis']);
/** ползунок без списка: от, до, шаг, подпись */
const FREE: Record<string, [number, number, number, (v: number) => string]> = {
  sens: [0, 200, 1, v => v === 0 ? N('options.sensitivity.min', '*yawn*') : v === 200 ? N('options.sensitivity.max', 'HYPERSPEED!!!') : v + '%'], wheel: [-200, 100, 1, v => wheelBy(v).toFixed(2)], sprintWin: [0, 10, 1, v => v ? fill('options.value', '%s', v) : off0()],
  limit: [10, 260, 10, v => v === 260 ? N('options.framerateLimit.max', '∞') : fill('options.framerate', '%s fps', v)],
  gamma: [0, 1, .01, v => v === 0 ? N('options.gamma.min', '0') : v === .5 ? N('options.gamma.default', '50') : v === 1 ? N('options.gamma.max', '100') : String(Math.round(v * 100))],
  blend: [0, 7, 1, v => N('options.biomeBlendRadius.' + (v * 2 + 1), `${v * 2 + 1}×${v * 2 + 1}`)],
  dist: [32, 512, 16, v => v > 512 ? cap(t('all2')) : chunks(v / 16)], sim: [5, 32, 1, v => chunks(v)], cloudFar: [2, 128, 1, v => chunks(v)],
  mips: [0, 4, 1, v => v ? String(v) : off0()], beasts: [.5, 5, .25, v => Math.round(v * 100) + '%'], blur: [0, 10, 1, v => v ? String(v) : off0()], rain: [3, 10, 1, v => fill('options.blocks', '%s', v)],
  fadeIn: [0, 2, .05, v => v ? fill('options.chunkFade.seconds', '%s s', v.toFixed(2)) : N('options.chunkFade.none', '0')],
  vol: loudness, ...Object.fromEntries([...KINDS.map(volKey), ...VOICED.map(m => 'm_' + m)].map(k => [k, loudness])),
  fov: [30, 110, 1, v => v === 70 ? N('options.fov.min', '70') : v === 110 ? N('options.fov.max', '110') : String(v)],
};
/** по порядку от меньшего: «авто» и «всё» у нас нулём — «авто» слева, «всё» справа */
const opts = (key: string): [any, string][] => LISTS[key] ? LISTS[key]() : key === 'skin' ? row(key)[2].filter(([v]) => v !== 'own' && v !== 'nick' || gfx.skin === v) : key === 'gui' ? choices() : key === 'res' ? [row(key)[2][0], ...row(key)[2].slice(1).reverse()] : row(key)[2];
const say = (key: string, v: unknown) => { if (LISTS[key]) return LISTS[key]().find(([x]) => x === v)?.[1] ?? '—'; const l = key === 'gui' ? opts(key) : row(key)[2], o = l.find(([x]) => x === v) ?? (key === 'gui' ? l[0] : null); /* номер с большего экрана — «Авто» */ return o ? cap(T[st.lang][o[1]] ?? o[1]) : key === 'time' && H.fill ? H.fill('%h') : '—'; };
let H: Host;
const btn = (at: string, text: string, big = false, off = false, on = false) => `<button class="mcB${big ? ' big' : ''}${on ? ' sel' : ''}" ${off ? 'disabled' : at}><span>${esc(text)}</span></button>`;
const link = (page: string, k: string, d: string) => btn(`data-go="${page}"`, N(k, d), false, !page), title = (k: string, d: string) => `<h2>${esc(N(k, d))}</h2>`;
/** место на ползунке 0…1 и подпись */
/** в редакторе у дальности есть конец — без предела */ const range = (key: string) => { const f = FREE[key]; return key === 'dist' && !H.solo && !H.menu ? [f[0], 528, f[2], f[3]] as typeof f : f; };
const spot = (key: string, k: number): [any, string] => { if (FREE[key]) { const [a, b, s, f] = range(key), v = Math.round((a + k * (b - a)) / s) * s; return [+v.toFixed(2), f(+v.toFixed(2))]; } const o = opts(key), v = o[Math.round(k * (o.length - 1))][0]; return [v, say(key, v)]; };
/** подпись; у проступания земли название — внутри значения, как в игре */ const says = (key: string, v: string) => key === 'fadeIn' && v.length > 7 ? v : `${nameOf(key)}: ${v}`;
function item(key: string, big = false, off = false) {
  const now = key === 'dist' && !H.solo && !H.menu && !gfx.dist ? 528 : key === 'full' ? !!document.fullscreenElement : H.cur(key), hint = HINT[key] ? ` data-tip="${key}"` : '';
  if (FREE[key] || STEPS.has(key)) { const o = FREE[key] ? null : opts(key), i = o ? Math.max(0, o.findIndex(([v]) => v === now)) : 0, r = o ? null : range(key), k = r ? Math.max(0, Math.min(1, (+(now as number) - r[0]) / (r[1] - r[0]))) : i / (o!.length - 1), now1 = key === 'rain' && !now ? off0() : spot(key, k)[1];
    if (off) return btn('', says(key, now1), big, true);
    return `<div class="mcSl${big ? ' big' : ''}" role="slider" tabindex="0" aria-label="${esc(nameOf(key))}" data-sl="${key}" data-k="${k}"${hint}><i style="left:calc(${k} * (100% - 6px) - 1px)"></i><span>${esc(says(key, now1))}</span></div>`; }
  return btn(`data-key="${key}"${hint}`, `${nameOf(key)}: ${say(key, now)}`, big);
}
const items = (...k: string[]) => k.map(x => item(x)).join('');
/** чего браузер не умеет или у нас ещё нет — серым, со значением как есть */ const grey = (k: string, d: string, v?: string, big = false) => btn('', v === undefined ? N(k, d) : `${N(k, d)}: ${v}`, big, true);
/** страница: заголовок, под ним (шапка), список */
function page(p: string): [string, string, string] {
  switch (p) {
    case 'skin': return [N('options.skinCustomisation.title', t('sSkin')), '', item('skin', true) + btn('data-skin="own"', t('skOwn') + '…', false, H.menu) + btn('data-skin="nick"', t('skNick') + '…', false, H.menu) + items('arms') + (H.menu ? `<p>${esc(t('opSkin'))}</p>` : '')];
    // отдельные мобы (просил пользователь 2027-01-02): стрелка у ползунка вида; итог — общая × вид × моб
    case 'mobs_hostile': case 'mobs_neutral': { const k = p.slice(5) as 'hostile' | 'neutral'; return [N('soundCategory.' + k, k), '', item(volKey(k), true) + VOICED.filter(m => soundOf(`entity.${m}.`) === k).sort((a, b) => mobName(a).localeCompare(mobName(b), st.lang)).map(m => item('m_' + m)).join('')]; }
    case 'sound': return [N('options.sounds.title', t('sVol')), '', item('vol', true) + KINDS.map(k => k === 'hostile' || k === 'neutral' ? `<div class="slGo">${item(volKey(k))}<button class="mcB" data-go="mobs_${k}" aria-label="${esc(t('opMobs'))}" title="${esc(t('opMobs'))}"><svg viewBox="0 0 7 4"><path d="M0 0h7v1H6v1H5v1H4v1H3V3H2V2H1V1H0z"/></svg></button></div>` : item(volKey(k))).join('') + item('often') + grey('options.musicToast', 'Music Toast', N('options.musicToast.never', 'Never'))];
    // VideoSettingsScreen: те же строки в том же порядке. Своё (чёткость, счётчик кадров…) — на странице «MF-Blocks»
    case 'video': return [N('options.videoTitle', t('gGfx')), '', title('options.video.display.header', 'Display') + grey('options.fullscreen.exclusive.mode', 'Fullscreen Resolution', N('options.fullscreen.current', '—'), true)
      + items('limit') + grey('options.vsync', 'VSync', on0()) + items('idle', 'gui', 'full') + grey('options.exclusiveFullscreen', 'Exclusive Fullscreen', off0()) + items('gamma') + grey('options.graphicsApi', 'Graphics API', 'WebGL')
      + title('options.video.quality.header', 'Quality') + item('pre', true) + items('blend', 'dist') + grey('options.prioritizeChunkUpdates', 'Chunk Builder', N('options.prioritizeChunkUpdates.nearby', 'Nearby')) + items('sim', 'ao', 'clouds', 'parts', 'mips', 'shades')
      + items('beasts', 'blur', 'cloudFar', 'cutout') + grey('options.improvedTransparency', 'Improved Transparency', off0()) + items('filter') + item('anis', false, !H.cur('filter')) + items('rain')
      + title('options.video.preferences.header', 'Preferences') + items('savei', 'vign', 'atk', 'fadeIn')];
    case 'own': return ['MF-Blocks', '', items('res', 'sunShade', 'light', 'glow', 'leaves', 'deco', 'skin3d', 'theme', 'even', 'dyn', 'fps', 'ver') + (H.bench ? btn('data-bench', t('sBench') + '…', true) : '') + (system() ? btn('data-go="gpu"', t('gpT') + '…', true) : '') + `<p>${esc(BUILD)}</p>`];
    case 'gpu': { const n = gpuName(), k = kindOf(n), s = k === 'weak' && system(), line = (x: string) => x.split('|').map(v => `<p>${esc(v)}</p>`).join(''); return [t('gpT'), '', line(t('gpNow').replace('%', () => n || '?')) + (k ? line(t(k === 'soft' ? 'gpSoft' : 'gpWeak')) + (s ? line(t('gp' + s)) : '') + line(t('gpAcc')) : line(t('gpOk')))]; }
    // ControlsScreen: чего у нас нет — серым; бег на телефоне — джойстиком, ему «Переключение» ни к чему
    case 'keys': { const only = (k: string) => touch ? grey(VIDEO[k][0], VIDEO[k][1], N('options.key.hold', 'Hold')) : item(k); return [N('controls.title', 'Controls'), '', (touch ? btn('data-go="mouse"', t('pdMouse') + '…') : link('mouse', 'options.mouse_settings', 'Mouse Settings…')) + link('binds', 'controls.keybinds', 'Key Binds…') + item('sneakT') + only('sprintT') + items('attackT', 'useT') + items('autoJump', 'sprintWin')
      + grey('options.quitShortcuts', 'Quit Shortcuts', on0()) + grey('options.operatorItemsTab', 'Operator Items Tab', off0())]; }
    case 'mouse': return touch ? [t('pdMouse'), '', items('sens', 'invX', 'invY')] : /* колеса и курсора у телефона нет, назвать просил пользователь 2027-01-02 */ [N('options.mouse_settings.title', 'Mouse Settings'), '', items('sens', 'wheel', 'wheelStep', 'invX', 'invY') + grey('options.allowCursorChanges', 'Allow Cursor Changes', on0())];
    case 'pad': return [t('pdEdit'), '', '']; // сам редактор — поверх, ui/padEdit.ts
    case 'binds': return [N('controls.keybinds.title', 'Key Binds'), '', binds()];
    case 'lang': return [N('options.language.title', t('sLang')), '', row('lang')[2].map(([v, l]) => btn(`data-lang="${v}"`, l, true, false, st.lang === v)).join('')];
    case 'access': return [N('options.accessibility.title', 'Accessibility'), '', items('anim')];
    case 'world': return [dots(N('options.worldOptions.title', t('gGen'))), '', H.solo ? `<p>${esc(t('opWorld'))}</p>` + item('dragon', true) : H.menu ? '' : items('diff', 'mode', 'time', 'cycle', 'weather', 'grow', 'grav', 'drops', 'flow', 'fire', 'dragon')];
    case 'packs': return [N('resourcePack.title', t('pkTitle')), packHead(), packs()];
    case 'conf': return [t('pkConf'), '', conf()];
    case 'net': return [t('ofTitle'), '', net()];
    default: return [N('options.title', t('set')), item('fov') + link(H.menu ? '' : 'world', 'options.worldOptions.button', t('gGen')),
      link('skin', 'options.skinCustomisation', t('sSkin')) + link('sound', 'options.sounds', t('sVol')) + link('video', 'options.video', t('gGfx')) + link('keys', 'options.controls', 'Controls') + link('lang', 'options.language', t('sLang')) + link('', 'options.chat', 'Chat')
      + link('packs', 'options.resourcepack', t('pkTitle')) + link('access', 'options.accessibility', 'Accessibility') + link('', 'options.telemetry', 'Telemetry') + link('', 'options.credits_and_attribution', 'Credits') + btn('data-go="net"', t('ofTitle') + '…') + btn('data-go="own"', 'MF-Blocks…')];
  }
}

// ─── КЛАВИШИ (KeyBindsScreen, KeyBindsList; что они делают — client/keys.ts) ───
let asked = ''; const mine = () => gfx.keys ?? {};
/** по разделам, внутри — по алфавиту, как в игре */
function binds() {
  const name = (id: string) => N('key.' + id, id);
  return GROUPS.map(([g, l]) => `<h2 class="kG">${esc(N('key.category.minecraft.' + g, g))}</h2>` + [...l].sort((a, b) => name(a[0]).localeCompare(name(b[0]), st.lang)).map(([id, d]) => {
    const now = d ? boundTo(id, mine()) : '', same = d ? clash(id, mine()) : [], k = esc(keyName(now)), y = (a: string, b: string, c = '') => `<em>${a}<b${c}>${k}</b>${b}</em>`, tip = same.length ? N('controls.keybinds.duplicateKeybinds', 'This key is also used for:\n%s').replace(/%(1\$)?s/, same.map(name).join(', ')) : '';
    return `<div class="kB"><span>${esc(name(id))}</span><button class="mcB${same.length ? ' dup' : ''}" ${d ? `data-kb="${id}"` : 'disabled'} title="${esc(tip)}"><span>${asked === id ? first ? `<em>&gt; <b class="u">${esc(shortKey(first))} + …</b> &lt;</em>` : y('> ', ' <', ' class="u"') : same.length ? y('[ ', ' ]') : k}</span></button><button class="mcB" ${d && now !== d ? `data-kr="${id}"` : 'disabled'}><span>${esc(N('controls.reset', 'Reset'))}</span></button></div>`; }).join('')).join('');
}
async function bind(id: string, code?: string) { const l = { ...mine() }; if (code === undefined || code === KEYS.get(id)) delete l[id]; else l[id] = code; asked = first = ''; await H.apply('keys', l); drawOpts(H); }
// ждём клавишу: отпустил — одна, зажал её и нажал другую — сочетание (просил пользователь 2027-01-02); кнопки мыши — тоже; Escape снимает. F3 занята отладкой
let first = ''; const key1 = (c: string) => { if (c === 'F3') return; if (first && first !== c) return void bind(asked, chord(first, c)); first = c; drawOpts(H); }, key0 = (c: string) => { if (first === c) void bind(asked, c); };
addEventListener('keydown', e => { if (!asked || el.hidden) return; e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat || !e.code) return; if (e.code === 'Escape') void bind(asked, ''); else key1(e.code); }, true);
addEventListener('keyup', e => { if (!asked || el.hidden) return; e.preventDefault(); e.stopImmediatePropagation(); key0(e.code); }, true); addEventListener('blur', () => { first = ''; });
let eaten = false; el.addEventListener('pointerdown', e => { eaten = false; if (!asked || e.pointerType !== 'mouse') return; e.preventDefault(); e.stopPropagation(); eaten = true; key1('Mouse' + e.button); }, true);
addEventListener('pointerup', e => { if (asked && eaten && e.pointerType === 'mouse') key0('Mouse' + e.button); }, true);
addEventListener('mouseup', e => { if (eaten && e.button > 2) e.preventDefault(); }, true); // боковая кнопка — не «Назад» браузера

// ─── РЕСУРСПАКИ ──────────────────────────────────────────────────────────
// PackSelectionScreen, TransferableSelectionList: слева доступные, справа выбранные, верхний главный; на картинке пака — стрелки. Поменял и закрыл — страница перечитывает всё заново, как игра.
// Своё: «Добавить .zip» вместо папки, ✕ у доступных (в игре файл удаляют из папки) и «Конфликты» — какой пак даёт спорную текстуру
const chosen = () => JSON.stringify([mc.packList().filter(p => p.on).map(p => p.id), mc.packPicks()]), loaded = chosen(); let find = '', urls: string[] = [];
const touch = matchMedia('(hover: none)').matches;
const packHead = () => (touch ? '' : `<p>${esc(N('pack.dropInfo', ''))}</p>`) + `<input class="mcIn big" id="pkFind" type="search" value="${esc(find)}" placeholder="${esc(N('gui.packSelection.search', '…'))}" aria-label="${esc(N('gui.packSelection.search', '…'))}">`;
function packs() {
  const l = mc.packList(), on = l.filter(p => p.on), S = (n: string) => `<i class="${n}" style="--a:url('${G('sprites/transferable_list/' + n)}');--h:url('${G('sprites/transferable_list/' + n + '_highlighted')}')"></i>`;
  const one = (p: PackInfo) => { const i = on.indexOf(p), b = (a: string, n: string) => `<button data-pk="${a}" data-id="${esc(p.id)}" aria-label="${a}">${S(n)}</button>`;
    return `<div class="pkE" data-id="${esc(p.id)}"><div class="ic"><img alt="" src="${mc.texUrl('misc/unknown_pack')}">${p.on ? b('flip', 'unselect') + (i ? b('up', 'move_up') : '') + (i < on.length - 1 ? b('down', 'move_down') : '') : b('flip', 'select')}</div><div class="tx"><b>${esc(p.name)}</b><span></span></div>${p.on ? '' : `<button class="x" data-pk="del" data-id="${esc(p.id)}" aria-label="${esc(t('pkDel').replace('%', p.name))}">✕</button>`}</div>`; };
  const list = (k: string, d: string, body: string) => `<div class="pkL"><h2>${esc(N(k, d))}</h2>${body}</div>`, fill2 = (a: string, b: string) => N('pack.nameAndSource', '%s (%s)').replace('%s', a).replace('%s', b);
  return list('pack.available.title', 'Available', l.filter(p => !p.on).map(one).join('')) + list('pack.selected.title', 'Selected', on.map(one).join('')
    + `<div class="pkE"><div class="ic"><img alt="" src="${mc.texUrl('block/grass_block_side')}"></div><div class="tx"><b>${esc(N('resourcePack.vanilla.name', 'Default'))}</b><span>${esc(fill2(N('resourcePack.vanilla.description', 'The default look of Minecraft'), N('pack.source.builtin', 'built-in')))}</span></div></div>`);
}
/** картинки и описания — из самих паков; поиск — по имени и описанию */
function fillPacks() {
  for (const e of el.querySelectorAll<HTMLElement>('.pkE[data-id]')) mc.packFace(e.dataset.id!, version).then(f => { if (!e.isConnected) return; if (f.icon) e.querySelector('img')!.src = f.icon; const d = e.querySelector<HTMLElement>('.tx span')!; d.textContent = f.text;
    if (f.fit !== 'ok') { e.classList.add('bad'); e.dataset.fit = f.fit; d.insertAdjacentHTML('afterend', `<span class="why">${esc(N('pack.incompatible.' + f.fit, f.fit))}</span>`); } sift(); }, e => console.error(e));
}
function sift() { const q = find.trim().toLowerCase(); for (const e of el.querySelectorAll<HTMLElement>('.pkE')) e.hidden = !!q && !e.querySelector('.tx')!.textContent!.toLowerCase().includes(q); }
el.addEventListener('input', e => { const i = e.target as HTMLInputElement; if (i.id === 'pkFind') { find = i.value; sift(); } });
function conf() {
  for (const u of urls) URL.revokeObjectURL(u); urls = []; const ps = mc.loadedPacks(), picks = mc.packPicks(), cs = conflicts(ps);
  return `<p>${esc(t('pkConfH'))}</p>` + ps.map(p => btn(`data-pk="all" data-id="${esc(p.id)}"`, t('pkAll').replace('%', p.name), true)).join('')
    + (cs.map(([path, ids]) => { const win = picks[path] && ids.includes(picks[path]) ? picks[path] : ids[0];
      return `<div class="pkConf"><span>${esc(path.replace(/^textures\/block\/|\.png$/g, ''))}</span>${ids.map(id => `<button data-pk="pick" data-path="${esc(path)}" data-id="${esc(id)}"${id === win ? ' class="on"' : ''} title="${esc(ps.find(p => p.id === id)?.name || id)}"><img data-tex="${esc(path)}" data-id="${esc(id)}" alt=""></button>`).join('')}</div>`; }).join('') || `<p>${esc(t('pkConfNone'))}</p>`);
}
async function fillTex() { // картинки текстур — из самих паков
  for (const im of el.querySelectorAll<HTMLImageElement>('img[data-tex]')) { const b = await mc.packFile(im.dataset.id!, im.dataset.tex!); if (!b || !im.isConnected) continue; const u = URL.createObjectURL(b); urls.push(u); im.src = u; }
}
async function packKey(b: HTMLElement) {
  const l = mc.packList(), id = b.dataset.id!, pk = b.dataset.pk, p = l.find(p => p.id === id);
  if (pk === 'load') return $('packFile').click();
  if (pk === 'flip') { const fit = b.closest<HTMLElement>('.pkE')!.dataset.fit; if (!p!.on && fit && !confirm(N('pack.incompatible.confirm.title', '') + '\n\n' + N('pack.incompatible.confirm.' + fit, p!.name))) return; mc.savePacks(toggled(l, id)); }
  else if (pk === 'up' || pk === 'down') mc.savePacks(shifted(l, id, pk === 'up' ? -1 : 1));
  else if (pk === 'del') { if (!confirm(t('pkDel').replace('%', p!.name))) return; await mc.delPack(id); }
  else { const picks = mc.packPicks(), cs = conflicts(mc.loadedPacks()); // выбор пака для текстуры; совпал с порядком — выбор не нужен
    for (const [path, ids] of pk === 'all' ? cs : cs.filter(([p]) => p === b.dataset.path)) if (ids.includes(id)) { if (ids[0] === id) delete picks[path]; else picks[path] = id; } mc.savePicks(picks); }
  drawOpts(H);
}
async function addPacks(l: File[]) {
  const bad: string[] = []; for (const f of l) await mc.addPack(f).catch(e => { console.error(e); bad.push(f.name); }); if (!el.hidden) drawOpts(H);
  if (bad.length) H.say(N('pack.dropRejected.message', t('packBad') + ' %s').replace('%s', bad.join(', ')));
}
$('packFile').onchange = e => { const i = e.target as HTMLInputElement, l = [...i.files!]; i.value = ''; void addPacks(l); };
// файлы можно перетащить в окно
const onPacks = () => !el.hidden && H?.path().at(-1) === 'packs';
el.addEventListener('dragover', e => { if (onPacks()) e.preventDefault(); });
el.addEventListener('drop', e => { if (!onPacks()) return; e.preventDefault(); const l = [...e.dataTransfer?.files ?? []]; if (l.length && confirm(N('pack.dropConfirm', '') + '\n\n' + l.map(f => f.name).join('\n'))) void addPacks(l); });

// ─── БЕЗ ИНТЕРНЕТА (offline.ts) ───
let seen: Record<off.Kind, off.State> | null = null, lack = '', kept = false, asking = false;
/** сайт сохраняется сам, вскоре после захода: спрашиваем, пока открыта эта страница */
const askSite = () => { if (kept || asking) return; asking = true; off.site().then(v => { asking = false; kept = v; if (v) return showNet(); setTimeout(() => { if (!el.hidden && H?.path().at(-1) === 'net') askSite(); }, 2000); }); };
function net() { askSite();
  if (!off.fits) return `<p>${esc(t('ofVer'))}</p>`; if (!seen && !lack) off.look().then(s => { seen = s; }, () => { lack = t(navigator.onLine ? 'ofFail' : 'ofNoNet'); }).then(() => showNet());
  const mb = (n: number) => (n / 1e6).toFixed(n < 1e7 ? 1 : 0), one = (k: off.Kind, name: string) => { const s = off.work.kind === k ? off.work.state : seen?.[k]; if (!s) return btn('', name + ': …', true, true); const full = s.have >= s.files;
    return btn(`data-off="${k}"`, off.work.kind === k ? `${name}: ${Math.floor(s.got / s.all * 100)}% — ${t('ofStop')}` : full ? `${name}: ${t('ofHave')} ✓` : `${name}: ${t(s.have > s.files / 2 ? 'ofMore' : 'ofGet').replace('%', mb(s.all - s.got))}`, true, full || !!off.work.kind && off.work.kind !== k); };
  return `<p>${esc(t('ofHint'))}</p>` + (lack ? `<p>${esc(lack)}</p>` : btn('', `${t('ofSite')}: ${kept ? t('ofHave') + ' ✓' : t('ofSaving')}`, true, true) + one('game', t('ofGame')) + one('sound', t('ofSound'))) + (off.work.bad ? `<p>${esc(t('ofBad').replace('%', String(off.work.bad)))}</p>` : '');
}
const showNet = () => { if (!el.hidden && H?.path().at(-1) === 'net') drawOpts(H); };
async function netKey(k: off.Kind) { if (off.work.kind) return off.halt(); lack = ''; await off.grab(k, showNet).catch(e => { console.error(e); lack = t(navigator.onLine ? 'ofFail' : 'ofNoNet'); }); seen = await off.look().catch(() => seen); showNet(); }

// ─── ЭКРАН ───────────────────────────────────────────────────────────────
let was = '', drag: { b: HTMLElement, key: string, k: number, x: number, moved: boolean } | null = null, tipT: ReturnType<typeof setTimeout>;
export function drawOpts(host: Host) {
  H = host; if (drag) return; el.hidden = false; const p = H.path().at(-1) ?? ''; if (p === 'pad') openPad(() => H.back()); else closePad(); if (!/^(packs|conf)$/.test(p) && chosen() !== loaded) { $('load').hidden = false; location.reload(); return; } // вышел из меню паков, выбор другой
  const two = innerWidth > innerHeight, D = devicePixelRatio || 1; // стоя — одна кнопка в ряд
  const S = Math.max(1, Math.floor(Math.min(small(most()), innerWidth / (two ? p === 'packs' ? 438 : p === 'binds' ? 366 : 330 : 212), innerHeight / 180) * D)) / D, [name, head, body] = page(p), top = was === p ? [...el.querySelectorAll('.ls, .pkL')].map(e => e.scrollTop) : [], tip = was === p && !el.querySelector<HTMLElement>('.tip')?.hidden ? tipKey : ''; was = p;
  if (p !== 'binds') asked = ''; const cols = `grid-template-columns:${p === 'binds' ? two ? '340px' : '200px' : two ? 'repeat(2,150px)' : '200px'}`;
  const more = p === 'packs' ? conflicts(mc.loadedPacks()).length : 0, F = frame(S); el.style.setProperty('--s', String(S)); skinVars(el);
  el.innerHTML = `<div class="op" style="left:${F.x}px;width:${F.W}px;height:${F.H}px"><div class="hd" style="padding-top:calc(env(safe-area-inset-top) / ${S})"><h1>${esc(name)}</h1>${head ? `<div class="gr" style="${cols}">${head}</div>` : ''}</div>${p === 'packs' ? `<div class="pks${two ? ' two' : ''}">${body}</div>` : `<div class="ls"><div class="gr" style="${cols}">${body}</div></div>`}
    <div class="ft" style="grid-template-columns:${p === 'binds' ? `${touch ? two ? "repeat(3,110px)" : "54px 92px 50px" : `repeat(2,${two ? 150 : 98}px)`}` : p === 'packs' ? `repeat(${more ? 3 : 2},${two ? 150 : 200 / (more ? 3 : 2) - 4}px)` : '200px'}">${p === 'packs' ? btn('data-pk="load"', t('pkAdd')) + (more ? btn('data-go="conf"', `${t('pkConf')}: ${more}`) : '') : p === 'binds' ? btn('data-allk', N('controls.resetAll', 'Reset Keys'), false, !Object.keys(mine()).length) + (touch ? btn('data-go="pad"', t('pdEdit') + '…') : '') : ''}<button class="mcB" data-back><span>${esc(N('gui.done', t('close')))}</span></button></div><div class="tip" hidden></div></div>`;
  [...el.querySelectorAll('.ls, .pkL')].forEach((e, i) => { e.scrollTop = top[i] ?? 0; }); if (p === 'packs') { fillPacks(); sift(); } if (p === 'conf') fillTex(); fit(); if (tip) showTip(tip);
}
/** не влезло в кнопку — текст ездит туда-сюда, как в игре */
export function fit(root: ParentNode = el) { for (const s of root.querySelectorAll<HTMLElement>('.mcB > span, .mcSl > span')) { s.classList.remove('run'); const room = s.parentElement!.clientWidth - 2, over = s.offsetWidth - room; if (over > 0) { s.style.setProperty('--d', -over + 'px'); s.style.setProperty('--t', Math.max(2, over / 9) + 's'); s.classList.add('run'); s.parentElement!.style.textAlign = 'left'; } else s.parentElement!.style.textAlign = ''; } }
let tipKey = '';
/** пояснение — под кнопкой, а не влезает — над ней; само гаснет */
function showTip(key: string) {
  const b = el.querySelector<HTMLElement>('.tip'), at = key && el.querySelector<HTMLElement>(`[data-tip="${key}"]`); if (!b) return; clearTimeout(tipT); tipKey = key; b.hidden = !at; if (!at) return;
  const s = t(HINT[key]); b.textContent = H.fill ? H.fill(s) : s.replace(/^[^.]*%[^.]*\. /, ''); tipT = setTimeout(() => showTip(''), 5000);
  const op = b.parentElement!, S = parseFloat(el.style.getPropertyValue('--s')), r = at.getBoundingClientRect(), o = op.getBoundingClientRect(), x = (r.left + r.width / 2 - o.left) / S - b.offsetWidth / 2, y = (r.bottom - o.top) / S + 3, up = (r.top - o.top) / S - 3 - b.offsetHeight;
  b.style.left = Math.max(4, Math.min(op.clientWidth - 4 - b.offsetWidth, x)) + 'px'; b.style.top = (y + b.offsetHeight > op.clientHeight - 4 && up > 4 ? up : y) + 'px';
}
el.addEventListener('pointerover', e => { if (e.pointerType !== 'mouse' || drag) return; const k = (e.target as HTMLElement).closest<HTMLElement>('[data-tip]')?.dataset.tip ?? ''; if (k === tipKey) return; showTip(''); if (k) { tipKey = k; tipT = setTimeout(() => showTip(k), 500); } });
el.addEventListener('scroll', () => showTip(''), true);
el.onclick = async e => {
  if (eaten) { eaten = false; return; } const b = (e.target as HTMLElement).closest<HTMLElement>('button,[data-sl]'); if (asked && !b?.dataset.kb) { asked = ''; drawOpts(H); } if (!b) return showTip(''); const d = b.dataset; if (d.sl) return;
  if (d.kb) { const id = d.kb; if (touch) return openKeys(N('key.' + id, id), () => [boundTo(id, mine())], c => void bind(id, c), false); asked = id; first = ''; return drawOpts(H); } if (d.kr) return bind(d.kr); if (d.allk !== undefined) { await H.apply('keys', {}); return drawOpts(H); } if (d.back !== undefined) return H.back(); if (d.go) return H.go(d.go); if (d.bench !== undefined) return H.bench!(); if (d.pk) return packKey(b); if (d.off) return netKey(d.off as off.Kind);
  if (d.key === 'full') { if (document.fullscreenElement) await document.exitFullscreen?.().catch(() => {}); else await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {}); } else if (d.lang) await H.apply('lang', d.lang); else if (d.skin) await H.apply('skin', d.skin);
  else if (d.key) { const key = d.key, l = opts(key).map(([v]) => v), i = l.indexOf(key === 'full' ? !!document.fullscreenElement : H.cur(key)); tipKey = d.tip ?? ''; await H.apply(key, l[(i + (e.shiftKey ? l.length - 1 : 1)) % l.length]); }
  else return; if (!el.hidden) { drawOpts(H); showTip(d.tip ?? ''); }
};
// ползунок: пока ведёшь — меняется подпись, само значение — когда отпустил (дальность и чёткость перестраивают картинку). Повёл вверх-вниз — это прокрутка списка, ползунок не при чём
const slide = (x: number) => { const r = drag!.b.getBoundingClientRect(), w = 4 * r.width / drag!.b.offsetWidth; set(drag!.b, drag!.key, Math.max(0, Math.min(1, (x - r.left - w) / (r.width - 2 * w)))); };
function set(b: HTMLElement, key: string, k: number) { const n = FREE[key] ? Math.round((range(key)[1] - range(key)[0]) / range(key)[2]) : opts(key).length - 1, at = Math.round(k * n) / n; b.dataset.k = String(at); (b.firstChild as HTMLElement).style.left = `calc(${at} * (100% - 6px) - 1px)`; b.lastElementChild!.textContent = says(key, spot(key, at)[1]); }
el.addEventListener('pointerdown', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-sl]'); if (!b || e.button) return; drag = { b, key: b.dataset.sl!, k: +b.dataset.k!, x: e.clientX, moved: false }; b.classList.add('drag'); if (e.pointerType === 'mouse') slide(e.clientX); });
addEventListener('pointermove', e => { if (!drag) return; if (Math.abs(e.clientX - drag.x) > 4) drag.moved = true; if (drag.moved) slide(e.clientX); });
const drop = async (e: PointerEvent) => { if (!drag) return; const { b, key, k } = drag; if (e.type === 'pointerup') slide(e.clientX); b.classList.remove('drag'); drag = null; if (e.type === 'pointercancel') return set(b, key, k); await done(b, key, k); };
const done = async (b: HTMLElement, key: string, was: number) => { if (+b.dataset.k! !== was) await H.apply(key, spot(key, +b.dataset.k!)[0]); if (!el.hidden) { drawOpts(H); showTip(HINT[key] ? key : ''); } };
addEventListener('pointerup', drop); addEventListener('pointercancel', drop);
el.addEventListener('keydown', async e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-sl]'), d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!b || !d) return; e.preventDefault(); e.stopPropagation(); const key = b.dataset.sl!, k = +b.dataset.k!, s = FREE[key] ? range(key)[2] / (range(key)[1] - range(key)[0]) : 1 / (opts(key).length - 1);
  set(b, key, Math.max(0, Math.min(1, k + d * s))); await done(b, key, k); el.querySelector<HTMLElement>(`[data-sl="${key}"]`)?.focus(); });
el.addEventListener('contextmenu', e => e.preventDefault()); addEventListener('resize', () => { if (!el.hidden && H) drawOpts(H); });
document.fonts?.addEventListener('loadingdone', () => { if (!el.hidden) fit(); });
