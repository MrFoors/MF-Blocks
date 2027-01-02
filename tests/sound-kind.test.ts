// Вид звука по имени (SoundSource): всякое событие игры, которое мы играем, попадает куда надо
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kindOf, volKey } from '../src/client/soundKind.ts';
test('виды звуков', () => {
  for (const [k, l] of Object.entries({ hostile: 'entity.zombie.ambient entity.phantom.bite entity.piglin.angry entity.shulker_bullet.hit', neutral: 'entity.cow.ambient entity.zombie_horse.hurt entity.minecart.riding entity.arrow.hit entity.villager.yes item.bottle.fill event.raid.horn', weather: 'weather.rain entity.lightning_bolt.thunder',
    block: 'block.stone.break entity.generic.explode entity.tnt.primed ui.stonecutter.take_result item.flintandsteel.use item.bucket.empty', record: 'music_disc.cat block.note_block.harp item.goat_horn.sound.0', player: 'entity.player.hurt entity.item.pickup entity.generic.eat item.armor.equip_iron enchant.thorns.hit event.mob_effect.raid_omen entity.arrow.shoot',
    ambient: 'ambient.cave block.portal.travel entity.firework_rocket.blast', ui: 'ui.button.click ui.toast.in', music: 'music.menu' })) for (const ev of l.split(' ')) assert.equal(kindOf(ev), k, ev);
  assert.equal(volKey('music'), 'music'); assert.equal(volKey('hostile'), 'v_hostile');
});
