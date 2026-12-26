// Звук смены состояния блока (дверь, рычаг, поршень, нотный блок…): что было → что стало → событие игры, громкость, высота.
// Клиент видит любую смену — рукой, редстоуном, стрелой, — поэтому звук в одном месте, а не у каждого механизма ядра.
// Числа — из классов игры: DoorBlock, TrapDoorBlock, FenceGateBlock, ButtonBlock, LeverBlock, BasePressurePlateBlock, PistonBaseBlock… (BlockSetType, WoodType)
export type Played = [event: string, volume: number, pitch: number];
const wood = (n: string) => /^cherry_/.test(n) ? 'cherry_wood_' : /^bamboo_/.test(n) ? 'bamboo_wood_' : /^(crimson|warped)_/.test(n) ? 'nether_wood_' : '';
const STONE = /^(stone|polished_blackstone)_/, near = () => Math.random() * .1 + .9;
/** набор звуков двери / люка: железо, медь, дерево (своё у вишни, бамбука и незерского) */
const set = (n: string) => /^iron_/.test(n) ? 'iron_' : /copper_/.test(n) ? 'copper_' : wood(n) || 'wooden_';
const prop = (s: string, k: string) => new RegExp('[\\[,]' + k + '=([^,\\]]+)').exec(s)?.[1];
const IMITATE: Record<string, string> = { zombie: 'zombie', skeleton: 'skeleton', creeper: 'creeper', dragon: 'ender_dragon', wither_skeleton: 'wither_skeleton', piglin: 'piglin' };
/** нотный блок (NoteBlock.triggerEvent): громкость 3, высота — по ноте (у голов мобов — обычная); голова игрока со своим звуком — тишина */
export function noteSound(s: string, above: string | undefined): Played | null {
  const i = prop(s, 'instrument') ?? 'harp'; if (i === 'custom_head') return null;
  if (IMITATE[i]) return ['block.note_block.imitate.' + IMITATE[i], 3, 1];
  return above ? null : ['block.note_block.' + i, 3, 2 ** ((+(prop(s, 'note') ?? 0) - 12) / 12)]; // сверху должен быть воздух
}
/** above — блок над клеткой (нотному блоку) */
export function stateSound(was: string, now: string, above?: string): Played | null {
  const cut = (s: string) => s.replace(/^minecraft:/, '').replace(/\[.*$/, ''), n = cut(now); if (cut(was) !== n) return null;
  if (n.endsWith('copper_golem_statue')) return prop(was, 'copper_golem_pose') !== prop(now, 'copper_golem_pose') ? ['entity.copper_golem_become_statue', 1, 1] : null;
  const ch = (k: string) => { const a = prop(was, k), b = prop(now, k); return a !== b ? b : undefined; };
  const on = (k: string) => { const v = ch(k); return v === undefined ? undefined : v === 'true'; };
  if (/_door$/.test(n)) { const o = on('open'); return o === undefined || prop(now, 'half') === 'upper' ? null : [`block.${set(n)}door.${o ? 'open' : 'close'}`, 1, near()]; } // обе половины — один звук
  if (/_trapdoor$/.test(n)) { const o = on('open'); return o === undefined ? null : [`block.${set(n)}trapdoor.${o ? 'open' : 'close'}`, 1, near()]; }
  if (/_fence_gate$/.test(n)) { const o = on('open'); return o === undefined ? null : [`block.${wood(n)}fence_gate.${o ? 'open' : 'close'}`, 1, near()]; }
  if (/_button$/.test(n)) { const o = on('powered'); return o === undefined ? null : [`block.${STONE.test(n) ? 'stone_' : wood(n) || 'wooden_'}button.click_${o ? 'on' : 'off'}`, 1, 1]; }
  if (/_pressure_plate$/.test(n)) {
    const w = ch('power'), o = w !== undefined ? w === '0' ? false : prop(was, 'power') === '0' ? true : undefined : on('powered'); if (o === undefined) return null;
    return [`block.${/_weighted_/.test(n) ? 'metal_' : STONE.test(n) ? 'stone_' : wood(n) || 'wooden_'}pressure_plate.click_${o ? 'on' : 'off'}`, 1, 1]; }
  if (/copper_bulb$/.test(n)) { const o = on('lit'); return o === undefined ? null : [`block.copper_bulb.turn_${o ? 'on' : 'off'}`, 1, 1]; }
  if (/candle(_cake)?$/.test(n)) return on('lit') === false ? ['block.candle.extinguish', 1, 1] : null;
  if (/campfire$/.test(n)) return on('lit') === false ? prop(now, 'waterlogged') === 'true' ? ['entity.generic.extinguish_fire', 1, 1] : ['entity.generic.extinguish_fire', .7, 1.6 + (Math.random() - Math.random()) * .4] : null;
  if (/_shelf$/.test(n)) { const o = on('powered'); return o === undefined ? null : [`block.shelf.${o ? 'activate' : 'deactivate'}`, 1, 1]; }
  switch (n) {
    case 'lever': { const o = on('powered'); return o === undefined ? null : ['block.lever.click', .3, o ? .6 : .5]; }
    case 'comparator': { const m = ch('mode'); return m === undefined ? null : ['block.comparator.click', .3, m === 'subtract' ? .55 : .5]; }
    case 'piston': case 'sticky_piston': { const o = on('extended'); return o === undefined ? null : o ? ['block.piston.extend', .5, Math.random() * .25 + .6] : ['block.piston.contract', .5, Math.random() * .15 + .6]; }
    case 'tripwire_hook': { const p = on('powered'), a = on('attached');
      if (p !== undefined) return p ? ['block.tripwire.click_on', .4, .6] : ['block.tripwire.click_off', .4, .5];
      return a === undefined ? null : a ? ['block.tripwire.attach', .4, .7] : ['block.tripwire.detach', .4, 1.2 / (Math.random() * .2 + .9)]; }
    case 'note_block': return on('powered') || ch('note') !== undefined ? noteSound(now, above) : null;
    case 'bell': return on('powered') ? ['block.bell.use', 2, 1] : null;
    case 'big_dripleaf': { const t = ch('tilt'); return t === undefined || t === 'unstable' ? null : [`block.big_dripleaf.tilt_${t === 'none' ? 'up' : 'down'}`, 1, .8 + Math.random() * .4]; }
    case 'composter': { const l = ch('level'); return l === undefined ? null : [`block.composter.${l === '0' ? 'empty' : l === '8' ? 'ready' : 'fill_success'}`, 1, 1]; }
    case 'sculk_sensor': case 'calibrated_sculk_sensor': { const f = ch('sculk_sensor_phase'); return f === undefined || prop(now, 'waterlogged') === 'true' || f === 'cooldown' ? null : [`block.sculk_sensor.clicking${f === 'active' ? '' : '_stop'}`, 1, Math.random() * .2 + .8]; }
    case 'potent_sulfur': { const v = ch('potent_sulfur_state'); return v === 'erupting' || v === 'continuous' ? [`block.potent_sulfur.geyser_${v === 'erupting' ? '' : 'continuous_'}eruption`, 1, 1] : null; }
    case 'sculk_shrieker': return on('shrieking') && prop(now, 'waterlogged') !== 'true' ? ['block.sculk_shrieker.shriek', 2, .6 + Math.random() * .4] : null;
    case 'sniffer_egg': return +(ch('hatch') ?? 0) > +(prop(was, 'hatch') ?? 0) ? ['block.sniffer_egg.crack', .7, .9 + Math.random() * .2] : null;
    case 'turtle_egg': return +(ch('hatch') ?? 0) > +(prop(was, 'hatch') ?? 0) ? ['entity.turtle.egg_crack', .7, .9 + Math.random() * .2] : null;
    case 'respawn_anchor': { const c = ch('charges'); return c === undefined || +c < +(prop(was, 'charges') ?? 0) ? null : ['block.respawn_anchor.charge', 1, 1]; }
    case 'lectern': return on('has_book') ? ['item.book.put', 1, 1] : null;
    case 'chiseled_bookshelf': for (let i = 0; i < 6; i++) { const o = on(`slot_${i}_occupied`); if (o !== undefined) return [`block.chiseled_bookshelf.${o ? 'insert' : 'pickup'}`, 1, 1]; } return null;
  }
  return null;
}
/** окно сундука, бочки, шалкера открылось / закрылось: громкость 0.5 (ChestBlockEntity, BarrelBlockEntity, ShulkerBoxBlockEntity) */
export function lidSound(name: string, open: boolean): Played | null {
  const o = open ? 'open' : 'close', k = /copper_chest$/.test(name) ? `block.copper_chest${/weathered_/.test(name) ? '_weathered' : /oxidized_/.test(name) ? '_oxidized' : ''}.${o}` : name === 'ender_chest' ? `block.ender_chest.${o}`
    : /chest$/.test(name) ? `block.chest.${o}` : name === 'barrel' ? `block.barrel.${o}` : /shulker_box$/.test(name) ? `block.shulker_box.${o}` : null;
  return k ? [k, .5, near()] : null;
}
/** предмет-инструмент сделал своё: мотыга, лопата, топор (кора, окисление, воск) */
export function toolSound(tool: string, was: string): string | null {
  if (/campfire/.test(was)) return null; // погас — своим звуком
  return tool === 'honeycomb' ? 'item.honeycomb.wax_on' : tool === 'shears' ? 'block.growing_plant.crop' : /_hoe$/.test(tool) ? 'item.hoe.till' : /_shovel$/.test(tool) ? 'item.shovel.flatten' : /^minecraft:waxed_/.test(was) ? 'item.axe.wax_off' : /copper/.test(was) ? 'item.axe.scrape' : 'item.axe.strip';
}
const MATS: Record<string, string> = { leather: 'leather', copper: 'copper', chainmail: 'chain', iron: 'iron', golden: 'gold', diamond: 'diamond', netherite: 'netherite', turtle: 'turtle' };
/** надел (ArmorMaterials) */
export const equipSound = (id: string) => { const n = id.replace(/^minecraft:/, ''); return 'item.armor.equip_' + (n === 'elytra' ? 'elytra' : MATS[n.split('_')[0]] && /_(helmet|chestplate|leggings|boots)$/.test(n) ? MATS[n.split('_')[0]] : 'generic'); };
/** пластинка → событие музыки */
export const discSound = (id: string) => id.replace(/^minecraft:music_disc_/, 'music_disc.');
