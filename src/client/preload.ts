// Всё, что раньше догружалось уже в игре в первый раз (стрела в натянутом луке, трезубец, трещины, частицы, броня, сердца при уроне, значки слотов), —
// на экране загрузки (просил пользователь 2026-12-22). Список — по замеру запросов после входа; новое такое же — сюда
import * as mc from '../core/assets/mc.ts';
import { GEAR } from '../core/world/gen/items.ts';
import { FX_TEXTURES } from '../render/particles.ts';
import { warmHands, setSkin } from '../render/player.ts';
import { warmSounds } from './sound.ts';
import { own, pinv, nameOf } from './inv.ts';
import { mySkin } from './walk.ts';

const HUD = ['heart/container', 'heart/container_blinking', 'heart/full', 'heart/full_blinking', 'heart/half', 'heart/half_blinking', 'heart/vehicle_container', 'heart/vehicle_full', 'heart/vehicle_half', 'food_empty', 'food_full', 'food_half', 'experience_bar_background', 'experience_bar_progress', 'jump_bar_background', 'jump_bar_progress', 'jump_bar_cooldown', 'air', 'air_bursting', 'air_empty', 'armor_full', 'armor_half', 'armor_empty'].map(n => 'hud/' + n);
const BARS = ['pink', 'purple'].flatMap(c => [`boss_bar/${c}_background`, `boss_bar/${c}_progress`]); // дракон и иссушитель
const SPRITES = [...HUD, ...BARS, ...['helmet', 'chestplate', 'leggings', 'boots', 'shield'].map(n => 'container/slot/' + n), 'container/crafter/disabled_slot', 'icon/search', 'gamemode_switcher/slot', 'widget/button', 'widget/button_highlighted', 'widget/button_disabled', 'gamemode_switcher/selection'];
const keep: HTMLImageElement[] = []; // держим ссылки — браузер не выбросит из памяти
const image = (p: string) => new Promise<void>(r => { const im = new Image(); im.onload = im.onerror = () => r(); im.src = mc.texUrl('gui/sprites/' + p); keep.push(im); });
const wear = async (a: string) => { const e = await mc.equipment(a); await Promise.all(['humanoid', 'humanoid_leggings'].flatMap(d => (e.layers[d] ?? []).map(l => mc.texture(`entity/equipment/${d}/${l.texture.replace(/^minecraft:/, '')}`)))); };
/** предметы панели и второй руки — сразу в обе руки; зовётся и потом, когда панель меняется */
const hands = () => warmHands([...pinv.items.slice(0, 9), pinv.items[40]].flatMap(it => it ? [nameOf(it)] : []));
const bar = () => warmSounds(pinv.items.slice(0, 9).flatMap(it => { const b = it && mc.blockOf(nameOf(it)); return b ? [b] : []; }));
export async function preload() {
  const all: Promise<unknown>[] = [hands(), setSkin(mySkin()), mc.loadTips(), ...SPRITES.map(image),
    ...[...FX_TEXTURES, ...Array.from({ length: 10 }, (_, i) => 'block/destroy_stage_' + i), 'entity/projectiles/arrow', 'entity/fishing/fishing_hook'].map(t => mc.texture(t)),
    ...[...new Set(Object.values(GEAR).flatMap(g => g.a && g.ar && g.s !== 'body' ? [g.a] : []))].map(wear), warmHands(['bow', 'crossbow', 'trident', 'fishing_rod', 'spyglass', 'shield', ...['wooden', 'stone', 'copper', 'iron', 'golden', 'diamond', 'netherite'].map(m => m + '_spear')], true)];
  await Promise.all(all.map(p => p.catch(mc.noteErr))); own.warm = () => { hands().catch(mc.noteErr); bar(); };
  bar(); // звуки — уже в фоне: загрузку не держат
}
