// Оцелот (Ocelot): крадётся к рыбе в руке; покормил — доверяет и больше не убегает; охотится на кур. ponytail: доверие — поле tame (хозяина и команд у него нет)
import { f32 } from '../base.ts';
import { animal, type Kind } from '../mob.ts';
import { state } from '../ai/brain.ts';
import { breed, tempt } from '../ai/goal/animal.ts';
import { leap, pounce } from '../ai/goal/attack.ts';
import { watch } from '../ai/goal/look.ts';
import { avoid, float, player, stroll } from '../ai/goal/move.ts';
import { eggling, prey } from '../ai/goal/target.ts';
import { prowls } from './pet.ts';

const S = state(() => ({ /** идёт за рыбой, крадётся */ lured: false, sneaks: false }));
export const ocelot: Kind = {
  ...animal, w: .6, h: .7, eye: f32(f32(.7) * f32(.85)), baby: [.3, .35, .34375], hp: 10, speed: f32(.3), hit: 3, noFall: true, quiet: 900, food: /^(cod|salmon)$/, loot: [],
  goals: b => {
    float(b); tempt(b, 3, .6, undefined, () => !b.e.tame, v => { S(b).lured = v; }); leap(b, 7, f32(.3)); pounce(b, 8); breed(b, 9, .8); stroll(b, 10, .8, f32(1.0000001e-5)); watch(b, 11, 10);
    prey(b, 1, /^chicken$/, false); eggling(b, 1, false); const near = player(b, 16); avoid(b, 4, 16, .8, 1.33, () => b.e.tame ? null : near(), () => !!b.e.tame);
  },
  think: b => { S(b).sneaks = prowls(b); },
  use: (w, e, item, b) => {
    const p = w.env.player(); if (!S(b).lured || e.tame || !ocelot.food!.test(item) || !p || b.far(p) >= 9) return;
    if (b.rnd.int(3) === 0) { e.tame = true; w.env.hearts(e, 7); } else w.env.smoke(e); for (let i = 0; i < 7; i++) { const r = b.rnd; r.gauss(); r.gauss(); r.gauss(); r.double(); r.double(); r.double(); } return 'fed'; // spawnTrustingParticles
  },
  child: () => ({}), act: (_e, b) => (S(b).sneaks ? 1024 : 0) | (b.sprint ? 2048 : 0),
};
